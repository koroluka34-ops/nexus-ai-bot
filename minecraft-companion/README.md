# NEXUS Minecraft Companion — Java 26.3

This is a separate **local Windows companion**, not part of the Render-hosted Telegram process. It does not install a mod or plugin into the vanilla world.

## What the first prototype does

- Joins a Java 26.3 LAN world as a separate player.
- Responds to owner-only chat commands:
  - `!nexus follow` — follow the owner.
  - `!nexus stop` — stop.
  - `!nexus come` — walk to the owner.
  - `!nexus status` — report coordinates and health.
  - `!nexus help` — list commands.
- Supports Microsoft device-code authentication through Mineflayer's auth flow.
- Includes a 26.3 movement tick-end compatibility workaround.

This is an initial playable foundation, **not yet an autonomous builder/miner or a Telegram-connected AI agent**.

## Requirements

- Windows 10/11
- Node.js 20 or newer
- Minecraft Java Edition 26.3
- A **second Microsoft account with Java Edition access** for NEXUS. A normal single-player LAN world authenticates joining players; the bot cannot safely join as an unauthenticated offline fake player.

## Setup

1. Start Minecraft Java 26.3 and enter your single-player world.
2. Press Esc → Open to LAN → Start LAN World.
3. Note the port shown in Minecraft chat.
4. Copy `.env.example` to `.env`.
5. Set `MC_OWNER` to your exact in-game nickname and `MC_PORT` to the displayed LAN port.
6. Run `start.bat`.
7. On first connection, complete Microsoft sign-in in the browser/device-code prompt.
8. In Minecraft chat, type `!nexus help`.

Default address is `127.0.0.1`, so this first local-world setup does not need Radmin VPN. Radmin is only useful later if the bot runs on another computer or you connect computers over a virtual LAN.

## Safety

Use this only in your own world or where the server owner allows automated clients. Do not put Microsoft passwords, session tokens, or bot credentials into Telegram or commit the `.env` / `.auth` folders.
