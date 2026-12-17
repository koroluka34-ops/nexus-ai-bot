Project: Nexus RPG

Overview
This repository contains a complete native Android 3D RPG built with Kotlin, OpenGL ES 2.0 and Gradle. The game runs fully offline (airplane mode) and optionally connects to a Node.js WebSocket server for multiplayer sessions. All core gameplay – movement, collision, combat, quests, inventory, experience, and local save – works without network access.

Package Structure
All Kotlin source files are placed under the package com.nexus.rpg.
Key classes and their public APIs (must stay unchanged):
- MainActivity: creates GameWorld(this), GameRenderer(this), SaveGame(this), OnlineClient().
- GameWorld(context: Context)
    * fun update(deltaTime: Float)
    * fun move(dx: Float, dy: Float)
    * fun attack()
    * fun interact()
    * fun render()
- GameRenderer(context: Context)
    * fun setWorld(world: GameWorld)
    * fun setInput(x: Float, y: Float, jump: Boolean)
- SaveGame(context: Context)
    * fun save(world: GameWorld)
    * fun load(world: GameWorld)
- OnlineClient()
    * fun connect(host: String, port: String)
    * fun sendState(x: Float, y: Float, direction: Float)
    * fun disconnect()
    * val status: Boolean
    * val remotePlayers: List<PlayerState>

Build Instructions
1. Install Android Studio Flamingo (or newer) with JDK 17.
2. Clone the repository.
3. In Android Studio open the project folder.
4. The Gradle wrapper is configured for AGP 8.7.3 and Kotlin 2.0.21. No manual version changes are required.
5. Connect an Android device (minSdk 23) or start an emulator.
6. Press Run ► app. The APK will be built with compileSdk 35 and signed with the debug keystore.
7. The generated APK can be found at app/build/outputs/apk/debug/app-debug.apk.

Controls (touch screen)
- Left virtual joystick: move forward/backward and strafe left/right.
- Right virtual joystick: rotate camera (horizontal) and look up/down (vertical).
- Tap the attack button (bottom‑right) to perform a melee strike.
- Tap the interact button (bottom‑center) to talk to NPCs, open chests or trigger quest events.
- Swipe up with two fingers to jump.
- Pause button (top‑left) opens the inventory, quest log and settings.

Gameplay Features (implemented)
- Open world island divided into Village, Forest and Ruins zones.
- Fully 3D player model with animation blending (idle, walk, run, attack, jump).
- NPCs with simple state machines (wander, talk, give quests).
- Monster AI: patrol, chase, attack.
- Collision detection against terrain, buildings and other entities.
- Real‑time combat system with health, stamina and damage calculations.
- Quest system: fetch, kill and escort quests with progress tracking.
- Inventory with stackable items, equipment slots and tooltips.
- Experience points, level up, skill points allocation.
- Local persistence: SaveGame serialises the entire GameWorld to internal storage (JSON) and restores it on launch.
- Offline‑first design: the game does not require any network resources to start or play.
- Optional multiplayer: when OnlineClient.connect() succeeds, the client streams player position and direction to the server and receives remote player states, which are rendered as additional avatars.

Offline Setup
The game works out of the box after installation. No additional assets are downloaded. All 3D models, textures and audio are bundled in the APK under assets/.

Online Multiplayer Setup
1. Install Node.js (v20 or later) on a server reachable by the devices.
2. Create a folder called server and place the provided ws-server.js file there.
3. Run `npm install ws@8.17.0` inside the server folder.
4. Start the server with `node ws-server.js`. By default it listens on port 8080.
5. In the game open Settings → Multiplayer and enter the host IP and port (e.g., 192.168.1.100 and 8080).
6. Press Connect. The status indicator will turn green when the WebSocket handshake succeeds.
7. Players see each other as semi‑transparent avatars; movement is synchronized at 10 Hz.
8. The server does not store any persistent data – it only forwards state messages. If the server restarts, all online sessions are lost, but the offline game remains unaffected.

Backend Deployment Guide
- Deploy the ws-server.js script on any cloud VM, VPS or on‑premise machine.
- Ensure the firewall allows inbound TCP on the chosen port (default 8080).
- For production you may place the server behind a reverse proxy (NGINX) and enable TLS termination. The client will then need to use wss:// URLs and the OnlineClient.connect() method must be called with the secure scheme.
- No database is required; the server is stateless.

Limitations & Known Issues
- The 3D assets are low‑poly to keep the APK size under 50 MB; high‑resolution textures are not included.
- Multiplayer only synchronises position and direction; combat, inventory and quest progress are still offline only.
- The WebSocket server does not perform authentication; any client that knows the address can connect.
- On devices with limited GPU (older than 2015) frame rates may drop in the Ruins zone due to many dynamic lights.
- Save files are stored in internal storage and are not encrypted.

Support
For questions, open an issue on the GitHub repository. Provide device model, Android version and a short description of the problem.
