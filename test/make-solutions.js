// Megkeresi és elmenti az iker- és bukfencfejezetek megoldását: node test/make-solutions.js
// Csak azt keresi újra, aminek a mentett megoldása már nem jó. A teszt ezeket a gombnyomásokat játssza vissza.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { replay, search } from './solver.js';
import { SOLO_LEVELS, SOLO_SECTIONS } from '../public/shared/solo.js';

const mode = (n, k) => SOLO_SECTIONS[SOLO_LEVELS[n].sections[k][0]].mode;
if (isMainThread) {
  const file = new URL('./solo-solutions.json', import.meta.url);
  const old = existsSync(file) ? JSON.parse(readFileSync(file)) : {}, out = {}, jobs = [];
  SOLO_LEVELS.forEach((level, n) => level.sections.forEach((_, k) => {
    if (mode(n, k) === 'echo') return;
    const id = `${n}.${k}`;
    out[id] = old[id];
    if (!old[id] || !replay(level, k, old[id].split(' ').map((v) => v.split('x').map(Number)))) jobs.push([n, k]);
  }));
  const count = Math.min(jobs.length, availableParallelism());
  await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: true });
    const next = () => { const job = jobs.shift(); if (job) w.postMessage(job); else { w.terminate(); resolve(); } };
    w.on('message', ([id, path]) => { if (!path) console.error(`NINCS MEGOLDÁS: ${id}`); out[id] = path; next(); });
    w.on('error', reject);
    next();
  })));
  writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
} else if (workerData) {
  parentPort.on('message', ([n, k]) => {
    let path = null;
    for (const [grain, limit] of [[10, 6000], [5, 40000]]) path ??= search(SOLO_LEVELS[n], k, { trick: mode(n, k) === 'flip', grain, limit });
    parentPort.postMessage([`${n}.${k}`, path && path.filter(([, t]) => t).map((v) => v.join('x')).join(' ')]);
  });
}
