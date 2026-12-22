// A telefon oldala: csak gombokat küld a játékot futtató gépnek.
import { LEFT, RIGHT, JUMP } from './shared/sim.js';
import { PREFIX, loadPeer, peerOptions } from './controllers.js';

const $ = (id) => document.getElementById(id);
const id = location.hash.slice(1);
const key = (() => { // erről ismer meg minket a gép, ha újra belépünk
  const fresh = Math.random().toString(36).slice(2, 14);
  try { const k = sessionStorage.getItem('pislak-telefon') || fresh; sessionStorage.setItem('pislak-telefon', k); return k; } catch { return fresh; }
})();
let peer = null, conn = null, bits = 0, timer, attempt = 0;
const say = (text) => { $('state').textContent = text; };
const send = (m) => { if (conn?.open) conn.send(m); };

async function connect() {
  clearTimeout(timer);
  const mine = ++attempt;
  peer?.destroy();
  conn = null;
  try {
    const Peer = await loadPeer();
    if (mine !== attempt) return;
    const p = peer = new Peer(peerOptions());
    const again = (text) => {
      if (mine !== attempt) return;
      say(text);
      attempt++;
      timer = setTimeout(connect, 2000);
    };
    timer = setTimeout(() => again('Nem sikerült, újrapróbálom…'), 15000);
    p.on('error', (e) => again(e.type === 'peer-unavailable' ? 'Nem találom a játékot. Olvasd be újra a kódot.' : 'Nem sikerült, újrapróbálom…'));
    p.on('open', () => {
      const c = p.connect(PREFIX + id, { metadata: { key }, reliable: true });
      c.on('open', () => { if (mine !== attempt) return; clearTimeout(timer); conn = c; say('Csatlakozva'); send({ b: bits }); });
      c.on('data', (m) => {
        document.querySelectorAll('[data-slot]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.slot === m.slot));
        $('trick').textContent = m.label || 'Felvillanás';
      });
      c.on('close', () => again('Megszakadt, visszalépek…'));
    });
  } catch { say('Nincs internet? Újrapróbálom…'); timer = setTimeout(connect, 3000); }
}
if (/^[a-z0-9]{12}$/.test(id)) connect(); else say('Hibás link. Olvasd be a kódot a játék képernyőjéről.');
setInterval(() => send({ b: bits }), 1000); // életjel
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { bits = 0; send({ b: 0 }); return; }
  if (/^[a-z0-9]{12}$/.test(id) && !conn?.open) connect();
  awake();
});
let lock = null;
async function awake() { try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch { /* nem támogatott */ } }
awake();

function set(mask, on) {
  const next = (bits & ~mask) | on;
  if (next === bits) return;
  if (next & ~bits) navigator.vibrate?.(8);
  bits = next;
  send({ b: bits });
}
// Az irányok közt a hüvelykujj felemelés nélkül átcsúszhat.
let dirId = null;
const dir = $('dir'), jump = $('jump');
function move(e) {
  if (e.pointerId !== dirId) return;
  const r = dir.getBoundingClientRect(), d = e.clientX < r.x + r.width / 2 ? LEFT : RIGHT;
  for (const k of dir.children) k.classList.toggle('on', +k.dataset.k === d);
  set(LEFT | RIGHT, d);
}
dir.addEventListener('pointerdown', (e) => { e.preventDefault(); dirId = e.pointerId; dir.setPointerCapture(dirId); move(e); });
dir.addEventListener('pointermove', move);
jump.addEventListener('pointerdown', (e) => { e.preventDefault(); jump.setPointerCapture(e.pointerId); jump.classList.add('on'); set(JUMP, JUMP); awake(); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  dir.addEventListener(ev, (e) => { if (e.pointerId !== dirId) return; dirId = null; for (const k of dir.children) k.classList.remove('on'); set(LEFT | RIGHT, 0); });
  jump.addEventListener(ev, () => { jump.classList.remove('on'); set(JUMP, 0); });
}
document.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); navigator.vibrate?.(8); send({ a: b.dataset.a }); }));
document.querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => send({ slot: +b.dataset.slot }); });
addEventListener('contextmenu', (e) => e.preventDefault());
