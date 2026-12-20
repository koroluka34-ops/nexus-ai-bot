"use strict";

const crypto = require("node:crypto");

const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const NAMESPACE = process.env.CLOUDFLARE_KV_NAMESPACE_ID;
const KEY = "nexus:learning:v1";
const state = { users: {} };
let loaded = false;
let loadPromise = null;
let saveChain = Promise.resolve();

function configured() { return Boolean(ACCOUNT && TOKEN && NAMESPACE); }
function valueUrl(key = KEY) {
  return "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(ACCOUNT) +
    "/storage/kv/namespaces/" + encodeURIComponent(NAMESPACE) + "/values/" + encodeURIComponent(key);
}
async function load() {
  if (loaded) return;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    if (!configured()) return;
    const response = await fetch(valueUrl(), {
      headers: { Authorization: "Bearer " + TOKEN },
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 404) { loaded = true; return; }
    if (!response.ok) throw new Error("Cloudflare KV HTTP " + response.status);
    const data = await response.json();
    if (data && data.users && typeof data.users === "object") state.users = data.users;
    loaded = true;
  })().catch(error => {
    loadPromise = null;
    console.error("NEXUS LEARNING LOAD:", error.message);
    throw error;
  });
  return loadPromise;
}
async function save() {
  if (!configured()) return false;
  const snapshot = JSON.stringify(state);
  const write = async () => {
    const response = await fetch(valueUrl(), {
      method: "PUT",
      headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
      body: snapshot,
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) throw new Error("Cloudflare KV HTTP " + response.status);
  };
  saveChain = saveChain.then(write, write);
  try { await saveChain; return true; }
  catch (error) {
    console.error("NEXUS LEARNING SAVE:", error.message);
    saveChain = Promise.resolve();
    return false;
  }
}
function userData(userId) {
  const id = String(userId);
  if (!state.users[id]) state.users[id] = { lessons: [] };
  if (!Array.isArray(state.users[id].lessons)) state.users[id].lessons = [];
  return state.users[id];
}
function clean(value, max = 1800) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}
function words(value) {
  return new Set((String(value || "").toLocaleLowerCase("ru").match(/[\p{L}\p{N}]{3,}/gu) || [])
    .filter(word => !["это", "как", "что", "для", "или", "при", "его", "она", "они", "мне", "тебе"].includes(word)));
}
function relevance(question, lesson) {
  const q = words(question);
  const t = words((lesson.topic || "") + " " + (lesson.correction || ""));
  if (!q.size || !t.size) return 0;
  let overlap = 0;
  for (const word of q) if (t.has(word)) overlap++;
  return overlap / Math.sqrt(q.size * t.size);
}
async function getLearningContext(userId, question) {
  try { await load(); } catch { return ""; }
  const data = userData(userId);
  const selected = data.lessons
    .map(item => ({ item, score: relevance(question, item) }))
    .filter(x => x.score >= 0.12)
    .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
    .slice(0, 6)
    .map(x => "- ТЕМА: " + x.item.topic + "\n  ИСПРАВЛЕНИЕ ПОЛЬЗОВАТЕЛЯ: " + x.item.correction +
      (x.item.source ? "\n  ИСТОЧНИК: " + x.item.source : ""));
  return selected.length ? selected.join("\n") : "";
}
async function remember(userId, topic, correction, source = "") {
  await load();
  const data = userData(userId);
  const cleanTopic = clean(topic, 500);
  const cleanCorrection = clean(correction, 1800);
  if (!cleanTopic || !cleanCorrection) return { ok: false, reason: "empty" };
  const existing = data.lessons.find(x => x.topic.toLowerCase() === cleanTopic.toLowerCase());
  const item = {
    id: existing?.id || crypto.randomBytes(3).toString("hex"),
    topic: cleanTopic,
    correction: cleanCorrection,
    source: clean(source, 400),
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  if (existing) Object.assign(existing, item);
  else data.lessons.push(item);
  data.lessons = data.lessons.slice(-300);
  const saved = await save();
  return { ok: saved, item };
}
function installLearningSuite() {
  // Learning runs inside the normal conversation pipeline, without user commands.
}

module.exports = { installLearningSuite, getLearningContext, remember };
