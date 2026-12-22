// Kereső: megállapítja, hogy egy egyszemélyes fejezet gombnyomásokkal megoldható-e.
// Szélességi keresés talajon álló állapotok között, makrólépésekkel (séta, ugrás, trükk).
import { SoloWorld, TRICK } from '../public/shared/solo.js';
import { LEFT, RIGHT, JUMP } from '../public/shared/sim.js';

const objects = (w) => [...w.players, ...w.gates, ...w.plates, ...w.lifts, ...w.embers, ...w.crumbles, w.beacon];
const save = (w) => ({ players: [...w.players], met: w.met, awake: w.awake, o: objects(w).map((o) => [o, { ...o }]) });
const load = (w, s) => {
  w.players = [...s.players]; w.met = s.met; w.awake = s.awake;
  for (const [o, v] of s.o) Object.assign(o, v);
};
const key = (w, grain) => w.players.map((p) => `${Math.round(p.x / grain)},${Math.round(p.y / 8)},${p.up ? 1 : 0}`).join(';') +
  `|${w.met ? 1 : 0}|${w.gates.map((g) => +g.open).join('')}|${w.embers.map((e) => (e.done ? 2 : e.by ? 1 : 0)).join('')}`;

// Makró: [gombok, legfeljebb ennyi lépésig, földet érésig tart?]
export const MOVES = [];
for (const d of [RIGHT, LEFT]) MOVES.push([[d, 3]], [[d, 12]], [[d | JUMP, 4]], [[d | JUMP, 10]], [[d | JUMP, 20]], [[JUMP, 20], [d, 14]]);
const TRICKS = [[[TRICK, 2]], [[TRICK | RIGHT, 30]], [[TRICK | LEFT, 30]]];

// Visszaadja a megoldást [[gombok, lépések], ...] alakban, vagy null-t.
export function search(level, section = 0, { trick = true, limit = 60000, grain = 5, moves = MOVES } = {}) {
  const w = new SoloWorld(level, section);
  if (trick && w.mode === 'echo') throw new Error('árnyékhoz robot kell (solo-bots.js)');
  for (let i = 0; i < 5; i++) w.step();
  const over = () => w.won || w.section !== section;
  let queue = [{ s: save(w), path: [[0, 5]] }];
  const seen = new Set([key(w, grain)]);
  for (let i = 0; i < queue.length && i < limit; i++) {
    const { s, path } = queue[i];
    queue[i] = null;
    for (const move of trick ? [...moves, ...TRICKS] : moves) {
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
