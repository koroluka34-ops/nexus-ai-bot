# Simple Online Store

## Overview
A tiny e‑commerce demo built with **Node.js + Express** for the backend and **plain HTML/CSS/JavaScript** for the front‑end. Users can:
- Browse a static catalog of three products.
- Add items to a session‑based shopping cart.
- View cart contents, see a total price, and perform a mock checkout (clears the cart).

The app runs entirely locally – no external services or databases are required.

## Prerequisites
- **Node.js** (v14 or newer) and **npm** installed on your machine.

## Setup & Run
```bash
# Clone / copy the project folder
npm install          # install dependencies (express, express-session, body-parser)
pm start            # starts the server on http://localhost:3000
```
Open your browser and navigate to `http://localhost:3000`.

## Project Structure
```
├─ package.json          # npm metadata & dependencies
├─ server.js             # Express server, API routes, session handling
└─ public/               # Front‑end assets served statically
   ├─ index.html
   ├─ style.css
   └─ script.js
```

## Features
- **Product API** (`GET /api/products`) – returns a JSON array of hard‑coded items.
- **Cart API** (`GET /api/cart`, `POST /api/cart/add`, `POST /api/cart/checkout`).
- Session‑based cart stored on the server (no database).
- Responsive grid layout for product cards.
- Simple UI in Russian (as requested).

## Limitations
- No real payment processing – checkout only clears the cart.
- Product data is static; adding a database is straightforward but not included.
- No user authentication; the cart is tied to the browser session only.
- Images referenced (`/images/...`) are placeholders – you can replace them with real files in `public/images/`.

## Extending the Project
- Add a database (e.g., SQLite, MongoDB) and replace the hard‑coded `PRODUCTS` array.
- Implement user accounts with authentication.
- Integrate a real payment gateway (Stripe, PayPal, etc.).
- Deploy to a cloud provider (Heroku, Render, etc.) – just set the `PORT` env variable.

---
*Created by NEXUS CODE STUDIO*