// Robotjátékosok: minden fejezettípushoz tudnak egy megoldást, csak gombnyomásokkal.
import { split } from '../public/shared/levels.js';
import { bigScripts } from './big-bots.js';
import { World, T, PW, PH, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';

const G = 19;
export const cx = (p) => p.x + PW / 2;
export function* all(gens) {
  let live = gens;
  while (live.length) { live = live.filter((g) => !g.next().done); if (live.length) yield; }
}
export function* wait(n) { while (n--) yield; }

export function* go(w, p, x, { tol = 6 } = {}) {
  const i = w.players.indexOf(p);
  let stuck = 0, last = p.x, hold = 0;
  while (Math.abs(cx(p) - x * T) > tol || !p.support) {
    const d = x * T - cx(p), dir = Math.abs(d) > tol ? Math.sign(d) : 0;
    const slow = Math.abs(d) < 24 && Math.abs(p.vx) > 1.2;
    let bits = !dir || slow ? 0 : dir > 0 ? RIGHT : LEFT;
    stuck = bits && Math.abs(p.x - last) < 0.2 ? stuck + 1 : 0;
    last = p.x;
    const probe = cx(p) + dir * 4;
    const under = [...w.solids, ...w.blocks, ...w.lifts.filter((l) => l.y < 20.5 * T), ...w.thin.filter((l) => l.lit && w.holds(l, p)), ...w.flips.filter((l) => l.c === w.phase), ...w.players.filter((q) => q !== p)]
      .some((s) => probe > s.x - 2 && probe < s.x + s.w + 2 && s.y >= p.y + PH - 2);
    if (p.support && !hold && (stuck > 6 + i * 9 || (dir && !under))) hold = 24;
    if (hold > 1) bits |= JUMP;
    if (hold) hold--;
    p.input = bits;
    yield;
  }
  p.input = 0;
}
// p felugrik `on` fejére; from: honnan indul (csempe)
export function* mount(w, p, on, from) {
  while (p.support !== on) {
    if (p.support) {
      yield* go(w, p, from ?? cx(on) / T - 1.3);
      yield* wait(6);
      p.input = JUMP;
      yield;
    }
    const above = p.y + PH < on.y + 1, d = cx(on) - cx(p);
    p.input = JUMP | (above && Math.abs(d + -p.vx * 3) > 4 ? (d - p.vx * 3 > 0 ? RIGHT : LEFT) : 0);
    yield;
  }
  p.input = 0;
  yield* wait(12);
}
// Tornyot épít x-nél; a team[0] van alul. A többiek hátrébb várnak.
export function* tower(w, team, x, k, from) {
  const members = team.slice(0, k + 1), rest = team.slice(k + 1);
  yield* go(w, members[0], x, { tol: 4 });
  yield* spread(w, [...members.slice(1), ...rest], (from ?? x - 1.3) - 1.2);
  for (let j = 1; j < members.length; j++) yield* mount(w, members[j], members[j - 1], from);
  return members.at(-1);
}
export function* leap(w, p, x) { // a torony tetejéről jobbra
  p.input = JUMP;
  yield* wait(12);
  for (let i = 0; i < 12; i++) { p.input = RIGHT | JUMP; yield; }
  yield* go(w, p, x);
}
export function* push(w, team, b, x) {
  while (b.x < x * T) { team.forEach((p) => { p.input = RIGHT; }); yield; }
  team.forEach((p) => { p.input = 0; });
  yield* wait(40);
}

const scripts = {
  * toronykapu({ w, X, team, below }, k = 1, m = 1) {
    for (let j = 0; j < m; j++) {
      const g = X + 14 + 12 * j;
      const top = yield* tower(w, team(), g - 0.5, below(k));
      yield* leap(w, top, g + 4);
      yield* wait(5);
      yield* all(team().map((p, i) => go(w, p, g + 7 - i, { tol: 14 })));
    }
  },
  * valto({ w, X, team }, m = 1) {
    for (let j = 0; j < m; j++) {
      const d = X + 14 + 12 * j, t = team(), holder = t.at(-1);
      // A leghátsó tartja, a többiek átmennek.
      yield* all(t.slice(0, -1).map((p, i) => go(w, p, d - 0.8 - i * 0.9, { tol: 200 })));
      yield* go(w, holder, d - 3);
      yield* spread(w, t.slice(0, -1), d + 4 + 0.9 * (t.length - 2));
      yield* go(w, holder, d + 2);
    }
  },
  * szikla({ w, X, team, block }) {
    yield* push(w, team(), block(), X + 18.9);
    yield* go(w, team()[0], X + 25, { tol: 10 });
    yield* wait(5);
  },
  * ladatorony({ w, X, team, block }) {
    yield* push(w, team(), block(), X + 18.9);
    const [a, b, ...rest] = team();
    yield* go(w, a, X + 20.4, { tol: 4 });
    yield* all(rest.map((p, i) => go(w, p, X + 16 - i, { tol: 14 })));
    while (b.support?.kind !== 'block') yield* go(w, b, X + 19.4, { tol: 4 });
    yield* mount(w, b, a, X + 19.4);
    yield* leap(w, b, X + 25);
  },
  * godor({ w, X, team, block }, m = 1) {
    for (let j = 0; j < m; j++) {
      const c = X + 17 + 17 * j;
      yield* all(team().map((p, i) => go(w, p, c - 8 - i * 0.9, { tol: 14 })));
      yield* push(w, team(), block(j), c + 0.05);
      yield* all(team().map((p, i) => go(w, p, c + 8.6 - i * 0.9, { tol: 14 })));
    }
  },
  * fenyhid({ w, X, team, below, embers, end }, len = 6, gap = 0, wave = 0, k = 0) {
    const e = embers()[0], step = 2 + gap, start = X + 8 + gap;
    const lost = () => team().some((p) => cx(p) < (X + 7.8) * T);
    for (let tries = 0; tries < 12; tries++) {
      let ok = true;
      if (!k) {
        // Párokban kelnek át; páratlan létszámnál hárman indulnak.
        const t = team(), groups = [];
        while (t.length) groups.push(t.splice(0, t.length === 3 ? 3 : 2));
        for (const grp of groups) {
          if (cx(grp.at(-1)) > (end - 3) * T) continue; // ők már átértek
          yield* all(grp.map((p, i) => go(w, p, X + 7.4 - i * 0.9)));
          for (let i = 0; i < len && ok; i++) {
            const c = start + i * step + 1;
            // Hármas csoportnál a középső addig hátul marad, amíg az utolsó felzárkózik.
            const moves = grp.length === 3 && i
              ? [[0, 0.6], [1, 0.6 - step], [2, -0.3 - step], [1, -0.3]] : [[0, 0.6], [1, -0.3]];
            for (const [j, dx] of moves) {
              yield* until(go(w, grp[j], c + dx, { tol: 10 }), () => i > 1 && grp.some((p) => cx(p) < (X + 5.2) * T));
              if (i && grp.some((p) => cx(p) < (X + (i > 1 ? 7 : 5.2)) * T)) { ok = false; break; }
            }
          }
          if (!ok) break;
          if (grp.length === 3) { // az utolsó sem maradhat egyedül a pallón
            const c = start + (len - 1) * step + 1;
            for (const [j, x] of [[0, end - 2], [1, c + 0.6], [2, c - 0.3]]) yield* until(go(w, grp[j], x, { tol: 10 }), () => grp.some((p) => cx(p) < (X + 7) * T));
          }
          yield* all(grp.map((p, i) => go(w, p, end + 5.2 - (groups.indexOf(grp) * 2 + i) * 0.85, { tol: 14 })));
        }
        if (ok && (e.done || e.by !== null)) return;
      } else {
        const walk = function* (from, to) {
          for (let x = from; x <= to && !(x > X + 14 && lost()); x += 0.5) {
            yield* until(all(team().map((p, i) => go(w, p, x - i * 0.9, { tol: 14 }))), () => x > X + 14 && lost());
          }
        };
        const at = e.hx / T;
        yield* walk(X + 5, at);
        for (let j = 0; j < 4 && e.by === null && !e.done && !lost(); j++) {
          const t = team(), top = yield* tower(w, t, at, below(k));
          top.input = JUMP;
          yield* wait(20);
          top.input = 0;
          yield* wait(25);
        }
        if (e.by !== null) yield* walk(at + 0.5, end + 5);
        if (!lost()) return;
      }
      // Valaki leesett: mindenki visszamegy a mécseshez (R), és újra próbálják.
      for (const p of w.players) { p.input = 0; w.respawn(p.id); }
      yield* wait(20);
    }
  },
  * lift({ w, X, team, below, lift }, h, k = 1) {
    yield* all(team().map((p, i) => go(w, p, X + 14.4 - i * 0.9)));
    while (lift().y > lift().to) yield;
    yield* all(team().map((p, i) => go(w, p, X + 19.5 - i * 0.9, { tol: 14 })));
    const top = yield* tower(w, team(), X + 20.4, below(k));
    yield* leap(w, top, X + 22.5);
  },
  * oszlopok({ w, X, end, team, embers }, count, pw, gap) {
    yield* hop(w, team(), Array.from({ length: count }, (_, i) => X + 8 + gap + i * (pw + gap) + pw / 2), end);
    const e = embers()[0];
    if (!e.done && e.by === null) throw new Error('a parázs kimaradt');
  },
  * toronylap({ w, X, team }, k = 2) {
    const n = Math.min(k, w.players.length);
    const t = team();
    yield* go(w, t[0], X + 13.35, { tol: 4 });
    for (let j = 1; j < n; j++) yield* mount(w, t[j], t[j - 1], X + 11.2);
  },
  * emelet({ w, X, team, below }, k = 1) {
    const top = yield* tower(w, team(), X + 8.5, below(k));
    yield* leap(w, top, X + 13);
    const rest = team().filter((p) => p !== top);
    yield* all(rest.map((p, i, a) => go(w, p, X + 21 + [0, 1, 2, 3, 4][a.length - 1 - i], { tol: 14 })));
    yield* go(w, top, X + 18.6, { tol: 14 });
  },
  * omlo({ w, X, end, team }, len, gap = 0) {
    yield* hop(w, team(), Array.from({ length: len }, (_, i) => X + 9 + gap + i * (2 + gap)), end, 140);
  },
  * liftkezelo({ w, X, team, lift }) {
    const t = team(), op = t.at(-1), rest = t.slice(0, -1);
    const aboard = (list) => lift().y === lift().from && list.every((p) => w.restsOn(p, lift()));
    while (!aboard(rest)) {
      yield* all(rest.map((p, i) => go(w, p, X + 13.4 - i * 0.88)));
      while (lift().y < lift().from) yield;
      yield* all(rest.map((p, i) => go(w, p, X + 18.5 - i * 0.9)));
      yield* wait(5);
    }
    yield* go(w, op, X + 8.75, { tol: 10 });
    while (lift().y > lift().to) yield;
    yield* all(rest.map((p, i) => go(w, p, X + [27.4, 26.5, 25.6, 22.2, 21.3][i], { tol: 8 })));
    yield* go(w, op, X + 12);
    while (lift().y < lift().from) yield;
    yield* go(w, op, X + 16);
    yield* go(w, rest[Math.min(2, rest.length - 1)], X + 24, { tol: 14 });
    while (lift().y > lift().to) yield;
    yield* go(w, op, X + 20);
  },
  * perem({ w, X, team, below, lift }, k = 1) {
    const top = yield* tower(w, team(), X + 13.5, below(k));
    yield* leap(w, top, X + 17);
    const rest = team().filter((p) => p !== top);
    yield* spread(w, rest, X + 13.4);
    yield* go(w, top, X + 20);
    while (lift().y > lift().to) yield;
    yield* spread(w, rest, X + 18.2);
  },
  * ritmus({ w, X, team, seq }) {
    const t = team();
    yield* go(w, t[0], X + 20, { tol: 10 });
    yield* spread(w, t.slice(1, -1), X + 16.5);
    const left = t.at(-1), who = [left, t[0]];
    yield* go(w, left, X + 9, { tol: 10 });
    yield* wait(90);
    while (!seq().done) {
      const p = who[seq().order[seq().progress]];
      while (!p.support) yield;
      p.input = JUMP; yield* wait(3); p.input = 0;
      yield; while (!p.support) yield;
      yield* wait(2);
    }
  },
  * titkos({ w, X, team, seq }) {
    const p = team()[0], gap = (i) => X + 9 + 4 * i - 0.5; // az i. lap előtti rés
    let at = 0;
    yield* go(w, p, gap(0));
    for (const target of seq().order) {
      while (at !== target) { // átugrik a közbeeső lapokon
        const dir = target > at ? 1 : -1;
        yield* go(w, p, dir > 0 ? gap(at) : gap(at) - 1.6, { tol: 4 });
        p.input = JUMP;
        yield* wait(2);
        const goal = gap(at + dir) - 0.6;
        do { const d = goal * T - cx(p) - p.vx * 3; p.input = JUMP | (Math.abs(d) < 5 ? 0 : d > 0 ? RIGHT : LEFT); yield; } while (!p.support);
        p.input = 0;
        yield* wait(8);
        at += dir;
      }
      yield* go(w, p, X + 9.8 + 4 * at, { tol: 8 });
      yield* wait(3);
      yield* go(w, p, gap(at));
    }
    if (!seq().done) throw new Error('rossz sorrend');
  },
  * nehez({ w, X, team, embers }, m = 1) {
    const carrier = team()[0];
    yield* go(w, carrier, X + 9);
    for (let j = 0; j < m; j++) {
      const s = X + 13 + 9 * j, helper = team().filter((p) => p !== carrier)[0];
      yield* go(w, helper, s - 0.5, { tol: 3 });
      yield* mount(w, carrier, helper, s - 1.8);
      yield* leap(w, carrier, s + 4);
      yield* go(w, helper, s + 5);
    }
    if (embers()[0].by !== carrier.id && !embers()[0].done) throw new Error('elveszett a parázs');
  },
  * szel({ w, X, team, block }, len) {
    yield* push(w, team(), block(), X + 11 + len + 7);
  },
  * felenk({ w, X, end, team }, len, gap = 0) {
    yield* hop(w, team(), Array.from({ length: len }, (_, i) => X + 14 + gap + i * (2 + gap)), end);
  },
  * rejtett(ctx, count, pw, gap) { yield* scripts.oszlopok(ctx, count, pw, gap); },
  * fuggo({ w, X, team, below, embers }, k = 1, m = 1) {
    for (let j = 0; j < m; j++) {
      const e = embers()[j];
      while (e.by === null && !e.done) {
        // Aki már visz parazsat, az ne kerüljön felülre.
        const carries = (p) => w.embers.some((o) => o.by === p.id);
        const need = below(k) + 1;
        const t = team();
        const top = t.findLast((p) => !carries(p));
        if (!top) { // mindenki visz egyet: leadják a mécsesnél
          yield* all(t.map((p, i) => go(w, p, X + 7 * (m - 1) + 19 - i * 0.9, { tol: 20 })));
          continue;
        }
        const others = t.filter((p) => p !== top);
        const order = [...others.slice(0, need - 1), top, ...others.slice(need - 1)];
        yield* tower(w, order, X + 12 + 7 * j, need - 1);
        top.input = JUMP;
        yield* wait(20);
        top.input = 0;
        yield* wait(25);
      }
    }
  },
  * libikoka({ w, X, team }, m = 1, h = 6) {
    for (let j = 0; j < m; j++) {
      const x = X + 17 * j, t = team(), up = t[0], hopper = t[1];
      yield* go(w, up, x + 14);
      yield* spread(w, t.slice(1), x + 7.6);
      while (up.support) {
        yield* go(w, hopper, x + 7.6);
        yield* wait(8);
        hopper.input = JUMP | RIGHT; yield;
        while (!hopper.support) { hopper.input = JUMP | (cx(hopper) < (x + 9.8) * T ? RIGHT : 0); yield; }
        hopper.input = 0; yield;
      }
      while (up.y + PH > (G - h) * T - 2) yield;
      yield* go(w, up, x + 18.8);
      yield* go(w, up, x + 23.6);
      yield* all(t.slice(1).map((p, i) => go(w, p, x + 22.6 - i * 0.9, { tol: 14 })));
    }
  },
  * merleg({ w, X, team, lift }, h = 5) {
    const t = team(), up = t[0], heavy = t.slice(1, 3);
    yield* go(w, up, X + 13);
    yield* spread(w, t.slice(1), X + 6);
    while (lift().y > lift().from) yield;
    yield* go(w, up, X + 15.5);
    yield* all(heavy.map((p, i) => go(w, p, X + 11.2 - i)));
    while (up.y + PH > (G - h) * T + 1) yield;
    yield* go(w, up, X + 19.7);
    yield* go(w, up, X + 25);
    yield* wait(150);
    for (const [i, p] of t.slice(1).entries()) { yield* go(w, p, X + 13); yield* wait(150); yield* go(w, p, X + 24 - i * 0.9, { tol: 14 }); yield* wait(100); }
  },
  * trambulin({ w, X, team, end }, m = 3, gap = 4) {
    for (const [i, p] of team().entries()) {
      let k = 0;
      while (cx(p) < (end - 7.8) * T || !p.support) {
        const goal = k < m ? X + 12.7 + k * (3 + gap) : end - 6;
        if (p.support && cx(p) < (X + 8) * T) { // elrugaszkodás
          k = 0;
          if (i || cx(p) < (X + 5) * T) yield* go(w, p, X + 6.4); yield* wait(5);
          p.input = RIGHT; while (cx(p) < (X + 7.8) * T) yield;
        }
        const d = goal * T - cx(p) - p.vx * 3, low = p.vy > 0;
        p.input = JUMP | (k === m && p.y + PH > (G - 4) * T && cx(p) > (end - 9) * T ? 0 : Math.abs(d) < 5 ? 0 : d > 0 ? RIGHT : LEFT);
        const before = p.vy;
        yield;
        if (low && before > 0 && p.vy < -8) k++;
      }
      yield* go(w, p, end + 5 - i * 0.9, { tol: 14 });
    }
  },
  * jeg({ w, X, team, end }, m, pw = 5, gap = 3) {
    yield* dashAll(w, team(), X, [8, ...Array.from({ length: m }, (_, i) => 8 + gap + i * (pw + gap) + pw)], end);
  },
  * szalag({ w, X, team, end }, m) {
    yield* dashAll(w, team(), X, [8, ...Array.from({ length: m }, (_, i) => 17 + 9 * i)], end);
  },
  * futas({ w, X, team, end }, m, k = 0) {
    const kind = (i) => [0, 1, 0, 2, 1, 2, 0][(i + k) % 7];
    const edges = Array.from({ length: m }, (_, i) => 11 + 6 * i - [0, 1.2, 0.6][kind(i)]);
    yield* all(team().map((p, i) => dash(w, p, X, edges, end + 4 - i)));
  },
  * szinhid({ w, X, team, end, embers }, m, gap = 2) {
    for (const [i, p] of team().entries()) {
      const xs = Array.from({ length: m }, (_, j) => X + 9 + gap + j * (2 + gap));
      yield* hop(w, [p], p.team ? [X + 7.4, ...xs] : xs, end - i * 0.9);
    }
    if (!embers()[0].done && embers()[0].by === null) throw new Error('a parázs kimaradt');
  },
  * fuggony({ w, X, team }) {
    const low = team().filter((p) => !p.team), high = team().filter((p) => p.team);
    for (const [i, p] of low.entries()) yield* go(w, p, X + 17.2 - i * 0.9, { tol: 14 });
    for (const [i, p] of high.entries()) {
      yield* go(w, p, X + 10.2, { tol: 10 });
      while (cx(p) < (X + 13.6) * T || !p.support) {
        if (p.support && p.y > 17 * T) yield* go(w, p, X + 10.2, { tol: 10 });
        p.input = RIGHT | JUMP; yield;
      }
      yield* go(w, p, X + 25 - i * 0.9);
    }
    yield* all(low.map((p, i) => go(w, p, X + 25 - i * 0.9, { tol: 14 })));
    yield* all(low.map((p, i) => go(w, p, X + 31.6 - i * 0.9, { tol: 14 })));
  },
  * pallok({ w, X, team, end }, m, gap = 2) {
    yield* ferry(w, team(), X, end, 60);
  },
  * komp({ w, X, team, end }) { yield* ferry(w, team(), X, end, 60); },
  * furesz({ w, X, team, end }, m) {
    const saws = w.saws.filter((s) => s.x > X * T && s.x < end * T);
    for (const [i, p] of team().entries()) {
      for (const s of saws) {
        yield* go(w, p, s.x / T - 2);
        let old = s.y; yield;
        while (!(s.y < old && s.y < 16.6 * T && s.y > 12 * T)) { old = s.y; yield; }
        yield* go(w, p, s.x / T + 2);
      }
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }
  },
  * portalok({ w, X, team }, ...good) {
    for (const [i, p] of team().entries()) {
      for (const [j, g] of good.entries()) {
        const x = X + 17 * j;
        for (let k = 0; k < g; k++) { // átugorja a rosszat
          yield* go(w, p, x + 6.3 + 3.5 * k, { tol: 4 });
          yield* wait(6);
          p.input = JUMP; yield* wait(4);
          while (!p.support) { p.input = JUMP | (cx(p) < (x + 9 + 3.5 * k) * T ? RIGHT : 0); yield; }
        }
        p.input = RIGHT;
        while (cx(p) < (x + 16) * T) yield;
      }
      yield* go(w, p, X + 17 * good.length + 9 - i * 0.9, { tol: 14 });
    }
  },
  * portalkapu({ w, X, team }, m = 1) {
    for (let j = 0; j < m; j++) {
      const x = X + 18 * j, t = team(), holder = t.at(-1);
      for (const [i, p] of t.slice(0, -1).entries()) yield* go(w, p, x + 10.6 - i * 0.9, { tol: 14 });
      yield* go(w, holder, x + 7.7);
      for (const [i, p] of t.slice(0, -1).entries()) {
        p.input = RIGHT; while (cx(p) < (x + 15) * T) yield;
        yield* go(w, p, x + 23 - i * 0.9, { tol: 14 });
      }
      if (!w.players.some((p) => p !== holder && cx(p) > (x + 20.1) * T && cx(p) < (x + 21.4) * T)) yield* go(w, t.at(-2), x + 20.7);
      holder.input = RIGHT; while (cx(holder) < (x + 15) * T) yield;
      yield* go(w, holder, x + 18);
    }
  },
  * valtofeny({ w, X, team, end }, m, gap = 1.5) {
    for (const [i, p] of team().entries()) {
      for (let k = 0; k <= m;) {
        const x = k < m ? X + 9 + gap + k * (2 + gap) : end + 1;
        if (k === 0) { yield* go(w, p, X + 5); if (w.phase) w.flare(p.id); }
        const g = go(w, p, x, { tol: 13 });
        let fell = false;
        yield* until((function* () { while (!g.next().done) { if (k < m && !p.support && w.phase !== k % 2) w.flare(p.id); yield; } }()), () => (fell = p.y > 19.4 * T || (k > 1 && cx(p) < (X + 6) * T)));
        if (fell) { p.input = 0; yield* wait(120); k = 0; } else k++;
      }
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }
  },
  * helycsere({ w, X, team, end }, m) {
    const zero = () => team().filter((p) => !p.team), one = team().filter((p) => p.team);
    for (const [i, p] of one.entries()) {
      while (cx(p) < (end - 6) * T) {
        for (const [j, q] of zero().entries()) yield* go(w, q, X + 13 - j * 0.9, { tol: 10 });
        yield* go(w, p, X + 8.4);
        w.flare(p.id); yield* wait(10);
        if (cx(p) < (X + 10) * T) throw new Error('a csere nem vitt be');
        yield* until(hop(w, [p], Array.from({ length: m }, (_, k) => X + 16 + 3 * k), end - i * 0.9), () => cx(p) < (X + 8) * T);
      }
    }
    yield* wait(80);
    yield* all(zero().map((p, i) => go(w, p, end + 1 - i * 0.9, { tol: 14 })));
  },
};
// Jobbra fut, és a megadott széleknél ugrik (x a fejezet elejétől).
function* dash(w, p, X, edges, x) {
  const left = [...edges];
  while (cx(p) < x * T) {
    while (left.length && cx(p) > (X + left[0]) * T + 14) left.shift();
    p.input = RIGHT | (left.length && cx(p) > (X + left[0]) * T - 10 ? JUMP : p.vy < 0 ? JUMP : 0);
    if (p.y > 19.4 * T) throw new Error('vízbe esett');
    yield;
  }
  p.input = 0;
}
function* dashAll(w, t, X, edges, end) {
  for (const [i, p] of t.entries()) {
    yield* dash(w, p, X, edges, end + 1);
    yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
  }
}
// Mozgó pallókon át: megvárja, amíg a következő elérhető.
function* ferry(w, t, X, limit) {
  const end = limit - 3;
  const stops = [...w.movers.filter((m) => m.x > X * T && m.x < end * T), ...w.solids.filter((s) => s.w === T && s.x > (X + 8) * T && s.x < end * T)]
    .sort((a, b) => (a.bx ?? a.x) - (b.bx ?? b.x));
  for (const [i, p] of t.entries()) {
    yield* go(w, p, X + 7.2);
    for (let k = 0; k <= stops.length; k++) {
      const o = stops[k], on = stops[k - 1], goal = () => (o ? o.x + o.w / 2 : (end + 0.8) * T);
      let old = goal();
      const near = () => { const e = on ? on.x + on.w : (X + 8) * T, g = (o ? o.x : end * T) - e, up = p.y + PH - (o ? o.y : G * T); const ok = g < 2.6 * T && g > -T && up < 1.4 * T && up > -3 * T; old = goal(); return ok; };
      const steer = (x, jump) => { const d = x - cx(p) - p.vx * 3; p.input = (Math.abs(d) < 6 ? 0 : d > 0 ? RIGHT : LEFT) | (jump ? JUMP : 0); };
      while (!near()) { if (on) steer(on.x + on.w - 14); yield; }
      const edge = () => (on ? on.x + on.w : (X + 8) * T) - 8;
      while (cx(p) < edge()) { p.input = RIGHT; yield; }
      p.input = RIGHT | JUMP; yield; yield;
      while (!p.support && p.y < 19.4 * T) { steer(goal(), true); yield; }
      if (p.y > 19.4 * T || cx(p) < (X + 7.9) * T) { p.input = 0; yield* wait(60); yield* go(w, p, X + 7.2); k = -1; continue; }
      p.input = 0;
    }
    yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
  }
}
// Egyesével, kőről kőre; aki leesik, elölről kezdi.
function* hop(w, t, stones, end, pause = 0) {
  for (const [rank, p] of t.entries()) {
    for (let i = 0; i < stones.length; i++) {
      let fell = false;
      yield* until(go(w, p, stones[i], { tol: 13 }), () => (fell = p.y > 19.4 * T || (i > 0 && cx(p) < (stones[0] - 3) * T)));
      if (fell) { // nekifutás nyugalomból, más ütemben
        p.input = 0;
        yield* wait(140);
        yield* go(w, p, stones[0] - 4.2);
        yield* wait(10);
        i = -1;
      }
    }
    yield* go(w, p, end + 5.2 - rank * 0.9, { tol: 14 });
    yield* wait(pause);
  }
}
// Sorba állnak x-től hátrafelé; ha egymásba akadnak, újraosztják a helyeket.
// walk: keskeny helyen a más fején álló nem ugrik, csak lesétál a sor végén.
export function* spread(w, list, x, walk = false) {
  const riding = () => list.filter((p) => p.support?.kind === 'player');
  for (let done = false; !done;) {
    list.sort((a, b) => b.x - a.x);
    const g = all(list.map((p, i) => go(w, p, x - i * 0.9, { tol: 14 })));
    for (let t = 0; !(done = g.next().done) && t < 300; t++) yield;
    for (const p of riding()) { // aki más fején ragadt, hátrafelé leugrik
      done = false;
      list.forEach((q) => { q.input = 0; });
      for (let t = 0; t < 200 && (!p.support || p.support.kind === 'player'); t++) {
        p.input = LEFT | (t % 40 < 20 && !(walk && t < 120) ? JUMP : 0);
        yield;
      }
      p.input = 0;
    }
  }
}
export function* until(gen, stop) { while (!stop() && !gen.next().done) yield; }

export function* solve(w) {
  for (let i = w.section; i < w.L.sections.length; i++) {
    const s = w.L.sections[i], X = s.x, end = s.beacon - 1;
    const inside = (o) => o.x >= X * T && o.x < (s.beacon + 6) * T;
    const ctx = {
      w, X, end,
      team: () => [...w.players].sort((a, b) => b.x - a.x),
      below: (k) => Math.min(k, w.players.length - 1),
      block: (j = 0) => w.blocks.filter(inside)[j],
      seq: () => w.seqs.find((q) => inside({ x: q.x * T })),
      lift: () => w.lifts.find(inside),
      embers: () => w.embers.filter((e) => e.sec === i),
    };
    yield* spread(w, ctx.team(), X + 6.6);
    yield* (scripts[s.type] || bigScripts[s.type])(ctx, ...split(w.spec.sections[i].slice(1)).args);
    // Sorban odaállnak, hogy minden parázs odaérjen; ha már ég, befér mindenki.
    yield* until(spread(w, ctx.team(), s.beacon + 4.4), () => w.beacon.lit);
    yield* until(all(ctx.team().map((p) => go(w, p, s.beacon + 2, { tol: 40 }))), () => w.section !== i || w.won);
    yield* wait(3);
    if (w.section === i && !w.won) throw new Error('a fejezet nem teljesült');
  }
}

// Visszaadja, hány másodpercig tartott; hibánál leírja, hol akadt el.
export function play(level, n, limit = 240) {
  const w = new World(level, Array.from({ length: n }, (_, i) => i + 1));
  w.spec = level;
  const bot = solve(w);
  const where = () => `${w.section + 1}. fejezet (${level.sections[w.section].join(' ')}), ${n} fő: ` +
    w.players.map((p) => `${(cx(p) / T - w.L.sections[w.section].x).toFixed(1)};${(p.y / T - G + PH / T).toFixed(1)}`).join(' | ');
  let t = 0, since = 0, sec = 0;
  for (let i = 0; i < 20; i++) w.step();
  while (!w.won) {
    try { bot.next(); } catch (e) { throw new Error(`${e.message} – ${where()}`); }
    w.step();
    t++;
    if (w.section !== sec) { sec = w.section; since = t; }
    if (t - since > limit * 60) throw new Error(`elakadt – ${where()}`);
  }
  return t / 60;
}
