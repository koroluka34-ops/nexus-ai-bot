"use strict";

const API_BASE = "https://client.falixnodes.net/api/v2";
const SERVER_ID = String(process.env.FALIX_SERVER_ID || "").trim();
const API_KEY = String(process.env.FALIX_API_KEY || "").trim();
const startLocks = new Set();
const startCooldowns = new Map();

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
}

async function falixRequest(path, options = {}) {
  if (!API_KEY) throw new Error("Не задан FALIX_API_KEY в Render.");
  if (!SERVER_ID) throw new Error("Не задан FALIX_SERVER_ID в Render.");
  const response = await fetch(API_BASE + path, {
    method: options.method || "GET",
    headers: {
      Authorization: "Bearer " + API_KEY,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(15000)
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(String(data.error?.message || data.message || data.detail || (typeof data.error === "string" ? data.error : "") || ("Falix API HTTP " + response.status)));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return { status: response.status, data };
}

function unwrap(data) {
  if (data && typeof data === "object" && data.data && typeof data.data === "object") return data.data;
  return data || {};
}

function statusLabel(value) {
  const s = String(value || "").toLowerCase();
  if (/running|online|started/.test(s)) return "🟢 Онлайн";
  if (/starting|booting|installing|queued|pending/.test(s)) return "🟡 Запускается";
  if (/stopping/.test(s)) return "🟠 Останавливается";
  if (/offline|stopped|suspended|sleeping/.test(s)) return "🔴 Оффлайн";
  return value ? "⚪ " + esc(value) : "⚪ Неизвестно";
}

function findStatus(payload) {
  const p = unwrap(payload);
  return p.status || p.state || p.current_state || p.server_status || p.power_state ||
    p.attributes?.current_state || p.attributes?.status || "unknown";
}

function queueDescription(payload) {
  const p = unwrap(payload);
  const position = p.position ?? p.queue_position ?? p.queue?.position;
  const wait = p.estimated_wait ?? p.estimated_wait_seconds ?? p.queue?.estimated_wait;
  const parts = [];
  if (position != null) parts.push("позиция в очереди: " + position);
  if (wait != null) {
    const seconds = Math.max(0, Number(wait) || 0);
    parts.push("ожидание примерно " + (seconds >= 60 ? Math.ceil(seconds / 60) + " мин." : seconds + " сек."));
  }
  return parts.length ? parts.join(" · ") : "";
}

async function getStatus() {
  const result = await falixRequest("/servers/" + encodeURIComponent(SERVER_ID) + "/console/status");
  const data = unwrap(result.data);
  const status = findStatus(data);
  return { status, data, raw: result.data };
}

async function getQueue() {
  try {
    const result = await falixRequest("/servers/" + encodeURIComponent(SERVER_ID) + "/console/queue-status");
    return unwrap(result.data);
  } catch (error) {
    console.warn("FALIX queue status:", error.message);
    return null;
  }
}

const onlineWatchers = new Map();

function watchForOnline(bot, chatId) {
  if (!SERVER_ID || !chatId) return;
  let watcher = onlineWatchers.get(SERVER_ID);
  if (watcher) { watcher.chatIds.add(chatId); return; }
  watcher = { chatIds: new Set([chatId]), startedAt: Date.now(), timer: null, running: false };
  onlineWatchers.set(SERVER_ID, watcher);
  const poll = async () => {
    if (watcher.running) return;
    watcher.running = true;
    try {
      if (Date.now() - watcher.startedAt > 30 * 60 * 1000) {
        onlineWatchers.delete(SERVER_ID); clearTimeout(watcher.timer);
        console.warn("FALIX: stopped watching SkyForge after 30 minutes without online status");
        return;
      }
      const current = await getStatus();
      if (/running|online|started/i.test(String(current.status))) {
        onlineWatchers.delete(SERVER_ID); clearTimeout(watcher.timer);
        const message = "🟢 <b>SkyForge успешно запущен и уже онлайн!</b>\\nАдрес: <code>skyyforge.falix.pro</code>";
        for (const targetChatId of watcher.chatIds) {
          await bot.api.sendMessage(targetChatId, message, { parse_mode: "HTML", link_preview_options: { is_disabled: true } }).catch(error => console.warn("FALIX: could not send online notification:", error.message));
        }
        console.log("FALIX: SkyForge online notification sent");
        return;
      }
    } catch (error) { console.warn("FALIX online watcher:", error.message); }
    finally { watcher.running = false; }
    if (onlineWatchers.get(SERVER_ID) === watcher) watcher.timer = setTimeout(poll, 10000);
  };
  watcher.timer = setTimeout(poll, 5000);
}

async function statusText() {
  const result = await getStatus();
  const p = result.data;
  const lines = [
    "⛏️ <b>SKYFORGE · FalixNodes</b>",
    "",
    "Сервер: " + statusLabel(result.status),
    "Адрес: <code>skyyforge.falix.pro</code>"
  ];
  const cpu = p.cpu_usage ?? p.cpu ?? p.resources?.cpu;
  const memory = p.memory_usage ?? p.memory ?? p.resources?.memory;
  const disk = p.disk_usage ?? p.disk ?? p.resources?.disk;
  if (cpu != null) lines.push("CPU: " + esc(cpu) + (typeof cpu === "number" ? "%" : ""));
  if (memory != null) lines.push("RAM: " + esc(memory));
  if (disk != null) lines.push("Диск: " + esc(disk));
  if (/starting|booting|queued|pending/.test(String(result.status).toLowerCase())) {
    const queue = await getQueue();
    const q = queue && queueDescription(queue);
    if (q) lines.push("Очередь: " + esc(q));
  }
  return lines.join("\n");
}

async function startServer() {
  const current = await getStatus();
  const state = String(current.status).toLowerCase();
  if (/running|online|started/.test(state)) return { alreadyOnline: true };
  if (/starting|booting|queued|pending/.test(state)) return { alreadyStarting: true, queue: await getQueue() };

  const now = Date.now();
  const last = startCooldowns.get(SERVER_ID) || 0;
  if (now - last < 30000) return { cooldown: Math.ceil((30000 - (now - last)) / 1000) };
  if (startLocks.has(SERVER_ID)) return { busy: true };
  startLocks.add(SERVER_ID);
  try {
    startCooldowns.set(SERVER_ID, Date.now());
    const response = await falixRequest("/servers/" + encodeURIComponent(SERVER_ID) + "/power", {
      method: "POST",
      body: { signal: "start" }
    });
    return { accepted: true, response: response.data, queue: await getQueue() };
  } catch (error) {
    const data = error.data || {};
    const actionUrl = data.error?.action_url || data.action_url || data.verification_url || data.url || data.data?.action_url;
    if (actionUrl && /^https:\/\//i.test(actionUrl)) return { verificationRequired: true, actionUrl };
    throw error;
  } finally {
    startLocks.delete(SERVER_ID);
  }
}

function installFalixSuite(bot) {
  async function replyStatus(ctx) {
    try { await ctx.reply(await statusText(), { parse_mode: "HTML", link_preview_options: { is_disabled: true } }); }
    catch (error) { await ctx.reply("❌ Не удалось получить статус FalixNodes: " + esc(error.message).slice(0, 700), { parse_mode: "HTML" }); }
  }

  async function replyStart(ctx) {
    let message;
    try {
      message = await ctx.reply("⛏️ Проверяю SkyForge и отправляю запрос на запуск…");
      const result = await startServer();
      if (result.alreadyOnline) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🟢 <b>SkyForge уже онлайн!</b>\n<code>skyyforge.falix.pro</code>", { parse_mode: "HTML" });
      } else if (result.alreadyStarting) {
        watchForOnline(bot, ctx.chat.id);
        const q = result.queue && queueDescription(result.queue);
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🟡 <b>SkyForge уже запускается.</b>" + (q ? "\n" + esc(q) : "") + "\nNEXUS сообщит, когда сервер станет онлайн.", { parse_mode: "HTML" });
      } else if (result.cooldown) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "⏳ Запрос запуска уже недавно отправлялся. Подожди " + result.cooldown + " сек. и проверь /skyforge.", { parse_mode: "HTML" });
      } else if (result.busy) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "⏳ NEXUS уже обрабатывает запрос запуска SkyForge.", { parse_mode: "HTML" });
      } else if (result.verificationRequired) {
        watchForOnline(bot, ctx.chat.id);
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🔐 Falix требует ручное подтверждение запуска. Открой ссылку и пройди проверку:\n" + esc(result.actionUrl) + "\n\nПосле подтверждения NEXUS автоматически дождётся запуска и напишет, когда сервер станет онлайн.", { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
      } else {
        watchForOnline(bot, ctx.chat.id);
        const q = result.queue && queueDescription(result.queue);
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "✅ <b>Falix принял запрос запуска SkyForge.</b>\nNEXUS автоматически сообщит, когда сервер станет онлайн." + (q ? "\n" + esc(q) : ""), { parse_mode: "HTML" });
      }
    } catch (error) {
      const data = error.data || {};
      const actionUrl = data.error?.action_url || data.action_url || data.data?.action_url;
      const extra = actionUrl && /^https:\/\//i.test(actionUrl) ? "\nПодтверждение: " + esc(actionUrl) : "";
      const msg = "❌ Ошибка FalixNodes: " + esc(error.message).slice(0, 650) + extra +
        (error.status === 401 || error.status === 403 ? "\nПроверь API-ключ и разрешения Servers: See, Console: See/Change." : "");
      if (message) await ctx.api.editMessageText(ctx.chat.id, message.message_id, msg, { parse_mode: "HTML", link_preview_options: { is_disabled: true } }).catch(() => {});
      else await ctx.reply(msg, { parse_mode: "HTML" });
    }
  }

  bot.command("skyforge", async ctx => {
    const action = String(ctx.match || "").trim().toLowerCase();
    if (/^(start|запусти|включи|старт)$/.test(action)) return replyStart(ctx);
    if (/^(status|статус|online|онлайн)?$/.test(action)) return replyStatus(ctx);
    return ctx.reply("⛏️ <b>Управление SkyForge</b>\n/skyforge — проверить статус\n/skyforge start — запустить сервер", { parse_mode: "HTML" });
  });

  bot.command("falix", async ctx => replyStatus(ctx));

  bot.use(async (ctx, next) => {
    const text = String(ctx.message?.text || "").trim();
    if (!text || text.startsWith("/")) return next();
    const group = ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";
    if (group) {
      const username = String(bot.botInfo?.username || "").toLowerCase();
      const addressed = (username && text.toLowerCase().includes("@" + username)) ||
        /^\s*(?:бот|nexus(?:\s+ai)?)[,:!\s]/iu.test(text);
      if (!addressed) return next();
    }
    if (/^(?:бот[,:!\s]+)?(?:сервер\s+)?(?:skyforge\s+)?(?:онлайн\??|статус(?:\s+сервера)?\??|сервер\s+работает\??)$/iu.test(text) ||
        /^(?:бот[,:!\s]+)?(?:запусти|включи|подними)\s+(?:сервер|skyforge)(?:\s+сервер)?[.!?]*$/iu.test(text)) {
      if (/запусти|включи|подними/iu.test(text)) await replyStart(ctx);
      else await replyStatus(ctx);
      return;
    }
    return next();
  });

  console.log("NEXUS FALIX: SkyForge integration " + (API_KEY && SERVER_ID ? "configured" : "missing credentials"));
}

module.exports = { installFalixSuite };
