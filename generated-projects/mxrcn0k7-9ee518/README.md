# Simple Online RPG (Android + Node.js)

## Overview
A tiny Android RPG where a player can move on a 2‑D grid. The position is stored on a Node.js backend, so multiple devices would see a shared world (the demo only shows a single player).

## Prerequisites
- **Android**: Android Studio Arctic Fox or newer, JDK 17+, Gradle (the wrapper is not included to keep the project small).
- **Server**: Node.js (v18+ recommended).

## Project Structure
```
.
├─ settings.gradle.kts          # Gradle settings (module name)
├─ build.gradle.kts             # Android build configuration
├─ src/main/AndroidManifest.xml
├─ src/main/java/com/example/rpggame/MainActivity.kt  # Compose UI & networking
└─ server/
   └─ server.js                # Simple HTTP server handling /status and /move
```

## Running the Backend
```bash
cd server
node server.js   # listens on 0.0.0.0:3000 (or $PORT if set)
```
The server keeps player positions in memory. It provides two endpoints:
- `GET /status?playerId=...` – returns `x,y`.
- `POST /move` with JSON `{ "playerId": "...", "direction": "up|down|left|right" }` – updates the position and returns the new `x,y`.

## Building & Running the Android App
1. Open the project folder in Android Studio.
2. Sync Gradle.
3. Run the app on an emulator or a physical device.
   - The emulator uses `10.0.2.2` to reach the host machine, so the server URL is hard‑coded accordingly.
4. The UI shows connection status, current coordinates, and four direction buttons.
5. Press a button – the app sends a request to the server, receives the updated coordinates, and updates the UI.

## Notes & Limitations
- **Single‑player demo** – the server stores positions per `playerId`. Multiple devices can be run simultaneously; each will have its own ID.
- **No authentication** – for a real RPG you would add proper auth and persistent storage.
- **No graphics** – the UI is text‑based to keep the project minimal.
- **Networking** – uses plain HTTP; in production you would switch to HTTPS and possibly WebSockets for real‑time updates.
- **No Gradle wrapper** – you need a local Gradle installation or Android Studio to handle the build.

## License
MIT – feel free to extend and adapt the code.
