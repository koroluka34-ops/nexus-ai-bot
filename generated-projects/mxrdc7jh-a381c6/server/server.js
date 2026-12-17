const WebSocket = require('ws');
const http = require('http');
const PORT = process.env.PORT || 8080;

const server = http.createServer();
const wss = new WebSocket.Server({ server });

// Simple in‑memory state
const players = new Map(); // id -> { ws, x, y, color }

function randomInt(max) { return Math.floor(Math.random() * max); }
function randomColor() {
    const r = randomInt(256).toString(16).padStart(2, '0');
    const g = randomInt(256).toString(16).padStart(2, '0');
    const b = randomInt(256).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
}

function broadcastState() {
    const state = {
        type: 'state',
        players: []
    };
    for (const [id, p] of players.entries()) {
        state.players.push({ id, x: p.x, y: p.y, color: p.color });
    }
    const msg = JSON.stringify(state);
    for (const p of players.values()) {
        if (p.ws.readyState === WebSocket.OPEN) {
            p.ws.send(msg);
        }
    }
}

wss.on('connection', (ws) => {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const player = {
        ws,
        x: randomInt(800) + 50,
        y: randomInt(1200) + 50,
        color: randomColor()
    };
    players.set(id, player);
    // Send init message
    ws.send(JSON.stringify({ type: 'init', id, x: player.x, y: player.y }));
    broadcastState();

    ws.on('message', (data) => {
        try {
            const msg = JSON.parse(data);
            if (msg.type === 'move') {
                const dir = msg.direction;
                const step = 20;
                if (dir === 'up') player.y -= step;
                if (dir === 'down') player.y += step;
                if (dir === 'left') player.x -= step;
                if (dir === 'right') player.x += step;
                // Keep inside bounds (0‑1000)
                player.x = Math.max(0, Math.min(1000, player.x));
                player.y = Math.max(0, Math.min(1500, player.y));
                broadcastState();
            }
        } catch (e) {
            console.error('Invalid message', e);
        }
    });

    ws.on('close', () => {
        players.delete(id);
        broadcastState();
    });
});

server.listen(PORT, () => {
    console.log(`WebSocket server listening on port ${PORT}`);
});
