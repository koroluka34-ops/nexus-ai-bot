# Minecraft Donation Page

## Overview
A tiny static website that showcases a Minecraft‑themed landing page encouraging visitors to donate to a server. The page is fully responsive, uses a Minecraft grass‑block texture as a background, and includes a mock "Donate" button.

## Prerequisites
- Any modern web browser (Chrome, Firefox, Edge, Safari, etc.).
- No server, build tools, or package managers are required.

## Project Structure
```
.
├─ index.html        # Main HTML page
├─ style.css         # All styling (responsive, Minecraft theme)
├─ script.js         # Simple JavaScript for the donate button
└─ README.md         # This file
```

## How to Run
1. Clone or download the repository.
2. Open `index.html` in your browser (double‑click the file or `right‑click → Open with`).
3. Click the **Донатить сейчас** button – a friendly alert will appear.

## Features
- **Minecraft visual theme** – uses the official grass‑block texture as a full‑screen background.
- **Responsive design** – looks good on desktop, tablet, and mobile.
- **Accessible markup** – semantic HTML, sufficient color contrast, and focus‑able button.
- **Simple JavaScript** – demonstrates how a real payment gateway could be integrated later.

## Limitations & Next Steps
- The donate button currently only shows an alert. To accept real payments you would replace the `alert` with a redirect to a payment provider (PayPal, Stripe, etc.) and handle callbacks.
- No backend or database is included; this is purely a front‑end showcase.
- All assets are loaded from the internet (the grass‑block texture). For a fully offline version replace the URL in `style.css` with a local image.

## License
This example is provided under the MIT License – feel free to copy, modify, and use it in your own projects.
