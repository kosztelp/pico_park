// Robot az árnyékos fejezetekhez, csak gombnyomásokkal. A többi fejezetet a solver.js oldja meg.
import { SoloWorld, TRICK } from '../public/shared/solo.js';
import { T, RIGHT, JUMP } from '../public/shared/sim.js';
import { go, mount, solve, wait } from './bots.js';

function* press(p) { p.input = TRICK; yield; p.input = 0; yield; }
function* fly(w, p, x) { // felugrik, majd jobbra az x-ig
  p.input = JUMP; yield* wait(14);
  for (let i = 0; i < 14; i++) { p.input = RIGHT | JUMP; yield; }
  yield* go(w, p, x);
}
// Nekifut, a peremen ugrik, és n lépés múlva a levegőben hagyja az árnyékát.
function* leaveInAir(w, p, edge, n) {
  yield* press(p);
  p.input = RIGHT;
  while (p.x + 13 < edge * T + 6) yield;
  p.input = RIGHT | JUMP;
  yield* wait(n);
  yield* press(p);
}
function* jumpTo(w, p, edge, target) {
  p.input = RIGHT;
  while (p.x + 13 < edge) yield;
  while (p.support !== target) {
    const d = target.x - p.x - p.vx * 3;
    p.input = JUMP | (Math.abs(d) < 4 ? 0 : d > 0 ? RIGHT : 1);
    if (p.y > 21 * T) throw new Error('lezuhant');
    yield;
  }
  p.input = 0;
  yield* wait(12);
}
const last = (w) => w.echoes.at(-1);

const scripts = {
  * tarts({ w, p, X }, m = 1, d = 7) {
    for (let j = 0; j < m; j++) {
      const a = X + 7 + (d + 6) * j;
      yield* press(p);
      yield* go(w, p, a + 1);
      yield* press(p);
      yield* wait(200);
      yield* go(w, p, a + d + 2.8);
    }
  },
  * lepcso({ w, p, X }, m = 1) {
    for (let j = 0; j < m; j++) {
      const f = X + 10 + 8 * j;
      yield* press(p);
      yield* go(w, p, f - 0.6, { tol: 4 });
      yield* press(p);
      yield* wait(200);
      yield* mount(w, p, last(w));
      yield* fly(w, p, f + 3);
    }
  },
  * levego({ w, p, X }, gap = 7, m = 1) {
    for (let j = 0; j < m; j++) {
      const e = X + 8 + (gap + 5) * j;
      yield* go(w, p, e - 3);
      yield* leaveInAir(w, p, e, 31);
      yield* wait(120);
      yield* jumpTo(w, p, e * T + 6, last(w));
      yield* fly2(w, p, e + gap + 1.5);
    }
  },
  * fuggofal({ w, p, X }) {
    yield* go(w, p, X + 10.4, { tol: 4 });
    yield* press(p);
    p.input = JUMP; yield* wait(5);
    yield* press(p);
    yield* wait(30);
    yield* mount(w, p, last(w), X + 9);
    yield* fly(w, p, X + 15);
  },
  * katapult({ w, p, X }) {
    yield* go(w, p, X + 11.4, { tol: 4 });
    yield* press(p);
    yield* wait(180);
    p.input = JUMP; yield* wait(45); p.input = 0;
    yield* press(p);
    const e = last(w);
    yield* mount(w, p, e, X + 10);
    const base = e.y;
    while (e.y > base - 80) yield;
    yield* fly(w, p, X + 15.5);
  },
  * mentokotel({ w, p, X }, m = 1) {
    yield* go(w, p, X + 7);
    yield* go(w, p, X + 9.5);
    for (let j = 0; j < m; j++) {
      const s = X + 13 + 8 * j;
      yield* go(w, p, s - 2.5);
      yield* press(p);
      yield* go(w, p, s - 0.6, { tol: 4 });
      p.input = RIGHT; yield* wait(9); p.input = 0;
      while (!p.support || p.y < 17 * T) yield;
      yield* go(w, p, s + 1.5);
      yield* press(p);
      yield* wait(5);
      yield* run(w, p, s, s + 4.5);
    }
  },
  * ketajto({ w, p, X }, d = 0) {
    yield* go(w, p, X + 2.5);
    yield* press(p);
    yield* go(w, p, X + 5.7);
    yield* wait(320);
    yield* go(w, p, X + 10.7);
    yield* press(p);
    yield* wait(60);
    yield* go(w, p, X + 18.5);
    yield* wait(320);
    yield* go(w, p, X + 23.5 + d);
  },
  * felvono({ w, p, X }, h) {
    yield* go(w, p, X + 9);
    yield* press(p);
    yield* wait(200);
    yield* go(w, p, X + 5.7);
    yield* press(p);
    yield* go(w, p, X + 14);
    while (w.lifts.find((l) => l.x === (X + 12) * T).y > (19 - h) * T) yield;
    yield* go(w, p, X + 18);
  },
  * letra({ w, p, X }) {
    yield* go(w, p, X + 11.4, { tol: 4 });
    yield* press(p);
    p.input = JUMP; yield* wait(5);
    yield* press(p);
    yield* wait(30);
    yield* mount(w, p, last(w), X + 10);
    yield* press(p);
    p.input = JUMP; yield* wait(5);
    yield* press(p);
    yield* wait(30);
    // az első árnyékról egyenesen fel a másodikra
    const e = last(w);
    for (let i = 0; i < 60 && p.support !== e; i++) { p.input = JUMP; yield; }
    p.input = 0; yield* wait(10);
    yield* fly(w, p, X + 15.5);
  },
  * duett({ w, p, X }, order = [0, 1, 0, 1]) {
    const q = w.seqs.find((v) => v.x * T > X * T && v.x < X + 28);
    yield* press(p);
    yield* go(w, p, X + 7);
    yield* wait(150);
    for (let i = 0; i < 5; i++) { p.input = JUMP; yield* wait(20); p.input = 0; yield* wait(64); }
    yield* press(p);
    yield* go(w, p, X + 19);
    while (!q.done) {
      if (q.order[q.progress] === 1 && p.support) { p.input = JUMP; yield* wait(3); p.input = 0; while (!p.support) yield; }
      yield;
    }
  },
  * fenyjaro({ w, p, X }, len = 2, rest = 3) {
    const end = X + 8 + len * 2 + rest;
    yield* go(w, p, X + 5);
    if (len <= 2) { yield* press(p); yield* go(w, p, X + 7.6); yield* press(p); } else yield* leaveInAir(w, p, X + 8, 31);
    yield* wait(120);
    p.input = RIGHT;
    const reach = Math.min(len, 4) * 2; // eddig világít
    while (p.x + 13 < (X + 8 + reach - 0.2) * T) yield;
    yield* fly2(w, p, end + 1.5);
  },
  * ajtosor({ w, p, X }) {
    yield* go(w, p, X + 2);
    yield* press(p);
    for (const [j, t] of [[0, 230], [1, 140], [2, 5]]) { yield* go(w, p, X + 4.7 + 4 * j); yield* wait(t); }
    yield* press(p);
    for (let j = 0; j < 3; j++) {
      yield* go(w, p, X + 15.8 + 4 * j);
      const g = w.gates.find((o) => o.x === (X + 17 + 4 * j) * T);
      while (!g.open) yield;
    }
    yield* go(w, p, X + 27.5);
  },
  * terasz({ w, p, X }) {
    for (const f of [X + 10, X + 19]) {
      yield* go(w, p, f - 0.6, { tol: 4 });
      yield* press(p);
      p.input = JUMP; yield* wait(5);
      yield* press(p);
      yield* wait(30);
      yield* mount(w, p, last(w), f - 2);
      yield* fly(w, p, f + 1);
    }
    yield* go(w, p, X + 23);
  },
  * kolanc({ w, p, X }, gap = 13) {
    yield* go(w, p, X + 5);
    yield* leaveInAir(w, p, X + 8, 31);
    yield* wait(120);
    yield* jumpTo(w, p, (X + 8) * T + 6, last(w));
    yield* extend(w, p);
    yield* extend(w, p);
    yield* fly2(w, p, X + 8 + gap + 2);
  },
  * szakadek({ w, p, X }, gap = 10) {
    yield* go(w, p, X + 5);
    yield* leaveInAir(w, p, X + 8, 31);
    yield* wait(120);
    yield* jumpTo(w, p, (X + 8) * T + 6, last(w));
    yield* press(p);
    p.input = RIGHT | JUMP; yield* wait(30);
    yield* press(p);
    yield* wait(60);
    const e = last(w);
    yield* jumpTo(w, p, p.x + 20, e);
    yield* fly2(w, p, X + 8 + gap + 2);
  },
};
// Ahogy a legutóbbi árnyékon áll, innen ugrik tovább, és újabbat hagy a levegőben.
function* extend(w, p) {
  yield* press(p);
  p.input = RIGHT | JUMP; yield* wait(30);
  yield* press(p);
  yield* wait(60);
  yield* jumpTo(w, p, p.x + 20, last(w));
}
function* fly2(w, p, x) { // lapos, hosszú ugrás
  p.input = RIGHT; yield* wait(4);
  p.input = RIGHT | JUMP; yield* wait(3);
  while (!p.support) yield;
  yield* go(w, p, x);
}
function* run(w, p, edge, x) { // nekifutásból át a résen
  p.input = RIGHT;
  while (p.x + 13 < edge * T) yield;
  yield* fly2(w, p, x);
}

export function playEcho(level, section, w = new SoloWorld(level, section)) {
  const s = w.L.sections[section], p = w.me;
  const [type, ...args] = level.sections[section];
  const bot = (function* () {
    yield* go(w, p, s.x + 1.5);
    yield* scripts[type]({ w, p, X: s.x }, ...args);
    yield* go(w, p, s.beacon + 2);
    yield* wait(10);
  })();
  const where = () => `${type}: x=${(p.x / T - s.x).toFixed(1)} y=${(p.y / T).toFixed(1)}`;
  for (let t = 0; !w.won && w.section === section; t++) {
    try { if (bot.next().done) throw new Error('nem teljesült'); } catch (e) { throw new Error(`${e.message} – ${where()}`); }
    w.step();
    if (t > 7200) throw new Error(`elakadt – ${where()}`);
  }
}

// A big.js fejezeteit a közös pályák robotja játssza végig, egyedül.
export function playBig(level, section, w = new SoloWorld(level, section)) {
  w.spec = level;
  for (let i = 0; i < 20; i++) w.step();
  const bot = solve(w), where = () => `${level.sections[section].join(' ')}: x=${(w.me.x / T - w.L.sections[section].x).toFixed(1)} y=${(w.me.y / T).toFixed(1)}`;
  for (let t = 0; !w.won && w.section === section; t++) {
    try { bot.next(); } catch (e) { throw new Error(`${e.message} – ${where()}`); }
    w.step();
    if (t > 14400) throw new Error(`elakadt – ${where()}`);
  }
}
