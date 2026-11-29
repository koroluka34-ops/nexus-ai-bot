"use strict";

const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const NAMESPACE = process.env.CLOUDFLARE_KV_NAMESPACE_ID;
const KEY = "nexus:admin-room:v1";
const state = { events: [] };
let loaded = false;
let chain = Promise.resolve();

function ready() { return Boolean(ACCOUNT && TOKEN && NAMESPACE); }
function url() {
  return "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(ACCOUNT) +
    "/storage/kv/namespaces/" + encodeURIComponent(NAMESPACE) + "/values/" + encodeURIComponent(KEY);
}
async function load() {
  if (loaded) return;
  if (!ready()) throw new Error("Cloudflare KV не настроен.");
  const r = await fetch(url(), { headers: { Authorization: "Bearer " + TOKEN }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) { loaded = true; return; }
  if (!r.ok) throw new Error("Admin room KV HTTP " + r.status);
  const v = await r.json();
  state.events = Array.isArray(v.events) ? v.events.slice(-300) : [];
  loaded = true;
}
async function save() {
  if (!ready()) throw new Error("Cloudflare KV не настроен.");
  const snapshot = JSON.stringify({ events: state.events.slice(-300) });
  chain = chain.then(async () => {
    const r = await fetch(url(), { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: snapshot, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("Admin room KV HTTP " + r.status);
  });
  await chain;
}
function clean(value, max = 1000) { return String(value || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, max); }
function escape(value) { return clean(value, 4000).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
async function addEvent(type, data) {
  await load();
  state.events.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), type, ...data });
  state.events = state.events.slice(-300);
  await save();
}
function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => { body += chunk; if (body.length > 6000) { reject(new Error("Сообщение слишком большое.")); req.destroy(); } });
    req.on("end", () => { try { resolve(JSON.parse(body || "{}")); } catch { reject(new Error("Некорректный JSON.")); } });
    req.on("error", reject);
  });
}
function publicEvent(e) {
  return { role: clean(e.role || "", 24), id: String(e.id || ""), at: Number(e.at || 0), type: String(e.type || ""), name: clean(e.name || "Пользователь", 100), username: clean(e.username || "", 64), userId: String(e.userId || ""), text: clean(e.text || "", 1800) };
}
function installAdminRoom(bot, isAdmin, { answerDevMessage } = {}) {
  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    const privateUser = ctx.chat?.type === "private" && ctx.from && !ctx.from.is_bot;
    const messageText = String(msg?.text || msg?.caption || "").trim();
    if (privateUser && messageText && !/^\//.test(messageText)) {
      addEvent("question", {
        userId: String(ctx.from.id),
        name: clean([ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || "Пользователь", 100),
        username: clean(ctx.from.username || "", 64),
        text: clean(messageText, 1200)
      }).catch(error => console.error("NEXUS admin question log:", error.message));
    }
    try { await next(); }
    catch (error) {
      if (privateUser) {
        await addEvent("error", {
          userId: String(ctx.from.id),
          name: clean(ctx.from.first_name || "Пользователь", 80),
          text: clean(error?.stack || error?.message || error, 1800)
        }).catch(logError => console.error("NEXUS admin error log:", logError.message));
      }
      throw error;
    }
  });

  async function handleHttp(req, res, user) {
    const urlObject = new URL(req.url, "https://nexus.local");
    if (!urlObject.pathname.startsWith("/roulette/api/admin/")) return false;
    if (!user || !await isAdmin(user.id)) {
      json(res, 403, { ok: false, error: "Доступ только для администрации NEXUS." });
      return true;
    }
    try {
      await load();
      if (req.method === "GET" && urlObject.pathname === "/roulette/api/admin/overview") {
        const events = state.events.slice(-200).reverse().map(publicEvent);
        json(res, 200, {
          ok: true,
          admin: true,
          questions: events.filter(e => e.type === "question").slice(0, 100),
          errors: events.filter(e => e.type === "error").slice(0, 100),
          chat: events.filter(e => e.type === "admin_chat").slice(0, 100),
          devChat: events.filter(e => e.type === "dev_chat").slice(-80)
        });
        return true;
      }
      if (req.method === "POST" && urlObject.pathname === "/roulette/api/admin/dev-chat") {
        const body = await readBody(req);
        const message = clean(body.text, 1800).trim();
        if (!message) { json(res, 400, { ok: false, error: "Напиши задачу для NEXUS DEV." }); return true; }
        if (typeof answerDevMessage !== "function") {
          json(res, 503, { ok: false, error: "ИИ-консоль пока не подключена." });
          return true;
        }
        const name = clean([user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || "Администратор", 100);
        await addEvent("dev_chat", { role: "user", userId: String(user.id), name, username: clean(user.username || "", 64), text: message });
        try {
          const answer = clean(await answerDevMessage(message, user), 3500);
          await addEvent("dev_chat", { role: "assistant", userId: "nexus-dev", name: "NEXUS DEV", text: answer });
          json(res, 200, { ok: true, answer });
        } catch (error) {
          console.error("NEXUS DEV assistant:", error.stack || error.message);
          json(res, 502, { ok: false, error: "ИИ не смог ответить: " + clean(error.message || error, 240) });
        }
        return true;
      }
      if (req.method === "POST" && urlObject.pathname === "/roulette/api/admin/chat") {
        const body = await readBody(req);
        const message = clean(body.text, 1800).trim();
        if (message.length < 1) { json(res, 400, { ok: false, error: "Напиши сообщение." }); return true; }
        const name = clean([user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || "Администратор", 100);
        await addEvent("admin_chat", { userId: String(user.id), name, username: clean(user.username || "", 64), text: message });
        json(res, 200, { ok: true, message: "Сообщение отправлено." });
        return true;
      }
      json(res, 404, { ok: false, error: "Маршрут админ-панели не найден." });
      return true;
    } catch (error) {
      console.error("NEXUS admin room API:", error.stack || error.message);
      json(res, 500, { ok: false, error: "Не удалось загрузить админ-комнату." });
      return true;
    }
  }
  return { handleHttp, logError: (userId, name, text) => addEvent("error", { userId: String(userId || ""), name: clean(name || "Пользователь", 100), text: clean(text, 1800) }) };
}
module.exports = { installAdminRoom };
