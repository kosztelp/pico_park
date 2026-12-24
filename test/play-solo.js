// Az egyszemélyes pályák próbája; több tesztfájl hívja, így párhuzamosan futnak.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOLO_LEVELS, SOLO_SECTIONS } from '../public/shared/solo.js';
import { playBig, playEcho } from './solo-bots.js';
import { replay, search } from './solver.js';

const solutions = JSON.parse(readFileSync(new URL('./solo-solutions.json', import.meta.url)));
// Ezeken jó időzítéssel a trükk nélkül is át lehet jutni.
const EASY = ['merulo', 'merulok', 'lift'];

export function playSolo(from, to) {
  SOLO_LEVELS.forEach((level, n) => n >= from && n < to && level.sections.forEach(([type, ...rest], k) => {
    const { mode, big } = SOLO_SECTIONS[type];
    test(`${n + 1}. ${level.name}, ${k + 1}. fejezet (${type})`, () => {
      if (big) return playBig(level, k); // itt nem a trükk a lényeg
      if (mode === 'echo') playEcho(level, k);
      else assert.ok(replay(level, k, solutions[`${n}.${k}`].split(' ').map((v) => v.split('x').map(Number))), 'a mentett megoldás nem jó: node test/make-solutions.js');
      const easy = type === 'ido' && rest.filter((v) => typeof v === 'string').every((v) => EASY.includes(v));
      if (mode !== 'twin' && !easy) assert.equal(search(level, k, { trick: false, grain: 8, limit: 8000 }), null, 'trükk nélkül is átjutni');
    });
  }));
}
