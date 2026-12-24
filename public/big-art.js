// A nagy világok elemeinek rajza (shared/big.js): fénysugár, tükör, kötél, ágyú, buborék, manó, moly, ár.
// A kliens adja át a vásznat és a közös segédfüggvényeit; c = { g, L, s, now, seen, glow, rr, text, camY, vh, lamp }.
import { T, PW, PH } from './shared/sim.js';

const disc = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const near = (c, x, w = 1) => c.seen(x - 1, w + 2);

// Ami a lámpások mögé kerül.
export function bigBack(c) {
  const { g, L, s, now, glow, rr, text } = c;
  L.planks.forEach(([x, y, w]) => {
    if (!c.seen(x, w)) return;
    g.fillStyle = '#6b4a3c'; // tartókampók
    g.beginPath(); g.moveTo(x * T + 6, y * T + 8); g.lineTo(x * T + 14, y * T + 20); g.lineTo(x * T + 22, y * T + 8); g.fill();
    g.beginPath(); g.moveTo((x + w) * T - 22, y * T + 8); g.lineTo((x + w) * T - 14, y * T + 20); g.lineTo((x + w) * T - 6, y * T + 8); g.fill();
    rr(x * T, y * T, w * T, 11, 4, '#b98a5a');
    g.fillStyle = '#e0b888'; g.fillRect(x * T + 4, y * T, w * T - 8, 3);
    g.fillStyle = '#8a6240'; for (let k = 1.2; k < w; k += 1.3) g.fillRect((x + k) * T, y * T + 3, 2, 8);
  });
  L.movers.forEach((m, i) => { // óriáskerék: küllők és agy
    if (!m.ring || !c.seen(m.x - m.ring - 1, m.ring * 2 + 5)) return;
    const [x, y] = s.mv[i], cx = (m.x + m.w / 2) * T, cy = m.y * T;
    if (!m.phase) { g.strokeStyle = '#c99a4a70'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, m.ring * T, 0, 7); g.stroke(); }
    g.strokeStyle = '#c99a4aa0'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x + m.w * T / 2, y); g.stroke();
    disc(g, cx, cy, 14, '#7a5530'); disc(g, cx, cy, 6, '#f0c987');
  });
  L.crystals.forEach(({ x, y }, i) => {
    if (!near(c, x)) return;
    const on = s.cy?.[i] === '1', px = x * T, py = y * T;
    glow(px, py - 24, on ? 110 : 60, on ? '#ffd27a' : '#9fd0ff', on ? 0.8 : 0.3 + Math.sin(now / 500 + i) * 0.08);
    g.fillStyle = on ? '#ffe3a1' : '#8fb8e8';
    g.beginPath(); g.moveTo(px, py - 46); g.lineTo(px + 13, py - 26); g.lineTo(px + 8, py); g.lineTo(px - 8, py); g.lineTo(px - 13, py - 26); g.fill();
    g.fillStyle = on ? '#fff6dc' : '#cfe4ff'; g.beginPath(); g.moveTo(px, py - 46); g.lineTo(px + 3, py - 24); g.lineTo(px - 2, py); g.lineTo(px - 8, py); g.lineTo(px - 13, py - 26); g.fill();
  });
  L.beams.forEach(({ x, y, dx, dy }) => { // lámpa, amelyből a sugár jön
    if (!near(c, x)) return;
    g.save(); g.translate(x * T, y * T); g.rotate(Math.atan2(dy, dx));
    rr(-22, -11, 24, 22, 6, '#3a4a5c'); rr(-2, -8, 7, 16, 3, '#ffe3a1');
    g.restore();
  });
  for (const v of s.ry || []) {
    for (const [w, color, a] of [[13, '#ffd27a', 0.22], [6, '#ffe3a1', 0.55], [2.5, '#ffffff', 0.95]]) {
      g.strokeStyle = color; g.lineWidth = w; g.globalAlpha = a * (0.92 + Math.sin(now / 90) * 0.08); g.lineJoin = 'round';
      g.beginPath(); g.moveTo(v[0], v[1]); for (let i = 2; i < v.length; i += 2) g.lineTo(v[i], v[i + 1]); g.stroke();
    }
    g.globalAlpha = 1;
    glow(v.at(-2), v.at(-1), 34, '#ffe3a1', 0.6);
  }
  const me = s.p.filter((p) => c.mine(p[0]));
  L.mirrors.forEach(({ x, y }, i) => {
    if (!near(c, x)) return;
    const a = s.mi[i] === '1' ? Math.PI / 4 : -Math.PI / 4, px = x * T, py = y * T;
    const reach = me.some((p) => Math.hypot(px - p[1] - PW / 2, py - p[2] - PH / 2) < c.turnR &&
      !L.mirrors.some((o) => o.x !== x || o.y !== y ? Math.hypot(o.x * T - p[1] - PW / 2, o.y * T - p[2] - PH / 2) < Math.hypot(px - p[1] - PW / 2, py - p[2] - PH / 2) : false));
    if (reach) { // ezt fordítaná el
      g.strokeStyle = '#c8f7dc'; g.lineWidth = 3; g.setLineDash([7, 6]); g.lineDashOffset = -now / 40;
      g.beginPath(); g.arc(px, py, 29, 0, 7); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
    }
    disc(g, px, py, 8, '#3a4a5c');
    g.save(); g.translate(px, py); g.rotate(a);
    rr(-23, -5, 46, 10, 4, '#5b7890'); rr(-21, -3, 42, 5, 2, '#dff4ff');
    g.restore();
  });
  L.eyes.forEach(({ x, y, dark }, i) => {
    if (!near(c, x)) return;
    const on = s.ey[i] === '1', px = x * T, py = y * T, open = dark ? on : true;
    if (on) glow(px, py, 60, dark ? '#a98bff' : '#ffd27a', 0.6);
    disc(g, px, py, 17, dark ? '#2b2350' : '#6a4a30');
    if (open) {
      disc(g, px, py, 12, dark ? '#d9c8ff' : on ? '#ffe3a1' : '#c9b8a0');
      disc(g, px + Math.sin(now / 900 + i) * 3, py, dark ? 7 : on ? 4 : 7, '#1b1530');
    } else { g.strokeStyle = '#8a7cc0'; g.lineWidth = 3; g.beginPath(); g.arc(px, py - 3, 10, 0.4, Math.PI - 0.4); g.stroke(); }
  });
  L.plates.forEach((p, i) => { // manócsapda
    if (!p.imp || !c.seen(p.x, p.w)) return;
    const on = s.pl[i] === '1', x = p.x * T, w = p.w * T, y = p.y * T;
    g.strokeStyle = on ? '#ffc25c' : '#d9c8ff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 34); g.quadraticCurveTo(x + w / 2, y - 52, x + w, y - 34); g.lineTo(x + w, y); g.stroke();
    if (on) { g.lineWidth = 2; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x + w * k / 5, y); g.lineTo(x + w * k / 5, y - 42); g.stroke(); } }
  });
  L.gates.forEach((d, i) => { // több zár: mind kell
    if (!d.all || s.g[i] === '1' || !c.seen(d.x, 1)) return;
    d.on.forEach((id, k) => {
      const e = L.eyes.findIndex((o) => o.id === id), p = L.plates.findIndex((o) => o.id === id);
      const on = (e >= 0 ? s.ey[e] : s.pl[p]) === '1', x = (d.x + 0.5) * T + (k - (d.on.length - 1) / 2) * 24, y = (d.y - 0.6) * T;
      disc(g, x, y, 9, '#14283a'); disc(g, x, y, 6, on ? '#ffc25c' : '#5a6a78');
      if (on) glow(x, y, 26, '#ffc25c', 0.6);
    });
  });
  L.guns.forEach(({ x, y }, i) => { if (near(c, x) && !s.gu[i][1]) gun(c, x * T, y * T, s.gu[i][0]); });
  rope(c, text);
}

function gun(c, x, y, angle, full) {
  const { g, rr } = c;
  g.save(); g.translate(x, y + 4); g.rotate(-angle * Math.PI / 180);
  rr(-18, -16, 54, 32, 10, '#3a3f55'); rr(28, -18, 11, 36, 4, '#c99a4a'); rr(-6, -16, 6, 32, 2, '#565d7a');
  if (!full) disc(g, 37, 0, 8, '#14182a');
  g.restore();
  disc(g, x, y + 14, 14, '#8a5a3a'); disc(g, x, y + 14, 5, '#c99a4a');
}

function rope({ g, L, s }) {
  if (!s.ro) return;
  const R = L.sections[s.c].rope * T;
  for (let i = 1; i < s.p.length; i++) {
    if (s.ro[i - 1] !== '1') continue;
    const [a, b] = [s.p[i - 1], s.p[i]], ax = a[1] + PW / 2, ay = a[2] + 20, bx = b[1] + PW / 2, by = b[2] + 20, d = Math.hypot(ax - bx, ay - by);
    if (d > R * 1.6) continue;
    const sag = Math.max(0, R - d) * 0.45, tight = d > R * 0.93;
    for (const [w, color] of [[6, '#5a4030'], [3, tight ? '#ffd9a0' : '#d8b080']]) {
      g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(ax, ay);
      g.quadraticCurveTo((ax + bx) / 2, Math.min((ay + by) / 2 + sag, Math.max(ay, by) + 60), bx, by); g.stroke();
    }
  }
}

// Ami a lámpások elé kerül.
export function bigFront(c) {
  const { g, L, s, now, glow, rr } = c;
  L.guns.forEach(({ x, y }, i) => {
    const [angle, by] = s.gu[i];
    if (!by || !near(c, x)) return;
    gun(c, x * T, y * T, angle, true);
    const r = angle * Math.PI / 180, lx = x * T + Math.cos(r) * 34, ly = y * T + 4 - Math.sin(r) * 34;
    disc(g, lx, ly, 10, c.lamp(by)); // kikandikál
    glow(lx, ly, 46, c.lamp(by), 0.5);
    g.fillStyle = '#ffe3a1';
    for (let k = 2; k < 8; k++) { g.globalAlpha = 0.8 - k * 0.09; disc(g, x * T + Math.cos(r) * k * 28, y * T - Math.sin(r) * k * 28 + k * k * 0.9, 3.5, '#ffe3a1'); } // merre visz
    g.globalAlpha = 1;
  });
  for (const [x, y, up] of s.bu || []) {
    const r = 25 + Math.sin(now / 260 + x) * 1.2;
    g.globalAlpha = 0.28; disc(g, x, y, r, '#a8ecff'); g.globalAlpha = 1;
    g.strokeStyle = up ? '#e8fbff' : '#a8dcee'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r - 6, 3.6, 4.5); g.stroke();
  }
  (s.im || []).forEach(([x, y, caught, dir], i) => {
    if (!c.seen(x / T, 1)) return;
    const hop = dir ? Math.abs(Math.sin(now / 70)) * 3 : Math.sin(now / 400 + i), cx = x + 11, cy = y + 10 - hop;
    g.fillStyle = '#1c1430';
    g.beginPath(); g.moveTo(cx - 12, y + 20); g.quadraticCurveTo(cx - 15, cy - 9, cx - 8, cy - 15); g.lineTo(cx - 3, cy - 9); g.lineTo(cx + 3, cy - 9); g.lineTo(cx + 8, cy - 15); g.quadraticCurveTo(cx + 15, cy - 9, cx + 12, y + 20); g.fill();
    impEyes(g, cx, cy, dir, caught);
  });
  if (s.mo) moth(c);
  if (s.fl !== undefined) {
    const sec = L.sections[s.c], x0 = sec.x * T, w = sec.flood.w * T, bottom = Math.min(19 * T, c.camY + c.vh);
    if (s.fl < bottom) {
      g.fillStyle = '#4b9fb4b8';
      g.beginPath(); g.moveTo(x0, bottom);
      for (let k = 0; k <= w; k += 8) g.lineTo(x0 + k, s.fl + Math.sin(k / 24 + now / 300) * 4);
      g.lineTo(x0 + w, bottom); g.fill();
      g.strokeStyle = '#d8f8ff'; g.lineWidth = 3; g.beginPath();
      for (let k = 0; k <= w; k += 8) g.lineTo(x0 + k, s.fl + Math.sin(k / 24 + now / 300) * 4);
      g.stroke();
    }
  }
}
const impEyes = (g, cx, cy, dir, caught) => {
  for (const d of [-5, 5]) { disc(g, cx + d + dir * 2, cy - 1, 3.6, caught ? '#9a8cc0' : '#ffe25c'); disc(g, cx + d + dir * 3, cy - 1, 1.6, '#1c1430'); }
};

function moth({ g, s, now, glow, rr }) {
  const [x0, y, mode, t] = s.mo, warn = mode === 'remeg', x = x0 + (warn ? Math.sin(now / 14) * 4 : 0);
  const down = mode === 'kábult', dead = mode === 'legyőzve';
  if (dead && t > 0) return;
  if (warn) { // ide csap le
    g.strokeStyle = '#ff6b6b'; g.lineWidth = 3; g.setLineDash([10, 8]); g.globalAlpha = 0.7;
    g.beginPath(); g.moveTo(x0, y + 40); g.lineTo(x0, 19 * T); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    g.fillStyle = '#ff6b6b60'; g.beginPath(); g.ellipse(x0, 19 * T, 40, 8, 0, 0, 7); g.fill();
  }
  glow(x, y, 120, dead ? '#ffd27a' : '#8a6bd0', dead ? 0.8 : 0.35);
  const flap = mode === 'alszik' || dead ? 0.35 : down ? 0.2 : mode === 'csap' ? 0.25 : 0.65 + Math.sin(now / (warn ? 30 : 75)) * 0.35;
  const [wing, spot, body] = dead ? ['#ffe3a1', '#ffb05c', '#d99a5c'] : ['#5d4a80', '#c9a9ff', '#2e2145'];
  for (const d of [-1, 1]) {
    g.save(); g.translate(x, y); g.scale(d * flap, 1);
    g.fillStyle = wing;
    g.beginPath(); g.moveTo(4, -10); g.quadraticCurveTo(60, -64, 92, -34); g.quadraticCurveTo(96, 4, 40, 12); g.quadraticCurveTo(74, 30, 52, 48); g.quadraticCurveTo(24, 46, 4, 12); g.fill();
    disc(g, 62, -24, 12, spot); disc(g, 62, -24, 6, body); disc(g, 42, 28, 7, spot);
    g.restore();
  }
  rr(x - 11, y - 20, 22, 54, 11, body); rr(x - 9, y + 2, 18, 5, 2, wing); rr(x - 8, y + 14, 16, 5, 2, wing);
  disc(g, x, y - 22, 13, body);
  g.strokeStyle = body; g.lineWidth = 3;
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 5, y - 32); g.quadraticCurveTo(x + d * 10, y - 52, x + d * 22, y - 54); g.stroke(); }
  for (const d of [-6, 6]) disc(g, x + d, y - 22, 5, down || mode === 'alszik' ? '#4b3a68' : dead ? '#ffffff' : warn || mode === 'csap' ? '#ff5a5a' : '#ffe25c');
  if (down) for (let k = 0; k < 3; k++) disc(g, x + Math.cos(now / 200 + k * 2.1) * 26, y - 46 + Math.sin(now / 200 + k * 2.1) * 7, 4, '#ffe25c');
}

// A sötét fejezetekben ezek is világítanak: [x, y, sugár].
export function bigLights({ L, s }) {
  const out = [];
  for (const v of s.ry || []) {
    for (let i = 2; i < v.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(v[i] - v[i - 2], v[i + 1] - v[i - 1]) / 70));
      for (let k = 0; k <= n; k++) out.push([v[i - 2] + (v[i] - v[i - 2]) * k / n, v[i - 1] + (v[i + 1] - v[i - 1]) * k / n, 62]);
    }
  }
  const here = L.sections[s.c], inside = (o) => o.x > here.x && o.x < here.beacon;
  for (const o of [...L.mirrors, ...L.eyes, ...L.guns].filter(inside)) out.push([o.x * T, o.y * T, 64]);
  for (const o of L.crystals.filter(inside)) out.push([o.x * T, (o.y - 0.7) * T, 80]);
  for (const [x, y] of s.bu || []) out.push([x, y, 55]);
  if (s.mo && s.mo[2] !== 'legyőzve') out.push([s.mo[0], s.mo[1], 105]);
  if (s.fl !== undefined) for (let k = 1; k < here.flood.w; k += 2) out.push([(here.x + k) * T, s.fl, 60]);
  return out;
}
// Manószemek a sötétben.
export function bigGleam({ g, s, seen }) {
  for (const [x, y, caught, dir] of s.im || []) if (seen(x / T, 1)) impEyes(g, x + 11, y + 10, dir, caught);
}
