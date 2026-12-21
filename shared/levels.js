// Pályák. Minden koordináta csempében értendő (1 csempe = 32 px), y lefelé nő.
// A pálya 22 csempe magas, a talaj teteje jellemzően y = 19.
//
// solids: [x, y, w, h]            tömör talaj/fal
// water:  [x, y, w, h]            aki beleesik, a rajtnál éled újra
// embers: [x, y]                  parázs, mindet a toronyhoz kell vinni
// beacon: [x, y]                  a torony talppontja (4 csempe széles zóna)
// plates: {id, x, y, w, need, latch}   nyomólap; latch = benyomva marad
// gates:  {on, x, y, w, h}        kapu, nyitva van, ha bármelyik `on` lap aktív
// blocks: {x, y, w, h, need}      láda, `need` ember tudja eltolni
// lights: [x, y, w]               fénypalló: akkor szilárd, ha legalább ketten világítják
// lifts:  {x, y, w, to, need}     lift, `need` emberrel indul `to` magasságba
//
// need: szám, vagy 'all' = mindenki
const lights = (x, y, count) => Array.from({ length: count }, (_, i) => [x + i * 2, y, 2]);

export const LEVELS = [
  {
    name: 'Első szikra',
    hint: 'Álljatok egymás fejére, úgy átértek a kapun. A túloldali lap kinyitja.',
    w: 46, spawn: [3, 19],
    solids: [[0, 19, 28, 3], [31, 19, 15, 3], [35, 17, 3, 2]],
    water: [[28, 20.5, 3, 1.5]],
    embers: [[36.5, 16.2]],
    beacon: [40, 19],
    plates: [{ id: 'a', x: 20, y: 19, w: 2, need: 1, latch: true }],
    gates: [{ on: ['a'], x: 15, y: 16, w: 1, h: 3 }],
  },
  {
    name: 'Tartsd nyitva',
    hint: 'A lap csak addig nyitja a kaput, amíg áll rajta valaki.',
    w: 46, spawn: [2, 19],
    solids: [[0, 19, 46, 3], [15, 0, 1, 14], [37, 0, 1, 14]],
    water: [],
    embers: [[43, 18]],
    beacon: [22, 19],
    plates: [
      { id: 'a', x: 10, y: 19, w: 2, need: 1 },
      { id: 'b', x: 18, y: 19, w: 2, need: 1 },
      { id: 'c', x: 30, y: 19, w: 2, need: 1 },
      { id: 'd', x: 40, y: 19, w: 1, need: 1 },
    ],
    gates: [
      { on: ['a', 'b'], x: 15, y: 14, w: 1, h: 5 },
      { on: ['c', 'd'], x: 37, y: 14, w: 1, h: 5 },
    ],
  },
  {
    name: 'Nehéz láda',
    hint: 'A ládát csak együtt bírjátok el. Toljátok a sziklához, és lépjetek fel róla!',
    w: 52, spawn: [2, 19],
    solids: [[0, 19, 38, 3], [24, 15, 14, 4], [41, 19, 11, 3]],
    water: [[38, 20.5, 3, 1.5]],
    embers: [[34, 12.6]],
    beacon: [46, 19],
    blocks: [{ x: 13, y: 17, w: 2, h: 2, need: 'all' }],
  },
  {
    name: 'Kettős fény',
    hint: 'A fénypalló csak akkor tart meg, ha legalább ketten vagytok a közelében.',
    w: 56, spawn: [2, 19],
    solids: [[0, 19, 12, 3], [26, 17, 4, 5], [44, 19, 12, 3]],
    water: [[12, 20.5, 14, 1.5], [30, 20.5, 14, 1.5]],
    embers: [[19, 18], [37, 16]],
    beacon: [49, 19],
    lights: [...lights(12, 19, 7), ...lights(30, 17, 7)],
  },
  {
    name: 'Közös lift',
    hint: 'A lift akkor indul, ha mindenki rajta áll. Az egyik parázshoz emelni kell valakit.',
    w: 54, spawn: [2, 19],
    solids: [[0, 19, 9, 3], [9, 20, 6, 2], [15, 10, 20, 12], [22, 7, 3, 1], [35, 19, 19, 3]],
    water: [],
    embers: [[23.5, 6.2], [32, 9]],
    beacon: [46, 19],
    lifts: [{ x: 9, y: 19, w: 6, to: 10, need: 'all' }],
  },
  {
    name: 'A nagy torony',
    hint: 'Minden, amit tanultatok. A láda is le tud nyomni egy lapot.',
    w: 84, spawn: [2, 19],
    solids: [[0, 19, 18, 3], [18, 21, 2.5, 1], [20.5, 19, 8.5, 3], [24, 0, 1, 14], [43, 19, 15, 3], [58, 20, 6, 2], [64, 10, 20, 12]],
    water: [[29, 20.5, 14, 1.5]],
    embers: [[36, 18], [69, 9]],
    beacon: [76, 10],
    blocks: [{ x: 11, y: 17, w: 2, h: 2, need: 'all' }],
    plates: [
      { id: 'a', x: 18, y: 21, w: 2.5, need: 1 },
      { id: 'b', x: 53, y: 19, w: 2, need: 1, latch: true },
    ],
    gates: [
      { on: ['a'], x: 24, y: 14, w: 1, h: 5 },
      { on: ['b'], x: 48, y: 16, w: 1, h: 3 },
    ],
    lights: lights(29, 19, 7),
    lifts: [{ x: 58, y: 19, w: 6, to: 10, need: 'all' }],
  },
];
