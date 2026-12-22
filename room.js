// Szobák és üzenetkezelés. Közös a helyi szerver (server.js) és a Cloudflare (worker.js) között.
import { World, TICK_MS } from './public/shared/sim.js';
import { LEVELS } from './public/shared/levels.js';
import { decode, toLevel } from './public/shared/custom.js';

const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
const WIN_TICKS = 300;
const CUSTOM = -2; // saját pálya sorszáma
const BUDGET = 200; // üzenetkorlát másodpercenként
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // I és O nélkül, hogy ne lehessen eltéveszteni

export const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => ALPHABET[b % ALPHABET.length]).join('');

const cleanName = (v) =>
  (typeof v === 'string' ? v : '').replace(/[\p{C}]/gu, '').trim().slice(0, 12) || 'Névtelen';

// Egy böngésző kapcsolata. raw: a futtatókörnyezet WebSocketje.
export class Conn {
  constructor(raw) {
    this.raw = raw;
    this.ids = [];
    this.room = null;
    this.seen = Date.now();
    this.second = 0;
    this.used = 0;
  }
  get open() { return this.raw.readyState === 1; }
  get buffered() { return this.raw.bufferedAmount || 0; }
  send(data) { try { this.raw.send(data); } catch { /* épp lezárult */ } }
  close() { try { this.raw.close(1008, 'bontva'); } catch { /* már zárva */ } this.gone(); }
  gone() { this.room?.leave(this); }
}

export class Room {
  static shareUrl = ''; // a tunnel címe, ha a házigazda localhoston játszik

  constructor(code, onEmpty = () => {}) {
    this.onEmpty = onEmpty;
    this.code = code;
    this.members = []; // {id, name, color, ws}
    this.host = null;
    this.nextId = 1;
    this.level = 0;
    this.custom = null; // saját pálya kódja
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
      if (ws.open && !(msg.t === 's' && ws.buffered > 65536)) ws.send(data);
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
    if (!this.members.length) { this.world = null; this.onEmpty(); return; }
    if (this.host === ws) this.host = this.members[0].ws;
    // Kevesebben maradtak: a fejezetet az új létszámhoz méretezzük, különben megoldhatatlan lehetne.
    if (this.world && !this.world.won) this.start(this.level, this.world.section, this.world);
    else this.sync();
  }

  sync() {
    for (const ws of this.sockets()) {
      if (!ws.open) continue;
      ws.send(JSON.stringify({
        t: 'room', code: this.code, share: Room.shareUrl, level: this.level, custom: this.custom, playing: !!this.world,
        host: this.host === ws, mine: ws.ids, max: MAX_PLAYERS, min: MIN_PLAYERS,
        members: this.members.map(({ id, name, color }) => ({ id, name, color })),
      }));
    }
  }

  // from: ugyanennek a pályának az eddigi állása, hogy az idő és a bukások megmaradjanak
  start(level, section = 0, from = null) {
    this.level = level;
    if (level !== CUSTOM) this.custom = null;
    this.winTicks = 0;
    this.world = new World(this.custom ? toLevel(decode(this.custom)) : level, this.members.map((m) => m.id), { section });
    if (from) Object.assign(this.world, { time: from.time, falls: from.falls });
    this.sync();
  }

  stop(finished = false) {
    this.world = null;
    this.level = 0;
    this.custom = null;
    this.sync();
    if (finished) this.broadcast({ t: 'finished' });
  }

  step() {
    if (!this.world) return;
    this.tick++;
    this.world.step();
    for (const e of this.world.events) this.sounds.add(e);
    if (this.world.won && ++this.winTicks >= WIN_TICKS) {
      if (this.custom) return this.stop();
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
  create(ws, m, hub) {
    if (ws.room) return;
    const room = hub.create();
    if (!room) return fail(ws, 'Most minden szoba foglalt. Próbáld később.');
    room.add(ws, m.name);
  },
  join(ws, m, hub) {
    if (ws.room) return;
    const room = hub.find(String(m.code || '').toUpperCase());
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
    const world = ws.room?.world;
    if (!id || !world || world.won) return;
    world.falls++;
    world.respawn(id);
  },
  flare(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (!id || !ws.room?.world || Date.now() - (ws.lastFlare || 0) < 300) return;
    ws.lastFlare = Date.now();
    ws.room.world.flare(id);
    ws.room.broadcast({ t: 'flare', id });
  },
  start(ws, m) {
    const room = ws.room;
    if (!room || room.host !== ws || room.world) return;
    if (room.members.length < MIN_PLAYERS) return fail(ws, 'Legalább ketten kelletek hozzá.');
    if (m.custom !== undefined) {
      if (decode(m.custom)?.mode !== 'duo') return fail(ws, 'Ez a pályakód hibás.');
      room.custom = m.custom;
      return room.start(CUSTOM);
    }
    if (Number.isInteger(m.level) && LEVELS[m.level]) room.start(m.level);
  },
  // A jelenlegi fejezetet kezdi újra, nem az egész pályát.
  restart(ws) {
    const room = ws.room;
    if (room?.host !== ws || !room.world || room.world.won) return;
    room.world.falls++;
    room.start(room.level, room.world.section, room.world);
  },
  lobby(ws) { if (ws.room?.host === ws && ws.room.world) ws.room.stop(); },
  leave(ws) { ws.room?.leave(ws); },
};

function fail(ws, text) { ws.send(JSON.stringify({ t: 'error', text })); }

// hub: { create() → Room vagy null, find(code) → Room vagy undefined }
export function receive(hub, conn, data) {
  conn.seen = Date.now();
  const second = Math.floor(conn.seen / 1000);
  if (second !== conn.second) { conn.second = second; conn.used = 0; }
  if (++conn.used > BUDGET || data.length > (data.startsWith('{"t":"start"') ? 12000 : 1024)) return conn.close();
  let m;
  try { m = JSON.parse(data); } catch { return; }
  if (m && typeof m === 'object' && Object.hasOwn(handlers, m.t)) handlers[m.t](conn, m, hub);
}

// Az eltelt időnek megfelelő számú, 1/60 mp-es lépést futtat.
export function clock(step) {
  let last = Date.now(), acc = 0;
  return () => {
    const now = Date.now();
    acc = Math.min(acc + now - last, 250);
    last = now;
    while (acc >= TICK_MS) { acc -= TICK_MS; step(); }
  };
}
