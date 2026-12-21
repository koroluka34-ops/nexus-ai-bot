"use strict";
const crypto = require("node:crypto");

function createRobloxStudioBridge({ readKvJson, writeKvJson, verifySession }) {
  const hash = value => crypto.createHash("sha256").update(String(value)).digest("hex");
  const key = (kind, id) => "nexus:roblox-studio:" + kind + ":" + id;
  const clean = (v, n=500) => String(v || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0,n);
  async function body(req) {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 24000) throw Object.assign(new Error("Слишком большой запрос."), { status: 413 });
    }
    try { return JSON.parse(raw || "{}"); } catch { throw Object.assign(new Error("Некорректный JSON."), { status: 400 }); }
  }
  function send(res, status, data) {
    if (res.headersSent) return;
    res.writeHead(status, { "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" });
    res.end(JSON.stringify(data));
  }
  async function authWeb(req) {
    const token = String((req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
    return verifySession(token);
  }
  async function authDevice(req) {
    const token = String((req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
    if (!token || token.length > 200) return null;
    const record = await readKvJson(key("device", hash(token)), null);
    if (!record || record.revoked || record.expiresAt < Date.now()) return null;
    return record;
  }
  async function handle(req, res) {
    const url = new URL(req.url, "https://nexus.invalid");
    const route = url.pathname;
    if (!route.startsWith("/api/roblox/studio/")) return false;
    try {
      if (route === "/api/roblox/studio/command" && req.method === "POST") {
        const session = await authWeb(req);
        if (!session) { send(res,401,{error:"Сессия NEXUS истекла."}); return true; }
        const input = await body(req), action = clean(input.action,40);
        const allowed = new Set(["create_part","create_folder","set_part_color","create_spawn"]);
        if (!allowed.has(action)) { send(res,400,{error:"Пока поддерживаются только базовые операции Roblox Studio."}); return true; }
        const params = input.params && typeof input.params === "object" ? input.params : {};
        if (action === "create_part" || action === "create_spawn") {
          params.name = clean(params.name || (action === "create_spawn" ? "NEXUS_Spawn" : "NEXUS_Part"),60);
          params.x = Math.max(-2048,Math.min(2048,Number(params.x)||0));
          params.y = Math.max(-2048,Math.min(2048,Number(params.y)||5));
          params.z = Math.max(-2048,Math.min(2048,Number(params.z)||0));
          params.size = [1,2,3].map((_,i)=>Math.max(0.2,Math.min(512,Number(params.size?.[i])||4)));
        } else if (action === "create_folder") {
          params.name = clean(params.name || "NEXUS_Folder",60);
          params.parent = ["Workspace","ServerStorage","ReplicatedStorage"].includes(params.parent) ? params.parent : "Workspace";
        } else {
          params.name = clean(params.name,60);
          params.color = [1,2,3].map((_,i)=>Math.max(0,Math.min(255,Number(params.color?.[i])||0)));
        }
        const queueKey = key("queue",String(session.userId)), queue = await readKvJson(queueKey,{items:[]});
        queue.items = Array.isArray(queue.items) ? queue.items : [];
        if (queue.items.some(x => ["pending","approved"].includes(x.status))) { send(res,409,{error:"Сначала заверши предыдущую команду Roblox Studio."}); return true; }
        const task = { id:crypto.randomUUID(), action, params, status:"pending", createdAt:Date.now(), deviceId:null };
        queue.items.push(task); queue.items = queue.items.slice(-20); await writeKvJson(queueKey,queue);
        send(res,200,{taskId:task.id,status:"pending",message:"Команда отправлена. Подтверди её в Roblox Studio."}); return true;
      }
      if (route === "/api/roblox/studio/pair" && req.method === "POST") {
        const session = await authWeb(req);
        if (!session) return send(res,401,{error:"Сессия NEXUS истекла."}), true;
        const code = String(crypto.randomInt(0,1000000)).padStart(6,"0");
        const record = { userId:String(session.userId), expiresAt:Date.now()+10*60*1000, used:false };
        await writeKvJson(key("pair",hash(code)),record);
        return send(res,200,{code,expiresIn:600}), true;
      }
      if (route === "/api/roblox/studio/claim" && req.method === "POST") {
        const input = await body(req), code = clean(input.code,6);
        if (!/^\d{6}$/.test(code)) return send(res,400,{error:"Введи шестизначный код."}), true;
        const pairKey = key("pair",hash(code)), pair = await readKvJson(pairKey,null);
        if (!pair || pair.used || pair.expiresAt < Date.now()) return send(res,410,{error:"Код истёк или уже использован. Создай новый в NEXUS."}), true;
        const token = crypto.randomBytes(32).toString("base64url");
        const deviceId = crypto.randomUUID();
        await writeKvJson(key("device",hash(token)),{userId:pair.userId,deviceId,createdAt:Date.now(),expiresAt:Date.now()+90*24*60*60*1000,revoked:false});
        pair.used = true; await writeKvJson(pairKey,pair);
        return send(res,200,{token,deviceId,server:"NEXUS AI"}), true;
      }
      const device = await authDevice(req);
      if (!device) return send(res,401,{error:"Устройство не подключено. Повтори сопряжение в NEXUS."}), true;
      if (route === "/api/roblox/studio/poll" && req.method === "GET") {
        const queueKey = key("queue",device.userId), queue = await readKvJson(queueKey,{items:[]});
        const items = Array.isArray(queue.items) ? queue.items : [];
        const task = items.find(x => x.status === "pending" && (!x.deviceId || x.deviceId === device.deviceId));
        if (task && !task.deviceId) { task.deviceId = device.deviceId; await writeKvJson(queueKey,queue); }
        send(res,200,{task:task || null}); return true;
      }
      if (route === "/api/roblox/studio/result" && req.method === "POST") {
        const input = await body(req), taskId = clean(input.taskId,80);
        const queueKey = key("queue",device.userId), queue = await readKvJson(queueKey,{items:[]});
        const task = (queue.items || []).find(x => x.id === taskId && x.deviceId === device.deviceId);
        if (!task) return send(res,404,{error:"Команда не найдена."}), true;
        task.status = input.ok ? "completed" : "failed";
        task.result = clean(input.message,1200); task.finishedAt = Date.now();
        await writeKvJson(queueKey,queue);
        return send(res,200,{ok:true}), true;
      }
      if (route === "/api/roblox/studio/status" && req.method === "GET") {
        return send(res,200,{connected:true,deviceId:device.deviceId,createdAt:device.createdAt}), true;
      }
      return send(res,404,{error:"Маршрут Roblox Studio не найден."}), true;
    } catch (error) {
      return send(res,error.status || 500,{error:clean(error.message,300) || "Ошибка Roblox Studio bridge."}), true;
    }
  }
  return { handle };
}
module.exports = { createRobloxStudioBridge };
