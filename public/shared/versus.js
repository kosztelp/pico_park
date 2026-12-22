// Egymás ellen: rövid körök arénákban. Ugyanaz a mozgás, mint a közös pályákon, de a felvillanás gombja lök.
import { T, World, hit } from './sim.js';
import { make } from './custom.js';

export const WINS = 3; // ennyi megnyert kör kell a bajnoksághoz
export const GAMES = {
  lopas: { name: 'Parázslopás', rule: 'Tartsd magadnál a parazsat 25 másodpercig! Aki hozzáér a vivőjéhez, elveszi tőle.' },
  krumpli: { name: 'Forró parázs', rule: 'Érj hozzá valakihez, és add át a parazsat! Akinél kialszik, az kiesik.' },
  torony: { name: 'Ki marad fent?', rule: 'Maradj fent a legtovább! Aki vízbe esik, kiesik.' },
  verseny: { name: 'Verseny', rule: 'Érj oda elsőként a világítótoronyhoz!' },
};
export const MIXED = 'vegyes';
export const isGame = (v) => v === MIXED || Object.hasOwn(GAMES, v);

const COUNT = 180, SHOVE_WAIT = 45, SHOVE_X = 78, SHOVE_Y = 52, SAFE = 45;
const HOLD = 25 * 60, LIMIT = 90 * 60, EXTRA = 30 * 60, RACE = 120 * 60, FUSE = 18 * 60;
const TOUCH = 4;

// ---------- arénák: betűk, mint a szerkesztőben (custom.js); S = kezdőhely, v. ellenőrzőpont ----------
const LOOT = [
  { name: 'Kőhidak', theme: 'alkony', rows: [
    '',
    '                 e',
    '             aaaaaaaaaa',
    '',
    '      aaaaa              aaaaa',
    '',
    'aaaa          aaaaaaaa          aaaa',
    '',
    '      aaaaaa            aaaaaa',
    '',
    '             aaaaaaaaaa',
    ' S S  S                      S  S S',
    'aaaaaaaaaaa   aaaaaaaa   aaaaaaaaaaa'] },
  { name: 'Vásártér', theme: 'vasar', rows: [
    '',
    '                 e',
    '            aaaaaaaaaaaa',
    '',
    '',
    '',
    ' aaaaayy                    yyaaaaa',
    '',
    '             aaaaaaaaaa',
    '',
    '',
    ' S S S                        S S S',
    'aaaaaaaaayyaaaaaaaaaaaaaayyaaaaaaaaa'] },
  { name: 'Jégtáblák', theme: 'jeg', rows: [
    '',
    '                 e',
    '            zzzzzzzzzzzz',
    '',
    '    zzzzzz                zzzzzz',
    '',
    '           zzzzzz  zzzzzz',
    '',
    '   zzzzzz                  zzzzzz',
    '',
    '          zzzzz      zzzzz',
    ' S S S                        S S S',
    'zzzzzzzzzzz   zzzzzzzz   zzzzzzzzzzz'] },
  { name: 'Örvénybarlang', theme: 'tenger', rows: [
    '',
    'I                                  K',
    'aaaaa          e               aaaaa',
    '            aaaaaaaaaaaa',
    '',
    '     aaaaa                aaaaa',
    '',
    '            aaaa    aaaa',
    '',
    '     aaaaa                aaaaa',
    '            aaaaaaaaaaaa',
    'K  S S S                      S S S I',
    'aaaaaaaaaaaaa          aaaaaaaaaaaaa'] },
];
const TOWERS = [
  { name: 'Omladék', theme: 'parazs', rows: [
    '',
    '  S     S     S    S     S     S',
    'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
    '',
    '',
    'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
    '',
    '',
    'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
    '',
    '',
    'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
    ''] },
  { name: 'Csillagtörmelék', theme: 'csillag', rows: [
    '',
    '',
    '  S S         S    S         S S',
    'wwwwwwww    wwwwwwwwwwww    wwwwwwww',
    '',
    '',
    '    wwwwwwww            wwwwwwww',
    '',
    '',
    'wwwwww    wwwwww    wwwwww    wwwwww',
    '',
    '',
    '  wwwwwwwwwwww        wwwwwwwwwwww'] },
  { name: 'Dagály', theme: 'tenger', tide: true, rows: [
    '',
    '',
    '              aaaaaaaa',
    '',
    '         aaaa          aaaa',
    '',
    '    aaaa       aaaaaa       aaaa',
    '',
    'aaaa     aaaaa        aaaaa     aaaa',
    '',
    '    aaaaa    aaaaaaaaaa    aaaaa',
    ' S S S                        S S S',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'] },
  { name: 'Toronyóra', theme: 'ora', tide: true, rows: [
    '',
    '',
    '      aaaaa    aaaaaa    aaaaa',
    '',
    '            aa        aa',
    '',
    '      aaaaa            aaaaaaa',
    '              C',
    '  aaa                         aaa',
    '         aaaaaa      aaaaaa',
    '   aaa                       aaa',
    ' S S S                        S S S',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'] },
];
// A versenypálya ilyen szakaszokból áll össze, minden alkalommal más sorrendben.
const TRACK = [
  { 12: 'aaaaa   aaa   aa   aaaa' },
  { 11: ' S    cc    cc   cc', 12: 'aaaaaaaaaaaaaaaaaaaaaaaa' },
  { 5: '         a', 6: '         a', 7: '         a', 8: '         a', 9: '         a', 10: '         a', 11: '         a', 12: 'aaaaayyaaaaaaaaaa' },
  { 8: '              H', 11: '      E', 12: 'aaaaaaaaaaaaaaaaaaaaa' },
  { 12: 'aaaawwwwwwwwwwwwaaaa' },
  { 12: 'aaaa C          aaaa', 11: '', 10: '          C' },
  { 11: '         cc    cc', 12: 'aaaaaAAAAAAAAAAAAAAaaaa' },
  { 4: '            aaa', 6: '        aaa', 7: '                aa', 8: '    aaa', 9: '                aa', 10: ' aa             aa', 11: '                aa', 5: '                aa', 12: 'aaaaaaaaaaaaaaaaaaaaaa' },
  { 0: '          a', 1: '          a', 2: '          a', 3: '          a', 4: '          a', 5: '          a', 6: '  I       a', 7: '          a', 8: ' aaaa     a', 9: '          a', 10: '     aaa  a', 11: '          a I', 12: 'aaaaaaaaaaaaaaaaaaa' },
  { 12: 'aaazzzzzzz   zzzzz   zzzzzaaa', 11: '                S' },
  { 8: '     aaaaaaaaaaaa', 9: '       d    d', 11: '     c    c    c', 12: 'aaaaaaaaaaaaaaaaaaaaa' },
  { 12: 'aaaaBBBBBB   BBBB   BBBBaaaa' },
];
const LEGS = 6, START = 9;

const grid = (rows) => { const w = Math.max(...rows.map((r) => r.length)); return rows.map((r) => r.padEnd(w)); };
const segment = (s) => grid(Array.from({ length: 13 }, (_, r) => s[r] || '')).map((row, r) => (r === 11 && row[1] === ' ' ? ` S${row.slice(2)}` : row));
const track = (legs) => legs.map((i) => segment(TRACK[i])).reduce((a, s) => a.map((row, r) => row + s[r]),
  Array.from({ length: 13 }, (_, r) => (r === 12 ? 'a' : r === 11 ? ' S'.padEnd(START) : ' ').padEnd(START, r === 12 ? 'a' : ' ')));

// game + arena (sorszám vagy szakaszok listája) → {level, spawns, tide}
export const COUNTS = { lopas: LOOT.length, krumpli: LOOT.length, torony: TOWERS.length, verseny: TRACK.length };
export function arenaOf(game, arena) {
  const race = game === 'verseny';
  const def = race ? { name: 'Verseny', theme: ['alkony', 'erdo', 'delibab', 'ora', 'fu', 'ejfel'][arena[0] % 6], rows: track(arena) } : (game === 'torony' ? TOWERS : LOOT)[arena];
  const rows = grid(def.rows), spawns = [];
  rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === 'S') spawns.push([c * T + 3, (8 + r) * T]); });
  spawns.sort((a, b) => a[0] - b[0]);
  const clean = rows.map((row) => row.replaceAll('S', ' '));
  return {
    spawns, tide: !!def.tide,
    level: { name: def.name, theme: def.theme, sections: [['arena']], defs: { arena: { hint: GAMES[game].rule, arena: !race, make: () => make({ rows: clean }, 'duo', 0, 0) } } },
  };
}

export class VersusWorld extends World {
  constructor(game, arena, ids, rng = Math.random) {
    const { level, spawns, tide } = arenaOf(game, arena);
    super(level, [], { size: 2 });
    Object.assign(this, { game, spawns, rng, winner: 0, over: false, wait: COUNT, out: [], score: {}, fuse: 0, tide: null });
    if (tide) this.water.push(this.tide = { x: -T, y: this.height, w: this.width + 2 * T, h: this.height });
    // Hogy ne mindig ugyanaz kapja a jobb helyet.
    if (game !== 'verseny') this.spawns = spawns.map((s) => [rng(), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
    for (const id of ids) this.addPlayer(id);
    if (game === 'krumpli') this.pass(this.players[Math.floor(rng() * this.players.length)]);
  }
  get knockout() { return this.game === 'torony' || this.game === 'krumpli'; }
  get running() { return !this.wait && !this.over; }

  // Aki kiesős kör közben lép be, a következő körtől játszik.
  addPlayer(id) {
    this.score[id] = 0;
    if (this.knockout && this.running) { this.out.push(id); return; }
    super.addPlayer(id);
  }
  removePlayer(id) {
    const had = this.holder?.id === id;
    super.removePlayer(id);
    this.out = this.out.filter((v) => v !== id);
    delete this.score[id];
    if (had && this.game === 'krumpli' && this.players.length) this.pass(this.players[0]);
  }
  get holder() { return this.players.find((p) => p.id === this.embers[0]?.by); }

  spawn(p, slot) {
    let at = this.spawns[slot % this.spawns.length], dx = 0;
    if (this.game === 'verseny') {
      at = this.spawns.findLast((s) => s[0] <= (p.far ?? 0)) || this.spawns[0];
      dx = at === this.spawns[0] ? (slot % 6) * 38 : 0;
    } else if (this.running) {
      if (this.game === 'torony') { p.lost = true; return; }
      // Visszatérni a többiektől legtávolabb lehet.
      const far = (s) => Math.min(...this.players.filter((q) => q !== p).map((q) => Math.hypot(q.x - s[0], q.y - s[1])));
      at = this.spawns.reduce((a, s) => (far(s) > far(a) ? s : a));
    }
    Object.assign(p, { x: at[0] + dx, y: at[1] - p.h, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0, boost: false, ported: false });
    if (at[0] > this.width / 2 && this.game !== 'verseny') p.face = -1;
  }
  respawn(id) { if (this.running && this.game !== 'torony') super.respawn(id); }
  dropEmber(p) { if (this.game !== 'krumpli') super.dropEmber(p); }

  // Lökés: aki közel van, elrepül. false: még nem lehet újra.
  flare(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !this.running || this.time < (p.shoveAt || 0)) return false;
    p.shoveAt = this.time + SHOVE_WAIT;
    for (const q of this.players) {
      const dx = q.x - p.x, dy = q.y - p.y;
      if (q === p || Math.abs(dx) > SHOVE_X || Math.abs(dy) > SHOVE_Y) continue;
      Object.assign(q, { vx: (Math.abs(dx) < 2 ? p.face : Math.sign(dx)) * 11, vy: -5, support: null, coyote: 0, buffer: 0, boost: true });
      this.pending = 'shove';
    }
    return true;
  }

  // A parázs új gazdája; egy pillanatig nem lehet tőle visszavenni.
  pass(p) {
    const e = this.embers[0];
    e.by = p.id;
    e.free = this.time + SAFE;
    if (this.game === 'krumpli' && !this.fuse) this.fuse = FUSE;
  }

  step() {
    if (this.wait || this.over) {
      this.events.length = 0;
      if (this.wait && this.wait-- % 60 === 0) this.events.push('tick');
      if (!this.wait && !this.over) this.events.push('go');
      // Áll a kör: a lenyomott gombokat megjegyezzük, de nem mozgatnak.
      const held = this.players.map((p) => p.input);
      for (const p of this.players) p.input = 0;
      this.stepPlayers();
      this.players.forEach((p, i) => { p.input = held[i]; });
      this.stepGoal(true);
      return;
    }
    if (this.tide && this.time > 240) this.tide.y -= 0.11 + this.time / 40000;
    super.step();
  }
  // A törmelék egyre lassabban nő vissza, a végén sehogy.
  stepCrumbles() {
    if (this.game === 'torony' && this.time % 2) for (const c of this.crumbles) if (c.timer && c.lit) c.timer--; // kétszer annyi ideig bírja
    super.stepCrumbles();
    if (this.game !== 'torony') return;
    for (const c of this.crumbles) if (c.timer === 125 && (this.time > 40 * 60 || this.rng() > 1 / (1 + this.time / 400))) c.timer = 124;
  }

  finish(id) {
    if (this.over) return;
    this.over = true;
    this.winner = id;
    this.events.push(id ? 'win' : 'wrong');
  }
  knock(p) {
    this.players = this.players.filter((q) => q !== p);
    for (const q of this.players) if (q.support === p) q.support = null;
    this.out.push(p.id);
    this.events.push('out');
  }

  stepGoal(idle) {
    const e = this.embers[0], h = this.holder;
    if (e && !h && !this.knockout) Object.assign(e, { by: null, x: e.hx, y: e.hy });
    for (const p of this.players) p.slow = p === h && this.game === 'lopas' ? 0.88 : 1;
    if (!idle) {
      const near = (a, b) => hit({ x: a.x - TOUCH, y: a.y - TOUCH, w: a.w + 2 * TOUCH, h: a.h + 2 * TOUCH }, b);
      if (e && h && this.time >= (e.free || 0)) {
        const q = this.players.find((o) => o !== h && near(h, o));
        if (q) { this.pass(q); this.events.push('steal'); }
      } else if (e && !h) {
        const q = this.players.find((p) => Math.hypot(p.x + p.w / 2 - e.x, p.y + p.h / 2 - e.y) < 28);
        if (q) { this.pass(q); this.events.push('ember'); }
      }
      this[this.game]();
    }
    const now = this.holder;
    if (now) Object.assign(e, { x: now.x + now.w / 2, y: now.y - 12 });
  }

  lopas() {
    const h = this.holder;
    if (h && ++this.score[h.id] >= HOLD) return this.finish(h.id);
    if (this.time < LIMIT) return;
    const [a, b] = this.players.map((p) => p).sort((p, q) => this.score[q.id] - this.score[p.id]);
    if (!b || this.score[a.id] > this.score[b.id]) this.finish(a?.id || 0);
    else if (this.time > LIMIT + EXTRA) this.finish(0);
  }
  krumpli() {
    if (this.fuse % 60 === 0 && this.fuse <= 300) this.events.push('tick');
    if (--this.fuse > 0) return;
    this.fuse = 0;
    if (this.holder) this.knock(this.holder);
    if (this.players.length < 2) return this.finish(this.players[0]?.id || 0);
    this.pass(this.players[Math.floor(this.rng() * this.players.length)]);
  }
  torony() {
    for (const p of this.players.filter((q) => q.lost)) this.knock(p);
    if (this.players.length < 2) this.finish(this.players[0]?.id || 0);
  }
  verseny() {
    for (const p of this.players) {
      if (p.support) p.far = Math.max(p.far || 0, p.x);
      this.score[p.id] = Math.max(this.score[p.id], Math.min(99, Math.floor(100 * p.x / this.beacon.x)));
    }
    const first = this.players.filter((p) => hit(p, this.beacon)).sort((a, b) => b.x - a.x)[0];
    if (first) { this.score[first.id] = 100; this.finish(first.id); } else if (this.time >= RACE) this.finish([...this.players].sort((a, b) => this.score[b.id] - this.score[a.id])[0]?.id || 0);
  }

  get left() { // hátralévő lépések, ahol van időkorlát
    return this.game === 'lopas' ? Math.max(0, LIMIT - this.time) : this.game === 'verseny' ? Math.max(0, RACE - this.time) : this.game === 'krumpli' ? this.fuse : -1;
  }
  shown(id) { return this.game === 'lopas' ? Math.floor(this.score[id] / 60) : this.game === 'verseny' ? this.score[id] : 0; }
}

// Körök egymás után, amíg valaki össze nem gyűjt WINS győzelmet.
export class Series {
  constructor(mode, ids, rng = Math.random) {
    Object.assign(this, { mode, rng, wins: {}, round: 0, champion: 0, last: '', world: null });
    this.first = Math.floor(rng() * 4);
    this.next(ids);
  }
  next(ids) {
    const names = Object.keys(GAMES), old = this.world;
    this.game = this.mode === MIXED ? names[(this.first + this.round) % names.length] : this.mode;
    const pick = (n) => Math.floor(this.rng() * n);
    if (this.game === 'verseny') {
      const all = TRACK.map((_, i) => i);
      this.arena = Array.from({ length: LEGS }, () => all.splice(pick(all.length), 1)[0]);
    } else {
      const n = COUNTS[this.game];
      do this.arena = pick(n); while (`${this.game}${this.arena}` === this.last);
      this.last = `${this.game}${this.arena}`;
    }
    this.round++;
    this.rest = 0;
    this.world = new VersusWorld(this.game, this.arena, ids, this.rng);
    for (const p of this.world.players) p.input = old?.held?.[p.id] || 0;
    this.world.held = { ...old?.held };
    return this.world;
  }
  setInput(id, bits) { this.world.held[id] = bits & 7; this.world.setInput(id, bits); }
  removePlayer(id) { delete this.wins[id]; this.world.removePlayer(id); }
  // 'next': jöhet a következő kör; 'end': megvan a bajnok
  step() {
    const w = this.world;
    w.step();
    if (!w.over) return null;
    if (!this.rest++ && w.winner) {
      this.wins[w.winner] = (this.wins[w.winner] || 0) + 1;
      if (this.wins[w.winner] >= WINS) this.champion = w.winner;
    }
    return this.rest < (this.champion ? 480 : 240) ? null : this.champion ? 'end' : 'next';
  }
  get n() { return VERSUS - this.round; }
  info() { return { mode: this.mode, game: this.game, arena: this.arena, round: this.round }; }
  snapshot() {
    const w = this.world;
    return { ...w.snapshot(), vs: {
      cd: w.wait, lt: w.left, sc: Object.keys(w.score).map((id) => [+id, w.shown(id), this.wins[id] || 0]),
      out: w.out, h: w.holder?.id || 0, td: w.tide ? Math.round(w.tide.y * 10) / 10 : 0, ov: w.over ? 1 : 0, wn: w.winner, ch: this.champion,
    } };
  }
}
export const VERSUS = -100; // a körök sorszáma innen megy lefelé
export const isVersus = (n) => n < VERSUS;
