// Zene, hangok és látványelemek: minden eseménynek van hangja, minden világnak zenéje, és a részecskék nem szaladnak el.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOUND_NAMES, TUNES, melody, toChord } from '../public/audio.js';
import * as fx from '../public/fx.js';
import { LEVELS } from '../public/shared/levels.js';
import { SOLO_LEVELS, SoloWorld } from '../public/shared/solo.js';
import { World, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
test('minden játékesemény megszólal', () => {
  const names = new Set();
  for (const f of ['sim', 'solo', 'versus']) {
    for (const [, inner] of read(`shared/${f}.js`).matchAll(/(?:events\.push\(|pending = )([^;]*)/g)) for (const [, n] of inner.matchAll(/'([a-z]\w*)'/g)) names.add(n);
  }
  assert.ok(names.size > 25);
  assert.deepEqual([...names].filter((n) => !SOUND_NAMES.includes(n)), []);
});
test('minden világnak van zenéje, és a dallam mindig ugyanaz', () => {
  const client = read('client.js'), themes = [...client.slice(client.indexOf('const THEMES'), client.indexOf('const COOP_THEMES')).matchAll(/^ {2}(\w+): theme/gm)].map((m) => m[1]);
  assert.ok(themes.length > 14);
  for (const t of [...themes, 'menu']) {
    assert.ok(TUNES[t], t);
    assert.deepEqual(melody(TUNES[t]), melody(TUNES[t]));
    for (const part of melody(TUNES[t])) { assert.ok(part.length > 3); for (const [s, d] of part) assert.ok(s < 32 && Number.isInteger(d)); }
  }
  for (let r = 0; r < 7; r++) for (let d = -2; d < 9; d++) assert.ok([0, 2, 4].includes((((toChord(d, r) - r) % 7) + 7) % 7));
});
test('a látvány minden fejezetet kibír, és nem ragad be', () => {
  let seed = 7, now = 1000;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, heard = new Set();
  const run = (w, id) => {
    for (let i = 0; i < 160; i++) {
      if (i % 9 === 0) for (const p of w.players) w.setInput(p.id, (rnd() < 0.7 ? RIGHT : LEFT) | (rnd() < 0.5 ? JUMP : 0));
      w.step(); w.events.forEach(fx.cue);
      if (i % 2) fx.update(w.snapshot(), w.L, id, now += 33, '#ffffff', (n) => heard.add(n));
      for (const p of w.players) for (const v of fx.pose(p.id, now) || [1]) assert.ok(v > 0.4 && v < 1.7);
      w.L.gates.forEach((_, k) => { const v = fx.gateOpen(k, false); assert.ok(v >= 0 && v <= 1); });
      assert.ok(fx.count() <= 420);
    }
  };
  LEVELS.forEach((l, n) => l.sections.forEach((_, k) => { if ((n + k) % 3 === 0) run(new World(l, [1, 2, 3], { section: k }), `k${n}.${k}`); }));
  SOLO_LEVELS.forEach((l, n) => run(new SoloWorld(l, n % l.sections.length), `e${n}`));
  assert.ok(heard.has('land') && [...heard].every((n) => SOUND_NAMES.includes(n)));
});
