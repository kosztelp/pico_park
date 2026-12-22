// Saját pályák: rácsból játszható pálya, és oda-vissza alakítás egy linkbe férő kóddá.
import { PH, PW, T } from './sim.js';

export const ROWS = 13, TOP = 7; // a rács a 7–19. csempesor; a legalsó a talaj
export const MIN_W = 8, MAX_W = 60, MAX_CHAPTERS = 6;
const G = 19, MAX_THINGS = 400;
export const THEME_LIST = [
  ['alkony', 'Alkony'], ['erdo', 'Erdő'], ['parazs', 'Parázs'], ['delibab', 'Délibáb'], ['ejfel', 'Éjfél'], ['vasar', 'Vásár'], ['jeg', 'Jégmező'],
  ['ora', 'Óramű'], ['tenger', 'Mélytenger'], ['csillag', 'Csillagköz'], ['ketvilag', 'Két világ'], ['kert', 'Szoborkert'], ['fu', 'Fűszálak'],
];
// [kulcs, név, melyik módban, súgó játék közben]
export const TRICKS = [
  ['', 'Nincs', 'solo duo', ''],
  ['echo', 'Árnyék', 'solo', 'Vedd fel a mozgásodat: az árnyékod megismétli.'],
  ['flip', 'Bukfenc', 'solo', 'A gombbal megfordítod a gravitációt.'],
  ['valt', 'Két világ', 'solo duo', 'A gombbal váltasz: vagy a piros, vagy a kék kövek szilárdak.'],
  ['csere', 'Helycsere', 'solo duo', 'A gombbal helyet cserélsz.'],
  ['zsugor', 'Zsugorodás', 'solo', 'A gombbal összemész vagy megnősz.'],
  ['ido', 'Időfék', 'solo', 'A gombbal megállítod a legközelebbi mozgó dolgot.'],
];
// betű: [név, magyarázat, melyik módban (üres: mindkettő), melyik trükkhöz]
export const TILES = {
  a: ['Föld', 'Szilárd talaj és fal. Az alsó sorból kitörölve víz lesz a helyén.'],
  e: ['Parázs', 'Mindet el kell vinni a mécseshez. Ha nincs egy sem, elég odaérni.'],
  c: ['Tüske', 'Aki hozzáér, elölről kezdi a fejezetet.'],
  d: ['Tüske a plafonon', 'Lefelé álló tüske.'],
  l: ['Piros lap', 'Amíg állnak rajta, nyitva a piros kapu.'],
  n: ['Piros kapu', 'A piros lap nyitja.'],
  r: ['Kék lap', 'Amíg állnak rajta, nyitva a kék kapu.'],
  s: ['Kék kapu', 'A kék lap nyitja.'],
  m: ['Zöld lap', 'Elég egyszer rálépni, és a zöld kapu nyitva marad.'],
  o: ['Zöld kapu', 'A zöld lap nyitja.'],
  t: ['Lila lap', 'Elég egyszer rálépni, és a lila kapu nyitva marad.'],
  u: ['Lila kapu', 'A lila lap nyitja.'],
  v: ['Láda', 'Tolható, és lapot is lenyom. 2×2-es ládához ketten kellenek.'],
  w: ['Omló kő', 'Rálépés után leomlik, majd visszanő.'],
  y: ['Trambulin', 'Magasra dob.'],
  z: ['Jég', 'Csúszik.'],
  A: ['Szalag balra', 'Futószalag, balra visz.'],
  B: ['Szalag jobbra', 'Futószalag, jobbra visz.'],
  C: ['Palló oldalra', 'Mozgó palló, 4 csempét megy jobbra és vissza.'],
  D: ['Palló felfelé', 'Mozgó palló, 4 csempét megy fel és vissza.'],
  E: ['Fűrész', 'Egy helyben forog.'],
  F: ['Fűrész oldalra', '4 csempét megy jobbra és vissza.'],
  H: ['Fűrész felfelé', '4 csempét megy fel és vissza.'],
  I: ['Örvény', 'Tegyél le kettőt: az egyikből a másikba visz.'],
  K: ['Második örvény', 'Egy másik örvénypár.'],
  f: ['Piros kő', 'Csak a piros világban szilárd.', '', 'valt'],
  g: ['Kék kő', 'Csak a kék világban szilárd.', '', 'valt'],
  k: ['Szobor', 'Ezzel cserélhetsz helyet.', 'solo', 'csere'],
  h: ['Pókháló', 'Csak a kicsit tartja meg.', 'solo', 'zsugor'],
  i: ['Szél felfelé', 'Csak a kicsit kapja fel.', 'solo', 'zsugor'],
  j: ['Alacsony rés', 'Ha közvetlenül a talaj fölött van, csak a kicsi fér át alatta.', 'solo', 'zsugor'],
  x: ['Lámpáskő', 'Csak akkor szilárd, ha ketten vannak a közelében.', 'duo'],
  Q: ['Libikóka', 'Legalább 4 csempe széles. Aki ráugrik az egyik végére, feldobja a másikat.', 'duo'],
  M: ['Körös kő', 'Csak az 1. játékost (kör) tartja meg.', 'duo'],
  N: ['Háromszöges kő', 'Csak a 2. játékost (háromszög) tartja meg.', 'duo'],
  O: ['Körös függöny', 'Csak a kör jelű megy át rajta.', 'duo'],
  P: ['Háromszöges függöny', 'Csak a háromszög jelű megy át rajta.', 'duo'],
};
export const usable = (tile, mode, trick) => (!TILES[tile][2] || TILES[tile][2] === mode) && (!TILES[tile][3] || TILES[tile][3] === trick);

const SOLID = 'azABy', TALL = 'azABfgnosuijOP', BOX = 'v'; // TALL: függőlegesen is összeolvad
const TINT = { l: '#d0705c', n: '#d0705c', r: '#5b9bd8', s: '#5b9bd8', m: '#5fae7a', o: '#5fae7a', t: '#a883d8', u: '#a883d8' };

export const emptyChapter = (w = 24) => ({ trick: '', hint: '', dark: false, chase: false, low: false, rows: Array.from({ length: ROWS }, (_, r) => (r === ROWS - 1 ? 'a' : ' ').repeat(w)) });
export function put(chapter, col, row, tile) {
  const line = chapter.rows[row];
  if (line === undefined || col < 0 || col >= line.length || line[col] === tile) return false;
  chapter.rows[row] = line.slice(0, col) + tile + line.slice(col + 1);
  return true;
}
export function resize(chapter, w) {
  const width = Math.max(MIN_W, Math.min(MAX_W, w));
  chapter.rows = chapter.rows.map((line, r) => line.slice(0, width).padEnd(width, r === ROWS - 1 ? 'a' : ' '));
}

// Összefüggő téglalapok, tileonként: [betű, x, y, w, h] rácskoordinátában.
export function pieces(rows) {
  const w = rows[0].length, open = [], out = [];
  for (let c = 0; c < w; c++) {
    for (let r = 0; r < ROWS; r++) {
      const ch = rows[r][c];
      if (ch === ' ') continue;
      let end = r;
      // A talajsor külön marad, mert az lefelé kitöltődik.
      while ((TALL + BOX).includes(ch) && end + 1 < ROWS && rows[end + 1][c] === ch && (end + 1 < ROWS - 1 || !SOLID.includes(ch))) end++;
      const h = end - r + 1, side = open.find((p) => p[0] === ch && p[2] === r && p[4] === h && p[1] + p[3] === c);
      if (side && !'eEFHIKk'.includes(ch)) side[3]++;
      else { const p = [ch, c, r, 1, h]; open.push(p); out.push(p); }
      r = end;
    }
  }
  return out;
}

// Egy fejezet alaprajza a levels.js formátumában.
export const margin = (mode) => (mode === 'duo' ? 7 : 4); // ennyi talaj van a rács előtt
export function make(chapter, mode, x0 = margin(mode), tail = 2) {
  const { rows } = chapter, w = rows[0].length;
  const s = { solids: [[0, G, x0, 3], [x0 + w, G, tail, 3]].filter((o) => o[2]), water: [], w: x0 + w + tail, echoes: 2 };
  const add = (key, v) => { (s[key] ??= []).push(v); };
  for (let c = 0; c < w; c++) {
    if (SOLID.includes(rows[ROWS - 1][c])) continue;
    const last = s.water.at(-1);
    if (last && last[0] + last[2] === x0 + c) last[2]++; else s.water.push([x0 + c, 20.5, 1, 1.5]);
  }
  const holes = { I: [], K: [] };
  for (const [ch, c, r, pw, h] of pieces(rows)) {
    const x = x0 + c, y = TOP + r;
    if (SOLID.includes(ch)) {
      // A legfelső sorból a fal az égig ér, hogy ne lehessen átugrani.
      add('solids', r === ROWS - 1 ? [x, y, pw, 3] : r === 0 ? [x, 0, pw, TOP + h] : [x, y, pw, h]);
      if (ch === 'z') add('ice', [x, y, pw]);
      if (ch === 'A' || ch === 'B') add('belts', [x, y, pw, ch === 'A' ? -2 : 2]);
      if (ch === 'y') add('pads', { x, y, w: pw, v: 16 });
    } else if (ch === 'e') add('embers', [x + 0.5, y + 0.5]);
    else if (ch === 'c') add('thorns', [x, y + 0.5, pw, 0.5, 1]);
    else if (ch === 'd') add('thorns', [x, y, pw, 0.5, -1]);
    else if ('lrmt'.includes(ch)) add('plates', { id: ch, x, y: y + 1, w: pw, need: 1, latch: 'mt'.includes(ch), tint: TINT[ch] });
    else if ('nsou'.includes(ch)) add('gates', { on: ['lrmt'['nsou'.indexOf(ch)]], x, y, w: pw, h, tint: TINT[ch] });
    else if (ch === 'v') add('blocks', { x, y, w: pw, h, need: mode === 'duo' && pw > 1 && h > 1 ? 2 : 1 });
    else if (ch === 'w') for (let k = 0; k < pw; k += 2) add('crumbles', [x + k, y, Math.min(2, pw - k)]);
    else if (ch === 'x') add('lights', [x, y, pw]);
    else if (ch === 'C' || ch === 'D') add('movers', { x, y, w: pw, dx: ch === 'C' ? 4 : 0, dy: ch === 'D' ? -4 : 0, period: 200 });
    else if ('EFH'.includes(ch)) add('saws', { x: x + 0.5, y: y + 0.5, r: 0.9, dx: ch === 'F' ? 4 : 0, dy: ch === 'H' ? -4 : 0, period: 150 });
    else if (ch === 'I' || ch === 'K') holes[ch].push([x, y - 1]);
    else if (ch === 'f' || ch === 'g') add('flips', [x, y, pw, h, ch === 'f' ? 0 : 1]);
    else if (ch === 'k') add('blocks', { x: x + (1 - PW / T) / 2, y: y + 1 - PH / T, w: PW / T, h: PH / T, need: 99, statue: true });
    else if (ch === 'h') add('webs', [x, y, pw]);
    else if (ch === 'i') add('fans', [x, y, pw, h]);
    else if (ch === 'j') add('solids', [x, y - (h - 1), pw, h - 1 + 0.45]);
    else if (ch === 'M' || ch === 'N') add('stones', [x, y, pw, ch === 'M' ? 0 : 1]);
    else if (ch === 'O' || ch === 'P') add('curtains', [x, y, pw, h, ch === 'O' ? 0 : 1]);
    else if (ch === 'Q' && pw >= 4) add('seesaws', [x, y + 1, pw]);
  }
  for (const [a, b] of Object.values(holes)) {
    if (!b) continue; // pár nélkül nem működik
    add('portals', { x: a[0], y: a[1], to: b });
    add('portals', { x: b[0], y: b[1], to: a });
  }
  return s;
}

// A szerkesztett pályából a motornak való pálya.
export function toLevel(custom) {
  const defs = {};
  const sections = custom.chapters.map((c, i) => {
    const trick = TRICKS.find(([k]) => k === c.trick);
    defs[i] = { make: () => make(c, custom.mode), hint: [c.hint, trick[3]].filter(Boolean).join(' ') };
    if (c.trick) defs[i][custom.mode === 'solo' ? 'mode' : 'trick'] = c.trick;
    const mods = { ...(c.dark && { dark: true }), ...(c.chase && { chase: 1.2 }), ...(c.low && { grav: 0.45 }) };
    return Object.keys(mods).length ? [i, mods] : [i];
  });
  return { name: custom.name, theme: custom.theme, sections, defs };
}

// ---------- kód ----------
// Csak olyan jelek vannak benne, amelyeket a link nem alakít át.
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const clean = (s, n) => [...String(s).replace(/[\p{C}]/gu, '')].slice(0, n).join('').trim();
export const cleanName = (s) => clean(s, 24);
export const cleanHint = (s) => clean(s, 90);

export function encode(level) {
  const chapters = level.chapters.map((c) => [
    TRICKS.findIndex(([k]) => k === c.trick) * 8 + (c.dark ? 1 : 0) + (c.chase ? 2 : 0) + (c.low ? 4 : 0), b64(c.hint), c.rows[0].length,
    c.rows.join('').replace(/ /g, 'X').replace(/(.)\1+/g, (run, ch) => run.length + ch),
  ].join('~'));
  return [1, b64(level.name), (level.mode === 'duo' ? 100 : 0) + THEME_LIST.findIndex(([k]) => k === level.theme), Math.round((level.time || 0) * 10), ...chapters].join('.');
}

// null, ha a kód hibás. Idegentől jön, ezért mindent ellenőriz.
export function decode(code) {
  try {
    if (typeof code !== 'string' || code.length > 11000) return null;
    const [version, name, look, time, ...parts] = code.split('.');
    if (version !== '1' || !/^\d{1,3}$/.test(look) || !/^\d{1,7}$/.test(time) || !parts.length || parts.length > MAX_CHAPTERS) return null;
    const mode = look >= 100 ? 'duo' : 'solo', theme = THEME_LIST[look % 100]?.[0];
    if (!theme || look >= 200) return null;
    const chapters = parts.map((part) => {
      const [bits, hint, width, body] = part.split('~'), w = Number(width), n = Number(bits);
      if (!/^\d{1,2}$/.test(bits) || !/^\d{1,2}$/.test(width) || w < MIN_W || w > MAX_W || !/^(?:\d{0,3}[A-Za-z])+$/.test(body)) throw new Error('hibás fejezet');
      const trick = TRICKS[n >> 3];
      if (!trick?.[2].includes(mode)) throw new Error('hibás trükk');
      let all = '';
      for (const [, count, ch] of body.matchAll(/(\d*)([A-Za-z])/g)) {
        if (ch !== 'X' && !TILES[ch]) throw new Error('ismeretlen elem');
        all += (ch === 'X' ? ' ' : ch).repeat(count ? Number(count) : 1);
        if (all.length > w * ROWS) throw new Error('túl hosszú');
      }
      if (all.length !== w * ROWS) throw new Error('túl rövid');
      const rows = Array.from({ length: ROWS }, (_, r) => all.slice(r * w, r * w + w));
      if (pieces(rows).length > MAX_THINGS) throw new Error('túl sok elem');
      return { trick: trick[0], hint: cleanHint(unb64(hint)), dark: !!(n & 1), chase: !!(n & 2), low: !!(n & 4), rows };
    });
    return { name: cleanName(unb64(name)) || 'Névtelen pálya', mode, theme, time: time / 10, chapters };
  } catch { return null; }
}
// Ugyanaz a pálya célidőtől függetlenül: ez alapján tartjuk nyilván az eredményt.
export const idOf = (level) => {
  let h = 5381n;
  for (const c of encode({ ...level, time: 0 })) h = (h * 33n + BigInt(c.charCodeAt(0))) & 0xffffffffffffn;
  return h.toString(36);
};
