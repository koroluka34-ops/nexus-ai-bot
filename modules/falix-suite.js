"use strict";

const API_BASE = "https://client.falixnodes.net/api/v2";
const SERVER_ID = String(process.env.FALIX_SERVER_ID || "").trim();
const API_KEY = String(process.env.FALIX_API_KEY || "").trim();
const startLocks = new Set();
const startCooldowns = new Map();
let serverOfflineSince = null;

let minecraftStatusCache = { at: 0, data: null };
async function getMinecraftStatus() {
  if (minecraftStatusCache.data && Date.now() - minecraftStatusCache.at < 60000) return minecraftStatusCache.data;
  const response = await fetch("https://api.mcsrvstat.us/3/skyyforge.falix.pro", {
    headers: { "User-Agent": "NEXUS-AI-SkyForge-Status/1.0" },
    signal: AbortSignal.timeout(7000)
  });
  if (!response.ok) throw new Error("Minecraft status API HTTP " + response.status);
  const data = await response.json();
  minecraftStatusCache = { at: Date.now(), data };
  return data;
}

async function appendMinecraftPlayers(lines) {
  try {
    const data = await getMinecraftStatus();
    if (data.online && data.players) {
      lines.push("👥 Игроки: " + Number(data.players.online || 0) + " / " + Number(data.players.max || 0));
      if (data.version?.name) lines.push("Версия Minecraft: " + esc(data.version.name));
    } else if (data.online === false) {
      lines.push("🎮 Игровой ping: нет ответа");
      lines.push("👥 Игроки: неизвестно (игровой сервер пока не отвечает)");
    } else {
      lines.push("👥 Игроки: счётчик сейчас недоступен");
    }
  } catch (error) {
    console.warn("MINECRAFT PLAYER STATUS:", error.message);
    lines.push("👥 Игроки: счётчик временно недоступен");
  }
}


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
  if (/sleeping|sleep/.test(s)) return "😴 Спящий режим";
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
  if (!isOffline(status) || !monitor.canControl) return { inline_keyboard: [] };
  if (monitor.verificationUrl) return { inline_keyboard: [[{ text: "🔐 Открыть проверку FalixNodes", url: monitor.verificationUrl }]] };
  if (monitor.startRequested) return { inline_keyboard: [] };
  return { inline_keyboard: [[{ text: "▶️ Запустить сервер", callback_data: "skyforge:start" }]] };
}

async function monitorText(result, monitor) {
  const lines = [
    "⛏️ <b>SKYFORGE · FalixNodes</b>",
    "",
    "Сервер: " + statusLabel(result.status),
    "Адрес: <code>skyyforge.falix.pro</code>"
  ];
  if (isOffline(result.status)) {
    if (!serverOfflineSince) serverOfflineSince = Date.now();
    monitor.offlineSince = serverOfflineSince;
    const durationLabel = /sleeping|sleep/i.test(String(result.status)) ? "В спящем режиме" : "Оффлайн";
    lines.push(durationLabel + ": <code>" + formatDuration(Date.now() - serverOfflineSince) + "</code>");
    if (monitor.verificationUrl) lines.push("", "🔐 FalixNodes требует проверку. Нажми кнопку ниже, чтобы открыть её.");
    else if (monitor.startRequested) lines.push("", "⏳ Запрос запуска отправлен. Ожидаем, пока FalixNodes переведёт сервер в режим запуска…");
    else lines.push("", "Нажми кнопку ниже, чтобы отправить запрос запуска.");
  } else {
    serverOfflineSince = null;
    monitor.offlineSince = null;
    if (/starting|booting|queued|pending/i.test(String(result.status))) {
      lines.push("", "⏳ NEXUS проверяет запуск каждые 5 секунд…");
    }
  }
  const p = result.data || {};
  await appendMinecraftPlayers(lines);
  const cpu = p.cpu_usage ?? p.cpu ?? p.resources?.cpu;
  const memory = p.memory_usage ?? p.memory ?? p.resources?.memory;
  if (cpu != null) lines.push("CPU: " + esc(cpu) + (typeof cpu === "number" ? "%" : ""));
  if (memory != null) lines.push("RAM: " + esc(memory));
  return lines.join("\n");
}

async function startStatusMonitor(bot, chatId, messageId, verificationUrl = null, canControl = false, startRequested = false) {
  const key = String(chatId);
  const previous = statusMonitors.get(key);
  if (previous) clearTimeout(previous.timer);
  const monitor = {
    chatId, messageId, canControl, timer: null, running: false, offlineSince: serverOfflineSince,
    lastText: "", lastMarkup: "", lastStatus: null, lastEditAt: 0,
    verificationUrl, startRequested
  };
  statusMonitors.set(key, monitor);

  const tick = async () => {
    if (statusMonitors.get(key) !== monitor || monitor.running) return;
    monitor.running = true;
    let delay = 5000;
    try {
      const result = await getStatus();
      const currentStatus = String(result.status || "unknown").toLowerCase();
      const previousStatus = monitor.lastStatus;
      if (previousStatus && /starting|booting|queued|pending/i.test(previousStatus) && isOffline(currentStatus)) monitor.startRequested = false;
      const becameOnline = previousStatus !== null && !isOnline(previousStatus) && isOnline(currentStatus);
      const text = await monitorText(result, monitor);
      const keyboard = monitorKeyboard(result.status, monitor);
      const markupKey = isOffline(result.status) ? "start" : "none";
      const statusChanged = currentStatus !== previousStatus;
      const refreshDue = Date.now() - monitor.lastEditAt >= 15000;

      // Poll Falix every 5 seconds; edit Telegram only on changes or every 15 seconds.
      // Skip identical text to avoid 400 errors and Telegram edit rate limits.
      if ((statusChanged || refreshDue || markupKey !== monitor.lastMarkup) && (text !== monitor.lastText || markupKey !== monitor.lastMarkup)) {
        await bot.api.editMessageText(chatId, messageId, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          reply_markup: keyboard
        });
        monitor.lastText = text;
        monitor.lastMarkup = markupKey;
        monitor.lastEditAt = Date.now();
      }

      if (becameOnline) {
        await bot.api.sendMessage(
          chatId,
          "🎉 <b>SkyForge успешно запущен!</b>\n\n🟢 Статус: Онлайн\n🌐 Адрес: <code>skyyforge.falix.pro</code>",
          { parse_mode: "HTML", link_preview_options: { is_disabled: true } }
        );
      }
      monitor.lastStatus = currentStatus;
    } catch (error) {
      console.warn("FALIX status monitor:", error.message);
      delay = 5000;
      const errorText = "⛏️ <b>SKYFORGE · FalixNodes</b>\n\n⚠️ Не удалось обновить статус: " + esc(error.message).slice(0, 300) + "\nNEXUS повторит проверку.";
      if (Date.now() - monitor.lastEditAt >= 15000) {
        await bot.api.editMessageText(chatId, messageId, errorText, { parse_mode: "HTML" }).catch(() => {});
        monitor.lastText = errorText;
        monitor.lastMarkup = "none";
        monitor.lastEditAt = Date.now();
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

async function sendPowerSignal(signal) {
  if (!["start", "stop", "restart"].includes(signal)) throw new Error("Недопустимое действие сервера.");
  const current = await getStatus();
  const state = String(current.status).toLowerCase();
  if (signal === "start" && isOnline(state)) return { alreadyOnline: true };
  if (signal === "start" && /starting|booting|queued|pending/.test(state)) return { alreadyStarting: true };
  if (signal === "stop" && isOffline(state)) return { alreadyOffline: true };
  if (signal === "stop" && /stopping/.test(state)) return { alreadyStopping: true };
  if (signal === "restart" && isOffline(state)) return { offline: true };
  if (signal === "restart" && /starting|booting|queued|pending|stopping/.test(state)) return { busy: true };

  const now = Date.now();
  const last = startCooldowns.get(SERVER_ID) || 0;
  if (now - last < 10000) return { cooldown: Math.ceil((10000 - (now - last)) / 1000) };
  if (startLocks.has(SERVER_ID)) return { busy: true };
  startLocks.add(SERVER_ID);
  try {
    startCooldowns.set(SERVER_ID, Date.now());
    const response = await falixRequest("/servers/" + encodeURIComponent(SERVER_ID) + "/power", {
      method: "POST",
      body: { signal }
    });
    return { accepted: true, response: response.data, signal };
  } catch (error) {
    const data = error.data || {};
    const actionUrl = data.error?.action_url || data.action_url || data.verification_url || data.url || data.data?.action_url;
    if (actionUrl && /^https:\/\//i.test(actionUrl)) return { verificationRequired: true, actionUrl, signal };
    throw error;
  } finally {
    startLocks.delete(SERVER_ID);
  }
}

async function startServer() {
  return sendPowerSignal("start");
}

function installFalixSuite(bot, options = {}) {
  const isAdmin = typeof options.isAdmin === "function" ? options.isAdmin : async () => false;

  async function hasPowerAdmin(ctx) {
    if (ctx.from && await isAdmin(ctx.from.id)) return true;
    if (["group", "supergroup"].includes(ctx.chat?.type) && ctx.from) {
      try {
        const member = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
        return ["creator", "administrator"].includes(member.status);
      } catch {}
    }
    return false;
  }

  async function requireAdmin(ctx) {
    if (await hasPowerAdmin(ctx)) return true;
    await ctx.reply("⛔ Остановить или перезапустить SkyForge могут только администраторы группы или NEXUS.");
    return false;
  }

  async function showInfo(ctx) {
    try {
      const result = await getStatus();
      const p = result.data || {};
      const lines = ["⛏️ <b>SKYFORGE · Информация</b>", "", "Статус: " + statusLabel(result.status), "Адрес: <code>skyyforge.falix.pro</code>", "ID сервера: <code>" + esc(SERVER_ID) + "</code>"];
      const fields = [["CPU", p.cpu_usage ?? p.cpu ?? p.resources?.cpu], ["RAM", p.memory_usage ?? p.memory ?? p.resources?.memory], ["Диск", p.disk_usage ?? p.disk ?? p.resources?.disk], ["Uptime", p.uptime ?? p.uptime_seconds ?? p.resources?.uptime]];
      for (const [label, value] of fields) if (value != null) lines.push(label + ": " + esc(value));
      await appendMinecraftPlayers(lines);
      await ctx.reply(lines.join("\n"), { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    } catch (error) {
      await ctx.reply("❌ Не удалось получить информацию SkyForge: " + esc(error.message).slice(0, 500), { parse_mode: "HTML" });
    }
  }

  async function requestPowerConfirmation(ctx, signal) {
    if (!await requireAdmin(ctx)) return;
    const isStop = signal === "stop";
    await ctx.reply((isStop ? "🛑" : "🔄") + " <b>Подтверди действие</b>\n\nТы действительно хочешь " + (isStop ? "остановить" : "перезапустить") + " сервер SkyForge?", {
      parse_mode: "HTML", reply_markup: { inline_keyboard: [[
        { text: isStop ? "🛑 Да, остановить" : "🔄 Да, перезапустить", callback_data: "skyforge:confirm:" + signal },
        { text: "Отмена", callback_data: "skyforge:cancel" }
      ]] }
    });
  }


  async function replyStatus(ctx) {
    try {
      const canControl = true;
      const message = await ctx.reply("⛏️ Подключаю живой монитор SkyForge…");
      await startStatusMonitor(bot, ctx.chat.id, message.message_id, null, canControl);
    } catch (error) {
      await ctx.reply("❌ Не удалось получить статус FalixNodes: " + esc(error.message).slice(0, 700), { parse_mode: "HTML" });
    }
  }

  async function replyStart(ctx) {
    let message;
    try {
      message = await ctx.reply("⛏️ Проверяю SkyForge и отправляю запрос на запуск…");
      const result = await startServer();
      await startStatusMonitor(bot, ctx.chat.id, message.message_id, result.verificationRequired ? result.actionUrl : null, true, Boolean(result.accepted || result.alreadyStarting));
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

  bot.callbackQuery("skyforge:cancel", async ctx => {
    await ctx.answerCallbackQuery({ text: "Отменено." }).catch(() => {});
    await ctx.editMessageText("Действие отменено.", { reply_markup: { inline_keyboard: [] } }).catch(() => {});
  });

  bot.callbackQuery(/^skyforge:confirm:(stop|restart)$/, async ctx => {
    await ctx.answerCallbackQuery({ text: "Выполняю действие…" }).catch(() => {});
    if (!await hasPowerAdmin(ctx)) {
      await ctx.editMessageText("⛔ Только администратор группы или NEXUS может управлять сервером.").catch(() => {});
      return;
    }
    const signal = ctx.match[1];
    try {
      const result = await sendPowerSignal(signal);
      const text = result.accepted ? (signal === "stop" ? "🛑 Запрос остановки SkyForge принят." : "🔄 Запрос перезапуска SkyForge принят.")
        : result.alreadyOffline ? "🔴 SkyForge уже остановлен." : result.alreadyOnline ? "🟢 SkyForge уже онлайн."
        : result.cooldown ? "⏳ Подожди " + result.cooldown + " сек." : "⏳ Сервер уже выполняет другое действие.";
      await ctx.editMessageText(text, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
      if (result.accepted && signal === "restart") await startStatusMonitor(bot, ctx.chat.id, ctx.callbackQuery.message.message_id, null, true);
    } catch (error) {
      await ctx.editMessageText("❌ FalixNodes: " + esc(error.message).slice(0, 500)).catch(() => {});
    }
  });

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
        activeMonitor.startRequested = Boolean(result.accepted || result.alreadyStarting);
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
        text = "🔐 <b>FalixNodes требует подтверждение.</b>\\nНажми кнопку ниже, открой страницу FalixNodes и пройди проверку. NEXUS продолжит проверять сервер автоматически.";
      } else {
        text = "✅ <b>Запрос запуска принят FalixNodes.</b>\\nNEXUS проверяет статус каждую секунду.";
      }
      await bot.api.editMessageText(chatId, messageId, text, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: result.verificationRequired
          ? { inline_keyboard: [[{ text: "🔐 Открыть проверку FalixNodes", url: result.actionUrl }]] }
          : { inline_keyboard: [] }
      });
      const monitor = statusMonitors.get(String(chatId));
      if (monitor && monitor.messageId === messageId) {
        monitor.lastText = "";
        monitor.lastMarkup = "";
      } else {
        await startStatusMonitor(bot, chatId, messageId, result.verificationRequired ? result.actionUrl : null, true, Boolean(result.accepted || result.alreadyStarting));
      }
    } catch (error) {
      await bot.api.sendMessage(chatId, "❌ Ошибка запуска FalixNodes: " + esc(error.message).slice(0, 500), { parse_mode: "HTML" }).catch(() => {});
    }
  });

  bot.command("skyforge", async ctx => {
    const action = String(ctx.match || "").trim().toLowerCase();
    if (/^(start|запусти|включи|старт)$/.test(action)) return replyStart(ctx);
    if (/^(stop|стоп|выключи)$/.test(action)) return requestPowerConfirmation(ctx, "stop");
    if (/^(restart|рестарт|перезапуск)$/.test(action)) return requestPowerConfirmation(ctx, "restart");
    if (/^(info|инфо|информация)$/.test(action)) return showInfo(ctx);
    if (/^(online|онлайн|status|статус)?$/.test(action)) return replyStatus(ctx);
    return ctx.reply("⛏️ <b>SkyForge · команды</b>\n/skyforge — статус\n/skyforge_info — информация\n/skyforge_online — онлайн/оффлайн\n/skyforge_start — запуск (доступно всем)\n/skyforge_stop — остановка (админ)\n/skyforge_restart — перезапуск (админ)", { parse_mode: "HTML" });
  });

  bot.command("skyforge_info", async ctx => showInfo(ctx));
  bot.command("skyforge_online", async ctx => replyStatus(ctx));
  bot.command("skyforge_status", async ctx => replyStatus(ctx));
  bot.command("skyforge_start", async ctx => replyStart(ctx));
  bot.command("skyforge_stop", async ctx => requestPowerConfirmation(ctx, "stop"));
  bot.command("skyforge_restart", async ctx => requestPowerConfirmation(ctx, "restart"));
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
