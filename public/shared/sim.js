// Determinisztikus játékszimuláció, hálózat és DOM nélkül. 60 lépés/mp.
import { LEVELS, buildLevel } from './levels.js';

export const T = 32;
export const TICK_MS = 1000 / 60;
export const PW = 26;
export const PH = 30;
export const LIGHT_R = 160;
export const LEFT = 1, RIGHT = 2, JUMP = 4;

export const TURN_R = 3.6 * T; // ilyen messziről fordítható el egy tükör
const GRAV = 0.55, JUMP_V = 9.6, WALK = 3.4, ACC = 0.55, MAX_FALL = 12;
const PUSH_V = 1.6, LIFT_V = 2, CRUMBLE = 40, REGROW = 130, CELL = 8 * T,
  WIND = 4.8, SHY_R = 140, HEAVY_JUMP = 6.8, EPS = 0.01, ICE_ACC = 0.07, SEESAW_V = 17, SMALL_JUMP = 7, SWING = 5;
const WINCH = 2.8, BUBBLE_V = 1.7, IMP_V = 3.6, IMP_R = 3.8 * T, MOTH_R = 1.2 * T;
export const SMALL = 0.5; // ekkorára zsugorodik, aki összemegy

export const hit = (a, b) =>
  a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
// Oda-vissza járó dolgok helye (movers, saws); a végeken lassít.
const place = (m) => {
  const a = (m.t / m.period + m.phase) * 2 * Math.PI;
  if (m.ring) return [m.bx + m.ring * T * Math.cos(a), m.by + m.ring * T * Math.sin(a)]; // óriáskerék
  const k = (1 - Math.cos(a)) / 2;
  return [m.bx + m.dx * k, m.by + m.dy * k];
};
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
      ...rect([b.x, b.y, b.w, b.h], 'block'), need: b.need, statue: !!b.statue, sec: b.sec, gone: false, vy: 0, count: 0, sx: b.x * T, sy: b.y * T,
    }));
    this.lights = L.lights.map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: false }));
    this.shy = L.shy.map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: true }));
    this.crumbles = L.crumbles.map(([x, y, w]) => ({ ...rect([x, y, w, 0.5], 'crumble'), timer: 0, lit: true }));
    this.stones = L.stones.map(([x, y, w, team]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: true, team }));
    this.webs = L.webs.map(([x, y, w]) => ({ ...rect([x, y, w, 0.2], 'light'), lit: true, web: true }));
    const mover = (m, kind) => {
      const o = { ...m, kind, bx: m.x * T, by: m.y * T, dx: (m.dx || 0) * T, dy: (m.dy || 0) * T, phase: m.phase || 0, t: 0, frozen: false, lit: true };
      if (kind === 'mover') Object.assign(o, { w: m.w * T, h: T / 2 }); else o.r = m.r * T;
      [o.x, o.y] = place(o);
      return o;
    };
    this.movers = L.movers.map((m) => mover(m, 'mover'));
    this.saws = L.saws.map((m) => mover(m, 'saw'));
    this.moving = [...this.movers, ...this.saws];
    const own = (list, f) => list.map((o) => ({ ...o, ...f(o), x: o.x * T, y: o.y * T }));
    this.beams = own(L.beams, () => ({}));
    this.mirrors = own(L.mirrors, () => ({}));
    this.eyes = own(L.eyes, () => ({ lit: false, active: false }));
    this.rays = [];
    this.guns = own(L.guns, (o) => ({ t: 0, angle: o.a, by: null }));
    this.bubbles = own(L.bubbles, (o) => ({ bx: o.x * T, base: o.y * T, to: o.to * T, t: o.phase || 0, up: false, by: null }));
    this.imps = own(L.imps, (o) => ({ kind: 'imp', w: 22, h: 20, hx: o.x * T, hy: o.y * T, vx: 0, vy: 0, scare: 0, from: 0, caught: false }));
    this.crystals = own(L.crystals, () => ({ lit: false }));
    this.moth = null;
    this.flood = null;
    this.planks = L.planks.map(([x, y, w]) => ({ ...rect([x, y, w, 0.3], 'light'), lit: true }));
    // Csak felülről tartanak meg.
    this.baseThin = [...this.planks, ...this.lights, ...this.shy, ...this.crumbles, ...this.stones, ...this.webs, ...this.movers];
    this.thin = this.baseThin;
    this.flips = L.flips.map(([x, y, w, h, c]) => ({ ...rect([x, y, w, h], 'solid'), c }));
    this.phase = 0;
    this.curtains = L.curtains.map(([x, y, w, h, team]) => ({ ...rect([x, y, w, h], 'solid'), team }));
    this.pads = L.pads.map((p) => ({ ...p, x: p.x * T, y: p.y * T, w: p.w * T }));
    this.belts = L.belts.map(([x, y, w, v]) => ({ x: x * T, y: y * T, w: w * T, v }));
    this.ice = L.ice.map(([x, y, w]) => ({ x: x * T, y: y * T, w: w * T }));
    this.fans = L.fans.map(([x, y, w, h]) => rect([x, y, w, h], 'fan'));
    this.portals = L.portals.map((p) => ({ ...rect([p.x, p.y, 1, 2], 'portal'), to: [p.to[0] * T, p.to[1] * T], on: p.on, open: !p.on }));
    this.seesaws = L.seesaws.map(([x, y, w]) => ({ x: x * T, y: y * T, w: w * T, tilt: 0 }));
    this.chase = null;
    this.lifts = L.lifts.map((l) => ({
      ...rect([l.x, l.y, l.w, 1], 'lift'), need: l.need, on: l.on, pan: l.pan, down: (l.down || 0) * T, from: l.y * T, to: l.to * T, load: 0, last: 0,
    }));
    this.embers = L.embers.map(({ x, y, sec, heavy }) => ({
      heavy: !!heavy,
      x: x * T, y: y * T, hx: x * T, hy: y * T, sec, by: null, done: sec < section,
    }));
    this.enter(section);
    this.won = false;
    this.time = 0; // lépésben
    this.falls = 0; // hányszor estek el
    this.events = []; // hangokhoz: 'jump' | 'ember' | 'lit' | 'splash' | 'win'
    this.players = [];
    playerIds.forEach((id) => this.addPlayer(id));
  }

  // Belépés egy fejezetbe: innentől itt éled újra mindenki.
  enter(i) {
    this.section = i;
    this.chase = null;
    this.flood = null;
    const { x, beacon } = this.L.sections[i], here = (list) => list.filter((o) => o.sec === i);
    this.near = { // ami az éppen játszott fejezethez tartozik
      beams: here(this.beams), mirrors: here(this.mirrors), eyes: here(this.eyes), guns: here(this.guns), bubbles: here(this.bubbles),
      imps: here(this.imps), crystals: here(this.crystals), walls: this.solids.filter((o) => o.x + o.w >= (x - 1) * T && o.x <= (beacon + 6) * T),
    };
    this.rays = [];
    for (const p of this.players || []) { this.letGo(p); p.free = false; }
    this.moth = this.near.crystals.length ? { x: (x + beacon) / 2 * T, y: 3 * T, mode: 'alszik', t: 0, lure: null } : null;
    // A kész fejezetek ládái eltűnnek, hogy ne lehessen őket áttolni a következőbe.
    for (const b of this.blocks) if (b.sec < i) Object.assign(b, { gone: true, y: -9999 });
    this.beacon = { x: this.L.sections[i].beacon * T, y: 16 * T, w: 4 * T, h: 3 * T, inside: 0 };
    this.beacon.lit = this.embers.every((e) => e.sec !== i || e.done);
  }

  // Akik lenyomhatnak egy lapot.
  bodies() { return this.players; }

  need(v) { return v === 'all' ? this.players.length : Math.min(v, this.players.length); }

  addPlayer(id) {
    const p = { kind: 'player', id, w: PW, h: PH, face: 1, input: 0, prev: 0, team: this.players.filter((q) => q.team === 0).length > this.players.filter((q) => q.team).length ? 1 : 0 };
    this.players.push(p);
    this.spawn(p, this.players.length - 1);
  }

  removePlayer(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    this.dropEmber(p);
    this.letGo(p);
    this.players = this.players.filter((q) => q !== p);
    for (const q of this.players) if (q.support === p) q.support = null;
    // Mindkét jelből maradjon legalább egy, különben a színes köves fejezetek megoldhatatlanok.
    const last = this.players.at(-1);
    if (this.players.length > 1 && this.players.every((q) => q.team === last.team)) last.team = 1 - last.team;
  }

  spawn(p, slot) {
    this.letGo(p);
    const sx = this.L.sections[this.section].x + 1;
    Object.assign(p, { x: sx * T + (slot % 6) * 30, y: 19 * T - p.h, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0, boost: false, ported: false, fly: false, off: 0, free: false });
  }

  // Kiszáll az ágyúból vagy a buborékból.
  letGo(p) {
    if (p.gun) p.gun.by = null;
    if (p.bub) Object.assign(p.bub, { by: null, up: false, t: 0 });
    p.gun = p.bub = null;
    p.fly = false;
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
    for (const o of this.flips) if (o.c === this.phase) yield o;
    for (const o of this.curtains) if (o.team !== b.team) yield o;
    for (const o of this.blocks) if (o !== b) yield o;
    yield* this.lifts;
    if (b.hang) return; // akit a kötélen felhúznak, elcsúszik a társai közt
    for (const p of this.players) {
      // A kigyúlt toronynál már nem akadályozzuk egymást, különben nem férnénk be.
      if (p !== b && !(b.kind === 'player' && (this.safe(p) || this.safe(b))) && !p.gun && !b.gun) yield p;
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

  // Színes követ csak a saját csapata, pókhálót csak az összement lámpás használhat.
  holds(l, p) { return (l.team === undefined || l.team === p.team) && (!l.web || p.small); }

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
        if (l.lit && this.holds(l, b) && b.x < l.x + l.w && b.x + b.w > l.x && b.y + b.h <= l.y + EPS && to + b.h > l.y) {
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
    if (this.pending) { this.events.push(this.pending); this.pending = null; }
    if (!this.players.length) return;
    if (this.won) { // a levegőben lévők még leérnek, de irányítani már nem lehet
      for (const p of this.players) Object.assign(p, { input: 0, up: false });
      this.stepPlayers();
      return;
    }
    this.time++;
    this.stepBeams();
    this.stepPlates();
    this.stepMoving();
    this.stepLights();
    this.stepCrumbles();
    this.stepLifts();
    this.stepBlocks();
    this.stepPlayers();
    this.stepImps();
    this.stepMoth();
    this.stepFlood();
    this.stepChase();
    this.falls += this.events.filter((e) => e === 'splash').length;
    this.stepGoal();
  }

  active(ids) {
    return this.plates.some((p) => p.active && ids.includes(p.id)) || this.seqs.some((q) => q.done && ids.includes(q.id)) ||
      this.eyes.some((e) => e.active && ids.includes(e.id)) || (this.moth?.mode === 'legyőzve' && ids.includes(`${this.section}:moly`));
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
    const c = p.x + p.w / 2;
    return this.winds.some((w) => c > w.x && c < w.x + w.w) &&
      !this.blocks.some((b) => b.x >= p.x + p.w - 4 && b.x - p.x < 8 * T && p.y + p.h > b.y + 4 && p.y < b.y + b.h);
  }

  stepPlates() {
    for (const q of this.seqs) {
      if (!q.done && q.window && q.progress && ++q.timer > q.window) { q.progress = 0; this.events.push('wrong'); }
    }
    for (const pl of this.plates) {
      if (pl.imp) { this.trap(pl); continue; }
      const on = (b) => b.x + b.w / 2 >= pl.x && b.x + b.w / 2 <= pl.x + pl.w && Math.abs((pl.up ? b.y : b.y + b.h) - pl.y) < 4;
      const direct = this.bodies().filter(on);
      if (direct.length && !pl.down) this.hitPlate(pl.id);
      pl.down = direct.length > 0;
      pl.count = this.bodies().filter((p) => direct.includes(p) || direct.some((d) => this.restsOn(p, d))).length;
      const heavy = this.blocks.some(on);
      pl.active = (pl.latch && pl.active) || heavy || pl.count >= this.need(pl.need);
    }
    for (const g of this.gates) {
      const want = g.all ? g.on.every((id) => this.active([id])) : g.on ? this.active(g.on) : g.sec < this.section;
      // Nem csukódik rá senkire.
      g.open = want || (g.open && [...this.players, ...this.blocks].some((b) => hit(b, g)));
    }
  }

  sectionInfo() { return this.L.sections[this.section]; }

  // Felvillanás: van fejezet, ahol ez világot vált, és van, ahol helyet cserél.
  flare(id) {
    const p = this.players.find((q) => q.id === id), { trick } = this.sectionInfo();
    if (!p || this.won) return;
    if (trick === 'valt') this.flip();
    for (const o of this.imps) if (!o.caught && Math.hypot(o.x - p.x, o.y - p.y) < 7 * T) Object.assign(o, { scare: 40, from: p.x });
    if (this.moth) this.moth.lure = { id, t: 300 };
    if (this.near.guns.length) {
      // A társ lövi ki a benne ülőt; ha nincs, aki kint lenne, saját magát is kilőheti.
      const out = this.players.some((q) => !q.gun);
      for (const o of this.near.guns) if (o.by !== null && (o.by !== id || !out)) this.shoot(o);
    }
    const m = this.near.mirrors.map((o) => [Math.hypot(o.x - p.x - p.w / 2, o.y - p.y - p.h / 2), o]).sort((a, b) => a[0] - b[0])[0];
    if (m && m[0] < TURN_R) { m[1].turn = 1 - m[1].turn; this.pending = 'mirror'; }
    if (trick === 'csere') {
      const q = this.players.filter((o) => o.team !== p.team).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
      if (q) this.swap(p, q);
    }
  }
  flip() { this.phase = 1 - this.phase; this.pending = 'flip'; }
  swap(p, q) {
    for (const o of this.players) if (o.support === p || o.support === q) o.support = null;
    const { x, y } = p;
    Object.assign(p, { x: q.x, y: q.y + q.h - p.h, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0, boost: false });
    Object.assign(q, { x, y: y + p.h - q.h, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0, boost: false });
    this.pending = 'swap';
  }

  // Mozgó pallók (visznek magukkal) és fűrészek.
  stepMoving() {
    for (const m of this.moving) {
      if (m.frozen) continue;
      m.t++;
      const [x, y] = place(m), dx = x - m.x, dy = y - m.y, old = m.y;
      if (m.kind === 'saw') { m.x = x; m.y = y; continue; }
      const riders = this.players.filter((p) => this.restsOn(p, m));
      m.x = x; m.y = y;
      for (const p of riders) {
        const next = { x: p.x, y: p.y + dy, w: p.w, h: p.h };
        if (![...this.obstacles(p)].some((o) => !riders.includes(o) && !hit(p, o) && hit(next, o))) p.y += dy;
        if (p.support === m) this.moveX(p, dx);
      }
      for (const p of this.players) { // alulról felérte
        if (dy < 0 && p.vy >= 0 && !riders.includes(p) && p.x < x + m.w && p.x + p.w > x && p.y + p.h <= old + EPS && p.y + p.h > y) p.y = y - p.h;
      }
    }
  }

  // A sötétség balról jön; akit utolér, az miatt mindenki elölről kezdi a fejezetet.
  stepChase() {
    const s = this.sectionInfo();
    if (!s.chase || this.beacon.lit && this.players.every((p) => hit(p, this.beacon))) return;
    if (!this.chase) {
      if (this.players.some((p) => p.x > (s.x + 6) * T)) this.chase = { x: (s.x - 9) * T };
      return;
    }
    this.chase.x = Math.min(this.chase.x + s.chase, (s.beacon - 2) * T);
    if (!this.players.some((p) => p.x + p.w / 2 < this.chase.x)) return;
    this.chase = null;
    this.events.push('splash');
    for (const p of [...this.players]) this.respawn(p.id);
  }

  stepLights() {
    for (const l of this.lights) {
      const cx = l.x + l.w / 2;
      const near = this.bodies().filter((p) => Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - l.y) < LIGHT_R).length;
      l.lit = near >= this.need(2);
    }
    for (const l of this.shy) {
      const cx = l.x + l.w / 2;
      l.lit = this.players.filter((p) => Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - l.y) < SHY_R).length < 2;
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
      const load = this.players.filter((p) => this.restsOn(p, l)).length;
      if (load > l.load) l.last = this.moves = (this.moves || 0) + 1;
      l.load = load;
    }
    for (const l of this.lifts) {
      const riders = this.players.filter((p) => this.restsOn(p, l));
      // Elindulás után addig nem süllyed vissza, amíg van rajta valaki.
      const go = l.on ? this.active(l.on) : l.load >= this.need(l.need) || (l.y < l.from && l.load > 0);
      const target = l.pan !== undefined ? this.panTarget(l) : go ? l.to : l.from;
      const dy = Math.max(-LIFT_V, Math.min(LIFT_V, target - l.y));
      if (!dy) continue;
      l.y += dy;
      const others = this.players.filter((p) => !riders.includes(p) && hit(p, l));
      if (dy > 0 && others.length) { l.y -= dy; continue; } // van alatta valaki
      for (const p of others) if (p.y + PH < l.y + 14) { p.y = l.y - PH; p.vy = 0; }
      for (const p of riders) {
        const next = { x: p.x, y: p.y + dy, w: PW, h: PH };
        // Aki felfelé menet félig lelóg egy perem alá, azt a lift fölé tolja vissza.
        const edge = dy < 0 && this.solids.find((s) => hit(next, s));
        if (edge) {
          const x = edge.x + EPS >= l.x + l.w ? edge.x - PW : edge.x + edge.w <= l.x + EPS ? edge.x + edge.w : p.x;
          if (!this.solids.some((s) => hit({ ...next, x }, s))) p.x = x;
        }
        if (dy < 0 || !this.solids.some((s) => hit(next, s))) p.y += dy; // a peremen állót nem húzza a falba
      }
    }
  }

  // Mérleg: a nehezebb serpenyő süllyed; egyenlő súlynál az dönt, amelyikre utoljára léptek.
  panTarget(l) {
    const o = this.lifts.find((v) => v !== l && v.pan === l.pan && Math.abs(v.x - l.x) < 12 * T);
    const heavier = l.load > o.load || (l.load === o.load && l.load > 0 && l.last > o.last);
    const lighter = o.load > l.load || (l.load === o.load && l.load > 0 && o.last > l.last);
    return heavier ? l.from + l.down : lighter && l.load ? l.to : l.from; // az üres serpenyő a helyén marad
  }

  stepBlocks() {
    for (const b of this.blocks) {
      if (b.gone) continue;
      b.count = 0;
      for (const dir of b.statue ? [] : [1, -1]) {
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
      const belt = this.belts.find((l) => this.stands(b, l));
      if (belt) this.moveX(b, belt.v);
      b.vy = Math.min(MAX_FALL, b.vy + GRAV);
      this.moveY(b, b.vy);
      if (this.water.some((w) => hit(b, w))) Object.assign(b, { x: b.sx, y: b.sy, vy: 0 });
    }
  }

  // A test alja ezen a talajsávon van-e.
  stands(b, l) { const c = b.x + b.w / 2; return c > l.x && c < l.x + l.w && Math.abs(b.y + b.h - l.y) < 1; }

  stepPlayers() {
    const { grav = 1 } = this.sectionInfo(), landed = [];
    const dirOf = (p) => ((p.input & RIGHT) ? 1 : 0) - ((p.input & LEFT) ? 1 : 0);
    // Vízszintesen az megy előbb, aki a haladási irányban elöl van.
    const byX = [...this.players].sort((a, b) => {
      const d = dirOf(a) || dirOf(b);
      return d >= 0 ? b.x - a.x : a.x - b.x;
    });
    for (const p of byX) {
      if (p.gun || p.bub) continue;
      const dir = dirOf(p);
      if (dir) p.face = dir;
      const target = dir * WALK * (p.slow || 1) - (this.windy(p) ? WIND : 0);
      if (p.fly) { // ágyúból kilőve: a lendület viszi, alig kormányozható
        const was = p.x;
        p.vx += dir * 0.1;
        this.moveX(p, p.vx);
        if (Math.abs(p.x - was) < Math.abs(p.vx) - 0.5) Object.assign(p, { vx: 0, fly: false });
        continue;
      }
      const acc = p.support && this.ice.some((l) => this.stands(p, l)) ? ICE_ACC : ACC;
      p.vx += Math.max(-acc, Math.min(acc, target - p.vx));
      const before = p.x;
      this.moveX(p, p.vx);
      if (Math.abs(p.x - before) < Math.abs(p.vx) - 0.5) p.vx = p.x - before;
      const belt = p.support && this.belts.find((l) => this.stands(p, l));
      if (belt) this.moveX(p, belt.v);
    }
    // Függőlegesen alulról felfelé, hogy a torony alja mozduljon előbb.
    for (const p of [...this.players].sort((a, b) => b.y - a.y)) {
      if (p.off) p.off--;
      if (p.gun || p.bub) { this.ride(p); continue; }
      const pressed = (p.input & JUMP) && !(p.prev & JUMP);
      p.buffer = pressed ? 6 : Math.max(0, p.buffer - 1);
      p.coyote = p.support ? 5 : Math.max(0, p.coyote - 1);
      const s = p.up ? -1 : 1; // merre húz a gravitáció
      p.vy = s * Math.min(MAX_FALL, p.vy * s + GRAV * grav);
      if (p.small && this.fans.some((f) => hit(p, f))) p.vy = Math.max(-3.4, p.vy - 1.1); // a kicsit felkapja a szél
      if (p.boost && p.vy * s >= 0) p.boost = false;
      if (p.buffer && p.coyote) {
        p.vy = -s * (this.embers.some((e) => e.heavy && e.by === p.id) ? HEAVY_JUMP : p.small ? SMALL_JUMP : JUMP_V);
        p.buffer = p.coyote = 0;
        this.events.push('jump');
      } else if (!(p.input & JUMP) && p.vy * s < -4 && !p.boost && !p.small) {
        p.vy = -4 * s; // rövid gombnyomás: kis ugrás
      }
      const speed = p.vy, air = !p.support;
      p.support = this.moveY(p, p.vy);
      if (p.support && air && speed > SWING) landed.push(p);
      if (p.support) p.fly = false;
      p.prev = p.input;
      const pad = p.support && this.pads.find((l) => this.stands(p, l));
      if (pad) { this.launch(p, pad.v); this.events.push('boing'); }
    }
    this.stepSeesaws(landed);
    this.stepPortals();
    this.stepBoarding();
    this.stepRope();
    let lost = false;
    this.players.forEach((p, i) => {
      if (p.y > this.height + 60 || (p.up && p.y < -200) || this.water.some((w) => hit(p, w)) || this.thorns.some((w) => hit(p, w)) ||
        this.saws.some((c) => Math.hypot(c.x - Math.max(p.x, Math.min(p.x + p.w, c.x)), c.y - Math.max(p.y, Math.min(p.y + p.h, c.y))) < c.r - 3)) {
        this.events.push('splash');
        this.dropEmber(p);
        this.spawn(p, i);
        lost = true;
      }
    });
    if (lost && this.sectionInfo().rope) this.players.forEach((p, i) => { this.dropEmber(p); this.spawn(p, i); }); // egy kötélen vagytok
  }

  launch(p, v) { Object.assign(p, { vy: -v, support: null, coyote: 0, buffer: 0, boost: true }); }

  // Libikóka: aki ráérkezik az egyik végére, feldobja azt, aki a másikon áll.
  stepSeesaws(landed) {
    for (const s of this.seesaws) {
      const ends = [{ x: s.x, y: s.y, w: 2 * T }, { x: s.x + s.w - 2 * T, y: s.y, w: 2 * T }];
      for (const p of landed) {
        const i = ends.findIndex((e) => this.stands(p, e));
        if (i < 0) continue;
        s.tilt = i ? 1 : -1;
        const up = this.players.filter((q) => q.support && this.stands(q, ends[1 - i]) && !this.players.some((o) => o.support === q));
        for (const q of up) this.launch(q, SEESAW_V);
        if (up.length) this.events.push('boing');
      }
    }
  }

  // ---------- ágyú, buborék ----------
  stepBoarding() {
    for (const o of this.near.guns) {
      if (o.b !== undefined) { o.t++; o.angle = o.a + (o.b - o.a) * (1 - Math.cos(o.t / o.period * 2 * Math.PI)) / 2; }
      if (o.by !== null) continue;
      const p = this.players.find((q) => !q.off && !q.gun && !q.bub && Math.hypot(q.x + q.w / 2 - o.x, q.y + q.h / 2 - o.y) < 0.8 * T);
      if (!p) continue;
      for (const q of this.players) if (q.support === p) q.support = null;
      Object.assign(p, { gun: o, fly: false, support: null, vx: 0, vy: 0, x: o.x - p.w / 2, y: o.y - p.h / 2, prev: p.input });
      o.by = p.id;
      this.events.push('small');
    }
    for (const o of this.near.bubbles) {
      o.t++;
      if (!o.up) {
        if (o.t % o.period) continue;
        Object.assign(o, { up: true, x: o.bx, y: o.base });
      } else if (o.by === null) {
        o.y -= BUBBLE_V;
        if (o.y < o.to) { o.up = false; continue; }
      }
      if (o.by !== null) continue;
      const p = this.players.find((q) => !q.off && !q.gun && !q.bub && Math.hypot(q.x + q.w / 2 - o.x, q.y + q.h / 2 - o.y) < 0.95 * T);
      if (!p) continue;
      for (const q of this.players) if (q.support === p) q.support = null;
      Object.assign(p, { bub: o, fly: false, support: null, vx: 0, vy: 0, prev: p.input });
      o.by = p.id;
      this.events.push('bubble');
    }
  }
  ride(p) {
    const pressed = (p.input & JUMP) && !(p.prev & JUMP), o = p.bub;
    p.prev = p.input;
    p.support = null;
    if (p.gun) {
      if (!pressed) return;
      this.letGo(p);
      Object.assign(p, { vx: 0, vy: -7, off: 40 });
      return;
    }
    const dir = ((p.input & RIGHT) ? 1 : 0) - ((p.input & LEFT) ? 1 : 0), y = p.y, x = p.x;
    if (dir) p.face = dir;
    p.vx += Math.max(-0.15, Math.min(0.15, dir * 2.3 - p.vx));
    this.moveX(p, p.vx);
    if (Math.abs(p.x - x) < Math.abs(p.vx) - 0.5) p.vx = 0;
    this.moveY(p, -BUBBLE_V);
    Object.assign(o, { x: p.x + p.w / 2, y: p.y + p.h / 2 });
    if (!pressed && o.y > o.to && y - p.y > 0.5) return;
    this.letGo(p);
    Object.assign(p, { vy: pressed ? -JUMP_V : -6, off: 25, boost: true });
    this.events.push('pop');
  }
  shoot(o) {
    const p = this.players.find((q) => q.id === o.by), a = o.angle * Math.PI / 180;
    o.by = null;
    if (!p) return;
    Object.assign(p, { gun: null, fly: true, boost: true, off: 45, vx: o.v * Math.cos(a), vy: -o.v * Math.sin(a), support: null, coyote: 0, buffer: 0 });
    this.pending = 'boom';
  }

  // ---------- kötél: a szomszédok össze vannak kötve ----------
  stepRope() {
    const { rope, untie, x } = this.sectionInfo(), R = rope * T, list = this.players;
    if (!rope || list.length < 2) return;
    // A cél előtt leveszik a kötelet: két ember közt akkor oldódik el, ha már mindketten odaértek (így senki nem marad le).
    if (untie) for (const p of list) if (p.support) p.free = p.x > (x + untie[0]) * T || p.y + p.h <= untie[1] * T + 1;
    const free = (p) => !p.gun && !p.bub;
    list.forEach((p, i) => { // aki lóg, azt a magasabban álló társa felhúzza, amíg nyomja az ugrást
      if (p.support || !free(p) || !(p.input & JUMP)) { p.hang = false; return; }
      if (p.vy < -WINCH) return;
      const q = [list[i - 1], list[i + 1]].find((o) => o && o.support && o.y < p.y + (p.hang ? 1.4 * T : -10) && (o.free || Math.hypot(o.x - p.x, o.y - p.y) < R + T));
      p.hang = !!q;
      if (!q) return;
      if (p.y <= q.y - 4 && !list.some((o) => o !== p && hit(p, o))) { Object.assign(p, { hang: false, vy: -4, vx: Math.sign(q.x - p.x) * WALK, boost: true }); return; }
      const y = p.y;
      this.moveY(p, -WINCH);
      this.moveX(p, Math.sign(q.x - p.x) * Math.min(p.y === y ? 2.6 : 0.8, Math.abs(q.x - p.x)));
      Object.assign(p, { vx: 0, vy: 0, boost: true });
    });
    const grip = (p) => (!free(p) ? 3 : !p.support ? 0 : p.input & 3 ? 1 : 2);
    const pull = (p, q, by) => {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      this.moveX(p, dx / d * by);
      if (!p.support || dy < 0) { const s = this.moveY(p, dy / d * by); if (dy > 0 && s) p.support = s; }
      const out = (p.vx * dx + p.vy * dy) / d;
      if (out < 0) { p.vx -= out * dx / d; p.vy -= out * dy / d; p.boost = true; }
    };
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], b = list[i], over = Math.hypot(a.x - b.x, a.y - b.y) - R;
        if (over <= 0 || over > R || (a.free && b.free)) continue; // aki most lépett be, még nincs rákötve
        const ga = grip(a), gb = grip(b);
        if (ga === gb) { pull(a, b, over / 2); pull(b, a, over / 2); } else if (ga < gb) pull(a, b, over); else pull(b, a, over);
      }
    }
  }

  // ---------- fénysugár ----------
  // Tengelyirányú sugár a legközelebbi akadályig; a tükrökön derékszögben fordul.
  stepBeams() {
    const { beams, mirrors, eyes, walls } = this.near;
    if (!beams.length) return;
    const block = [...walls, ...this.gates.filter((o) => !o.open), ...this.blocks.filter((o) => !o.gone), ...this.flips.filter((o) => o.c === this.phase),
      ...this.lifts, ...this.players, ...(this.echoes || [])];
    const seen = new Set();
    this.rays = beams.map((o) => {
      let { x, y, dx, dy } = o, last = null;
      const path = [x, y];
      for (let k = 0; k < 14; k++) {
        let far = 70 * T, end = null;
        for (const s of block) {
          if (dx ? y <= s.y || y >= s.y + s.h : x <= s.x || x >= s.x + s.w) continue;
          const back = dx ? (dx > 0 ? s.x + s.w - x : x - s.x) : dy > 0 ? s.y + s.h - y : y - s.y;
          if (back <= 0) continue; // mögöttünk van
          const d = Math.max(0, dx ? (dx > 0 ? s.x - x : x - s.x - s.w) : dy > 0 ? s.y - y : y - s.y - s.h);
          if (d < far) { far = d; end = null; }
        }
        for (const m of [...mirrors, ...eyes]) {
          const along = (m.x - x) * dx + (m.y - y) * dy, side = Math.abs(dx ? m.y - y : m.x - x);
          if (m !== last && along > 0 && side < 0.45 * T && along <= far) { far = along; end = m; }
        }
        x += dx * far; y += dy * far;
        path.push(x, y);
        if (!end) break;
        if (end.turn === undefined) { seen.add(end); break; }
        [dx, dy] = end.turn ? [dy, dx] : [-dy, -dx];
        last = end;
      }
      return path;
    });
    for (const e of eyes) {
      e.lit = seen.has(e);
      const on = (e.latch && e.active) || e.lit !== !!e.dark;
      if (on && !e.active) this.events.push('chime');
      e.active = on;
    }
  }

  // ---------- árnymanók: menekülnek a fény elől ----------
  stepImps() {
    for (const o of this.near.imps) {
      if (o.caught) continue;
      const mid = o.x + o.w / 2;
      let flee = 0;
      const p = this.players.filter((q) => !q.gun && Math.abs(q.y + q.h - o.y - o.h) < 2.6 * T && Math.abs(q.x + q.w / 2 - mid) < IMP_R)
        .sort((a, b) => Math.abs(a.x - o.x) - Math.abs(b.x - o.x))[0];
      if (o.scare) { o.scare--; flee = Math.sign(mid - o.from) || 1; }
      if (p) flee = Math.sign(mid - p.x - p.w / 2) || 1;
      o.vx += Math.max(-0.4, Math.min(0.4, flee * IMP_V - o.vx));
      const x = o.x;
      this.moveX(o, o.vx);
      if (flee && o.support?.kind === 'solid' && Math.abs(o.x - x) < 0.5 && Math.abs(o.vx) > 1) o.vy = -6.6; // kis lépcsőre felugrik
      o.vy = Math.min(MAX_FALL, o.vy + GRAV);
      o.support = this.moveY(o, o.vy);
      if (o.y > this.height || this.water.some((w) => hit(o, w)) || this.thorns.some((w) => hit(o, w))) Object.assign(o, { x: o.hx, y: o.hy, vx: 0, vy: 0, scare: 0 });
    }
  }
  // Csapda: csak manót fog meg, és nem engedi el.
  trap(pl) {
    if (pl.active) return;
    const o = this.imps.find((i) => !i.caught && i.x + i.w / 2 > pl.x && i.x + i.w / 2 < pl.x + pl.w && Math.abs(i.y + i.h - pl.y) < 4);
    if (!o) return;
    Object.assign(o, { caught: true, x: pl.x + pl.w / 2 - o.w / 2 });
    pl.active = true;
    this.events.push('trap');
  }

  // ---------- a Nagy Moly ----------
  // A fény vonzza: aki felvillan, azt követi. Föléje repül, remeg, aztán lecsap. Ha kristályra csap, az kigyullad.
  stepMoth() {
    const m = this.moth, { crystals } = this.near;
    if (!m || m.mode === 'legyőzve') return;
    const s = this.sectionInfo(), lit = crystals.filter((c) => c.lit).length;
    const inside = this.players.filter((p) => p.x > (s.x + 7) * T && p.x < s.beacon * T);
    m.t++;
    if (m.lure && !--m.lure.t) m.lure = null;
    const p = inside.find((q) => q.id === m.lure?.id) || inside.sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
    const mode = (to) => { m.mode = to; m.t = 0; };
    const drift = (tx, ty, v) => { m.x += Math.max(-v, Math.min(v, tx - m.x)); m.y += Math.max(-v, Math.min(v, ty - m.y)); };
    if (m.mode === 'alszik') { if (p) mode('keres'); return; }
    if (m.mode === 'keres') {
      if (!p) { drift((s.x + s.beacon) / 2 * T, 6 * T, 1.5); return; }
      const x = p.x + p.w / 2;
      drift(x, Math.min(p.y - 6 * T, 10 * T), 2.4 + lit * 0.4);
      if (Math.abs(m.x - x) < 12 && m.t > 70) { mode('remeg'); this.events.push('moth'); }
    } else if (m.mode === 'remeg') {
      if (m.t > 46 - lit * 6) mode('csap');
    } else if (m.mode === 'csap') {
      const body = { x: m.x - 20, y: m.y - 10, w: 40, h: 40 };
      const c = crystals.find((o) => !o.lit && Math.abs(o.x - m.x) < 1.4 * T && m.y > o.y - 1.2 * T);
      const floor = this.near.walls.some((o) => hit(body, o)) || m.y > 20 * T;
      if (c) {
        c.lit = true;
        this.events.push('chime');
        if (crystals.every((o) => o.lit)) { m.mode = 'legyőzve'; m.t = 0; this.events.push('lit'); return; }
        mode('kábult');
      } else if (floor) { mode('kábult'); this.events.push('thud'); } else m.y += 11;
    } else if (m.t > 75) mode('keres'); // kábult
    if (m.mode === 'csap') {
      this.players.forEach((q, i) => {
        if (Math.hypot(q.x + q.w / 2 - m.x, q.y + q.h / 2 - m.y) > MOTH_R) return;
        this.events.push('splash');
        this.dropEmber(q);
        this.spawn(q, i);
      });
    }
  }

  // Emelkedő ár egy toronyban: akit elér, az miatt mindenki alulról kezdi.
  stepFlood() {
    const { flood: f, x } = this.sectionInfo();
    if (!f) return;
    const inside = this.players.filter((p) => p.x < (x + f.w) * T);
    if (!this.flood) {
      if (inside.length && (inside.every((p) => p.y < 16 * T) || inside.some((p) => p.y < 6 * T))) this.flood = { y: 21 * T };
      return;
    }
    this.flood.y = Math.max(this.flood.y - f.v / (1 + 0.5 * Math.max(0, this.players.length - 2)), (f.to ?? -99) * T);
    if (!inside.some((p) => p.y + p.h * 0.6 > this.flood.y)) return;
    this.flood = null;
    this.events.push('splash');
    // Aki már átért a tornyon, az marad.
    this.players.forEach((p, i) => { if (inside.includes(p)) { this.dropEmber(p); this.spawn(p, i); } });
  }

  // Kapupár: ugyanazzal a lendülettel jössz ki, amivel bementél.
  stepPortals() {
    for (const o of this.portals) o.open = !o.on || this.active(o.on);
    for (const p of this.players) {
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
      const o = this.portals.find((q) => cx > q.x && cx < q.x + q.w && cy > q.y && cy < q.y + q.h);
      if (!o) { p.ported = false; continue; }
      if (p.ported || !o.open) continue;
      Object.assign(p, { x: p.x + o.to[0] - o.x, y: p.y + o.to[1] - o.y, support: null, ported: true });
      this.events.push('portal');
    }
  }

  stepGoal() {
    for (const e of this.embers) {
      if (e.done) continue;
      const carrier = this.players.find((p) => p.id === e.by);
      if (carrier) {
        e.x = carrier.x + carrier.w / 2;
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
        if (Math.hypot(p.x + p.w / 2 - e.x, p.y + p.h / 2 - e.y) < 28) {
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
      p: this.players.map((p) => [p.id, r(p.x), r(p.y), p.face, p.support ? 1 : 0, Math.abs(p.vx) > 0.4 ? 1 : 0, p.up ? 1 : 0, p.small ? 1 : 0, p.team]),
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
      tm: this.time,
      fa: this.falls,
      ph: this.phase,
      mv: this.moving.map((m) => [r(m.x), r(m.y), m.frozen ? 1 : 0]),
      po: this.portals.map((p) => (p.open ? 1 : 0)).join(''),
      ss: this.seesaws.map((q) => q.tilt),
      ch: this.chase && r(this.chase.x),
      ...(this.sectionInfo().rope && { ro: this.players.slice(1).map((p, i) => (p.free && this.players[i].free ? 0 : 1)).join('') }),
      ...(this.near.beams.length && { ry: this.rays.map((v) => v.map(r)) }),
      ...(this.eyes.length && { ey: this.eyes.map((o) => (o.active ? 1 : 0)).join('') }),
      ...(this.mirrors.length && { mi: this.mirrors.map((o) => o.turn).join('') }),
      ...(this.guns.length && { gu: this.guns.map((o) => [Math.round(o.angle), o.by ?? 0]) }),
      ...(this.near.bubbles.length && { bu: this.near.bubbles.map((o) => [r(o.x), r(o.y), o.up ? 1 : 0]) }),
      ...(this.imps.length && { im: this.imps.map((o) => [r(o.x), r(o.y), o.caught ? 1 : 0, Math.abs(o.vx) > 0.5 ? Math.sign(o.vx) : 0]) }),
      ...(this.crystals.length && { cy: this.crystals.map((o) => (o.lit ? 1 : 0)).join('') }),
      ...(this.moth && { mo: [r(this.moth.x), r(this.moth.y), this.moth.mode, this.moth.t] }),
      ...(this.flood && { fl: r(this.flood.y) }),
    };
  }
}
