// Szobák és üzenetkezelés. Ugyanez fut a házigazda böngészőjében (net.js), a helyi szerveren (server.js) és a Cloudflare-en (worker.js).
import { World, TICK_MS } from './sim.js';
import { LEVELS } from './levels.js';
import { decode, toLevel } from './custom.js';
import { Series, isGame } from './versus.js';

const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
const MAX_VIEWERS = 6;
// Egy eszköz szerepe: play – itt nézi és irányítja; pad – csak irányít; view – csak néz, nincs figurája.
const cleanRole = (v) => (v === 'pad' || v === 'view' ? v : 'play');
const cleanPair = (v) => (typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v) ? v : '');
// Kinézet: [szín, kalap, fénycsóva] sorszámok; a rajzoló ismeri őket (look.js).
const cleanLook = (v) => [0, 1, 2].map((i) => (Number.isInteger(v?.[i]) && v[i] >= 0 && v[i] < 40 ? v[i] : 0));
const EMOTE_COUNT = 8, EMOTE_MS = 500;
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
    this.role = 'play';
    this.pair = ''; // melyik nézőképernyőhöz tartozik, ha csak irányít
    this.name = '';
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
    this.conns = new Set(); // minden belépett eszköz, a nézők is
    this.members = []; // a játékosok: {id, name, color, ws}
    this.host = null;
    this.nextId = 1;
    this.level = 0;
    this.custom = null; // saját pálya kódja
    this.world = null;
    this.series = null; // egymás elleni körök
    this.paused = ''; // aki megállította a játékot
    this.tick = 0;
    this.winTicks = 0;
    this.sounds = new Set();
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    // A lemaradt kapcsolatnál inkább eldobjuk a pillanatképet, mint hogy torlódjon.
    for (const ws of this.conns) {
      if (ws.open && !(msg.t === 's' && ws.buffered > 65536)) ws.send(data);
    }
  }

  // Új eszköz lép be. false: nincs hely.
  enter(ws, { name, role, pair, look }) {
    Object.assign(ws, { name: cleanName(name), role: cleanRole(role), pair: cleanPair(pair) });
    ws.look = cleanLook(look);
    if (ws.role !== 'view') return this.add(ws, ws.name, ws.look);
    if (!this.roomForViewer()) return false;
    this.conns.add(ws);
    ws.room = this;
    this.host ??= ws;
    this.sync();
    return true;
  }
  roomForViewer() { return [...this.conns].filter((c) => c.role === 'view').length < MAX_VIEWERS; }

  // Szerepcsere a lobbiban.
  setRole(ws, role, pair) {
    role = cleanRole(role);
    if (role === 'view' ? ws.role !== 'view' && !this.roomForViewer() : !ws.ids.length && this.members.length >= MAX_PLAYERS) return false;
    ws.role = role;
    ws.pair = role === 'pad' ? cleanPair(pair) : '';
    const keep = role === 'view' ? 0 : role === 'pad' ? 1 : 2;
    ws.ids = ws.ids.slice(0, keep);
    this.members = this.members.filter((m) => m.ws !== ws || ws.ids.includes(m.id));
    if (keep && !ws.ids.length) return this.add(ws, ws.name, ws.look);
    this.sync();
    return true;
  }

  // A kért szín, vagy ha az már foglalt, az első szabad.
  color(want, but) {
    const used = new Set(this.members.filter((m) => m !== but).map((m) => m.color));
    if (!used.has(want)) return want;
    let color = 0;
    while (used.has(color)) color++;
    return color;
  }

  add(ws, name, look) {
    if (this.members.length >= MAX_PLAYERS) return false;
    const [want, hat, beam] = cleanLook(look);
    const m = { id: this.nextId++, name: cleanName(name), color: this.color(want), hat, beam, ws };
    this.members.push(m);
    this.conns.add(ws);
    ws.room = this;
    ws.ids.push(m.id);
    this.host ??= ws;
    this.world?.addPlayer(m.id); // a pálya méretezése a következő újrakezdésig marad
    this.sync();
    return true;
  }

  leave(ws) {
    const played = ws.ids.length > 0;
    this.conns.delete(ws);
    for (const m of this.members) if (m.ws === ws) (this.series || this.world)?.removePlayer(m.id);
    this.members = this.members.filter((m) => m.ws !== ws);
    ws.room = null;
    ws.ids = [];
    if (!this.conns.size) { this.world = this.series = null; this.onEmpty(); return; }
    if (this.host === ws) this.host = this.members[0]?.ws || [...this.conns][0];
    if (this.world && !this.members.length) return this.stop(); // csak nézők maradtak
    if (this.series) return this.members.length < MIN_PLAYERS ? this.stop() : this.sync();
    // Kevesebben maradtak: a fejezetet az új létszámhoz méretezzük, különben megoldhatatlan lehetne.
    if (played && this.world && !this.world.won) this.start(this.level, this.world.section, this.world);
    else this.sync();
  }

  sync() {
    for (const ws of this.conns) {
      if (!ws.open) continue;
      ws.send(JSON.stringify({
        t: 'room', code: this.code, share: Room.shareUrl, level: this.level, custom: this.custom, playing: !!this.world, paused: this.paused,
        host: this.host === ws, mine: ws.ids, role: ws.role, max: MAX_PLAYERS, min: MIN_PLAYERS,
        versus: this.series?.info() || null,
        members: this.members.map(({ id, name, color, hat, beam, ws: c }) => ({ id, name, color, hat, beam, pad: c.role === 'pad', pair: c.pair })),
        viewers: [...this.conns].filter((c) => c.role === 'view').map((c) => ({ name: c.name, me: c === ws })),
      }));
    }
  }

  // from: ugyanennek a pályának az eddigi állása, hogy az idő és a bukások megmaradjanak
  start(level, section = 0, from = null) {
    this.level = level;
    this.paused = '';
    if (level !== CUSTOM) this.custom = null;
    this.winTicks = 0;
    this.world = new World(this.custom ? toLevel(decode(this.custom)) : level, this.members.map((m) => m.id), { section });
    if (from) Object.assign(this.world, { time: from.time, falls: from.falls });
    this.sync();
  }

  startVersus(mode) {
    Object.assign(this, { paused: '', custom: null, level: 0 });
    this.series = new Series(mode, this.members.map((m) => m.id));
    this.world = this.series.world;
    this.sync();
  }

  stop(finished = false) {
    this.world = this.series = null;
    this.paused = '';
    this.level = 0;
    this.custom = null;
    this.sync();
    if (finished) this.broadcast({ t: 'finished' });
  }

  step() {
    if (!this.world) return;
    this.tick++; // szünetben is jár, hogy a képek időzítése ne csússzon el
    if (this.paused) return;
    const after = this.series ? this.series.step() : this.world.step();
    for (const e of this.world.events) this.sounds.add(e);
    if (after === 'end') return this.stop();
    if (after === 'next') { this.world = this.series.next(this.members.map((m) => m.id)); this.sync(); }
    if (this.world.won && ++this.winTicks >= WIN_TICKS) {
      if (this.custom) return this.stop();
      if (this.level + 1 < LEVELS.length) this.start(this.level + 1);
      else return this.stop(true);
    }
    if (this.tick % 2 === 0) {
      this.broadcast({ t: 's', k: this.tick, n: this.series ? this.series.n : this.level, ev: [...this.sounds], ...(this.series || this.world).snapshot() });
      this.sounds.clear();
    }
  }
}

const handlers = {
  create(ws, m, hub) {
    if (ws.room) return;
    const room = hub.create();
    if (!room) return fail(ws, 'Most minden szoba foglalt. Próbáld később.');
    room.enter(ws, m);
  },
  join(ws, m, hub) {
    if (ws.room) return;
    const room = hub.find(String(m.code || '').toUpperCase());
    if (!room) return fail(ws, 'Nincs ilyen kódú szoba. Ellenőrizd a kódot.');
    if (!room.enter(ws, m)) fail(ws, ws.role === 'view' ? 'Több néző már nem fér a szobába.' : `Ez a szoba megtelt (${MAX_PLAYERS} játékos).`);
  },
  // Második játékos ugyanazon a billentyűzeten.
  second(ws, m) {
    if (!ws.room || ws.ids.length !== 1 || ws.role !== 'play') return;
    if (!ws.room.add(ws, m.name, m.look)) fail(ws, 'Megtelt a szoba.');
  },
  role(ws, m) {
    if (ws.room && !ws.room.world && !ws.room.setRole(ws, m.role, m.pair)) fail(ws, 'Ehhez most nincs hely a szobában.');
  },
  input(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (id && Number.isInteger(m.b)) (ws.room?.series || ws.room?.world)?.setInput(id, m.b);
  },
  respawn(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    const world = ws.room?.world;
    if (!id || !world || world.won || ws.room.paused) return;
    world.falls++;
    world.respawn(id);
  },
  flare(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0];
    if (!id || !ws.room?.world || Date.now() - (ws.lastFlare || 0) < 300) return;
    if (ws.room.paused || ws.room.world.flare(id) === false) return;
    ws.lastFlare = Date.now();
    ws.room.broadcast({ t: 'flare', id });
  },
  emote(ws, m) {
    const id = ws.ids[m.s === 1 ? 1 : 0], now = Date.now();
    if (!id || !Number.isInteger(m.e) || m.e < 0 || m.e >= EMOTE_COUNT) return;
    ws.lastEmote ??= {};
    if (now - (ws.lastEmote[id] || 0) < EMOTE_MS) return;
    ws.lastEmote[id] = now;
    ws.room.broadcast({ t: 'emote', id, e: m.e });
  },
  look(ws, m) {
    const p = ws.room?.members.find((o) => o.id === ws.ids[m.s === 1 ? 1 : 0]);
    if (m.s !== 1) ws.look = cleanLook(m.look);
    if (!p) return;
    const [want, hat, beam] = cleanLook(m.look), used = ws.room.members.some((o) => o !== p && o.color === want);
    Object.assign(p, { color: used ? p.color : want, hat, beam });
    ws.room.sync();
  },
  // Bármelyik játékos (vagy a házigazda) megállíthatja és folytathatja.
  pause(ws, m) {
    const room = ws.room;
    if (!room?.world || (!ws.ids.length && room.host !== ws) || !!m.on === !!room.paused) return;
    room.paused = m.on ? ws.name : '';
    room.sync();
  },
  start(ws, m) {
    const room = ws.room;
    if (!room || room.host !== ws || room.world) return;
    if (room.members.length < MIN_PLAYERS) return fail(ws, 'Legalább ketten kelletek hozzá.');
    if (m.versus !== undefined) { if (isGame(m.versus)) room.startVersus(m.versus); return; }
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
    if (room?.host !== ws || !room.world || room.world.won || room.series) return;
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
