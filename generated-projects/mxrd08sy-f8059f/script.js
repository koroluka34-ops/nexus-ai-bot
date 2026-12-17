(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const size = 40; // each cell 40px (10x10 grid)

  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  let playerId = null;
  let players = {};

  ws.addEventListener('open', () => console.log('WebSocket connected'));
  ws.addEventListener('message', (msg) => {
    const data = JSON.parse(msg.data);
    if (data.type === 'init') {
      playerId = data.id;
    } else if (data.type === 'state') {
      players = data.players;
      draw();
    }
  });

  function sendMove(dir) {
    ws.send(JSON.stringify({ type: 'move', direction: dir }));
  }

  // UI buttons
  document.getElementById('up').onclick = () => sendMove('up');
  document.getElementById('down').onclick = () => sendMove('down');
  document.getElementById('left').onclick = () => sendMove('left');
  document.getElementById('right').onclick = () => sendMove('right');

  // Keyboard support
  window.addEventListener('keydown', (e) => {
    const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    if (map[e.key]) sendMove(map[e.key]);
  });

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // draw grid
    ctx.strokeStyle = '#ddd';
    for (let i = 0; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(i * size, 0);
      ctx.lineTo(i * size, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * size);
      ctx.lineTo(canvas.width, i * size);
      ctx.stroke();
    }
    // draw players
    for (const id in players) {
      const p = players[id];
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * size + size / 2, p.y * size + size / 2, size / 3, 0, Math.PI * 2);
      ctx.fill();
      if (id === playerId) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }
})();
