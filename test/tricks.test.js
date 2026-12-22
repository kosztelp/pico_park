// A trükkös fejezeteket ne lehessen a trükk nélkül megoldani.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, T, RIGHT, JUMP } from '../public/shared/sim.js';
import { SoloWorld, soloLevel } from '../public/shared/solo.js';

// Mindenki jobbra fut és ugrál.
function rush(section, { n = 2, only, setup } = {}) {
  const w = new World({ name: 'x', sections: [section] }, Array.from({ length: n }, (_, i) => i + 1));
  setup?.(w);
  let best = 0;
  for (let t = 0; t < 3600 && !w.won; t++) {
    w.players.forEach((p) => { if (!only || only === p.id) p.input = RIGHT | (t % 45 < 20 ? JUMP : 0); });
    w.step();
    best = Math.max(best, ...w.players.map((p) => p.x / T));
  }
  return { w, best };
}

test('széllel szemben láda nélkül nem lehet haladni', () => {
  const { best } = rush(['szel', 12], { setup: (w) => { w.blocks = []; } });
  assert.ok(best < 13, `eljutott idáig: ${best}`);
});
test('a félénk pallón nem lehet együtt átrohanni', () => {
  const { w } = rush(['felenk', 6, 0]);
  assert.ok(!w.won);
});
test('a fénypallón egyedül nem lehet átjutni', () => {
  const { best } = rush(['fenyhid', 6], { only: 2 });
  assert.ok(best < 13, `eljutott idáig: ${best}`);
});
test('a nehéz parázzsal egyedül nem lehet falat mászni', () => {
  const { w } = rush(['nehez', 1], { only: 2, setup: (v) => { v.embers[0].by = 2; } });
  assert.ok(w.embers[0].by === 2 && w.embers[0].x / T < 13, `eljutott idáig: ${w.embers[0].x / T}`);
});
test('a ritmust egy ember nem tudja kidobolni', () => {
  const w = new World({ name: 'x', sections: [['ritmus', 0]] }, [1, 2]);
  const p = w.players[1];
  for (let t = 0; t < 7200; t++) { // ingázik a két dob között
    if (p.x < 7.8 * T) p.dir = RIGHT; else if (p.x > 19.5 * T) p.dir = 1;
    p.input = p.dir ?? RIGHT;
    w.step();
  }
  assert.ok(!w.seqs[0].done);
});

test('a kész fejezet ládája nem marad útban', () => {
  const w = new World({ name: 'x', sections: [['szikla'], ['szikla']] }, [1, 2]);
  w.enter(1);
  w.step();
  assert.deepEqual(w.blocks.map((b) => b.gone), [true, false]);
});

test('győzelem után a levegőben lévő játékos leér a földre', () => {
  for (const w of [new World({ name: 'x', sections: [['toronykapu', 1]] }, [1, 2]), new SoloWorld(soloLevel('x', ['lepcso', 1]))]) {
    w.players.forEach((p, i) => Object.assign(p, { x: w.beacon.x + 10 + i * 40, y: w.beacon.y + 5, vx: 3, vy: -5, support: null }));
    w.step();
    assert.ok(w.won && w.players.every((p) => !p.support));
    for (let i = 0; i < 90; i++) { w.players.forEach((p) => { w.setInput(p.id, RIGHT | JUMP); }); w.step(); }
    assert.ok(w.won && w.players.every((p) => p.support && p.y + p.h === 19 * T));
  }
});
