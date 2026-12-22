// Robotjátékosok: minden fejezettípushoz tudnak egy megoldást, csak gombnyomásokkal.
import { World, T, PW, PH, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';

const G = 19;
const cx = (p) => p.x + PW / 2;
function* all(gens) {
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
    const under = [...w.solids, ...w.blocks, ...w.lifts, ...w.thin.filter((l) => l.lit), ...w.players.filter((q) => q !== p)]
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
function* tower(w, team, x, k, from) {
  const members = team.slice(0, k + 1), rest = team.slice(k + 1);
  yield* go(w, members[0], x, { tol: 4 });
  yield* spread(w, [...members.slice(1), ...rest], (from ?? x - 1.3) - 1.2);
  for (let j = 1; j < members.length; j++) yield* mount(w, members[j], members[j - 1], from);
  return members.at(-1);
}
function* leap(w, p, x) { // a torony tetejéről jobbra
  p.input = JUMP;
  yield* wait(12);
  for (let i = 0; i < 12; i++) { p.input = RIGHT | JUMP; yield; }
  yield* go(w, p, x);
}
function* push(w, team, b, x) {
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
};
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
function* spread(w, list, x) {
  const riding = () => list.filter((p) => p.support?.kind === 'player');
  for (let done = false; !done;) {
    list.sort((a, b) => b.x - a.x);
    const g = all(list.map((p, i) => go(w, p, x - i * 0.9, { tol: 14 })));
    for (let t = 0; !(done = g.next().done) && t < 300; t++) yield;
    for (const p of riding()) { // aki más fején ragadt, hátrafelé leugrik
      done = false;
      list.forEach((q) => { q.input = 0; });
      for (let t = 0; t < 200 && (!p.support || p.support.kind === 'player'); t++) {
        p.input = LEFT | (t % 40 < 20 ? JUMP : 0);
        yield;
      }
      p.input = 0;
    }
  }
}
function* until(gen, stop) { while (!stop() && !gen.next().done) yield; }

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
    yield* scripts[s.type](ctx, ...w.spec.sections[i].slice(1));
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
