const STICKER_SET_NAME = "Nevssky";

// Отправляет стикеры из личного набора владельца. Реакции-эмодзи не затрагиваются.
const CUES = [
  { re: /(ахах|хаха|смешно|ржу|лол|😂|🤣)/iu, emoji: ["😂", "🤣", "😹"] },
  { re: /(груст|печал|жалко|сочувств|😢|😭)/iu, emoji: ["😢", "😭", "🥺"] },
  { re: /(спасибо|благодар|красава|молодец|❤️|❤|🥰)/iu, emoji: ["❤️", "❤", "🥰", "👍"] },
  { re: /(привет|здравствуй|доброе утро|добрый вечер|👋)/iu, emoji: ["👋", "😊"] },
  { re: /(удив|неожидан|ого|ничего себе|😳|😮)/iu, emoji: ["😳", "😮", "🤯"] },
  { re: /(злой|бесит|разозл|😡|🤬)/iu, emoji: ["😡", "🤬"] },
  { re: /(люблю|обнимаю|мил|❤️|💕)/iu, emoji: ["❤️", "💕", "🥰"] }
];

function chooseSticker(stickers, sourceText) {
  if (!Array.isArray(stickers) || stickers.length === 0) return null;
  const cue = CUES.find(item => item.re.test(sourceText));
  // Even on a matching emotion, a sticker is occasional, not automatic.
  if (cue && Math.random() < 0.18) {
    const matched = stickers.filter(sticker => cue.emoji.includes(sticker.emoji));
    const candidates = matched.length ? matched : stickers;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  // For ordinary replies, keep stickers rare.
  if (Math.random() > 0.07) return null;
  return stickers[Math.floor(Math.random() * stickers.length)];
}

function installPersonalStickerPack(bot) {
  let cachedStickers = null;
  let loadedAt = 0;
  let loading = null;

  async function getStickers() {
    if (cachedStickers && Date.now() - loadedAt < 30 * 60 * 1000) return cachedStickers;
    if (!loading) {
      loading = bot.api.getStickerSet(STICKER_SET_NAME)
        .then(set => {
          cachedStickers = Array.isArray(set.stickers) ? set.stickers : [];
          loadedAt = Date.now();
          console.log("NEXUS sticker pack loaded:", set.name, cachedStickers.length);
          return cachedStickers;
        })
        .catch(error => {
          console.error("NEXUS sticker pack:", error.description || error.message);
          return cachedStickers || [];
        })
        .finally(() => { loading = null; });
    }
    return loading;
  }

  const lastStickerAt = new Map();
  async function maybeSend(ctx, question, answer) {
    try {
      const userId = String(ctx.from?.id || ctx.chat?.id || "");
      const now = Date.now();
      // At least 45 seconds between automatic stickers for the same user.
      if (now - Number(lastStickerAt.get(userId) || 0) < 45_000) return;
      const stickers = await getStickers();
      const sticker = chooseSticker(stickers, String(question || "") + "\n" + String(answer || ""));
      if (!sticker) return;
      await ctx.api.sendSticker(ctx.chat.id, sticker.file_id);
      lastStickerAt.set(userId, now);
      if (lastStickerAt.size > 2000) {
        const first = lastStickerAt.keys().next().value;
        if (first) lastStickerAt.delete(first);
      }
    } catch (error) {
      console.error("NEXUS sticker send:", error.description || error.message);
    }
  }

  return { maybeSend, getStickers };
}

module.exports = { installPersonalStickerPack };
