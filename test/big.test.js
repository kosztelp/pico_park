// A nagy világok elemei egyenként: tükör, árnyékszem, kötél, ágyú, buborék, manó, moly, ár.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, T, PW, PH, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';
import { SOLO_LEVELS, SoloWorld, TRICK } from '../public/shared/solo.js';

const run = (w, n) => { const seen = []; while (n--) { w.step(); seen.push(...w.events); } return seen; };
const world = (section, n = 2) => { const w = new World({ name: 'x', sections: [section] }, Array.from({ length: n }, (_, i) => i + 1)); run(w, 20); return w; };
const put = (p, x, y = 19) => Object.assign(p, { x: x * T - PW / 2, y: y * T - PH, vx: 0, vy: 0, support: null });

test('a jól forgatott tükrök a szembe viszik a fényt, és nyílik a kapu', () => {
  const w = world(['fenyut', 0]);
  assert.ok(w.eyes[0].active && w.gates[0].open);
  const bad = world(['fenyut', 1]), m = bad.mirrors[0];
  assert.ok(!bad.eyes[0].active && !bad.gates[0].open);
  Object.assign(bad.players[0], { x: m.x - 50, y: m.y + 20 });
  bad.flare(1);
  assert.ok(run(bad, 3).includes('chime'));
  assert.ok(bad.eyes[0].active);
});
test('távolról nem fordul a tükör', () => {
  const w = world(['fenyut', 1]), before = w.mirrors.map((m) => m.turn);
  put(w.players[0], 2);
  w.flare(1);
  assert.deepEqual(w.mirrors.map((m) => m.turn), before);
});
test('a sötétet szerető szem csak addig nyitja a kaput, amíg árnyékban van', () => {
  const w = world(['arnyek']);
  assert.ok(!w.gates[0].open);
  put(w.players[0], 10); run(w, 5);
  assert.ok(w.gates[0].open);
  put(w.players[0], 5); run(w, 5);
  assert.ok(!w.gates[0].open);
});
test('a kötél nem enged messzebb, mint a hossza', () => {
  const w = world(['kotelhid']), [a, b] = w.players, R = w.L.sections[0].rope * T;
  put(a, 21, 11); put(b, 17, 11); run(w, 5);
  w.setInput(1, RIGHT); w.setInput(2, LEFT);
  let far = 0;
  for (let i = 0; i < 200; i++) { w.step(); far = Math.max(far, Math.hypot(a.x - b.x, a.y - b.y)); }
  assert.ok(far > R * 0.8 && far < R + T, `${far / T}`);
});
test('aki a kötélen lóg, azt az ugrás nyomva tartása felhúzza', () => {
  const w = world(['kotelfal']), [a, b] = w.players;
  put(a, 11, 16); put(b, 9.2, 19); run(w, 10);
  w.setInput(2, JUMP | RIGHT);
  run(w, 90);
  assert.ok(b.y + PH <= 16 * T + 1, `y=${(b.y + PH) / T}`);
});
test('az ágyúból csak a társ lő ki, ugrással ki lehet szállni', () => {
  const w = world(['agyu']), [a, b] = w.players, o = w.guns[0];
  const load = () => { a.off = 0; put(a, o.x / T, o.y / T + 0.4); run(w, 3); assert.equal(o.by, 1); };
  put(b, 3); load();
  w.flare(1); run(w, 2);
  assert.equal(o.by, 1);
  w.setInput(1, JUMP); run(w, 2); w.setInput(1, 0);
  assert.equal(o.by, null);
  run(w, 90); load();
  w.flare(2);
  assert.ok(run(w, 2).includes('boom'));
  run(w, 120);
  assert.ok(a.x > 19 * T && a.y + PH <= 19 * T + 1, 'a túlparton landol');
});
test('a buborék felvisz, ugrásra kipukkad', () => {
  const w = world(['buborek']), p = w.players[0];
  let seen = [];
  for (let i = 0; i < 900 && !p.bub; i++) { put(p, 8, 18.9); w.step(); seen.push(...w.events); }
  assert.ok(p.bub && seen.includes('bubble'));
  const y = p.y; run(w, 60);
  assert.ok(p.y < y - 40);
  w.setInput(1, JUMP);
  assert.ok(run(w, 2).includes('pop') && !p.bub);
});
test('a manó elszalad, és csak a csapda fogja meg', () => {
  const w = world(['mano']), o = w.imps[0], x = o.x;
  put(w.players[0], x / T - 2.5); run(w, 30);
  assert.ok(o.x > x && !w.gates[0].open);
  const pl = w.L.plates[0];
  Object.assign(o, { x: (pl.x + pl.w / 2) * T - o.w / 2, y: 19 * T - o.h });
  put(w.players[0], 3);
  assert.ok(run(w, 3).includes('trap'));
  assert.ok(o.caught && w.gates[0].open);
});
test('a Nagy Moly a felvillanót követi, és a kristályra csalva veszít', () => {
  const w = world(['moly']), [a, b] = w.players;
  put(a, 9); put(b, 20);
  w.flare(2);
  for (let i = 0; i < 300 && w.moth.mode !== 'remeg'; i++) w.step();
  assert.ok(Math.abs(w.moth.x - b.x) < T);
  for (const c of w.crystals) { w.moth.mode = 'csap'; Object.assign(w.moth, { x: c.x, y: c.y - 2 * T, t: 0 }); put(a, 9); put(b, 9); run(w, 20); assert.ok(c.lit); }
  assert.equal(w.moth.mode, 'legyőzve');
  run(w, 3);
  assert.ok(w.gates.every((g) => g.open));
});
test('az ár az aljára viszi azt, akit elér', () => {
  const w = world(['torony', 10, 0.3]), [a, b] = w.players;
  const spots = w.L.planks.filter((p) => p[1] < 14 && p[1] > 8);
  put(a, spots[0][0] + 1, spots[0][1]); put(b, spots[0][0] + 2, spots[0][1]);
  const seen = run(w, 3000);
  assert.ok(seen.includes('splash'));
  assert.ok(a.y > 17 * T && b.y > 17 * T);
});
test('egyedül a trükkgomb felvillan és fordít', () => {
  const n = SOLO_LEVELS.findIndex((l) => l.sections.some(([t]) => t === 'fenyut')), k = SOLO_LEVELS[n].sections.findIndex(([t]) => t === 'fenyut');
  const w = new SoloWorld(SOLO_LEVELS[n], k); run(w, 20);
  const m = w.mirrors.filter((o) => o.x > w.L.sections[k].x * T)[0], p = w.players[0], turn = m.turn;
  Object.assign(p, { x: m.x - PW / 2, y: m.y + 10 });
  w.setInput(1, TRICK);
  assert.ok(run(w, 2).includes('flare'));
  assert.notEqual(m.turn, turn);
});
