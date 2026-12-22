// Rajzolt rejtvények az újabb egyszemélyes trükkökhöz. Egy fejezet több egymás mellé tett rajzból áll.
// A legalsó sor a talaj (y = 19). Jelek:
//   # kő      ~ víz (a talaj sorában)      ^ tüske lent      v tüske fent      e parázs
//   A B  csak az egyik, illetve csak a másik világban szilárd kő        S szobor
//   n  csak a felső fele kő (alatta rés)   = pókháló                     | felfelé fújó szél
//   p g  lap és kapuja (nyomva kell tartani)       q h  ugyanez, de a lap benyomva marad
const G = 19, PW = 26 / 32, PH = 30 / 32;

export function parse(names, lib) {
  const s = { solids: [], water: [], thorns: [], embers: [], flips: [], webs: [], fans: [], plates: [], gates: [], blocks: [], movers: [], saws: [] };
  let x0 = 4;
  const ground = (x, w) => s.solids.push([x, G, w, 3]);
  ground(0, x0);
  names.forEach((name, k) => {
    const { map, movers = [], saws = [] } = Array.isArray(lib[name]) ? { map: lib[name] } : lib[name];
    const h = map.length, w = Math.max(...map.map((v) => v.length)), at = (r, c) => map[r]?.[c] ?? ' ';
    const y = (r) => G - (h - 1) + r;
    // Függőleges csíkok, aztán az egyformákat vízszintesen összevonjuk.
    const strips = [];
    for (let c = 0; c < w; c++) {
      for (let i = 0; i < h; i++) {
        const ch = at(i, c);
        if (ch === ' ') continue;
        let j = i;
        while ('#ABgh|'.includes(ch) && at(j + 1, c) === ch && (ch !== '#' || j + 1 < h - 1)) j++;
        strips.push({ ch, x: x0 + c, w: 1, y: y(i), h: j - i + 1, row: i });
        i = j;
      }
      if (at(h - 1, c) !== '#') s.water.push([x0 + c, 20.5, 1, 1.5]);
    }
    const merged = [];
    for (const v of strips) {
      const o = 'Segh'.includes(v.ch) ? null : merged.find((m) => m.ch === v.ch && m.y === v.y && m.h === v.h && m.x + m.w === v.x);
      if (o) o.w++; else merged.push(v);
    }
    for (const v of merged) {
      const { ch, x, w: vw, y: vy, h: vh, row } = v;
      if (ch === '#') { if (row === h - 1) ground(x, vw); else s.solids.push(vy <= 10 && row === 0 ? [x, 0, vw, vy + vh] : [x, vy, vw, vh]); }
      if (ch === 'n') s.solids.push([x, vy, vw, 0.45]);
      if (ch === 'A' || ch === 'B') s.flips.push([x, vy, vw, vh, ch === 'A' ? 0 : 1]);
      if (ch === '^') s.thorns.push([x, vy + 0.5, vw, 0.5, 1]);
      if (ch === 'v') s.thorns.push([x, vy, vw, 0.5, -1]);
      if (ch === 'e') s.embers.push([x + 0.5, vy + 0.4]);
      if (ch === '=') s.webs.push([x, vy, vw]);
      if (ch === '|') s.fans.push([x, vy, vw, vh]);
      if (ch === 'S') s.blocks.push({ x: x + (1 - PW) / 2, y: vy + 1 - PH, w: PW, h: PH, need: 99, statue: true });
      if (ch === 'p' || ch === 'q') s.plates.push({ id: `${ch}${k}`, x, y: vy + 1, w: vw, need: 1, latch: ch === 'q' });
      if (ch === 'g' || ch === 'h') s.gates.push({ on: [`${ch === 'g' ? 'p' : 'q'}${k}`], x, y: vy, w: 1, h: vh });
    }
    const wat = []; // összefüggő víz
    for (const [x, yy, ww, hh] of s.water) { const l = wat.at(-1); if (l && l[0] + l[2] === x) l[2] += ww; else wat.push([x, yy, ww, hh]); }
    s.water = wat;
    for (const [mx, my, mw, dx, dy, period, phase = 0] of movers) s.movers.push({ x: x0 + mx, y: my, w: mw, dx, dy, period, phase });
    for (const [mx, my, r, dx, dy, period, phase = 0] of saws) s.saws.push({ x: x0 + mx, y: my, r, dx, dy, period, phase });
    x0 += w;
    const gap = lib === CSERE && k < names.length - 1 ? 8 : 2; // a szomszéd rész szobrát ne lehessen elérni
    ground(x0, gap);
    x0 += gap;
  });
  return { ...s, w: x0 };
}

// ---------- két világ ----------
const VALT = {
  ajto: [ // két fal, két szín
    '#    #',
    '#    #',
    '#    #',
    '#    #',
    'A    B',
    'A    B',
    'A    B',
    'A    B',
    '######'],
  hid: ['~AAAA~BBBB~'],
  kovek: ['~~A~~B~~A~~B~~'],
  letra: [
    '     ##',
    '     ##',
    '   B ##',
    '     ##',
    ' A   ##',
    '     ##',
    '#######',
  ],
  akna: [ // felugrasz a kő helyén, és magad alatt szilárdítod meg
    '#      ',
    '#      ',
    '#      ',
    '# AA###',
    '#     #',
    '# BB  #',
    '#     #',
    '# AA  #',
    '      #',
    '#######'],
  tuske: [
    ' AAA BBB   ',
    ' ^^^^^^^   ',
    '###########',
  ],
  kamra: [ // le kell esni a parázsért
    '            ',
    '   ##BBB### ',
    '  ##      A ',
    ' ###   e  A ',
    '############'],
  folyoso: [
    '################',
    '################',
    '   A  B  A  B   ',
    '   A  B  A  B   ',
    '   A  B  A  B   ',
    '#####~~~########',
  ],
  kosar: [
    '     ',
    'BB BB',
    'B e B',
    'BAAAB',
    '     ',
    '     ',
    '#####'],
  emelet: [ // fent a piros, lent a kék visz tovább
    '            ',
    '    AAA     ',
    '            ',
    ' BB     BB  ',
    '            ',
    '#~~~~~~~~~~#'],
  zuhanas: [
    '   A #       ',
    '     #       ',
    ' B   #  B    ',
    '     #       ',
    '   A #     A ',
    '     #       ',
    '######~~~~~~~',
  ],
};

// ---------- csere ----------
const CSERE = {
  fal: ['   #    ', '   #    ', '   #    ', '   #    ', '   #    ', '   #  S ', '########'],
  sziget: ['           S ', '#~~~~~~~~~~##'],
  polc: ['     S     ', '    ####   ', '    ####   ', '    ####   ', '    ####   ', '###########'],
  lap: ['         #  ', '         #  ', '         #  ', '         #  ', '         #  ', '         g  ', '         g  ', '         g  ', '  p   S  g  ', '############'],
  lepcso: [
    '       #  ',
    '       #  ',
    '  S    #  ',
    '##########',
  ],
  ketrec: ['            ', '   ######   ', '   #S  e#   ', '   ######   ', '   ######   ', '            ', '            ', '############'],
  verem: [
    '               #  ',
    '               #  ',
    '               g  ',
    '   #    #      g  ',
    '  ##    #      g  ',
    ' ###    #      g  ',
    ' ### p  #   S  g  ',
    '##################',
  ],
  dobas: [
    '             #  ',
    '             #  ',
    '             #  ',
    '             g  ',
    '             g  ',
    '             g  ',
    '  ^^p^^   S  g  ',
    '################',
  ],
  ketszobor: ['     #      #    ', '     #      #    ', '     #      #    ', '     #      #    ', '     #   S  #  S ', '#################'],
  torony: [
    '         #  ',
    '         #  ',
    '         #  ',
    '  S  S   #  ',
    '############',
  ],
};

// ---------- zsugor ----------
const ZSUGOR = {
  res: ['  ##  ', '  ##  ', '  ##  ', '  ##  ', '  nn  ', '######'],
  halo: ['~==========~'],
  polcres: ['   ###  ', '   ###  ', '   ###  ', '   ###  ', '   nn#  ', '  ##    ', '  ##    ', '########'],
  szoba: [ // bent nagynak kell lenni a laphoz
    '  #####  #  ',
    '  #   #  #  ',
    '  #   #  h  ',
    '  #   #  h  ',
    '  n q n  h  ',
    '############'],
  szel: [
    '  |       ',
    '  |####   ',
    '  |####   ',
    '  |####   ',
    '  |####   ',
    '  |####   ',
    '  |####   ',
    '##########',
  ],
  ugras: ['            ', '~~~~=====~~~'],
  csapda: [ // a háló csak a kicsit tartja
    '            ',
    '  ##===##   ',
    ' ###   ##   ',
    ' ### e nn   ',
    '############'],
  kemeny: [ // a szélben a mérettel szabályozod a magasságot
    '  vvv      ',
    '  |||      ',
    '  |||      ',
    '  |||      ',
    '# |||###   ',
    '# |||###   ',
    '# |||###   ',
    '  |||###   ',
    '###########'],
  foldalatti: ['  ########  ', '  ########  ', '  ########  ', '  ##    ##  ', '  ##    ##  ', '  nn ^^ nn  ', '############'],
  egerut: [
    '  ##########  ',
    '  ##    ####  ',
    '  ##    nnnn  ',
    '  ##  ######  ',
    '  nn  ######  ',
    '##############',
  ],
  szelhid: ['           ', '           ', '           ', '    |||    ', '    |||  ##', '##  |||  ##', '##  |||  ##', '##~~~~~~~##'],
};

// ---------- időfék ----------
const IDO = {
  fuvo: { map: ['  #   #  ', '  #   #  ', '  #   #  ', '###   ###', '         ', '         ', '#########'], saws: [[4.5, 15.3, 1.1, 0, 2.8, 36]] },
  ketto: { map: ['###   ###   ###', '###   ###   ###', '###   ###   ###', '###   ###   ###', '               ', '               ', '###############'], saws: [[4.5, 15.3, 1.1, 0, 2.8, 36], [10.5, 15.3, 1.1, 0, 2.8, 36, 0.5]] },
  merulo: { map: ['~~~~~~~~~~'], movers: [[3.5, 18, 3, 0, 6, 36]] },
  merulok: { map: ['~~~~~~~~~~~~~'], movers: [[2.5, 18, 3, 0, 6, 40], [7.5, 18, 3, 0, 6, 40, 0.5]] },
  parazs: { map: ['    e    ', '         ', '#########'], saws: [[1.5, 17.6, 1.2, 6, 0, 40]] },
  alagut: { map: ['  #####   #####  ', '  #####   #####  ', '  #####   #####  ', '  #####   #####  ', '                 ', '                 ', '#################'], saws: [[2, 18.2, 0.9, 13, 0, 110]] },
  lift: { map: ['~~~~~~~~~~~~'], movers: [[1, 18, 3, 8, 0, 160]], saws: [[6.5, 14, 1.2, 0, 3.5, 24]] },
};

const names = (all) => all.filter((v) => typeof v === 'string');
const section = (mode, hint, lib) => ({ mode, hint, make: (...all) => parse(names(all), lib) });
export const LIBS = { valt: VALT, csere: CSERE, zsugor: ZSUGOR, ido: IDO };
export const MAP_SECTIONS = {
  valt: section('valt', 'Két világ van egymáson. A gombbal váltasz köztük: amelyik szín teli, az most szilárd.', VALT),
  csere: section('csere', 'A gombbal helyet cserélsz a bekarikázott szoborral. Amerre nézel, onnan választ.', CSERE),
  zsugor: section('zsugor', 'A gombbal összemész vagy megnősz. Kicsiként átférsz a réseken, de alig ugrasz, és a lapot sem nyomod le.', ZSUGOR),
  ido: section('ido', 'A gombbal megállítod a legközelebbi mozgó dolgot. Egyszerre csak egy állhat.', IDO),
};
export const MAP_WORLDS = ['Két világ', 'Szoborkert', 'Porszem', 'Időfék', 'Káosz'];
// [név, ...öt fejezet]
export const MAP_LEVELS = [
  // VI. Két világ
  ['Piros vagy kék', ['valt', 'ajto'], ['valt', 'hid'], ['valt', 'letra'], ['valt', 'kosar'], ['valt', 'hid', 'ajto']],
  ['Levegőben váltva', ['valt', 'kovek'], ['valt', 'tuske'], ['valt', 'akna'], ['valt', 'emelet'], ['valt', 'kamra']],
  ['Festett folyosó', ['valt', 'folyoso'], ['valt', 'zuhanas'], ['valt', 'letra', 'kovek'], ['valt', 'akna', 'hid'], ['valt', 'kosar', 'tuske']],
  ['Két világ közt', ['valt', 'emelet', 'folyoso'], ['valt', 'kamra', 'letra'], ['valt', 'hid', 'kovek', { chase: 1.3 }],
    ['valt', 'zuhanas', 'akna', { dark: true }], ['valt', 'tuske', 'emelet', 'kovek', { chase: 1.3 }]],
  // VII. Szoborkert
  ['Kőtestvér', ['csere', 'fal'], ['csere', 'sziget'], ['csere', 'polc'], ['csere', 'lap'], ['csere', 'ketszobor']],
  ['Hagyd ott magad', ['csere', 'lepcso'], ['csere', 'ketrec'], ['csere', 'verem'], ['csere', 'sziget', 'lap'], ['csere', 'dobas']],
  ['Kőből épült létra', ['csere', 'torony'], ['csere', 'polc', 'fal'], ['csere', 'lap', 'lepcso'], ['csere', 'ketrec', 'sziget'], ['csere', 'verem', 'polc']],
  ['Néma társak', ['csere', 'dobas', 'ketszobor'], ['csere', 'lepcso', 'ketrec', { dark: true }], ['csere', 'sziget', 'verem'], ['csere', 'fal', 'torony'], ['csere', 'polc', 'dobas', 'sziget']],
  // VIII. Porszem
  ['Egérlyuk', ['zsugor', 'res'], ['zsugor', 'halo'], ['zsugor', 'polcres'], ['zsugor', 'szel'], ['zsugor', 'csapda']],
  ['Kicsi és nagy', ['zsugor', 'szoba'], ['zsugor', 'ugras'], ['zsugor', 'egerut'], ['zsugor', 'foldalatti'], ['zsugor', 'szelhid']],
  ['Szellőzőakna', ['zsugor', 'kemeny'], ['zsugor', 'res', 'szel'], ['zsugor', 'csapda', 'polcres'], ['zsugor', 'szoba', 'halo'], ['zsugor', 'szelhid', 'ugras']],
  ['Homokszem', ['zsugor', 'egerut', 'kemeny'], ['zsugor', 'halo', 'ugras', { chase: 1.2 }], ['zsugor', 'foldalatti', 'szoba', { dark: true }],
    ['zsugor', 'szel', 'csapda'], ['zsugor', 'szelhid', 'res', 'ugras', { chase: 1.1 }]],
  // IX. Időfék
  ['Állj!', ['ido', 'fuvo'], ['ido', 'parazs'], ['ido', 'merulo'], ['ido', 'lift'], ['ido', 'alagut']],
  ['Fűrésztelep', ['ido', 'ketto'], ['ido', 'merulok'], ['ido', 'fuvo', 'parazs'], ['ido', 'alagut', { dark: true }], ['ido', 'merulo', 'fuvo']],
  ['Zakatoló', ['ido', 'lift', 'parazs'], ['ido', 'ketto', 'merulo'], ['ido', 'merulok', 'fuvo'], ['ido', 'parazs', 'alagut'], ['ido', 'fuvo', 'lift']],
  ['Az idő ura', ['ido', 'fuvo', 'merulo', 'parazs'], ['ido', 'alagut', 'lift'], ['ido', 'merulok', 'merulo', { dark: true }], ['ido', 'parazs', 'ketto'], ['ido', 'alagut', 'lift', 'fuvo']],
  // X. Káosz: minden trükk, üldözéssel, sötétben, kis gravitációval
  ['Zűrzavar', ['valt', 'letra', 'emelet'], ['csere', 'lap', 'verem'], ['zsugor', 'kemeny', 'halo'], ['ido', 'fuvo', 'merulok'],
    ['bukfenc', { w: 32, pits: [[7, 6], [18, 6]], spikes: [[14, 3]] }, { chase: 1.6 }]],
  ['Fuss!', ['zsugor', 'res', 'polcres', { chase: 1.1 }], ['valt', 'kovek', 'tuske', { chase: 1.5 }], ['bukfenc', { w: 36, low: [[9, 5, 1], [21, 5, 1]], high: [[15, 5, 1]], thorns: [[26, 3]] }, { chase: 1.7 }],
    ['csere', 'sziget', 'fal', { chase: 0.8 }], ['valt', 'folyoso', 'hid', { chase: 1.5 }]],
  ['Holdfény nélkül', ['valt', 'akna', 'emelet', { dark: true }], ['zsugor', 'egerut', 'szelhid', { dark: true }], ['csere', 'ketrec', 'lap', { dark: true }],
    ['bukfenc', { w: 34, pits: [[6, 20]], spikes: [[11, 2], [18, 2]], embers: [[15, 11], [22, 11]] }, { dark: true }], ['ido', 'fuvo', 'alagut', { dark: true }]],
  ['Minden egyszerre', ['valt', 'zuhanas', 'folyoso', 'kamra'], ['csere', 'torony', 'polc'], ['zsugor', 'foldalatti', 'kemeny', 'csapda'],
    ['ido', 'merulok', 'parazs', 'fuvo'], ['bukfenc', { w: 42, pits: [[5, 6], [15, 6], [27, 7]], spikes: [[11, 3], [22, 3]], high: [[8, 2, 1]], embers: [[18, 11], [30, 11]] }, { chase: 1.8 }]],
];
