require('dotenv').config();
const { Telegraf } = require('telegraf');
const fs = require('fs');
const path = require('path');

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Error: BOT_TOKEN is not set in environment variables.');
  process.exit(1);
}

const bot = new Telegraf(token);

// Load quotes
let quotes = [];
try {
  const data = fs.readFileSync(path.join(__dirname, 'quotes.json'), 'utf8');
  quotes = JSON.parse(data);
} catch (err) {
  console.warn('Could not load quotes.json, /quote command will be unavailable.');
}

// /start command
bot.start((ctx) => {
  ctx.reply('👋 Hello! I am a simple echo bot.\nSend me any text and I will repeat it.\nUse /help to see commands.');
});

// /help command
bot.help((ctx) => {
  ctx.reply('/start – start interaction\n/help – list commands\n/quote – get a random inspirational quote');
});

// Echo any text message (ignore commands)
bot.on('text', (ctx) => {
  const text = ctx.message.text;
  if (text.startsWith('/')) return; // already handled as command
  ctx.reply(`🔁 You said: ${text}`);
});

// /quote command
bot.command('quote', (ctx) => {
  if (quotes.length === 0) {
    ctx.reply('❌ No quotes available.');
    return;
  }
  const random = quotes[Math.floor(Math.random() * quotes.length)];
  ctx.reply(`💡 \"${random}\"`);
});

// Global error handling
bot.catch((err, ctx) => {
  console.error(`Bot error for ${ctx.updateType}`, err);
});

// Launch bot
bot.launch()
  .then(() => console.log('🤖 Bot started'))
  .catch((err) => {
    console.error('Failed to launch bot:', err);
    process.exit(1);
  });

// Graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
