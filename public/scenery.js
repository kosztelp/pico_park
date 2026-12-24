// A talaj anyaga és növényzete, a pára és a képszél sötétítése. A minták világonként egyszer készülnek el.
import { T } from './shared/sim.js';

const STYLE = { madarak: 'fu', fak: 'fu', fuszalak: 'fu', oszlopok: 'fu', nap: 'ko', vasar: 'ko', hamu: 'zsarat', jeg: 'ho', felhok: 'ho', fogaskerek: 'vas', tenger: 'hinar', uveg: 'kristaly', bolygok: 'kristaly', hold: 'fu', molyok: 'pokhalo', ketvilag: 'ko' };
export const hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const mixed = (hex, to, k) => {
  const [a, b] = [hex, to].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
const tiles = new Map();
function pattern(g, pal) {
  const key = pal.ground + pal.kind;
  if (!tiles.has(key)) {
    const c = document.createElement('canvas'), N = 256, q = c.getContext('2d');
    c.width = c.height = N;
    q.fillStyle = pal.ground; q.fillRect(0, 0, N, N);
    const light = mixed(pal.ground, pal.hills[0], 0.22), dark = mixed(pal.ground, '#000000', 0.2);
    if (STYLE[pal.kind] === 'vas') { // lemezek szegecsekkel
      q.strokeStyle = dark; q.lineWidth = 3;
      for (let y = 0; y < N; y += 64) for (let x = (y / 64 % 2) * 64 - 64; x < N; x += 128) { q.strokeRect(x, y, 128, 64); q.fillStyle = light; for (const [a, b] of [[8, 8], [116, 8], [8, 52], [116, 52]]) q.fillRect(x + a, y + b, 4, 4); }
    } else for (let i = 0; i < 46; i++) { // kövek a földben, a szélén átfutva is folytatódnak
      const x = hash(i) * N, y = hash(i + 99) * N, w = 10 + hash(i + 7) * 26, h = 6 + hash(i + 3) * 10;
      q.globalAlpha = 0.35 + hash(i + 5) * 0.4;
      q.fillStyle = i % 3 ? light : dark;
      for (const dx of [0, -N]) for (const dy of [0, -N]) { q.beginPath(); q.roundRect(x + dx, y + dy, w, h, 5); q.fill(); }
    }
    tiles.set(key, c);
  }
  return g.createPattern(tiles.get(key), 'repeat');
}
let ready = { g: null, key: '', fill: null };
export function groundFill(g, pal) {
  if (ready.g !== g || ready.key !== pal.ground + pal.kind) ready = { g, key: pal.ground + pal.kind, fill: pattern(g, pal) };
  return ready.fill;
}

// Egy talajdarab teteje: gyep, hó, kövek… x, y, w képpontban; csak a látható részt rajzolja.
export function cover(g, pal, x, y, w, from, to, now) {
  const a = Math.max(x, from), b = Math.min(x + w, to), style = STYLE[pal.kind];
  if (b <= a) return;
  g.fillStyle = pal.moss;
  g.fillRect(a, y, b - a, 6);
  if (style === 'vas') { g.fillStyle = '#00000040'; for (let q = Math.ceil(a / 16) * 16; q < b; q += 16) g.fillRect(q, y + 1, 3, 4); return; }
  // Egyenetlen alsó szél.
  g.beginPath();
  for (let i = Math.floor(a / 11); i * 11 < b; i++) {
    const r = 3 + hash(i) * (style === 'ho' ? 9 : 6), c = i * 11 + 5;
    if (c - 7 < x || c + 7 > x + w) continue;
    g.moveTo(c - 7, y + 5); g.quadraticCurveTo(c, y + 5 + r * 2, c + 7, y + 5);
  }
  g.fill();
  if (w < T * 1.5) return;
  if (style === 'ho') return;
  g.lineWidth = 2; g.lineCap = 'round'; g.strokeStyle = pal.moss;
  g.beginPath();
  const spots = [];
  for (let i = Math.floor(a / 9); i * 9 < b; i++) {
    const q = i * 9 + hash(i + 40) * 6, k = hash(i + 80);
    if (q < x + 4 || q > x + w - 4) continue;
    if (style === 'fu' || style === 'hinar') {
      if (k > 0.62) continue;
      const h = (style === 'hinar' ? 9 : 5) + k * 9, sway = Math.sin(now / 700 + i * 0.7) * (style === 'hinar' ? 4 : 1.6);
      g.moveTo(q, y + 1); g.quadraticCurveTo(q, y - h * 0.6, q + sway + (hash(i) - 0.5) * 5, y - h);
    }
    if (k < 0.055) spots.push([q, i]);
  }
  g.stroke();
  g.lineCap = 'butt';
  for (const [q, i] of spots) {
    if (style === 'fu') { // virág
      g.strokeStyle = pal.moss; g.beginPath(); g.moveTo(q, y); g.lineTo(q, y - 13); g.stroke();
      g.fillStyle = ['#ffe3a1', '#ffb0a0', '#d9c8ff'][i % 3 < 0 ? 0 : i % 3]; g.beginPath(); g.arc(q, y - 14, 3.4, 0, 7); g.fill();
    } else if (style === 'kristaly') {
      g.fillStyle = `${pal.moss}b0`; g.beginPath(); g.moveTo(q - 5, y); g.lineTo(q - 2, y - 10 - hash(i) * 7); g.lineTo(q + 3, y); g.moveTo(q + 1, y); g.lineTo(q + 6, y - 8); g.lineTo(q + 8, y); g.fill();
    } else if (style === 'zsarat') {
      g.globalAlpha = 0.6 + Math.sin(now / 300 + i) * 0.3; g.fillStyle = '#ff8a4d'; g.fillRect(q, y + 9, 9, 3); g.fillRect(q + 6, y + 12, 7, 2); g.globalAlpha = 1;
    } else if (style === 'pokhalo') {
      g.strokeStyle = '#cfc0e060'; g.lineWidth = 1; g.beginPath(); for (const d of [-9, -4, 1, 6, 11]) { g.moveTo(q, y); g.lineTo(q + d, y - 11 + Math.abs(d) * 0.5); } g.moveTo(q - 7, y - 6); g.quadraticCurveTo(q, y - 9, q + 8, y - 6); g.stroke();
    } else if (style === 'ko') {
      g.fillStyle = pal.hills[1]; g.beginPath(); g.ellipse(q, y, 8 + hash(i) * 5, 5 + hash(i + 1) * 3, 0, Math.PI, 0); g.fill();
    }
  }
}
// Pára a dombok tövében.
export function mist(g, pal, vw, vh, y, k) {
  const m = g.createLinearGradient(0, y, 0, y + vh * 0.34);
  m.addColorStop(0, `${pal.sky[2]}00`);
  m.addColorStop(1, `${pal.sky[2]}${['3a', '2c', '1c'][k]}`);
  g.fillStyle = m;
  g.fillRect(0, y, vw, vh - y);
}
export function vignette(g, vw, vh) {
  const r = Math.hypot(vw, vh) / 2, v = g.createRadialGradient(vw / 2, vh / 2, r * 0.55, vw / 2, vh / 2, r);
  v.addColorStop(0, '#060c1400'); v.addColorStop(1, '#060c1480');
  g.fillStyle = v; g.fillRect(0, 0, vw, vh);
}
