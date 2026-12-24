// Látható visszajelzések: por, szikra, összelapulás, rázkódás, sima kapuk. Mindent a pillanatképek különbségéből
// következtet ki, ezért a szobában lévő többi gépen is ugyanúgy működik, és a fizikát nem érinti.
import { T, PW, PH } from './shared/sim.js';

const MAX = 420, SCALE_MS = 170;
let parts = [], prev = null, key = '', shake = 0, before = 0;
const poses = new Map(), gates = [], steps = new Map();
let option = { shake: true, rich: true };
export const setFx = (o) => { option = { ...option, ...o }; };
const rnd = (a, b) => a + Math.random() * (b - a);

export function burst(x, y, n, { color = '#ffc25c', speed = 3, up = 0, life = 600, size = 3, grav = 0.12, glow = false, spread = Math.PI * 2, dir = -Math.PI / 2 } = {}) {
  if (!option.rich) n = Math.ceil(n / 3);
  for (let i = 0; i < n && parts.length < MAX; i++) {
    const a = dir + rnd(-0.5, 0.5) * spread, v = rnd(0.3, 1) * speed;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: rnd(0.6, 1) * life, age: 0, size: rnd(0.6, 1.3) * size, color: Array.isArray(color) ? color[i % color.length] : color, grav, glow });
  }
}
const dust = (x, y, n, color) => burst(x, y, n, { color, speed: 1.6, up: 0.5, life: 420, size: 4.5, grav: 0.01, spread: Math.PI });
export const jolt = (v) => { if (option.shake) shake = Math.max(shake, v); };
// A hangok jelzik azt is, amihez nem tartozik látható állapot.
export function cue(name) {
  if (name === 'boom') jolt(9);
  if (name === 'thud') jolt(12);
  if (name === 'shove') jolt(3);
  if (name === 'win') jolt(4);
}
export function reset() { parts = []; prev = null; gates.length = 0; poses.clear(); steps.clear(); shake = 0; }

// Képkockánként egyszer. say: hang, amit a látvány vált ki (földet érés, kapu, omlás).
export function update(s, L, id, now, color, say) {
  const dt = Math.min(50, now - before || 16), k = dt / 16.7;
  before = now;
  if (key !== id) { reset(); key = id; }
  shake *= 0.86 ** k; if (shake < 0.3) shake = 0;
  parts = parts.filter((p) => {
    p.age += dt;
    p.vy += p.grav * k; p.x += p.vx * k; p.y += p.vy * k; p.vx *= 0.98 ** k;
    return p.age < p.life;
  });
  L.gates.forEach((_, i) => { const want = s.g[i] === '1' ? 1 : 0; gates[i] = gates[i] === undefined ? want : gates[i] + (want - gates[i]) * (1 - 0.72 ** k); });
  const old = prev;
  prev = s;
  if (!old || old.c === undefined) return;
  const was = new Map(old.p.map((p) => [p[0], p]));
  for (const p of s.p) {
    const q = was.get(p[0]);
    if (!q) continue;
    const cx = p[1] + PW / 2, feet = p[6] ? p[2] : p[2] + PH, dx = p[1] - q[1], dy = p[2] - q[2];
    const inGun = s.gu?.some((o) => o[1] === p[0]);
    if (Math.hypot(dx, dy) > 3 * T) { // elbukott, helyet cserélt vagy örvénybe lépett
      burst(q[1] + PW / 2, q[2] + PH / 2, 16, { color: ['#ffffff', '#b9e4f0', '#ffe3a1'], speed: 3.4, life: 520 });
      burst(cx, p[2] + PH / 2, 12, { color: '#ffe3a1', speed: 2.2, life: 420, grav: 0 });
      poses.set(p[0], [now, 0.6, 1.4]);
      continue;
    }
    if (inGun) continue;
    if (p[4] && !q[4]) {
      const fall = steps.get(p[0])?.fall || 0;
      if (fall > 5) { dust(cx, feet, fall > 10 ? 9 : 5, color); poses.set(p[0], [now, 1 + Math.min(0.32, fall * 0.024), 1 - Math.min(0.3, fall * 0.022)]); say('land'); }
    }
    const run = steps.get(p[0]) || { at: 0, fall: 0, off: -1e9 };
    if (!p[4] && q[4]) run.off = now;
    if (!p[4] && now - run.off < 90 && Math.abs(dy) > 2 && (dy < 0) === !p[6]) { run.off = -1e9; dust(cx, feet, 6, color); poses.set(p[0], [now, 0.8, 1.22]); }
    run.fall = p[4] ? 0 : Math.max(run.fall * 0.9, Math.abs(dy) / k);
    if (p[4] && p[5] && now - run.at > 95) { run.at = now; burst(cx - p[3] * 9, feet - 3, 1, { color, speed: 0.8, up: 0.6, life: 620, size: 5, grav: 0 }); }
    steps.set(p[0], run);
  }
  if (old.e.length === s.e.length) s.e.forEach((e, i) => {
    const o = old.e[i];
    if (e[3] && e[3] !== o[3]) burst(e[0], e[1], 14, { color: ['#ffc25c', '#ff7a3c', '#ffe9b0'], speed: 3, life: 620, glow: true });
    if (e[2] && !o[2]) burst(o[0], o[1], 18, { color: ['#ffc25c', '#ffe9b0'], speed: 2.6, up: 1.5, life: 800, glow: true, grav: 0.05 });
  });
  const b = L.sections[s.c];
  if (s.c !== old.c && L.sections[old.c]) fire(L.sections[old.c], 24);
  else if (s.bc[0] && !old.bc[0]) { fire(b, 30); jolt(3); }
  if (s.cr) for (let i = 0; i < s.cr.length; i++) if (s.cr[i] === '2' && old.cr[i] !== '2') { const [x, y, w] = L.crumbles[i]; burst((x + w / 2) * T, y * T + 8, 12, { color: ['#b98a6a', '#6b4a3c'], speed: 2.4, life: 700, size: 5, grav: 0.25 }); say('crack'); }
  if (s.g.length === old.g.length) for (let i = 0; i < s.g.length; i++) if (s.g[i] !== old.g[i]) { const d = L.gates[i]; dust((d.x + d.w / 2) * T, (d.y + d.h) * T, 7, color); say('gate'); }
  s.gu?.forEach((o, i) => { if (!o[1] && old.gu?.[i]?.[1]) { const v = L.guns[i], a = -o[0] * Math.PI / 180; burst(v.x * T + Math.cos(a) * 36, v.y * T + Math.sin(a) * 36, 22, { color: ['#ffffff', '#c9d0dc', '#ffc25c'], speed: 5, life: 520, size: 6, grav: 0, dir: a, spread: 1.1 }); } });
  if (s.cy && old.cy) for (let i = 0; i < s.cy.length; i++) if (s.cy[i] === '1' && old.cy[i] !== '1') { const v = L.crystals[i]; burst(v.x * T, v.y * T - 24, 30, { color: ['#ffe3a1', '#ffffff', '#9fd0ff'], speed: 5, life: 900, glow: true }); jolt(8); }
  if (s.ph !== old.ph) jolt(3);
  if (s.w && Math.random() < 0.09 * k) { // tűzijáték a torony fölött
    const c = ['#ffc25c', '#ff8f78', '#8ec9ff', '#8fe0b0', '#d9a6ff'][Math.floor(Math.random() * 5)];
    burst((b.beacon + 2) * T + rnd(-260, 260), 19 * T - rnd(260, 430), 30, { color: [c, '#ffffff'], speed: 5, life: 1100, glow: true, grav: 0.06 });
  }
}
function fire(sec, n) { burst((sec.beacon + 2) * T, 19 * T - 60, n, { color: ['#ffc25c', '#ff7a3c', '#ffe9b0'], speed: 4, up: 2, life: 900, glow: true, grav: 0.08 }); }

export const gateOpen = (i, open) => gates[i] ?? (open ? 1 : 0);
// Mennyire nyúlt vagy lapult épp össze: [vízszintes, függőleges].
export function pose(id, now) {
  const v = poses.get(id);
  if (!v) return null;
  const t = (now - v[0]) / SCALE_MS;
  if (t >= 1) { poses.delete(id); return null; }
  const e = (1 - t) ** 2;
  return [1 + (v[1] - 1) * e, 1 + (v[2] - 1) * e];
}
export const shift = (now) => (shake ? [Math.sin(now / 17) * shake, Math.cos(now / 13) * shake * 0.7] : [0, 0]);
export function draw(g, x0, y0, x1, y1) {
  for (const p of parts) {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
    const a = 1 - p.age / p.life;
    g.globalAlpha = a * (p.glow ? 1 : 0.65);
    g.fillStyle = p.color;
    if (p.glow) g.globalCompositeOperation = 'lighter';
    g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, 7); g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  g.globalAlpha = 1;
}
export const count = () => parts.length;
