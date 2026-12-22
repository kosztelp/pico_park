// Helyi (vagy bármilyen Node-os) szerver. A Cloudflare-es változat: worker.js
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, Conn, receive, clock, randomCode } from './room.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_ROOMS = 500;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/healthz') return res.end('ok');
    if (url === '/') url = '/index.html';
    const base = path.join(ROOT, 'public'), file = path.join(base, url);
    if (!file.startsWith(base + path.sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Nincs ilyen oldal.');
  }
});

Room.shareUrl = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const rooms = new Map();
const hub = {
  create() {
    if (rooms.size >= MAX_ROOMS) return null;
    let code;
    do code = randomCode(); while (rooms.has(code));
    const room = new Room(code, () => rooms.delete(code));
    rooms.set(code, room);
    return room;
  },
  find: (code) => rooms.get(code),
};

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
wss.on('connection', (ws) => {
  const conn = new Conn(ws);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => conn.gone());
  ws.on('message', (data) => receive(hub, conn, data.toString()));
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000).unref();

const loop = setInterval(clock(() => { for (const room of rooms.values()) room.step(); }), 5);
server.on('close', () => clearInterval(loop));

server.listen(process.env.PORT ?? 3000, () => console.log(`Pislák: http://localhost:${server.address().port}`));
export { server, wss };
