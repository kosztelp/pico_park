// A nagy világok fejezettípusai: fénysugár, kötél, ágyú, buborék, óriáskerék, árnymanók, tornyok és a Nagy Moly.
// A mezők leírása a levels.js elején van. Az első paraméter itt is a létszám (egyedül is játszható típusoknál 1 is lehet).
const G = 19;
const floor = (x, w) => [x, G, w, 3];
const water = (x, w) => [x, 20.5, w, 1.5];
const range = (m, f) => Array.from({ length: m }, (_, i) => f(i));
const wall = (x, top) => [x, 0, 1, top];
const door = (x, on, more) => ({ on, x, y: 14, w: 1, h: 5, ...more });
// Torony jobb fala: a tetején (top) lehet átmenni; onnan le kell ugrani a mécseshez.
const shaft = (x, top) => [x, top, 1, G - top];

// Mekkora sebességgel kell kilőni a fokban, hogy dx-szel arrébb és dy-nal feljebb (csempe) érjen le. Ugyanúgy lép, mint a sim.js.
function aim(a, dx, dy) {
  const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
  let lo = 5, hi = 30;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    let x = 0, y = 0, vy = -v * s;
    do { x += v * c; vy = Math.min(12, vy + 0.55); y += vy; } while (vy < 0 || y < -dy * 32);
    if (vy > 0 && x < dx * 32) lo = v; else hi = v;
  }
  return lo;
}

// Négy tükör: fent balról jön a fény, le, jobbra, fel, és a szembe. A bits szerint van elrontva.
const mirrorPart = (x, bits, id) => ({
  beams: [{ x: x + 1.5, y: 9.5, dx: 1, dy: 0 }],
  mirrors: [[8, 9.5, 1], [8, 16.4, 1], [17, 16.4, 0], [17, 9.5, 0]].map(([mx, y, ok], i) => ({ x: x + mx, y, turn: bits >> i & 1 ? 1 - ok : ok })),
  eyes: [{ id, x: x + 22, y: 9.5, latch: true }],
  planks: [[x + 5.9, 16.8, 2.6], [x + 9.2, 14.6, 2.6], [x + 5, 12.4, 2.6], [x + 13.2, 14.6, 2.6], [x + 17.4, 12.4, 3.6]],
});
const impPart = (x, id) => ({
  solids: [[x + 18, 17, 3, 2]], planks: [[x + 13, 16.6, 2.5]], imps: [{ x: x + 15.5, y: 18.3 }],
  plates: [{ id, x: x + 10.5, y: G, w: 1.6, need: 1, imp: true, latch: true }],
});
const join = (...parts) => {
  const out = {};
  for (const p of parts) for (const [k, v] of Object.entries(p)) out[k] = Array.isArray(v) ? [...(out[k] || []), ...v] : v;
  return out;
};

export const BIG_SECTIONS = {
  fenyut: {
    trick: 'tukor',
    hint: 'Felvillanással (E) elfordítod a legközelebbi tükröt. Vezesd a fényt a szembe, az nyitja a kaput!',
    make: (n, ...bits) => {
      const m = bits.length, W = 28;
      return join({ w: W * m + 1, solids: [floor(0, W * m + 1), ...range(m, (j) => wall(W * j + 26, 14))], gates: range(m, (j) => door(W * j + 26, [`a${j}`])) },
        ...bits.map((b, j) => mirrorPart(W * j, b, `a${j}`)));
    },
  },
  arnyek: {
    hint: 'Ez a szem a sötétet szereti. Álljon valaki a fény útjába, a többiek menjenek! A láda is vet árnyékot.',
    make: (n, k = 1) => {
      const y = G - 0.5 - 0.94 * Math.min(k, Math.max(0, Math.floor(n / 2) - 1));
      return {
        w: 44, solids: [floor(0, 33.8), [33.8, 21, 2.5, 1], floor(36.3, 7.7), wall(15, 14), wall(41, 14)],
        beams: [{ x: 8, y, dx: 1, dy: 0 }, { x: 18, y, dx: 1, dy: 0 }, { x: 35, y: 6, dx: 0, dy: 1 }],
        eyes: [{ id: 'a', x: 12.5, y, dark: true }, { id: 'b', x: 22.5, y, dark: true }, { id: 'c', x: 35, y: 20.5, dark: true }],
        blocks: [{ x: 27, y: 17, w: 2, h: 2, need: 'all' }],
        gates: [door(15, ['a', 'b']), door(41, ['c'])],
      };
    },
  },
  zsilip: {
    trick: 'tukor',
    hint: 'A tükör egyszerre csak az egyik kaput nyitja. Valaki maradjon kint, és fordítsa el (E), amikor a többiek bent vannak!',
    make: (n, m = 1) => {
      const W = 29;
      return {
        w: W * m, solids: [floor(0, W * m), ...range(m, (j) => [wall(W * j + 15, 14), wall(W * j + 22, 14)]).flat()],
        beams: range(m, (j) => ({ x: W * j + 9, y: 5, dx: 0, dy: 1 })), mirrors: range(m, (j) => ({ x: W * j + 9, y: 15.5, turn: j % 2 })),
        eyes: range(m, (j) => [{ id: `a${j}`, x: W * j + 4, y: 15.5 }, { id: `b${j}`, x: W * j + 13.5, y: 15.5 }]).flat(),
        plates: range(m, (j) => ({ id: `p${j}`, x: W * j + 25, y: G, w: 1.6, need: 1, latch: true })),
        gates: range(m, (j) => [door(W * j + 15, [`a${j}`, `p${j}`]), door(W * j + 22, [`b${j}`, `p${j}`])]).flat(),
      };
    },
  },
  kotelfal: {
    hint: 'Össze vagytok kötve! Emeljetek fel valakit, aztán ugorjatok, és tartsátok nyomva: aki fent áll, felhúz.',
    make: (n, m = 2) => ({
      w: 14 + 7 * m, rope: 7, untie: [7 + 7 * m, 0], solids: [floor(0, 10), ...range(m, (j) => [10 + 7 * j, 16 - 3 * j, 7, 6 + 3 * j]), floor(10 + 7 * m, 4)],
    }),
  },
  koteltorony: {
    hint: 'Kötélen a magasba! Az első a társa fejéről jut fel, a többit felhúzza: ugorj, és tartsd nyomva.',
    make: (n, m = 6) => {
      const top = G - 3.1 * m;
      return {
        w: 20, tall: Math.max(0, Math.ceil(8 - top)), rope: 7, untie: [12, top], solids: [floor(0, 20), shaft(12, top)],
        planks: range(m, (i) => (i === m - 1 ? [2, G - 3.1 * (i + 1), 10] : [i % 2 ? 1 : 3.5, G - 3.1 * (i + 1), 7.5])),
      };
    },
  },
  kotelhid: {
    hint: 'Egyszerre csak egy ember ugorjon, a többi tartja a kötelet. Aki leesik, lóg: ugrással visszahúzzátok.',
    make: (n, m = 4, gap = 3) => {
      // Magasan van, hogy aki a kötélen lóg, ne érjen vízbe.
      const s = 2.2 + gap, end = 23 + gap + m * s;
      return {
        w: end + 10, rope: s + 1.6, untie: [end, 0], solids: [floor(0, 23), ...range(8, (i) => [7 + 1.2 * i, 18 - i, i < 7 ? 1.2 : 7.6, 1 + i]), ...range(m, (i) => [23 + gap + i * s, 11 - [0, 1, 0.5, 1.5][i % 4], 2.2, 12]), [end, 11, 6, 11], floor(end + 6, 4)],
        water: [water(23, gap), ...range(m, (i) => water(23 + gap + i * s + 2.2, gap))],
      };
    },
  },
  agyu: {
    trick: 'lo',
    hint: 'Mássz az ágyúba! A társad felvillanással (E) lő ki. Ugrással ki tudsz szállni.',
    make: (n, m = 2, gap = 10, swing = 0) => {
      const s = gap + 9, a = 55, v = aim(a, gap + 5.2, -0.3);
      return {
        w: 9 + m * s, solids: [floor(0, 9), ...range(m, (j) => floor(9 + gap + j * s, 9))], water: range(m, (j) => water(9 + j * s, gap)),
        guns: range(m, (j) => ({ x: 7.8 + j * s, y: 18.2, a: a + swing, v, ...(swing && { b: a - swing, period: 260 }) })),
        embers: swing ? [] : range(Math.min(m, 2), (j) => [7.8 + j * s + (gap + 5.2) / 2, 18.2 - (gap + 5.2) / 4 * Math.tan(a * Math.PI / 180) + 0.3]),
      };
    },
  },
  agyutorony: {
    trick: 'lo',
    hint: 'Ágyúról ágyúra, fel a torony tetejére! Aki kint van, az lő (E).',
    make: (n, m = 3) => {
      const top = G - 7 * m;
      return {
        w: 27, tall: Math.max(0, Math.ceil(12 - top)), solids: [floor(0, 27), shaft(18, top), ...range(m, (j) => [j % 2 ? 0 : 12, G - 7 * (j + 1), 6, 1])],
        guns: range(m, (j) => ({ x: j % 2 ? 16.2 : j ? 1.8 : 8.2, y: G - 7 * j - 0.8, a: j % 2 ? 115 : j ? 65 : 78, v: j ? aim(65, 13, 6.7) : aim(78, 6.8, 6.7) })),
      };
    },
  },
  buborek: {
    hint: 'Lépj a buborékba, és kormányozd felfelé a tüskék közt! Ugrásra kipukkad.',
    make: (n, m = 3) => {
      const top = 11 - 6.5 * m, bars = range(m, (i) => {
        const y = 12 - 6.5 * i, hole = [2.4, 8, 5, 8, 2.4][i % 5]; // a rés bal széle, 3.6 széles
        return [[0, y, hole, 0.5], ...(hole + 3.6 < 11.9 ? [[hole + 3.6, y, 12 - hole - 3.6, 0.5]] : [])];
      }).flat(), count = 2 + Math.ceil(m / 2);
      return {
        w: 21, tall: Math.max(0, Math.ceil(8 - top)), solids: [floor(0, 21), shaft(12, top)], thorns: bars,
        bubbles: range(count, (i) => ({ x: 8, y: 18.4, to: top - 2.2, period: 240 * count, phase: 240 * i })),
      };
    },
  },
  kerek: {
    hint: 'Óriáskerék! Lépj fel, ha egy ülés ideér, és szállj le a túloldalon.',
    make: (n, m = 1, period = 560) => {
      const W = 14, end = 8 + m * W;
      return {
        w: end + 6, solids: [floor(0, 8), ...range(m - 1, (j) => [8 + W * (j + 1) - 1.5, G, 3, 3]), floor(end, 6)], water: [water(8, end - 8)],
        movers: range(m, (j) => range(4, (i) => ({ x: 8 + W * j + 7 - 1.25, y: G - 1.5, w: 2.5, ring: 5.2, period, phase: i / 4 }))).flat(),
      };
    },
  },
  torony: {
    hint: 'Fel a torony tetejére, aztán ugorj le a túloldalon a mécseshez!',
    make: (n, m = 9, flood = 0, seed = 0) => {
      const top = G - 2 * m;
      const at = (i) => [1.5, 5.4, 9.3, 5.4][(i + seed) % 4], soft = (i) => flood || seed ? i % 4 === 2 && i < m - 1 : false, moves = (i) => i % 5 === 3 && i < m - 1;
      const all = range(m, (i) => [at(i), G - 2 * (i + 1), 3, i]);
      return {
        w: 22, tall: Math.max(0, Math.ceil(8 - top)), solids: [floor(0, 22), shaft(14, top)], ...(flood && { flood: { v: flood, w: 14, to: top + 3 } }),
        planks: [...all.filter(([, , , i]) => !soft(i) && !moves(i)).map((v) => v.slice(0, 3)), [at(m - 1) + 3, top, 11 - at(m - 1)]],
        crumbles: all.filter(([, , , i]) => soft(i) && !moves(i)).map((v) => v.slice(0, 3)),
        movers: all.filter(([, , , i]) => moves(i)).map(([x, y, w]) => ({ x: x - 0.6, y, w, dx: 1.2, period: 200, phase: 0 })),
      };
    },
  },
  mano: {
    hint: 'Az árnymanó fél a fénytől, és elszalad előled. Kerülj mögé, és tereld a csapdába!',
    make: (n, m = 1) => {
      const W = 28;
      return join({ w: W * m, solids: [floor(0, W * m), ...range(m, (j) => wall(W * j + 23, 14))], gates: range(m, (j) => door(W * j + 23, [`a${j}`])) },
        ...range(m, (j) => impPart(W * j, `a${j}`)));
    },
  },
  terem: {
    trick: 'tukor',
    hint: 'Három zár egy kapun: a tükrök fénye, a manó a csapdában és a torony a lapon. Osszátok szét a munkát!',
    make: (n, bits = 6) => join(
      { w: 62, solids: [floor(0, 62), [47.5, 17, 2, 2], wall(57, 14)] },
      impPart(0, 'm'), mirrorPart(22, bits, 'f'),
      { plates: [{ id: 't', x: 51, y: G, w: 0.7, need: Math.min(n, 2), latch: true }], gates: [door(57, ['m', 'f', 't'], { all: true })] }),
  },
  moly: {
    trick: 'csali',
    hint: 'A Nagy Moly arra repül, aki felvillan (E). Állj egy kristályhoz, csald oda, és ugorj el, amikor remeg!',
    make: (n, m = 3, high = 0) => {
      const W = 12 + 8 * m, xs = range(m, (i) => 12 + 8 * i), up = xs.map((_, i) => (high && i % 2 ? 2 : 0));
      return {
        w: W, solids: [floor(0, W), ...xs.flatMap((x, i) => (up[i] ? [[x - 2, G - 2, 4, 2]] : [])), wall(W - 1, 14)],
        crystals: xs.map((x, i) => ({ x, y: G - up[i] })), gates: [door(W - 1, ['moly'])],
      };
    },
  },
};

export const BIG_WORLDS = ['Tükörváros', 'Felhővár', 'Molyfészek'];
// Kilenc-tíz fejezetes óriáspályák.
export const BIG_LEVELS = [
  // XI. Tükörváros
  ['Tört fény', ['fenyut', 2], ['kotelfal', 2], ['mano', 1], ['arnyek', 1], ['kotelhid', 3], ['valto', 2], ['zsilip', 1], ['torony', 7], ['fenyut', 9]],
  ['Kötéltánc', ['kotelfal', 3], ['kotelhid', 4], ['oszlopok', 5, 2, 3], ['koteltorony', 4], ['fenyut', 5], ['fuggo', 2, 2], ['kotelhid', 5], ['mano', 2], ['koteltorony', 6]],
  ['Manófogó', ['mano', 1], ['zsilip', 1], ['libikoka', 2], ['mano', 2], ['terem', 6], ['jeg', 5, 4, 3], ['arnyek', 1], ['mano', 2, { dark: true }], ['terem', 11]],
  ['Üvegpalota', ['zsilip', 2], ['fenyut', 7, 12], ['szinhid', 5], ['arnyek', 2], ['portalok', 1, 2, 0], ['torony', 10, 0, 1], ['fenyut', 13, { dark: true }], ['kotelfal', 4], ['terem', 5]],
  ['Fényőrség', ['arnyek', 2], ['koteltorony', 6], ['fuggony'], ['zsilip', 2], ['furesz', 5, 130], ['fenyut', 11, 6], ['mano', 2], ['kotelhid', 6], ['pallok', 5, 2.5], ['terem', 15]],
  ['A tükrök ura', ['fenyut', 15, 10], ['kotelfal', 4], ['terem', 9, { dark: true }], ['valtofeny', 6], ['zsilip', 3], ['koteltorony', 8], ['arnyek', 2, { dark: true }], ['kotelhid', 7], ['mano', 3], ['moly', 3]],
  // XII. Felhővár
  ['Ágyúszó', ['agyu', 1], ['kerek', 1], ['torony', 8], ['agyu', 2], ['buborek', 2], ['trambulin', 4], ['agyutorony', 1], ['kotelfal', 3], ['agyu', 2, 12]],
  ['Buborékút', ['buborek', 2], ['agyu', 2, 11], ['portalkapu', 2], ['buborek', 3], ['kerek', 2], ['fenyhid', 8, 1], ['torony', 11, 0, 2], ['agyutorony', 3], ['buborek', 4]],
  ['Óriáskerék', ['kerek', 2], ['libikoka', 2], ['agyu', 2, 10, 14], ['kerek', 3], ['torony', 10, 0.25], ['szalag', 4, 2.4], ['buborek', 3], ['merleg', 6], ['kerek', 3, 460]],
  ['Emelkedő ár', ['torony', 9, 0.25], ['komp', 3], ['agyutorony', 3], ['koteltorony', 6], ['torony', 12, 0.28, 1], ['oszlopok', 5, 2.5, 6, { grav: 0.45 }], ['buborek', 4], ['torony', 14, 0.28, 2], ['kerek', 2]],
  ['Vihar a várban', ['szel', 16], ['agyu', 3, 11], ['buborek', 4, { dark: true }], ['zsilip', 2], ['torony', 13, 0.3, 3], ['futas', 7, 3], ['agyutorony', 3], ['kerek', 3, 460], ['terem', 7], ['agyu', 2, 10, 16]],
  ['A felhők tornya', ['agyutorony', 3], ['kerek', 4], ['koteltorony', 8], ['agyu', 3, 12], ['torony', 16, 0.3, 1], ['helycsere', 4], ['buborek', 5], ['arnyek', 2], ['agyutorony', 5], ['moly', 4, 1]],
  // XIII. Molyfészek
  ['Szárnysuhogás', ['moly', 2], ['mano', 2, { dark: true }], ['agyu', 2, 11], ['fenyut', 9, 6], ['omlo', 8, 1.5], ['koteltorony', 6], ['terem', 13], ['buborek', 3], ['moly', 3]],
  ['Selyemfonal', ['kotelhid', 7], ['kotelfal', 4], ['fuggony', { dark: true }], ['koteltorony', 8], ['zsilip', 2, { dark: true }], ['agyutorony', 3], ['kotelhid', 6, { dark: true }], ['kerek', 2], ['moly', 3, 1]],
  ['Bábok közt', ['terem', 6, { dark: true }], ['torony', 12, 0.28, 2], ['mano', 3], ['felenk', 7, 1.5], ['arnyek', 2, { dark: true }], ['buborek', 4], ['fenyut', 15, 5], ['agyu', 3, 10, 14], ['moly', 4]],
  ['A fény íze', ['moly', 3, 1], ['valtofeny', 7, 2], ['agyu', 3, 12], ['koteltorony', 8, { dark: true }], ['zsilip', 3], ['torony', 15, 0.3, 3], ['portalok', 2, 0, 1, 2], ['kerek', 4, 460], ['terem', 11, { dark: true }], ['moly', 4]],
  ['Felfalt csillagok', ['futas', 9, 2], ['agyutorony', 5], ['mano', 3, { dark: true }], ['kotelhid', 8], ['fenyut', 13, 11, { dark: true }], ['buborek', 5], ['helycsere', 4, { dark: true }], ['torony', 16, 0.32], ['terem', 14], ['moly', 5, 1]],
  ['Az utolsó láng', ['torony', 18, 0.32, 1], ['zsilip', 3, { dark: true }], ['agyu', 4, 11], ['koteltorony', 10], ['terem', 15, { dark: true }], ['kerek', 5, 460], ['arnyek', 2], ['buborek', 6], ['agyutorony', 5], ['moly', 6, 1]],
];

// A régi pályák új, hetedik és nyolcadik fejezete (az első világ rövid marad, az a bevezető).
const EXTRA = [
  // II. Erdő
  [['mano', 1], ['torony', 6]], [['kotelfal', 2], ['torony', 7]], [['mano', 1], ['agyu', 1]], [['fenyut', 1], ['kotelfal', 2]], [['torony', 8], ['kotelhid', 3]], [['mano', 2], ['koteltorony', 4]],
  // III. Parázs
  [['agyu', 1], ['torony', 8, 0.22]], [['kerek', 1], ['fenyut', 3]], [['zsilip', 1], ['agyutorony', 1]], [['kotelfal', 3], ['torony', 9, 0.25]], [['agyu', 2], ['mano', 2]], [['terem', 2], ['torony', 10, 0.25]],
  // IV. Délibáb
  [['fenyut', 5], ['arnyek', 1]], [['zsilip', 1], ['fenyut', 6]], [['mano', 2], ['arnyek', 1]], [['kerek', 1], ['terem', 4]], [['kotelhid', 5], ['zsilip', 2]], [['fenyut', 7, 9], ['terem', 10]],
  // V. Éjfél
  [['torony', 9, 0, 1], ['mano', 2, { dark: true }]], [['agyu', 2, 11], ['fenyut', 10, { dark: true }]], [['koteltorony', 5], ['arnyek', 2]], [['kotelhid', 5], ['terem', 8, { dark: true }]], [['agyutorony', 3], ['zsilip', 2]], [['torony', 12, 0.28], ['moly', 2]],
  // VI. Vásár
  [['agyu', 1], ['kerek', 1]], [['kerek', 2], ['mano', 1]], [['agyu', 2], ['zsilip', 1]], [['kotelfal', 3], ['agyutorony', 1]], [['kotelhid', 5], ['kerek', 2]], [['agyu', 2, 10, 12], ['terem', 3]],
  // VII. Jégmező
  [['torony', 7], ['kotelfal', 2]], [['zsilip', 1], ['kotelhid', 4]], [['fenyut', 3], ['koteltorony', 4]], [['mano', 2], ['agyu', 2]], [['fenyut', 12, { dark: true }], ['torony', 10, 0, 1]], [['koteltorony', 6], ['moly', 2]],
  // VIII. Óramű
  [['kerek', 1], ['torony', 8]], [['fenyut', 6], ['kerek', 2]], [['zsilip', 2], ['agyu', 2]], [['kerek', 3], ['mano', 2]], [['terem', 5, { dark: true }], ['kerek', 2, 460]], [['kerek', 3, 460], ['agyutorony', 3]],
  // IX. Mélytenger
  [['buborek', 1], ['fenyut', 2]], [['mano', 1, { dark: true }], ['buborek', 2]], [['buborek', 2], ['terem', 6]], [['torony', 10, 0.25], ['buborek', 3]], [['buborek', 3, { dark: true }], ['arnyek', 1, { dark: true }]], [['buborek', 4], ['moly', 3]],
  // X. Csillagköz
  [['agyu', 2], ['buborek', 2]], [['kerek', 2], ['agyutorony', 1]], [['zsilip', 2], ['torony', 11, 0.25, 1]], [['mano', 2, { dark: true }], ['agyutorony', 3]], [['agyu', 3, 11], ['terem', 12]], [['koteltorony', 7], ['moly', 4]],
];
export const MORE = Object.fromEntries(EXTRA.map((pair, i) => [i + 6, pair]));

// ---------- egyedül ----------
// Ugyanezek az elemek egy játékossal; ami két embert kíván (kötél, árnyék, zsilip), az kimarad.
// mode 'nagy': a trükk gombja itt is felvillanás, vagyis tükröt fordít, ágyút süt el, molyt csalogat.
const ALONE = {
  fenyut: 0, mano: 0, torony: 0, kerek: 0, buborek: 0, terem: 'Három zár egy kapun: a tükrök fénye, a manó a csapdában és a lap. Bármilyen sorrendben jó!', moly: 0,
  agyu: 'Mássz az ágyúba, és süsd el, amikor jó felé néz! Ugrással ki tudsz szállni.',
  agyutorony: 'Ágyúról ágyúra, fel a torony tetejére!',
};
export const BIG_SOLO_SECTIONS = Object.fromEntries(Object.entries(ALONE).map(([type, hint]) => {
  const { make, trick, hint: own } = BIG_SECTIONS[type];
  return [type, { big: true, ...(trick && { mode: 'nagy', trick }), hint: hint || own, make: (...args) => make(1, ...args) }];
}));
export const BIG_SOLO_WORLDS = ['Égi torony', 'Szürkület'];
// Nyolcfejezetes pályák, világonként négy.
export const BIG_SOLO_LEVELS = [
  // XI. Égi torony
  ['Felfelé', ['torony', 6], ['agyu', 1], ['kerek', 1], ['buborek', 1], ['torony', 8, 0, 1], ['agyutorony', 1], ['buborek', 2], ['kerek', 2]],
  ['Puskapor', ['agyu', 2], ['fenyut', 2], ['torony', 9, 0.25], ['agyutorony', 1], ['agyu', 2, 11], ['buborek', 3], ['kerek', 2], ['agyutorony', 3]],
  ['Vízözön', ['buborek', 2], ['torony', 10, 0.28], ['kerek', 3], ['agyu', 2, 10, 12], ['fenyut', 9], ['torony', 12, 0.3, 2], ['buborek', 4], ['agyutorony', 3]],
  ['A felhők fölött', ['kerek', 3, 460], ['agyutorony', 3], ['torony', 13, 0.32, 3], ['agyu', 3, 11], ['buborek', 4, { dark: true }], ['fenyut', 7, 12], ['torony', 16, 0.35, 1], ['agyutorony', 5]],
  // XII. Szürkület
  ['Manójárás', ['mano', 1], ['fenyut', 5], ['torony', 8], ['mano', 2], ['terem', 2], ['kerek', 2], ['fenyut', 6, 9], ['moly', 2]],
  ['Fényfogó', ['fenyut', 7], ['mano', 2, { dark: true }], ['agyu', 2, 12], ['terem', 6], ['buborek', 3], ['fenyut', 11, { dark: true }], ['torony', 12, 0.3], ['moly', 3]],
  ['Porlepte szárnyak', ['moly', 2, 1], ['terem', 9], ['agyutorony', 3], ['mano', 3], ['fenyut', 13, 10], ['kerek', 3, 460], ['terem', 5, { dark: true }], ['moly', 4]],
  ['Egyedül a Nagy Moly ellen', ['terem', 15], ['torony', 14, 0.35, 2], ['fenyut', 15, 6, { dark: true }], ['agyu', 3, 10, 14], ['mano', 3, { dark: true }], ['buborek', 5], ['agyutorony', 5], ['moly', 6, 1]],
];
