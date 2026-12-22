// A lámpások kinézete (szín, kalap, fénycsóva) és az emote-ok rajza.
// need: ennyi csillag kell hozzá. A sorrend nem változhat, mert a mentés és a szoba a sorszámot használja.
export const COLORS = [
  ['#ffc25c', 'Borostyán', 0], ['#ff8f78', 'Korall', 0], ['#8fe0b0', 'Menta', 0], ['#8ec9ff', 'Égkék', 0], ['#e3a6f2', 'Orgona', 0], ['#f4f0dc', 'Gyöngy', 0],
  ['#ff7ab8', 'Rózsa', 5], ['#45d6c8', 'Türkiz', 12], ['#b9e34b', 'Lime', 20], ['#9a8cff', 'Ibolya', 35], ['#ff5a52', 'Rubin', 55], ['#d19a66', 'Bronz', 80],
];
export const HATS = [
  ['Nincs', 0], ['Sapka', 3], ['Masni', 6], ['Csákó', 9], ['Nyuszifül', 14], ['Virágkoszorú', 18], ['Mikulássapka', 24],
  ['Cilinder', 30], ['Propeller', 40], ['Szarvak', 50], ['Kalózkalap', 65], ['Varázssüveg', 90], ['Korona', 120],
];
export const BEAMS = [
  ['Sima', 0], ['Csillámok', 8], ['Buborékok', 16], ['Hópelyhek', 27], ['Szívek', 45], ['Lángok', 70], ['Szivárvány', 100],
];
export const KINDS = [COLORS.map(([, name, need]) => [name, need]), HATS, BEAMS];
const HAT_H = [0, 12, 9, 13, 17, 5, 13, 15, 12, 10, 12, 21, 11];
export const hatHeight = (hat) => HAT_H[hat] || 0;

const shape = (g, fill, ...pts) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); };
const dot = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const oval = (g, x, y, a, b, turn, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, a, b, turn, 0, 7); g.fill(); };

// cx: a lámpás közepe, y: a kupak teteje.
export function drawHat(g, hat, cx, y, face, now) {
  if (!hat || !HATS[hat]) return;
  g.save();
  g.translate(cx, y);
  g.scale(face < 0 ? -1 : 1, 1);
  [null,
    () => { g.fillStyle = '#d9534f'; g.beginPath(); g.arc(0, 1, 9, Math.PI, 0); g.fill(); g.fillStyle = '#f4f0dc'; g.beginPath(); g.roundRect(-11, -1, 22, 5, 2.5); g.fill(); dot(g, 0, -9, 3.5, '#f4f0dc'); },
    () => { shape(g, '#ff6fa5', [0, -4], [-11, -10], [-11, 2]); shape(g, '#ff6fa5', [0, -4], [11, -10], [11, 2]); dot(g, 0, -4, 3.2, '#c93f77'); },
    () => { shape(g, '#5aa9e6', [-8, 1], [0, -14], [8, 1]); shape(g, '#ffd166', [-5.5, -3.5], [5.5, -3.5], [3.6, -7], [-3.6, -7]); dot(g, 0, -14, 2.5, '#ff6f91'); },
    () => { for (const s of [-1, 1]) { oval(g, s * 5, -9, 3.6, 10, s * 0.16, '#f4f0dc'); oval(g, s * 5, -8, 1.7, 7, s * 0.16, '#ff9fb5'); } },
    () => { for (let i = -2; i <= 2; i++) { for (let k = 0; k < 4; k++) dot(g, i * 5 + Math.cos(k * 1.57) * 2, Math.abs(i) * 0.8 - 1 + Math.sin(k * 1.57) * 2, 1.9, ['#ff8fb1', '#fff', '#ffd166'][(i + 2) % 3]); dot(g, i * 5, Math.abs(i) * 0.8 - 1, 1.4, '#e09b2d'); } },
    () => { g.fillStyle = '#d63f3f'; g.beginPath(); g.moveTo(-9, 1); g.quadraticCurveTo(-3, -16, -13, -9); g.quadraticCurveTo(-1, -20, 9, 1); g.fill(); dot(g, -13, -8, 3.4, '#fff'); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-11, -1, 22, 5, 2.5); g.fill(); },
    () => { g.fillStyle = '#26262e'; g.fillRect(-7, -15, 14, 15); g.beginPath(); g.roundRect(-12, -2, 24, 4, 2); g.fill(); g.fillStyle = '#c94f4f'; g.fillRect(-7, -6, 14, 4); },
    () => { g.fillStyle = '#f2b84b'; g.beginPath(); g.arc(0, 1, 8, Math.PI, 0); g.fill(); g.fillStyle = '#5aa9e6'; g.fillRect(-1, -11, 2, 5); const w = 12 * Math.cos(now / 70); g.fillStyle = '#e0637a'; g.beginPath(); g.ellipse(0, -11, Math.abs(w) + 1, 2, 0, 0, 7); g.fill(); },
    () => { g.strokeStyle = '#f0e2c0'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(-6, 0); g.quadraticCurveTo(-13, -2, -11, -10); g.moveTo(6, 0); g.quadraticCurveTo(13, -2, 11, -10); g.stroke(); g.lineCap = 'butt'; },
    () => { g.fillStyle = '#26262e'; g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-9, -15, 0, -11); g.quadraticCurveTo(9, -15, 14, 0); g.quadraticCurveTo(0, -5, -14, 0); g.fill(); dot(g, 0, -7, 2.8, '#fff'); g.fillStyle = '#fff'; g.fillRect(-1.5, -5.5, 3, 2.5); },
    () => { shape(g, '#5b4bb3', [-9, 0], [-2, -22], [3, -14], [9, 0]); g.beginPath(); g.fillStyle = '#5b4bb3'; g.ellipse(0, 0, 14, 3, 0, 0, 7); g.fill(); dot(g, -1, -9, 1.6, '#ffe08a'); dot(g, 3, -5, 1.3, '#ffe08a'); dot(g, -4, -4, 1.3, '#ffe08a'); },
    () => { shape(g, '#ffd24a', [-9, 1], [-10, -10], [-4.5, -5], [0, -12], [4.5, -5], [10, -10], [9, 1]); dot(g, 0, -2, 1.9, '#e0445a'); dot(g, -5, -2, 1.4, '#4aa3e0'); dot(g, 5, -2, 1.4, '#4aa3e0'); },
  ][hat]();
  g.restore();
}

const heart = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x, y + r); g.bezierCurveTo(x - r * 2, y - r * 0.4, x - r * 0.8, y - r * 1.5, x, y - r * 0.4); g.bezierCurveTo(x + r * 0.8, y - r * 1.5, x + r * 2, y - r * 0.4, x, y + r); g.fill(); };
// A fény színe; a szivárvány folyton változik.
export const beamColor = (beam, color, now) => {
  if (beam !== 6) return color;
  const f = (k) => Math.round(155 + 100 * Math.cos(now / 500 + k)).toString(16).padStart(2, '0');
  return `#${f(0)}${f(2.1)}${f(4.2)}`;
};
// A lámpás körül lebegő fénydarabok (a helyük csak az időtől függ).
export function drawBeam(g, beam, cx, cy, color, now, id = 0) {
  if (!beam || !BEAMS[beam]) return;
  g.save();
  for (let i = 0; i < 7; i++) {
    const t = (now / (beam === 5 ? 900 : 2200) + i * 0.379 + id * 0.17) % 1, a = i * 2.4 + id, x = cx + Math.sin(a) * 26 + Math.sin(now / 500 + i) * 5;
    const fall = beam === 3, y = cy + (fall ? -36 + t * 62 : 20 - t * 62);
    g.globalAlpha = Math.sin(t * Math.PI) * 0.9;
    if (beam === 1) { const r = 3.5 + Math.sin(now / 120 + i) * 1.5; shape(g, '#fff3c4', [x, y - r * 1.8], [x + r * 0.5, y - r * 0.5], [x + r * 1.8, y], [x + r * 0.5, y + r * 0.5], [x, y + r * 1.8], [x - r * 0.5, y + r * 0.5], [x - r * 1.8, y], [x - r * 0.5, y - r * 0.5]); }
    if (beam === 2) { g.strokeStyle = '#d8fbff'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 2.5 + (i % 3) * 1.4, 0, 7); g.stroke(); }
    if (beam === 3) { g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); for (let k = 0; k < 3; k++) { const b = k * Math.PI / 3 + now / 900; g.moveTo(x - Math.cos(b) * 4, y - Math.sin(b) * 4); g.lineTo(x + Math.cos(b) * 4, y + Math.sin(b) * 4); } g.stroke(); }
    if (beam === 4) heart(g, x, y, 3.6, '#ff7a9c');
    if (beam === 5) dot(g, cx + Math.sin(a) * 13, cy + 8 - t * 40, 5.5 * (1 - t) + 1, t < 0.4 ? '#ffe08a' : '#ff7a3c');
    if (beam === 6) dot(g, x, y, 3, beamColor(6, color, now + i * 450));
  }
  g.restore();
}

// ---------- emote-ok ----------
export const EMOTES = ['Szia!', 'Ide!', 'Várj!', 'Ugorj!', 'Nevetés', 'Szív', 'Bocsi!', 'Méreg'];
export const EMOTE_MS = 2600;
const faces = {
  4(g) { // nevetés
    dot(g, 0, 0, 13, '#ffc25c'); g.strokeStyle = '#3a2413'; g.lineWidth = 2.2; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 8, -5); g.lineTo(s * 4, -3); g.lineTo(s * 8, -1); g.stroke(); }
    g.fillStyle = '#3a2413'; g.beginPath(); g.arc(0, 2, 7, 0, Math.PI); g.fill();
    dot(g, -12, 1, 2.5, '#6fc3ff'); dot(g, 12, 1, 2.5, '#6fc3ff');
  },
  5(g) { heart(g, 0, 1, 9, '#ff5a7a'); },
  7(g) { // méreg
    dot(g, 0, 0, 13, '#ff7a5c'); g.strokeStyle = '#3a1713'; g.lineWidth = 2.6; g.lineCap = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 9, -7); g.lineTo(s * 3, -4); g.stroke(); dot(g, s * 5, -1, 1.8, '#3a1713'); }
    g.beginPath(); g.arc(0, 9, 5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  },
};
// Buborék a megadott pont fölött; age: ennyi ezredmásodperce küldték.
export function drawEmote(g, x, y, e, age, color) {
  if (!EMOTES[e] || age > EMOTE_MS) return;
  const pop = Math.min(1, age / 140), k = (pop < 1 ? pop * 1.15 : 1) * Math.min(1, (EMOTE_MS - age) / 200);
  g.save();
  g.translate(x, y); g.scale(k, k);
  if (e === 4 || e === 7) g.translate(e === 7 ? Math.sin(age / 35) * 1.5 : 0, Math.abs(Math.sin(age / 130)) * -3);
  if (e === 5) { const b = 1 + Math.sin(age / 110) * 0.08; g.scale(b, b); }
  g.font = '800 19px Baloo, sans-serif';
  const w = faces[e] ? 42 : g.measureText(EMOTES[e]).width + 24, h = faces[e] ? 38 : 32;
  g.fillStyle = '#f3ead8'; g.strokeStyle = color; g.lineWidth = 3;
  g.beginPath(); g.roundRect(-w / 2, -h - 8, w, h, 13); g.stroke(); g.fill();
  shape(g, '#f3ead8', [-7, -9], [7, -9], [0, 0]);
  if (faces[e]) { g.translate(0, -h / 2 - 8); faces[e](g); } else { g.fillStyle = '#1d2f3d'; g.textAlign = 'center'; g.fillText(EMOTES[e], 0, -h / 2 - 2); }
  g.restore();
}
// Gombok az emote-okhoz; pick(sorszám).
export function emoteButtons(box, pick) {
  box.replaceChildren(...EMOTES.map((name, e) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaLabel = name;
    if (faces[e]) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.translate(32, 32); g.scale(2, 2); faces[e](g);
      b.append(c);
    } else b.textContent = name;
    b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); pick(e); });
    b.addEventListener('click', (ev) => { if (!ev.detail) pick(e); }); // billentyűzetről
    return b;
  }));
}
