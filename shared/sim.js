// Determinisztikus játékszimuláció, hálózat és DOM nélkül. 60 lépés/mp.
import { LEVELS } from './levels.js';

export const T = 32;
export const TICK_MS = 1000 / 60;
export const PW = 26;
export const PH = 30;
export const LIGHT_R = 140;
export const LEFT = 1, RIGHT = 2, JUMP = 4;

const GRAV = 0.55, JUMP_V = 10.2, WALK = 3.4, ACC = 0.55, MAX_FALL = 12;
const PUSH_V = 1.6, LIFT_V = 1.6, EPS = 0.01;

const hit = (a, b) =>
  a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
const rect = ([x, y, w, h], kind) => ({ kind, x: x * T, y: y * T, w: w * T, h: h * T });

export class World {
  constructor(levelIndex, playerIds) {
    const L = LEVELS[levelIndex];
    this.L = L;
    this.width = L.w * T;
    this.height = 22 * T;
    this.solids = L.solids.map((s) => rect(s, 'solid'));
    this.solids.push(
      { kind: 'solid', x: -T, y: -2000, w: T, h: 4000 },
      { kind: 'solid', x: this.width, y: -2000, w: T, h: 4000 });
    this.water = (L.water || []).map((s) => rect(s, 'water'));
    this.gates = (L.gates || []).map((g) => ({ ...rect([g.x, g.y, g.w, g.h], 'gate'), on: g.on, open: false }));
    this.plates = (L.plates || []).map((p) => ({ ...p, x: p.x * T, y: p.y * T, w: p.w * T, count: 0, active: false }));
    this.blocks = (L.blocks || []).map((b) => ({
      ...rect([b.x, b.y, b.w, b.h], 'block'), need: b.need, vy: 0, count: 0, sx: b.x * T, sy: b.y * T,
    }));
    this.lights = (L.lights || []).map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: false }));
    this.lifts = (L.lifts || []).map((l) => ({
      ...rect([l.x, l.y, l.w, 1], 'lift'), need: l.need, from: l.y * T, to: l.to * T, load: 0,
    }));
    this.embers = L.embers.map(([x, y]) => ({ x: x * T, y: y * T, hx: x * T, hy: y * T, by: null, done: false }));
    const [bx, by] = L.beacon;
    this.beacon = { x: bx * T, y: (by - 3) * T, w: 4 * T, h: 3 * T, lit: false, inside: 0 };
    this.won = false;
    this.events = []; // hangokhoz: 'jump' | 'ember' | 'lit' | 'splash' | 'win'
    this.players = [];
    playerIds.forEach((id) => this.addPlayer(id));
  }

  need(v) { return v === 'all' ? this.players.length : Math.min(v, this.players.length); }

  addPlayer(id) {
    const p = { kind: 'player', id, w: PW, h: PH, face: 1, input: 0, prev: 0 };
    this.players.push(p);
    this.spawn(p, this.players.length - 1);
  }

  removePlayer(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    this.dropEmber(p);
    this.players = this.players.filter((q) => q !== p);
    for (const q of this.players) if (q.support === p) q.support = null;
  }

  spawn(p, slot) {
    const [sx, sy] = this.L.spawn;
    Object.assign(p, { x: sx * T + (slot % 6) * 30, y: sy * T - PH, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0 });
  }

  respawn(id) {
    const i = this.players.findIndex((q) => q.id === id);
    if (i < 0 || this.won) return;
    this.dropEmber(this.players[i]);
    this.spawn(this.players[i], i);
  }

  dropEmber(p) {
    for (const e of this.embers) if (e.by === p.id) Object.assign(e, { by: null, x: e.hx, y: e.hy });
  }

  setInput(id, bits) {
    const p = this.players.find((q) => q.id === id);
    if (p) p.input = bits & 7;
  }

  // Végső soron ezen a testen áll-e a játékos (akár mások fején keresztül)?
  restsOn(p, body) {
    let s = p.support;
    for (let i = 0; s && i < 10; i++) {
      if (s === body) return true;
      s = s.support;
    }
    return false;
  }

  safe(p) { return this.beacon.lit && hit(p, this.beacon); }

  // Azok a testek, amelyekbe `b` beleütközhet.
  *obstacles(b) {
    yield* this.solids;
    for (const g of this.gates) if (!g.open) yield g;
    for (const o of this.blocks) if (o !== b) yield o;
    yield* this.lifts;
    for (const p of this.players) {
      // A kigyúlt toronynál már nem akadályozzuk egymást, különben nem férnénk be.
      if (p !== b && !(b.kind === 'player' && (this.safe(p) || this.safe(b)))) yield p;
    }
  }

  moveX(b, dx) {
    if (!dx) return;
    const from = b.x;
    let to = from + dx;
    for (const o of this.obstacles(b)) {
      if (hit(b, o)) continue; // már átfedésben vannak: engedjük szétválni
      if (hit({ x: to, y: b.y, w: b.w, h: b.h }, o)) to = dx > 0 ? o.x - b.w : o.x + o.w;
    }
    b.x = to;
    const moved = to - from;
    if (moved) for (const r of this.players) if (r.support === b) this.moveX(r, moved);
  }

  moveY(b, dy) {
    let to = b.y + dy, support = null, bumped = false;
    for (const o of this.obstacles(b)) {
      if (hit(b, o)) continue;
      if (hit({ x: b.x, y: to, w: b.w, h: b.h }, o)) {
        if (dy > 0) { to = o.y - b.h; support = o; }
        else { to = o.y + o.h; bumped = true; }
      }
    }
    if (support && b.kind === 'player') {
      // Ha félig a talajon, félig a liften áll, a liften állónak számít.
      support = this.lifts.find((l) => l.y === support.y && b.x < l.x + l.w && b.x + b.w > l.x) || support;
    }
    if (dy > 0 && b.kind === 'player') {
      for (const l of this.lights) { // csak felülről tart
        if (l.lit && b.x < l.x + l.w && b.x + b.w > l.x && b.y + b.h <= l.y + EPS && to + b.h > l.y) {
          to = l.y - b.h; support = l;
        }
      }
    }
    b.y = to;
    if (support || bumped) b.vy = 0;
    return support;
  }

  step() {
    this.events.length = 0;
    if (this.won || !this.players.length) return;
    this.stepPlates();
    this.stepLights();
    this.stepLifts();
    this.stepBlocks();
    this.stepPlayers();
    this.stepGoal();
  }

  stepPlates() {
    for (const pl of this.plates) {
      const on = (b) => b.x + b.w / 2 >= pl.x && b.x + b.w / 2 <= pl.x + pl.w && Math.abs(b.y + b.h - pl.y) < 4;
      const direct = this.players.filter(on);
      pl.count = this.players.filter((p) => direct.includes(p) || direct.some((d) => this.restsOn(p, d))).length;
      const heavy = this.blocks.some(on);
      pl.active = (pl.latch && pl.active) || heavy || pl.count >= this.need(pl.need);
    }
    for (const g of this.gates) {
      const want = this.plates.some((p) => p.active && g.on.includes(p.id));
      // Nem csukódik rá senkire.
      g.open = want || (g.open && [...this.players, ...this.blocks].some((b) => hit(b, g)));
    }
  }

  stepLights() {
    for (const l of this.lights) {
      const cx = l.x + l.w / 2;
      const near = this.players.filter((p) => Math.hypot(p.x + PW / 2 - cx, p.y + PH / 2 - l.y) < LIGHT_R).length;
      l.lit = near >= this.need(2);
    }
  }

  stepLifts() {
    for (const l of this.lifts) {
      const riders = this.players.filter((p) => this.restsOn(p, l));
      l.load = riders.length;
      const target = l.load >= this.need(l.need) ? l.to : l.from;
      const dy = Math.max(-LIFT_V, Math.min(LIFT_V, target - l.y));
      if (!dy) continue;
      l.y += dy;
      const others = this.players.filter((p) => !riders.includes(p) && hit(p, l));
      if (dy > 0 && others.length) { l.y -= dy; continue; } // van alatta valaki
      for (const p of others) if (p.y + PH < l.y + 14) { p.y = l.y - PH; p.vy = 0; }
      for (const p of riders) {
        const next = { x: p.x, y: p.y + dy, w: PW, h: PH };
        if (dy < 0 || !this.solids.some((s) => hit(next, s))) p.y += dy; // a peremen állót nem húzza a falba
      }
    }
  }

  stepBlocks() {
    for (const b of this.blocks) {
      b.count = 0;
      for (const dir of [1, -1]) {
        const key = dir > 0 ? RIGHT : LEFT;
        const pushers = new Set();
        const touches = (p, o) =>
          p.y < o.y + o.h - 2 && p.y + p.h > o.y + 2 &&
          Math.abs(dir > 0 ? o.x - (p.x + p.w) : p.x - (o.x + o.w)) < 3;
        let grew = true;
        while (grew) { // láncban, egymás mögül is lehet tolni
          grew = false;
          for (const p of this.players) {
            if ((p.input & 3) !== key || pushers.has(p)) continue;
            if (touches(p, b) || [...pushers].some((q) => touches(p, q))) { pushers.add(p); grew = true; }
          }
        }
        b.count = Math.max(b.count, pushers.size);
        if (pushers.size && pushers.size >= this.need(b.need)) this.moveX(b, dir * PUSH_V);
      }
      b.vy = Math.min(MAX_FALL, b.vy + GRAV);
      this.moveY(b, b.vy);
      if (this.water.some((w) => hit(b, w))) Object.assign(b, { x: b.sx, y: b.sy, vy: 0 });
    }
  }

  stepPlayers() {
    const dirOf = (p) => ((p.input & RIGHT) ? 1 : 0) - ((p.input & LEFT) ? 1 : 0);
    // Vízszintesen az megy előbb, aki a haladási irányban elöl van.
    const byX = [...this.players].sort((a, b) => {
      const d = dirOf(a) || dirOf(b);
      return d >= 0 ? b.x - a.x : a.x - b.x;
    });
    for (const p of byX) {
      const dir = dirOf(p);
      if (dir) p.face = dir;
      const target = dir * WALK;
      p.vx += Math.max(-ACC, Math.min(ACC, target - p.vx));
      const before = p.x;
      this.moveX(p, p.vx);
      if (Math.abs(p.x - before) < Math.abs(p.vx) - 0.5) p.vx = p.x - before;
    }
    // Függőlegesen alulról felfelé, hogy a torony alja mozduljon előbb.
    for (const p of [...this.players].sort((a, b) => b.y - a.y)) {
      const pressed = (p.input & JUMP) && !(p.prev & JUMP);
      p.buffer = pressed ? 6 : Math.max(0, p.buffer - 1);
      p.coyote = p.support ? 5 : Math.max(0, p.coyote - 1);
      p.vy = Math.min(MAX_FALL, p.vy + GRAV);
      if (p.buffer && p.coyote) {
        p.vy = -JUMP_V;
        p.buffer = p.coyote = 0;
        this.events.push('jump');
      } else if (!(p.input & JUMP) && p.vy < -4) {
        p.vy = -4; // rövid gombnyomás: kis ugrás
      }
      p.support = this.moveY(p, p.vy);
      p.prev = p.input;
    }
    this.players.forEach((p, i) => {
      if (p.y > this.height + 60 || this.water.some((w) => hit(p, w))) {
        this.events.push('splash');
        this.dropEmber(p);
        this.spawn(p, i);
      }
    });
  }

  stepGoal() {
    for (const e of this.embers) {
      if (e.done) continue;
      const carrier = this.players.find((p) => p.id === e.by);
      if (carrier) {
        e.x = carrier.x + PW / 2;
        e.y = carrier.y - 12;
        if (hit(carrier, this.beacon)) {
          e.done = true;
          e.by = null;
          this.events.push('ember');
        }
        continue;
      }
      for (const p of this.players) {
        if (this.embers.some((o) => o.by === p.id)) continue; // egyszerre egy parázs
        if (Math.hypot(p.x + PW / 2 - e.x, p.y + PH / 2 - e.y) < 28) {
          e.by = p.id;
          this.events.push('ember');
          break;
        }
      }
    }
    const b = this.beacon;
    if (!b.lit && this.embers.every((e) => e.done)) { b.lit = true; this.events.push('lit'); }
    b.inside = this.players.filter((p) => hit(p, b)).length;
    if (b.lit && b.inside === this.players.length) { this.won = true; this.events.push('win'); }
  }

  snapshot() {
    const r = (v) => Math.round(v * 10) / 10;
    return {
      p: this.players.map((p) => [p.id, r(p.x), r(p.y), p.face, p.support ? 1 : 0, Math.abs(p.vx) > 0.4 ? 1 : 0]),
      b: this.blocks.map((b) => [r(b.x), r(b.y), b.count, this.need(b.need)]),
      l: this.lifts.map((l) => [r(l.y), l.load, this.need(l.need)]),
      g: this.gates.map((g) => (g.open ? 1 : 0)),
      pl: this.plates.map((p) => (p.active ? 1 : 0)),
      lt: this.lights.map((l) => (l.lit ? 1 : 0)),
      e: this.embers.map((e) => [r(e.x), r(e.y), e.done ? 1 : 0, e.by ?? 0]),
      bc: [this.beacon.lit ? 1 : 0, this.beacon.inside],
      w: this.won ? 1 : 0,
    };
  }
}
