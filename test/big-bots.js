// Robotok a nagy világok fejezeteihez (public/shared/big.js), csak gombnyomásokkal. A legtöbb egyedül is működik.
import { T, PW, PH, LEFT, RIGHT, JUMP } from '../public/shared/sim.js';
import { all, cx, go, leap, mount, push, spread, tower, until, wait } from './bots.js';

const G = 19;
const steer = (p, x) => { const d = x - cx(p) - p.vx * 3; return Math.abs(d) < 5 ? 0 : d > 0 ? RIGHT : LEFT; };
const on = (p, s) => p.support && (p.support === s || (Math.abs(p.y + PH - s.y) < 2 && cx(p) > s.x - 10 && cx(p) < s.x + s.w + 10));
// Végigmászik egymás feletti deszkákon; ha leesik, onnan folytatja, ahol épp áll.
export function* route(w, p, stops, tries = 60) {
  const top = stops.at(-1);
  for (let t = 0; !(on(p, top) || (p.support && p.y + PH < top.y + 2 && cx(p) > top.x)); t++) {
    if (t > tries) throw new Error('nem jut fel a deszkákon');
    while (!p.support) { p.input = 0; yield; }
    const k = stops.findLastIndex((s) => on(p, s)), next = stops[k + 1], from = stops[k];
    if (from) { // a deszka széléhez áll, a következő felé
      const mid = next.x + next.w / 2, d = mid - cx(p);
      const x = () => Math.max(from.x + 8, Math.min(from.x + from.w - 8, mid - Math.sign(d) * Math.min(Math.abs(d), 1.4 * T)));
      for (let i = 0; i < 90 && Math.abs(cx(p) - x()) > 7 && p.support; i++) { p.input = steer(p, x()); yield; }
    } else if (p.y + PH < next.y * 1 - 4) { // túl magasan van: lelép
      const d = cx(p) > next.x + next.w / 2 ? LEFT : RIGHT, y = p.y;
      for (let i = 0; i < 150 && p.y < y + 20; i++) { p.input = d; yield; }
      continue;
    } else yield* until(go(w, p, (next.x + next.w / 2) / T - 0.6, { tol: 12 }), () => on(p, stops[0]));
    p.input = 0; yield; yield;
    if (on(p, next)) continue;
    p.input = JUMP; yield;
    for (let i = 0; i < 90 && !p.support; i++) { p.input = JUMP | steer(p, next.x + next.w / 2); yield; }
    p.input = 0; yield* wait(3);
  }
}
const thin = (w, x0, x1) => w.thin.filter((l) => l.x >= x0 * T - 1 && l.x < x1 * T);
const at = (w, x, y) => w.planks.find((l) => Math.abs(l.x - x * T) < 1 && Math.abs(l.y - y * T) < 1);

function* mirrors(w, p, X, id) {
  const want = [1, 1, 0, 0], list = w.mirrors.filter((m) => m.x > X * T && m.x < (X + 20) * T);
  const planks = [[5.9, 16.8], [9.2, 14.6], [5, 12.4], [13.2, 14.6], [17.4, 12.4]].map(([x, y]) => at(w, X + x, y));
  const spots = [
    function* () { yield* route(w, p, [planks[0], planks[1], planks[2]]); },
    function* () { yield* go(w, p, X + 12.5, { tol: 10 }); yield* go(w, p, X + 8); },
    function* () { yield* go(w, p, X + 16.5); },
    function* () { yield* route(w, p, [planks[0], planks[1], planks[3], planks[4]]); },
  ];
  for (const i of [0, 3, 2, 1]) {
    if (list[i].turn === want[i]) continue;
    yield* spots[i]();
    w.flare(p.id);
    yield* wait(5);
    if (list[i].turn !== want[i]) throw new Error(`a ${i}. tükör nem fordult`);
  }
  for (let i = 0; i < 90 && !w.active([id]); i++) yield;
  if (!w.active([id])) throw new Error('a fény nem ért a szembe');
}
function* herd(w, p, X) {
  const imp = w.imps.find((o) => o.hx > X * T && o.hx < (X + 28) * T);
  for (let t = 0; t < 12 && !imp.caught; t++) {
    yield* route(w, p, [at(w, X + 13, 16.6), w.solids.find((o) => o.x === (X + 18) * T && o.y === 17 * T)]);
    for (let i = 0; i < 90 && !imp.caught && imp.x > (X + 15) * T; i++) yield;
    yield* until(go(w, p, X + 12.4), () => imp.caught);
    p.input = 0;
    yield* wait(20);
  }
  if (!imp.caught) throw new Error('a manó megszökött');
}
function* lim(w, gen, n) { // legfeljebb n lépésig, aztán mindenki elengedi a gombokat
  let t = 0;
  yield* until(gen, () => t++ > n);
  for (const p of w.players) p.input = 0;
}
// Mind feljutnak az `up` magasságra: az első egy társa fejéről, a többi a magasabban álló szomszédja kötelén.
// dir: melyik oldalon van a fal (1), vagy a deszka szabad széle (-1); slot / near: hova álljanak a fent és a lent lévők.
function* hoist(w, x, dir, up, slot, near) {
  const list = w.players, above = (p) => p.support && p.y + PH < up * T + 2, higher = (q, p) => q?.support && q.y < p.y - 2 * T;
  const tried = new Map(), sort = (l) => l.sort((p, q) => dir * (q.x - p.x));
  for (let t = 0; !list.every(above); t++) {
    if (t > 50) throw new Error('nem jut fel a kötélen');
    yield* lim(w, slot(list.filter(above)), 300);
    const low = list.filter((p, i) => higher(list[i - 1], p) || higher(list[i + 1], p)), p = low.sort((a, b) => (tried.get(a) || 0) - (tried.get(b) || 0))[0];
    if (p) {
      tried.set(p, (tried.get(p) || 0) + 1);
      if (t % 3 < 2) yield* lim(w, near(list.filter((q) => !above(q))), 200);
      else yield* lim(w, go(w, p, x, { tol: 8 }), 200);
      for (const q of list) q.input = 0;
      yield* wait(4);
      for (let k = 0; k < 200 && !above(p); k++) { p.input = JUMP; yield; }
      p.input = 0; yield* wait(4);
      continue;
    }
    yield* lim(w, near([...list]), 200);
    const [a, b] = sort([...list]), [base, lead] = dir > 0 ? [a, b] : [b, a];
    yield* lim(w, (function* () {
      if (dir < 0) yield* go(w, lead, x - 1.3);
      yield* go(w, base, x, { tol: 4 });
      yield* mount(w, lead, base, x - 1.3);
      if (dir > 0) yield* leap(w, lead, x + 1.4);
      else { lead.input = JUMP; yield* wait(24); lead.input = 0; yield* wait(20); }
    })(), 600);
  }
  yield* lim(w, slot([...list]), 300);
  if (!list.every(above)) yield* hoist(w, x, dir, up, slot, near); // valaki közben lecsúszott
}
const land = (o, y) => { // hol ér le, akit most lőnek ki
  let x = o.x, h = o.y, vx = o.v * Math.cos(o.angle * Math.PI / 180), vy = -o.v * Math.sin(o.angle * Math.PI / 180);
  do { x += vx; vy = Math.min(12, vy + 0.55); h += vy; } while (vy < 0 || h < y - PH / 2);
  return x;
};
function* fly(w, p, gun, y, x0, x1) {
  const mate = w.players.find((q) => q !== p) || p;
  for (let t = 0; t < 8; t++) {
    yield* until(go(w, p, gun.x / T), () => p.gun);
    p.input = 0;
    yield* wait(12);
    for (let i = 0; i < 600 && !(land(gun, y * T) > x0 * T && land(gun, y * T) < x1 * T); i++) yield;
    w.flare(mate.id);
    while (!p.support) yield;
    if (Math.abs(p.y + PH - y * T) < 3 * T && cx(p) > (x0 - 2) * T && cx(p) < (x1 + 2) * T) return;
  }
  throw new Error('az ágyú rossz helyre lő');
}

export const bigScripts = {
  * fenyut({ w, X, team }, ...bits) {
    for (const [j] of bits.entries()) {
      const x = X + 28 * j, t = team();
      yield* mirrors(w, t[0], x, `${w.section}:a${j}`);
      yield* spread(w, team(), x + 32);
    }
  },
  * arnyek({ w, X, team, block }, k = 1) {
    const n = w.players.length, c = Math.min(k, Math.max(0, Math.floor(n / 2) - 1)), t = team();
    const front = t.slice(0, n - c - 1), back = t.slice(n - c - 1);
    yield* spread(w, front, X + 14);
    yield* tower(w, back, X + 9.6, c);
    yield* wait(10);
    const shade = front.slice(-c - 1), pass = front.slice(0, -c - 1);
    yield* all(front.map((p, i) => go(w, p, X + 25.6 - i * 0.9, { tol: 14 })));
    yield* tower(w, shade, X + 21, c);
    yield* wait(10);
    yield* spread(w, back, X + 18.6);
    yield* spread(w, [...pass, ...shade], X + 25.6);
    yield* spread(w, team(), X + 25.6);
    yield* push(w, team(), block(), X + 33.85);
    yield* spread(w, team(), X + 40.4);
  },
  * zsilip({ w, X, team }, m = 1) {
    for (let j = 0; j < m; j++) {
      const x = X + 29 * j, t = team(), holder = t.at(-1), rest = t.slice(0, -1), M = w.mirrors.filter((o) => o.x > x * T)[0];
      yield* spread(w, rest, x + 14.2);
      yield* go(w, holder, x + 9, { tol: 14 });
      if (M.turn) w.flare(holder.id);
      yield* wait(8);
      yield* all(rest.map((p, i) => go(w, p, x + 21.4 - i * 0.9)));
      w.flare(holder.id);
      yield* wait(8);
      yield* all(rest.map((p, i) => go(w, p, x + 25.8 + 0.9 * (rest.length - 1 - i), { tol: 10 })));
      yield* go(w, holder, x + 23.8);
    }
  },
  * kotelfal({ w, X, end }, m = 2) {
    for (let j = 0; j < m; j++) {
      const x = X + 10 + 7 * j;
      yield* spread(w, [...w.players], x - 1.5);
      yield* hoist(w, x - 0.5, 1, 16 - 3 * j, (up) => spread(w, up, x + 0.6 + 0.9 * (up.length - 1)), (low) => spread(w, low, x - 0.5));
    }
    yield* all([...w.players].sort((a, b) => b.x - a.x).map((p, i) => go(w, p, end + 4.6 - i * 0.9, { tol: 14 })));
  },
  * koteltorony({ w, X, end }, m = 6) {
    for (let i = 0; i < m; i++) { // a magasabb deszka bal végénél, vagy alatta
      const x = X + (i % 2 ? 5.2 : 4.4);
      yield* hoist(w, x, -1, G - 3.1 * (i + 1),
        (top) => spread(w, top, X + (i % 2 && i < m - 1 ? Math.min(8.2, 5.6 + 0.9 * (top.length - 1)) : Math.min(10.6, 7 + 0.9 * (top.length - 1))), true),
        (low) => spread(w, low, x + 0.9 * (low.length - 1), true));
    }
    yield* all([...w.players].sort((a, b) => b.x - a.x).map((p, i) => go(w, p, end + 4.6 - i * 0.9, { tol: 14 })));
  },
  * kotelhid({ w, X }, m = 4, gap = 3) {
    const list = w.players, s = 2.2 + gap, end = X + 23 + gap + m * s, stone = (k) => X + 23 + gap + (k - 1) * s;
    const at = (p) => (cx(p) < (X + 23.5) * T ? 0 : Math.min(m + 1, 1 + Math.floor((cx(p) / T - stone(1) + 1) / s)));
    const low = (p) => p.y > 11.2 * T;
    // A lánc sorrendjében állnak fel, az egyik vége megy elöl.
    const order = list[0].x > list.at(-1).x ? [...list] : [...list].reverse(), rank = list.map((p) => order.indexOf(p));
    for (const [r, p] of order.entries()) {
      for (let t = 0, x = X + 22 - 0.9 * r; Math.abs(cx(p) - x * T) > 12 || !p.support; t++) {
        if (t > 9) throw new Error('nem állnak sorba');
        yield* lim(w, spread(w, order.slice(r), x - (r < order.length - 1 ? 1.1 : 0)), 300);
        yield* lim(w, go(w, p, x, { tol: 10 }), 200);
        for (const q of list) for (let k = 0; k < 200 && !q.support; k++) { q.input = JUMP; yield; }
        for (const q of list) q.input = 0;
        yield* wait(8);
      }
    }
    for (let t = 0; list.some((p) => at(p) <= m || !p.support || cx(p) < (end + 0.4) * T); t++) {
      if (t > 60 * m) throw new Error('nem jut át a kötélhídon');
      const down = list.find((p) => !p.support); // aki lóg, azt felhúzzák
      if (down) {
        for (let k = 0; k < 200 && !down.support; k++) { down.input = JUMP; yield; }
        down.input = 0;
        yield* wait(8);
        continue;
      }
      if (list.every((p) => at(p) > m)) { yield* lim(w, spread(w, [...list], end + 5.4), 400); continue; }
      const pos = list.map(at), group = (k) => list.filter((_, j) => pos[j] === k);
      if (group(0).length) yield* lim(w, spread(w, group(0), X + 22), 200);
      const by = (r) => (order[r] ? pos[list.indexOf(order[r])] : undefined);
      const ok = (i) => pos[i] <= m && !(by(rank[i] - 1) < pos[i] + 1) && !(by(rank[i] + 1) < pos[i]) &&
        (pos[i] === m || group(pos[i] + 1).length < 2);
      const i = list.map((_, k) => k).filter(ok).sort((a, b) => pos[a] - pos[b] || rank[a] - rank[b])[0], p = list[i];
      if (i === undefined) throw new Error('beszorultak a kötélen');
      const to = pos[i] + 1, left = stone(to), there = group(to), next = order[rank[i] + 1];
      if (to === 1 && next) { // aki utána jön, közel áll, hogy elérjen a kötél
        yield* lim(w, go(w, p, X + 22.4), 150);
        yield* lim(w, go(w, next, X + 21.4, { tol: 12 }), 200);
      }
      if (to > m) { if (there.length) yield* lim(w, spread(w, there, end + 1 + 0.85 * there.length), 300); }
      else for (const q of there) yield* lim(w, go(w, q, left + 1.7, { tol: 5 }), 90); // helyet csinál
      yield* until(lim(w, go(w, p, to > m ? end + 0.7 : left + (there.length ? 0.5 : 1.1), { tol: 9 }), 240), () => low(p));
      p.input = 0;
      yield* wait(8);
    }
    yield* spread(w, [...list], end + 5.4);
  },
  * agyu({ w, X, team, end }, m = 2, gap = 10, swing = 0) {
    const guns = w.guns.filter((o) => o.sec === w.section), s = gap + 9;
    for (const [i, p] of team().entries()) {
      for (let j = 0; j < m; j++) yield* fly(w, p, guns[j], G, X + 9 + gap + j * s + (swing ? 1.5 : 0), X + 9 + gap + j * s + 7);
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }
  },
  * agyutorony({ w, X, team, end }, m = 3) {
    const guns = w.guns.filter((o) => o.sec === w.section);
    for (const [i, p] of team().entries()) {
      for (let j = 0; j < m; j++) yield* fly(w, p, guns[j], G - 7 * (j + 1), X + (j % 2 ? 0 : 12), X + (j % 2 ? 6 : 18));
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }
  },
  * buborek({ w, X, team, end }, m = 3) {
    const top = 11 - 6.5 * m, holes = Array.from({ length: m }, (_, i) => [12 - 6.5 * i, [2.4, 8, 5, 8, 2.4][i % 5] + 1.8]);
    yield* spread(w, team(), X + 5.6);
    let turn = 0;
    yield* all(team().map(function* (p, i) {
      while (turn < i) yield;
      for (let t = 0; cx(p) < (X + 13) * T; t++) {
        if (t > 9) throw new Error('nem jut fel a buborékkal');
        while (!w.near.bubbles.some((b) => b.up && b.by === null && b.y > 17.4 * T)) { p.input = 0; yield; }
        yield* until(go(w, p, X + 8), () => p.bub);
        while (!p.bub) { p.input = 0; yield; }
        turn = Math.max(turn, i + 1);
        while (p.bub) {
          const next = holes.find(([y]) => p.y + PH > (y - 0.2) * T);
          p.input = steer(p, (X + (next ? next[1] : 11.2)) * T);
          yield;
        }
        while (!p.support && cx(p) > (X + 7) * T) { p.input = RIGHT; yield; }
        p.input = 0;
        yield* wait(10);
      }
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }));
  },
  * kerek({ w, X, team }, m = 1) {
    const end = X + 8 + 14 * m;
    for (const [i, p] of team().entries()) {
      for (let j = 0, t = 0; j < m;) {
        if (t++ > 14) throw new Error('nem jut át a kerekeken');
        const x = X + 8 + 14 * j, goal = j === m - 1 ? end + 0.9 : x + 14, seats = w.movers.filter((o) => o.ring && Math.abs(o.bx - (x + 5.75) * T) < 1);
        yield* go(w, p, x - 0.7);
        let seat, old = new Map(seats.map((o) => [o, o.y])); yield;
        while (!(seat = seats.find((o) => o.y < old.get(o) && o.y < 19.2 * T && o.y > 18.1 * T && o.x < (x + 2) * T))) { old = new Map(seats.map((o) => [o, o.y])); yield; }
        p.input = RIGHT | JUMP; yield;
        for (let k = 0; k < 60 && !p.support; k++) { p.input = JUMP | steer(p, seat.x + seat.w / 2); yield; }
        while (p.support === seat && !(seat.x > (x + 9.6) * T && seat.y > 14.5 * T && seat.y < 18.6 * T)) { p.input = steer(p, seat.x + seat.w / 2); yield; }
        if (p.support === seat) { while (p.support === seat && cx(p) < seat.x + seat.w - 6) { p.input = RIGHT; yield; } p.input = RIGHT | JUMP; yield; }
        while (!p.support) { p.input = JUMP | steer(p, goal * T); yield; }
        p.input = 0; yield* wait(5);
        if (cx(p) > (goal - 1.6) * T) j++; else if (cx(p) < (X + 8) * T) j = 0;
      }
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }
  },
  * torony({ w, X, team, end }) {
    const stops = thin(w, X, X + 14).filter((o) => o.w === 3 * T && o.y > -99 * T).sort((a, b) => b.y - a.y);
    yield* spread(w, team(), X + 5.6);
    yield* all(team().map(function* (p, i) {
      yield* wait(i * 75);
      while (cx(p) < (X + 14) * T) { // ha közben elérte őket az ár, elölről
        yield* route(w, p, stops, 400);
        yield* until(go(w, p, X + 14.6), () => p.y > stops.at(-1).y + T);
      }
      yield* go(w, p, end + 5.2 - i * 0.9, { tol: 14 });
    }));
  },
  * mano({ w, X, team }, m = 1) {
    for (let j = 0; j < m; j++) {
      const x = X + 28 * j;
      yield* spread(w, team(), x + 5.6);
      yield* herd(w, team()[0], x);
      yield* spread(w, team(), x + 28);
    }
  },
  * terem({ w, X, team }) {
    yield* spread(w, team(), X + 5.6);
    yield* herd(w, team()[0], X);
    yield* spread(w, team(), X + 26.4);
    yield* mirrors(w, team()[0], X + 22, `${w.section}:f`);
    const t = team();
    yield* go(w, t[0], X + 51.35, { tol: 4 });
    if (t[1]) yield* mount(w, t[1], t[0], X + 49.2);
    yield* wait(10);
  },
  * moly({ w, X, team }, m = 3) {
    const p = team()[0];
    for (let t = 0; w.moth.mode !== 'legyőzve'; t++) {
      if (t > m * 6) throw new Error('a moly nem csap a kristályra');
      const c = w.near.crystals.find((o) => !o.lit);
      if (!c) { yield; continue; }
      yield* until(go(w, p, c.x / T), () => w.moth.mode === 'remeg');
      w.flare(p.id);
      while (w.moth.mode !== 'remeg') { p.input = steer(p, c.x); yield; }
      yield* until(go(w, p, c.x / T + (c.x / T > X + 11 + 8 * (m - 1) ? -4.4 : 4.4), { tol: 14 }), () => w.moth.mode === 'kábult' || w.moth.mode === 'legyőzve');
      p.input = 0;
      while (w.moth.mode === 'csap' || w.moth.mode === 'remeg') yield;
    }
  },
};
