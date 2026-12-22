// Kereső: megállapítja, hogy egy egyszemélyes fejezet gombnyomásokkal megoldható-e.
// Szélességi keresés talajon álló állapotok között, makrólépésekkel (séta, ugrás, trükk).
import { SoloWorld, TRICK } from '../public/shared/solo.js';
import { LEFT, RIGHT, JUMP } from '../public/shared/sim.js';

const objects = (w) => [...w.players, ...w.gates, ...w.plates, ...w.lifts, ...w.embers, ...w.crumbles, ...w.blocks, ...w.moving, w.beacon];
const save = (w) => ({ players: [...w.players], met: w.met, awake: w.awake, phase: w.phase, chase: w.chase && { ...w.chase }, o: objects(w).map((o) => [o, { ...o }]) });
const load = (w, s) => {
  w.players = [...s.players]; w.met = s.met; w.awake = s.awake; w.phase = s.phase; w.chase = s.chase && { ...s.chase };
  for (const [o, v] of s.o) Object.assign(o, v);
};
const key = (w, grain) => w.players.map((p) => `${Math.round(p.x / grain)},${Math.round(p.y / 8)},${p.up ? 1 : 0}${p.small ? 1 : 0}`).join(';') + `|${w.phase}|${w.blocks.filter((b) => !b.gone && Math.abs(b.x - w.players[0].x) < 480).map((b) => `${Math.round(b.x / 16)},${Math.round(b.y / 16)}`).join()}` +
  `|${w.moving.filter((m) => m.bx > w.sectionInfo().x * 32 && m.bx < w.sectionInfo().beacon * 32).map((m) => `${Math.floor((m.t % m.period) / m.period * 10)}${+m.frozen}`).join()}` +
  `|${w.met ? 1 : 0}|${w.gates.map((g) => +g.open).join('')}|${w.embers.map((e) => (e.done ? 2 : e.by ? 1 : 0)).join('')}`;

// Makró: [gombok, legfeljebb ennyi lépésig, földet érésig tart?]
export const MOVES = [];
for (const d of [RIGHT, LEFT]) MOVES.push([[d, 3]], [[d, 12]], [[d | JUMP, 4]], [[d | JUMP, 10]], [[d | JUMP, 20]], [[JUMP, 20], [d, 14]]);
const TRICKS = [[[TRICK, 2]], [[TRICK | RIGHT, 30]], [[TRICK | LEFT, 30]]];

// Trükk repülés közben, várakozás: a levegőben is használható trükkökhöz.
const AIR = [[[TRICK, 2], [0, 12]], [[0, 25]]];
for (const d of [RIGHT, LEFT]) for (const n of [8, 14, 20, 26, 32]) AIR.push([[d | JUMP, n], [d | JUMP | TRICK, 2], [d | JUMP, 20]]);
for (const n of [12, 18]) AIR.push([[JUMP, n], [JUMP | TRICK, 2]]);
for (const d of [RIGHT, LEFT]) AIR.push([[d, 14], [d | TRICK, 2]]);
const aerial = (w) => ['valt', 'csere', 'zsugor', 'ido'].includes(w.mode);

// stops: hol ér véget egy-egy részfeladat; ezeket egymás után oldja meg, így a hosszú fejezet is gyors.
// Visszaadja a megoldást [[gombok, lépések], ...] alakban, vagy null-t.
export function search(level, section = 0, { trick = true, limit = 60000, grain = 5, moves = MOVES, air = true, stops = [] } = {}) {
  const w = new SoloWorld(level, section);
  if (trick && w.mode === 'echo') throw new Error('árnyékhoz robot kell (solo-bots.js)');
  for (let i = 0; i < 5; i++) w.step();
  const over = () => w.won || w.section !== section;
  let queue = [{ s: save(w), path: [[0, 5]] }];
  const seen = new Set([key(w, grain)]), rest = stops.map((x) => (w.sectionInfo().x + x) * 32);
  for (let i = 0; i < queue.length && i < limit; i++) {
    const { s, path } = queue[i];
    queue[i] = null;
    for (const move of trick ? [...moves, ...(aerial(w) ? (air ? AIR : AIR.slice(0, 2)) : TRICKS)] : aerial(w) ? [...moves, [[0, 25]]] : moves) {
      load(w, s);
      const done = [];
      let died = false;
      const run = (bits, n, until) => {
        let t = 0;
        while (t < n && !over()) {
          w.setInput(1, bits); w.step(); t++;
          died ||= w.events.includes('splash');
          if (until && w.players.every((p) => p.support)) break;
        }
        done.push([bits, t]);
      };
      for (const [bits, n] of move) run(bits, n);
      const dir = move.at(-1)[0] & 3;
      if (!w.players.every((p) => p.support)) run(dir, 120, true);
      run(0, 7); // megáll
      if (over()) return [...path, ...done];
      const k = key(w, grain);
      if (died || seen.has(k) || !w.players.every((p) => p.support)) continue;
      seen.add(k);
      if (w.me.x > rest[0] && !w.embers.some((e) => e.sec === section && !e.done && !e.by && e.hx < rest[0])) { // egy részfeladat kész: innen tiszta lappal keresünk tovább
        rest.shift(); seen.clear(); seen.add(k);
        queue = [{ s: save(w), path: [...path, ...done] }]; i = -1;
        break;
      }
      queue.push({ s: save(w), path: [...path, ...done] });
    }
  }
  return null;
}

export function replay(level, section, path) {
  const w = new SoloWorld(level, section);
  for (const [bits, n] of path) for (let i = 0; i < n; i++) { w.setInput(1, bits); w.step(); }
  return w.won || w.section > section;
}
