// A böngésző külön-külön tárolja el a fájlokat, és frissítés után egy régi meg egy új összeakadhat.
// Ezért minden kód a tartalmából számolt verzióval töltődik be. A public/ módosítása után: npm run version
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dir = new URL('../public/', import.meta.url);
const FILES = ['client.js', 'kontroller.js', 'controllers.js', 'view.js', 'qr.js', 'stick.js', 'look.js', 'big-art.js', 'audio.js', 'fx.js', 'scenery.js', 'nav.js',
  'shared/sim.js', 'shared/maps.js', 'shared/big.js', 'shared/levels.js', 'shared/solo.js', 'shared/score.js', 'shared/custom.js', 'shared/versus.js', 'shared/room.js', 'editor.js', 'net.js'];

export function stamped(page) {
  const hash = createHash('sha256');
  for (const f of [...FILES, 'style.css']) hash.update(readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n'));
  const v = hash.digest('hex').slice(0, 10);
  const map = JSON.stringify({ imports: Object.fromEntries(FILES.map((f) => [`./${f}`, `./${f}?v=${v}`])) });
  return page
    .replace(/(<script type="importmap">).*?(<\/script>)/, (_, a, b) => a + map + b)
    .replace(/((?:src|href)="(?:client\.js|kontroller\.js|style\.css))(?:\?v=\w+)?"/g, (_, a) => `${a}?v=${v}"`);
}
export const PAGES = ['index.html', 'kontroller.html'].map((f) => new URL(f, dir));

if (process.argv[1]?.endsWith('version.js')) for (const p of PAGES) writeFileSync(p, stamped(readFileSync(p, 'utf8')));
