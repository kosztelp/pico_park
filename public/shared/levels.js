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
//   flips:   [x, y, w, h, c]   csak az egyik világban szilárd (c = 0 vagy 1)
//   stones, curtains: [x, y, w, team] és [x, y, w, h, team]   színes kő, színes függöny: csak a saját színűt tartja meg / engedi át
//   webs:    [x, y, w]   pókháló, csak az összement lámpást bírja el     fans: [x, y, w, h]  felfújja a kicsit
//   belts:   [x, y, w, v]   futószalag     ice: [x, y, w]   jég     pads: {x, y, w, v}   trambulin
//   seesaws: [x, y, w]   libikóka, két 2 széles véggel
//   movers:  {x, y, w, dx, dy, period, phase}   mozgó palló     saws: {x, y, r, dx, dy, period, phase}   fűrész
//   portals: {x, y, to: [x, y], on}   1×2-es kapu     lifts pan: azonos pan = egy mérleg két serpenyője
//   planks:  [x, y, w]   deszka, alulról át lehet ugrani rajta
//   beams:   {x, y, dx, dy}   fénysugár     mirrors: {x, y, turn}   0 = '/', 1 = '\\'     eyes: {id, x, y, latch, dark}   dark = árnyékra nyílik
//   guns:    {x, y, a, b, period, v}   ágyú, a szöge fokban (a és b közt leng)     bubbles: {x, y, to, period, phase}
//   imps:    {x, y}   árnymanó, plates imp: true = csapda     crystals: {x, y}   a Nagy Moly kristályai
//   movers ring: ekkora sugarú körön jár     gates all: minden kapcsoló kell     tall: ennyivel nyúlik a kép teteje fölé
//   rope: kötél hossza a szomszéd játékosok közt     flood: {v, w, to}   emelkedő ár
//   statue (blocks): szobor, amivel helyet lehet cserélni
// Az első paraméter mindig a létszám (n), hogy a tornyok magassága ahhoz igazodjon.

import { BIG_SECTIONS, BIG_LEVELS, BIG_WORLDS, MORE } from './big.js';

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
  // ---------- Vásár ----------
  // Egyikük a libikóka túlsó végén áll, a másik ráugrik.
  libikoka: {
    hint: 'Libikóka! Egyikőtök álljon a túlsó végére, a másik ugorjon rá az innensőre.',
    make: (n, m = 1, h = 6) => ({
      w: 24 + 17 * (m - 1), solids: [floor(0, 24 + 17 * (m - 1)), ...range(m, (j) => [16 + 17 * j, G - h, 5, 1])],
      seesaws: range(m, (j) => [9 + 17 * j, G, 6]),
      plates: range(m, (j) => ({ id: `a${j}`, x: 18 + 17 * j, y: G - h, w: 1.5, need: 1, latch: true })),
      gates: range(m, (j) => ({ on: [`a${j}`], x: 18 + 17 * j, y: G - h + 1, w: 1, h: h - 1 })),
    }),
  },
  merleg: {
    hint: 'Mérleg: ami az egyik oldalon süllyed, a másikon emelkedik. Egyforma súlynál az dönt, aki utoljára lépett rá.',
    make: (n, h = 5) => ({
      w: 26, solids: [floor(0, 9), floor(12, 2), [17, G - h, 5, 1], floor(17, 9)], water: [[9, 21.8, 3, 0.2], [14, 21.8, 3, 0.2]],
      lifts: [{ x: 9, y: G, w: 3, to: G - h, down: 2, pan: 0 }, { x: 14, y: G, w: 3, to: G - h, down: 2, pan: 0 }],
      plates: [{ id: 'a', x: 19, y: G - h, w: 1.5, need: 1, latch: true }],
      gates: [{ on: ['a'], x: 19, y: G - h + 1, w: 1, h: h - 1 }],
    }),
  },
  trambulin: {
    hint: 'A trambulin magától dobál. Kormányozz a levegőben!',
    make: (n, m = 3, gap = 4, h = 4) => {
      const step = 3 + gap, end = 13 + m * step - gap, v = 16 + (gap - 4) * 2.5;
      return {
        w: end + 8, solids: [floor(0, 8), ...range(m, (i) => [11 + i * step, G, 3, 3]), [end, G - h, 5, h + 3], floor(end + 5, 3)],
        water: [water(8, end - 8)], pads: range(m, (i) => ({ x: 11 + i * step, y: G, w: 3, v })),
        embers: [[end - 3.5, G - 5]],
      };
    },
  },
  // ---------- Jégmező ----------
  jeg: {
    hint: 'A jégen nem lehet hirtelen megállni. Fuss neki, és a szélén ugorj!',
    make: (n, m = 3, pw = 5, gap = 3) => {
      const end = 8 + gap + m * (pw + gap), xs = range(m, (i) => 8 + gap + i * (pw + gap));
      return {
        w: end + 6, solids: [floor(0, 8), ...xs.map((x) => floor(x, pw)), floor(end, 6)], ice: [...xs.map((x) => [x, G, pw]), [end, G, 4]],
        water: [water(8, gap), ...xs.map((x) => water(x + pw, gap))],
      };
    },
  },
  szinhid: {
    hint: 'Mindenkit csak a saját jelű köve tart meg: a kör a köröst, a háromszög a háromszögest.',
    make: (n, m = 4, gap = 2) => {
      const end = 8 + gap + m * (2 + gap);
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        stones: range(m, (i) => [[8 + gap + i * (2 + gap), G - [0, 1, 2, 1][i % 4], 2, 0], [8 + gap + i * (2 + gap), G - [2, 3, 4, 3][i % 4], 2, 1]]).flat()
          .concat([[7, G - 2, 1, 1]]),
        embers: [[9 + gap + (m - 1) * (2 + gap), G - [2, 3, 4, 3][(m - 1) % 4] - 1.2]],
      };
    },
  },
  fuggony: {
    hint: 'Két út, két jel. A körösök lent mennek, a háromszögesek fent, és felváltva nyittok kaput egymásnak.',
    make: () => ({
      w: 32, solids: [floor(0, 32), [9.5, 17.5, 1.5, 1.5], [13, 16, 13, 1], wall(18, 11), wall(28, 14)],
      curtains: [[14, 17, 1, 2, 0], [14, 0, 1, 16, 1]],
      plates: [{ id: 'a', x: 16, y: G, w: 1.5, need: 1, latch: true }, { id: 'b', x: 21, y: 16, w: 1.5, need: 1, latch: true }, { id: 'c', x: 23, y: G, w: 1.5, need: 1, latch: true }],
      gates: [{ on: ['a'], x: 18, y: 11, w: 1, h: 5 }, { on: ['b'], x: 18, y: 17, w: 1, h: 2 }, { on: ['c'], x: 28, y: 14, w: 1, h: 5 }],
    }),
  },
  // ---------- Óramű ----------
  pallok: {
    hint: 'A pallók járnak, mint az óramű. Várd ki az ütemet!',
    make: (n, m = 3, gap = 2, dy = 2, period = 240) => {
      const end = 8 + gap + m * (3 + gap);
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        movers: range(m, (i) => ({ x: 8 + gap + i * (3 + gap), y: G, w: 3, dy: -dy, period, phase: (i % 3) / 3 })),
      };
    },
  },
  komp: {
    hint: 'A palló elvisz. Ugorj fel, amikor ideér, és át a következőre!',
    make: (n, m = 2, len = 6) => ({
      w: 8 + m * (len + 3) + 3, solids: [floor(0, 8), ...range(m - 1, (i) => [8 + (i + 1) * (len + 3) - 0.5, G, 1, 3]), floor(8 + m * (len + 3), 3)],
      water: [water(8, m * (len + 3))],
      movers: range(m, (i) => ({ x: 8.5 + i * (len + 3), y: G, w: 3, dx: len - 1.5, period: 260, phase: 0 })),
    }),
  },
  furesz: {
    hint: 'A fűrészeknek is van ritmusuk. Menj, amikor felfelé indul!',
    make: (n, m = 3, period = 150) => ({
      w: 12 + 6 * m, solids: [floor(0, 12 + 6 * m)],
      saws: range(m, (i) => ({ x: 10 + 6 * i, y: 9, r: 1.1, dy: 9.5, period, phase: (i % 4) / 4 })),
    }),
  },
  szalag: {
    hint: 'A futószalag visszafelé visz. A levegőben nem fog!',
    make: (n, m = 3, v = 2) => {
      const end = 10 + m * 9, xs = range(m, (i) => 10 + 9 * i);
      return {
        w: end + 4, solids: [floor(0, 8), ...xs.map((x) => floor(x, 7)), floor(end, 4)], belts: xs.map((x) => [x, G, 7, -v]),
        water: [water(8, 2), ...xs.map((x) => water(x + 7, 2))],
      };
    },
  },
  // ---------- Mélytenger ----------
  portalok: {
    hint: 'Három örvény, de csak egy visz tovább. A felvillanás (E) megmutatja, melyik; a rosszat ugord át!',
    make: (n, ...good) => {
      const m = good.length, W = 17;
      return {
        w: W * m + 6, solids: [floor(0, W * m + 6), ...range(m, (j) => wall(W * j + 16, 19))],
        portals: good.flatMap((g, j) => range(3, (i) => ({
          x: W * j + 7 + 3.5 * i, y: 17, good: i === g, to: i === g ? [W * (j + 1) + 1, 17] : [W * j + 2, 17],
        }))),
      };
    },
  },
  portalkapu: {
    hint: 'Az örvény csak addig él, amíg valaki tartja a lapot. Odaát is van egy lap.',
    make: (n, m = 1) => ({
      w: 6 + 18 * m, solids: [floor(0, 6 + 18 * m), ...range(m, (j) => wall(14 + 18 * j, 19))],
      plates: range(m, (j) => [{ id: `a${j}`, x: 7 + 18 * j, y: G, w: 1.5, need: 1 }, { id: `b${j}`, x: 20 + 18 * j, y: G, w: 1.5, need: 1 }]).flat(),
      portals: range(m, (j) => ({ x: 12 + 18 * j, y: 17, on: [`a${j}`, `b${j}`], to: [16 + 18 * j, 17], good: true })),
    }),
  },
  // ---------- Csillagköz ----------
  valtofeny: {
    trick: 'valt',
    hint: 'Aki felvillan (E), az mindenkinek átváltja a világot. Szóljatok egymásnak, mielőtt valaki a levegőbe lép!',
    make: (n, m = 4, gap = 1.5) => {
      const end = 8 + gap + m * (2 + gap);
      return {
        w: end + 3, solids: [floor(0, 8), floor(end, 3)], water: [water(8, end - 8)],
        flips: range(m, (i) => [8 + gap + i * (2 + gap), G - [0, 1][i % 2], 2, 0.6, i % 2]),
      };
    },
  },
  helycsere: {
    trick: 'csere',
    hint: 'Felvillanással (E) helyet cserélsz a legközelebbi másik jelűvel. A körös bejut a függönyön, de a kövek csak a háromszögest tartják meg.',
    make: (n, m = 3) => {
      const end = 15 + m * 3 + 1;
      return {
        w: end + 6, solids: [floor(0, 14), floor(end, 6)], water: [water(14, end - 14)], curtains: [[9.5, 0, 0.5, 19, 0]],
        stones: range(m, (i) => [15 + 3 * i, G, 2, 1]),
        plates: [{ id: 'a', x: end + 1, y: G, w: 2, need: 1, latch: true }],
        lifts: [{ x: 14, y: 21, w: end - 14, to: G, on: ['a'] }],
      };
    },
  },
  futas: {
    hint: 'Jön a sötétség! Fussatok; ha bárkit utolér, mindenki elölről kezdi.',
    make: (n, m = 5, k = 0) => {
      // akadály: 0 gödör, 1 lépcső, 2 tüske
      const kind = (i) => [0, 1, 0, 2, 1, 2, 0][(i + k) % 7], at = (i) => 11 + 6 * i, w = 12 + 6 * m, solids = [], wet = [], thorns = [];
      let x = 0;
      range(m, (i) => {
        if (kind(i) === 0) { solids.push(floor(x, at(i) - x)); wet.push(water(at(i), 2)); x = at(i) + 2; }
        if (kind(i) === 1) solids.push([at(i), G - 1.5, 2, 1.5]);
        if (kind(i) === 2) thorns.push([at(i), G - 0.5, 2, 0.5]);
      });
      return { w, chase: 2.2, solids: [...solids, floor(x, w - x)], water: wet, thorns };
    },
  },
};

Object.assign(SECTIONS, BIG_SECTIONS);

// [név, ...hat fejezet] (a MORE még kettőt tesz hozzá); egy fejezet: [típus, ...paraméterek]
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
  // VI. Vásár
  ['Libikóka', ['libikoka', 1], ['trambulin', 2], ['merleg', 4], ['toronykapu', 1], ['trambulin', 3], ['libikoka', 2]],
  ['Körhinta', ['merleg', 5], ['pallok', 3], ['trambulin', 3], ['ritmus', 1], ['libikoka', 1], ['oszlopok', 5, 2, 3]],
  ['Bűvészsátor', ['libikoka', 2], ['titkos', 1, 3, 0, 2], ['trambulin', 4], ['merleg', 5], ['rejtett', 5, 2, 2.5], ['fuggo', 2, 2]],
  ['Erőművész', ['ladatorony'], ['trambulin', 3, 4, 5], ['nehez', 3], ['libikoka', 2], ['merleg', 6], ['godor', 2]],
  ['Kötéltáncos', ['felenk', 6, 1], ['libikoka', 3], ['fenyhid', 8, 1], ['trambulin', 5], ['omlo', 7, 1.5], ['merleg', 6]],
  ['Fényből szőtt sátor', ['trambulin', 5, 4, 5], ['merleg', 6, { dark: true }], ['ritmus', 3], ['libikoka', 3], ['toronylap', 4], ['trambulin', 6, 4, 5]],
  // VII. Jégmező
  ['Vékony jég', ['jeg', 2], ['szinhid', 3], ['lift', 7, 1], ['jeg', 3], ['fuggony'], ['fenyhid', 6, 1]],
  ['Két jel', ['szinhid', 4], ['valto', 2], ['jeg', 4, 5, 3], ['fuggony'], ['oszlopok', 5, 2, 3], ['szinhid', 5]],
  ['Sarki fény', ['jeg', 4, 4, 3.5], ['fuggony', { dark: true }], ['szel', 14], ['szinhid', 5, 2.5], ['perem', 2], ['jeg', 5, 5, 3]],
  ['Hókotró', ['szikla'], ['jeg', 5, 4, 3], ['szel', 18], ['godor', 2], ['szinhid', 6], ['fuggony']],
  ['Jégbarlang', ['rejtett', 6, 2, 2.5, { dark: true }], ['jeg', 5, 4, 3.5], ['toronykapu', 2, 2], ['szinhid', 6, 2.5], ['emelet', 2], ['jeg', 4, 3, 3.5, { dark: true }]],
  ['Az északi torony', ['szinhid', 7, 2.5], ['jeg', 6, 4, 3.5], ['fuggony', { dark: true }], ['szel', 22], ['perem', 2], ['jeg', 7, 3, 3.5]],
  // VIII. Óramű
  ['Tik-tak', ['pallok', 3], ['furesz', 2], ['szalag', 2], ['komp', 1], ['ritmus', 1], ['furesz', 3]],
  ['Fogaskerekek', ['komp', 2], ['szalag', 3], ['furesz', 4], ['liftkezelo', 8], ['pallok', 4], ['libikoka', 2]],
  ['Műhely', ['szalag', 4], ['godor', 2], ['furesz', 4, 130], ['pallok', 5], ['merleg', 5], ['komp', 2, 7]],
  ['Lánc és csiga', ['lift', 9, 2], ['pallok', 5, 2.5], ['szalag', 4, 2.4], ['komp', 3], ['furesz', 5, 130], ['toronylap', 4]],
  ['Éjszakai műszak', ['furesz', 4, { dark: true }], ['szalag', 5], ['komp', 3, 7], ['pallok', 5, 2.5, { dark: true }], ['ladatorony'], ['furesz', 6, 120]],
  ['A nagy óra', ['pallok', 7, 2.5], ['furesz', 7, 120], ['szalag', 6, 2.4], ['ritmus', 4], ['komp', 4], ['furesz', 5, 100]],
  // IX. Mélytenger
  ['Örvény', ['portalok', 1], ['portalkapu', 1], ['rejtett', 4, 2.5, 2], ['portalok', 2, 0], ['fenyhid', 6], ['fuggo', 1, 2]],
  ['Lámpáshalak', ['fenyhid', 8, { dark: true }], ['portalok', 0, 2], ['portalkapu', 2], ['felenk', 5, 1, { dark: true }], ['valto', 2], ['portalok', 1, 2, 0]],
  ['Elsüllyedt város', ['fuggony'], ['portalok', 2, 1, 2], ['toronykapu', 2, 2], ['oszlopok', 6, 2, 3, { dark: true }], ['portalkapu', 2], ['titkos', 3, 0, 2, 1]],
  ['Áramlat', ['szalag', 4, 2.4], ['portalok', 1, 0, 2], ['szinhid', 6, { dark: true }], ['portalkapu', 3], ['szel', 18], ['omlo', 8, 1.5]],
  ['Tintafekete', ['portalok', 2, 0, 1, { dark: true }], ['rejtett', 7, 2, 2.5, { dark: true }], ['fuggony', { dark: true }], ['portalkapu', 3, { dark: true }], ['omlo', 8, 1.5, { dark: true }], ['fenyhid', 10, 1, { dark: true }]],
  ['A mélység tornya', ['portalok', 0, 2, 1, 2], ['emelet', 2, { dark: true }], ['portalkapu', 4], ['nehez', 4], ['szinhid', 7, 2.5, { dark: true }], ['portalok', 1, 0, 2, 1, { dark: true }]],
  // X. Csillagköz
  ['Súlytalanul', ['oszlopok', 3, 3, 5.5, { grav: 0.45 }], ['valtofeny', 4], ['helycsere', 2], ['futas', 4], ['oszlopok', 4, 3, 6, { grav: 0.45 }], ['portalok', 1, 2]],
  ['Csere a semmiben', ['helycsere', 3], ['valtofeny', 5], ['libikoka', 2], ['futas', 5, 1], ['szinhid', 6], ['oszlopok', 5, 2.5, 6, { grav: 0.45 }]],
  ['Két ég alatt', ['valtofeny', 6], ['komp', 3], ['helycsere', 4], ['futas', 6, 2], ['portalkapu', 3], ['valtofeny', 6, 2]],
  ['Fogy a fény', ['futas', 7, 3], ['helycsere', 3, { dark: true }], ['oszlopok', 6, 2.5, 6, { grav: 0.45, dark: true }], ['merleg', 6], ['valtofeny', 7, 2], ['futas', 8, 1]],
  ['Üstökös', ['furesz', 6, 120], ['futas', 8, 4], ['valtofeny', 7, 2, { dark: true }], ['trambulin', 6, 4, 5], ['helycsere', 5], ['jeg', 6, 3, 3.5]],
  ['A csillagok tornya', ['helycsere', 5], ['oszlopok', 8, 2.5, 6, { grav: 0.45 }], ['portalok', 2, 0, 1, 2], ['libikoka', 3], ['valtofeny', 9, 2], ['futas', 10, 2]],
].map(([name, ...sections], i) => ({ name, sections: [...sections, ...(MORE[i] || [])] })).concat(BIG_LEVELS.map(([name, ...sections]) => ({ name, sections })));

export const WORLDS = ['Alkony', 'Erdő', 'Parázs', 'Délibáb', 'Éjfél', 'Vásár', 'Jégmező', 'Óramű', 'Mélytenger', 'Csillagköz', ...BIG_WORLDS];

// A fejezet végére írt {dark, chase, grav, rope, hint} módosítók különválasztása.
// dark: sötét van; chase: üldöző sötétség sebessége (px/lépés); grav: gravitáció szorzója
export function split(all) {
  const last = all.at(-1), is = last && typeof last === 'object' && ['dark', 'chase', 'grav', 'hint', 'rope'].some((k) => k in last);
  return is ? { args: all.slice(0, -1), mods: last } : { args: all, mods: {} };
}

// Összefűzi a fejezeteket egyetlen, abszolút koordinátás pályává.
export function buildLevel(level, size) {
  const n = Math.max(2, size);
  const L = {
    name: level.name, w: 0, sections: [], solids: [], water: [], embers: [], plates: [],
    gates: [], blocks: [], lights: [], crumbles: [], lifts: [],
    shy: [], hidden: [], winds: [], seqs: [], thorns: [],
    flips: [], curtains: [], stones: [], webs: [], belts: [], ice: [], fans: [], seesaws: [], pads: [], movers: [], saws: [], portals: [],
    planks: [], beams: [], mirrors: [], eyes: [], guns: [], bubbles: [], imps: [], crystals: [], tall: 0,
  };
  let above = 0; // milyen magasra nyúlt az előző fejezet
  level.sections.forEach(([type, ...all], i) => {
    const { args, mods } = split(all);
    const def = (level.defs || SECTIONS)[type], s = def.make(n, ...args), x = L.w, last = i === level.sections.length - 1;
    const id = (v) => `${i}:${v}`;
    for (const key of ['solids', 'water', 'lights', 'crumbles', 'shy', 'hidden', 'winds', 'thorns', 'flips', 'curtains', 'stones', 'webs', 'belts', 'ice', 'fans', 'seesaws', 'planks']) {
      for (const [sx, ...rest] of s[key] || []) L[key].push([x + sx, ...rest]);
    }
    for (const [ex, ey] of s.embers || []) L.embers.push({ x: x + ex, y: ey, sec: i });
    for (const [ex, ey] of s.heavy || []) L.embers.push({ x: x + ex, y: ey, sec: i, heavy: true });
    for (const q of s.seqs || []) L.seqs.push({ ...q, id: id(q.id), x: x + q.x, plates: q.plates.map(id) });
    for (const p of s.plates || []) L.plates.push({ ...p, x: x + p.x, id: id(p.id) });
    for (const key of ['gates', 'lifts']) {
      for (const o of s[key] || []) L[key].push({ ...o, x: x + o.x, ...(o.on && { on: o.on.map(id) }) });
    }
    for (const key of ['pads', 'movers', 'saws']) for (const o of s[key] || []) L[key].push({ ...o, x: x + o.x });
    for (const key of ['beams', 'mirrors', 'eyes', 'guns', 'bubbles', 'imps', 'crystals']) {
      for (const o of s[key] || []) L[key].push({ ...o, x: x + o.x, sec: i, ...(o.id && { id: id(o.id) }) });
    }
    for (const o of s.portals || []) L.portals.push({ ...o, x: x + o.x, to: [x + o.to[0], o.to[1]], ...(o.on && { on: o.on.map(id) }) });
    for (const b of s.blocks || []) L.blocks.push({ ...b, x: x + b.x, sec: i });
    if (def.arena) { // zárt aréna, nincs hova megérkezni
      L.sections.push({ type, x, beacon: -99, hint: def.hint });
      L.w = x + s.w;
      return;
    }
    // Magas fejezet két oldalán a fal is magasabb, hogy ne lehessen átmászni a szomszédba.
    const tall = s.tall || 0;
    if (i && Math.max(tall, above)) L.solids.push([x - 1, -Math.max(tall, above), 1, Math.max(tall, above)]);
    above = tall;
    L.tall = Math.max(L.tall, tall);
    // mécses és fejezetkapu
    L.solids.push(floor(x + s.w, 7));
    L.sections.push({
      type, x, beacon: x + s.w + 1, echoes: s.echoes, twin: s.twin, mode: def.mode, trick: def.trick,
      hint: (mods.hint || s.hint || def.hint) + (mods.chase ? ' Siess, jön a sötétség!' : ''), dark: mods.dark, chase: mods.chase ?? s.chase, grav: mods.grav ?? s.grav, rope: mods.rope ?? s.rope, untie: s.untie, flood: s.flood, tall,
    });
    if (!last) {
      L.solids.push(wall(x + s.w + 6, 14));
      L.gates.push({ sec: i, x: x + s.w + 6, y: 14, w: 1, h: 5 });
    }
    L.w = x + s.w + 7;
  });
  return L;
}
