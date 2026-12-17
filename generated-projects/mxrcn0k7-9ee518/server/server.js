const http = require('http');
const url = require('url');

const PORT = process.env.PORT || 3000;

// In‑memory store of player positions keyed by a client‑provided ID.
const players = {};
function getPlayer(id) {
  if (!players[id]) {
    players[id] = { x: 0, y: 0 };
  }
  return players[id];
}

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const { pathname, query } = parsed;

  if (pathname === '/status' && req.method === 'GET') {
    const player = getPlayer(query.playerId);
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(`${player.x},${player.y}`);
  } else if (pathname === '/move' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const player = getPlayer(data.playerId);
        switch (data.direction) {
          case 'up': player.y -= 1; break;
          case 'down': player.y += 1; break;
          case 'left': player.x -= 1; break;
          case 'right': player.x += 1; break;
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`${player.x},${player.y}`);
      } catch (e) {
        res.writeHead(400);
        res.end('Bad Request');
      }
    });
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});