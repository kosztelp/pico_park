import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { World, TICK_MS } from './shared/sim.js';
import { LEVELS } from './shared/levels.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
const MAX_ROOMS = 500;
const WIN_TICKS = 210;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/healthz') return res.end('ok');
    if (url === '/') url = '/index.html';
    const base = path.join(ROOT, url.startsWith('/shared/') ? 'shared' : 'public');
    const file = path.join(url.startsWith('/shared/') ? ROOT : base, url);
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

const rooms = new Map();
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // I és O nélkül, hogy ne lehessen eltéveszteni

function newCode() {
  let code;
  do code = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  while (rooms.has(code));
  return code;
}

const cleanName = (v) =>
  (typeof v === 'string' ? v : '').replace(/[\p{C}]/gu, '').trim().slice(0, 12) || 'Névtelen';

class Room {
  constructor(code) {
    this.code = code;
    this.members = []; // {id, name, color, ws}
    this.host = null;
    this.nextId = 1;
    this.level = 0;
    this.world = null;
    this.tick = 0;
    this.winTicks = 0;
    this.sounds = new Set();
  }

  sockets() { return new Set(this.members.map((m) => m.ws)); }
  broadcast(msg) {
    const data = JSON.stringify(msg);
    // A lemaradt kapcsolatnál inkább eldobjuk a pillanatképet, mint hogy torlódjon.
    for (const ws of this.sockets()) {
      if (ws.readyState === 1 && !(msg.t === 's' && ws.bufferedAmount > 65536)) ws.send(data);
    }
  }

  add(ws, name) {
    if (this.members.length >= MAX_PLAYERS) return false;
    const used = new Set(this.members.map((m) => m.color));
    let color = 0;
    while (used.has(color)) color++;
    const m = { id: this.nextId++, name: cleanName(name), color, ws };
    this.members.push(m);
    ws.room = this;
    ws.ids.push(m.id);
    this.host ??= ws;
    this.world?.addPlayer(m.id); // a pálya méretezése a következő újrakezdésig marad
    this.sync();
    return true;
  }

  leave(ws) {
    for (const m of this.members) if (m.ws === ws) this.world?.removePlayer(m.id);
    this.members = this.members.filter((m) => m.ws !== ws);
    ws.room = null;
    ws.ids = [];
    if (!this.members.length) { rooms.delete(this.code); return; }
    if (this.host === ws) this.host = this.members[0].ws;
    // Kevesebben maradtak: a fejezetet az új létszámhoz méretezzük, különben megoldhatatlan lehetne.
    if (this.world && !this.world.won) this.start(this.level, this.world.section);
    else this.sync();
  }

  sync() {
    for (const ws of this.sockets()) {
      if (ws.readyState !== 1) continue;
      ws.send(JSON.stringify({
        t: 'room', code: this.code, level: this.level, playing: !!this.world,
        host: this.host === ws, mine: ws.ids, max: MAX_PLAYERS, min: MIN_PLAYERS,
        members: this.members.map(({ id, name, color }) => ({ id, name, color })),
      }));
    }
  }

  start(level, section = 0) {
    this.level = level;
    this.winTicks = 0;
    this.world = new World(level, this.members.map((m) => m.id), { section });
    this.sync();
  }

  stop(finished = false) {
    this.world = null;
    this.level = 0;
    this.sync();
    if (finished) this.broadcast({ t: 'finished' });
  }

  step() {
    if (!this.world) return;
    this.tick++;
    this.world.step();
    for (const e of this.world.events) this.sounds.add(e);
    if (this.world.won && ++this.winTicks >= WIN_TICKS) {
      if (this.level + 1 < LEVELS.length) this.start(this.level + 1);
      else return this.stop(true);
    }
    if (this.tick % 2 === 0) {
      this.broadcast({ t: 's', k: this.tick, n: this.level, ev: [...this.sounds], ...this.world.snapshot() });
      this.sounds.clear();
    }
  }
}

const handlers = {
  create(ws, m) {
    if (ws.room) return;
    if (rooms.size >= MAX_ROOMS) return fail(ws, 'Most minden szoba foglalt. Próbáld később.');
    const room = new Room(newCode());
    rooms.set(room.code, room);
    room.add(ws, m.name);
  },
  join(ws, m) {
    if (ws.room) return;
    const room = rooms.get(String(m.code || '').toUpperCase());
    if (!room) return fail(ws, 'Nincs ilyen kódú szoba. Ellenőrizd a kódot.');
    if (!room.add(ws, m.name)) fail(ws, `Ez a szoba megtelt (${MAX_PLAYERS} játékos).`);
  },
  // Második játékos ugyanazon a billentyűzeten.
  second(ws, m) {
    if (!ws.room || ws.ids.length !== 1) return;
    if (!ws.room.add(ws, m.name)) fail(ws, 'Megtelt a szoba.');
  },
  input(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (id && Number.isInteger(m.b)) ws.room?.world?.setInput(id, m.b);
  },
  respawn(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (id) ws.room?.world?.respawn(id);
  },
  flare(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (!id || !ws.room?.world || Date.now() - (ws.lastFlare || 0) < 300) return;
    ws.lastFlare = Date.now();
    ws.room.broadcast({ t: 'flare', id });
  },
  start(ws, m) {
    const room = ws.room;
    if (!room || room.host !== ws || room.world) return;
    if (room.members.length < MIN_PLAYERS) return fail(ws, 'Legalább ketten kelletek hozzá.');
    if (Number.isInteger(m.level) && LEVELS[m.level]) room.start(m.level);
  },
  // A jelenlegi fejezetet kezdi újra, nem az egész pályát.
  restart(ws) {
    const room = ws.room;
    if (room?.host === ws && room.world && !room.world.won) room.start(room.level, room.world.section);
  },
  lobby(ws) { if (ws.room?.host === ws && ws.room.world) ws.room.stop(); },
  leave(ws) { ws.room?.leave(ws); },
};

function fail(ws, text) { ws.send(JSON.stringify({ t: 'error', text })); }

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
wss.on('connection', (ws) => {
  ws.ids = [];
  ws.room = null;
  ws.alive = true;
  ws.budget = 200; // üzenetkorlát másodpercenként
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => ws.room?.leave(ws));
  ws.on('message', (raw) => {
    if (--ws.budget < 0) return ws.terminate();
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m && typeof m === 'object' && Object.hasOwn(handlers, m.t)) handlers[m.t](ws, m);
  });
});

setInterval(() => { for (const ws of wss.clients) ws.budget = 200; }, 1000).unref();
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000).unref();

let last = performance.now(), acc = 0;
const loop = setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + now - last, 250);
  last = now;
  while (acc >= TICK_MS) {
    acc -= TICK_MS;
    for (const room of rooms.values()) room.step();
  }
}, 5);
server.on('close', () => clearInterval(loop));

server.listen(process.env.PORT ?? 3000, () => console.log(`Pislák: http://localhost:${server.address().port}`));
export { server, wss };
