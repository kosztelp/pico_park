// Robotjátékosok végigjátsszák az összes pályát, hogy biztosan teljesíthetők legyenek.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, T, PW, PH, LEFT, RIGHT, JUMP } from '../shared/sim.js';
import { LEVELS } from '../shared/levels.js';

const cx = (p) => p.x + PW / 2;

function* all(...gens) {
  let live = gens;
  while (live.length) {
    live = live.filter((g) => !g.next().done);
    if (live.length) yield;
  }
}
function* wait(n) { while (n--) yield; }

function bot(w) {
  const P = w.players;
  const standable = () => [...w.solids, ...w.blocks, ...w.lifts, ...w.lights.filter((l) => l.lit), ...w.gates.filter((g) => !g.open)];
  // Elmegy x-hez (csempe); falnál és szakadéknál ugrik.
  function* go(i, x, { tol = 6, jump = true } = {}) {
    const p = P[i];
    let stuck = 0, last = p.x, hold = 0;
    while (Math.abs(cx(p) - x * T) > tol || !p.support) {
      const d = x * T - cx(p);
      const dir = Math.abs(d) > tol ? Math.sign(d) : 0;
      const slow = Math.abs(d) < 24 && Math.abs(p.vx) > 1.2; // fékez a cél előtt
      let bits = !dir || slow ? 0 : dir > 0 ? RIGHT : LEFT;
      stuck = bits && Math.abs(p.x - last) < 0.2 ? stuck + 1 : 0;
      last = p.x;
      const probe = cx(p) + dir * 18;
      const gap = !standable().some((s) => probe > s.x && probe < s.x + s.w && s.y >= p.y + PH - 2);
      if (jump && p.support && !hold && (stuck > 6 + i * 9 || (dir && gap))) hold = 22;
      if (hold > 1) bits |= JUMP;
      if (hold) hold--;
      p.input = bits;
      yield;
    }
    p.input = 0;
  }
  function* push(ids, block, x) {
    while (block.x < x * T) { ids.forEach((i) => { P[i].input = RIGHT; }); yield; }
    ids.forEach((i) => { P[i].input = 0; });
    yield* wait(20);
  }
  const ids = P.map((_, i) => i);
  const each = (f) => all(...ids.map(f));
  // 0. játékos alul áll x-nél, az 1. a fejéről ugrik tovább `over`-hez.
  function* boost(x, over) {
    yield* go(0, x);
    yield* go(1, x - 1.2);
    P[1].input = JUMP;
    yield* wait(8);
    while (!(P[1].support === P[0])) { P[1].input = JUMP | (cx(P[1]) < x * T - 3 ? RIGHT : 0); yield; }
    P[1].input = 0;
    yield* wait(12);
    P[1].input = JUMP;
    yield* wait(8);
    yield* go2(1, over);
  }
  function* go2(i, x) { // levegőből folytatja, az ugrást lenyomva tartva
    for (let k = 0; k < 14; k++) { P[i].input = RIGHT | JUMP; yield; }
    yield* go(i, x);
  }
  const finish = () => each((i) => go(i, w.L.beacon[0] + 2, { tol: 40 }));
  return { P, go, push, ids, each, boost, finish };
}

const scripts = [
  function* (w) {
    const b = bot(w);
    yield* all(...b.ids.slice(2).map((i) => b.go(i, 3 + i)));
    yield* b.boost(14.4, 21);
    assert.ok(w.gates[0].open);
    yield* b.each((i) => b.go(i, 26 - i));
    yield* b.go(0, 36.5);
    yield* b.go(0, 42);
    yield* b.finish();
  },
  function* (w) {
    const b = bot(w);
    yield* b.go(b.ids.length - 1, 11);
    const holder = b.ids.length - 1, rest = b.ids.slice(0, -1);
    // A lapon álló mellett át kell ugrani, ha valaki mögötte rekedt.
    yield* all(...rest.map((i) => b.go(i, 19 + (rest.length - 1 - i) * 1.2, { tol: 14 })));
    assert.ok(w.plates[1].active);
    yield* b.go(holder, 17.2);
    yield* all(...b.ids.map((i) => b.go(i, i === 1 ? 31 : i === 0 ? 34 : 24 + i, { tol: 10 })));
    assert.ok(w.plates[2].active);
    yield* b.go(0, 43);
    yield* b.go(0, 40.5);
    yield* b.go(0, 24, { tol: 30 });
    yield* b.finish();
  },
  function* (w) {
    const b = bot(w);
    yield* b.push(b.ids, w.blocks[0], 21.9);
    yield* b.each((i) => b.go(i, 28 + i * 1.5, { tol: 14 }));
    b.P[0].input = 0;
    const carrier = b.ids.at(-1);
    yield* b.go(carrier, 34);
    if (w.embers[0].by === null) { b.P[carrier].input = JUMP; yield* wait(30); b.P[carrier].input = 0; yield* wait(20); }
    assert.ok(w.embers[0].by !== null);
    yield* b.finish();
  },
  function* (w) {
    const b = bot(w);
    yield* b.each((i) => b.go(i, 11 - i));
    for (let x = 12; x <= 50; x++) yield* b.each((i) => b.go(i, x - i, { tol: 12 }));
    yield* b.finish();
  },
  function* (w) {
    const b = bot(w);
    yield* b.each((i) => b.go(i, 14.3 - i * 0.95));
    while (w.lifts[0].y > w.lifts[0].to) yield;
    yield* b.each((i) => b.go(i, 20.5 - i * 0.95));
    yield* b.boost(21.4, 23.5);
    assert.equal(w.embers[0].by, b.P[1].id);
    yield* b.go(0, 32);
    yield* b.finish();
  },
  function* (w) {
    const b = bot(w);
    yield* b.push(b.ids, w.blocks[0], 18.05);
    yield* wait(30);
    assert.ok(w.gates[0].open);
    yield* b.each((i) => b.go(i, 28 - i));
    for (let x = 29; x <= 46; x++) yield* b.each((i) => b.go(i, x - i * 0.95, { tol: 12 }));
    yield* b.boost(47.4, 54);
    assert.ok(w.gates[1].open);
    yield* b.each((i) => b.go(i, 63.3 - i * 0.95));
    while (w.lifts[0].y > w.lifts[0].to) yield;
    yield* b.each((i) => b.go(i, 74 - i));
    yield* b.finish();
  },
];

for (const n of [2, 3, 6]) {
  scripts.forEach((script, li) => {
    test(`${LEVELS[li].name} – ${n} játékos`, () => {
      const w = new World(li, Array.from({ length: n }, (_, i) => i + 1));
      for (let i = 0; i < 20; i++) w.step();
      const s = script(w);
      let t = 0, done = false;
      for (; t < 60 * 180 && !w.won; t++) { if (!done) done = s.next().done; w.step(); }
      assert.ok(w.won, `nem ért célba; ${w.players.map((p) => `${(cx(p) / T).toFixed(1)},${(p.y / T).toFixed(1)}`).join(' | ')}; parázs: ${JSON.stringify(w.embers)}`);
    });
  });
}
