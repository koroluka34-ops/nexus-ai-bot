# Simple Beautiful Landing Page

## Overview
This project is a single‑page static website that demonstrates a clean, responsive design using only HTML, CSS, and a small amount of JavaScript. It includes:
- A fixed navigation bar with smooth‑scroll links.
- A hero section with a gradient background, headline, sub‑headline, and a call‑to‑action button.
- An "About" section that appears when the button is clicked.
- Responsive layout that works on mobile, tablet, and desktop.

## Prerequisites
- Any modern web browser (Chrome, Firefox, Edge, Safari, etc.).
- Optional: a static file server for local development (e.g., Python's `http.server`).

## Running the Project
1. **Open directly** – Double‑click `index.html` in your file explorer; the browser will display the site.
2. **Serve locally** (recommended for proper URL handling):
   ```bash
   # Using Python 3
   python -m http.server 8000
   # Then open http://localhost:8000 in your browser
   ```

## Project Structure
```
project-root/
├─ index.html        # Main HTML page
├─ style.css         # All styling (responsive, animations)
├─ script.js         # Small JS for smooth scrolling
└─ README.md         # This documentation
```

## Features
- **Responsive Design** – Flexbox and media queries adapt the layout.
- **Smooth Scrolling** – Clicking navigation links or the CTA button scrolls smoothly to sections.
- **No Build Step** – Pure static files; no npm, bundlers, or transpilation required.

## Limitations
- No backend or dynamic content; purely client‑side.
- Images are limited to CSS gradients; replace the gradient with a real image by editing `style.css` if desired.

## Customisation
- **Colors & Fonts** – Edit the CSS variables at the top of `style.css`.
- **Content** – Modify the HTML in `index.html` to change headings, text, or add more sections.
- **Additional Scripts** – Extend `script.js` for more interactivity.

---
Enjoy experimenting with this simple starter template!