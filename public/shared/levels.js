// Pályák. Egy pálya 6 fejezetből áll, minden fejezet végén mécses (ellenőrzőpont) van.
// Koordináták csempében (1 csempe = 32 px), y lefelé nő, a pálya 22 magas, a talaj teteje y = 19.
//
// Egy fejezet a saját bal szélétől számol, és ezeket adhatja vissza:
//   w        szélesség (utána jön automatikusan a mécses és a fejezetkapu)
//   solids, water: [x, y, w, h]      embers: [x, y]
//   plates:  {id, x, y, w, need, latch}      latch = benyomva marad
//   gates:   {on, x, y, w, h, low}           low = lesüllyedő, átmászható kapu
//   blocks:  {x, y, w, h, need}
//   lights:  [x, y, w]   legalább ketten kellenek a közelébe
//   crumbles:[x, y, w]   rálépés után leomlik, majd visszanő
//   shy:     [x, y, w]   félénk palló: csak egyetlen lámpást tart el a közelben
//   hidden:  [x, y, w, h]   láthatatlan kő, csak felvillanás mutatja meg
//   winds:   [x, w]      balra fújó szél, láda mögött szélárnyék van
//   seqs:    {id, plates, order, window, secret}   lapok sorrendje; window: ennyi lépésen belül kell
//   thorns:  [x, y, w, h]   tüske
//   heavy:   [x, y]      nehéz parázs, a vivője alig tud ugrani
//   lifts:   {x, y, w, to, need} vagy {x, y, w, to, on}   on = nyomólap mozgatja
// Az első paraméter mindig a létszám (n), hogy a tornyok magassága ahhoz igazodjon.

const G = 19;
const floor = (x, w) => [x, G, w, 3];
const water = (x, w) => [x, 20.5, w, 1.5];
// k ember fejéről épp elérhető magasság (k-1 emberéről még nem)
const below = (n, k) => Math.min(k, n - 1);
const reach = (n, k) => below(n, k) + 2;
const range = (m, f) => Array.from({ length: m }, (_, i) => f(i));
const wall = (x, top) => [x, 0, 1, top];

export const SECTIONS = {
  // Kapu, amin csak toronyból lehet átjutni.
  toronykapu: {
    hint: 'Álljatok egymás fejére, úgy átértek a kapun. A túloldali lap kinyitja.',
    make: (n, k = 1, m = 1) => ({
      w: 21 + 12 * (m - 1), solids: [floor(0, 21 + 12 * (m - 1))],
      gates: range(m, (j) => ({ on: [`a${j}`], x: 14 + 12 * j, y: G - reach(n, k), w: 1, h: reach(n, k), low: true })),
      plates: range(m, (j) => ({ id: `a${j}`, x: 17 + 12 * j, y: G, w: 2, need: 1, latch: true })),
    }),
  },
  // Ajtók, amiket mindig tartania kell valakinek.
  valto: {
    hint: 'A lap csak addig nyitja a kaput, amíg áll rajta valaki. Váltsátok egymást!',
    make: (n, m = 1) => ({
      w: 21 + 12 * (m - 1),
      solids: [floor(0, 21 + 12 * (m - 1)), ...range(m, (j) => wall(14 + 12 * j, 14))],
      gates: range(m, (j) => ({ on: [`a${j}`, `b${j}`], x: 14 + 12 * j, y: 14, w: 1, h: 5 })),
      plates: range(m, (j) => [
        { id: `a${j}`, x: 10 + 12 * j, y: G, w: 2, need: 1 },
        { id: `b${j}`, x: 17 + 12 * j, y: G, w: 2, need: 1 },
      ]).flat(),
    }),
  },
  // Láda mint lépcső.
  szikla: {
    hint: 'A ládát csak együtt bírjátok el. Toljátok a sziklához, és lépjetek fel róla!',
    make: () => ({
      w: 29, solids: [floor(0, 29), [21, 15, 6, 4]], embers: [[25, 14]],
      blocks: [{ x: 10, y: 17, w: 2, h: 2, need: 'all' }],
    }),
  },
  // Láda és torony együtt.
  ladatorony: {
    hint: 'A láda önmagában kevés. Építsetek rá tornyot!',
    make: () => ({
      w: 28, solids: [floor(0, 28)],
      blocks: [{ x: 10, y: 17, w: 2, h: 2, need: 'all' }],
      gates: [{ on: ['a'], x: 21, y: 14, w: 1, h: 5, low: true }],
      plates: [{ id: 'a', x: 24, y: G, w: 2, need: 1, latch: true }],
    }),
  },
  // Láda a gödörbe, ott nyomja a lapot.
  godor: {
    hint: 'A láda is le tud nyomni egy lapot. Toljátok a gödörbe!',
    make: (n, m = 1) => {
      const w = 27 + 17 * (m - 1), solids = [], cuts = range(m, (j) => 17 + 17 * j);
      let x = 0;
      for (const c of cuts) { solids.push(floor(x, c - x), [c, 21, 2.5, 1], wall(c + 6, 14)); x = c + 2.5; }
      solids.push(floor(x, w - x));
      return {
        w, solids,
        blocks: cuts.map((c) => ({ x: c - 7, y: 17, w: 2, h: 2, need: 'all' })),
        plates: cuts.map((c, j) => ({ id: `a${j}`, x: c, y: 21, w: 2.5, need: 1 })),
        gates: cuts.map((c, j) => ({ on: [`a${j}`], x: c + 6, y: 14, w: 1, h: 5 })),
      };
    },
  },
  // Fénypalló: hossz, hézag, hullámzás, és magasan lógó parázs (k ember fejéről érhető el).
  fenyhid: {
    hint: 'A fénypalló csak akkor tart meg, ha legalább ketten vagytok a közelében.',
    make: (n, len = 6, gap = 0, wave = 0, k = 0) => {
      const step = 2 + gap, y = (i) => G - (wave ? [0, 1, 2, 1][i % 4] : 0);
      const end = 8 + gap + len * step, mid = Math.floor(len / 2);
      const h = k ? 1.4 + below(n, k) * 0.95 + 2.5 : 1;
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        lights: range(len, (i) => [8 + gap + i * step, y(i), 2]),
        embers: [[8 + gap + mid * step + 1, y(mid) - h]],
      };
    },
  },
  // Közös lift, fent polc a parázzsal.
  lift: {
    hint: 'A lift akkor indul, ha mindenki rajta áll. A parázshoz fel kell emelni valakit.',
    make: (n, h = 7, k = 1) => ({
      w: 32, solids: [floor(0, 9), [9, 20, 6, 2], [15, G - h, 14, h + 3], [21, G - h - reach(n, k), 3, 1], floor(29, 3)],
      embers: [[22.5, G - h - reach(n, k) - 0.8]],
      lifts: [{ x: 9, y: G, w: 6, to: G - h, need: 'all' }],
    }),
  },
  // Ugrálós rész oszlopokon.
  oszlopok: {
    hint: 'Oszlopról oszlopra! Aki vízbe esik, a mécsesnél kezdi újra.',
    make: (n, count = 4, pw = 3, gap = 3) => {
      const y = (i) => G - [0, 1, 2, 1, 0, 2][i % 6];
      const step = pw + gap, end = 8 + gap + count * step;
      const mid = Math.floor(count / 2);
      return {
        w: end + 3, solids: [floor(0, 8), ...range(count, (i) => [8 + gap + i * step, y(i), pw, 22 - y(i)]), floor(end, 3)],
        water: [water(8, gap), ...range(count, (i) => water(8 + gap + i * step + pw, gap))],
        embers: [[8 + gap + mid * step + pw / 2, y(mid) - 1.2]],
      };
    },
  },
  // Keskeny lap, amire csak toronyban fértek rá.
  toronylap: {
    hint: 'A keskeny lapon egyszerre csak egy lámpás fér el. A többiek másszanak a fejére!',
    make: (n, k = 2) => ({
      w: 21, solids: [floor(0, 21), [9.5, 17, 2, 2], wall(17, 14)],
      plates: [{ id: 'a', x: 13, y: G, w: 0.7, need: Math.min(n, k), latch: true }],
      gates: [{ on: ['a'], x: 17, y: 14, w: 1, h: 5 }],
    }),
  },
  // Egyikük fent, a többiek lent.
  emelet: {
    hint: 'Valakit emeljetek fel az emeletre. Ő fentről, ti lentről nyittok ajtót egymásnak.',
    make: (n, k = 1) => {
      const y = G - reach(n, k);
      return {
        w: 25, solids: [floor(0, 25), [9, y, 9, 1], wall(17, y - 4)],
        plates: [{ id: 'a', x: 12, y, w: 2, need: 1 }, { id: 'b', x: 20, y: G, w: 2, need: 1 }],
        gates: [
          { on: ['a'], x: 17, y: y + 1, w: 1, h: G - y - 1 },
          { on: ['b'], x: 17, y: y - 4, w: 1, h: 4 },
        ],
      };
    },
  },
  // Omló kövek.
  omlo: {
    hint: 'Ezek a kövek leomlanak alattatok, aztán visszanőnek. Ne álljatok meg!',
    make: (n, len = 5, gap = 0, wave = 0) => {
      const step = 2 + gap, end = 8 + gap + len * step;
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        crumbles: range(len, (i) => [8 + gap + i * step, G - (wave ? [0, 1, 2, 1][i % 4] : 0), 2]),
      };
    },
  },
  // A liftet más kezeli, mint aki utazik rajta.
  liftkezelo: {
    hint: 'A liftet nyomólap mozgatja. Aki lent marad, azt fentről tudjátok felhozni.',
    make: (n, h = 6) => ({
      w: 30, solids: [floor(0, 14), [14, 20, 5, 2], [19, G - h, 9, h + 3], floor(28, 2)],
      plates: [{ id: 'a', x: 8, y: G, w: 1.5, need: 1 }, { id: 'b', x: 23, y: G - h, w: 2, need: 1 }],
      lifts: [{ x: 14, y: G, w: 5, to: G - h, on: ['a', 'b'] }],
    }),
  },
  // Magas perem: az első toronyból jut fel, és ő emeli fel a többieket.
  perem: {
    hint: 'Emeljetek fel valakit a peremre. Ő aztán felviszi a többieket.',
    make: (n, k = 1) => {
      const h = reach(n, k);
      return {
        w: 26, solids: [floor(0, 8), [8, 20, 6, 2], [14, G - h, 10, h + 3], floor(24, 2)],
        plates: [{ id: 'a', x: 19, y: G - h, w: 2, need: 1 }],
        lifts: [{ x: 8, y: G, w: 6, to: G - h, on: ['a'] }],
      };
    },
  },
  // Magasan lógó parazsak.
  fuggo: {
    hint: 'A magasan lógó parazsat csak valakinek a fejéről ugorva éritek el.',
    make: (n, k = 1, m = 1) => ({
      w: 14 + 7 * (m - 1) + 2, solids: [floor(0, 14 + 7 * (m - 1) + 2)],
      embers: range(m, (j) => [12 + 7 * j, G - (3.9 + 0.95 * below(n, k))]),
    }),
  },
  // Két dob, közös ritmus.
  ritmus: {
    hint: 'Dobbantsatok a két lapon a kapu fölött mutatott sorrendben! Ugorj, és érkezz vissza a lapra.',
    make: (n, k = 0) => ({
      w: 28, solids: [floor(0, 28), wall(24, 14)],
      plates: [{ id: 'a', x: 8, y: G, w: 2, need: 1 }, { id: 'b', x: 19, y: G, w: 2, need: 1 }],
      seqs: [{
        id: 's', plates: ['a', 'b'], window: 80, x: 24.5, y: 12.6,
        order: [[0, 1, 0, 1], [0, 1, 1, 0, 1], [0, 0, 1, 0, 1, 1], [1, 0, 0, 1, 1, 0, 1], [0, 1, 0, 0, 1, 1, 1, 0]][k],
      }],
      gates: [{ on: ['s'], x: 24, y: 14, w: 1, h: 5 }],
    }),
  },
  // Titkos sorrend, amit csak a fény mutat meg.
  titkos: {
    hint: 'A lapoknak sorrendje van, de a számok csak felvillanásra látszanak. Rossz lapra lépve újrakezdődik!',
    make: (n, ...order) => {
      const m = order.length, w = 9 + 4 * m + 5;
      return {
        w, solids: [floor(0, w), wall(w - 3, 14)],
        plates: order.map((_, j) => ({ id: `p${j}`, x: 9 + 4 * j, y: G, w: 1.6, need: 1 })),
        seqs: [{ id: 's', plates: order.map((_, j) => `p${j}`), order, secret: true, x: w - 2.5, y: 12.6 }],
        gates: [{ on: ['s'], x: w - 3, y: 14, w: 1, h: 5 }],
      };
    },
  },
  // Nehéz parázs: a vivőnek lépcső kell, és az a társa.
  nehez: {
    hint: 'Aki a nehéz parazsat viszi, alig tud ugrani. Legyetek ti a lépcső alatta!',
    make: (n, m = 1) => ({
      w: 14 + 9 * m, solids: [floor(0, 14 + 9 * m), ...range(m, (j) => [13 + 9 * j, 17, 3, 2])],
      heavy: [[9, 18]],
    }),
  },
  // Vihar, amiben csak a láda mögött lehet haladni.
  szel: {
    hint: 'A szél mindenkit visszafúj. Toljátok magatok előtt a ládát, és maradjatok a szélárnyékában!',
    make: (n, len = 12) => ({
      w: len + 24, solids: [floor(0, len + 24)], winds: [[11, len]],
      blocks: [{ x: 8, y: 17, w: 2, h: 2, need: 'all' }],
    }),
  },
  // A fénypalló ellentéte.
  felenk: {
    hint: 'Ez a palló félénk: ha ketten vagytok a közelében, eltűnik. Menjetek egyesével, a többiek várjanak hátrébb!',
    make: (n, len = 4, gap = 0) => {
      const step = 2 + gap, end = 13 + gap + len * step;
      return {
        w: end + 8, solids: [floor(0, 13), floor(end, 8)], water: [water(13, end - 13)],
        shy: range(len, (i) => [13 + gap + i * step, G, 2]),
      };
    },
  },
  // Láthatatlan kövek a víz fölött.
  rejtett: {
    hint: 'A kövek ott vannak, csak nem látszanak. Villantsatok (E), és jegyezzétek meg az utat!',
    make: (n, count = 4, pw = 2.5, gap = 2) => {
      const y = (i) => G - [1, 0, 2, 1, 2, 0, 1][i % 7];
      const step = pw + gap, end = 8 + gap + count * step, mid = Math.floor(count / 2);
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        hidden: range(count, (i) => [8 + gap + i * step, y(i), pw, 0.6]),
        embers: [[8 + gap + mid * step + pw / 2, y(mid) - 1.2]],
      };
    },
  },
};

// [név, ...hat fejezet]; egy fejezet: [típus, ...paraméterek]
export const LEVELS = [
  // I. Alkony
  ['Első szikra', ['toronykapu', 1], ['valto', 1], ['szikla'], ['fenyhid', 5], ['lift', 6, 1], ['oszlopok', 3, 4, 2]],
  ['Vállvetve', ['fuggo', 1], ['ritmus', 0], ['oszlopok', 3, 4, 2.5], ['valto', 1], ['godor', 1], ['fenyhid', 6]],
  ['Emelj fel', ['perem', 1], ['nehez', 1], ['omlo', 4], ['toronylap', 2], ['fenyhid', 6], ['liftkezelo', 6]],
  ['Két szint', ['emelet', 1], ['valto', 2], ['rejtett', 3, 3, 2], ['szikla'], ['perem', 1], ['omlo', 5]],
  ['Lámpások útja', ['toronykapu', 1, 2], ['felenk', 4], ['fenyhid', 8], ['szel', 10], ['toronylap', 2], ['oszlopok', 4, 3, 3]],
  ['Alkonyi vizsga', ['titkos', 1, 0, 2], ['fenyhid', 6, 0, 1], ['ladatorony'], ['fuggo', 1, 2], ['lift', 8, 1], ['omlo', 6]],
  // II. Erdő
  ['Mohos kövek', ['oszlopok', 5, 2, 2.5], ['toronykapu', 2], ['fenyhid', 5, 1], ['titkos', 2, 0, 1], ['perem', 2], ['omlo', 4, 1]],
  ['Lombkorona', ['perem', 2], ['emelet', 2], ['ritmus', 1], ['toronylap', 3], ['fenyhid', 8, 0, 1], ['fuggo', 2]],
  ['Rönkhordók', ['godor', 1], ['ladatorony'], ['omlo', 5, 1], ['szel', 14], ['nehez', 2], ['godor', 2]],
  ['Szentjánosbogár', ['fenyhid', 6, 0, 0, 1], ['fuggo', 2], ['felenk', 5, 1], ['liftkezelo', 8], ['rejtett', 5, 2.5, 2], ['fenyhid', 8, 0, 1]],
  ['Bagolylépcső', ['lift', 8, 2], ['nehez', 2], ['omlo', 6, 1], ['emelet', 2], ['perem', 2], ['oszlopok', 6, 2, 3]],
  ['Az erdő szíve', ['ritmus', 1], ['fenyhid', 7, 1], ['toronylap', 4], ['godor', 2], ['fuggo', 2, 2], ['omlo', 7, 1]],
  // III. Parázs
  ['Hamueső', ['omlo', 6, 1.5], ['toronykapu', 2, 2], ['fenyhid', 6, 1, 1], ['szel', 16], ['rejtett', 5, 2, 2.5], ['lift', 9, 2]],
  ['Izzó hidak', ['fenyhid', 8, 1], ['omlo', 7, 1, 1], ['fuggo', 2, 2], ['fenyhid', 8, 0, 0, 2], ['perem', 2], ['oszlopok', 7, 2, 3]],
  ['Kohó', ['godor', 2], ['liftkezelo', 9], ['titkos', 1, 3, 0, 2], ['omlo', 8, 1], ['nehez', 3], ['ladatorony']],
  ['Kéményseprők', ['lift', 10, 2], ['felenk', 6, 1], ['ritmus', 2], ['oszlopok', 6, 1.5, 3], ['toronykapu', 2, 3], ['omlo', 6, 1.5, 1]],
  ['Szikraeső', ['fuggo', 2, 3], ['fenyhid', 8, 1, 1], ['omlo', 8, 1.5], ['emelet', 2], ['godor', 2], ['fenyhid', 10, 0, 0, 2]],
  ['Tűzpróba', ['oszlopok', 8, 1.5, 3], ['toronykapu', 2, 3], ['fenyhid', 9, 1.5], ['lift', 10, 2], ['ladatorony'], ['omlo', 9, 1.5, 1]],
  // IV. Délibáb: csupa trükk
  ['Káprázat', ['rejtett', 5, 2, 2.5], ['titkos', 2, 0, 1], ['felenk', 5, 1], ['ritmus', 2], ['szel', 14], ['nehez', 2]],
  ['Fordított világ', ['felenk', 6, 1], ['fenyhid', 8, 1], ['ritmus', 2], ['rejtett', 6, 2, 2.5], ['titkos', 1, 3, 0, 2], ['perem', 2]],
  ['Homokvihar', ['szel', 18], ['nehez', 3], ['felenk', 6, 1.5], ['ladatorony'], ['titkos', 3, 0, 2, 1], ['omlo', 8, 1.5]],
  ['Dobszó', ['ritmus', 3], ['toronylap', 4], ['titkos', 2, 4, 1, 3, 0], ['nehez', 3], ['rejtett', 7, 2, 2.5], ['ritmus', 3]],
  ['Bizalomjáték', ['rejtett', 7, 1.5, 2.5], ['emelet', 2], ['felenk', 8, 1.5], ['szel', 22], ['fuggo', 2, 3], ['titkos', 4, 1, 3, 0, 2]],
  ['A délibáb szíve', ['titkos', 3, 1, 4, 0, 2], ['ritmus', 4], ['nehez', 4], ['rejtett', 8, 1.5, 2.5], ['szel', 26], ['felenk', 9, 1.5]],
  // V. Éjfél
  ['Mély éj', ['fenyhid', 8, 1.5, 1], ['ritmus', 3], ['omlo', 8, 2], ['toronylap', 4], ['oszlopok', 8, 1.5, 3], ['fuggo', 2, 3]],
  ['Csillagvizsgáló', ['lift', 11, 2], ['fenyhid', 10, 1, 1], ['emelet', 2], ['omlo', 9, 1.5, 1], ['toronykapu', 2, 3], ['oszlopok', 9, 1.5, 3]],
  ['Nehéz csend', ['godor', 3], ['oszlopok', 7, 1, 3], ['ladatorony'], ['fenyhid', 12, 0, 0, 2], ['liftkezelo', 11], ['omlo', 9, 2]],
  ['Holdtalan', ['rejtett', 8, 1.5, 2.5], ['fenyhid', 10, 1.5], ['toronykapu', 2, 4], ['oszlopok', 9, 1, 3], ['nehez', 4], ['valto', 4]],
  ['Vihar előtt', ['szel', 24], ['fuggo', 2, 4], ['omlo', 10, 2], ['godor', 3], ['fenyhid', 11, 1.5, 1], ['emelet', 2]],
  ['Az utolsó torony', ['fenyhid', 12, 1.5, 1], ['toronykapu', 2, 4], ['titkos', 3, 1, 4, 0, 2], ['lift', 12, 2], ['ritmus', 4], ['fenyhid', 12, 0, 0, 2]],
].map(([name, ...sections]) => ({ name, sections }));

export const WORLDS = ['Alkony', 'Erdő', 'Parázs', 'Délibáb', 'Éjfél'];

// Összefűzi a fejezeteket egyetlen, abszolút koordinátás pályává.
export function buildLevel(level, size) {
  const n = Math.max(2, size);
  const L = {
    name: level.name, w: 0, sections: [], solids: [], water: [], embers: [], plates: [],
    gates: [], blocks: [], lights: [], crumbles: [], lifts: [],
    shy: [], hidden: [], winds: [], seqs: [], thorns: [],
  };
  level.sections.forEach(([type, ...args], i) => {
    const def = (level.defs || SECTIONS)[type], s = def.make(n, ...args), x = L.w, last = i === level.sections.length - 1;
    const id = (v) => `${i}:${v}`;
    for (const key of ['solids', 'water', 'lights', 'crumbles', 'shy', 'hidden', 'winds', 'thorns']) {
      for (const [sx, ...rest] of s[key] || []) L[key].push([x + sx, ...rest]);
    }
    for (const [ex, ey] of s.embers || []) L.embers.push({ x: x + ex, y: ey, sec: i });
    for (const [ex, ey] of s.heavy || []) L.embers.push({ x: x + ex, y: ey, sec: i, heavy: true });
    for (const q of s.seqs || []) L.seqs.push({ ...q, id: id(q.id), x: x + q.x, plates: q.plates.map(id) });
    for (const p of s.plates || []) L.plates.push({ ...p, x: x + p.x, id: id(p.id) });
    for (const key of ['gates', 'lifts']) {
      for (const o of s[key] || []) L[key].push({ ...o, x: x + o.x, ...(o.on && { on: o.on.map(id) }) });
    }
    for (const b of s.blocks || []) L.blocks.push({ ...b, x: x + b.x, sec: i });
    // mécses és fejezetkapu
    L.solids.push(floor(x + s.w, 7));
    L.sections.push({ type, hint: def.hint, x, beacon: x + s.w + 1, mode: def.mode, echoes: s.echoes, twin: s.twin });
    if (!last) {
      L.solids.push(wall(x + s.w + 6, 14));
      L.gates.push({ sec: i, x: x + s.w + 6, y: 14, w: 1, h: 5 });
    }
    L.w = x + s.w + 7;
  });
  return L;
}
