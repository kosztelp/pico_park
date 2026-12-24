// Megkeresi és elmenti az nem árnyékos fejezetek megoldását: node test/make-solutions.js
// Csak azt keresi újra, aminek a mentett megoldása már nem jó. A teszt ezeket a gombnyomásokat játssza vissza.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { replay, search } from './solver.js';
import { SOLO_LEVELS, SOLO_SECTIONS } from '../public/shared/solo.js';
import { LIBS, parse } from '../public/shared/maps.js';

const mode = (n, k) => SOLO_SECTIONS[SOLO_LEVELS[n].sections[k][0]].mode, big = (n, k) => SOLO_SECTIONS[SOLO_LEVELS[n].sections[k][0]].big;
if (isMainThread) {
  const file = new URL('./solo-solutions.json', import.meta.url);
  const old = existsSync(file) ? JSON.parse(readFileSync(file)) : {}, out = {}, jobs = [];
  SOLO_LEVELS.forEach((level, n) => level.sections.forEach((_, k) => {
    if (mode(n, k) === 'echo' || big(n, k)) return; // ezeket robot játssza (solo-bots.js)
    const id = `${n}.${k}`;
    out[id] = old[id];
    if (!old[id] || !replay(level, k, old[id].split(' ').map((v) => v.split('x').map(Number)))) jobs.push([n, k]);
  }));
  const save = () => writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`); // menet közben is ment
  const count = Math.min(jobs.length, availableParallelism());
  await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: true });
    const next = () => { const job = jobs.shift(); if (job) w.postMessage(job); else { w.terminate(); resolve(); } };
    w.on('message', ([id, path]) => { if (!path) console.log(`NINCS MEGOLDÁS: ${id} ${SOLO_LEVELS[Number(id.split('.')[0])].sections[Number(id.split('.')[1])]}`); else console.log(`${id} kész, hátravan: ${jobs.length}`); out[id] = path; save(); next(); });
    w.on('error', reject);
    next();
  })));
  save();
} else if (workerData) {
  parentPort.on('message', ([n, k]) => {
    let path = null;
    const m = mode(n, k), tries = m === 'csere' ? [[12, 12000, false], [12, 12000, true]]
      : m === 'ido' ? [[12, 15000, true]] : [[10, 6000, true], [5, 40000, true]];
    const [type, ...rest] = SOLO_LEVELS[n].sections[k], names = rest.filter((v) => typeof v === 'string');
    const stops = LIBS[type] ? names.slice(1).map((_, i) => parse(names.slice(0, i + 1), LIBS[type]).w - 1.9) : [];
    for (const [grain, limit, air] of tries) path ??= search(SOLO_LEVELS[n], k, { trick: m !== 'twin', grain, limit, air, stops });
    parentPort.postMessage([`${n}.${k}`, path && path.filter(([, t]) => t).map((v) => v.join('x')).join(' ')]);
  });
}
