// Menük vezérlése nyilakkal és kontrollerrel: mindig a legközelebbi gomb kap fókuszt a megadott irányban.
const LAYERS = ['#settings', '#ctrl', '#pause', '#after', '.screen'];
const seen = (e) => !e.hidden && e.offsetParent !== null;
export function layer() {
  for (const q of LAYERS) for (const e of document.querySelectorAll(q)) if (!e.hidden && (e.offsetParent !== null || getComputedStyle(e).display !== 'none')) return e;
  return null;
}
const items = (root) => [...root.querySelectorAll('button,input,select')].filter((e) => !e.disabled && seen(e));
export function move(dx, dy) {
  const root = layer();
  if (!root) return false;
  const all = items(root), now = document.activeElement;
  document.documentElement.classList.add('keys');
  if (!all.includes(now)) { (root.querySelector('button.primary:not([hidden])') && all.find((e) => e.classList.contains('primary')) || all[0])?.focus(); return true; }
  if (now.type === 'range' && dx) { now.value = +now.value + dx * 10; now.dispatchEvent(new Event('input', { bubbles: true })); return true; }
  const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r]; };
  const [x, y, r0] = c(now);
  let best = null, score = Infinity;
  for (const e of all) {
    if (e === now) continue;
    const [ex, ey, r] = c(e), ahead = dx ? (ex - x) * dx : (ey - y) * dy;
    if (ahead < 4) continue;
    // Mennyire esik oldalra: ha átfednek, semennyire.
    const side = dx ? Math.max(0, r.top - r0.bottom, r0.top - r.bottom) : Math.max(0, r.left - r0.right, r0.left - r.right);
    const s = ahead + side * 3 + Math.abs(dx ? ey - y : ex - x) * 0.15;
    if (s < score) { score = s; best = e; }
  }
  best?.focus();
  best?.scrollIntoView({ block: 'nearest' });
  return true;
}
export function press() {
  const e = document.activeElement;
  if (layer()?.contains(e)) e.click(); else move(0, 1);
}
export function back() { [...(layer()?.querySelectorAll('.back,.closes') || [])].find(seen)?.click(); }
