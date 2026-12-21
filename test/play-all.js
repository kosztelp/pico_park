// Létszámonként külön tesztfájl hívja, így párhuzamosan futnak.
import test from 'node:test';
import { LEVELS } from '../public/shared/levels.js';
import { play } from './bots.js';

export function playAll(n) {
  LEVELS.forEach((level, i) => test(`${i + 1}. ${level.name} – ${n} fő`, () => { play(level, n); }));
}
