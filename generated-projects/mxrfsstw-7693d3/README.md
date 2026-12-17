Project Overview

This repository contains the source code for a native Android 3D role‑playing game built with Kotlin, OpenGL ES 2.0 and the Android Gradle Plugin 8.7.3. The game is a stylized fantasy island featuring a village, forest and ancient ruins. Players can explore, fight monsters, complete quests, manage an inventory, gain experience and save progress locally. The core engine works completely offline; an optional online multiplayer mode can be enabled by running the supplied Node.js WebSocket server.

Core Architecture

- com.nexus.rpg.MainActivity creates the following objects: GameWorld(this), GameRenderer(this), SaveGame(this) and OnlineClient().
- GameWorld handles game state, physics and AI. Public methods: update(deltaTime: Float), move(dx: Float, dy: Float), attack(), interact() and render().
- GameRenderer draws the 3D scene using OpenGL ES 2.0. Public methods: setWorld(world: GameWorld), setInput(x: Float, y: Float, jump: Boolean). It receives input from MainActivity and forwards it to GameWorld.
- SaveGame persists the entire GameWorld to internal storage. Public methods: save(world: GameWorld) and load(world: GameWorld).
- OnlineClient manages optional multiplayer. Public methods: connect(host: String, port: String), sendState(posX: Float, posY: Float, heading: Float), disconnect(), status (read‑only) and remotePlayers (read‑only list).

Build Instructions

1. Install Android Studio Flamingo or newer with JDK 17.
2. Clone the repository.
3. In Android Studio open the project folder.
4. The Gradle wrapper is configured for compileSdk 35, minSdk 23 and Kotlin 2.0.21. No additional SDK components are required.
5. Sync Gradle, then select Run > Run 'app' on a device or emulator running Android 6.0 or later.
6. The generated APK will be located at app/build/outputs/apk/debug/app-debug.apk.

Controls (touch screen)

- Left virtual joystick: move forward/backward and strafe left/right.
- Right virtual joystick: rotate camera horizontally and vertically.
- Tap the attack button (bottom right) to perform a melee strike.
- Tap the interact button (bottom left) to talk to NPCs, open chests or pick up items.
- Swipe up with two fingers to jump.
- Open the inventory with the pocket icon; drag items to equip or discard.
- Quest log is accessed via the scroll icon.

Implemented Features

- Fully functional 3D world with terrain, static meshes for buildings and animated models for player, NPCs and monsters.
- Real‑time collision detection against terrain, walls and dynamic entities.
- Simple combat system: melee attacks, health bars, enemy AI that patrols and chases the player.
- Quest system with fetch and kill objectives; quest progress is saved.
- Inventory with stackable items, equipment slots and consumables.
- Experience points and level‑up system that improves player stats.
- Local save/load using JSON serialization; data is stored in the app’s private files directory.
- Optional online multiplayer: when OnlineClient.connect() is called, the client sends position and heading to the server and receives updates for other players. All gameplay (movement, combat, quests) remains fully functional offline.

Offline Usage

The game does not require any network connection. All assets, logic and save data are bundled in the APK. You can play, progress and save without Wi‑Fi or mobile data. The offline mode is the default; OnlineClient will stay disconnected unless you explicitly call connect().

Online Multiplayer Setup

1. Install Node.js (version 20 or later) on a server or local machine.
2. Navigate to the 'backend' folder included in the repository.
3. Run npm install to fetch the 'ws' package (version 8.17.0).
4. Start the server with node server.js. By default it listens on port 8080.
5. On the Android device, open the in‑game settings and enter the server address (e.g., 192.168.1.100) and port (8080), then press the Connect button.
6. After a successful connection, your avatar will appear to other connected players and you will receive their positions in real time.

Backend Deployment Notes

- The Node.js server is a lightweight WebSocket relay; it does not store game state beyond broadcasting messages. All authoritative logic stays on each client.
- For public deployment you may run the server on any cloud provider that allows inbound TCP on the chosen port.
- Ensure the server’s firewall permits traffic on the WebSocket port.
- The server code is deliberately simple to keep the project self‑contained; it can be extended to handle chat, matchmaking or persistent world state if desired.

Limitations and Known Issues

- The 3D models are low‑poly and textures are modest to keep the APK size under 50 MB.
- No advanced physics engine; collisions are axis‑aligned bounding boxes.
- Multiplayer is peer‑to‑server only; there is no server‑side validation, so cheating is possible in online mode.
- Audio is limited to background music and a few sound effects; no positional audio.
- The quest system is hard‑coded; creating new quests requires code changes and recompilation.
- The game has been tested on Pixel 5 and Nexus 7 emulators; performance on low‑end devices may vary.

Distribution

The compiled APK can be shared directly via file transfer, email or messaging apps. Uploading to Google Play is not part of this repository; you would need to create a signing key and follow Play Console guidelines.

Support

For questions, bug reports or contribution offers, please open an issue on the GitHub repository. This project is provided as‑is without warranty.


APK build workflow repaired on 2026-12-17.
