# Online RPG Android Game

## Overview
A minimal real‑time online RPG for Android. Players connect to a Node.js WebSocket server, control a colored circle with on‑screen buttons, and see other players moving around the same map. The project demonstrates:
- Native Android Canvas rendering with a custom `SurfaceView`.
- Touch controls (four directional buttons).
- Real‑time networking using WebSockets (`okhttp`).
- Simple server‑authoritative game state.

## Prerequisites
- **Android**: Android Studio Flamingo (or newer) with JDK 17.
- **Server**: Node.js (v18+) and npm.
- An Android device or emulator (the emulator can reach the server at `10.0.2.2`).

## Project Structure
```
OnlineRPG/
├─ app/                     # Android module
│   ├─ src/main/…
│   └─ build.gradle.kts
├─ server/                  # Node.js WebSocket server
│   ├─ package.json
│   └─ server.js
├─ build.gradle.kts        # Root Gradle file
├─ settings.gradle.kts
└─ README.md
```

## Building & Running the Server
```bash
cd server
npm install            # install ws library
npm start               # starts server on PORT env or 8080
```
The server prints `WebSocket server listening on port 8080`.

## Building & Running the Android Client
```bash
# From the project root
./gradlew assembleDebug   # builds the APK
# Install the APK on a device/emulator (Android Studio can do this automatically)
```
When the app launches it automatically connects to `ws://10.0.2.2:8080`. If you run the server on a different machine, edit `NetworkManager.SERVER_URL` accordingly.

## Controls
- **↑ ↓ ← →** buttons at the bottom of the screen move your avatar.
- The avatar is a colored circle; other players appear as circles of different colors.
- The game runs continuously; closing the app disconnects from the server.

## Limitations & Known Issues
- No authentication – anyone can connect and control a player.
- Very simple map (no obstacles, boundaries are hard‑coded).
- No chat, inventory, or combat – the focus is on the networking loop.
- The client assumes the server runs on the same host (`10.0.2.2`). Change `SERVER_URL` in `NetworkManager.kt` for other setups.
- No persistence – player state is lost when the server restarts.

## Extending the Game
- Add a tile‑based map and collision detection.
- Implement a chat channel using additional WebSocket message types.
- Persist player data with a database (e.g., SQLite, MongoDB).
- Introduce combat mechanics, quests, or NPCs.

---
Enjoy hacking on your own online RPG!