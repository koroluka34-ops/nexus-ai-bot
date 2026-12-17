# Mobile RPG Demo

## Overview
A simple Android RPG game for phones. The player can attack an enemy, see health bars, and reset the battle. The project includes a placeholder "Online Sync" button that pretends to send the game state to a server (no real networking).

## Prerequisites
- Android Studio Flamingo (or newer)
- JDK 17
- Android SDK (compileSdk 34, minSdk 21)

## Build & Run
1. Clone or copy the project folder.
2. Open the folder in Android Studio (`File > Open`).
3. Let Gradle sync.
4. Connect an Android device or start an emulator.
5. Press **Run** (▶) to install and launch the app.

## Controls
- **Attack** – Tap the **Attack** button to deal damage to the enemy.
- **Reset** – Tap **Reset** to start a new battle.
- **Online Sync** – Tap **Sync** to simulate sending the current state to a server (shows a toast).

## Features
- Jetpack Compose UI
- Simple turn‑based combat logic
- ViewModel for state handling
- Placeholder for online synchronization

## Limitations
- No real multiplayer or online backend.
- Graphics are minimal (text and basic shapes).
- Designed as a demonstration, not a full game.

## License
MIT