// Csillagok: végigértél (1), kevés bukással (2), célidőn belül (4). Több nekifutásból is összegyűjthetők.
export const MAX_FALLS = 3;
export const FINISHED = 1, CAREFUL = 2, FAST = 4;
// Célidők másodpercben két játékosra; a test/make-par.js írja.
export const PAR_COOP = [65, 65, 75, 80, 85, 80, 115, 95, 115, 120, 135, 145, 135, 145, 145, 155, 150, 175, 135, 135, 175, 160, 185, 205, 165, 150, 180, 210, 185, 175, 125, 150, 140, 140, 215, 175, 115, 140, 145, 140, 140, 170, 135, 185, 170, 225, 230, 265, 105, 135, 170, 205, 185, 190, 145, 165, 170, 160, 185, 225, 130, 200, 195, 185, 260, 290, 150, 230, 290, 265, 235, 305, 225, 250, 245, 315, 295, 375];
export const PAR_SOLO = [70, 105, 90, 90, 40, 45, 50, 60, 45, 50, 50, 55, 80, 85, 65, 70, 120, 90, 100, 95, 30, 35, 45, 60, 35, 40, 55, 70, 30, 35, 50, 60, 35, 40, 50, 60, 55, 50, 60, 70, 135, 120, 170, 175, 155, 165, 200, 225];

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
