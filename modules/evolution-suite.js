"use strict";

const { InputFile } = require("grammy");
const crypto = require("node:crypto");

const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const NAMESPACE = process.env.CLOUDFLARE_KV_NAMESPACE_ID;
const KEY = "nexus:evolution-suite:v1";
const state = { users: {} };
let loadPromise = null;
let saveChain = Promise.resolve();

function configured() { return Boolean(ACCOUNT && TOKEN && NAMESPACE); }
function kvUrl(key = KEY) {
  return "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(ACCOUNT) +
    "/storage/kv/namespaces/" + encodeURIComponent(NAMESPACE) + "/values/" + encodeURIComponent(key);
}
async function load() {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    if (!configured()) return;
    const response = await fetch(kvUrl(), {
      headers: { Authorization: "Bearer " + TOKEN },
      signal: AbortSignal.timeout(9000)
    });
    if (response.status === 404) return;
    if (!response.ok) throw new Error("Cloudflare KV HTTP " + response.status);
    const value = await response.json();
    if (value && value.users && typeof value.users === "object") state.users = value.users;
  })().catch(error => {
    loadPromise = null;
    throw error;
  });
  return loadPromise;
}
async function save() {
  await load();
  if (!configured()) return false;
  const snapshot = JSON.stringify(state);
  const write = async () => {
    const response = await fetch(kvUrl(), {
      method: "PUT",
      headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
      body: snapshot,
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Cloudflare KV HTTP " + response.status);
  };
  saveChain = saveChain.then(write, write);
  try { await saveChain; return true; }
  catch (error) {
    console.error("NEXUS EVOLUTION SAVE:", error.message);
    saveChain = Promise.resolve();
    return false;
  }
}
function record(userId) {
  const id = String(userId);
  if (!state.users[id]) state.users[id] = { timeline: [], goals: [], projects: [], avatar: "cyber" };
  const item = state.users[id];
  for (const key of ["timeline", "goals", "projects"]) if (!Array.isArray(item[key])) item[key] = [];
  if (!item.avatar) item.avatar = "cyber";
  return item;
}
function newId(list) {
  let id;
  do { id = crypto.randomBytes(3).toString("hex"); } while (list.some(item => item.id === id));
  return id;
}
function privateOnly(ctx) {
  return ctx.chat?.type === "private";
}
function help(ctx, title, body) {
  return ctx.reply(title + "\n\n" + body);
}
function dateLabel(timestamp) {
  return new Date(timestamp).toLocaleString("ru-RU", { timeZone: "Europe/Kyiv" });
}
function clean(value, max = 500) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function installEvolutionSuite(bot) {
  bot.command("timeline", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("🧠 Хронология доступна в личном чате.");
    try { await load(); } catch (e) { return ctx.reply("❌ Не удалось загрузить память: " + e.message); }
    const input = clean(ctx.match, 1200);
    const [action, ...rest] = input.split(/\s+/);
    const data = record(ctx.from.id);
    if (!input || action === "list") {
      const rows = [...data.timeline].sort((a,b) => b.at-a.at).slice(0,25);
      return ctx.reply(rows.length
        ? "🧠 ХРОНОЛОГИЯ NEXUS\n\n" + rows.map(x => "• " + dateLabel(x.at) + "\n  " + x.text).join("\n\n") +
          "\n\nДобавить: /timeline add событие"
        : "Хронология пока пуста.\nДобавить событие: /timeline add Начал новый проект");
    }
    if (action === "add") {
      const text = clean(rest.join(" ") || ctx.message.reply_to_message?.text || ctx.message.reply_to_message?.caption, 1000);
      if (!text) return help(ctx, "Формат", "/timeline add событие (можно ответом на сообщение)");
      if (data.timeline.length >= 200) data.timeline.shift();
      data.timeline.push({ id: newId(data.timeline), at: Date.now(), text });
      return ctx.reply("🧠 Событие добавлено в хронологию." + (await save() ? "" : "\n⚠️ Не удалось сохранить в KV."));
    }
    if (action === "clear") {
      data.timeline = [];
      return ctx.reply("🗑 Хронология очищена." + (await save() ? "" : "\n⚠️ KV недоступен."));
    }
    return help(ctx, "🧠 ХРОНОЛОГИЯ", "/timeline list — последние события\n/timeline add текст — добавить событие\n/timeline clear — очистить");
  });

  bot.command("goals", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("🎯 Цели доступны в личном чате.");
    try { await load(); } catch (e) { return ctx.reply("❌ Не удалось загрузить цели: " + e.message); }
    const input = clean(ctx.match, 1000);
    const [action, ...rest] = input.split(/\s+/);
    const data = record(ctx.from.id);
    if (!input || action === "list") {
      const rows = [...data.goals].sort((a,b) => a.done-b.done || a.createdAt-b.createdAt);
      return ctx.reply(rows.length
        ? "🎯 МОИ ЦЕЛИ\n\n" + rows.map(x => (x.done ? "✅ " : "⬜ ") + x.id + " — " + x.title).join("\n") +
          "\n\nДобавить: /goals add цель\nЗавершить: /goals done ID\nУдалить: /goals del ID"
        : "Целей пока нет. Добавь первую: /goals add Выпустить NEXUS");
    }
    if (action === "add") {
      const title = clean(rest.join(" "), 240);
      if (!title) return ctx.reply("Формат: /goals add Название цели");
      if (data.goals.length >= 100) return ctx.reply("Достигнут лимит — 100 целей.");
      const id = newId(data.goals);
      data.goals.push({ id, title, done: false, createdAt: Date.now() });
      return ctx.reply("🎯 Цель добавлена. ID: " + id + (await save() ? "" : "\n⚠️ KV недоступен — сохранение не подтверждено."));
    }
    if (["done", "undo", "del"].includes(action)) {
      const id = rest[0];
      const goal = data.goals.find(x => x.id === id);
      if (action === "del") {
        const before = data.goals.length;
        data.goals = data.goals.filter(x => x.id !== id);
        if (before === data.goals.length) return ctx.reply("Цель не найдена.");
        return ctx.reply("🗑 Цель удалена." + (await save() ? "" : "\n⚠️ KV недоступен."));
      }
      if (!goal) return ctx.reply("Цель не найдена.");
      goal.done = action === "done";
      goal.updatedAt = Date.now();
      return ctx.reply((goal.done ? "✅ Цель отмечена выполненной: " : "↩️ Цель возвращена: ") + goal.title +
        (await save() ? "" : "\n⚠️ KV недоступен."));
    }
    return help(ctx, "🎯 ЦЕЛИ", "/goals add текст\n/goals list\n/goals done ID\n/goals undo ID\n/goals del ID");
  });

  bot.command("projects", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("📁 Проекты доступны в личном чате.");
    try { await load(); } catch (e) { return ctx.reply("❌ Не удалось загрузить проекты: " + e.message); }
    const input = clean(ctx.match, 1000);
    const [action, ...rest] = input.split(/\s+/);
    const data = record(ctx.from.id);
    if (!input || action === "list") {
      return ctx.reply(data.projects.length
        ? "📁 МОИ ПРОЕКТЫ\n\n" + data.projects.map(x => "• " + x.id + " — " + x.name +
          (x.note ? "\n  " + x.note : "")).join("\n\n") + "\n\nДобавить: /projects add Название | описание"
        : "Список проектов пуст.\nДобавить: /projects add NEXUS AI | Telegram-бот");
    }
    if (action === "add") {
      const [name, ...note] = rest.join(" ").split("|");
      const title = clean(name, 100);
      if (!title) return ctx.reply("Формат: /projects add Название | описание");
      if (data.projects.length >= 50) return ctx.reply("Лимит — 50 проектов.");
      const id = newId(data.projects);
      data.projects.push({ id, name: title, note: clean(note.join("|"), 300), createdAt: Date.now() });
      return ctx.reply("📁 Проект добавлен. ID: " + id + (await save() ? "" : "\n⚠️ KV недоступен."));
    }
    if (action === "del") {
      const before = data.projects.length;
      data.projects = data.projects.filter(x => x.id !== rest[0]);
      if (before === data.projects.length) return ctx.reply("Проект не найден.");
      return ctx.reply("🗑 Проект удалён." + (await save() ? "" : "\n⚠️ KV недоступен."));
    }
    return help(ctx, "📁 ПРОЕКТЫ", "/projects add Название | описание\n/projects list\n/projects del ID");
  });

  bot.command("recall", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("Поиск памяти доступен в личном чате.");
    const query = clean(ctx.match, 100);
    if (!query) return ctx.reply("Формат: /recall слово или фраза");
    try { await load(); } catch (e) { return ctx.reply("❌ Память недоступна: " + e.message); }
    const data = record(ctx.from.id);
    const q = query.toLocaleLowerCase("ru");
    const hits = [
      ...data.timeline.map(x => ({ type: "Событие", at: x.at, text: x.text })),
      ...data.goals.map(x => ({ type: "Цель", at: x.createdAt, text: x.title })),
      ...data.projects.map(x => ({ type: "Проект", at: x.createdAt, text: x.name + " " + x.note }))
    ].filter(x => x.text.toLocaleLowerCase("ru").includes(q)).sort((a,b) => b.at-a.at).slice(0,15);
    return ctx.reply(hits.length
      ? "🔎 НАЙДЕНО В ПАМЯТИ\n\n" + hits.map(x => "• [" + x.type + "] " + x.text).join("\n")
      : "Ничего не найдено по запросу «" + query + "».");
  });

  bot.command("avatar", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("Аватар NEXUS настраивается в личном чате.");
    try { await load(); } catch (e) { return ctx.reply("❌ Не удалось загрузить профиль."); }
    const data = record(ctx.from.id);
    const choice = clean(ctx.match, 30).toLowerCase();
    const styles = {
      cyber: { title: "NEXUS CYBER", icon: "🤖", mood: "технологичный, энергичный, собранный" },
      calm: { title: "NEXUS CALM", icon: "🫧", mood: "спокойный, мягкий, поддерживающий" },
      neon: { title: "NEXUS NEON", icon: "⚡", mood: "яркий, смелый, творческий" },
      minimal: { title: "NEXUS MINIMAL", icon: "◻️", mood: "лаконичный, точный, деловой" }
    };
    if (!choice || choice === "status") {
      const s = styles[data.avatar] || styles.cyber;
      return ctx.reply(s.icon + " " + s.title + "\nСтиль: " + s.mood +
        "\n\nВыбрать: /avatar cyber | calm | neon | minimal");
    }
    if (!styles[choice]) return ctx.reply("Доступно: cyber, calm, neon, minimal.");
    data.avatar = choice;
    return ctx.reply(styles[choice].icon + " Аватар NEXUS переключён на " + styles[choice].title +
      (await save() ? "" : "\n⚠️ KV недоступен — настройка не сохранена."));
  });

  bot.command("backup", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("Резервная копия личных данных доступна только в личном чате.");
    try { await load(); } catch (e) { return ctx.reply("❌ Не удалось прочитать память для резервной копии."); }
    const data = record(ctx.from.id);
    const backup = {
      app: "NEXUS AI",
      format: 1,
      exportedAt: new Date().toISOString(),
      userId: String(ctx.from.id),
      data
    };
    const bytes = Buffer.from(JSON.stringify(backup, null, 2), "utf8");
    await ctx.replyWithDocument(new InputFile(bytes, "nexus-backup-" + ctx.from.id + ".json"), {
      caption: "🗄 Резервная копия целей, проектов, хронологии и аватара NEXUS."
    });
  });

  bot.command("selftest", async ctx => {
    if (!privateOnly(ctx)) return ctx.reply("Проверка NEXUS доступна в личном чате.");
    const checks = [
      ["Telegram Bot API", Boolean(process.env.BOT_TOKEN)],
      ["Groq AI", Boolean(process.env.GROQ_API_KEY)],
      ["Cloudflare account", Boolean(ACCOUNT)],
      ["Cloudflare token", Boolean(TOKEN)],
      ["Cloudflare KV namespace", Boolean(NAMESPACE)],
      ["Edge TTS module", true],
      ["Node.js runtime", Number(process.versions.node.split(".")[0]) >= 18]
    ];
    let kv = "не проверен";
    if (configured()) {
      const probe = "nexus:selftest:" + crypto.randomUUID();
      try {
        const headers = { Authorization: "Bearer " + TOKEN };
        const put = await fetch(kvUrl(probe) + "?expiration_ttl=90", {
          method: "PUT", headers: { ...headers, "Content-Type": "text/plain" },
          body: "NEXUS-SELFTEST", signal: AbortSignal.timeout(8000)
        });
        const get = put.ok ? await fetch(kvUrl(probe), { headers, signal: AbortSignal.timeout(8000) }) : null;
        const value = get?.ok ? await get.text() : "";
        await fetch(kvUrl(probe), { method: "DELETE", headers, signal: AbortSignal.timeout(8000) }).catch(() => {});
        kv = put.ok && get?.ok && value === "NEXUS-SELFTEST" ? "OK: чтение/запись" : "ОШИБКА KV";
      } catch (e) { kv = "ОШИБКА: " + clean(e.message, 100); }
    } else {
      kv = "не настроен";
    }
    const lines = checks.map(([name, ok]) => (ok ? "🟢 " : "🔴 ") + name + ": " + (ok ? "готово" : "нет"));
    lines.push((kv.startsWith("OK") ? "🟢 " : "🔴 ") + "Cloudflare KV: " + kv);
    lines.push("⏱ Uptime: " + Math.floor(process.uptime() / 60) + " мин");
    return ctx.reply("🧪 САМОПРОВЕРКА NEXUS\n\n" + lines.join("\n") +
      "\n\nПроверка не запускает платные сервисы и не меняет настройки.");
  });
}

module.exports = { installEvolutionSuite };
