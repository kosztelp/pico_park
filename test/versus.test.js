import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTS, GAMES, Series, VersusWorld, WINS } from '../public/shared/versus.js';
import { LEFT, RIGHT, JUMP, T } from '../public/shared/sim.js';

const seeded = (n) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
const start = (game, arena, ids = [1, 2], rng = seeded(7)) => { const w = new VersusWorld(game, arena, ids, rng); while (w.wait) w.step(); return w; };
const FIELDS = ['x', 'y', 'vx', 'vy', 'face', 'prev', 'coyote', 'buffer', 'boost', 'ported', 'far'];

// Szélességi keresés makrólépésekkel: odaér-e egy játékos a célhoz?
function reaches(w, done, limit = 9000) {
  const p = w.players[0], moving = w.moving, cr = w.crumbles;
  const save = () => ({ p: FIELDS.map((f) => p[f]), s: p.support, m: moving.map((m) => [m.t, m.x, m.y]), c: cr.map((c) => [c.timer, c.lit]), t: w.time });
  const load = (s) => { FIELDS.forEach((f, i) => { p[f] = s.p[i]; }); p.support = s.s; moving.forEach((m, i) => { [m.t, m.x, m.y] = s.m[i]; }); cr.forEach((c, i) => { [c.timer, c.lit] = s.c[i]; }); w.time = s.t; };
  const key = () => `${Math.round(p.x / 10)},${Math.round(p.y / 10)},${Math.round(p.vx)}|${moving.length ? Math.floor((moving[0].t % 600) / 40) : ''}|${cr.map((c) => (c.lit ? 0 : 1)).join('')}`;
  const moves = [];
  for (const d of [RIGHT, LEFT]) moves.push([d, 6], [d, 20], [d | JUMP, 12], [d | JUMP, 26], [d | JUMP, 40]);
  moves.push([JUMP, 30], [0, 25]);
  // Trambulinról: rásétál, felszáll, és a levegőben fordul vagy megy tovább.
  if (w.pads.length) for (const d of [RIGHT, LEFT]) for (const n of [4, 8, 14]) for (const m of [6, 18]) moves.push([d, n, m, 3 - d], [d, n, m, d]);
  const stack = [save()], seen = new Set();
  let best = -1e9;
  for (let i = 0; stack.length && i < limit; i++) {
    // Mindig a legígéretesebbet folytatjuk.
    let k = stack.length - 1;
    const s = stack.splice(k, 1)[0];
    for (const [bits, n, wait = 0, then = bits & 3] of moves) {
      load(s);
      p.input = 0; p.prev = 0;
      let dead = false;
      for (let j = 0; j < n + wait + 70 && !dead; j++) {
        p.input = j < n ? bits : j < n + wait || p.support ? 0 : then;
        w.step();
        if (w.events.includes('splash')) dead = true;
        if (done(w, p)) return true;
        if (j >= n + wait && p.support) break;
      }
      if (dead || p.lost) { p.lost = false; continue; }
      const id = key();
      if (seen.has(id)) continue;
      seen.add(id);
      best = Math.max(best, p.x);
      stack.push(Object.assign(save(), { score: done.score ? done.score(p) : p.x }));
    }
    stack.sort((a, b) => a.score - b.score);
  }
  reaches.best = best;
  return false;
}

for (let i = 0; i < COUNTS.verseny; i++) {
  test(`a(z) ${i + 1}. versenyszakasz teljesíthető`, () => {
    const w = start('verseny', [i], [1]);
    w.finish = () => { w.done = true; };
    w.time = 0;
    assert.ok(reaches(w, () => w.done), `elakadt itt: ${(reaches.best / T).toFixed(1)}`);
  });
}
for (let i = 0; i < COUNTS.lopas; i++) {
  for (const slot of [0, 5]) {
    test(`${i + 1}. parázsaréna, ${slot + 1}. hely: elérhető a parázs`, () => {
      const w = start('lopas', i, [1], () => 0.5), p = w.players[0], e = w.embers[0];
      const s = w.spawns.sort((a, b) => a[0] - b[0])[slot];
      Object.assign(p, { x: s[0], y: s[1] - p.h, vx: 0, vy: 0 });
      const done = () => e.by === p.id;
      done.score = (q) => -Math.abs(q.x - e.hx) - 3 * Math.abs(q.y - e.hy);
      assert.ok(reaches(w, done), 'nem érte el');
    });
  }
}

test('minden arénában szabad helyen kezdenek, és a talajra érkeznek', () => {
  for (const game of Object.keys(GAMES)) {
    for (let a = 0; a < COUNTS[game]; a++) {
      const w = start(game, game === 'verseny' ? [a] : a, [1, 2, 3, 4, 5, 6]);
      assert.equal(w.players.length, 6, `${game} ${a}`);
      for (const p of w.players) assert.ok(p.support, `${game} ${a}: ${p.id}. játékos nem áll`);
      assert.equal(w.out.length, 0);
    }
  }
});

test('parázslopás: érintésre gazdát cserél, a tartás pontot ér, 25 mp nyer', () => {
  const w = start('lopas', 0), [a, b] = w.players;
  Object.assign(a, { x: 15 * T, y: 12 * T }); Object.assign(b, { x: 200, y: 18 * T });
  w.pass(a);
  for (let i = 0; i < 60; i++) w.step();
  assert.equal(w.holder, a);
  assert.ok(w.score[1] >= 59);
  Object.assign(b, { x: a.x + 27, y: a.y });
  w.step();
  assert.equal(w.holder, b);
  w.step();
  assert.equal(w.holder, b, 'rögtön nem lehet visszavenni');
  Object.assign(a, { x: 200, y: 18 * T });
  for (let i = 0; i < 25 * 60 + 5; i++) w.step();
  assert.ok(w.over);
  assert.equal(w.winner, 2);
});

test('lökés: elrepíti a közelit, a távolit nem, és várni kell rá', () => {
  const w = start('lopas', 0), [a, b] = w.players;
  Object.assign(a, { x: 60, y: 19 * T - 30 }); Object.assign(b, { x: 110, y: 19 * T - 30 });
  assert.equal(w.flare(1), true);
  assert.equal(w.flare(1), false);
  for (let i = 0; i < 30; i++) w.step();
  assert.ok(b.x > 190, `csak idáig: ${b.x}`);
  for (let i = 0; i < 30; i++) w.step();
  const x = b.x;
  Object.assign(a, { x: 10 });
  assert.equal(w.flare(1), true);
  for (let i = 0; i < 20; i++) w.step();
  assert.equal(b.x, x);
});

test('forró parázs: akinél lejár, kiesik', () => {
  const w = start('krumpli', 0, [1, 2, 3]);
  for (let k = 0; k < 2; k++) {
    const id = w.holder.id;
    w.players.forEach((p, i) => Object.assign(p, { x: 40 + i * 200, y: 19 * T - 30 }));
    while (w.holder?.id === id && !w.over) w.step();
    assert.ok(w.out.includes(id));
  }
  assert.ok(w.over && w.winner && !w.out.includes(w.winner));
});

test('ki marad fent: mindegyik aréna véget ér, akkor is, ha senki sem mozdul vagy ügyesen kitart', () => {
  for (let a = 0; a < COUNTS.torony; a++) {
    for (const lively of [false, true]) {
      const rng = seeded(a + 3), w = start('torony', a, [1, 2, 3], rng);
      let n = 0;
      while (!w.over && n < 9000) {
        if (lively && n % 15 === 0) for (const p of w.players) p.input = Math.floor(rng() * 8);
        w.step(); n++;
      }
      assert.ok(w.over, `${a}. nem ért véget`);
      assert.ok(n > (lively ? 300 : 100), `${a}. túl hamar vége: ${n}`);
    }
  }
});

test('verseny: a bukó a legutóbbi ellenőrzőpontról folytatja, az első érkező nyer', () => {
  const w = start('verseny', [1, 0]), [a, b] = w.players;
  a.far = w.spawns[2][0] + 5;
  w.spawn(a, 0);
  assert.equal(a.x, w.spawns[2][0]);
  Object.assign(b, { x: w.beacon.x + 20, y: w.beacon.y + 20 });
  w.step();
  assert.ok(w.over && w.winner === 2);
});

test('sorozat: három győzelem a bajnok, közben kilépni és belépni is lehet', () => {
  const s = new Series('vegyes', [1, 2, 3], seeded(5)), games = new Set();
  let r = null, guard = 0;
  while (r !== 'end' && guard++ < 20) {
    games.add(s.game);
    if (guard === 2) { s.removePlayer(3); s.world.addPlayer(4); }
    s.setInput(1, RIGHT);
    s.world.wait = 0;
    s.world.finish(guard === 3 ? 2 : 1);
    do r = s.step(); while (!r);
    JSON.stringify(s.snapshot());
    if (r === 'next') { s.next([1, 2, 4]); assert.equal(s.world.players[0].input, RIGHT, 'a nyomva tartott gomb megmarad'); }
  }
  assert.equal(s.champion, 1);
  assert.equal(s.wins[1], WINS);
  assert.equal(games.size, 4);
  assert.equal(s.wins[3], undefined);
});
