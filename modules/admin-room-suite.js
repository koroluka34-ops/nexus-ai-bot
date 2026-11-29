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
  loaded = true;
  if (!ready()) return;
  try {
    const r = await fetch(url(), { headers: { Authorization: "Bearer " + TOKEN }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const v = await r.json();
    state.events = Array.isArray(v.events) ? v.events.slice(-200) : [];
  } catch (e) { console.error("NEXUS admin room load:", e.message); }
}
async function save() {
  if (!ready()) return false;
  const snapshot = JSON.stringify({ events: state.events.slice(-200) });
  chain = chain.then(async () => {
    const r = await fetch(url(), { method: "PUT", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: snapshot, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("KV HTTP " + r.status);
  });
  try { await chain; return true; } catch (e) { console.error("NEXUS admin room save:", e.message); return false; }
}
function clean(value, max = 1000) { return String(value || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").slice(0, max); }
function escape(value) { return clean(value, 4000).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
async function addEvent(type, data) {
  await load();
  state.events.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), type, ...data });
  state.events = state.events.slice(-200);
  await save();
}
function formatEvent(e) {
  const date = new Date(e.at).toLocaleString("ru-RU", { timeZone: "Europe/Kyiv" });
  if (e.type === "question") return "💬 <b>" + escape(e.name) + "</b> " + (e.username ? "(@" + escape(e.username) + ")" : "") + " · <code>" + escape(e.userId) + "</code>\n" + escape(e.text) + "\n<small>" + escape(date) + "</small>";
  if (e.type === "error") return "🚨 <b>ОШИБКА</b> · " + escape(e.name || "Пользователь") + " · <code>" + escape(e.userId || "") + "</code>\n" + escape(e.text) + "\n<small>" + escape(date) + "</small>";
  return "🛡 <b>" + escape(e.name) + "</b>: " + escape(e.text) + "\n<small>" + escape(date) + "</small>";
}
function installAdminRoom(bot, isAdmin) {
  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    const privateUser = ctx.chat?.type === "private" && ctx.from && !ctx.from.is_bot;
    const text = String(msg?.text || msg?.caption || "").trim();
    const isCommand = /^\//.test(text);
    if (privateUser && text && !isCommand) {
      await addEvent("question", {
        userId: String(ctx.from.id),
        name: clean([ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || "Пользователь", 100),
        username: clean(ctx.from.username || "", 64),
        text: clean(text, 1200)
      });
    }
    try { await next(); }
    catch (error) {
      if (privateUser) await addEvent("error", {
        userId: String(ctx.from.id),
        name: clean(ctx.from.first_name || "Пользователь", 80),
        text: clean(error?.stack || error?.message || error, 1800)
      });
      throw error;
    }
  });

  bot.command("adminroom", async ctx => {
    if (!await isAdmin(ctx.from.id)) return ctx.reply("⛔ Комната доступна только администрации NEXUS.");
    await load();
    const requested = Math.max(1, Math.min(25, Number(String(ctx.match || "").trim()) || 15));
    const events = state.events.slice(-requested);
    if (!events.length) return ctx.reply("📭 Пока нет записей. Новые вопросы пользователей и ошибки появятся здесь.");
    const chunks = [];
    let current = "🔐 <b>NEXUS ADMIN ROOM</b>\nПоследние " + events.length + " событий\n\n";
    for (const event of events) {
      const item = formatEvent(event) + "\n\n";
      if ((current + item).length > 3800) { chunks.push(current); current = ""; }
      current += item;
    }
    if (current) chunks.push(current);
    for (const chunk of chunks) await ctx.reply(chunk, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });

  bot.command("adminchat", async ctx => {
    if (!await isAdmin(ctx.from.id)) return ctx.reply("⛔ Чат доступен только администрации NEXUS.");
    const text = clean(String(ctx.match || "").trim(), 2500);
    if (!text) return ctx.reply("Напиши сообщение: /adminchat Всем привет!");
    const name = clean([ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || "Администратор", 100);
    await addEvent("admin", { userId: String(ctx.from.id), name, text });
    const admins = (await bot.api.getMe().then(() => [] ).catch(() => []));
    const ids = await bot.api.getChatAdministrators?.(ctx.chat.id).catch(() => []) || [];
    const recipients = new Set([String(ctx.from.id)]);
    // The injected admin predicate validates senders; the registered administrator list is supplied by env for broadcast.
    const configured = String(process.env.ADMIN_ID || process.env.OWNER_ID || "");
    if (/^\d{5,20}$/.test(configured)) recipients.add(configured);
    for (const member of ids) if (member.user?.id && await isAdmin(member.user.id)) recipients.add(String(member.user.id));
    const results = await Promise.allSettled([...recipients].filter(id => id !== String(ctx.from.id)).map(id =>
      bot.api.sendMessage(id, "🛡 <b>Чат администрации NEXUS</b>\n" + escape(name) + ": " + escape(text), { parse_mode: "HTML" })
    ));
    await ctx.reply("✅ Сообщение записано в комнату. Доставлено администраторам: " + results.filter(x => x.status === "fulfilled").length + ".");
  });
}
module.exports = { installAdminRoom };
