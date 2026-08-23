const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

let gameState = 'waiting';
let currentTotalSeconds = 17 * 3600 + 59 * 60 + 50;
let slotOpenTimes = [null, null, null, null, null];
let clockInterval = null;
let releaseTimeouts = [];
let playerResults = [];

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

io.on('connection', (socket) => {
  socket.emit('init-state', { gameState, clockTime: currentTotalSeconds, results: playerResults });

  socket.on('admin-start-game', () => {
    resetAndStartGame();
  });

  socket.on('request-reload', () => {
    const now = Date.now();
    const availableSlots = slotOpenTimes.map(t => t !== null && now >= t);
    socket.emit('reload-response', availableSlots);
  });

  socket.on('submit-reservation', (data) => {
    const { username, slotIndex, isSeenOpen } = data;
    const now = Date.now();
    const openTime = slotOpenTimes[slotIndex];

    if (!openTime || now < openTime || !isSeenOpen) {
      socket.emit('reservation-result', {
        success: false,
        message: '【フライング/お手付き】画面未更新または未解放の枠を押しました！'
      });
      return;
    }

    const timeCostSec = ((now - openTime) / 1000).toFixed(3);
    const existing = playerResults.find(r => r.socketId === socket.id);
    
    if (!existing) {
      const resultData = {
        socketId: socket.id,
        username: username || '名無し',
        slotIndex: slotIndex,
        timeCost: parseFloat(timeCostSec),
        timestamp: now
      };
      playerResults.push(resultData);
      playerResults.sort((a, b) => a.timeCost - b.timeCost);

      socket.emit('reservation-result', {
        success: true,
        timeCost: timeCostSec,
        slotIndex: slotIndex
      });

      io.emit('update-rankings', playerResults);
    }
  });
});

function resetAndStartGame() {
  gameState = 'running';
  currentTotalSeconds = 17 * 3600 + 59 * 60 + 50;
  slotOpenTimes = [null, null, null, null, null];
  playerResults = [];

  if (clockInterval) clearInterval(clockInterval);
  releaseTimeouts.forEach(t => clearTimeout(t));
  releaseTimeouts = [];

  io.emit('game-started', { clockTime: currentTotalSeconds });

  clockInterval = setInterval(() => {
    currentTotalSeconds++;
    io.emit('clock-tick', currentTotalSeconds);

    if (currentTotalSeconds === 18 * 3600) {
      triggerSlotReleases();
    }
  }, 1000);
}

function triggerSlotReleases() {
  const startTime = Date.now();
  slotOpenTimes[0] = startTime;

  let cumulativeDelay = 0;
  for (let i = 1; i < 5; i++) {
    let randomDelay = Math.floor(Math.random() * 1501) + 500; // 0.5秒〜2.0秒のランダム
    cumulativeDelay += randomDelay;

    let t = setTimeout(() => {
      slotOpenTimes[i] = Date.now();
    }, cumulativeDelay);
    releaseTimeouts.push(t);
  }
}

server.listen(3000, () => {
  console.log('ゲームサーバーが起動しました！ http://localhost:3000');
});