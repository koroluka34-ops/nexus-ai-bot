const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods: ["GET", "POST"] } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes("localhost") ? false : { rejectUnauthorized: false } });
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET is required");
app.use(helmet());
app.use(cors({ origin: true }));
app.use(express.json({ limit: "32kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const tokenFor = user => jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });
const auth = asyncRoute(async (req, res, next) => {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try { req.user = jwt.verify(token, JWT_SECRET); } catch { return res.status(401).json({ error: "Требуется вход в аккаунт" }); }
  next();
});
const isMember = async (conversationId, userId) => {
  const r = await pool.query("SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [conversationId, userId]);
  return r.rowCount > 0;
};

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY, username VARCHAR(24) UNIQUE NOT NULL,
      display_name VARCHAR(48) NOT NULL, password_hash TEXT NOT NULL,
      avatar_url TEXT, bio VARCHAR(160) NOT NULL DEFAULT '', phone VARCHAR(24), birthday DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_seen TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id BIGSERIAL PRIMARY KEY, kind VARCHAR(8) NOT NULL DEFAULT 'direct',
      title VARCHAR(80), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id BIGINT REFERENCES conversations(id) ON DELETE CASCADE,
      user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(conversation_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY, conversation_id BIGINT REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
      body VARCHAR(4000) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id,id);
  `);
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS bio VARCHAR(160) NOT NULL DEFAULT ''");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(24)");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday DATE");
}

app.get("/health", (req, res) => res.json({ ok: true, service: "NEXUS Chat API", time: new Date().toISOString() }));
app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const displayName = String(req.body.displayName || username).trim();
  const password = String(req.body.password || "");
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: "Логин: 3–24 символа, латиница, цифры и _" });
  if (displayName.length < 1 || displayName.length > 48) return res.status(400).json({ error: "Имя должно быть до 48 символов" });
  if (password.length < 10 || password.length > 128) return res.status(400).json({ error: "Пароль должен содержать от 10 до 128 символов" });
  const hash = await bcrypt.hash(password, 12);
  try {
    const r = await pool.query("INSERT INTO users(username,display_name,password_hash) VALUES($1,$2,$3) RETURNING id,username,display_name,created_at", [username, displayName, hash]);
    const user = r.rows[0];
    res.status(201).json({ token: tokenFor(user), user });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "Этот логин уже занят" });
    throw e;
  }
}));
app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const r = await pool.query("SELECT id,username,display_name,password_hash FROM users WHERE username=$1", [username]);
  if (!r.rowCount || !(await bcrypt.compare(String(req.body.password || ""), r.rows[0].password_hash))) return res.status(401).json({ error: "Неверный логин или пароль" });
  const u = r.rows[0];
  await pool.query("UPDATE users SET last_seen=NOW() WHERE id=$1", [u.id]);
  res.json({ token: tokenFor(u), user: { id: u.id, username: u.username, display_name: u.display_name } });
}));
app.get("/api/me", auth, asyncRoute(async (req, res) => {
  const r = await pool.query("SELECT id,username,display_name,avatar_url,bio,phone,birthday,created_at,last_seen FROM users WHERE id=$1", [req.user.sub]);
  if (!r.rowCount) return res.status(404).json({ error: "Аккаунт не найден" });
  res.json({ user: r.rows[0] });
}));
app.put("/api/me", auth, asyncRoute(async (req, res) => {
  const displayName = String(req.body.displayName ?? "").trim();
  const bio = String(req.body.bio ?? "").trim();
  const phoneRaw = String(req.body.phone ?? "").trim();
  const birthdayRaw = String(req.body.birthday ?? "").trim();
  if (displayName.length < 1 || displayName.length > 48) return res.status(400).json({ error: "Имя должно содержать от 1 до 48 символов" });
  if (bio.length > 160) return res.status(400).json({ error: "Описание — максимум 160 символов" });
  if (phoneRaw && !/^\+?[0-9 ()-]{7,24}$/.test(phoneRaw)) return res.status(400).json({ error: "Проверь номер телефона" });
  const birthday = birthdayRaw || null;
  if (birthday && (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(Date.parse(birthday)) || birthday > new Date().toISOString().slice(0,10))) return res.status(400).json({ error: "Проверь дату рождения" });
  const r = await pool.query("UPDATE users SET display_name=$1,bio=$2,phone=$3,birthday=$4 WHERE id=$5 RETURNING id,username,display_name,avatar_url,bio,phone,birthday,created_at,last_seen", [displayName, bio, phoneRaw || null, birthday, req.user.sub]);
  if (!r.rowCount) return res.status(404).json({ error: "Аккаунт не найден" });
  res.json({ user: r.rows[0] });
}));

app.get("/api/users", auth, asyncRoute(async (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  if (q.length < 2) return res.json({ users: [] });
  const r = await pool.query("SELECT id,username,display_name,avatar_url,last_seen FROM users WHERE id<>$1 AND (username ILIKE $2 OR display_name ILIKE $2) ORDER BY display_name LIMIT 30", [req.user.sub, "%" + q.replace(/[%_]/g, "\\$&") + "%"]);
  res.json({ users: r.rows });
}));
app.post("/api/conversations/direct", auth, asyncRoute(async (req, res) => {
  const otherId = Number(req.body.userId);
  if (!Number.isSafeInteger(otherId) || otherId < 1 || otherId === Number(req.user.sub)) return res.status(400).json({ error: "Неверный пользователь" });
  const other = await pool.query("SELECT id FROM users WHERE id=$1", [otherId]);
  if (!other.rowCount) return res.status(404).json({ error: "Пользователь не найден" });
  const existing = await pool.query(`
    SELECT c.id FROM conversations c
    JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=$1
    JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=$2
    WHERE c.kind='direct' AND (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id=c.id)=2 LIMIT 1
  `, [req.user.sub, otherId]);
  if (existing.rowCount) return res.json({ conversationId: existing.rows[0].id });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const c = await client.query("INSERT INTO conversations(kind) VALUES('direct') RETURNING id");
    await client.query("INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)", [c.rows[0].id, req.user.sub, otherId]);
    await client.query("COMMIT");
    res.status(201).json({ conversationId: c.rows[0].id });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}));
app.get("/api/conversations", auth, asyncRoute(async (req, res) => {
  const r = await pool.query(`
    SELECT c.id,c.kind,c.title,
      (SELECT json_build_object('id',u.id,'username',u.username,'display_name',u.display_name,'avatar_url',u.avatar_url)
       FROM conversation_members cm JOIN users u ON u.id=cm.user_id
       WHERE cm.conversation_id=c.id AND cm.user_id<>$1 LIMIT 1) AS peer,
      (SELECT json_build_object('id',m.id,'body',m.body,'sender_id',m.sender_id,'created_at',m.created_at)
       FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_message
    FROM conversations c JOIN conversation_members mine ON mine.conversation_id=c.id
    WHERE mine.user_id=$1 ORDER BY COALESCE((SELECT MAX(created_at) FROM messages WHERE conversation_id=c.id),c.created_at) DESC
  `, [req.user.sub]);
  res.json({ conversations: r.rows });
}));
app.get("/api/conversations/:id/messages", auth, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!await isMember(id, req.user.sub)) return res.status(403).json({ error: "Нет доступа к чату" });
  const before = Number(req.query.before || Number.MAX_SAFE_INTEGER);
  const r = await pool.query("SELECT id,conversation_id,sender_id,body,created_at FROM messages WHERE conversation_id=$1 AND id<$2 ORDER BY id DESC LIMIT 50", [id, before]);
  res.json({ messages: r.rows.reverse() });
}));
app.post("/api/conversations/:id/messages", auth, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const body = String(req.body.body || "").trim();
  if (!body || body.length > 4000) return res.status(400).json({ error: "Сообщение должно быть от 1 до 4000 символов" });
  if (!await isMember(id, req.user.sub)) return res.status(403).json({ error: "Нет доступа к чату" });
  const r = await pool.query("INSERT INTO messages(conversation_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,conversation_id,sender_id,body,created_at", [id, req.user.sub, body]);
  const message = r.rows[0];
  io.to("conversation:" + id).emit("message:new", message);
  res.status(201).json({ message });
}));

io.use((socket, next) => {
  try { socket.user = jwt.verify(socket.handshake.auth?.token || "", JWT_SECRET); next(); }
  catch { next(new Error("unauthorized")); }
});
io.on("connection", socket => {
  socket.on("conversation:join", async conversationId => {
    if (await isMember(Number(conversationId), socket.user.sub)) socket.join("conversation:" + Number(conversationId));
  });
  socket.on("conversation:leave", conversationId => socket.leave("conversation:" + Number(conversationId)));
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Внутренняя ошибка сервера" });
});
const port = Number(process.env.PORT || 3000);
initDb().then(() => server.listen(port, "0.0.0.0", () => console.log("NEXUS Chat API listening on " + port))).catch(err => { console.error("Database init failed", err); process.exit(1); });
