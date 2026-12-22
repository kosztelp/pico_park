import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PAGES, stamped } from '../scripts/version.js';

test('a lapok a mostani fájlok verzióját töltik be (ha nem: npm run version)', () => {
  for (const p of PAGES) {
    const page = readFileSync(p, 'utf8');
    assert.equal(page, stamped(page), p.pathname);
    for (const d of ['', 'shared/']) {
      for (const f of readdirSync(new URL(`../public/${d}`, import.meta.url)).filter((n) => n.endsWith('.js'))) {
        assert.ok(page.includes(`"./${d}${f}?v=`), `${d}${f} hiányzik a scripts/version.js listájából`);
      }
    }
  }
});
