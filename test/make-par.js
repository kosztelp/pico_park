// Kiszámolja a pályák célidejét a robotok idejéből: node test/make-par.js (kb. 20 mp, pályamódosítás után kell)
import { readFileSync, writeFileSync } from 'node:fs';
import { LEVELS, buildLevel } from '../public/shared/levels.js';
import { SOLO_LEVELS, SOLO_SECTIONS, SoloWorld } from '../public/shared/solo.js';
import { T } from '../public/shared/sim.js';
import { play } from './bots.js';
import { playBig, playEcho } from './solo-bots.js';

const solutions = JSON.parse(readFileSync(new URL('./solo-solutions.json', import.meta.url)));
const run = (level) => buildLevel(level, 2).w * T / 3.4 / 60; // ennyi idő csak végigfutni
const round = (t) => Math.ceil(t / 5) * 5;
const coop = LEVELS.map((level) => round(play(level, 2) * 1.25));
const solo = SOLO_LEVELS.map((level, n) => {
  const t = level.sections.reduce((sum, [type], k) => {
    if (!SOLO_SECTIONS[type].big && SOLO_SECTIONS[type].mode !== 'echo') return sum + solutions[`${n}.${k}`].split(' ').reduce((a, v) => a + Number(v.split('x')[1]), 0) / 60;
    const w = new SoloWorld(level, k);
    (SOLO_SECTIONS[type].big ? playBig : playEcho)(level, k, w);
    return sum + w.time / 60;
  }, 0);
  return round(Math.max(t, run(level)) * 1.6);
});
const file = new URL('../public/shared/score.js', import.meta.url);
writeFileSync(file, readFileSync(file, 'utf8')
  .replace(/(export const PAR_COOP = )\[.*?\]/s, (_, a) => `${a}[${coop.join(', ')}]`)
  .replace(/(export const PAR_SOLO = )\[.*?\]/s, (_, a) => `${a}[${solo.join(', ')}]`));
