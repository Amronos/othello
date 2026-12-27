import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { newGame, play } from './othello.js';

const PORT = Number(process.env.PORT) || 3000;
const FILES = {
  '/': ['public/index.html', 'text/html'],
  '/client.js': ['public/client.js', 'text/javascript'],
  '/othello.js': ['othello.js', 'text/javascript'],
};

let game = newGame();
const seats = { black: null, white: null };
const listeners = new Map();

// Player IDs authorize moves, so each player only learns which seats are theirs.
function snapshot(player) {
  const view = (id) => id && (id === player ? 'you' : 'friend');
  const visible = { black: view(seats.black), white: view(seats.white) };
  return `data: ${JSON.stringify({ game, seats: visible })}\n\n`;
}

const playerOf = (req) => req.headers.cookie?.match(/(?:^|; )player=([^;]+)/)?.[1];

async function readJson(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return JSON.parse(body);
}

const actions = {
  sit(player, { color }) {
    if (!(color in seats)) throw new Error('Unknown seat');
    if (seats[color] && seats[color] !== player) throw new Error('That seat is taken');
    seats[color] = player;
  },
  leave(player, { color }) {
    if (seats[color] === player) seats[color] = null;
  },
  move(player, { row, col }) {
    if (seats[game.turn] !== player) throw new Error("It's not your turn");
    game = play(game, row, col);
  },
  reset(player) {
    if (!Object.values(seats).includes(player)) throw new Error('Only seated players can restart');
    game = newGame();
  },
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const player = playerOf(req);

  if (req.method === 'GET' && pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(snapshot(player));
    listeners.set(res, player);
    req.on('close', () => listeners.delete(res));
    return;
  }

  const action = actions[pathname.slice(1)];
  if (req.method === 'POST' && action) {
    try {
      if (!player) throw new Error('Reload the page to join');
      action(player, await readJson(req));
      for (const [listener, viewer] of listeners) listener.write(snapshot(viewer));
      res.writeHead(204).end();
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'text/plain' }).end(error.message);
    }
    return;
  }

  const file = FILES[pathname];
  if (req.method === 'GET' && file) {
    if (pathname === '/' && !player) {
      res.setHeader('Set-Cookie', `player=${randomUUID()}; HttpOnly; SameSite=Strict; Max-Age=31536000`);
    }
    res.writeHead(200, { 'Content-Type': file[1] });
    res.end(await readFile(new URL(file[0], import.meta.url)));
    return;
  }

  res.writeHead(404).end();
}).listen(PORT, () => {
  console.log(`Othello is running. Open one of these:`);
  console.log(`  http://localhost:${PORT}`);
  for (const addresses of Object.values(networkInterfaces())) {
    for (const { family, internal, address } of addresses) {
      if (family === 'IPv4' && !internal) console.log(`  http://${address}:${PORT}`);
    }
  }
});
