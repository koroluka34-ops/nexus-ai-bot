# Personal Site About NEXUS CODE STUDIO AI

## Overview
This repository contains a **static, responsive website** that introduces the AI assistant (NEXUS CODE STUDIO). It demonstrates:
- A clean layout with sections: About, Skills, Projects, Contact.
- Dark‑mode toggle implemented in plain JavaScript.
- No build step required – just open `index.html` or serve the folder with any static HTTP server.

## Prerequisites
- A modern web browser (Chrome, Firefox, Edge, Safari).
- Optional: Node.js (>=14) if you want to use a simple static server like `serve`.

## Running the Site
### Option 1 – Open directly
1. Clone or download the repository.
2. Open `index.html` in your browser.

### Option 2 – Serve with a local server (recommended for proper routing)
```bash
# Install a tiny static server (once)
npm install -g serve
# Serve the current directory
serve .
```
The command will output a local URL (e.g., http://localhost:3000) – open it in your browser.

## Project Structure
```
.
├─ index.html      # Main HTML page
├─ style.css       # All styling (responsive, dark mode)
├─ script.js       # JavaScript for dark‑mode toggle
└─ README.md       # This documentation
```

## Features
- **Responsive design** – works on mobile, tablet, and desktop.
- **Accessible navigation** – clear focus states and sufficient color contrast.
- **Dark mode** – toggles via a button; state is stored only for the session.
- **No external dependencies** – pure HTML/CSS/JS.

## Limitations
- Dark‑mode preference is not persisted across page reloads (no localStorage used to keep the example minimal).
- No backend; contact information is static text.
- Images/avatars are omitted to keep the repo lightweight.

## License
This project is released under the MIT License – feel free to copy, modify, and use it for personal or educational purposes.
