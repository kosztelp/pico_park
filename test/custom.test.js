// Saját pályák: a kód oda-vissza alakítása, a hibás kód elutasítása, és hogy minden elem működik játék közben.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, T, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';
import { SoloWorld, TRICK } from '../public/shared/solo.js';
import { MAX_CHAPTERS, ROWS, THEME_LIST, TILES, TRICKS, decode, emptyChapter, encode, idOf, put, resize, toLevel, usable } from '../public/shared/custom.js';
import { MAX_FALLS, count, parFor, record, starsFor, PAR_COOP, PAR_SOLO } from '../public/shared/score.js';
import { Conn, Room, receive } from '../room.js';
import { LEVELS } from '../public/shared/levels.js';
import { SOLO_LEVELS } from '../public/shared/solo.js';

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (list) => list[Math.floor(rnd() * list.length)];
function random(mode) {
  const chapters = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => {
    const c = emptyChapter(12 + Math.floor(rnd() * 30));
    c.trick = pick(TRICKS.filter((t) => t[2].includes(mode)))[0];
    c.hint = pick(['', 'Ugorj, te őrült! ~.#%']);
    c.dark = rnd() < 0.3; c.chase = rnd() < 0.3; c.low = rnd() < 0.3;
    const tiles = Object.keys(TILES).filter((k) => usable(k, mode, c.trick));
    for (let i = 0; i < 40; i++) {
      const tile = pick(tiles), x = Math.floor(rnd() * 40), y = Math.floor(rnd() * ROWS), n = 1 + Math.floor(rnd() * 5);
      for (let k = 0; k < n; k++) put(c, x + k, y, tile);
    }
    return c;
  });
  return { name: 'Árvíztűrő ✦', mode, theme: pick(THEME_LIST)[0], time: 12.3, chapters };
}

test('a kód oda-vissza ugyanazt a pályát adja, és elfér egy linkben', () => {
  for (let i = 0; i < 60; i++) {
    const level = random(i % 2 ? 'duo' : 'solo'), code = encode(level);
    assert.deepEqual(decode(code), level);
    assert.match(code, /^[\w.~-]+$/);
    assert.ok(code.length < 11000);
    assert.equal(idOf(level), idOf({ ...level, time: 0 }));
  }
});

test('hibás kódot nem fogad el', () => {
  const good = encode({ name: 'x', mode: 'solo', theme: 'jeg', time: 0, chapters: [emptyChapter(10)] }), parts = good.split('.');
  assert.ok(decode(good));
  const bad = [undefined, null, 5, '', 'x', '1', good.slice(0, -3), good.replace('1.', '2.'), `${good}q`, [...parts.slice(0, 2), '250', ...parts.slice(3)].join('.'),
    [...parts, ...Array(MAX_CHAPTERS).fill(parts.at(-1))].join('.'), `${parts.slice(0, 4).join('.')}.0~~99~999X`, `${parts.slice(0, 4).join('.')}.0~~10~999999X`,
    `${parts.slice(0, 4).join('.')}.0~~10~130q`, `${parts.slice(0, 4).join('.')}.63~~10~130a`, good + '.'.repeat(12000)];
  for (const code of bad) assert.equal(decode(code), null, String(code).slice(0, 60));
  for (let i = 0; i < 3000; i++) { // elrontott jelek: hiba helyett null vagy érvényes pálya
    const code = encode(random('duo')).split('');
    code[Math.floor(rnd() * code.length)] = pick([...'~.-_aX9%é ']);
    const level = decode(code.join(''));
    if (level) toLevel(level);
  }
});

const walk = (c, mode = 'solo', bits = RIGHT, n = 900) => {
  const def = toLevel({ name: 'x', mode, theme: 'alkony', time: 0, chapters: [c] });
  const w = mode === 'solo' ? new SoloWorld(def) : new World(def, [1, 2]), seen = [];
  for (let i = 0; i < n && !w.won; i++) { for (const p of w.players) w.setInput(p.id, typeof bits === 'function' ? bits(w, i) : bits); w.step(); seen.push(...w.events); }
  return { w, seen };
};
test('egy üres pálya sétálva teljesíthető, egyedül és ketten is', () => {
  assert.ok(walk(emptyChapter(12)).w.won);
  assert.ok(walk(emptyChapter(12), 'duo').w.won);
});
test('a lap nyitja a saját színű kapuját, másikat nem', () => {
  const c = emptyChapter(20);
  put(c, 4, 11, 'm');
  for (let r = 0; r < 12; r++) put(c, 10, r, r < 8 ? 'a' : 'o');
  assert.ok(walk(c).w.won);
  put(c, 4, 11, 't');
  assert.ok(!walk(c).w.won);
});
test('gödör, tüske, trambulin, szalag, örvény', () => {
  const c = emptyChapter(20);
  put(c, 5, 12, ' '); put(c, 6, 12, ' ');
  const { w, seen } = walk(c);
  assert.ok(seen.includes('splash') && w.falls > 0 && !w.won);
  put(c, 5, 12, 'a'); put(c, 6, 12, 'a'); put(c, 8, 11, 'c');
  assert.ok(!walk(c).w.won);
  put(c, 3, 11, 'I'); put(c, 14, 11, 'I');
  const jumped = walk(c);
  assert.ok(jumped.w.won && jumped.seen.includes('portal'));
  const d = emptyChapter(20);
  put(d, 5, 12, 'y');
  assert.ok(walk(d).seen.includes('boing'));
  for (let x = 2; x < 6; x++) put(d, x, 12, 'B');
  assert.ok(walk(d).w.won);
});
test('átméretezéskor a rács ép marad', () => {
  const c = emptyChapter(20);
  resize(c, 200); assert.equal(c.rows[0].length, 60);
  resize(c, 1); assert.ok(c.rows.length === ROWS && c.rows.every((l) => l.length === 8));
});
test('véletlen pályák véletlen gombokkal sem omlanak össze', () => {
  for (let i = 0; i < 80; i++) {
    const mode = i % 2 ? 'duo' : 'solo', def = toLevel(random(mode));
    for (let section = 0; section < def.sections.length; section++) {
      const w = mode === 'solo' ? new SoloWorld(def, section) : new World(def, [1, 2, 3], { section });
      let bits = 0;
      for (let k = 0; k < 500 && !w.won; k++) {
        for (const p of w.players) {
          if (rnd() < 0.08) bits = pick([RIGHT, RIGHT | JUMP, LEFT, JUMP, 0]) | (mode === 'solo' && rnd() < 0.3 ? TRICK : 0);
          if (mode === 'solo') { w.setInput(1, bits); break; }
          w.setInput(p.id, bits);
          if (rnd() < 0.02) w.flare(p.id);
        }
        w.step();
        for (const p of w.players) assert.ok(Number.isFinite(p.x + p.y));
      }
      JSON.stringify(w.snapshot());
    }
  }
});

test('szobában is elindul a saját pálya, és a végén visszavisz a lobbiba', () => {
  const sent = [], raw = { readyState: 1, bufferedAmount: 0, send: (d) => sent.push(JSON.parse(d)), close() {} };
  const conn = new Conn(raw);
  let room;
  const hub = { create: () => (room = new Room('ABCD')), find: () => room }, say = (m) => receive(hub, conn, JSON.stringify(m));
  say({ t: 'create', name: 'A' }); say({ t: 'second', name: 'B' });
  const make = (mode) => encode({ name: 'Közös', mode, theme: 'ora', time: 0, chapters: [emptyChapter(60), emptyChapter(10)] });
  say({ t: 'start', custom: 'rossz' });
  say({ t: 'start', custom: make('solo') });
  assert.equal(room.world, null);
  say({ t: 'start', custom: make('duo') });
  assert.ok(room.world);
  say({ t: 'restart' });
  assert.equal(room.world.falls, 1); // az újrakezdés bukásnak számít, és az idő megy tovább
  say({ t: 'input', s: 0, b: RIGHT }); say({ t: 'input', s: 1, b: RIGHT });
  for (let i = 0; i < 3000 && room.world; i++) room.step();
  assert.equal(room.world, null);
  const frames = sent.filter((m) => m.t === 's');
  assert.ok(frames.every((m) => m.n === -2) && frames.at(-1).w === 1);
  assert.ok(sent.some((m) => m.t === 'room' && m.playing && m.custom) && !sent.at(-1).custom);
  say({ t: 'start', level: 0 });
  assert.equal(room.level, 0);
});

test('csillagok: három külön cél, több nekifutásból is összegyűlnek', () => {
  assert.equal(PAR_COOP.length, LEVELS.length);
  assert.equal(PAR_SOLO.length, SOLO_LEVELS.length);
  assert.ok(parFor(false, 0, 6) > parFor(false, 0, 2));
  const save = { best: {}, stars: {} };
  const slow = record(save, 0, { time: 90, falls: 0, par: 60 });
  assert.equal(count(slow.total), 2);
  assert.ok(!slow.isBest);
  const fast = record(save, 0, { time: 50, falls: MAX_FALLS + 1, par: 60 });
  assert.equal(count(fast.mask), 2);
  assert.ok(count(fast.total) === 3 && count(fast.fresh) === 1 && fast.isBest);
  assert.equal(count(starsFor({ time: 5, falls: 0, par: undefined })), 2); // célidő nélkül nincs időcsillag
});
