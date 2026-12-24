// Egyszemélyes mód: saját trükkök, fejezetek és pályák. A böngészőben fut, szerver nélkül.
// A trükkök (a fejezet `mode` mezője):
//   echo – az árnyékod megismétli, amit felvettél, és ott marad, ahol eltűntél
//   twin – az ikred tükrözve mozog (up: a plafonon jár, veled egy irányba)
//   flip – megfordítható gravitáció
//   valt – két világ közt vált: egyszerre csak a piros vagy csak a kék kövek szilárdak
//   csere – helyet cserél a kijelölt szoborral
//   zsugor – összemegy és visszanő
//   ido – megállítja a legközelebbi mozgó dolgot
//   nagy – felvillanás: tükröt fordít, ágyút süt el, csalogatja a molyt (big.js)
import { World, T, PW, PH, LEFT, RIGHT, JUMP, SMALL, hit } from './sim.js';
import { MAP_SECTIONS, MAP_WORLDS, MAP_LEVELS } from './maps.js';
import { BIG_SOLO_SECTIONS, BIG_SOLO_WORLDS, BIG_SOLO_LEVELS } from './big.js';

export const TRICK = 8;
export const REC_MAX = 720; // legfeljebb 12 mp-es felvétel
const G = 19, C = 10; // talaj és plafon
const range = (m, f) => Array.from({ length: m }, (_, i) => f(i));
const water = (x, w) => [x, 20.5, w, 1.5];

// Terem alaprajzból. pits: [x, w] vízzel teli gödrök; spikes: [x, w] tüske a plafonon;
// thorns: [x, w] tüske a talajon; low / high: [x, magasság, szélesség] tömb a talajon / a plafonon
function hall({ w, pits = [], spikes = [], thorns = [], low = [], high = [], roof = true }) {
  const solids = [];
  let x = 0;
  for (const [px, pw] of pits) { solids.push([x, G, px - x, 3]); x = px + pw; }
  solids.push([x, G, w - x, 3]);
  if (roof) solids.push([0, 0, w, C]);
  solids.push(...low.map(([bx, h, bw = 1]) => [bx, G - h, bw, h]), ...high.map(([bx, h, bw = 1]) => [bx, C, bw, h]));
  return {
    w, solids, water: pits.map(([px, pw]) => water(px, pw)),
    thorns: [...spikes.map(([sx, sw]) => [sx, C, sw, 0.5]), ...thorns.map(([sx, sw]) => [sx, G - 0.5, sw, 0.5])],
  };
}
const door = (x, on, more) => ({ on, x, y: 14, w: 1, h: 5, ...more });

export const SOLO_SECTIONS = {
  // ---------- árnyék ----------
  tarts: {
    mode: 'echo',
    hint: 'Kezdj felvételt, állj a lapra, majd állítsd le! Az árnyékod helyetted tartja nyitva a kaput.',
    make: (m = 1, d = 7) => ({
      w: 5 + (d + 6) * m, solids: [[0, G, 5 + (d + 6) * m, 3], ...range(m, (j) => [8 + d + (d + 6) * j, 0, 1, 14])],
      plates: range(m, (j) => ({ id: `a${j}`, x: 7 + (d + 6) * j, y: G, w: 2, need: 1 })),
      gates: range(m, (j) => door(8 + d + (d + 6) * j, [`a${j}`])),
    }),
  },
  lepcso: {
    mode: 'echo',
    hint: 'Ez a fal egy ugrásnak túl magas. Állj a saját árnyékod fejére!',
    make: (m = 1) => ({
      w: 6 + 8 * m, solids: [[0, G, 6 + 8 * m, 3], ...range(m, (j) => [10 + 8 * j, 16, 1, 3])],
    }),
  },
  levego: {
    mode: 'echo',
    hint: 'Az árnyékod a levegőben is ott marad. Felvétel, ugrás a szakadék fölé, és esés közben, peremmagasságban állítsd le! Aztán ugorj a fejére.',
    make: (gap = 7, m = 1) => ({
      w: 8 + (gap + 5) * m, water: range(m, (j) => water(8 + (gap + 5) * j, gap)),
      solids: [[0, G, 8, 3], ...range(m, (j) => [8 + gap + (gap + 5) * j, G, 5, 3])],
    }),
  },
  fuggofal: {
    mode: 'echo',
    hint: 'Az álló árnyék ide kevés. Mi lenne, ha a levegőben hagynád?',
    make: () => ({ w: 17, solids: [[0, G, 17, 3], [11, 14, 2, 5]] }),
  },
  katapult: {
    mode: 'echo',
    hint: 'Vegyél fel várakozást, aztán ugrást! Állj az árnyékod fejére, és ugorj el róla, amikor a legmagasabban jár.',
    make: () => ({ w: 18, solids: [[0, G, 18, 3], [12, G - 5.7, 2, 5.7]] }),
  },
  mentokotel: {
    mode: 'echo',
    hint: 'Az aknából nincs kiút. De a felvétel végén mindig visszakerülsz oda, ahol elkezdted, a parázzsal együtt.',
    make: (m = 1) => ({
      w: 15 + 8 * m,
      solids: [[0, G, 15 + 8 * m, 3], [6, 17, 2, 2], ...range(m + 1, (j) => [8 + 8 * j, 15, j < m ? 5 : 4, 4])],
      embers: range(m, (j) => [14.5 + 8 * j, 18.2]),
    }),
  },
  ketajto: {
    mode: 'echo',
    hint: 'Két ajtó, két lap, egy árnyék. Vegyél fel olyan sétát, ami először az egyiket tartja, aztán a másikat!',
    make: (d = 0) => ({
      w: 27 + d, solids: [[0, G, 27 + d, 3], [16, 0, 1, 14], [21 + d, 0, 1, 14]],
      plates: [{ id: 'a', x: 5, y: G, w: 1.5, need: 1 }, { id: 'b', x: 10, y: G, w: 1.5, need: 1 }],
      gates: [door(16, ['a']), door(21 + d, ['b'])],
    }),
  },
  felvono: {
    mode: 'echo',
    hint: 'A lap felküldi a liftet, akár rajta állsz, akár nem. Hagyj időt magadnak a felvétel elején!',
    make: (h = 7) => ({
      w: 25, solids: [[0, G, 12, 3], [12, 20, 4, 2], [16, G - h, 6, h + 3], [22, G, 3, 3]],
      plates: [{ id: 'a', x: 5, y: G, w: 1.5, need: 1 }],
      lifts: [{ x: 12, y: G, w: 4, to: G - h, on: ['a'] }],
    }),
  },
  letra: {
    mode: 'echo',
    hint: 'Itt két árnyékod lehet egyszerre. A másodikat az elsőről indítsd!',
    make: () => ({ w: 18, echoes: 2, solids: [[0, G, 18, 3], [12, 12, 2, 7]] }),
  },
  szakadek: {
    mode: 'echo',
    hint: 'Két árnyék, két lebegő kő. Ugorj, hagyd ott magad, és folytasd onnan!',
    make: (gap = 10) => ({ w: 13 + gap, echoes: 2, solids: [[0, G, 8, 3], [8 + gap, G, 5, 3]], water: [water(8, gap)] }),
  },
  duett: {
    mode: 'echo',
    hint: 'Dobbantsatok felváltva a két lapon, ahogy a kapu fölött látod! Vedd fel, ahogy egyenletesen ugrálsz az egyiken, aztán játssz rá a másikon.',
    make: (order = [0, 1, 0, 1]) => ({
      w: 28, solids: [[0, G, 28, 3], [24, 0, 1, 14]],
      plates: [{ id: 'a', x: 6, y: G, w: 2, need: 1 }, { id: 'b', x: 18, y: G, w: 2, need: 1 }],
      seqs: [{ id: 's', plates: ['a', 'b'], window: 90, x: 24.5, y: 12.6, order }],
      gates: [door(24, ['s'])],
    }),
  },
  fenyjaro: {
    mode: 'echo',
    hint: 'A fénypalló csak két lámpás közelében tart meg. Az árnyékod is világít, a kérdés csak az, hol hagyod.',
    make: (len = 2, rest = 3) => ({
      w: 13 + len * 2 + rest, water: [water(8, len * 2 + rest)],
      solids: [[0, G, 8, 3], [8 + len * 2 + rest, G, 5, 3]],
      lights: range(len, (i) => [8 + 2 * i, G, 2]),
    }),
  },
  ajtosor: {
    mode: 'echo',
    hint: 'Három lap, három ajtó, egyetlen felvétel. Annyit várj mindegyiken, amennyi alatt átérsz!',
    make: () => ({
      w: 30, solids: [[0, G, 30, 3], ...range(3, (j) => [17 + 4 * j, 0, 1, 14])],
      plates: range(3, (j) => ({ id: `a${j}`, x: 4 + 4 * j, y: G, w: 1.5, need: 1 })),
      gates: range(3, (j) => door(17 + 4 * j, [`a${j}`])),
    }),
  },
  terasz: {
    mode: 'echo',
    hint: 'Két magas lépcsőfok. Az árnyékodat mindkettőnél újra a levegőbe kell akasztanod.',
    make: () => ({ w: 26, solids: [[0, G, 26, 3], [10, 14, 11, 5], [19, 9, 2, 5]] }),
  },
  kolanc: {
    mode: 'echo',
    hint: 'Itt három árnyékod lehet. Építs belőlük hidat, egyiket a másik után!',
    make: (gap = 13) => ({ w: 13 + gap, echoes: 3, solids: [[0, G, 8, 3], [8 + gap, G, 5, 3]], water: [water(8, gap)] }),
  },
  // ---------- iker ----------
  tukor: {
    mode: 'twin',
    hint: 'Az ikred tükörképként mozog: ha jobbra mész, ő balra. Érjetek össze! Egy falnál el lehet csúsztatni a lépést.',
    make: (d) => {
      const s = hall({ ...d, roof: false });
      s.solids.push([d.w - 1, 0, 1, 14]);
      return { ...s, gates: [door(d.w - 1, ['meet'])], twin: { x: d.w - 2, dir: -1 } };
    },
  },
  plafon: {
    mode: 'twin',
    hint: 'Az ikred a plafonon jár, és pont azt csinálja, amit te. Álljatok egyszerre a két lapra!',
    make: ({ a, b, ...d }) => {
      const s = hall(d);
      return {
        ...s, gates: [door(d.w - 1, ['meet'])], twin: { x: 1, dir: 1, up: true },
        solids: [...s.solids, [d.w - 1, C, 1, 4]],
        plates: [{ id: 'a', x: a, y: G, w: 1.5, need: 1 }, { id: 'b', x: b, y: C, w: 1.5, need: 1, up: true }],
      };
    },
  },
  // ---------- bukfenc ----------
  bukfenc: {
    mode: 'flip',
    hint: 'Fordítsd meg a gravitációt, és menj tovább a plafonon! Csak akkor megy, ha állsz valamin.',
    make: ({ embers = [], key, ...d }) => {
      const s = hall(d);
      if (key) { // plafonra szerelt lap nyitja a kaput
        s.plates = [{ id: 'k', x: key, y: C, w: 1.5, need: 1, latch: true, up: true }];
        s.gates = [door(d.w - 1, ['k'])];
        s.solids.push([d.w - 1, C, 1, 4]);
      }
      return { ...s, embers };
    },
  },
};
// A fejezettípusok a létszámot kapják első paraméternek; itt nincs rá szükség.
Object.assign(SOLO_SECTIONS, MAP_SECTIONS, BIG_SOLO_SECTIONS);
const defs = Object.fromEntries(Object.entries(SOLO_SECTIONS).map(([k, v]) => [k, { ...v, make: (_, ...a) => v.make(...a) }]));
export const soloLevel = (name, ...sections) => ({ name, sections, defs });

const REACH = 11 * T; // ennél messzebbi szoborral nem lehet cserélni
export class SoloWorld extends World {
  constructor(level, section = 0) {
    super(level, [1], { section });
    this.manyEmbers = true; // nincs, aki segítsen cipelni
    this.scene();
  }

  get mode() { return this.L.sections[this.section].mode; }
  get me() { return this.players[0]; }
  need(v) { return v === 'all' ? 1 : v; }
  bodies() { return [...this.players.filter((p) => !p.small), ...this.echoes]; } // a kicsi túl könnyű
  active(ids) { return super.active(ids) || (this.met && ids.includes(`${this.section}:meet`)); }
  setInput(id, bits) { this.me.input = bits & 15; }

  // Tiszta lap a fejezet elején: nincs árnyék, normál gravitáció, az iker a helyén vár.
  scene() {
    this.setEchoes([]);
    this.rec = null;
    this.met = false;
    this.awake = false;
    this.players.length = 1;
    this.me.up = false;
    this.reset();
    if (this.L.sections[this.section].twin) {
      const { up } = this.L.sections[this.section].twin;
      this.players.push({ kind: 'player', id: 2, w: PW, h: PH, face: -1, input: 0, prev: 0, up: !!up });
      this.placeTwin();
    }
  }

  // Kétvilág, szobrok, méret, idő: alaphelyzet.
  reset() {
    const p = this.me;
    if (p.small) Object.assign(p, { small: false, w: PW, h: PH, y: p.y + p.h - PH });
    this.phase = 0;
    for (const m of this.moving) m.frozen = false;
    for (const b of this.blocks) if (b.statue && b.sec === this.section) Object.assign(b, { x: b.sx, y: b.sy, vy: 0 });
  }

  // Amelyik szoborral most cserélne: elsősorban arrafelé, amerre néz.
  target() {
    if (this.mode !== 'csere') return null;
    const p = this.me, ahead = (b) => ((b.x - p.x) * p.face >= 0 ? 0 : 10000);
    const cost = (b) => ahead(b) + Math.hypot(b.x - p.x, b.y - p.y);
    return this.blocks.filter((b) => b.statue && b.sec === this.section && p.support !== b && Math.hypot(b.x - p.x, b.y - p.y) < REACH).sort((a, b) => cost(a) - cost(b))[0] || null;
  }

  resize(p) {
    const w = p.small ? PW : PW * SMALL, h = p.small ? PH : PH * SMALL, y = p.y + p.h - h, mid = p.x + (p.w - w) / 2;
    const solid = [...this.obstacles(p)];
    for (const d of [0, 3, -3, 7, -7, 13, -13]) {
      const to = { x: mid + d, y, w, h };
      if (solid.some((o) => hit(to, o))) continue;
      Object.assign(p, to, { small: !p.small, support: null });
      return true;
    }
    return false; // nincs hely megnőni
  }

  freeze(p) {
    const gap = (m) => Math.hypot(m.x + (m.w || 0) / 2 - p.x - p.w / 2, m.y - p.y - p.h / 2);
    const here = this.moving.filter((m) => m.bx > this.sectionInfo().x * T && m.bx < this.sectionInfo().beacon * T);
    const m = here.sort((a, b) => gap(a) - gap(b))[0];
    if (!m) return false;
    const was = m.frozen;
    for (const o of here) o.frozen = false; // egyszerre csak egy állhat
    m.frozen = !was;
    return true;
  }

  placeTwin() {
    const s = this.L.sections[this.section], { x, dir, up } = s.twin;
    Object.assign(this.players[1], {
      x: (s.x + x) * T - (dir < 0 ? PW : 0), y: up ? C * T : G * T - PH,
      vx: 0, vy: 0, support: null, coyote: 0, buffer: 0, input: 0, prev: 0,
    });
  }

  setEchoes(list) {
    this.echoes = list;
    this.thin = [...this.baseThin, ...list]; // árnyékra csak felülről lehet lépni
  }

  enter(i) {
    super.enter(i);
    if (this.players) this.scene();
  }

  spawn(p, slot) {
    if (this.echoes) this.reset();
    super.spawn(this.me ?? p, 0);
    if (!this.echoes) return; // még a konstruktorban vagyunk
    this.me.up = false;
    this.rec = null;
    if (this.players[1]) this.placeTwin(); // ha egyikük bajba kerül, mindketten elölről kezdik
  }

  respawn() {
    if (this.won) return;
    this.dropEmber(this.me);
    this.spawn(this.me, 0);
    this.scene();
  }

  step() {
    const p = this.me, extra = [];
    if (this.won) return super.step();
    if ((p.input & TRICK) && !(p.prev & TRICK)) this.trick(p, extra);
    this.stepEchoes();
    this.stepTwin();
    const section = this.section;
    super.step();
    if (section === this.section && this.rec) {
      this.rec.path.push([p.x, p.y, p.face]);
      if (this.rec.path.length >= REC_MAX) this.snap(p, extra);
    }
    this.events.push(...extra);
  }

  trick(p, events) {
    if (this.mode === 'flip' && p.support) {
      Object.assign(p, { up: !p.up, support: null, coyote: 0, vy: 0 });
      events.push('flip');
    } else if (this.mode === 'nagy') {
      this.flare(p.id);
      events.push('flare');
    } else if (this.mode === 'valt') {
      this.flip();
    } else if (this.mode === 'csere') {
      const b = this.target();
      if (b) { this.swap(p, b); b.vy = 0; }
    } else if (this.mode === 'zsugor') {
      events.push(this.resize(p) ? (p.small ? 'small' : 'big') : 'wrong');
    } else if (this.mode === 'ido') {
      if (this.freeze(p)) events.push('freeze');
    } else if (this.mode === 'echo') {
      if (this.rec) this.snap(p, events);
      else if (p.support) {
        const max = this.L.sections[this.section].echoes || 1;
        if (this.echoes.length >= max) this.setEchoes(this.echoes.slice(1));
        this.rec = { x: p.x, y: p.y, path: [] };
        events.push('rec');
      }
    }
  }

  // Felvétel vége: visszakerülsz az elejére, az árnyék elindul.
  snap(p, events) {
    const { x, y, path } = this.rec;
    this.rec = null;
    Object.assign(p, { x, y, vx: 0, vy: 0, support: null, coyote: 0, buffer: 0 });
    if (path.length) this.setEchoes([...this.echoes, { kind: 'echo', w: PW, h: PH, lit: true, path, i: 0, x, y, face: p.face }]);
    events.push('snap');
  }

  stepEchoes() {
    const p = this.me;
    for (const e of this.echoes) {
      if (e.i >= e.path.length) continue;
      const [x, y, face] = e.path[e.i++], dx = x - e.x, top = e.y;
      const over = p.x < e.x + PW && p.x + PW > e.x;
      const riding = p.support === e || (over && p.y + PH <= top + 0.01 && p.y + PH > y);
      Object.assign(e, { x, y, face });
      if (!riding) continue;
      const to = { x: p.x, y: y - PH, w: PW, h: PH };
      if (![...this.obstacles(p)].some((o) => hit(to, o))) p.y = to.y;
      this.moveX(p, dx);
    }
  }

  stepTwin() {
    const p = this.me, q = this.players[1];
    if (!q) return;
    const s = this.L.sections[this.section];
    this.awake ||= p.x >= (s.x + 1) * T; // a fejezet elejéig nem mozdul
    if (!this.awake) return;
    const { dir } = s.twin;
    q.input = dir > 0 ? p.input & 7
      : (p.input & JUMP) | (p.input & LEFT ? RIGHT : 0) | (p.input & RIGHT ? LEFT : 0);
    const plates = this.plates.filter((l) => l.id.startsWith(`${this.section}:`));
    this.met = plates.length ? plates.every((l) => l.active)
      : hit({ x: p.x - 3, y: p.y - 3, w: PW + 6, h: PH + 6 }, q);
    if (this.met) { this.players.length = 1; p.support = null; }
  }

  snapshot() {
    const s = super.snapshot();
    let k = 0;
    for (const e of s.e) if (e[3]) e[0] += 16 * (k++ - (s.e.filter((o) => o[3]).length - 1) / 2);
    s.ec = this.echoes.map((e) => [e.x, e.y, e.face, e.i < e.path.length ? 1 : 0]);
    s.rec = this.rec ? [this.rec.x, this.rec.y, this.rec.path.length / REC_MAX] : null;
    s.tg = this.blocks.indexOf(this.target());
    return s;
  }
}

export const SOLO_WORLDS = ['Árnyék', 'Ikrek', 'Bukfenc', 'Kavalkád', 'Visszhang', ...MAP_WORLDS, ...BIG_SOLO_WORLDS];
// Világonként 4 pálya, pályánként 5 fejezet (az utolsó két világban 8).
export const SOLO_LEVELS = [
  // I. Árnyék
  soloLevel('Az első árnyék', ['tarts', 1], ['lepcso', 1], ['mentokotel', 1], ['levego', 6], ['tarts', 2]),
  soloLevel('Várj meg!', ['ketajto', 0], ['felvono', 6], ['fuggofal'], ['levego', 7], ['lepcso', 3]),
  soloLevel('Levegőbe írva', ['levego', 6, 2], ['katapult'], ['mentokotel', 2], ['felvono', 9], ['szakadek', 9]),
  soloLevel('Hárman vagyok', ['letra'], ['ketajto', 6], ['levego', 7.5], ['tarts', 2, 10], ['szakadek', 10]),
  // II. Ikrek
  soloLevel('Tükörkép',
    ['tukor', { w: 20 }], ['tukor', { w: 24, pits: [[7, 2]] }],
    ['tukor', { w: 28, low: [[8, 2, 2]], pits: [[14, 2]], thorns: [[20, 2]] }],
    ['tukor', { w: 26, pits: [[6, 2], [17, 3]], low: [[13, 1, 1]] }],
    ['tukor', { w: 22, low: [[6, 2, 1]], pits: [[10, 2], [15, 4]] }]),
  soloLevel('Fejjel lefelé',
    ['plafon', { w: 20, a: 12, b: 12 }], ['plafon', { w: 26, a: 14, b: 17, low: [[9, 2]] }],
    ['plafon', { w: 24, high: [[7, 1, 1], [12, 2, 1]], a: 18, b: 16 }],
    ['plafon', { w: 26, low: [[6, 2, 1]], pits: [[9, 2]], high: [[14, 1, 1]], a: 18, b: 22 }],
    ['plafon', { w: 28, spikes: [[6, 1]], low: [[8, 1, 1]], high: [[10, 1, 1], [14, 1, 1]], a: 13, b: 16 }]),
  soloLevel('Félreértés',
    ['tukor', { w: 22, pits: [[6, 4], [13, 2]], low: [[11, 1, 1]], thorns: [[16, 2]] }],
    ['plafon', { w: 30, high: [[6, 1, 1], [8, 1, 1]], low: [[10, 1, 1]], a: 18, b: 20 }],
    ['tukor', { w: 24, pits: [[6, 3], [10, 2], [13, 4]] }],
    ['plafon', { w: 24, spikes: [[5, 2]], pits: [[9, 3]], high: [[14, 1, 1]], a: 14, b: 10 }],
    ['tukor', { w: 24, low: [[4, 2, 1], [8, 1, 2], [19, 2, 1]], pits: [[11, 2], [14, 4]] }]),
  soloLevel('Két fej, egy gondolat',
    ['plafon', { w: 28, pits: [[5, 2], [10, 2]], low: [[15, 2, 1]], spikes: [[18, 1]], a: 24, b: 22 }],
    ['tukor', { w: 30, thorns: [[4, 2], [8, 2]], pits: [[12, 4], [18, 4]] }],
    ['plafon', { w: 22, pits: [[5, 2], [14, 3]], low: [[10, 2, 1]], a: 8, b: 5 }],
    ['tukor', { w: 30, pits: [[5, 3], [15, 4]], low: [[11, 2, 2], [21, 1, 1]] }],
    ['plafon', { w: 20, low: [[4, 1, 1], [11, 1, 1], [15, 1, 1]], spikes: [[8, 1]], high: [[13, 1, 1]], a: 9, b: 6 }]),
  // III. Bukfenc
  soloLevel('Fel is út, le is út',
    ['bukfenc', { w: 22, pits: [[8, 7]] }], ['bukfenc', { w: 26, pits: [[6, 6], [18, 5]], spikes: [[13, 4]] }],
    ['bukfenc', { w: 22, low: [[12, 5, 2]], embers: [[7, 11]] }],
    ['bukfenc', { w: 24, key: 15, high: [[8, 4, 1]] }],
    ['bukfenc', { w: 32, pits: [[5, 6], [16, 6], [26, 4]], spikes: [[11, 4], [22, 3]] }]),
  soloLevel('Denevérjárat',
    ['bukfenc', { w: 30, low: [[8, 5, 1], [20, 5, 1]], high: [[14, 5, 1]] }],
    ['bukfenc', { w: 28, pits: [[7, 14]], high: [[12, 2, 1], [17, 2, 1]] }],
    ['bukfenc', { w: 28, spikes: [[7, 3], [13, 3], [19, 3]], embers: [[11.5, 11], [17.5, 11]] }],
    ['bukfenc', { w: 30, pits: [[6, 5], [22, 6]], low: [[14, 5, 1]], spikes: [[17, 4]] }],
    ['bukfenc', { w: 32, thorns: [[7, 5], [18, 5]], spikes: [[13, 4]], key: 21 }]),
  soloLevel('Tüskés ösvény',
    ['bukfenc', { w: 34, pits: [[6, 6], [15, 6], [24, 6]], spikes: [[12, 2], [21, 2]] }],
    ['bukfenc', { w: 30, pits: [[7, 16]], spikes: [[11, 2], [16, 2]], embers: [[14.5, 11]] }],
    ['bukfenc', { w: 32, low: [[8, 6, 1], [16, 6, 1]], high: [[12, 6, 1], [20, 6, 1]] }],
    ['bukfenc', { w: 30, thorns: [[6, 3], [12, 3], [18, 3]], spikes: [[9, 2], [15, 2]], key: 22 }],
    ['bukfenc', { w: 34, pits: [[6, 20]], high: [[10, 2, 2], [16, 1, 1], [20, 2, 2]], embers: [[14, 11], [18.5, 11]] }]),
  soloLevel('A feje tetejére állt torony',
    ['bukfenc', { w: 36, pits: [[5, 5], [12, 5], [19, 5], [26, 5]], spikes: [[9, 3], [16, 3], [23, 3]] }],
    ['bukfenc', { w: 32, low: [[7, 5, 1], [18, 5, 1]], high: [[12, 6, 1]], thorns: [[8, 2], [20, 3]], embers: [[10.5, 11]] }],
    ['bukfenc', { w: 32, pits: [[6, 18]], spikes: [[10, 2], [16, 2]], embers: [[14, 11], [21, 11]] }],
    ['bukfenc', { w: 34, low: [[9, 6, 1], [21, 6, 1]], high: [[15, 6, 1]], pits: [[17, 3]], key: 26 }],
    ['bukfenc', { w: 38, pits: [[5, 7], [16, 7], [27, 7]], spikes: [[12, 3], [23, 3]], high: [[8, 2, 1], [30, 2, 1]], embers: [[19.5, 11]] }]),
  // IV. Kavalkád: minden trükk együtt
  soloLevel('Cirkusz',
    ['bukfenc', { w: 30, pits: [[7, 6], [18, 6]], spikes: [[13, 3]], low: [[27, 3, 1]] }], ['tarts', 3, 9],
    ['tukor', { w: 22, pits: [[8, 3], [12, 2]] }], ['katapult'],
    ['plafon', { w: 30, pits: [[4, 3]], spikes: [[10, 1], [14, 2]], low: [[17, 1, 1]], a: 22, b: 20 }]),
  soloLevel('Fejtörő',
    ['mentokotel', 3], ['plafon', { w: 26, spikes: [[6, 1]], pits: [[10, 2]], low: [[15, 1, 1], [17, 2, 1]], high: [[19, 1, 1]], a: 8, b: 10 }],
    ['bukfenc', { w: 32, high: [[8, 6, 1], [20, 6, 1]], low: [[14, 6, 1]], embers: [[11, 11], [17, 11]] }],
    ['ketajto', 8], ['tukor', { w: 30, low: [[5, 2, 1]], pits: [[9, 4], [19, 3]], thorns: [[16, 2]] }]),
  soloLevel('Szédület',
    ['levego', 7, 2], ['plafon', { w: 24, pits: [[4, 3]], spikes: [[8, 2]], low: [[13, 1, 1], [15, 1, 1]], a: 9, b: 12 }],
    ['letra'], ['tukor', { w: 30, thorns: [[6, 2]], low: [[9, 1, 2]], pits: [[12, 2], [15, 4], [20, 2]] }],
    ['bukfenc', { w: 40, pits: [[6, 28]], spikes: [[10, 2], [17, 2], [24, 2]], high: [[14, 1, 1], [29, 2, 1]] }]),
  soloLevel('Az egyszemélyes torony',
    ['felvono', 10], ['plafon', { w: 20, low: [[5, 2, 1]], pits: [[7, 3]], spikes: [[13, 2]], a: 15, b: 11 }],
    ['bukfenc', { w: 40, pits: [[5, 6], [15, 6], [25, 6]], spikes: [[11, 3], [21, 3], [31, 2]], embers: [[8, 11], [18, 11], [28, 11]] }],
    ['tukor', { w: 26, low: [[8, 2, 2]], pits: [[12, 3], [17, 2]] }], ['szakadek', 11]),
  // V. Visszhang: megint az árnyék, nehezebben
  soloLevel('Duett', ['duett'], ['fenyjaro', 2, 3], ['ajtosor'], ['lepcso', 3], ['levego', 7, 2]),
  soloLevel('Lámpás a levegőben', ['fenyjaro', 5, 1], ['terasz'], ['duett', [0, 1, 0, 1, 0, 1]], ['mentokotel', 2], ['kolanc', 13]),
  soloLevel('Zenekar', ['duett', [1, 0, 1, 0, 1, 0]], ['letra'], ['ajtosor'], ['fenyjaro', 4, 3], ['katapult']),
  soloLevel('Az utolsó felvétel', ['terasz'], ['kolanc', 14], ['duett', [0, 1, 0, 1, 0, 1, 0, 1]], ['szakadek', 11], ['fenyjaro', 5, 1]),
  ...[...MAP_LEVELS, ...BIG_SOLO_LEVELS].map((l) => soloLevel(...l)),
];
