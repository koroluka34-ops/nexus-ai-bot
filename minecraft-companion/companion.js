require("dotenv").config({ path: require("node:path").join(__dirname, ".env") });

const readline = require("node:readline");
const mineflayer = require("mineflayer");
const { pathfinder, Movements, goals } = require("mineflayer-pathfinder");

const HOST = process.env.MC_HOST || "127.0.0.1";
const PORT = Number(process.env.MC_PORT || 25565);
const OWNER = String(process.env.MC_OWNER || "").trim().toLowerCase();
const BOT_NAME = process.env.MC_BOT_NAME || "NEXUS";
const VERSION = "26.3";

if (!OWNER) {
  console.error("Не задан MC_OWNER. Откройте .env.example и укажите точный игровой ник владельца.");
  process.exit(1);
}

let bot;
let ownerEntity;
let followTask;
let reconnectTimer;
let shuttingDown = false;

function log(...args) {
  console.log(new Date().toLocaleTimeString(), ...args);
}

function install26_3TickEndCompatibility(client) {
  // Workaround for vanilla 26.3 servers expecting client_tick_end after movement.
  const originalWrite = client.write.bind(client);
  client.write = (name, packet) => {
    const result = originalWrite(name, packet);
    if (["position", "position_look", "look", "flying"].includes(name)) {
      try { originalWrite("tick_end", {}); } catch {}
    }
    return result;
  };
}

function say(message) {
  if (!bot || !bot.player) return;
  bot.chat(String(message).slice(0, 240));
}

function stopFollowing() {
  if (followTask) clearInterval(followTask);
  followTask = null;
  if (bot?.pathfinder) bot.pathfinder.setGoal(null);
}

function followOwner() {
  if (!bot?.entity || !ownerEntity) {
    say("Пока не вижу тебя рядом. Подойди поближе.");
    return;
  }
  stopFollowing();
  const movements = new Movements(bot);
  movements.canDig = false;
  movements.allow1by1towers = false;
  bot.pathfinder.setMovements(movements);
  bot.pathfinder.setGoal(new goals.GoalFollow(ownerEntity, 2), true);
  say("Я рядом, пошли вместе!");
}

function handleOwnerCommand(username, message) {
  if (username.toLowerCase() !== OWNER) return;
  const text = message.trim().toLowerCase();
  if (!text.startsWith("!nexus")) return;
  const command = text.slice("!nexus".length).trim();

  if (command === "follow" || command === "иди за мной" || command === "за мной") {
    followOwner();
  } else if (command === "stop" || command === "стой") {
    stopFollowing();
    say("Остановился.");
  } else if (command === "come" || command === "ко мне") {
    if (!ownerEntity || !bot.entity) return say("Не могу найти тебя.");
    const p = ownerEntity.position;
    bot.pathfinder.setGoal(new goals.GoalNear(p.x, p.y, p.z, 1));
    say("Иду к тебе!");
  } else if (command === "status" || command === "статус") {
    const p = bot.entity?.position;
    say(p ? `Я здесь: X ${Math.floor(p.x)}, Y ${Math.floor(p.y)}, Z ${Math.floor(p.z)}. Жив: ${bot.health > 0 ? "да" : "нет"}.` : "Пока загружаюсь.");
  } else if (command === "help" || command === "помощь") {
    say("Команды: !nexus follow — идти за тобой; !nexus stop — остановиться; !nexus come — подойти; !nexus status — координаты.");
  }
}

function connect() {
  if (shuttingDown) return;
  log(`Подключаюсь к Minecraft Java ${VERSION}: ${HOST}:${PORT}`);
  bot = mineflayer.createBot({
    host: HOST,
    port: PORT,
    username: process.env.MC_EMAIL || undefined,
    auth: "microsoft",
    profilesFolder: require("node:path").join(__dirname, ".auth"),
    version: VERSION,
    hideErrors: false
  });

  bot.loadPlugin(pathfinder);

  bot.once("login", () => {
    try { install26_3TickEndCompatibility(bot._client); } catch (e) {
      log("Не удалось включить совместимость 26.3:", e.message);
    }
    log("Вход выполнен. Если появится код Microsoft, заверши авторизацию в браузере.");
  });

  bot.once("spawn", () => {
    log("NEXUS появился в мире. Напиши в Minecraft: !nexus help");
    say("Я подключился! Напиши !nexus help, чтобы увидеть команды.");
    const movements = new Movements(bot);
    movements.canDig = false;
    bot.pathfinder.setMovements(movements);
    ownerEntity = Object.values(bot.players).find((player) => player.username.toLowerCase() === OWNER)?.entity || null;
  });

  bot.on("playerJoined", (player) => {
    if (player.username.toLowerCase() === OWNER) {
      ownerEntity = bot.players[OWNER]?.entity || null;
      log("Владелец вошёл в мир.");
    }
  });

  bot.on("entityMoved", (entity) => {
    if (entity?.type === "player" && entity.username?.toLowerCase() === OWNER) {
      ownerEntity = entity;
    }
  });

  bot.on("chat", (username, message) => handleOwnerCommand(username, message));
  bot.on("whisper", (username, message) => handleOwnerCommand(username, message));

  bot.on("kicked", (reason) => log("Сервер отключил NEXUS:", reason));
  bot.on("error", (error) => log("Ошибка Minecraft:", error.message));
  bot.on("end", () => {
    stopFollowing();
    ownerEntity = null;
    if (!shuttingDown) {
      log("Соединение потеряно. Повторная попытка через 10 секунд.");
      reconnectTimer = setTimeout(connect, 10000);
    }
  });
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.on("line", (line) => {
  const text = line.trim();
  if (text === "/quit") {
    shuttingDown = true;
    clearTimeout(reconnectTimer);
    stopFollowing();
    bot?.quit("NEXUS выключается");
    rl.close();
    process.exit(0);
  }
  if (text && bot?.player) say(text);
});

process.on("SIGINT", () => {
  shuttingDown = true;
  clearTimeout(reconnectTimer);
  stopFollowing();
  bot?.quit("NEXUS выключается");
  process.exit(0);
});

connect();
