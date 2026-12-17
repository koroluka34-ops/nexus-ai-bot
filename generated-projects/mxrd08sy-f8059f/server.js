const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');

const app = express();
app.use(express.static(__dirname)); // serve index.html, script.js, etc.

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

let nextId = 1;
const players = {};

function broadcastState() {
  const payload = JSON.stringify({ type: 'state', players });
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(payload);
  });
}

wss.on('connection', (ws) => {
  const id = String(nextId++);
  const color = `hsl(${Math.random() * 360}, 70%, 50%)`;
  players[id] = { x: 0, y: 0, color };
  ws.send(JSON.stringify({ type: 'init', id }));
  broadcastState();

  ws.on('message', (msg) => {
    let data;
    try { data = JSON.parse(msg); } catch { return; }
    if (data.type === 'move' && players[id]) {
      const p = players[id];
      switch (data.direction) {
        case 'up': p.y = Math.max(0, p.y - 1); break;
        case 'down': p.y = Math.min(9, p.y + 1); break;
        case 'left': p.x = Math.max(0, p.x - 1); break;
        case 'right': p.x = Math.min(9, p.x + 1); break;
      }
      broadcastState();
    }
  });

  ws.on('close', () => {
    delete players[id];
    broadcastState();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
