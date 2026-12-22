// Az újabb pályaelemek: egyenként, és véletlen gombnyomásokkal (senki nem ragadhat falba).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, T, PW, PH, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';
import { LEVELS, SECTIONS } from '../public/shared/levels.js';
import { SOLO_LEVELS, SoloWorld, TRICK } from '../public/shared/solo.js';

const world = (section, n = 2) => {
  const level = { name: 'x', sections: [section] };
  const w = new World(level, Array.from({ length: n }, (_, i) => i + 1));
  run(w, 20);
  return w;
};
const run = (w, n) => { const seen = []; while (n--) { w.step(); seen.push(...w.events); } return seen; };
const put = (p, x, y = 19) => Object.assign(p, { x: x * T - PW / 2, y: y * T - PH, vx: 0, vy: 0, support: null });

test('a színes kő csak a saját csapatát tartja meg', () => {
  const w = world(['szinhid']), stone = w.thin.find((l) => l.team === 0);
  const [own, other] = w.players, x = (stone.x + stone.w / 2) / T, y = stone.y / T;
  put(own, x, y); put(other, x, y);
  run(w, 5);
  assert.equal(own.y + PH, stone.y);
  assert.ok(other.y + PH > stone.y);
});

test('a futószalag visszafelé visz', () => {
  const w = world(['szalag']), b = w.L.belts[0];
  put(w.players[0], b[0] + b[2] / 2);
  run(w, 2);
  const x = w.players[0].x;
  run(w, 20);
  assert.ok((w.players[0].x - x) * b[3] > 0);
});

test('a trambulin magasabbra dob, mint az ugrás', () => {
  const w = world(['trambulin']), p = w.players[0], pad = w.L.pads[0];
  put(p, pad.x + pad.w / 2, pad.y - 2);
  assert.ok(run(w, 40).includes('boing'));
  let top = p.y;
  for (let i = 0; i < 60; i++) { w.step(); top = Math.min(top, p.y); }
  assert.ok(pad.y * T - PH - top > 3.5 * T);
});

test('a csere felcseréli a két játékos helyét', () => {
  const w = world(['helycsere']), [a, b] = w.players, before = [a.x, b.x];
  w.flare(1);
  assert.deepEqual([b.x, a.x], before);
});

test('ha valaki kilép, mindkét jelből marad játékos', () => {
  const w = world(['szinhid'], 3);
  w.removePlayer(2);
  assert.deepEqual(w.players.map((p) => p.team).sort(), [0, 1]);
  w.addPlayer(4); w.addPlayer(5);
  assert.deepEqual(w.players.map((p) => p.team).sort(), [0, 0, 1, 1]);
});

test('az üldöző sötétség az elejére visz mindenkit', () => {
  const w = world(['futas']);
  put(w.players[0], 7);
  assert.ok(run(w, 600).includes('splash'));
  assert.ok(w.players.every((p) => p.x < 6 * T));
});

// Véletlen játékos: semmi nem omolhat össze, és senki nem állhat bent falban.
const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
function fuzz(w, steps, seed, trick, where) {
  const rnd = random(seed), bits = w.players.map(() => 0);
  for (let i = 0; i < steps && !w.won; i++) {
    w.players.forEach((p, k) => {
      if (rnd() < 0.06) bits[k] = (rnd() < 0.62 ? RIGHT : rnd() < 0.5 ? LEFT : 0) | (rnd() < 0.5 ? JUMP : 0);
      if (trick) trick(w, p, bits[k], rnd); else w.setInput(p.id, bits[k]);
    });
    w.step();
    for (const p of w.players) {
      assert.ok(Number.isFinite(p.x + p.y + p.vx + p.vy), `${where}: nem szám (${i}. lépés)`);
      const s = w.solids.find((o) => p.x + p.w > o.x + 3 && p.x < o.x + o.w - 3 && p.y + p.h > o.y + 3 && p.y < o.y + o.h - 3);
      assert.ok(!s, `${where}: falban áll (${i}. lépés, x=${(p.x / T).toFixed(1)}, y=${(p.y / T).toFixed(1)})`);
    }
    w.snapshot();
  }
}
test('véletlen gombok: minden közös fejezettípus', () => {
  const kinds = new Map(LEVELS.flatMap((l) => l.sections).map((s) => [s[0], s]));
  assert.equal(kinds.size, Object.keys(SECTIONS).length);
  let seed = 1;
  for (const s of kinds.values()) for (const n of [2, 5]) {
    fuzz(world(s, n), 2500, seed++, (w, p, b, rnd) => { w.setInput(p.id, b); if (rnd() < 0.02) w.flare(p.id); }, JSON.stringify(s));
  }
});
test('véletlen gombok: minden egyszemélyes fejezet', () => {
  SOLO_LEVELS.forEach((level, n) => level.sections.forEach((s, k) => {
    fuzz(new SoloWorld(level, k), 1200, n * 10 + k + 1, (w, p, b, rnd) => { if (p.id === 1) w.setInput(1, b | (rnd() < 0.04 ? TRICK : 0)); }, `${n + 1}/${k + 1} ${JSON.stringify(s)}`);
  }));
});
