# Online RPG Android Game

## Overview
A minimal online multiplayer RPG for Android. Players log in with a name, see a list of online players, and can **attack** other players. Each attack reduces the target's HP by 10. The server holds all player state in memory and pushes real‑time updates via WebSocket.

## Prerequisites
- **Android**: Android Studio (or command‑line Gradle) with JDK 17+.
- **Server**: Node.js (v18 or newer) and npm.

## Project Structure
```
├─ gradlew / gradlew.bat                # Gradle wrapper scripts
├─ gradle/wrapper/gradle-wrapper.properties
├─ settings.gradle.kts
├─ build.gradle.kts                     # Root build file
├─ app/                                 # Android module
│   ├─ build.gradle.kts
│   └─ src/main/...                     # Kotlin code, layouts, resources
└─ server/                              # Node.js backend
    ├─ package.json
    └─ server.js
```

## Running the Server
```bash
cd server
npm install          # installs express, ws, cors, uuid
node server.js        # starts on port 3000 (or $PORT on Render)
```
The server prints `Server listening on port 3000`.

## Running the Android Client
The client is configured to connect to `http://10.0.2.2:3000`, which maps to the host machine when using an Android emulator.
```bash
# From the project root
./gradlew assembleDebug   # builds the debug APK
# Install on an emulator or device
adb install app/build/outputs/apk/debug/app-debug.apk
```
Launch the app, enter a name, and you will see the list of players. Tap **Attack** next to another player to send an attack.

## Controls & Features
- **Login**: Prompted on first launch; sends `/login` to the server.
- **Player List**: Shows name and current HP.
- **Attack**: Sends `/attack` (10 HP damage) to the server.
- **Real‑time Updates**: WebSocket pushes `update` messages for any HP change.

## Limitations
- No persistent storage; all data is lost when the server restarts.
- No authentication – anyone can claim any name.
- Simple damage model (fixed 10 HP per attack).
- No map or movement – purely a list‑based combat demo.
- Server does not remove players on disconnect for simplicity.

## Extending the Project
- Add a proper game map and movement.
- Persist player data with a database (e.g., SQLite, PostgreSQL).
- Implement authentication tokens.
- Deploy the server to a cloud provider (Render, Heroku, etc.) – ensure `process.env.PORT` is honored.

---
Enjoy hacking on this tiny online RPG!