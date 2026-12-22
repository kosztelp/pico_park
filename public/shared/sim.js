// Determinisztikus játékszimuláció, hálózat és DOM nélkül. 60 lépés/mp.
import { LEVELS, buildLevel } from './levels.js';

export const T = 32;
export const TICK_MS = 1000 / 60;
export const PW = 26;
export const PH = 30;
export const LIGHT_R = 160;
export const LEFT = 1, RIGHT = 2, JUMP = 4;

const GRAV = 0.55, JUMP_V = 9.6, WALK = 3.4, ACC = 0.55, MAX_FALL = 12;
const PUSH_V = 1.6, LIFT_V = 2, CRUMBLE = 40, REGROW = 130, CELL = 8 * T,
  WIND = 4.8, SHY_R = 140, HEAVY_JUMP = 6.8, EPS = 0.01;

export const hit = (a, b) =>
  a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
const rect = ([x, y, w, h], kind) => ({ kind, x: x * T, y: y * T, w: w * T, h: h * T });

export class World {
  // level: sorszám vagy {name, sections}; size: ekkora csapatra méretezi; section: innen indul
  constructor(level, playerIds, { size = playerIds.length, section = 0 } = {}) {
    const L = buildLevel(typeof level === 'number' ? LEVELS[level] : level, size);
    this.L = L;
    this.size = size;
    this.section = section;
    this.width = L.w * T;
    this.height = 22 * T;
    this.solids = [...L.solids, ...L.hidden].map((s) => rect(s, 'solid'));
    this.winds = L.winds.map(([x, w]) => ({ x: x * T, w: w * T }));
    this.seqs = L.seqs.map((q) => ({ ...q, progress: 0, timer: 0, done: false }));
    this.solids.push(
      { kind: 'solid', x: -T, y: -2000, w: T, h: 4000 },
      { kind: 'solid', x: this.width, y: -2000, w: T, h: 4000 });
    // Hosszú pályán csak a közeli talajjal ütköztetünk.
    this.cells = Array.from({ length: Math.ceil(this.width / CELL) + 1 }, (_, i) =>
      this.solids.filter((o) => o.x < (i + 1.5) * CELL && o.x + o.w > (i - 0.5) * CELL));
    this.water = L.water.map((s) => rect(s, 'water'));
    this.thorns = L.thorns.map((s) => rect(s, 'thorns'));
    this.gates = L.gates.map((g) => ({ ...rect([g.x, g.y, g.w, g.h], 'gate'), on: g.on, sec: g.sec, open: g.sec < section }));
    this.plates = L.plates.map((p) => ({ ...p, x: p.x * T, y: p.y * T, w: p.w * T, count: 0, active: false }));
    this.blocks = L.blocks.map((b) => ({
      ...rect([b.x, b.y, b.w, b.h], 'block'), need: b.need, sec: b.sec, gone: false, vy: 0, count: 0, sx: b.x * T, sy: b.y * T,
    }));
    this.lights = L.lights.map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: false }));
    this.shy = L.shy.map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: true }));
    this.crumbles = L.crumbles.map(([x, y, w]) => ({ ...rect([x, y, w, 0.5], 'crumble'), timer: 0, lit: true }));
    this.thin = [...this.lights, ...this.shy, ...this.crumbles]; // csak felülről tartanak meg
    this.lifts = L.lifts.map((l) => ({
      ...rect([l.x, l.y, l.w, 1], 'lift'), need: l.need, on: l.on, from: l.y * T, to: l.to * T, load: 0,
    }));
    this.embers = L.embers.map(({ x, y, sec, heavy }) => ({
      heavy: !!heavy,
      x: x * T, y: y * T, hx: x * T, hy: y * T, sec, by: null, done: sec < section,
    }));
    this.enter(section);
    this.won = false;
    this.events = []; // hangokhoz: 'jump' | 'ember' | 'lit' | 'splash' | 'win'
    this.players = [];
    playerIds.forEach((id) => this.addPlayer(id));
  }

  // Belépés egy fejezetbe: innentől itt éled újra mindenki.
  enter(i) {
    this.section = i;
    // A kész fejezetek ládái eltűnnek, hogy ne lehessen őket áttolni a következőbe.
    for (const b of this.blocks) if (b.sec < i) Object.assign(b, { gone: true, y: -9999 });
    this.beacon = { x: this.L.sections[i].beacon * T, y: 16 * T, w: 4 * T, h: 3 * T, inside: 0 };
    this.beacon.lit = this.embers.every((e) => e.sec !== i || e.done);
  }

  // Akik lenyomhatnak egy lapot.
  bodies() { return this.players; }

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
    const sx = this.L.sections[this.section].x + 1;
    Object.assign(p, { x: sx * T + (slot % 6) * 30, y: 19 * T - PH, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0 });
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
    yield* this.cells[Math.max(0, Math.min(this.cells.length - 1, Math.floor((b.x + b.w / 2) / CELL)))];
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
    // up: fejjel lefelé jár (csak az egyszemélyes módban)
    let to = b.y + dy, support = null, bumped = false;
    for (const o of this.obstacles(b)) {
      if (hit(b, o)) continue;
      if (hit({ x: b.x, y: to, w: b.w, h: b.h }, o)) {
        to = dy > 0 ? o.y - b.h : o.y + o.h;
        if (dy > 0 === !b.up) support = o; else bumped = true;
      }
    }
    if (support && !b.up && b.kind === 'player') {
      // Ha félig a talajon, félig a liften áll, a liften állónak számít.
      support = this.lifts.find((l) => l.y === support.y && b.x < l.x + l.w && b.x + b.w > l.x) || support;
    }
    if (dy > 0 && !b.up && b.kind === 'player') {
      for (const l of this.thin) {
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
    if (!this.players.length) return;
    if (this.won) { // a levegőben lévők még leérnek, de irányítani már nem lehet
      for (const p of this.players) Object.assign(p, { input: 0, up: false });
      this.stepPlayers();
      return;
    }
    this.stepPlates();
    this.stepLights();
    this.stepCrumbles();
    this.stepLifts();
    this.stepBlocks();
    this.stepPlayers();
    this.stepGoal();
  }

  active(ids) {
    return this.plates.some((p) => p.active && ids.includes(p.id)) || this.seqs.some((q) => q.done && ids.includes(q.id));
  }

  // Egy lapra való érkezés: jó volt-e a sorrendben?
  hitPlate(id) {
    for (const q of this.seqs) {
      const i = q.plates.indexOf(id);
      if (i < 0 || q.done) continue;
      if (q.order[q.progress] === i) q.progress++;
      else {
        if (q.progress) this.events.push('wrong');
        q.progress = q.order[0] === i ? 1 : 0;
      }
      q.timer = 0;
      if (q.progress) this.events.push(i % 2 ? 'drum2' : 'drum1');
      if (q.progress === q.order.length) { q.done = true; this.events.push('ember'); }
    }
  }

  // Szél ellen csak az előttünk lévő láda véd.
  windy(p) {
    const c = p.x + PW / 2;
    return this.winds.some((w) => c > w.x && c < w.x + w.w) &&
      !this.blocks.some((b) => b.x >= p.x + PW - 4 && b.x - p.x < 8 * T && p.y + PH > b.y + 4 && p.y < b.y + b.h);
  }

  stepPlates() {
    for (const q of this.seqs) {
      if (!q.done && q.window && q.progress && ++q.timer > q.window) { q.progress = 0; this.events.push('wrong'); }
    }
    for (const pl of this.plates) {
      const on = (b) => b.x + b.w / 2 >= pl.x && b.x + b.w / 2 <= pl.x + pl.w && Math.abs((pl.up ? b.y : b.y + b.h) - pl.y) < 4;
      const direct = this.bodies().filter(on);
      if (direct.length && !pl.down) this.hitPlate(pl.id);
      pl.down = direct.length > 0;
      pl.count = this.bodies().filter((p) => direct.includes(p) || direct.some((d) => this.restsOn(p, d))).length;
      const heavy = this.blocks.some(on);
      pl.active = (pl.latch && pl.active) || heavy || pl.count >= this.need(pl.need);
    }
    for (const g of this.gates) {
      const want = g.on ? this.active(g.on) : g.sec < this.section;
      // Nem csukódik rá senkire.
      g.open = want || (g.open && [...this.players, ...this.blocks].some((b) => hit(b, g)));
    }
  }

  stepLights() {
    for (const l of this.lights) {
      const cx = l.x + l.w / 2;
      const near = this.bodies().filter((p) => Math.hypot(p.x + PW / 2 - cx, p.y + PH / 2 - l.y) < LIGHT_R).length;
      l.lit = near >= this.need(2);
    }
    for (const l of this.shy) {
      const cx = l.x + l.w / 2;
      l.lit = this.players.filter((p) => Math.hypot(p.x + PW / 2 - cx, p.y + PH / 2 - l.y) < SHY_R).length < 2;
    }
  }

  stepCrumbles() {
    for (const c of this.crumbles) {
      if (c.timer || this.players.some((p) => p.support === c)) c.timer++;
      c.lit = c.timer < CRUMBLE;
      if (c.timer >= REGROW) { c.timer = 0; c.lit = true; }
    }
  }

  stepLifts() {
    for (const l of this.lifts) {
      const riders = this.players.filter((p) => this.restsOn(p, l));
      l.load = riders.length;
      // Elindulás után addig nem süllyed vissza, amíg van rajta valaki.
      const go = l.on ? this.active(l.on) : l.load >= this.need(l.need) || (l.y < l.from && l.load > 0);
      const target = go ? l.to : l.from;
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
      if (b.gone) continue;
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
      const target = dir * WALK - (this.windy(p) ? WIND : 0);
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
      const s = p.up ? -1 : 1; // merre húz a gravitáció
      p.vy = s * Math.min(MAX_FALL, p.vy * s + GRAV);
      if (p.buffer && p.coyote) {
        p.vy = -s * (this.embers.some((e) => e.heavy && e.by === p.id) ? HEAVY_JUMP : JUMP_V);
        p.buffer = p.coyote = 0;
        this.events.push('jump');
      } else if (!(p.input & JUMP) && p.vy * s < -4) {
        p.vy = -4 * s; // rövid gombnyomás: kis ugrás
      }
      p.support = this.moveY(p, p.vy);
      p.prev = p.input;
    }
    this.players.forEach((p, i) => {
      if (p.y > this.height + 60 || (p.up && p.y < -200) || this.water.some((w) => hit(p, w)) || this.thorns.some((w) => hit(p, w))) {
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
        if (e.sec === this.section && hit(carrier, this.beacon)) {
          e.done = true;
          e.by = null;
          this.events.push('ember');
        }
        continue;
      }
      for (const p of this.players) {
        if (!this.manyEmbers && this.embers.some((o) => o.by === p.id)) continue; // egyszerre egy parázs
        if (Math.hypot(p.x + PW / 2 - e.x, p.y + PH / 2 - e.y) < 28) {
          e.by = p.id;
          this.events.push('ember');
          break;
        }
      }
    }
    const b = this.beacon;
    if (!b.lit && this.embers.every((e) => e.sec !== this.section || e.done)) { b.lit = true; this.events.push('lit'); }
    b.inside = this.players.filter((p) => hit(p, b)).length;
    if (b.lit && b.inside === this.players.length) {
      if (this.section + 1 < this.L.sections.length) {
        this.enter(this.section + 1);
        this.events.push('section');
      } else { this.won = true; this.events.push('win'); }
    }
  }

  snapshot() {
    const r = (v) => Math.round(v * 10) / 10;
    return {
      p: this.players.map((p) => [p.id, r(p.x), r(p.y), p.face, p.support ? 1 : 0, Math.abs(p.vx) > 0.4 ? 1 : 0]),
      b: this.blocks.map((b) => [r(b.x), r(b.y), b.count, this.need(b.need)]),
      l: this.lifts.map((l) => [r(l.y), l.load, l.on ? 0 : this.need(l.need)]),
      g: this.gates.map((g) => (g.open ? 1 : 0)).join(''),
      pl: this.plates.map((p) => (p.active ? 1 : 0)).join(''),
      lt: this.lights.map((l) => (l.lit ? 1 : 0)).join(''),
      sh: this.shy.map((l) => (l.lit ? 1 : 0)).join(''),
      q: this.seqs.map((q) => (q.done ? q.order.length : q.progress)),
      // 0 = ép, 1 = remeg, 2 = leomlott
      cr: this.crumbles.map((c) => (c.lit ? (c.timer ? 1 : 0) : 2)).join(''),
      c: this.section,
      z: this.size,
      e: this.embers.map((e) => [r(e.x), r(e.y), e.done ? 1 : 0, e.by ?? 0]),
      bc: [this.beacon.lit ? 1 : 0, this.beacon.inside],
      w: this.won ? 1 : 0,
    };
  }
}
