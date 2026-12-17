const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// roomId -> Set of client objects {id, ws, roomId, x, y}
const rooms = new Map();
function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, new Set());
  return rooms.get(roomId);
}
function broadcast(roomId, senderId, data) {
  const room = rooms.get(roomId);
  if (!room) return;
  const message = JSON.stringify(data);
  for (const client of room) {
    if (client.id !== senderId && client.ws.readyState === client.ws.OPEN) {
      client.ws.send(message);
    }
  }
}

wss.on('connection', (ws, req) => {
  const client = { id: uuidv4(), ws, roomId: null, x: 0, y: 0 };
  ws.on('message', (msg) => {
    let data;
    try { data = JSON.parse(msg); } catch (e) { return; }
    if (data.type === 'join') {
      const roomId = data.room || 'lobby';
      client.roomId = roomId;
      getRoom(roomId).add(client);
      ws.send(JSON.stringify({ type: 'joined', id: client.id, x: client.x, y: client.y }));
    } else if (data.type === 'move') {
      const { dx, dy } = data;
      if (typeof dx !== 'number' || typeof dy !== 'number') return;
      const newX = client.x + dx;
      const newY = client.y + dy;
      // simple bounds check to avoid cheating extreme positions
      if (newX < -1000 || newX > 1000 || newY < -1000 || newY > 1000) return;
      client.x = newX;
      client.y = newY;
      broadcast(client.roomId, client.id, { type: 'playerMoved', id: client.id, x: client.x, y: client.y });
    } else if (data.type === 'state') {
      // generic state payload (e.g., animation, health)
      broadcast(client.roomId, client.id, { type: 'state', id: client.id, payload: data.payload });
    }
  });
  ws.on('close', () => {
    if (client.roomId) {
      const room = getRoom(client.roomId);
      room.delete(client);
      broadcast(client.roomId, client.id, { type: 'playerLeft', id: client.id });
      if (room.size === 0) rooms.delete(client.roomId);
    }
  });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});