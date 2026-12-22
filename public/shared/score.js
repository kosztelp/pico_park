// Csillagok: végigértél (1), kevés bukással (2), célidőn belül (4). Több nekifutásból is összegyűjthetők.
export const MAX_FALLS = 3;
export const FINISHED = 1, CAREFUL = 2, FAST = 4;
// Célidők másodpercben két játékosra; a test/make-par.js írja.
export const PAR_COOP = [65, 65, 75, 80, 85, 80, 85, 70, 95, 100, 95, 95, 105, 110, 125, 115, 115, 120, 105, 110, 125, 115, 130, 150, 120, 125, 125, 155, 145, 135, 95, 100, 115, 115, 145, 130, 85, 100, 105, 105, 105, 120, 100, 135, 135, 145, 170, 200, 70, 95, 110, 145, 130, 135, 100, 115, 125, 120, 140, 155];
export const PAR_SOLO = [70, 105, 90, 90, 40, 45, 50, 60, 45, 50, 50, 55, 80, 85, 65, 70, 120, 90, 100, 95, 30, 35, 45, 60, 35, 40, 55, 70, 30, 35, 50, 60, 35, 40, 50, 60, 55, 50, 60, 70];

// Többen lassabban érnek át ugyanott.
export const parFor = (alone, n, size = 2) => {
  const t = (alone ? PAR_SOLO : PAR_COOP)[n];
  return t && Math.ceil(t * (alone ? 1 : 1 + 0.2 * (Math.max(2, size) - 2)));
};
export const starsFor = ({ time, falls, par }) =>
  FINISHED | (falls <= MAX_FALLS ? CAREFUL : 0) | (par && time <= par ? FAST : 0);
export const count = (mask) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);

// Eredmény beírása egy mentésbe ({best, stars}); visszaadja, mi volt új benne.
export function record(save, key, { time, falls, par }) {
  const mask = starsFor({ time, falls, par }), old = save.stars[key] || 0, best = save.best[key];
  save.stars[key] = old | mask;
  save.best[key] = Math.min(best ?? Infinity, time);
  return { time, falls, par, mask, total: old | mask, fresh: mask & ~old, isBest: best !== undefined && time < best, best: save.best[key] };
}
