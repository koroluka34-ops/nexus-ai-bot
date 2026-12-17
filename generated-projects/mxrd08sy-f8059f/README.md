# Simple Online RPG Web Game

## Overview
A tiny multiplayer RPG that runs in any modern mobile browser. Players are represented by colored circles on a shared 10 × 10 grid. Move with the on‑screen arrows or the keyboard. The server keeps the authoritative state and broadcasts updates via WebSocket.

## Prerequisites
- **Node.js** (v14+ recommended)
- **npm** (comes with Node)
- A modern mobile browser (Chrome, Safari, Firefox, …)

## Setup & Run
```bash
# 1. Install dependencies
npm install

# 2. Start the server (listens on 0.0.0.0, port from $PORT or 3000)
node server.js
```
Open `http://<your‑ip>:3000` on the phone (or `http://localhost:3000` if you test on the same machine). The page will automatically connect to the WebSocket server.

## Controls
- **On‑screen arrows** – tap to move up/down/left/right.
- **Keyboard** – arrow keys work on desktop browsers.

## How It Works
- **client (script.js)** opens a WebSocket to `ws://<host>/ws`.
- When a player presses a direction button, the client sends `{type:"move", direction:"up"}`.
- **server (server.js)** updates the player’s coordinates, clamps them to the grid, and broadcasts the full state:
  ```json
  {"type":"state","players":{"<id>":{"x":3,"y":5,"color":"#ff0000"},…}}
  ```
- The client redraws the canvas on every state message.

## Limitations
- No authentication – anyone can join and control a dot.
- No obstacles, items, or combat – just movement on a plain grid.
- The server stores state only in memory; restarting clears all players.

## License
MIT – feel free to extend, remix, or ship it.
