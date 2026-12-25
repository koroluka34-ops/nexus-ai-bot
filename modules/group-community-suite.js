"use strict";

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"]/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[ch]));
}

function installGroupCommunitySuite(bot, options = {}) {
  const readKvJson = options.readKvJson || (async (_key, fallback) => fallback);
  const writeKvJson = options.writeKvJson || (async () => false);
  const getNexusAdmins = options.getNexusAdmins || (async () => []);

  async function requireGroupAdmin(ctx) {
    if (!["group", "supergroup"].includes(ctx.chat?.type)) {
      await ctx.reply("Эта команда работает только в группе.");
      return false;
    }
    try {
      const member = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
      if (["creator", "administrator"].includes(member.status)) return true;
    } catch (error) {
      await ctx.reply("Не удалось проверить права Telegram: " + String(error.description || error.message).slice(0, 180));
      return false;
    }
    await ctx.reply("⛔ Команда доступна администраторам этой группы.");
    return false;
  }

  function repliedUser(ctx) {
    const user = ctx.message?.reply_to_message?.from;
    return user && !user.is_bot ? user : null;
  }

  async function readList(key) {
    const value = await readKvJson(key, []);
    return Array.isArray(value) ? value : [];
  }

  const pendingReports = new Map();

  async function saveReport(ctx, text) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const user = ctx.from || {};
    const report = {
      id, chatId: String(ctx.chat.id), chatTitle: String(ctx.chat.title || "Группа").slice(0, 100),
      authorId: String(user.id), author: String(user.username ? "@" + user.username : user.first_name || "Участник").slice(0, 100),
      text: String(text).trim().slice(0, 2500), targetId: ctx.message?.reply_to_message?.from?.id ? String(ctx.message.reply_to_message.from.id) : null,
      createdAt: new Date().toISOString(), status: "open", moderatorId: null
    };
    const key = "nexus:group:reports:" + ctx.chat.id;
    const reports = await readList(key);
    reports.unshift(report);
    if (!await writeKvJson(key, reports.slice(0, 200))) return ctx.reply("❌ Не удалось сохранить репорт. Попробуй позже.");
    await ctx.reply("✅ Жалоба зарегистрирована. Номер: <code>" + escapeHtml(id) + "</code>\nМодераторы смогут открыть её командой /reports.", { parse_mode: "HTML" });
    const admins = await getNexusAdmins().catch(() => []);
    const notice = "🚩 <b>Новая жалоба в группе</b>\nГруппа: " + escapeHtml(report.chatTitle) +
      "\nОт: " + escapeHtml(report.author) + "\nID: <code>" + escapeHtml(id) + "</code>\n\n" + escapeHtml(report.text) +
      (report.targetId ? "\n\nID участника: <code>" + escapeHtml(report.targetId) + "</code>" : "") +
      "\n\nОткрой /reports в группе для рассмотрения.";
    await Promise.allSettled(admins.map(adminId => ctx.api.sendMessage(adminId, notice, { parse_mode: "HTML" })));
  }

  bot.command("report", async ctx => {
    if (!["group", "supergroup"].includes(ctx.chat?.type)) return ctx.reply("Отправляй репорт в той группе, где произошло нарушение.");
    const text = String(ctx.match || "").trim();
    if (text.length < 8) {
      pendingReports.set(String(ctx.chat.id) + ":" + String(ctx.from.id), {
        targetId: ctx.message?.reply_to_message?.from?.id ? String(ctx.message.reply_to_message.from.id) : null,
        startedAt: Date.now()
      });
      return ctx.reply("📝 <b>ФОРМА ЖАЛОБЫ</b>\n\nОпиши, что произошло, следующим сообщением. Если жалоба на конкретное сообщение — сначала ответь на него командой /report.", { parse_mode: "HTML" });
    }
    return saveReport(ctx, text);
  });

  bot.on("message:text", async (ctx, next) => {
    if (!["group", "supergroup"].includes(ctx.chat?.type) || !ctx.from) return next();
    const key = String(ctx.chat.id) + ":" + String(ctx.from.id);
    const pending = pendingReports.get(key);
    if (!pending) return next();
    pendingReports.delete(key);
    if (Date.now() - pending.startedAt > 10 * 60 * 1000) return ctx.reply("⌛ Форма жалобы устарела. Отправь /report ещё раз.");
    const text = String(ctx.message.text || "").trim();
    if (text.startsWith("/")) return ctx.reply("Сначала отправь описание жалобы обычным сообщением или начни заново через /report.");
    if (pending.targetId) {
      const original = ctx.message;
      ctx.message = { ...original, reply_to_message: { from: { id: Number(pending.targetId) } } };
      try { await saveReport(ctx, text); } finally { ctx.message = original; }
    } else {
      await saveReport(ctx, text);
    }
  });

  bot.command("reports", async ctx => {
    if (!await requireGroupAdmin(ctx)) return;
    const reports = await readList("nexus:group:reports:" + ctx.chat.id);
    const open = reports.filter(item => item.status === "open").slice(0, 15);
    if (!open.length) return ctx.reply("📭 Открытых жалоб нет.");
    const lines = open.map(item => "• <code>" + escapeHtml(item.id) + "</code> — " + escapeHtml(item.author) +
      (item.targetId ? " → ID " + escapeHtml(item.targetId) : "") + "\n" + escapeHtml(item.text.slice(0, 240)));
    await ctx.reply("🚩 <b>ОТКРЫТЫЕ ЖАЛОБЫ</b>\n\n" + lines.join("\n\n") +
      "\n\nЗакрыть: /report_done ID", { parse_mode: "HTML" });
  });

  bot.command("report_done", async ctx => {
    if (!await requireGroupAdmin(ctx)) return;
    const id = String(ctx.match || "").trim().split(/\s+/)[0];
    if (!id) return ctx.reply("Использование: /report_done ID");
    const key = "nexus:group:reports:" + ctx.chat.id;
    const reports = await readList(key);
    const report = reports.find(item => item.id === id);
    if (!report) return ctx.reply("Жалоба с таким ID не найдена.");
    report.status = "closed";
    report.moderatorId = String(ctx.from.id);
    report.closedAt = new Date().toISOString();
    if (!await writeKvJson(key, reports)) return ctx.reply("Не удалось сохранить изменение.");
    await ctx.reply("✅ Жалоба " + id + " закрыта.");
  });

  bot.command("reprimand", async ctx => {
    if (!await requireGroupAdmin(ctx)) return;
    const target = repliedUser(ctx);
    if (!target) return ctx.reply("Ответь командой /reprimand на сообщение участника. Можно добавить причину.");
    const key = "nexus:group:reprimands:" + ctx.chat.id + ":" + target.id;
    const entries = await readList(key);
    entries.push({ at: new Date().toISOString(), by: String(ctx.from.id), reason: String(ctx.match || "").trim().slice(0, 300) });
    if (!await writeKvJson(key, entries)) return ctx.reply("❌ Не удалось сохранить выговор.");
    await ctx.reply("📕 " + escapeHtml(target.first_name || "Участник") + " получил выговор. Всего: " + entries.length + ".", { parse_mode: "HTML" });
  });

  bot.command("reprimands", async ctx => {
    if (!await requireGroupAdmin(ctx)) return;
    const target = repliedUser(ctx);
    if (!target) return ctx.reply("Ответь командой /reprimands на сообщение участника.");
    const entries = await readList("nexus:group:reprimands:" + ctx.chat.id + ":" + target.id);
    await ctx.reply("📕 <b>ВЫГОВОРЫ: " + escapeHtml(target.first_name || "Участник") + "</b>\n" +
      (entries.length ? entries.map((entry, index) => (index + 1) + ". " + escapeHtml(new Date(entry.at).toLocaleString("ru-RU")) + (entry.reason ? " — " + escapeHtml(entry.reason) : "")).join("\n") : "Выговоров нет."), { parse_mode: "HTML" });
  });

  bot.command("clearreprimands", async ctx => {
    if (!await requireGroupAdmin(ctx)) return;
    const target = repliedUser(ctx);
    if (!target) return ctx.reply("Ответь командой /clearreprimands на сообщение участника.");
    if (!await writeKvJson("nexus:group:reprimands:" + ctx.chat.id + ":" + target.id, [])) return ctx.reply("Не удалось очистить выговоры.");
    await ctx.reply("✅ Выговоры участника очищены.");
  });

  console.log("NEXUS GROUP COMMUNITY: reports and reprimands enabled");
}

module.exports = { installGroupCommunitySuite };
