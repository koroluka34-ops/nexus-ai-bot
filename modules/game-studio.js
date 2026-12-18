"use strict";

const crypto = require("crypto");
const { InputFile } = require("grammy");

const REPO = process.env.NEXUS_PROJECT_REPO || process.env.NEXUS_GAME_REPO || "koroluka34-ops/nexus-ai-bot";
const GH_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
const MODEL = process.env.NEXUS_CODE_MODEL || "openai/gpt-oss-120b";
const MODEL_FALLBACK = "qwen/qwen3.8-27b";
const running = new Set();
const awaitingCodePrompt = new Set();

function isProjectCreationRequest(text) {
  const s = String(text || "");
  const action = /(?:созда(?:й|ть)|сдела(?:й|ть)|дела(?:й|ть)|разработа(?:й|ть)|напиши|написать|собери|собрать|сгенерируй|сгенерировать|запрограммируй|программировать|построй|построить|реализуй|реализовать|сверстай|сверстать|create|build|make|develop|code)/iu;
  const target = /(?:игр|шутер|симулятор|rpg|рпг|платформер|гонк|приложен|апк|apk|android|андроид|ios|мобильн|сайт|веб[- ]?прилож|web app|лендинг|бот|telegram bot|discord bot|расширен|плагин|програм|калькулятор|редактор|лаунчер|игров|game|app|website|web site|software|application|script|tool|роблокс|roblox|unity|godot|minecraft|майнкрафт|мод\b)/iu;
  return action.test(s) && target.test(s);
}

function ghHeaders() {
  return {
    Authorization: "Bearer " + GH_TOKEN,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json"
  };
}

async function gh(path, options = {}) {
  const res = await fetch("https://api.github.com/repos/" + REPO + path, {
    ...options,
    headers: { ...ghHeaders(), ...(options.headers || {}) },
    signal: AbortSignal.timeout(30000)
  });
  const body = await res.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; } catch { data = { raw: body }; }
  if (!res.ok) throw new Error("GitHub API " + res.status + ": " + String(data.message || body).slice(0, 500));
  return data;
}

function chooseProjectKind(prompt) {
  const s = String(prompt || "").toLowerCase();
  if (/roblox|роблокс/.test(s)) return "Roblox Studio (Luau)";
  if (/unity/.test(s)) return "Unity (C#)";
  if (/godot/.test(s)) return "Godot 4 (GDScript)";
  if (/ios|iphone|айфон/.test(s)) return "iOS app (Swift)";
  if (/(android|андроид|apk|мобильн)/.test(s) && /(игр|game|rpg|рпг|шутер|симулятор|гонк|платформер)/.test(s)) return "Android 3D game (Kotlin, OpenGL ES 3.0, Gradle)";
  if (/android|андроид|apk|мобильн/.test(s)) return "Android app (Kotlin, Gradle)";
  if (/(?:telegram|телеграм|тг|\btg\b|\btelegram\b)/iu.test(s) && /бот|bot/i.test(s)) return "Telegram bot (Node.js)";
  if (/бот|bot/i.test(s) && !/discord|дискорд|whatsapp|вотсап/i.test(s)) return "Telegram bot (Node.js)";
  if (/discord|дискорд/.test(s)) return "Discord bot (Node.js)";
  if (/магазин|shop|store|e-?commerce|интернет[- ]?торговл/.test(s)) return "Web app (HTML, CSS, JavaScript; use React only if requested)";
  if (/сайт|website|web|лендинг|веб/.test(s)) return "Web app (HTML, CSS, JavaScript; use React only if requested)";
  if (/приложен|app\b/.test(s)) return "Android app (Kotlin, Gradle)";
  if (/python|питон/.test(s)) return "Python application";
  // Unspecified games default to an installable Android APK.
  if (/игр|шутер|симулятор|rpg|рпг|платформер|гонк|game|gaming/.test(s)) return "Android 3D game (Kotlin, OpenGL ES 3.0, Gradle)";
  return "Choose the simplest suitable free/open-source stack for the requested product";
}

async function generateAndroidRpgInParts(prompt, onProgress) {
  const paths = [
    "settings.gradle","build.gradle","gradle.properties","app/build.gradle",
    "app/src/main/AndroidManifest.xml",
    "app/src/main/java/com/nexus/rpg/MainActivity.kt",
    "app/src/main/java/com/nexus/rpg/GameRenderer.kt",
    "app/src/main/java/com/nexus/rpg/GameWorld.kt",
    "app/src/main/java/com/nexus/rpg/OnlineClient.kt",
    "app/src/main/java/com/nexus/rpg/SaveGame.kt",
    "server/package.json","server/server.js","README.md"
  ];
  const roles = {
    "settings.gradle":"Gradle settings; include :app; repositories google, mavenCentral, gradlePluginPortal.",
    "build.gradle":"Root Android Gradle Plugin 8.7.3 and Kotlin plugin 2.0.21, apply false.",
    "gradle.properties":"AndroidX and Jetifier enabled; JVM args.",
    "app/build.gradle":"Android app module; namespace/applicationId com.nexus.rpg; compileSdk 35, minSdk 23, targetSdk 35, Java/Kotlin 17; OkHttp 4.12.0 dependency.",
    "app/src/main/AndroidManifest.xml":"Native landscape launcher activity MainActivity and INTERNET permission.",
    "app/src/main/java/com/nexus/rpg/MainActivity.kt":"Activity using GLSurfaceView and GameRenderer; landscape immersive mode; touch joystick, attack/interact/inventory/quest buttons; Offline/Online selector; HUD reads gameWorld.playerHp and gameWorld.playerXp; lifecycle and save/load. Must call only the public APIs specified in the shared contract.",
    "app/src/main/java/com/nexus/rpg/GameRenderer.kt":"Kotlin class GameRenderer implementing GLSurfaceView.Renderer. REQUIRED public API: setWorld(GameWorld), setInput(dx: Float, dy: Float, action: Boolean). In onDrawFrame update the world, apply joystick input through world.move(...), and call world.render(viewProjectionMatrix). Use perspective camera, depth test, GLSL shaders, mesh buffers, lighting and texture upload with GLES20.glTexImage2D. No fallback cube demo, no orthographic camera, no Canvas-only world. The source MUST contain GLSurfaceView, GLES20, glTexImage2D, Bitmap and onDrawFrame.",
    "app/src/main/java/com/nexus/rpg/GameWorld.kt":"Complete playable 3D world. REQUIRED public API: val playerHp: Int, val playerXp: Int, fun update(deltaTime: Float), fun move(dx: Float, dy: Float), fun attack(), fun interact(), and fun render(viewProjectionMatrix: FloatArray). Render a real third-person perspective scene with a walkable terrain mesh, village buildings made from varied mesh geometry, trees with trunks and foliage, rocks with irregular mesh silhouettes, a recognizable humanoid player built from connected head/torso/arm/leg meshes, and distinct humanoid NPC/enemy models. Use reusable Mesh/vertex/index buffers, perspective camera matrices, depth, lighting, materials and textured surfaces. NO drawCube helper, NO cube player/NPCs, NO orthographic grid, NO flat top-down scene. Implement collision, animation, combat, NPC interaction, quests, inventory, XP, local AI and offline gameplay.",
    "app/src/main/java/com/nexus/rpg/OnlineClient.kt":"OkHttp WebSocket client, configurable WSS backend URL, room join, player state sync, remote player map, reconnect/status; must never block offline.",
    "app/src/main/java/com/nexus/rpg/SaveGame.kt":"SharedPreferences JSON save/load for position, health, XP, level, inventory and quests.",
    "server/package.json":"Node server package with ws dependency and start script.",
    "server/server.js":"Working ws multiplayer server, HTTP health route, rooms, server IDs, validated movement, broadcast, disconnect cleanup, listen 0.0.0.0 and process.env.PORT.",
    "README.md":"Build instructions, controls, real implemented features, offline/online setup, backend deployment; honest limits."
  };
  const files = {};
  let activeModel = MODEL;
  for (let i=0;i<paths.length;i++) {
    const path = paths[i];
    const system = "You are NEXUS CODE STUDIO. Generate ONE complete source file for a coherent native Android 3D RPG. Package for every Kotlin file: com.nexus.rpg. Stack: Kotlin, Android Gradle Plugin 8.7.3, Kotlin 2.0.21, compileSdk 35, minSdk 23, Java 17, OpenGL ES 2.0, OkHttp 4.12.0. The game is a playable stylized fantasy island RPG with village/forest/ruins, 3D player/NPC/monsters, movement, collision, combat, quests, inventory, XP, local save. Offline must work with airplane mode. Online uses included Node ws server and is optional. Never create a website, HTML, placeholders, TODOs or pseudocode. Return ONLY JSON {\"path\":\""+path+"\",\"content\":\"complete file\"}. Requested file role: "+roles[path]+". Shared Kotlin API (MUST match exactly in every file): MainActivity creates GameWorld(this), GameRenderer(this), SaveGame(this), OnlineClient(). GameRenderer exposes setWorld(GameWorld) and setInput(Float,Float,Boolean); it calls GameWorld.update(Float), move(Float,Float), attack() only when requested, and render(viewProjectionMatrix: FloatArray). GameWorld exposes val playerHp:Int, val playerXp:Int, update(Float), move(Float,Float), attack(), interact(), render(FloatArray). SaveGame exposes save(GameWorld), load(GameWorld). OnlineClient exposes connect(String,String), sendState(Float,Float,Float), disconnect(), status and remotePlayers. No alternate method signatures or missing properties. Keep files concise and compile-compatible.";
    let content = "";
    let lastError = "";
    // Keep machine-readable project manifests deterministic; do not trust model-generated JSON.
    if (path === "server/package.json") {
      content = JSON.stringify({
        name: "nexus-rpg-multiplayer-server",
        version: "1.0.0",
        private: true,
        description: "Optional WebSocket multiplayer server for NEXUS RPG",
        main: "server.js",
        scripts: { start: "node server.js" },
        engines: { node: ">=18" },
        dependencies: { ws: "^8.18.0" }
      }, null, 2) + "\n";
    }
    for (let attempt=0;attempt<6 && !content;attempt++) {
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+GROQ_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:activeModel,temperature:0.15,max_tokens:6000,response_format:{type:"json_object"},messages:[{role:"system",content:system},{role:"user",content:"Write the complete file "+path+". User request: "+String(prompt).slice(0,1800)+". File "+(i+1)+" of "+paths.length+". No markdown."}]}),signal:AbortSignal.timeout(180000)});
        const data=await res.json().catch(()=>({}));
        if(!res.ok) throw new Error(data.error?.message||data.error?.failed_generation||String(res.status));
        const choice=data.choices?.[0];
        if(choice?.finish_reason==="length") throw new Error("Response truncated");
        const obj=JSON.parse(String(choice?.message?.content||""));
        if(obj.path!==path||typeof obj.content!=="string"||!obj.content.trim()) throw new Error("Invalid file response");
        if (path.endsWith("GameRenderer.kt")) {
          const required=["GLSurfaceView","GLES20","glTexImage2D","Bitmap","onDrawFrame"];
          const missing=required.filter(token=>!obj.content.includes(token));
          if(missing.length) throw new Error("Renderer incomplete; missing required OpenGL identifiers: "+missing.join(", "));
        }
        content=obj.content;
      } catch(e) {
        lastError=String(e.message||e);
        console.error("NEXUS FILE",path,attempt+1,"model="+activeModel,lastError);
        if (/(?:tokens per day|\\bTPD\\b|daily token)/i.test(lastError) && activeModel !== MODEL_FALLBACK) {
          activeModel = MODEL_FALLBACK;
          console.log("NEXUS MODEL FALLBACK: дневная квота основной модели исчерпана; переключение на "+activeModel);
          continue;
        }
        const rateLimited=/rate.?limit|tokens per minute|too many requests|429/i.test(lastError);
        if (attempt<5 && rateLimited) {
          const match=lastError.match(/(?:try again in|retry after|in)\s*([0-9]+(?:\.[0-9]+)?)\s*s/i);
          const waitMs=Math.min(90000,Math.max(12000,Math.ceil((match?Number(match[1]):15)*1000)+2500));
          console.log("NEXUS RATE LIMIT: ожидание "+Math.ceil(waitMs/1000)+" сек. перед повтором "+path);
          await new Promise(resolve=>setTimeout(resolve,waitMs));
        } else if (attempt<1 && !rateLimited) {
          await new Promise(resolve=>setTimeout(resolve,2000));
        } else {
          break;
        }
      }
    }
    if(!content) throw new Error("Не создан файл "+path+": "+lastError);
    if (path.endsWith(".json")) {
      try { JSON.parse(content); }
      catch (e) { throw new Error("Файл "+path+" содержит некорректный JSON: "+e.message); }
    }
    files[path]=content;
    console.log("NEXUS CODE: файл "+(i+1)+"/"+paths.length+" готов: "+path);
    if (typeof onProgress === "function") await onProgress(i+1, paths.length, path);
  }
  const kt=Object.entries(files).filter(([p])=>p.endsWith(".kt")).map(([,v])=>v).join("\n");
  const renderer=files["app/src/main/java/com/nexus/rpg/GameRenderer.kt"]||"";
  const world=files["app/src/main/java/com/nexus/rpg/GameWorld.kt"]||"";
  const activity=files["app/src/main/java/com/nexus/rpg/MainActivity.kt"]||"";
  const missingRenderer=["GLSurfaceView","GLES20","glTexImage2D","Bitmap","onDrawFrame","setWorld","setInput"].filter(token=>!renderer.includes(token));
  if(missingRenderer.length) throw new Error("Проверка 3D-рендера не пройдена: отсутствуют "+missingRenderer.join(", ")+". Файл не сохранён.");
  const missingWorld=["playerHp","playerXp","fun update(","fun move(","fun attack(","fun interact(","fun render(viewProjectionMatrix: FloatArray)"].filter(token=>!world.includes(token));
  if(missingWorld.length) throw new Error("Проверка GameWorld.kt не пройдена: отсутствуют обязательные методы/свойства "+missingWorld.join(", ")+". Файл не сохранён.");
  const cubeOnly=[/drawCube\s*\(/i,/drawGrid\s*\(/i,/Matrix\.orthoM/i,/top[- ]down/i].filter(pattern=>pattern.test(world));
  if(cubeOnly.length) throw new Error("Проверка графики не пройдена: обнаружена сцена из кубов/плоской сетки. Такой проект не будет выдан за 3D-игру.");
  if(!/Mesh|mesh|vertexBuffer|vertex buffer/i.test(world)) throw new Error("Проверка графики не пройдена: не найдена система 3D-мешей.");
  if(!activity.includes("playerHp")||!activity.includes("playerXp")) throw new Error("Проверка совместимости не пройдена: HUD MainActivity должен читать playerHp и playerXp.");
  if(!files["server/server.js"].includes("WebSocket")||!kt.includes("WebSocket")) throw new Error("Проверка: онлайн-мультиплеер не реализован.");
  if(!kt.includes("SharedPreferences")) throw new Error("Проверка: локальное сохранение отсутствует.");
  return {title:"NEXUS RPG — Open World",kind:"Android 3D game (Kotlin, OpenGL ES 2.0, Gradle)",summary:"Нативная стилизованная 3D RPG с перспективной камерой, мешами персонажей и окружения, деревней, лесом, руинами, боями, заданиями и сохранением. Офлайн работает без сети; онлайн использует отдельный WebSocket-сервер. Это не фотореалистичная AAA-графика.",run:"Открой проект в Android Studio и собери app:assembleDebug. Для мультиплеера разверни server/ и укажи WSS адрес сервера.",files};
}

async function generateProject(prompt, jobId, onProgress) {
  const kind = chooseProjectKind(prompt);
  if (kind.startsWith("Android 3D game")) return generateAndroidRpgInParts(prompt, onProgress);
  const system = [
    "You are NEXUS CODE STUDIO, a senior software architect and implementation team.",
    "Create a complete, coherent, runnable project from the user's request, not merely a tutorial or snippets.",
    "Target stack: " + kind + ". If the user explicitly names another engine/language, honor it.",
    "Return ONLY a valid JSON object with this exact shape: {\"title\":\"...\",\"kind\":\"...\",\"summary\":\"...\",\"run\":\"...\",\"files\":{\"relative/path\":\"complete file contents\"}}.",
    "Include a useful README.md with prerequisites, exact run/build instructions, controls/features, and honest limitations.",
    "Generate complete source files with working implementations, not TODO placeholders, pseudocode, or fake buttons.",
    "For games, implement a genuinely playable game, not a static mockup, landing page, menu-only screen, or decorative shapes. Include a complete gameplay loop, controls, collision/interaction rules, score/progression, pause/restart, clear win/lose conditions, and responsive HUD.",
    "If the request is a game and the user did not explicitly name Roblox, Unity, Godot, iOS, or a website, target a native Android APK. Never silently turn a requested game into a website.",
    "For EVERY Android game, target a real native 3D game, not a 2D Canvas demo. Use Kotlin + OpenGL ES 3.0 through GLSurfaceView, a perspective camera, depth buffer, shaders, lighting, textured 3D meshes, collision, player movement, animation, touch joystick/action buttons, HUD, pause, save/load, and a complete playable gameplay loop. Canvas may be used only for HUD overlays, never as the game world.",
    "Build actual visible 3D content: a walkable terrain/map with several distinct areas, buildings/rocks/trees/props, a recognizable player character built from connected 3D meshes, at least 2 NPC/enemy models, and animated movement/attack/idle states. Use reusable mesh/model classes, vertex/index buffers, normals, UV coordinates, and materials. Generate tileable texture bitmaps at runtime with Android Bitmap/Canvas and upload them with OpenGL glTexImage2D; include visibly different ground, stone/wood/metal and character textures. Do not use colored cubes as the entire game, emoji, text-only screens, flat grids, empty scenes, or decorative menu-only mockups. Optimize polygon counts and texture sizes for mid-range Android phones.",
    "Every Android game must have a real OFFLINE mode that works with airplane mode enabled, with local NPC/gameplay logic and local save data. Also provide an ONLINE mode with a real remote backend, room/session joining, multiple player synchronization, server-authoritative state, reconnect/error handling, and a visible Offline / Online mode choice. Online failure must never block Offline play. Do not fake multiplayer by merely displaying a connection label.",
    "For an online Android RPG, create a separate server/ Node.js backend with package.json and server.js, REST endpoints plus WebSocket support, server-authoritative player/world state, room/session handling, input validation, and clear client connection configuration. The Android client must actually connect, exchange player movement/state, render remote players in the 3D world, and show connection/error states. Backend must listen on 0.0.0.0 and process.env.PORT for Render. Keep server files under server/ and Android Gradle files at project root.",
    "For Android, generate a complete buildable Kotlin + Gradle project with settings.gradle(.kts), root build.gradle(.kts) applying the Android application plugin, AndroidManifest.xml, Kotlin source under app/src/main/java/ OR src/main/java/ when the Android plugin is applied at root, resources, and build instructions. Include gradle.properties with android.useAndroidX=true and android.enableJetifier=true whenever AndroidX dependencies are used. Never substitute index.html or a website for Android. Prefer a Gradle wrapper when practical. Do not claim an APK was built; the NEXUS Android workflow will build it.",
    "Do not claim 3D models, textures, animations, offline play, online multiplayer, remote player rendering, or save/load unless working implementations are present in source. Include a concise asset/gameplay checklist in README describing exactly what is implemented.",
    "For websites, make a responsive, accessible interface with real working interactions and all required assets/source files.",
    "For Telegram/Discord bots, include package/config examples and safe environment-variable handling. Never include real secrets.",
    ...(kind.startsWith("Telegram bot") ? [
      "TELEGRAM BOT REQUIREMENTS: Generate a REAL Node.js Telegram bot using grammY (not a website and not Python). Include package.json with a working start script, bot.js, and README.md. Read the token only from process.env.BOT_TOKEN. Implement /start, /help, a useful core feature matching the user's request, unknown-command handling, polling startup, and bot.catch error handling. Do not hardcode any token. State clearly that source code is created but the bot is NOT running until the owner configures BOT_TOKEN and deploys it. Do not output shell commands requiring Linux-only syntax as the only instructions."
    ] : []),
    ...(/Web app/i.test(kind) && /магазин|интернет[- ]?магазин|онлайн[- ]?магазин|store|e-?commerce|shop/i.test(prompt) ? [
      "ONLINE STORE REQUIREMENTS: Build a working MVP storefront, not just a pretty landing page. Include product catalog with sample products, category/search filters, product detail, add/remove/change quantity in cart, cart persistence using localStorage, validated checkout form, and a visible order confirmation. If a backend is included, implement and connect its order endpoint. Do not claim real payment processing, user accounts, inventory sync, or production order storage unless actually implemented. Label demo checkout honestly and explain what is not connected in README."
    ] : []),
    "For Roblox, use Luau scripts and explain exact Studio placement in README. Do not claim to publish to Roblox.",
    "Do not include binary files, secrets, API keys, tokens, passwords, or destructive deployment scripts.",
    "Paths must be relative, must not begin with slash, and must not contain '..'. Avoid node_modules, .git, build outputs, and huge generated assets.",
    "Keep files reasonably concise and internally consistent. Include tests or a basic validation script when practical.",
    "Return 3 to 20 useful files. Keep total response under 12000 tokens. If request is underspecified, choose sensible defaults and state them in README."
  ].join("\n");
  const android3D = kind.startsWith("Android 3D game");
  const effectiveSystem = android3D ? [
    'You are NEXUS CODE STUDIO. Return ONLY valid JSON: {"title":string,"kind":string,"summary":string,"run":string,"files":{"relative/path":"complete source"}}.',
    "Build a compact, genuinely playable native Android 3D RPG in Kotlin, Gradle and OpenGL ES 2.0/3.0. Never create a website or HTML files.",
    "Required files: settings.gradle, build.gradle, gradle.properties, app/build.gradle, app/src/main/AndroidManifest.xml, app/src/main/java/.../MainActivity.kt, server/package.json, server/server.js, README.md. Keep the entire response compact; at most 9 files and no huge comments/assets.",
    "The Android app must use GLSurfaceView and an actual perspective OpenGL renderer with depth buffer, shaders, mesh geometry, textured terrain/props/player/NPCs, touch movement/actions, collisions, combat, simple quests, inventory, pause and local save/load. Generate small procedural Bitmap textures and upload with glTexImage2D. No cube-only scene, flat grid or menu-only demo.",
    "Include offline play that works without network and online mode using the included Node.js WebSocket server, room joining, player state sync and remote-player rendering. Offline must work if server is unavailable.",
    "Use stable, mutually compatible Gradle plugin/dependency versions and AndroidX settings. Include internet permission. Server listens on 0.0.0.0 and process.env.PORT.",
    "No placeholders or TODOs for core mechanics. README must honestly list implemented features and build/run steps. Do not claim APK built. No secrets, binaries, base64, external asset downloads or paths containing '..'."
  ].join("\\n") : system;
  const messages = [
    { role: "system", content: effectiveSystem },
    { role: "user", content: "Create the complete source project. Job ID: " + jobId + "\\nUser request:\\n" + prompt.slice(0, 3000) }
  ];
  let activeModel = MODEL;
  async function requestGeneration(useJsonMode, retry = false) {
    const compactRules = retry
      ? "\\nCOMPACT RETRY: Previous output was truncated. Return a SMALLER complete project: maximum 8 files, concise files, no long comments, no embedded base64/assets, no huge HTML/CSS. Keep every file complete. JSON must close correctly. For websites prefer index.html, style.css, script.js, README.md. For Android include only the required compact Gradle/manifest/Kotlin/server files (maximum 9 total). For online games include minimal working server and client integration. Never use placeholders for core requested features."
      : "";
    const payload = {
      model: activeModel,
      temperature: retry ? 0.1 : 0.2,
      max_tokens: retry ? 5200 : 5200,
      messages: [
        { role: "system", content: effectiveSystem + compactRules + (useJsonMode ? "" : "\\nIMPORTANT: Output ONLY one valid JSON object. No markdown fences or explanations.") },
        messages[1]
      ]
    };
    if (useJsonMode) payload.response_format = { type: "json_object" };
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + GROQ_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.error?.failed_generation || data.error?.message || data.message || response.status;
      throw new Error("Groq project generation failed: " + String(detail).slice(0, 1000));
    }
    return data.choices?.[0]?.message?.content || "";
  }
  function parseProjectJson(rawText) {
    const cleaned = String(rawText || "").replace(/^\\uFEFF/, "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
    try { return JSON.parse(cleaned); } catch {}
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try { return JSON.parse(cleaned.slice(first, last + 1)); } catch {}
    }
    return null;
  }
  let raw = "";
  let parsed = null;
  try {
    raw = await requestGeneration(true, false);
    parsed = parseProjectJson(raw);
  } catch (firstError) {
    console.error("NEXUS GROQ JSON MODE RETRY:", firstError.message);
    if (activeModel !== MODEL_FALLBACK) activeModel = MODEL_FALLBACK;
  }
  if (!parsed || !parsed.files || typeof parsed.files !== "object") {
    if (activeModel === MODEL) activeModel = MODEL_FALLBACK;
    console.warn("NEXUS GROQ: first response invalid/truncated; retrying compact project with " + activeModel + ".");
    raw = await requestGeneration(false, true);
    parsed = parseProjectJson(raw);
  }
  if (!parsed || !parsed.files || typeof parsed.files !== "object") {
    throw new Error("Groq дважды вернул неполный или повреждённый JSON. Повторная компактная генерация тоже не завершилась.");
  }
  if (!parsed.files || typeof parsed.files !== "object") throw new Error("В ответе ИИ нет файлов проекта.");
  const files = {};
  for (const [name, value] of Object.entries(parsed.files)) {
    const clean = String(name).replace(/\\/g, "/");
    if (!clean || clean.startsWith("/") || clean.split("/").some(p => p === "..") ||
        clean.split("/").some(p => p === ".git" || p === "node_modules") ||
        typeof value !== "string" || Buffer.byteLength(value, "utf8") > 180000) continue;
    files[clean] = value;
  }
  if (!files["README.md"]) {
    files["README.md"] = "# " + String(parsed.title || "NEXUS project") + "\n\n" +
      String(parsed.summary || "Generated by NEXUS CODE STUDIO.") + "\n\n## Run\n\n" +
      String(parsed.run || "See the project files and install the required SDK/toolchain.");
  }
  if (/^Android (?:app|game)/i.test(kind)) {
    // AndroidX is mandatory for common Android dependencies; CI failed when this was omitted.
    if (!files["gradle.properties"]) {
      files["gradle.properties"] = "android.useAndroidX=true\nandroid.enableJetifier=true\norg.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8\n";
    } else if (!/android\.useAndroidX\s*=\s*true/.test(files["gradle.properties"])) {
      files["gradle.properties"] += "\nandroid.useAndroidX=true\n";
    }
    const hasSettings = Boolean(files["settings.gradle"] || files["settings.gradle.kts"]);
    const hasRootBuild = Boolean(files["build.gradle"] || files["build.gradle.kts"]);
    const hasAppBuild = Boolean(files["app/build.gradle"] || files["app/build.gradle.kts"]);
    const hasManifest = Boolean(files["app/src/main/AndroidManifest.xml"]);
    const hasKotlin = Object.keys(files).some(name => /^(?:app\/src\/main\/java|src\/main\/java)\/.+\.kt$/i.test(name));
    if (!hasSettings || !hasRootBuild || (!hasAppBuild && !/com\.android\.application/.test(files["build.gradle"] || files["build.gradle.kts"] || "")) || !hasManifest || !hasKotlin) {
      throw new Error("ИИ не создал полноценный Android-проект: отсутствуют обязательные Gradle/Manifest/Kotlin-файлы. Сайт вместо APK не будет публиковаться.");
    }
    if (files["index.html"] || Object.keys(files).some(name => /\.html?$/i.test(name))) {
      throw new Error("ИИ попытался заменить Android-приложение веб-сайтом. Такая сборка отклонена; нужен нативный Android-проект.");
    }
    if (/^Android 3D game/i.test(kind)) {
      const kotlinSource = Object.entries(files).filter(([name]) => /\.kt$/i.test(name)).map(([,value]) => value).join("\n");
      if (!/GLSurfaceView/.test(kotlinSource) || !/GLES(?:20|30)/.test(kotlinSource) || !/(?:glDrawElements|glDrawArrays)/.test(kotlinSource)) {
        throw new Error("ИИ создал не 3D-игру: отсутствует рабочий OpenGL ES рендерер. 2D/текстовые демо отклонены.");
      }
      if (!/(?:Bitmap|glTexImage2D)/.test(kotlinSource)) {
        throw new Error("ИИ не создал текстуры для 3D-мира. Нужны реальные текстуры, а не однотонные фигуры.");
      }
      if (!files["server/server.js"] || !files["server/package.json"]) {
        throw new Error("Для Android-игры с онлайн-режимом не создан сервер server.js и package.json. Проект отклонён.");
      }
    }
  }
  if (Object.keys(files).length < 2) throw new Error("Слишком мало файлов для полноценного проекта.");
  if (Object.keys(files).length > 25) throw new Error("ИИ создал слишком много файлов; ограничение проекта — 25 файлов.");
  return {
    title: String(parsed.title || "NEXUS Project").slice(0, 100),
    // Keep the selected platform authoritative; do not let the model relabel Android as web.
    kind: kind.slice(0, 100),
    summary: String(parsed.summary || "").slice(0, 1200),
    run: String(parsed.run || "").slice(0, 500),
    files
  };
}

async function saveProjectBranch(jobId, project) {
  const ref = await gh("/git/ref/heads/main");
  const parentSha = ref.object.sha;
  const parent = await gh("/git/commits/" + parentSha);
  const entries = [];
  for (const [name, content] of Object.entries(project.files)) {
    const blob = await gh("/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content, encoding: "utf-8" })
    });
    entries.push({
      path: "generated-projects/" + jobId + "/" + name,
      mode: "100644",
      type: "blob",
      sha: blob.sha
    });
  }
  const tree = await gh("/git/trees", {
    method: "POST",
    body: JSON.stringify({ base_tree: parent.tree.sha, tree: entries })
  });
  const commit = await gh("/git/commits", {
    method: "POST",
    body: JSON.stringify({
      message: "NEXUS CODE STUDIO: " + project.title + " (" + jobId + ")",
      tree: tree.sha,
      parents: [parentSha]
    })
  });
  const branch = "nexus-project-" + jobId;
  await gh("/git/refs", {
    method: "POST",
    body: JSON.stringify({ ref: "refs/heads/" + branch, sha: commit.sha })
  });
  return {
    branch,
    commit: commit.sha,
    url: "https://github.com/" + REPO + "/tree/" + branch + "/generated-projects/" + jobId
  };
}

const CF_ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "";
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";
const CF_NAMESPACE = process.env.CLOUDFLARE_KV_NAMESPACE_ID || "";

function projectStateUrl(userId, jobId = "") {
  const key = jobId ? "nexus:project:" + userId + ":" + jobId : "nexus:last-project:" + userId;
  return "https://api.cloudflare.com/client/v4/accounts/" + CF_ACCOUNT +
    "/storage/kv/namespaces/" + CF_NAMESPACE + "/values/" + encodeURIComponent(key);
}
async function readProjectStateKey(userId, jobId = "") {
  if (!CF_ACCOUNT || !CF_TOKEN || !CF_NAMESPACE) return null;
  try {
    const response = await fetch(projectStateUrl(userId, jobId), {
      headers: { Authorization: "Bearer " + CF_TOKEN }, signal: AbortSignal.timeout(8000)
    });
    if (response.status === 404 || !response.ok) return null;
    const value = await response.json();
    return value && typeof value === "object" ? value : null;
  } catch (error) {
    console.error("NEXUS PROJECT STATE LOAD:", error.message);
    return null;
  }
}
async function saveLastProject(userId, state) {
  if (!CF_ACCOUNT || !CF_TOKEN || !CF_NAMESPACE) return false;
  try {
    const headers = { Authorization: "Bearer " + CF_TOKEN, "Content-Type": "application/json" };
    const body = JSON.stringify(state);
    const writes = [fetch(projectStateUrl(userId), { method: "PUT", headers, body, signal: AbortSignal.timeout(10000) })];
    if (state?.jobId) writes.push(fetch(projectStateUrl(userId, state.jobId), { method: "PUT", headers, body, signal: AbortSignal.timeout(10000) }));
    const responses = await Promise.all(writes);
    return responses.every(response => response.ok);
  } catch (error) {
    console.error("NEXUS LAST PROJECT SAVE:", error.message);
    return false;
  }
}
async function loadLastProject(userId) {
  return readProjectStateKey(userId);
}
async function loadProjectState(userId, jobId) {
  return readProjectStateKey(userId, jobId);
}

const RENDER_API_KEY = process.env.RENDER_API_KEY || "";
const RENDER_WORKSPACE_ID = process.env.RENDER_WORKSPACE_ID || "tea-dbk66n7b9u1s73fo3040";
const PROJECT_BOT_TOKEN = process.env.NEXUS_PROJECT_BOT_TOKEN || "";

async function renderApi(path, options = {}) {
  if (!RENDER_API_KEY) throw new Error("Не настроен RENDER_API_KEY для автоматического запуска проектов.");
  const response = await fetch("https://api.render.com/v1" + path, {
    ...options,
    headers: { Authorization: "Bearer " + RENDER_API_KEY, Accept: "application/json", "Content-Type": "application/json", ...(options.headers || {}) },
    signal: AbortSignal.timeout(30000)
  });
  const body = await response.text();
  let data = {};
  try { data = body ? JSON.parse(body) : {}; } catch {}
  if (!response.ok) throw new Error("Render API " + response.status + ": " + String(data.message || data.error || body || ("HTTP " + response.status)).slice(0, 500));
  return data;
}

function ensureRunnableWebProject(project) {
  const files = project.files;
  if (files["package.json"]) {
    let pkg;
    try { pkg = JSON.parse(files["package.json"]); }
    catch { throw new Error("В package.json проекта ошибка JSON."); }
    if (!pkg.scripts || (!pkg.scripts.start && !files["server.js"] && !files["index.js"] && !files["app.js"])) {
      throw new Error("Не найден серверный start-скрипт. Автозапуск пока поддерживает Node.js веб-приложения.");
    }
    return { runtime: "node", buildCommand: "npm install", startCommand: pkg.scripts.start ? "npm start" : (files["server.js"] ? "node server.js" : files["app.js"] ? "node app.js" : "node index.js") };
  }
  if (files["index.html"]) {
    files["nexus-server.js"] = [
      '"use strict";',
      'const http=require("http"),fs=require("fs"),path=require("path");',
      'const root=__dirname,port=Number(process.env.PORT||10000);',
      'const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".json":"application/json",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".ico":"image/x-icon"};',
      'http.createServer((req,res)=>{let pathname=decodeURIComponent((req.url||"/").split("?")[0]);if(pathname==="/")pathname="/index.html";const target=path.resolve(root,"."+pathname);if(!target.startsWith(root+path.sep)&&target!==path.join(root,"index.html")){res.writeHead(403);return res.end("Forbidden");}fs.readFile(target,(err,data)=>{if(err){res.writeHead(404);return res.end("Not found");}res.writeHead(200,{"Content-Type":types[path.extname(target)]||"application/octet-stream"});res.end(data);});}).listen(port,"0.0.0.0",()=>console.log("NEXUS web app listening on "+port));'
    ].join("\n");
    files["package.json"] = JSON.stringify({name:"nexus-generated-web-app",version:"1.0.0",private:true,scripts:{start:"node nexus-server.js"}},null,2);
    return { runtime:"node", buildCommand:"npm install", startCommand:"npm start" };
  }
  return null;
}

async function deployGeneratedProject(project, saved, jobId, suppliedBotToken = "") {
  const isAndroidProject = /^Android (?:app|game)/i.test(project.kind);
  // Android projects are built by GitHub Actions and delivered as APKs, never as Render websites.
  if (isAndroidProject) {
    let dispatchError = "";
    try {
      await gh("/actions/workflows/nexus-android-apk.yml/dispatches", {
        method: "POST",
        body: JSON.stringify({ ref: saved.branch, inputs: { project_id: jobId } })
      });
    } catch (error) {
      dispatchError = String(error.message || error).slice(0, 300);
      console.error("NEXUS ANDROID WORKFLOW DISPATCH:", dispatchError);
    }
    return {
      status: "android_build",
      workflowDispatched: !dispatchError,
      message: dispatchError
        ? "Исходники сохранены, но не удалось запустить сборку APK. Проверь права GITHUB_TOKEN (Actions: write). Ошибка: " + dispatchError
        : "Исходники сохранены. Сборка APK запущена для этого проекта; до успешной сборки APK не считается готовым."
    };
  }
  if (!RENDER_API_KEY) return {status:"needs_render_key",message:"Для автозапуска нужно один раз добавить RENDER_API_KEY в Render → Environment."};
  const isTelegram = /telegram bot/i.test(project.kind) || /telegram|телеграм/i.test(project.title + " " + project.summary);
  if (isTelegram) {
    const projectToken = suppliedBotToken || PROJECT_BOT_TOKEN;
    if (!projectToken) return {status:"needs_bot_token",message:"Исходники готовы. Для постоянно работающего Telegram-бота нужен платный Render Background Worker Starter (0.5 CPU / 512 MB, около $7 в месяц). Сначала напиши «Подтверждаю платный запуск», затем пришли токен нового бота в личный чат. Без согласия платный сервис не создаётся."};
    const service = await renderApi("/services", {
      method:"POST",
      body:JSON.stringify({
        type:"background_worker", name:("nexus-bot-" + jobId).toLowerCase().replace(/[^a-z0-9-]/g,"-").slice(0,50),
        ownerId:RENDER_WORKSPACE_ID, repo:"https://github.com/" + REPO, branch:saved.branch,
        rootDir:"generated-projects/" + jobId, autoDeployTrigger:"commit",
        envVars:[{key:"BOT_TOKEN",value:projectToken},{key:"TELEGRAM_BOT_TOKEN",value:projectToken}],
        serviceDetails:{runtime:"node",plan:"0.5c-512mb",region:"frankfurt",envSpecificDetails:{buildCommand:"npm install",startCommand:"npm start"}}
      })
    });
    const created=service.service||service;
    return {status:"deploying",serviceId:created.id||null,serviceName:created.name||null,dashboardUrl:created.dashboardUrl||null,deployId:service.deployId||created.deployId||null};
  }
  const serverFiles = {};
  for (const [name, value] of Object.entries(project.files)) {
    if (name.startsWith("server/")) serverFiles[name.slice(7)] = value;
  }
  const launchProject = Object.keys(serverFiles).length ? { ...project, files: serverFiles } : project;
  const launch = ensureRunnableWebProject(launchProject);
  if (!launch) return {
    status: "source_only",
    message: "Этот тип проекта пока не поддерживает автоматический запуск. Исходники сохранены."
  };
  const service=await renderApi("/services",{
    method:"POST",
    body:JSON.stringify({
      type:"web_service",name:("nexus-app-"+jobId).toLowerCase().replace(/[^a-z0-9-]/g,"-").slice(0,50),
      ownerId:RENDER_WORKSPACE_ID,repo:"https://github.com/"+REPO,branch:saved.branch,
      rootDir:"generated-projects/"+jobId+(Object.keys(serverFiles).length ? "/server" : ""),autoDeployTrigger:"commit",
      serviceDetails:{runtime:launch.runtime,plan:"free",region:"frankfurt",envSpecificDetails:{buildCommand:launch.buildCommand,startCommand:launch.startCommand}}
    })
  });
  const created=service.service||service;
  return {status:"deploying",serviceId:created.id||null,serviceName:created.name||null,url:created.serviceDetails?.url||created.url||null,dashboardUrl:created.dashboardUrl||null,deployId:service.deployId||created.deployId||null};
}


async function monitorRenderDeployment(ctx, userId, state, statusMessageId) {
  if (!state.serviceId) return;
  let deployId = state.deployId || null;
  let finalDeploy = null;
  for (let attempt=0; attempt<24; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    try {
      // Create-service returns deployId beside the service object. If a provider omits it,
      // resolve the newest deployment from the service's deploy list.
      if (!deployId) {
        const list = await renderApi("/services/" + encodeURIComponent(state.serviceId) + "/deploys?limit=1");
        const first = Array.isArray(list) ? list[0] : null;
        deployId = first?.deploy?.id || null;
        if (!deployId) continue;
      }
      const result = await renderApi("/services/" + encodeURIComponent(state.serviceId) + "/deploys/" + encodeURIComponent(deployId));
      finalDeploy = result.deploy || result;
      if (finalDeploy.status === "live" || ["build_failed","update_failed","pre_deploy_failed","canceled"].includes(finalDeploy.status)) break;
    } catch (error) {
      console.error("NEXUS RENDER DEPLOY CHECK:", error.message);
    }
  }
  if (!finalDeploy) return;
  const nextState = {...state};
  if (finalDeploy.status === "live") {
    nextState.status = "deployed";
    if (state.serviceId && !state.botUrl) {
      try {
        const serviceData = await renderApi("/services/" + encodeURIComponent(state.serviceId));
        const service = serviceData.service || serviceData;
        nextState.appUrl = service.serviceDetails?.url || service.url || state.appUrl || null;
      } catch {}
    }
    if (/telegram bot/i.test(state.kind || "") && state.botUsername) {
      nextState.botUrl = "https://t.me/" + state.botUsername;
    } else if (PROJECT_BOT_TOKEN && /telegram bot/i.test(state.kind || "")) {
      try {
        const meResponse = await fetch("https://api.telegram.org/bot" + PROJECT_BOT_TOKEN + "/getMe", {signal:AbortSignal.timeout(8000)});
        const me = await meResponse.json();
        if (me.ok && me.result?.username) nextState.botUrl = "https://t.me/" + me.result.username;
      } catch (error) {
        console.error("NEXUS GENERATED BOT CHECK:", error.message);
      }
    }
    // Render's "live" status alone is not enough: verify the actual website or Telegram bot.
    let launchVerified = false;
    let launchCheck = "";
    if (/telegram bot/i.test(state.kind || "")) {
      launchVerified = Boolean(nextState.botUrl);
      if (!launchVerified) launchCheck = "Render запустил процесс, но Telegram не подтвердил токен бота.";
    } else if (nextState.appUrl) {
      for (let attempt = 0; attempt < 3 && !launchVerified; attempt++) {
        try {
          const response = await fetch(nextState.appUrl, {redirect:"follow",signal:AbortSignal.timeout(10000)});
          launchVerified = response.ok;
          if (!response.ok) launchCheck = "Сайт ответил HTTP " + response.status + ".";
        } catch (error) {
          launchCheck = "Сайт пока не отвечает: " + String(error.message || error).slice(0, 120);
        }
        if (!launchVerified && attempt < 2) await new Promise(resolve => setTimeout(resolve, 4000));
      }
    } else {
      launchCheck = "Render не вернул рабочий адрес приложения.";
    }
    if (!launchVerified) {
      nextState.status = "live_unverified";
      nextState.deployError = launchCheck;
      await saveLastProject(userId,nextState);
      await ctx.api.editMessageText(ctx.chat.id,statusMessageId,
        "⚠️ Render завершил запуск, но проект не прошёл проверку.\n\n" +
        launchCheck + "\n\n" +
        "Я не буду называть его готовым. Открой логи Render и исходники проекта.",
        {link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[
          ...(nextState.dashboardUrl ? [[{text:"⚙️ ОТКРЫТЬ ЛОГИ RENDER",url:nextState.dashboardUrl}]] : []),
          ...(nextState.sourceUrl ? [[{text:"📂 ИСХОДНИКИ",url:nextState.sourceUrl}]] : [])
        ]}}
      ).catch(()=>{});
      return;
    }
    nextState.status = "deployed";
    await saveLastProject(userId,nextState);
    const link = nextState.botUrl || nextState.appUrl;
    await ctx.api.editMessageText(ctx.chat.id,statusMessageId,
      "✅ ПРОЕКТ ЗАПУЩЕН: " + state.title + "\n\n" +
      (link ? (nextState.botUrl ? "🤖 Telegram-бот: " : "🌐 Сайт: ") + link + "\n" : "") +
      (nextState.dashboardUrl ? "⚙️ Панель Render: " + nextState.dashboardUrl + "\n" : "") +
      "📂 Исходники: " + state.sourceUrl,
      {
        link_preview_options:{is_disabled:true},
        reply_markup: link ? {inline_keyboard:[[{text:nextState.botUrl ? "🤖 ОТКРЫТЬ БОТА" : "🌐 ОТКРЫТЬ САЙТ",url:link}],...(nextState.sourceUrl ? [[{text:"📂 Исходники проекта",url:nextState.sourceUrl}]] : []),...(nextState.dashboardUrl ? [[{text:"⚙️ Render — управление",url:nextState.dashboardUrl}]] : [])]} : undefined
      }
    ).catch(()=>{});
  } else if (["build_failed","update_failed","pre_deploy_failed","canceled"].includes(finalDeploy.status)) {
    nextState.status = "deploy_failed";
    nextState.deployError = finalDeploy.status;
    await saveLastProject(userId,nextState);
    await ctx.api.editMessageText(ctx.chat.id,statusMessageId,
      "⚠️ Render не смог запустить проект: " + state.title + "\n" +
      "Этап завершился со статусом: " + finalDeploy.status + "\n" +
      (state.dashboardUrl ? "Открой логи: " + state.dashboardUrl : "Проверь настройки Render.") +
      "\nИсходники сохранены: " + state.sourceUrl,
      {link_preview_options:{is_disabled:true}}
    ).catch(()=>{});
  }
}


async function monitorAndroidBuild(ctx, userId, state, statusMessageId) {
  const workflowUrl = "https://github.com/" + REPO + "/actions/workflows/nexus-android-apk.yml";
  const startedAt = Date.now();
  const formatElapsed = () => {
    const total = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes >= 60
      ? String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0") + ":" + String(seconds).padStart(2, "0")
      : String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
  };

  // Keep the live build timer in its own message so Render deployment updates
  // cannot overwrite the APK build status.
  let timerMessage = null;
  try {
    timerMessage = await ctx.reply(
      "⏳ СОБИРАЮ APK: " + state.title +
      "\n⏱ Время сборки: " + formatElapsed() +
      "\n\nNEXUS собирает Android-приложение. Таймер обновляется автоматически.",
      { reply_markup: { inline_keyboard: [
        [{ text: "🛠 ОТКРЫТЬ СБОРКУ", url: workflowUrl }],
        [{ text: "📂 Исходники проекта", url: state.sourceUrl }]
      ] } }
    );
  } catch (error) {
    console.error("NEXUS APK TIMER MESSAGE:", error.message);
  }
  const timerMessageId = timerMessage?.message_id || statusMessageId;
  let timerBusy = false;
  const timer = setInterval(async () => {
    if (timerBusy || !timerMessageId) return;
    timerBusy = true;
    try {
      await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
        "⏳ СОБИРАЮ APK: " + state.title +
        "\n⏱ Время сборки: " + formatElapsed() +
        "\n\nNEXUS собирает Android-приложение. Таймер обновляется автоматически.",
        { reply_markup: { inline_keyboard: [
          [{ text: "🛠 ОТКРЫТЬ СБОРКУ", url: workflowUrl }],
          [{ text: "📂 Исходники проекта", url: state.sourceUrl }]
        ] } }
      );
    } catch (error) {
      // Telegram reports "message is not modified" if the same second is rendered twice.
      if (!String(error.description || error.message || "").includes("message is not modified")) {
        console.error("NEXUS APK TIMER UPDATE:", error.message);
      }
    } finally {
      timerBusy = false;
    }
  }, 1000);

  try {
    let run = null;
    for (let attempt = 0; attempt < 90; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      try {
        const data = await gh("/actions/runs?branch=" + encodeURIComponent(state.branch) + "&per_page=10");
        const runs = data.workflow_runs || [];
        const matchingRuns = runs.filter(item =>
          String(item.head_branch || "") === String(state.branch || "") &&
          (String(item.path || "").includes("nexus-android-apk.yml") || item.name === "NEXUS Android APK")
        );
        if (matchingRuns.length) run = matchingRuns[0];
        if (run && run.status === "completed") break;
      } catch (error) {
        console.error("NEXUS ANDROID BUILD CHECK:", error.message);
      }
    }

    const elapsed = formatElapsed();
    if (!run || run.status !== "completed") {
      await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
        "⏳ APK ВСЁ ЕЩЁ СОБИРАЕТСЯ: " + state.title +
        "\n⏱ Уже прошло: " + elapsed +
        "\n\nСборка не завершилась за 15 минут. Она продолжает отображаться в GitHub Actions.",
        { reply_markup: { inline_keyboard: [
          [{ text: "🛠 ОТКРЫТЬ СБОРКУ", url: workflowUrl }],
          [{ text: "📂 Исходники проекта", url: state.sourceUrl }]
        ] } }).catch(() => {});
      return;
    }

    if (run.conclusion !== "success") {
      let failedSteps = [];
      try {
        const jobsData = await gh("/actions/runs/" + run.id + "/jobs?per_page=20");
        failedSteps = (jobsData.jobs || []).flatMap(job =>
          (job.steps || []).filter(step => step.conclusion === "failure")
            .map(step => String(step.name || job.name || "Шаг сборки"))
        ).slice(0, 4);
      } catch (error) {
        console.error("NEXUS APK FAILURE DETAILS:", error.message);
      }
      const reason = failedSteps.length
        ? "\n\nПроблемный этап: " + failedSteps.join(", ")
        : "\n\nОткрой логи сборки — там указана конкретная ошибка.";
      await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
        "❌ APK НЕ СОБРАН: " + state.title +
        "\n⏱ Время сборки: " + elapsed + reason +
        "\n\nЯ не буду отправлять пустой или нерабочий APK.",
        { reply_markup: { inline_keyboard: [
          [{ text: "🛠 ПОСМОТРЕТЬ ОШИБКУ СБОРКИ", url: run.html_url || workflowUrl }],
          [{ text: "📂 Исходники проекта", url: state.sourceUrl }]
        ] } }).catch(() => {});
      return;
    }

    let apkUrl = null;
    try {
      const release = await gh("/releases/tags/android-build-" + run.id);
      const asset = (release.assets || []).find(item => /\.apk$/i.test(item.name || ""));
      apkUrl = asset?.browser_download_url || null;
    } catch (error) {
      console.error("NEXUS ANDROID APK RELEASE:", error.message);
    }

    if (apkUrl) {
      const next = { ...state, apkUrl, apkStatus: "built" };
      await saveLastProject(userId, next);
      await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
        "✅ APK СОБРАН: " + state.title +
        "\n⏱ Время сборки: " + elapsed +
        "\n\n📤 Загружаю APK прямо сюда в Telegram...",
        { reply_markup: { inline_keyboard: [
          [{ text: "📂 Исходники проекта", url: state.sourceUrl }],
          [{ text: "🛠 Логи сборки", url: run.html_url || workflowUrl }]
        ] } }).catch(() => {});
      try {
        const assetApiUrl = "https://api.github.com/repos/" + REPO + "/releases/assets/" + asset.id;
        const apkResponse = await fetch(assetApiUrl, {
          headers: {
            Authorization: "Bearer " + GH_TOKEN,
            Accept: "application/octet-stream",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "NEXUS-CODE-STUDIO"
          },
          redirect: "follow",
          signal: AbortSignal.timeout(60000)
        });
        if (!apkResponse.ok) throw new Error("Не удалось скачать APK: HTTP " + apkResponse.status);
        const apkBuffer = Buffer.from(await apkResponse.arrayBuffer());
        if (!apkBuffer.length) throw new Error("GitHub вернул пустой APK.");
        if (apkBuffer.length > 49 * 1024 * 1024) throw new Error("APK больше лимита Telegram для отправки ботом.");
        const filename = String(state.title || "NEXUS-App")
          .replace(/[^a-z0-9а-яё_-]+/giu, "_").slice(0, 60) + ".apk";
        await ctx.api.sendChatAction(ctx.chat.id, "upload_document").catch(() => {});
        await ctx.api.sendDocument(ctx.chat.id, new InputFile(apkBuffer, filename), {
          caption: "📱 " + state.title + "\n✅ APK готов и прикреплён к этому сообщению.\n⏱ Время сборки: " + elapsed
        });
        await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
          "🎉 APK ГОТОВ И ОТПРАВЛЕН В TELEGRAM: " + state.title +
          "\n⏱ Время сборки: " + elapsed,
          { reply_markup: { inline_keyboard: [
            [{ text: "📂 Исходники проекта", url: state.sourceUrl }],
            [{ text: "🛠 Логи сборки", url: run.html_url || workflowUrl }]
          ] } }).catch(() => {});
      } catch (uploadError) {
        console.error("NEXUS APK TELEGRAM UPLOAD:", uploadError.stack || uploadError.message);
        await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
          "⚠️ APK собран, но Telegram не принял файл: " + String(uploadError.message || uploadError).slice(0, 250) +
          "\n\nМожно скачать APK по кнопке ниже.",
          { reply_markup: { inline_keyboard: [
            [{ text: "📱 СКАЧАТЬ APK", url: apkUrl }],
            [{ text: "📂 Исходники проекта", url: state.sourceUrl }],
            [{ text: "🛠 Логи сборки", url: run.html_url || workflowUrl }]
          ] } }).catch(() => {});
      }
    } else {
      await ctx.api.editMessageText(ctx.chat.id, timerMessageId,
        "⚠️ Сборка завершилась, но ссылка на APK не найдена." +
        "\n⏱ Время сборки: " + elapsed,
        { reply_markup: { inline_keyboard: [
          [{ text: "🛠 ПРОВЕРИТЬ СБОРКУ", url: run.html_url || workflowUrl }],
          [{ text: "📂 Исходники проекта", url: state.sourceUrl }]
        ] } }).catch(() => {});
    }
  } finally {
    clearInterval(timer);
  }
}

async function getProjectReplyContext(userId, repliedText = "") {
  const quoted = String(repliedText || "");
  const urlMatch = quoted.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/tree\/(nexus-project-[a-z0-9-]+)\/generated-projects\/([a-z0-9]+-[a-f0-9]{6})/i);
  let state = null;
  try { state = await loadLastProject(String(userId || "")); } catch {}
  const sourceUrl = urlMatch
    ? "https://github.com/" + REPO + "/tree/" + urlMatch[1] + "/generated-projects/" + urlMatch[2]
    : state?.sourceUrl || "";
  const branch = urlMatch?.[1] || state?.branch || "";
  const folder = urlMatch?.[2] || (state?.jobId || "");
  const summary = [
    state?.title ? "Название: " + state.title : "",
    state?.kind ? "Тип: " + state.kind : "",
    state?.summary ? "Описание: " + state.summary : "",
    state?.run ? "Запуск: " + state.run : "",
    sourceUrl ? "GitHub: " + sourceUrl : "",
    branch ? "Ветка: " + branch : ""
  ].filter(Boolean).join("\n");
  if (!sourceUrl || !branch || !folder || !GH_TOKEN) {
    return summary ? "КОНТЕКСТ РАНЕЕ СОЗДАННОГО NEXUS CODE STUDIO ПРОЕКТА:\n" + summary : "";
  }

  try {
    const listing = await gh("/contents/generated-projects/" + folder + "?ref=" + encodeURIComponent(branch));
    const files = Array.isArray(listing) ? listing.filter(item => item.type === "file") : [];
    const priority = files.sort((a, b) => {
      const rank = name => /^(README\.md|package\.json|build\.gradle|settings\.gradle|index\.html|index\.js|server\.js|main\.py)$/i.test(name) ? 0 : /\.(kt|java|py|js|ts|html|css|gd|lua)$/i.test(name) ? 1 : 2;
      return rank(a.name) - rank(b.name);
    });
    const chosen = priority.slice(0, 5);
    const parts = [];
    let budget = 14000;
    for (const file of chosen) {
      if (budget <= 0) break;
      const data = await gh("/contents/" + file.path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(branch));
      if (!data.content || data.encoding !== "base64") continue;
      const content = Buffer.from(data.content, "base64").toString("utf8");
      const clipped = content.slice(0, Math.min(5000, budget));
      parts.push("ФАЙЛ " + file.path + ":\n" + clipped);
      budget -= clipped.length;
    }
    return "КОНТЕКСТ РАНЕЕ СОЗДАННОГО NEXUS CODE STUDIO ПРОЕКТА:\n" +
      summary + (parts.length ? "\n\nИСХОДНИКИ ИЗ СОХРАНЁННОЙ GITHUB-ВЕТКИ:\n" + parts.join("\n\n") : "");
  } catch (error) {
    console.warn("NEXUS PROJECT REPLY CONTEXT:", error.message);
    return summary ? "КОНТЕКСТ РАНЕЕ СОЗДАННОГО NEXUS CODE STUDIO ПРОЕКТА:\n" + summary : "";
  }
}

async function handleProjectFollowup(ctx) {
  const text = String(ctx.message?.text || "").trim();
  if (!text || text.startsWith("/")) return false;
  if (!/(?:где\s+(?:мой\s+)?бот|ссылк|бот\s+где|где\s+проект|покажи\s+(?:проект|файлы)|как\s+запуст|он\s+готов|дай\s+(?:ссылку|адрес))/iu.test(text)) return false;
  const state = await loadLastProject(String(ctx.from?.id || ""));
  const repliedText = String(ctx.message?.reply_to_message?.text || ctx.message?.reply_to_message?.caption || "");
  const replyUrl = repliedText.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/tree\/[\w./-]+/i)?.[0];
  if (!state && !replyUrl) return false;
  const url = state?.sourceUrl || replyUrl;
  const response = [
    "📦 " + (state?.title || "Твой последний проект"),
    "Тип: " + (state?.kind || "Telegram-бот"),
    url ? "📂 Исходный код: " + url : "",
    "",
    state?.status === "deploying"
      ? "🚀 Render начал запуск проекта. " + (state.appUrl ? "Адрес: " + state.appUrl : "Адрес появится после успешного запуска.") + (state.dashboardUrl ? "\\nПанель: " + state.dashboardUrl : "")
      : state?.status === "deployed"
        ? "✅ Проект запущен: " + String(state.appUrl || state.botUrl || "ссылка ещё не сохранена")
        : state?.status === "needs_bot_token"
          ? "Исходники готовы, но отдельный Telegram-бот ещё не запущен: нужен токен этого бота от @BotFather."
          : "Проект пока сохранён как исходный код. Автоматический запуск ещё не завершён."
  ].filter(Boolean).join("\n");
  const keyboard = state?.botUrl || state?.appUrl
    ? {inline_keyboard:[
        [{text: state?.botUrl ? "🤖 ОТКРЫТЬ TELEGRAM-БОТА" : "🌐 ОТКРЫТЬ САЙТ",url:state.botUrl || state.appUrl}],
        ...(url ? [[{text:"📂 Исходники проекта",url}]] : []),
        ...(state?.dashboardUrl ? [[{text:"⚙️ Render — управление",url:state.dashboardUrl}]] : [])
      ]}
    : undefined;
  await ctx.reply(response, { link_preview_options: { is_disabled: true }, reply_markup: keyboard });
  return true;
}

function beginCodeStudioPrompt(ctx) {
  const userId = String(ctx.from?.id || "");
  awaitingCodePrompt.add(userId);
  return ctx.reply(
    "🧑‍💻 NEXUS CODE STUDIO\n\n" +
    "Напиши одним сообщением, что нужно сделать. Например:\n" +
    "• Создай Telegram-бота для заметок\n" +
    "• Сделай Android-приложение заметок\n" +
    "• Создай интернет-магазин с корзиной\n" +
    "• Сделай игру на Python\n\n" +
    "Я сначала подготовлю исходники, затем отдельно покажу, удалось ли запустить приложение."
  );
}

async function handlePendingCodePrompt(ctx, text) {
  const userId = String(ctx.from?.id || "");
  if (!awaitingCodePrompt.has(userId)) return false;
  const prompt = String(text || "").trim();
  if (!prompt || prompt.startsWith("/")) return false;
  awaitingCodePrompt.delete(userId);
  return handleGameStudioRequest(ctx, "создай проект: " + prompt);
}

function validateGeneratedProject(project, prompt) {
  const files = project.files || {};
  const names = Object.keys(files);
  if (names.length < 2) throw new Error("Получилось меньше двух файлов. Проект не сохранён.");
  if (project.kind.startsWith("Telegram bot")) {
    let pkg;
    try { pkg = JSON.parse(files["package.json"] || ""); }
    catch { throw new Error("Telegram-бот не прошёл проверку: отсутствует корректный package.json."); }
    if (!pkg.scripts?.start) throw new Error("Telegram-бот не прошёл проверку: в package.json нет команды запуска start.");
    const entry = ["bot.js","index.js","src/bot.js","src/index.js"].find(name => typeof files[name] === "string");
    if (!entry) throw new Error("Telegram-бот не прошёл проверку: нет основного файла bot.js или index.js.");
    const source = files[entry];
    if (!/process\.env\.(?:BOT_TOKEN|TELEGRAM_BOT_TOKEN)/.test(source)) {
      throw new Error("Telegram-бот не прошёл проверку: токен должен читаться из переменной окружения BOT_TOKEN.");
    }
    if (!/(?:grammy|telegraf|node-telegram-bot-api)/i.test(JSON.stringify(pkg.dependencies || {}))) {
      throw new Error("Telegram-бот не прошёл проверку: в package.json нет Telegram-библиотеки.");
    }
    if (!/bot\.(?:start|launch)\s*\(/.test(source) && !/startPolling|runPolling/.test(source)) {
      throw new Error("Telegram-бот не прошёл проверку: не найден запуск polling.");
    }
    project.run = "Добавь BOT_TOKEN в переменные окружения и запусти npm install, затем npm start.";
    project.summary = String(project.summary || "Telegram-бот на Node.js.") +
      " Это исходный код; бот начнёт отвечать только после настройки BOT_TOKEN и запуска сервиса.";
  }
  if (/магазин|интернет[- ]?магазин|онлайн[- ]?магазин|store|e-?commerce|shop/i.test(prompt)) {
    if (!files["index.html"]) throw new Error("Интернет-магазин не прошёл проверку: отсутствует главная страница index.html.");
    const all = Object.values(files).join("\n");
    const required = [
      [/localStorage|sessionStorage/i,"сохранение корзины"],
      [/addEventListener|onclick|onClick/i,"обработка нажатий"],
      [/checkout|оформ|заказ/i,"оформление заказа"]
    ];
    const missing = required.filter(([pattern]) => !pattern.test(all)).map(([,label]) => label);
    if (missing.length) throw new Error("Интернет-магазин не прошёл проверку: не найдены функции — " + missing.join(", ") + ". Неполный проект не будет опубликован.");
  }
  return project;
}

async function handleGameStudioRequest(ctx, prompt) {
  if (!isProjectCreationRequest(prompt)) return false;
  const userId = String(ctx.from?.id || "");
  if (running.has(userId)) {
    await ctx.reply("⏳ Я уже создаю для тебя проект. Дождись завершения текущей задачи.");
    return true;
  }
  if (!GROQ_API_KEY) {
    await ctx.reply("❌ Не настроен GROQ_API_KEY. Добавь его в переменные окружения сервера.");
    return true;
  }
  if (!GH_TOKEN) {
    await ctx.reply(
      "🛠 Я могу подготовить проект, но для сохранения исходников нужен GITHUB_TOKEN.\n\n" +
      "Добавь его в Render → Environment с правами Contents: Read and write для репозитория " + REPO + ". " +
      "Не отправляй токен в Telegram и не вставляй его в код."
    );
    return true;
  }
  running.add(userId);
  const jobId = Date.now().toString(36) + "-" + crypto.randomBytes(3).toString("hex");
  const status = await ctx.reply("🧠 NEXUS CODE STUDIO принял задачу.\n\n1/3 — проектирую архитектуру и пишу исходный код…");
  (async () => {
    try {
      const project = validateGeneratedProject(await generateProject(prompt, jobId, async (done, total, filePath) => {
        await ctx.api.editMessageText(ctx.chat.id, status.message_id,
          "🧠 NEXUS CODE STUDIO — создаю проект\n\n" +
          "1/3 — исходный код: " + done + "/" + total + " файлов готово\n" +
          "📄 Сейчас готов файл: " + filePath + "\n" +
          "⏳ Следующий файл генерируется…"
        ).catch(error => console.error("NEXUS PROGRESS UPDATE:", error.message));
      }), prompt);
      await ctx.api.editMessageText(ctx.chat.id, status.message_id,
        "🛠 " + project.title + "\n2/3 — сохраняю " + Object.keys(project.files).length + " файлов в отдельную GitHub-ветку…");
      const isTelegramProject = /telegram bot/i.test(project.kind) || /telegram|телеграм/i.test(project.title + " " + project.summary);
      const isAndroidRequest = /^Android (?:app|game)/i.test(project.kind);
      if (!isTelegramProject && !isAndroidRequest) ensureRunnableWebProject(project);
      const saved = await saveProjectBranch(jobId, project);
      const deployment = await deployGeneratedProject(project, saved, jobId);
      const projectState = {
        title:project.title,kind:project.kind,summary:project.summary,sourceUrl:saved.url,
        branch:saved.branch,jobId,status:deployment.status,serviceId:deployment.serviceId||null,
        serviceName:deployment.serviceName||null,appUrl:deployment.url||null,
        dashboardUrl:deployment.dashboardUrl||null,deployId:deployment.deployId||null,
        buildMessage:deployment.message||"",botUrl:null,createdAt:Date.now()
      };
      await saveLastProject(userId,projectState);
      const isAndroid = /android|kotlin/i.test(project.kind);
      const deploymentText = deployment.status==="deploying"
        ? "\n🚀 Render создал сервис и начал развёртывание." + (deployment.dashboardUrl ? "\nПанель запуска: "+deployment.dashboardUrl : "")
        : deployment.status==="needs_render_key" ? "\n⚙️ Автозапуск пока не подключён: "+deployment.message
        : deployment.status==="needs_bot_token" ? "\n🤖 Для запуска отдельного Telegram-бота: "+deployment.message
        : deployment.status==="android_build" ? "\n📱 " + (deployment.message || "Нативный Android-проект отправлен на сборку APK. Сайт не создаётся.")
        : "\nℹ️ "+(deployment.message||"Исходники сохранены; автоматическая публикация этого типа проекта пока не поддерживается.");
      const message =
        (isAndroid ? "🛠 ANDROID-ПРОЕКТ СОХРАНЁН — APK ЕЩЁ НЕ ГОТОВ: " : "📦 ПРОЕКТ СОХРАНЁН: ") + project.title + "\n\n" +
        "Тип: " + project.kind + "\n" +
        "Файлов: " + Object.keys(project.files).length + "\n\n" +
        project.summary + "\n\n" +
        (project.run ? "▶ Команда запуска: " + project.run + "\n\n" : "") +
        "📂 Исходники: " + saved.url + "\n" +
        "🌿 Ветка: " + saved.branch + deploymentText;
      const actionUrl = "https://github.com/" + REPO + "/actions/workflows/nexus-android-apk.yml";
      const resultKeyboard = isAndroid
        ? { inline_keyboard: [
            [{ text: "📱 СТАТУС / СКАЧАТЬ APK", url: actionUrl }],
            [{ text: "📂 Исходники проекта", url: saved.url }],
            ...(projectState.dashboardUrl ? [[{ text: "⚙️ Render — управление", url: projectState.dashboardUrl }]] : [])
          ] }
        : (projectState.appUrl || projectState.botUrl)
          ? { inline_keyboard: [
              [{ text: projectState.botUrl ? "🤖 ОТКРЫТЬ БОТА" : "🌐 ОТКРЫТЬ САЙТ", url: projectState.botUrl || projectState.appUrl }],
              [{ text: "📂 Исходники проекта", url: saved.url }],
              ...(projectState.dashboardUrl ? [[{ text: "⚙️ Render — управление", url: projectState.dashboardUrl }]] : [])
            ] }
          : { inline_keyboard: [[{ text: "📂 Исходники проекта", url: saved.url }]] };
      await ctx.api.editMessageText(ctx.chat.id, status.message_id, message, {
        link_preview_options: { is_disabled: true },
        reply_markup: resultKeyboard
      });
      if (deployment.status === "deploying" && deployment.serviceId) {
        monitorRenderDeployment(ctx,userId,projectState,status.message_id).catch(error => console.error("NEXUS RENDER MONITOR:",error.message));
      }
      if (/android|kotlin/i.test(project.kind)) {
        monitorAndroidBuild(ctx,userId,projectState,status.message_id).catch(error => console.error("NEXUS ANDROID MONITOR:",error.message));
      }
    } catch (error) {
      console.error("NEXUS CODE STUDIO:", error);
      await ctx.api.editMessageText(ctx.chat.id, status.message_id,
        "❌ Не удалось сохранить проект.\n" + String(error.message || error).slice(0, 1500) +
        "\n\nЯ не буду выдавать непроверенный код за готовую сборку.").catch(() => {});
    } finally {
      running.delete(userId);
    }
  })();
  return true;
}



async function handleProjectHostingApproval(ctx, text) {
  const userId = String(ctx.from?.id || "");
  if (!userId || ctx.chat?.type !== "private") return false;
  const repliedText = String(ctx.message?.reply_to_message?.text || ctx.message?.reply_to_message?.caption || "");
  const repliedProject = repliedText.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/tree\/(nexus-project-[a-z0-9-]+)\/generated-projects\/([a-z0-9]+-[a-f0-9]{6})/i);
  const state = repliedProject
    ? await loadProjectState(userId, repliedProject[2]) || await loadLastProject(userId)
    : await loadLastProject(userId);
  if (!state || !/telegram bot/i.test(String(state.kind || "")) || state.status !== "needs_bot_token") return false;
  const value = String(text || "").trim();
  if (/^(?:подтверждаю платный запуск|согласен на оплату|да,?\s*запускай платно|подтверждаю)$/iu.test(value)) {
    state.hostingApproved = true;
    await saveLastProject(userId, state);
    await ctx.reply(
      "✅ Согласие на платный хостинг получено. Render Starter стоит около $7/месяц.\n\n" +
      "Теперь пришли токен отдельного бота от @BotFather. Отправляй его только в личный чат NEXUS: сообщение будет удалено, а токен попадёт только в защищённые переменные Render."
    );
    return true;
  }
  if (/^(?:нет|не согласен|бесплатно|отмена)$/iu.test(value)) {
    await ctx.reply("Ок, платный сервис не создаю. Исходники бота останутся в GitHub, но постоянно работать на Render он не будет.");
    return true;
  }
  return false;
}

async function handleProjectBotToken(ctx, token) {
  const userId = String(ctx.from?.id || "");
  if (!userId || ctx.chat?.type !== "private") {
    await ctx.reply("🔐 Токен можно подключить только в личном чате с NEXUS.");
    return true;
  }
  const repliedText = String(ctx.message?.reply_to_message?.text || ctx.message?.reply_to_message?.caption || "");
  const repliedProject = repliedText.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/tree\/(nexus-project-[a-z0-9-]+)\/generated-projects\/([a-z0-9]+-[a-f0-9]{6})/i);
  const state = repliedProject
    ? await loadProjectState(userId, repliedProject[2]) || await loadLastProject(userId)
    : await loadLastProject(userId);
  if (!state || !/telegram bot/i.test(String(state.kind || ""))) {
    await ctx.reply("Сначала создай Telegram-бота командой /code. Сейчас нет ожидающего проекта Telegram-бота.");
    return true;
  }
  if (state.serviceId) {
    await ctx.reply("У этого проекта уже есть Render-сервис. Замена токена будет отдельной операцией.");
    return true;
  }
  if (state.hostingApproved !== true) {
    await ctx.reply("Перед созданием постоянно работающего сервиса подтверди стоимость: напиши «Подтверждаю платный запуск» (около $7/месяц).");
    return true;
  }
  const cleanToken = String(token || "").trim();
  if (!/^\d{6,12}:[A-Za-z0-9_-]{25,}$/.test(cleanToken)) {
    await ctx.reply("❌ Формат токена не похож на токен Telegram от @BotFather.");
    return true;
  }
  const status = await ctx.reply("🔐 Проверяю токен и подключаю отдельного бота…");
  try {
    const response = await fetch("https://api.telegram.org/bot" + cleanToken + "/getMe", { signal: AbortSignal.timeout(10000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || !data.result?.username) {
      await ctx.api.editMessageText(ctx.chat.id, status.message_id, "❌ Telegram не подтвердил токен. Создай новый через @BotFather и отправь его в личный чат NEXUS.");
      return true;
    }
    const project = { title: state.title, kind: state.kind, summary: state.summary, files: {} };
    const saved = { branch: state.branch, url: state.sourceUrl };
    const deployment = await deployGeneratedProject(project, saved, state.jobId, cleanToken);
    if (deployment.status !== "deploying" || !deployment.serviceId) {
      await ctx.api.editMessageText(ctx.chat.id, status.message_id, "❌ Не удалось создать сервис: " + String(deployment.message || deployment.status || "неизвестная ошибка").slice(0, 700));
      return true;
    }
    const next = {
      ...state, status: "deploying", serviceId: deployment.serviceId,
      serviceName: deployment.serviceName || null, dashboardUrl: deployment.dashboardUrl || null,
      deployId: deployment.deployId || null, botUsername: data.result.username,
      botUrl: "https://t.me/" + data.result.username, botTokenConnectedAt: Date.now()
    };
    await saveLastProject(userId, next);
    await ctx.api.editMessageText(ctx.chat.id, status.message_id,
      "✅ Токен подтверждён. Бот @" + data.result.username + " передан на запуск.\n\n" +
      "После запуска сможешь писать мне: «добавь приветствие», «создай /help», «добавь кнопки», «добавь мини-игры».",
      { reply_markup: { inline_keyboard: [
        [{ text: "🤖 ОТКРЫТЬ БОТА", url: next.botUrl }],
        ...(next.dashboardUrl ? [[{ text: "⚙️ Render — управление", url: next.dashboardUrl }]] : []),
        ...(next.sourceUrl ? [[{ text: "📂 ИСХОДНИКИ", url: next.sourceUrl }]] : [])
      ] } });
    monitorRenderDeployment(ctx, userId, next, status.message_id).catch(error => console.error("NEXUS TOKEN DEPLOY MONITOR:", error.message));
  } catch (error) {
    console.error("NEXUS PROJECT BOT TOKEN SETUP:", String(error.message || error).slice(0, 300));
    await ctx.api.editMessageText(ctx.chat.id, status.message_id,
      "❌ Не удалось подключить бота: " + String(error.message || error).slice(0, 500) +
      "\nТокен не был записан в GitHub.");
  }
  return true;
}


async function readProjectFiles(state) {
  const ref = await gh("/git/ref/heads/" + encodeURIComponent(state.branch));
  const commit = await gh("/git/commits/" + ref.object.sha);
  const tree = await gh("/git/trees/" + commit.tree.sha + "?recursive=1");
  const prefix = "generated-projects/" + state.jobId + "/";
  const items = (tree.tree || []).filter(item => item.type === "blob" && item.path.startsWith(prefix));
  if (!items.length) throw new Error("Не нашёл файлы проекта в GitHub-ветке.");
  if (items.length > 35) throw new Error("В проекте больше 35 файлов. Пока обновление ограничено 35 файлами за одну задачу.");
  const files = {};
  let budget = 36000;
  for (const item of items) {
    if (budget <= 0) break;
    const data = await gh("/contents/" + item.path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(state.branch));
    if (!data.content || data.encoding !== "base64") continue;
    const value = Buffer.from(data.content, "base64").toString("utf8");
    if (value.length > 16000) continue;
    files[item.path.slice(prefix.length)] = value;
    budget -= value.length;
  }
  if (!Object.keys(files).length) throw new Error("Не удалось прочитать исходники проекта.");
  return { files, parentSha: ref.object.sha };
}

async function commitProjectChanges(state, parentSha, changes) {
  const parent = await gh("/git/commits/" + parentSha);
  const entries = [];
  for (const [path, content] of Object.entries(changes)) {
    const blob = await gh("/git/blobs", { method: "POST", body: JSON.stringify({ content, encoding: "utf-8" }) });
    entries.push({ path: "generated-projects/" + state.jobId + "/" + path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const tree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree: entries }) });
  const commit = await gh("/git/commits", {
    method: "POST",
    body: JSON.stringify({
      message: "NEXUS CODE STUDIO: update " + state.title,
      tree: tree.sha,
      parents: [parentSha]
    })
  });
  await gh("/git/refs/heads/" + encodeURIComponent(state.branch), {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha, force: true })
  });
  return commit.sha;
}

async function generateProjectPatch(state, request, files) {
  const system = [
    "Ты ведущий разработчик проекта NEXUS CODE STUDIO.",
    "Пользователь просит ИЗМЕНИТЬ УЖЕ СУЩЕСТВУЮЩИЙ проект, а не создать новый.",
    "Верни только JSON: {\"summary\":\"короткое описание изменений\",\"changes\":[{\"path\":\"relative/path\",\"content\":\"полное содержимое файла\"}]}",
    "Меняй только необходимые файлы. Каждый content должен быть полным новым файлом, не diff.",
    "Не удаляй существующие функции, не заменяй проект заглушкой, не добавляй TODO/псевдокод.",
    "Не вставляй секреты, токены или ключи в исходники. Для Telegram используй process.env.BOT_TOKEN.",
    "Для Telegram-бота сохраняй текущую библиотеку и архитектуру, корректно регистрируй обработчики, не создавай конфликтующие команды и не запускай polling дважды.",
    "Если просьба неоднозначна или требует внешнего ключа/платёжного аккаунта, не выдумывай его: верни пустой changes и объясни это в summary.",
    "Сохраняй совместимость с Node.js 20+ и текущим package.json."
  ].join("\n");
  const user = "PROJECT TITLE: " + state.title + "\nPROJECT TYPE: " + state.kind +
    "\nUSER REQUEST: " + request.slice(0, 2500) +
    "\nEXISTING FILES (JSON):\n" + JSON.stringify(files).slice(0, 38000);
  let activeModel = MODEL;
  let lastError = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + GROQ_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: activeModel, temperature: 0.1, max_tokens: 9000,
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: system }, { role: "user", content: user }]
        }),
        signal: AbortSignal.timeout(180000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || "HTTP " + response.status);
      const parsed = JSON.parse(String(data.choices?.[0]?.message?.content || ""));
      if (!Array.isArray(parsed.changes)) throw new Error("Модель не вернула список изменений.");
      const changes = {};
      for (const item of parsed.changes) {
        const path = String(item.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
        if (!path || path.split("/").includes("..") || typeof item.content !== "string" || !item.content.trim()) continue;
        if (item.content.length > 18000) throw new Error("Файл " + path + " слишком большой для безопасного обновления.");
        if (/\b\d{6,12}:[A-Za-z0-9_-]{25,}\b/.test(item.content)) throw new Error("В сгенерированном файле обнаружен похожий на секрет токен; изменение отклонено.");
        changes[path] = item.content;
      }
      if (!Object.keys(changes).length) throw new Error(String(parsed.summary || "Не получилось подготовить конкретные изменения."));
      return { summary: String(parsed.summary || "Функция обновлена."), changes };
    } catch (error) {
      lastError = String(error.message || error);
      if (attempt === 0 && /tokens per day|\bTPD\b|daily token/i.test(lastError)) activeModel = MODEL_FALLBACK;
      else if (!/429|rate.?limit|tokens per minute/i.test(lastError)) break;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 12000));
    }
  }
  throw new Error("Не удалось подготовить обновление: " + lastError.slice(0, 500));
}

async function handleProjectModification(ctx, request) {
  const userId = String(ctx.from?.id || "");
  const text = String(request || "").trim();
  if (!userId || !text) return false;
  if (!/(?:добав(?:ь|ить)|сделай\s+чтобы|измени|поменяй|исправь|убери|удали|доработай|обнови|реализуй|добавить|make it|add |change |fix |update )/iu.test(text)) return false;
  const repliedText = String(ctx.message?.reply_to_message?.text || ctx.message?.reply_to_message?.caption || "");
  const repliedProject = repliedText.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/tree\/(nexus-project-[a-z0-9-]+)\/generated-projects\/([a-z0-9]+-[a-f0-9]{6})/i);
  const state = repliedProject
    ? await loadProjectState(userId, repliedProject[2]) || await loadLastProject(userId)
    : await loadLastProject(userId);
  if (!state || !state.jobId || !state.branch || !state.serviceId || !/telegram bot/i.test(String(state.kind || ""))) return false;
  if (running.has(userId)) {
    await ctx.reply("⏳ Я уже обновляю этот проект. Дождись завершения текущего изменения.");
    return true;
  }
  running.add(userId);
  const status = await ctx.reply("🧑‍💻 NEXUS CODE STUDIO\n\nЧитаю текущие файлы бота и готовлю обновление…");
  (async () => {
    try {
      const loaded = await readProjectFiles(state);
      await ctx.api.editMessageText(ctx.chat.id, status.message_id,
        "🧑‍💻 NEXUS CODE STUDIO\n\nНашёл " + Object.keys(loaded.files).length + " файлов. Изменяю только то, что ты попросил…");
      const patch = await generateProjectPatch(state, text, loaded.files);
      const nextFiles = { ...loaded.files, ...patch.changes };
      const pkg = JSON.parse(nextFiles["package.json"] || "{}");
      const entry = ["bot.js", "index.js", "src/bot.js", "src/index.js"].find(name => nextFiles[name]);
      if (!pkg.scripts?.start || !entry) throw new Error("Проверка проекта не пройдена: package.json или основной файл бота отсутствует.");
      if (!/process\.env\.(?:BOT_TOKEN|TELEGRAM_BOT_TOKEN)/.test(nextFiles[entry])) throw new Error("Проверка безопасности: основной файл должен получать токен только из переменной окружения.");
      const commitSha = await commitProjectChanges(state, loaded.parentSha, patch.changes);
      const next = { ...state, status: "updating", deployId: null, lastUpdate: Date.now(), lastUpdateSummary: patch.summary, lastCommitSha: commitSha };
      await saveLastProject(userId, next);
      await ctx.api.editMessageText(ctx.chat.id, status.message_id,
        "✅ ИЗМЕНЕНИЯ СОХРАНЕНЫ\n\n" + patch.summary +
        "\n\n📂 Файлы обновлены в GitHub.\n🚀 Render автоматически получает новую версию. Я проверю запуск и сообщу результат.",
        { reply_markup: { inline_keyboard: [
          ...(next.botUrl ? [[{ text: "🤖 ОТКРЫТЬ БОТА", url: next.botUrl }]] : []),
          ...(next.dashboardUrl ? [[{ text: "⚙️ RENDER — ЛОГИ", url: next.dashboardUrl }]] : []),
          [{ text: "📂 ИСХОДНИКИ", url: next.sourceUrl }]
        ] } });
      monitorRenderDeployment(ctx, userId, next, status.message_id).catch(error => console.error("NEXUS PROJECT UPDATE MONITOR:", error.message));
    } catch (error) {
      console.error("NEXUS PROJECT UPDATE:", String(error.message || error).slice(0, 500));
      await ctx.api.editMessageText(ctx.chat.id, status.message_id,
        "❌ Не удалось обновить бота.\n\n" + String(error.message || error).slice(0, 900) +
        "\n\nИсходная рабочая версия не перезаписывалась.");
    } finally {
      running.delete(userId);
    }
  })();
  return true;
}

module.exports = { handleProjectModification, handleProjectHostingApproval, handleProjectBotToken, handleGameStudioRequest, isProjectCreationRequest, handleProjectFollowup, getProjectReplyContext, beginCodeStudioPrompt, handlePendingCodePrompt };
