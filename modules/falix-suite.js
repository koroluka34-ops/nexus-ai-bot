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

const statusMonitors = new Map();

function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = seconds % 60;
  return [h, m, sec].map(value => String(value).padStart(2, "0")).join(":");
}

function isOnline(status) {
  return /running|online|started/i.test(String(status));
}

function isOffline(status) {
  return /offline|stopped|suspended|sleeping/i.test(String(status));
}

function monitorKeyboard(status, monitor) {
  return isOffline(status)
    ? { inline_keyboard: [[{ text: "▶️ Запустить сервер", callback_data: "skyforge:start" }]] }
    : { inline_keyboard: [] };
}

function monitorText(result, monitor) {
  const lines = [
    "⛏️ <b>SKYFORGE · FalixNodes</b>",
    "",
    "Сервер: " + statusLabel(result.status),
    "Адрес: <code>skyyforge.falix.pro</code>"
  ];
  if (isOffline(result.status)) {
    if (!monitor.offlineSince) monitor.offlineSince = Date.now();
    lines.push("Оффлайн: <code>" + formatDuration(Date.now() - monitor.offlineSince) + "</code>");
    if (monitor.verificationUrl) lines.push("", "🔐 Подтверди запуск FalixNodes: " + esc(monitor.verificationUrl));
    lines.push("", "Нажми кнопку ниже, чтобы запустить сервер.");
  } else {
    monitor.offlineSince = null;
    if (/starting|booting|queued|pending/i.test(String(result.status))) {
      lines.push("", "⏳ NEXUS проверяет запуск каждую секунду…");
    }
  }
  const p = result.data || {};
  const cpu = p.cpu_usage ?? p.cpu ?? p.resources?.cpu;
  const memory = p.memory_usage ?? p.memory ?? p.resources?.memory;
  if (cpu != null) lines.push("CPU: " + esc(cpu) + (typeof cpu === "number" ? "%" : ""));
  if (memory != null) lines.push("RAM: " + esc(memory));
  return lines.join("\n");
}

async function startStatusMonitor(bot, chatId, messageId) {
  const key = String(chatId);
  const previous = statusMonitors.get(key);
  if (previous) clearTimeout(previous.timer);
  const monitor = { chatId, messageId, timer: null, running: false, offlineSince: null, lastText: "", lastMarkup: "", verificationUrl: null };
  statusMonitors.set(key, monitor);

  const tick = async () => {
    if (statusMonitors.get(key) !== monitor || monitor.running) return;
    monitor.running = true;
    let delay = 1000;
    try {
      const result = await getStatus();
      const text = monitorText(result, monitor);
      const keyboard = monitorKeyboard(result.status, monitor);
      const markupKey = keyboard ? "start" : "none";
      if (text !== monitor.lastText || markupKey !== monitor.lastMarkup) {
        await bot.api.editMessageText(chatId, messageId, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          reply_markup: keyboard
        });
        monitor.lastText = text;
        monitor.lastMarkup = markupKey;
      }
    } catch (error) {
      console.warn("FALIX status monitor:", error.message);
      delay = 5000;
      const text = "⛏️ <b>SKYFORGE · FalixNodes</b>\n\n⚠️ Не удалось обновить статус: " + esc(error.message).slice(0, 300) + "\nNEXUS повторит проверку.";
      if (text !== monitor.lastText) {
        await bot.api.editMessageText(chatId, messageId, text, { parse_mode: "HTML" }).catch(() => {});
        monitor.lastText = text;
        monitor.lastMarkup = "none";
      }
    } finally {
      monitor.running = false;
    }
    if (statusMonitors.get(key) === monitor) monitor.timer = setTimeout(tick, delay);
  };
  await tick();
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
    try {
      const message = await ctx.reply("⛏️ Подключаю живой монитор SkyForge…");
      await startStatusMonitor(bot, ctx.chat.id, message.message_id);
    } catch (error) {
      await ctx.reply("❌ Не удалось получить статус FalixNodes: " + esc(error.message).slice(0, 700), { parse_mode: "HTML" });
    }
  }

  async function replyStart(ctx) {
    let message;
    try {
      message = await ctx.reply("⛏️ Проверяю SkyForge и отправляю запрос на запуск…");
      const result = await startServer();
      if (result.alreadyOnline) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🟢 <b>SkyForge уже онлайн!</b>\n<code>skyyforge.falix.pro</code>", { parse_mode: "HTML" });
      } else if (result.alreadyStarting) {
        
        const q = result.queue && queueDescription(result.queue);
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🟡 <b>SkyForge уже запускается.</b>" + (q ? "\n" + esc(q) : "") + "\nNEXUS сообщит, когда сервер станет онлайн.", { parse_mode: "HTML" });
      } else if (result.cooldown) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "⏳ Запрос запуска уже недавно отправлялся. Подожди " + result.cooldown + " сек. и проверь /skyforge.", { parse_mode: "HTML" });
      } else if (result.busy) {
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "⏳ NEXUS уже обрабатывает запрос запуска SkyForge.", { parse_mode: "HTML" });
      } else if (result.verificationRequired) {
        
        await ctx.api.editMessageText(ctx.chat.id, message.message_id, "🔐 Falix требует ручное подтверждение запуска. Открой ссылку и пройди проверку:\n" + esc(result.actionUrl) + "\n\nПосле подтверждения NEXUS автоматически дождётся запуска и напишет, когда сервер станет онлайн.", { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
      } else {
        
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

  bot.callbackQuery("skyforge:start", async ctx => {
    await ctx.answerCallbackQuery({ text: "Проверяю запуск SkyForge…" }).catch(() => {});
    const chatId = ctx.chat?.id;
    const messageId = ctx.callbackQuery?.message?.message_id;
    if (!chatId || !messageId) return;
    try {
      const result = await startServer();
      const activeMonitor = statusMonitors.get(String(chatId));
      if (activeMonitor && activeMonitor.messageId === messageId) {
        activeMonitor.verificationUrl = result.verificationRequired ? result.actionUrl : null;
        activeMonitor.lastText = "";
        activeMonitor.lastMarkup = "";
      }
      let text;
      if (result.alreadyOnline) {
        text = "🟢 <b>SkyForge уже онлайн!</b>\\n<code>skyyforge.falix.pro</code>";
      } else if (result.alreadyStarting) {
        text = "🟡 <b>SkyForge уже запускается.</b>\\nNEXUS проверяет статус каждую секунду.";
      } else if (result.cooldown) {
        text = "⏳ Повторный запуск пока недоступен. Подожди " + result.cooldown + " сек.";
      } else if (result.busy) {
        text = "⏳ NEXUS уже отправляет запрос запуска.";
      } else if (result.verificationRequired) {
        text = "🔐 <b>Falix требует подтверждение.</b>\\nОткрой ссылку и пройди проверку:\\n" + esc(result.actionUrl) + "\\n\\nNEXUS продолжит проверять сервер автоматически.";
      } else {
        text = "✅ <b>Запрос запуска принят FalixNodes.</b>\\nNEXUS проверяет статус каждую секунду.";
      }
      await bot.api.editMessageText(chatId, messageId, text, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [] }
      });
      const monitor = statusMonitors.get(String(chatId));
      if (monitor && monitor.messageId === messageId) {
        monitor.lastText = "";
        monitor.lastMarkup = "";
      } else {
        await startStatusMonitor(bot, chatId, messageId);
      }
    } catch (error) {
      await bot.api.sendMessage(chatId, "❌ Ошибка запуска FalixNodes: " + esc(error.message).slice(0, 500), { parse_mode: "HTML" }).catch(() => {});
    }
  });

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
