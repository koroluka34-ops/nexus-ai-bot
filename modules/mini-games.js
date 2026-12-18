"use strict";

const { InlineKeyboard } = require("grammy");

const sessions = new Map();
const scores = new Map();
const quizzes = [
  { q: "Сколько планет в Солнечной системе?", a: ["7", "8", "9", "10"], correct: 1, fact: "В Солнечной системе 8 планет." },
  { q: "Какой язык чаще всего используют для Android-приложений?", a: ["Kotlin", "HTML", "SQL", "CSS"], correct: 0, fact: "Kotlin — один из основных языков Android-разработки." },
  { q: "Сколько будет 12 × 8?", a: ["86", "92", "96", "108"], correct: 2, fact: "12 × 8 = 96." },
  { q: "Какая планета известна как Красная планета?", a: ["Венера", "Марс", "Юпитер", "Меркурий"], correct: 1, fact: "Красная планета — Марс." },
  { q: "Как называется столица Японии?", a: ["Киото", "Осака", "Токио", "Нагоя"], correct: 2, fact: "Столица Японии — Токио." }
];

function userKey(ctx) { return String(ctx.from?.id || "0"); }
function addScore(id, amount) { scores.set(id, (scores.get(id) || 0) + amount); }
function menuKeyboard() {
  return new InlineKeyboard()
    .text("✊ Камень / ножницы / бумага", "mg:rps").row()
    .text("🔢 Угадай число", "mg:guess").row()
    .text("🧠 Викторина", "mg:quiz").row()
    .text("🪙 Монетка", "mg:coin")
    .text("🎲 Кости", "mg:dice").row()
    .text("🏆 Мои очки", "mg:score");
}

function installMiniGames(bot) {
  bot.command(["games", "game"], async ctx => {
    return ctx.reply(
      "🎮 NEXUS MINI GAMES\n\n" +
      "Выбирай игру прямо здесь. За победы начисляются очки.\n" +
      "• Камень / ножницы / бумага\n• Угадай число\n• Викторина\n• Монетка и кости",
      { reply_markup: menuKeyboard() }
    );
  });

  bot.callbackQuery("mg:menu", async ctx => {
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("🎮 NEXUS MINI GAMES\nВыбирай игру:", { reply_markup: menuKeyboard() }).catch(() => {});
  });

  bot.callbackQuery("mg:rps", async ctx => {
    await ctx.answerCallbackQuery();
    const keyboard = new InlineKeyboard()
      .text("🪨 Камень", "mg:rps:rock")
      .text("📄 Бумага", "mg:rps:paper")
      .text("✂️ Ножницы", "mg:rps:scissors").row()
      .text("⬅️ В меню", "mg:menu");
    return ctx.editMessageText("✊ КАМЕНЬ · БУМАГА · НОЖНИЦЫ\nТвой ход:", { reply_markup: keyboard }).catch(() => {});
  });

  bot.callbackQuery(/^mg:rps:(rock|paper|scissors)$/, async ctx => {
    const user = ctx.match[1];
    const choices = ["rock", "paper", "scissors"];
    const botChoice = choices[Math.floor(Math.random() * choices.length)];
    const names = { rock: "🪨 Камень", paper: "📄 Бумага", scissors: "✂️ Ножницы" };
    const win = { rock: "scissors", paper: "rock", scissors: "paper" };
    const result = user === botChoice ? "Ничья." : win[user] === botChoice ? "Ты победил! +3 очка." : "Я победил. Попробуй ещё!";
    if (win[user] === botChoice) addScore(userKey(ctx), 3);
    const keyboard = new InlineKeyboard().text("🔁 Ещё раунд", "mg:rps").row().text("🎮 В меню", "mg:menu");
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("✊ Твой выбор: " + names[user] + "\n🤖 Мой выбор: " + names[botChoice] + "\n\n" + result, { reply_markup: keyboard }).catch(() => {});
  });

  bot.callbackQuery("mg:guess", async ctx => {
    const target = 1 + Math.floor(Math.random() * 6);
    sessions.set(userKey(ctx), { type: "guess", target, tries: 0, expiresAt: Date.now() + 120000 });
    const keyboard = new InlineKeyboard();
    for (let n = 1; n <= 6; n++) keyboard.text(String(n), "mg:guess:" + n);
    keyboard.row().text("🎮 В меню", "mg:menu");
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("🔢 Я загадал число от 1 до 6. У тебя три попытки!", { reply_markup: keyboard }).catch(() => {});
  });

  bot.callbackQuery(/^mg:guess:([1-6])$/, async ctx => {
    const id = userKey(ctx);
    const session = sessions.get(id);
    await ctx.answerCallbackQuery();
    if (!session || session.type !== "guess" || session.expiresAt < Date.now()) {
      sessions.delete(id);
      return ctx.editMessageText("Раунд закончился. Начни новый!", { reply_markup: new InlineKeyboard().text("🔁 Играть", "mg:guess").text("🎮 Меню", "mg:menu") }).catch(() => {});
    }
    session.tries++;
    const guess = Number(ctx.match[1]);
    if (guess === session.target) {
      addScore(id, 5);
      sessions.delete(id);
      return ctx.editMessageText("🎉 Угадал! Это было число " + session.target + ". +5 очков!", { reply_markup: new InlineKeyboard().text("🔁 Ещё раз", "mg:guess").text("🎮 Меню", "mg:menu") }).catch(() => {});
    }
    if (session.tries >= 3) {
      sessions.delete(id);
      return ctx.editMessageText("Не угадал! Я загадал " + session.target + ". Попробуешь ещё?", { reply_markup: new InlineKeyboard().text("🔁 Ещё раз", "mg:guess").text("🎮 Меню", "mg:menu") }).catch(() => {});
    }
    const keyboard = new InlineKeyboard();
    for (let n = 1; n <= 6; n++) keyboard.text(String(n), "mg:guess:" + n);
    keyboard.row().text("🎮 В меню", "mg:menu");
    return ctx.editMessageText("Мимо! Осталось попыток: " + (3 - session.tries) + ".", { reply_markup: keyboard }).catch(() => {});
  });

  bot.callbackQuery("mg:quiz", async ctx => {
    const q = quizzes[Math.floor(Math.random() * quizzes.length)];
    sessions.set(userKey(ctx), { type: "quiz", question: q, expiresAt: Date.now() + 120000 });
    const keyboard = new InlineKeyboard();
    q.a.forEach((answer, i) => keyboard.text(answer, "mg:quiz:" + i).row());
    keyboard.text("🎮 В меню", "mg:menu");
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("🧠 ВИКТОРИНА\n\n" + q.q, { reply_markup: keyboard }).catch(() => {});
  });

  bot.callbackQuery(/^mg:quiz:([0-3])$/, async ctx => {
    const id = userKey(ctx);
    const session = sessions.get(id);
    await ctx.answerCallbackQuery();
    if (!session || session.type !== "quiz" || session.expiresAt < Date.now()) {
      sessions.delete(id);
      return ctx.editMessageText("Вопрос уже устарел. Запусти новую викторину.", { reply_markup: new InlineKeyboard().text("🧠 Новая викторина", "mg:quiz").text("🎮 Меню", "mg:menu") }).catch(() => {});
    }
    const correct = Number(ctx.match[1]) === session.question.correct;
    if (correct) addScore(id, 2);
    sessions.delete(id);
    return ctx.editMessageText((correct ? "✅ Правильно! +2 очка.\n" : "❌ Неверно.\n") + session.question.fact, {
      reply_markup: new InlineKeyboard().text("🧠 Следующий вопрос", "mg:quiz").text("🎮 Меню", "mg:menu")
    }).catch(() => {});
  });

  bot.callbackQuery("mg:coin", async ctx => {
    const side = Math.random() < 0.5 ? "Орёл 🦅" : "Решка 🪙";
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("🪙 Монетка подброшена!\n\nВыпало: " + side, { reply_markup: new InlineKeyboard().text("🔁 Ещё раз", "mg:coin").text("🎮 Меню", "mg:menu") }).catch(() => {});
  });

  bot.callbackQuery("mg:dice", async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.replyWithDice("🎲").catch(() => {});
    return ctx.editMessageText("🎲 Кости! Бросок отправлен отдельным сообщением.", { reply_markup: new InlineKeyboard().text("🔁 Ещё бросок", "mg:dice").text("🎮 Меню", "mg:menu") }).catch(() => {});
  });

  bot.callbackQuery("mg:score", async ctx => {
    await ctx.answerCallbackQuery();
    return ctx.editMessageText("🏆 Твои очки: " + (scores.get(userKey(ctx)) || 0) + "\n\nОчки действуют до перезапуска NEXUS.", { reply_markup: new InlineKeyboard().text("🎮 В меню", "mg:menu") }).catch(() => {});
  });
}

module.exports = { installMiniGames };
