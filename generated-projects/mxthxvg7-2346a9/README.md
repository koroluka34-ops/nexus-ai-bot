# Telegram Bot Example

## Overview
This repository contains a minimal yet functional Telegram bot written in Python using the **python-telegram-bot** library. The bot demonstrates:
- Basic command handling (`/start`, `/help`, `/info`).
- Echoing of plain text messages.
- Graceful handling of unknown commands and runtime errors.
- Configuration via a `.env` file (no secrets are hard‑coded).

## Prerequisites
- Python 3.9 or newer installed on your system.
- A Telegram bot token. Create a bot with [@BotFather](https://t.me/BotFather) and obtain the token.
- (Optional) `git` if you wish to clone the repo.

## Project Structure
```
├── bot.py                # Main bot implementation
├── requirements.txt      # Python dependencies
├── .env.example          # Example environment file (copy to .env)
└── README.md             # This documentation
```

## Setup & Running
1. **Clone the repository** (or copy the files into a new folder):
   ```bash
   git clone https://github.com/your-repo/telegram-bot-example.git
   cd telegram-bot-example
   ```
2. **Create a virtual environment and activate it**:
   ```bash
   python -m venv venv
   # On Windows:
   venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```
3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```
4. **Configure the bot token**:
   - Copy `.env.example` to `.env`:
     ```bash
     cp .env.example .env
     ```
   - Open `.env` in a text editor and replace `YOUR_TELEGRAM_BOT_TOKEN_HERE` with the token you received from BotFather.
5. **Run the bot**:
   ```bash
   python bot.py
   ```
   You should see a log line `Bot started. Listening for updates...`.

## Usage
- Open Telegram and start a conversation with your bot (search by its username).
- Send `/start` to receive a welcome message.
- Send `/help` to view available commands.
- Send `/info` to get basic information about the bot.
- Send any plain text message and the bot will echo it back.
- Send an unknown command (e.g., `/foobar`) and the bot will reply with a friendly error.

## Error Handling
All uncaught exceptions are logged to the console, and the user receives a generic error message. Check the console output for stack traces when debugging.

## Limitations & Future Improvements
- The bot runs in **polling** mode, which is sufficient for small projects and testing. For production, consider switching to **webhook** deployment.
- No persistent storage is used; all state is in‑memory.
- No advanced features (inline keyboards, media handling, etc.) are implemented.
- The code is deliberately simple to serve as a learning template.

## License
This project is released under the MIT License. Feel free to modify and reuse it.
