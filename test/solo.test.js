// Egyszemélyes mód: minden fejezet megoldható, és trükk nélkül egyik sem.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOLO_LEVELS, SOLO_SECTIONS, SOLO_WORLDS, SoloWorld, TRICK, soloLevel } from '../public/shared/solo.js';
import { RIGHT, T } from '../public/shared/sim.js';
import { playEcho } from './solo-bots.js';
import { replay, search } from './solver.js';

const solutions = JSON.parse(readFileSync(new URL('./solo-solutions.json', import.meta.url)));

test('minden világhoz 4 pálya tartozik', () => assert.equal(SOLO_LEVELS.length, SOLO_WORLDS.length * 4));

SOLO_LEVELS.forEach((level, n) => level.sections.forEach(([type], k) => {
  const { mode } = SOLO_SECTIONS[type];
  test(`${n + 1}. ${level.name}, ${k + 1}. fejezet (${type})`, () => {
    if (mode === 'echo') playEcho(level, k);
    else assert.ok(replay(level, k, solutions[`${n}.${k}`].split(' ').map((v) => v.split('x').map(Number))), 'a mentett megoldás nem jó: node test/make-solutions.js');
    if (mode !== 'twin') assert.equal(search(level, k, { trick: false, grain: 8, limit: 8000 }), null, 'trükk nélkül is átjutni');
  });
}));

test('egy teljes pálya egyhuzamban, fejezetről fejezetre', () => {
  const w = new SoloWorld(SOLO_LEVELS[0]);
  for (let k = 0; k < 5; k++) playEcho(SOLO_LEVELS[0], k, w);
  assert.ok(w.won);
});
test('az iker a fejezet elejéig vár, és bajban mindketten elölről kezdik', () => {
  const w = new SoloWorld(soloLevel('x', ['tukor', { w: 24, pits: [[6, 3]] }]));
  const at = w.players[1].x;
  for (let i = 0; i < 90; i++) { w.setInput(1, RIGHT); w.step(); if (w.events.includes('splash')) break; }
  assert.ok(w.events.includes('splash'));
  assert.equal(w.players[1].x, at);
  assert.ok(w.me.x < 2 * T);
});
test('a túl hosszú felvétel magától leáll', () => {
  const w = new SoloWorld(soloLevel('x', ['tarts', 1]));
  for (let i = 0; i < 20; i++) w.step();
  w.setInput(1, TRICK); w.step(); w.setInput(1, 0);
  assert.ok(w.rec);
  for (let i = 0; i < 730; i++) w.step();
  assert.ok(!w.rec && w.echoes.length === 1);
});
