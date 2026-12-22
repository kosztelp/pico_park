// A telefon oldala: csak gombokat küld a játékot futtató gépnek.
import { LEFT, RIGHT, JUMP } from './shared/sim.js';
import { stick } from './stick.js';
import { fullButtons, installHelp, installed, turnButton, updateTurn } from './view.js';
import { emoteButtons } from './look.js';
import { PREFIX, isCode, loadPeer, peerOptions } from './controllers.js';

const $ = (id) => document.getElementById(id);
const id = location.hash.slice(1).toLowerCase();
try { if (isCode(id)) localStorage.setItem('pislak-gep', id); } catch { /* privát mód */ }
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
    p.on('error', (e) => again(e.type === 'peer-unavailable' ? 'Nem találom a gépet. Nyitva van rajta a játék?' : 'Nem sikerült, újrapróbálom…'));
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
if (isCode(id)) connect(); else say('Hibás kód. Nézd meg a játék képernyőjén.');
setInterval(() => send({ b: bits }), 1000); // életjel
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { bits = 0; send({ b: 0 }); return; }
  if (isCode(id) && !conn?.open) connect();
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
stick($('dir'), (d) => set(LEFT | RIGHT, d), { float: true, toggle: $('padStyle') });
fullButtons(document.querySelectorAll('.fullBtn'), () => installHelp(id));
$('exit').hidden = !installed; // az ikonról indítva nincs böngésző-vissza
turnButton($('turn'));
updateTurn();
matchMedia('(orientation: portrait)').addEventListener('change', () => updateTurn());
const emotes = (open) => { $('emotes').hidden = !open; $('emoteBtn').ariaExpanded = String(open); };
emoteButtons($('emotes'), (e) => { navigator.vibrate?.(8); send({ a: 'emote', e }); emotes(false); });
$('emoteBtn').onclick = () => emotes($('emotes').hidden);
const jump = $('jump');
jump.addEventListener('pointerdown', (e) => { e.preventDefault(); jump.setPointerCapture(e.pointerId); jump.classList.add('on'); set(JUMP, JUMP); awake(); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  jump.addEventListener(ev, () => { jump.classList.remove('on'); set(JUMP, 0); });
}
document.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); navigator.vibrate?.(8); send({ a: b.dataset.a }); }));
document.querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => send({ slot: +b.dataset.slot }); });
addEventListener('contextmenu', (e) => e.preventDefault());
window.started = true;
try { sessionStorage.removeItem('pislak-ujra'); } catch { /* nincs tárhely */ }
