require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Error: BOT_TOKEN is not set in environment variables.');
  process.exit(1);
}
const bot = new Telegraf(token);

bot.start((ctx) => {
  ctx.reply('👋 Welcome! I am your friendly bot. Use /help to see commands.', Markup.inlineKeyboard([
    Markup.button.callback('Say Hello', 'say_hello')
  ]));
});

bot.help((ctx) => {
  ctx.reply('Available commands:\n/start - Start the bot\n/help - Show this help message\n/echo <text> - Echo the text back');
});

bot.command('echo', (ctx) => {
  const text = ctx.message.text.split(' ').slice(1).join(' ');
  if (text) {
    ctx.reply(`🔁 ${text}`);
  } else {
    ctx.reply('Usage: /echo <text>');
  }
});

bot.action('say_hello', (ctx) => {
  ctx.answerCbQuery('Hello! 👋');
  ctx.reply('Hello from the inline button! 🎉');
});

bot.on('text', (ctx) => {
  // Echo any non‑command text
  ctx.reply(`You said: "${ctx.message.text}"`);
});

bot.catch((err, ctx) => {
  console.error(`Error for ${ctx.updateType}`, err);
});

bot.launch().then(() => console.log('Bot started'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
