// Kis QR-kódoló: bájt mód, L hibajavítás, 1–6. verzió (legfeljebb 134 karakter).
const DATA = [19, 34, 55, 80, 108, 68], EC = [7, 10, 15, 20, 26, 18]; // blokkonként; a 6. verzió 2 blokkos

function mul(a, b) {
  let r = 0;
  for (; b; b >>= 1) { if (b & 1) r ^= a; a = (a << 1) ^ (a & 128 ? 0x11d : 0); }
  return r;
}
function remainder(data, n) {
  let g = [1];
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) {
    const next = [...g, 0];
    g.forEach((c, j) => { next[j + 1] ^= mul(c, root); });
    g = next;
  }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}

// Négyzetes mátrix (true = sötét), vagy null, ha túl hosszú a szöveg.
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = DATA.findIndex((d, i) => bytes.length + 2 <= d * (i === 5 ? 2 : 1));
  if (v < 0) return null;
  const blocks = v === 5 ? 2 : 1, total = DATA[v] * blocks;
  let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}0000`;
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const words = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; words.length < total; i++) words.push(i % 2 ? 17 : 236);
  const parts = Array.from({ length: blocks }, (_, i) => words.slice(i * DATA[v], (i + 1) * DATA[v]));
  const ecs = parts.map((p) => remainder(p, EC[v]));
  const weave = (list) => list[0].flatMap((_, i) => list.map((l) => l[i]));
  const stream = [...weave(parts), ...weave(ecs)].map((b) => b.toString(2).padStart(8, '0')).join('');

  const n = 21 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(null));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) m[y][x] = on; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  }
  if (v) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(n - 7 + x, n - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  // formátum: L szint, 0. maszk
  const f = 0b111011111000100, bit = (i) => ((f >> i) & 1) === 1;
  for (let i = 0; i < 6; i++) { set(8, i, bit(i)); set(14 - 9 - i, 8, bit(9 + i)); }
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true);
  let k = 0;
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) {
      const y = up ? n - 1 - i : i;
      for (const x of [right, right - 1]) if (m[y][x] === null) m[y][x] = (stream[k++] === '1') !== ((x + y) % 2 === 0);
    }
  }
  return m;
}

// Kirajzolja a kódot egy vászonra; hamis, ha túl hosszú a szöveg.
export function drawQr(canvas, text) {
  const m = qr(text);
  if (!m) return false;
  const q = canvas.getContext('2d'), n = m.length + 8;
  canvas.width = canvas.height = n * 4;
  q.fillStyle = '#fff'; q.fillRect(0, 0, n * 4, n * 4);
  q.fillStyle = '#14283a';
  m.forEach((row, y) => row.forEach((on, x) => { if (on) q.fillRect((x + 4) * 4, (y + 4) * 4, 4, 4); }));
  return true;
}
