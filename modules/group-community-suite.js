"use strict";

const crypto = require("crypto");
const { InputFile } = require("grammy");

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"]/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[ch]));
}

function verifyTelegramInitData(initData, botToken) {
  try {
    const params = new URLSearchParams(String(initData || ""));
    const hash = params.get("hash");
    if (!hash) return null;
    params.delete("hash");
    const dataCheckString = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => k + "=" + v).join("\n");
    const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
    const expected = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
    const a = Buffer.from(hash, "hex"), b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
    const authDate = Number(params.get("auth_date") || 0);
    if (!authDate || Math.abs(Date.now()/1000-authDate) > 86400) return null;
    const user = JSON.parse(params.get("user") || "null");
    if (!user?.id) return null;
    return { user, startParam: params.get("start_param") || "" };
  } catch { return null; }
}

function reportAppHtml() {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><script src="https://telegram.org/js/telegram-web-app.js"></script><title>NEXUS · Жалоба</title><style>
:root{color-scheme:dark;--bg:#101318;--panel:#1a2029;--line:#303946;--muted:#9ba8b8;--accent:#4b9cff}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:#f4f7fb;font:15px system-ui,-apple-system,sans-serif;padding:18px 14px 36px}.wrap{max-width:620px;margin:auto}h1{font-size:23px;margin:8px 0 5px}.sub{color:var(--muted);margin:0 0 18px}.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:15px;margin:12px 0}.label{font-size:13px;color:var(--muted);margin-bottom:8px;display:block}input,textarea,select{width:100%;background:#111720;border:1px solid var(--line);border-radius:11px;padding:12px;color:#fff;font:inherit}textarea{min-height:115px;resize:vertical}.user{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:#111720;border:1px solid var(--line);border-radius:12px;padding:12px;color:#fff;margin:7px 0}.avatar{width:40px;height:40px;border-radius:50%;background:#2d3c50;display:grid;place-items:center;font-weight:700}.muted{color:var(--muted);font-size:12px}.btn{width:100%;border:0;border-radius:12px;padding:14px;background:var(--accent);color:white;font-weight:700;font-size:15px;margin-top:10px}.btn.secondary{background:#2b3543}.hidden{display:none}.status{margin:10px 0;color:#9ec8ff;white-space:pre-wrap}.row{display:flex;gap:10px;align-items:center}.row>*{flex:1}.profile{line-height:1.6}.empty{padding:16px;color:var(--muted);text-align:center}.back{background:none;border:0;color:#9ec8ff;padding:5px 0;font:inherit}
</style></head><body><div class="wrap"><div id="app"><h1>🚩 NEXUS · Жалоба</h1><p class="sub">Загрузка участников группы…</p></div></div><script>
const tg=window.Telegram?.WebApp;tg?.ready();tg?.expand();
const app=document.getElementById('app');let chatId='',members=[],selected=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(s){const n=document.getElementById('status');if(n)n.textContent=s}
async function api(path,data){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg?.initData||'',chatId,...data})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Ошибка сервера');return j}
function renderList(){app.innerHTML='<h1>🚩 Выбери участника</h1><p class="sub">Кому предназначена жалоба? Можно открыть карточку пользователя.</p><div class="panel"><input id="q" placeholder="Поиск по имени или @username"><div id="list"></div><p class="muted">Список содержит участников, которых бот уже видел. Telegram не предоставляет ботам полный список всех участников.</p></div><div id="status" class="status"></div>';const q=document.getElementById('q');const draw=()=>{const term=q.value.toLowerCase();const filtered=members.filter(u=>(u.name+' '+u.username).toLowerCase().includes(term));document.getElementById('list').innerHTML=filtered.slice(0,100).map(u=>'<button class="user" data-id="'+esc(u.id)+'"><span class="avatar">'+esc((u.name||'?').slice(0,1))+'</span><span><b>'+esc(u.name)+'</b><br><span class="muted">'+esc(u.username?'@'+u.username:'ID '+u.id)+'</span></span></button>').join('')||'<div class="empty">Пока нет известных участников</div>';document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{selected=members.find(u=>String(u.id)===b.dataset.id);renderProfile()})};q.oninput=draw;draw()}
function renderProfile(){const u=selected;app.innerHTML='<button class="back" id="back">← К списку</button><h1>👤 Профиль участника</h1><div class="panel profile"><h2>'+esc(u.name)+'</h2><div>'+esc(u.username?'@'+u.username:'Без username')+'</div><div class="muted">Telegram ID: '+esc(u.id)+'</div><p>Впервые замечен ботом: '+esc(u.firstSeen||'Неизвестно')+'</p><p>Последняя активность, замеченная ботом: '+esc(u.lastSeen||'Неизвестно')+'</p><p class="muted">Это не точная дата вступления: Telegram не передаёт ботам историю даты вступления участника.</p></div><button class="btn" id="report">🚩 Пожаловаться на участника</button>';document.getElementById('back').onclick=renderList;document.getElementById('report').onclick=renderForm}
function renderForm(){app.innerHTML='<button class="back" id="back">← Профиль</button><h1>🚩 Новая жалоба</h1><p class="sub">Участник: <b>'+esc(selected.name)+'</b></p><div class="panel"><label class="label">Причина жалобы</label><select id="reason"><option value="">Выбери причину</option><option>Спам или реклама</option><option>Оскорбления или травля</option><option>Угрозы</option><option>Мошенничество</option><option>Нарушение правил группы</option><option>Другое</option></select><label class="label" style="margin-top:14px">Подробное описание</label><textarea id="details" placeholder="Опиши, что произошло…"></textarea><label class="label" style="margin-top:14px">Фото или доказательство (необязательно)</label><input id="file" type="file" accept="image/*"><p class="muted">Фото необязательно. Не прикрепляй личные документы и секретные данные.</p><button class="btn" id="send">Отправить администраторам</button><div id="status" class="status"></div></div>';document.getElementById('back').onclick=renderProfile;document.getElementById('send').onclick=submitReport}
async function submitReport(){const reason=document.getElementById('reason').value,details=document.getElementById('details').value.trim(),file=document.getElementById('file').files[0];if(!reason||details.length<8){status('Укажи причину и опиши ситуацию (минимум 8 символов).');return}if(file&&file.size>5*1024*1024){status('Фото должно быть не больше 5 МБ.');return}const btn=document.getElementById('send');btn.disabled=true;status('Отправляем жалобу…');try{let evidence=null;if(file){evidence={name:file.name,mime:file.type||'image/jpeg',data:(await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(file)}))}}const result=await api('/api/group-report/submit',{targetId:selected.id,reason,details,evidence});app.innerHTML='<h1>✅ Жалоба отправлена</h1><div class="panel">Номер обращения: <b>'+esc(result.id)+'</b><p>Сообщение направлено администраторам группы через NEXUS.</p></div><button class="btn secondary" id="close">Закрыть</button>';document.getElementById('close').onclick=()=>tg?.close()}catch(e){status(e.message);btn.disabled=false}}
async function init(){try{if(!tg?.initData)throw new Error('Открой мини-приложение через кнопку в личном чате NEXUS.');const p=new URLSearchParams(tg.initData);const unsafe=JSON.parse(p.get('user')||'{}');const start=p.get('start_param')||'';chatId=start.startsWith('report_')?start.slice(7):(new URLSearchParams(location.search).get('chatId')||'');if(!chatId)throw new Error('Не найден ID группы. Запусти /report заново из нужной группы.');const r=await api('/api/group-report/members',{});members=r.members||[];renderList()}catch(e){app.innerHTML='<h1>Не удалось открыть жалобу</h1><p class="sub">'+esc(e.message)+'</p>'}}
init();
</script></body></html>`;
}

function installGroupCommunitySuite(bot, options = {}) {
  const readKvJson = options.readKvJson || (async (_key, fallback) => fallback);
  const writeKvJson = options.writeKvJson || (async () => false);
  const getNexusAdmins = options.getNexusAdmins || (async () => []);
  const botToken = options.botToken || process.env.BOT_TOKEN || "";

  async function requireGroupAdmin(ctx) {
    if (!["group", "supergroup"].includes(ctx.chat?.type)) { await ctx.reply("Эта команда работает только в группе."); return false; }
    try { const member = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id); if (["creator", "administrator"].includes(member.status)) return true; }
    catch (error) { await ctx.reply("Не удалось проверить права Telegram: " + String(error.description || error.message).slice(0,180)); return false; }
    await ctx.reply("⛔ Команда доступна администраторам этой группы."); return false;
  }
  function repliedUser(ctx) { const user=ctx.message?.reply_to_message?.from; return user&&!user.is_bot?user:null; }
  async function readList(key) { const value=await readKvJson(key,[]); return Array.isArray(value)?value:[]; }
  const memberCache = new Map();
  async function rememberMember(chatId,user) {
    if(!user?.id||user.is_bot)return;
    const key="nexus:group:members:"+chatId;
    let registry=memberCache.get(String(chatId));
    if(!registry){registry=await readList(key);memberCache.set(String(chatId),registry);}
    const id=String(user.id), now=new Date().toISOString();
    const old=registry.find(x=>String(x.id)===id);
    if(old){old.name=[user.first_name,user.last_name].filter(Boolean).join(" ")||old.name;old.username=user.username||old.username||"";old.lastSeenAt=now;}
    else registry.push({id,name:[user.first_name,user.last_name].filter(Boolean).join(" ")||"Участник",username:user.username||"",firstSeenAt:now,lastSeenAt:now});
    if(registry.length>3000)registry.splice(0,registry.length-3000);
    await writeKvJson(key,registry);
  }

  bot.on("message", async (ctx,next) => {
    if(["group","supergroup"].includes(ctx.chat?.type) && ctx.from) {
      await rememberMember(ctx.chat.id,ctx.from).catch(e=>console.warn("REPORT member registry:",e.message));
      for(const user of ctx.message?.new_chat_members||[]) await rememberMember(ctx.chat.id,user).catch(()=>{});
    }
    return next();
  });

  bot.command("report", async ctx => {
    if(!["group","supergroup"].includes(ctx.chat?.type)) return ctx.reply("Открой /report в группе, где произошло нарушение.");
    const botName=String(bot.botInfo?.username||"").replace(/^@/,"");
    if(!botName) return ctx.reply("NEXUS ещё загружает профиль бота. Попробуй через несколько секунд.");
    const url="https://t.me/"+botName+"?start=report_"+String(ctx.chat.id);
    return ctx.reply("🚩 <b>ФОРМА ЖАЛОБЫ</b>\n\nОткрой личный чат с NEXUS по кнопке ниже. Там запустится мини-приложение с выбором участника, профилем и формой доказательств. Описание в чате отправлять не нужно.",{
      parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"📝 Открыть форму жалобы",url}]]}
    });
  });

  bot.command("reports", async ctx => {
    if(!await requireGroupAdmin(ctx))return;
    const reports=await readList("nexus:group:reports:"+ctx.chat.id);
    const open=reports.filter(x=>x.status==="open").slice(0,15);
    if(!open.length)return ctx.reply("📭 Открытых жалоб нет.");
    await ctx.reply("🚩 <b>ОТКРЫТЫЕ ЖАЛОБЫ</b>\n\n"+open.map(x=>"• <code>"+escapeHtml(x.id)+"</code> — "+escapeHtml(x.author)+" → "+escapeHtml(x.targetName||x.targetId)+"\n"+escapeHtml(x.reason)+": "+escapeHtml(x.details.slice(0,220))).join("\n\n")+"\n\nЗакрыть: /report_done ID",{parse_mode:"HTML"});
  });
  bot.command("report_done",async ctx=>{
    if(!await requireGroupAdmin(ctx))return;
    const id=String(ctx.match||"").trim().split(/\s+/)[0];if(!id)return ctx.reply("Использование: /report_done ID");
    const key="nexus:group:reports:"+ctx.chat.id,reports=await readList(key),report=reports.find(x=>x.id===id);
    if(!report)return ctx.reply("Жалоба не найдена.");
    report.status="closed";report.moderatorId=String(ctx.from.id);report.closedAt=new Date().toISOString();
    if(!await writeKvJson(key,reports))return ctx.reply("Не удалось сохранить изменение.");
    await ctx.reply("✅ Жалоба "+escapeHtml(id)+" закрыта.",{parse_mode:"HTML"});
  });

  bot.command("reprimand", async ctx => {
    if(!await requireGroupAdmin(ctx))return;
    const target=repliedUser(ctx);if(!target)return ctx.reply("Ответь командой /reprimand на сообщение участника. Можно добавить причину.");
    const key="nexus:group:reprimands:"+ctx.chat.id+":"+target.id,entries=await readList(key);
    entries.push({at:new Date().toISOString(),by:String(ctx.from.id),reason:String(ctx.match||"").trim().slice(0,300)});
    if(!await writeKvJson(key,entries))return ctx.reply("❌ Не удалось сохранить выговор.");
    await ctx.reply("📕 "+escapeHtml(target.first_name||"Участник")+" получил выговор. Всего: "+entries.length+".",{parse_mode:"HTML"});
  });
  bot.command("reprimands",async ctx=>{
    if(!await requireGroupAdmin(ctx))return;
    const target=repliedUser(ctx);if(!target)return ctx.reply("Ответь командой /reprimands на сообщение участника.");
    const entries=await readList("nexus:group:reprimands:"+ctx.chat.id+":"+target.id);
    await ctx.reply("📕 <b>ВЫГОВОРЫ: "+escapeHtml(target.first_name||"Участник")+"</b>\n"+(entries.length?entries.map((e,i)=>(i+1)+". "+escapeHtml(new Date(e.at).toLocaleString("ru-RU"))+(e.reason?" — "+escapeHtml(e.reason):"")).join("\n"):"Выговоров нет."),{parse_mode:"HTML"});
  });
  bot.command("clearreprimands",async ctx=>{
    if(!await requireGroupAdmin(ctx))return;
    const target=repliedUser(ctx);if(!target)return ctx.reply("Ответь командой /clearreprimands на сообщение участника.");
    if(!await writeKvJson("nexus:group:reprimands:"+ctx.chat.id+":"+target.id,[]))return ctx.reply("Не удалось очистить выговоры.");
    await ctx.reply("✅ Выговоры участника очищены.");
  });

  async function handleHttp(req,res) {
    const pathname=new URL(req.url,"http://localhost").pathname;
    const send=(status,data,type="application/json; charset=utf-8")=>{res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(type.startsWith("application/json")?JSON.stringify(data):data);};
    if(req.method==="GET"&&pathname==="/report-app"){send(200,reportAppHtml(),"text/html; charset=utf-8");return true;}
    if(!["/api/group-report/members","/api/group-report/submit"].includes(pathname))return false;
    if(req.method!=="POST"){send(405,{error:"Method not allowed"});return true;}
    let body="";req.on("data",chunk=>{body+=chunk;if(body.length>8*1024*1024){send(413,{error:"Файл слишком большой (максимум 5 МБ)."});req.destroy();}});
    await new Promise(resolve=>req.on("end",resolve));
    try{
      const input=JSON.parse(body||"{}"),auth=verifyTelegramInitData(input.initData,botToken);
      if(!auth){send(401,{error:"Не удалось подтвердить Telegram-пользователя. Закрой и открой мини-приложение заново."});return true;}
      const chatId=String(input.chatId||"");
      if(!/^-?\d+$/.test(chatId)){send(400,{error:"Некорректная группа."});return true;}
      const requester=await bot.api.getChatMember(chatId,auth.user.id);
      if(["left","kicked"].includes(requester.status)){send(403,{error:"Ты больше не состоишь в этой группе."});return true;}
      if(pathname.endsWith("/members")){
        const registry=await readList("nexus:group:members:"+chatId);
        const admins=await bot.api.getChatAdministrators(chatId);
        for(const admin of admins){const u=admin.user;if(!registry.some(x=>String(x.id)===String(u.id)))registry.push({id:String(u.id),name:[u.first_name,u.last_name].filter(Boolean).join(" ")||"Администратор",username:u.username||"",firstSeenAt:null,lastSeenAt:null});}
        const members=registry.filter(x=>String(x.id)!==String(auth.user.id)).map(x=>({id:String(x.id),name:x.name||"Участник",username:x.username||"",firstSeen:x.firstSeenAt?new Date(x.firstSeenAt).toLocaleString("ru-RU"):"Не зафиксировано",lastSeen:x.lastSeenAt?new Date(x.lastSeenAt).toLocaleString("ru-RU"):"Не зафиксировано"})).sort((a,b)=>a.name.localeCompare(b.name,"ru"));
        send(200,{members,partial:true});return true;
      }
      const targetId=String(input.targetId||"");
      if(!/^\d+$/.test(targetId)||targetId===String(auth.user.id)){send(400,{error:"Выбери другого участника группы."});return true;}
      const reason=String(input.reason||"").trim().slice(0,120),details=String(input.details||"").trim().slice(0,2500);
      if(!reason||details.length<8){send(400,{error:"Укажи причину и подробное описание."});return true;}
      const target=await bot.api.getChatMember(chatId,Number(targetId));
      if(["left","kicked"].includes(target.status)){send(400,{error:"Этот пользователь уже не состоит в группе."});return true;}
      const chat=await bot.api.getChat(chatId);
      const reporter=auth.user, targetUser=target.user;
      const id=Date.now().toString(36)+crypto.randomBytes(3).toString("hex");
      const report={id,chatId,chatTitle:chat.title||"Группа",authorId:String(reporter.id),authorName:[reporter.first_name,reporter.last_name].filter(Boolean).join(" "),authorUsername:reporter.username||"",targetId,targetName:[targetUser.first_name,targetUser.last_name].filter(Boolean).join(" "),targetUsername:targetUser.username||"",reason,details,createdAt:new Date().toISOString(),status:"open",evidenceName:null};
      const key="nexus:group:reports:"+chatId,reports=await readList(key);reports.unshift(report);
      if(!await writeKvJson(key,reports.slice(0,200))){send(503,{error:"Не удалось сохранить жалобу. Попробуй ещё раз."});return true;}
      const admins=await bot.api.getChatAdministrators(chatId);
      const text="🚩 <b>НОВАЯ ЖАЛОБА NEXUS</b>\nГруппа: "+escapeHtml(report.chatTitle)+"\nНомер: <code>"+escapeHtml(id)+"</code>\n\nНа участника: "+escapeHtml(report.targetName)+(report.targetUsername?" (@"+escapeHtml(report.targetUsername)+")":"")+"\nID: <code>"+targetId+"</code>\n\nОт: "+escapeHtml(report.authorName)+(report.authorUsername?" (@"+escapeHtml(report.authorUsername)+")":"")+"\n\nПричина: <b>"+escapeHtml(reason)+"</b>\nОписание: "+escapeHtml(details);
      const evidence=input.evidence;
      let photoBuffer=null;
      if(evidence&&typeof evidence.data==="string"&&/^image\/(jpeg|png|webp)$/i.test(evidence.mime||"")&&evidence.data.length<7*1024*1024){
        photoBuffer=Buffer.from(evidence.data,"base64");
        if(photoBuffer.length>5*1024*1024)photoBuffer=null;
      }
      const groupAdmins=admins.filter(a=>(a.status==="creator"||a.status==="administrator")&&!a.user.is_bot);
      const delivery=await Promise.allSettled(groupAdmins.map(async admin=>{
        await bot.api.sendMessage(admin.user.id,text,{parse_mode:"HTML"});
        if(photoBuffer)await bot.api.sendPhoto(admin.user.id,new InputFile(photoBuffer,evidence.name||"evidence.jpg"),{caption:"📎 Доказательство к жалобе "+id});
      }));
      const delivered=delivery.filter(x=>x.status==="fulfilled").length;
      send(200,{ok:true,id,adminsNotified:delivered,adminsTotal:groupAdmins.length});return true;
    }catch(error){console.error("GROUP REPORT MINI APP:",error.message);send(500,{error:"Не удалось обработать жалобу. Возможно, бот не может написать администратору в личные сообщения."});return true;}
  }

  console.log("NEXUS GROUP COMMUNITY: report mini app and moderation enabled");
  return { handleHttp };
}

module.exports = { installGroupCommunitySuite };
