import { LEVELS, WORLDS, buildLevel } from './shared/levels.js';
import { World, T, TICK_MS, PW, PH, LEFT, RIGHT, JUMP } from './shared/sim.js';
import { SOLO_LEVELS, SOLO_WORLDS, SoloWorld, TRICK } from './shared/solo.js';
import { drawQr } from './qr.js';
import { controllers } from './controllers.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#ffc25c', '#ff8f78', '#8fe0b0', '#8ec9ff', '#e3a6f2', '#f4f0dc'];
const DELAY = 50; // ms interpolációs puffer
const canvas = $('c'), g = canvas.getContext('2d');

let ws, room = null, buf = [], offset = null, levelIdx = -1, level = null, size = 0, chapter = -1, camX = 0, camY = 0, winAt = 0;
const flares = new Map();
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* privát mód */ } } };

// ---------- hálózat ----------
const levels = () => (alone() ? SOLO_LEVELS : LEVELS);
const alone = () => !!solo && !solo.duo;
const send = (m) => { if (solo) localSend(m); else if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

let retry = 0;
function connect(first) {
  stopLocal();
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  // A szobakód a címben is benne van: a Cloudflare ez alapján találja meg a szobát.
  const query = first.code ? `?szoba=${encodeURIComponent(first.code)}` : '';
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${query}`);
  ws.onopen = () => send(first);
  ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => {
    // Telefonon a képernyőzár is bontja a kapcsolatot: magától visszalépünk.
    if (room || (retry && first.t === 'join')) {
      const code = room?.code || first.code;
      if (retry < 6) {
        retry++;
        toast('Megszakadt a kapcsolat, visszalépek…');
        buf = [];
        const again = () => { if (retry) connect({ t: 'join', code, name: $('name').value }); };
        if (document.hidden) document.addEventListener('visibilitychange', again, { once: true }); else setTimeout(again, 1500);
        return;
      }
    }
    toast(room ? 'Megszakadt a kapcsolat. Lépj be újra a kóddal.' : 'Nem érem el a szervert. Próbáld újra.');
    if (room) $('code').value = room.code;
    room = null;
    retry = 0;
    showUI();
  };
}

setInterval(() => send({ t: 'hb' }), 15000); // életjel

function receive(m) {
  if (m.t === 's') {
    const now = performance.now(), o = now - m.k * TICK_MS;
    offset = offset === null || Math.abs(o - offset) > 1000 ? o : Math.min(offset + 0.1, o);
    if (m.n !== levelIdx || m.z !== size) setLevel(m.n, m.z);
    if (m.c !== chapter) setChapter(m.c);
    winAt = m.w ? winAt || now : 0;
    m.ev.forEach(sound);
    buf.push(m);
    if (buf.length > 40) buf.shift();
  } else if (m.t === 'room') {
    const wasPlaying = room?.playing;
    retry = 0;
    room = m;
    history.replaceState(null, '', `?szoba=${m.code}`);
    if (!m.playing) { buf = []; levelIdx = -1; }
    if (m.playing !== wasPlaying) { held.fill(0); offset = null; }
    showUI();
  } else if (m.t === 'flare') {
    flares.set(m.id, performance.now());
    sound('flare');
  } else if (m.t === 'finished') toast('Ég a fény minden toronyban. Végigvittétek a játékot!', 8000);
  else if (m.t === 'error') {
    toast(m.text);
    if (retry) { retry = 0; room = null; showUI(); }
  }
}

function setLevel(n, z) {
  levelIdx = n;
  size = z;
  level = buildLevel(levels()[n], z);
  chapter = -1;
  if (!solo) store.set('pislak-szint', n);
  buf = [];
  winAt = 0;
  camX = 0;
  split = null;
  $('lvName').textContent = `${n + 1}. ${levels()[n].name}`;
}

function setChapter(c) {
  chapter = c;
  $('lvChapter').textContent = `Fejezet: ${c + 1}/${level.sections.length}`;
  $('lvHint').textContent = level.sections[c].hint + (level.sections[c].mode ? trickHelp() : '');
  showTrick();
}

const coarse = matchMedia('(pointer: coarse)');
const trickHelp = () => {
  const m = level.sections[chapter].mode;
  return m === 'twin' ? '' : ` (${coarse.matches ? '✦ gomb' : 'E'})`;
};
// A ✦ gomb azt írja ki, amit éppen csinál.
function showTrick() {
  const mode = alone() && level ? level.sections[chapter]?.mode : null;
  const label = mode === 'echo' ? (solo.world.rec ? 'Állj' : 'Felvétel') : mode === 'flip' ? 'Fordít' : '';
  $('trick').hidden = mode === 'twin';
  $('trick').classList.toggle('big', !!label);
  if ($('trick').lastElementChild.textContent !== label) {
    $('trick').lastElementChild.textContent = label;
    $('trick').ariaLabel = label || 'Felvillanás';
    controllers.setLabel(label);
  }
}

// ---------- helyi játék: a világ itt, a böngészőben fut, szerver nélkül ----------
// solo.duo: ketten egy gépen a közös pályákon; különben az egyszemélyes mód
let solo = null; // {duo, world, n, last, acc, prev, cur, winTicks, bits, pulse}
const load = (key) => { try { return JSON.parse(store.get(key)) || {}; } catch { return {}; } };
const saved = { solo: load('pislak-egyedul'), duo: load('pislak-ketten') };
for (const p of Object.values(saved)) p.best ??= {}; // pálya → legjobb idő mp-ben

function startLocal(duo, n, section = 0, time = 0) {
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
  retry = 0;
  const world = duo ? new World(n, [1, 2], { section }) : new SoloWorld(SOLO_LEVELS[n], section);
  world.time = time;
  solo = { duo, n, world, last: performance.now(), acc: 0, winTicks: 0, bits: [0, 0], pulse: 0 };
  solo.prev = solo.cur = world.snapshot();
  room = { solo: true, playing: true, host: true, mine: duo ? [1, 2] : [1], max: 1, min: 1, members: [
    { id: 1, name: duo ? '1' : '', color: 0 }, { id: 2, name: duo ? '2' : '', color: duo ? 1 : 3 },
  ] };
  held.fill(0); sent.fill(0);
  setLevel(n, duo ? 2 : 1);
  setChapter(section);
  saveLocal();
  $('soloMenu').hidden = true;
  showUI();
  updateInput(); // ami épp le van nyomva, az számítson
}
function stopLocal() { if (solo) { solo = null; room = null; levelIdx = -1; } }
function saveLocal() {
  const key = solo.duo ? 'duo' : 'solo';
  Object.assign(saved[key], { level: solo.n, section: solo.world.section, time: solo.world.time });
  store.set(solo.duo ? 'pislak-ketten' : 'pislak-egyedul', JSON.stringify(saved[key]));
}
function localSend(m) {
  const w = solo.world, { duo } = solo;
  if (m.t === 'input') solo.bits[m.s] = m.b;
  if (m.t === 'flare') {
    if (!duo) { if (w.mode !== 'twin') solo.pulse = 2; } else { flares.set(m.s + 1, performance.now()); sound('flare'); }
  }
  if (m.t === 'respawn') w.respawn(m.s + 1);
  if (m.t === 'restart' && !w.won) startLocal(duo, solo.n, w.section, w.time);
  if (m.t === 'lobby') { stopLocal(); openMenu(duo); }
}
function localFrame(now) {
  const dt = document.hidden ? 0 : Math.min(100, now - solo.last);
  solo.last = now;
  solo.acc += dt;
  while (solo.acc >= TICK_MS) {
    solo.acc -= TICK_MS;
    const { duo, n, world: w } = solo;
    if (duo) { w.setInput(1, solo.bits[0]); w.setInput(2, solo.bits[1]); w.time++; }
    else w.setInput(1, solo.bits[0] | (solo.pulse > 0 ? TRICK : 0));
    if (solo.pulse > -1) solo.pulse--;
    w.step();
    w.events.forEach(sound);
    if (w.section !== chapter) { setChapter(w.section); saveLocal(); }
    if (w.won) {
      if (!solo.winTicks++) {
        winAt = now;
        const { best } = saved[duo ? 'duo' : 'solo'];
        best[n] = Math.min(best[n] ?? Infinity, Math.round(w.time / 60));
        saveLocal();
      }
      if (solo.winTicks > 210) {
        if (levels()[n + 1]) { startLocal(duo, n + 1); return localFrame(now); }
        stopLocal();
        openMenu(duo);
        toast('Ég a fény minden toronyban. Végigvittétek a játékot!', 8000);
        return null;
      }
    }
    solo.prev = solo.cur;
    solo.cur = w.snapshot();
  }
  showTrick();
  return mix(solo.prev, solo.cur, solo.acc / TICK_MS);
}
const clockText = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
function openMenu(duo) {
  $('soloMenu').hidden = false;
  showUI();
  const list = duo ? LEVELS : SOLO_LEVELS, worlds = duo ? WORLDS : SOLO_WORLDS, per = duo ? 6 : 4;
  const p = saved[duo ? 'duo' : 'solo'];
  $('menuTitle').textContent = duo ? 'Ketten' : 'Egyedül';
  $('menuLead').textContent = !duo ? 'Nincs, aki segítsen. Csak az árnyékod, az ikred és a feje tetejére állt világ.'
    : coarse.matches ? 'Az egyik játékos az érintőgombokkal játszik, a másiknak kontroller vagy egy másik telefon kell.'
      : '1. játékos: A, D, W, felvillanás E, vissza a mécseshez R. 2. játékos: nyilak, felvillanás pont, vissza a mécseshez kötőjel.';
  const at = list[p.level] ? p.level : 0;
  const inside = list[at].sections[p.section] && p.section > 0;
  $('soloGo').textContent = p.level === undefined ? 'Kezdés' : `Folytatás: ${at + 1}. pálya, ${(inside ? p.section : 0) + 1}. fejezet`;
  $('soloGo').onclick = () => { audio(); startLocal(duo, at, inside ? p.section : 0, inside ? p.time || 0 : 0); };
  $('soloList').replaceChildren(...worlds.flatMap((name, k) => {
    const h = document.createElement('h3'), box = document.createElement('div');
    h.textContent = name;
    list.slice(k * per, k * per + per).forEach((l, i) => {
      const n = k * per + i, b = document.createElement('button'), t = document.createElement('small');
      b.type = 'button';
      b.append(`${n + 1}. ${l.name}`, t);
      if (p.best[n] !== undefined) t.textContent = `✓ ${clockText(p.best[n])}`;
      b.onclick = () => { audio(); startLocal(duo, n); };
      box.append(b);
    });
    return [h, box];
  }));
}


// ---------- felület ----------
let toastTimer;
function toast(text, ms = 4000) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms);
}

function showUI() {
  const overlay = !$('soloMenu').hidden || !$('ctrl').hidden;
  $('home').hidden = !!room || overlay;
  $('lobby').hidden = !room || room.playing || overlay;
  $('hud').hidden = !room?.playing;
  $('touch').hidden = !room?.playing || !coarse.matches;
  showTrick();
  keepAwake();
  if (!room) return;
  $('restart').hidden = $('toLobby').hidden = !room.host;
  $('toLobby').textContent = room.solo ? 'Menü' : 'Lobbi';
  if (room.solo) return;
  showInvite();
  $('roomCode').textContent = room.code;
  $('members').replaceChildren(...room.members.map((p) => {
    const li = document.createElement('li'), dot = document.createElement('i');
    dot.style.background = COLORS[p.color];
    li.append(dot, p.name);
    if (room.mine.includes(p.id)) {
      const s = document.createElement('small');
      s.textContent = p.id === room.mine[0] ? 'te' : 'te, 2. játékos';
      li.append(s);
    }
    return li;
  }));
  const enough = room.members.length >= room.min;
  $('hostBox').hidden = !room.host;
  $('start').disabled = !enough;
  $('second').hidden = room.mine.length > 1 || room.members.length >= room.max;
  document.querySelectorAll('.p2').forEach((e) => { e.hidden = room.mine.length < 2; });
  $('waitMsg').textContent = !enough ? 'Még legalább egy játékos kell az induláshoz.' : room.host ? '' : 'A házigazda indítja a játékot.';
}

const inviteLink = () => `${room.share ? `${room.share}/` : new URL('.', location.href).href}?szoba=${room.code}`;
function showInvite() {
  const link = inviteLink(), c = $('qr').querySelector('canvas');
  $('qr').hidden = isLocal(new URL(link).host) || !drawQr(c, link); // localhost címmel a telefon nem menne semmire
}

// Játék közben ne aludjon el a telefon képernyője.
let lock = null;
async function keepAwake() {
  const want = !!room?.playing && !document.hidden;
  if (want === !!lock) return;
  if (!want) { lock.release(); lock = null; return; }
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch { lock = null; /* nem támogatott */ }
}
document.addEventListener('visibilitychange', keepAwake);

$('full').hidden = !(coarse.matches && document.documentElement.requestFullscreen); // iPhone-on nincs ilyen
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) return void await document.exitFullscreen();
    await document.documentElement.requestFullscreen();
    await screen.orientation.lock('landscape');
  } catch { /* nem engedi a böngésző */ }
};
document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Kilépés' : 'Teljes képernyő'; });
$('solo').onclick = () => { audio(); openMenu(false); };
$('duo').onclick = () => { audio(); openMenu(true); };

// ---------- kontrollerek ----------
// A telefon ide lép be; localhostról a telefon nem érné el ezt a gépet, ezért ott a GitHubos oldal a cél.
const PAGES = 'https://kosztelp.github.io/pico_parn/public/';
const isLocal = (host) => /^(localhost|127\.|\[::1\])/.test(host);
let ctrlFrom = null;
document.querySelectorAll('.openCtrl').forEach((b) => { b.onclick = () => {
  audio();
  ctrlFrom = $('soloMenu').hidden ? null : 'soloMenu';
  $('soloMenu').hidden = true;
  $('ctrl').hidden = false;
  showUI();
  controllers.open();
  showControllers();
}; });
$('ctrlDone').onclick = () => { $('ctrl').hidden = true; if (ctrlFrom) $(ctrlFrom).hidden = false; showUI(); };
function showControllers() {
  if ($('ctrl').hidden) return;
  const { id, state, devices } = controllers;
  $('ctrlState').textContent = { ready: devices.some((d) => d.phone) ? '' : 'Várom a telefont…', error: 'Nem sikerült elérni a párosító szolgáltatást. Van internet? Újrapróbálom.' }[state] ?? 'Kapcsolódás…';
  const base = isLocal(location.host) ? PAGES : new URL('.', location.href).href;
  $('ctrlQr').hidden = state !== 'ready' || !drawQr($('ctrlQr'), `${base}kontroller.html#${id}`);
  $('ctrlList').replaceChildren(...devices.map((d) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${d.slot + 1}. játékos`;
    b.title = 'Kattints a cseréhez';
    b.onclick = () => controllers.assign(d, 1 - d.slot);
    li.append(d.name, b);
    return li;
  }));
}
controllers.on = {
  input: () => updateInput(),
  action: (a, slot) => { if (room?.playing) send({ t: a, s: room.mine.length > 1 ? slot : 0 }); },
  change: (text) => { if (text) toast(text); showControllers(); },
};

// Van-e mögöttünk játékszerver? GitHub Pagesen nincs, ott csak helyben lehet játszani.
(async () => {
  let server = false;
  try { server = !location.hostname.endsWith('github.io') && (await (await fetch('healthz')).text()).trim() === 'ok'; } catch { /* nincs */ }
  $('homeForm').hidden = !server;
  $('noServer').hidden = server;
  if (!server && $('code').value) toast('Ezen az oldalon nincsenek szobák. Kérd el a barátodtól a friss linket.', 8000);
})();
$('soloBack').onclick = () => { $('soloMenu').hidden = true; showUI(); };

WORLDS.forEach((name, k) => {
  const group = document.createElement('optgroup');
  group.label = name;
  LEVELS.slice(k * 6, k * 6 + 6).forEach((l, i) => group.append(new Option(`${k * 6 + i + 1}. ${l.name}`, k * 6 + i)));
  $('level').append(group);
});
$('level').value = LEVELS[store.get('pislak-szint')] ? store.get('pislak-szint') : 0; // ott folytatod, ahol abbahagytad
$('name').value = store.get('pislak-nev') || '';
$('code').value = new URLSearchParams(location.search).get('szoba')?.slice(0, 4).toUpperCase() || '';
const myName = () => { store.set('pislak-nev', $('name').value); return $('name').value; };
$('create').onclick = () => { audio(); connect({ t: 'create', name: myName() }); };
$('homeForm').onsubmit = (e) => {
  e.preventDefault();
  audio();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return toast('A szobakód 4 betű.');
  connect({ t: 'join', code, name: myName() });
};
$('second').onclick = () => send({ t: 'second', name: `${($('name').value || 'Névtelen').slice(0, 10)} 2` });
$('start').onclick = () => { send({ t: 'start', level: +$('level').value }); $('start').blur(); };
$('restart').onclick = (e) => { send({ t: 'restart' }); e.target.blur(); };
$('toLobby').onclick = () => send({ t: 'lobby' });
$('leave').onclick = () => { send({ t: 'leave' }); room = null; retry = 0; history.replaceState(null, '', location.pathname); showUI(); };
$('copy').onclick = async () => {
  const link = inviteLink();
  try { await navigator.clipboard.writeText(link); toast('Kimásoltam a linket.'); } catch { toast(link, 12000); }
};

// ---------- irányítás ----------
const held = [0, 0], sent = [0, 0];
const down = new Set();
const WASD = { KeyA: LEFT, KeyD: RIGHT, KeyW: JUMP, Space: JUMP };
const ARROWS = { ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowUp: JUMP };
let touchBits = 0;

function updateInput() {
  const two = room?.mine.length > 1;
  held[0] = touchBits | controllers.bits(0) | (two ? 0 : controllers.bits(1));
  held[1] = two ? controllers.bits(1) : 0;
  for (const code of down) {
    held[0] |= WASD[code] || 0;
    held[two ? 1 : 0] |= ARROWS[code] || 0;
  }
  for (const s of two ? [0, 1] : [0]) {
    if (held[s] !== sent[s]) { sent[s] = held[s]; send({ t: 'input', s, b: held[s] }); }
  }
}
addEventListener('keydown', (e) => {
  if (!room?.playing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code in WASD || e.code in ARROWS) {
    if (e.target.tagName !== 'BUTTON' || e.code !== 'Space') e.preventDefault();
    down.add(e.code);
    updateInput();
  } else if (!e.repeat) {
    if (e.code === 'KeyE') send({ t: 'flare', s: 0 });
    if (e.code === 'KeyR') send({ t: 'respawn', s: 0 });
    if (e.code === 'Period') send({ t: 'flare', s: 1 });
    if (e.code === 'Slash') send({ t: 'respawn', s: 1 }); // magyar kiosztáson ez a „-”
  }
});
addEventListener('keyup', (e) => { down.delete(e.code); updateInput(); });
addEventListener('blur', () => { down.clear(); touchBits = 0; updateInput(); });
document.querySelectorAll('#touch button').forEach((b) => {
  const bit = +b.dataset.k || 0;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.classList.add('on');
    if (bit) { b.setPointerCapture(e.pointerId); touchBits |= bit; updateInput(); } else send({ t: b.dataset.a, s: 0 });
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    b.addEventListener(ev, () => { b.classList.remove('on'); if (bit) { touchBits &= ~bit; updateInput(); } });
  }
});
// Iránypad: a hüvelykujj felemelés nélkül átcsúszhat a másik irányra.
let padId = null;
function padMove(e) {
  if (e.pointerId !== padId) return;
  const box = $('pad').getBoundingClientRect(), dir = e.clientX < box.x + box.width / 2 ? LEFT : RIGHT;
  touchBits = (touchBits & ~3) | dir;
  for (const k of $('pad').children) k.classList.toggle('on', +k.dataset.k === dir);
  updateInput();
}
function padUp(e) {
  if (e.pointerId !== padId) return;
  padId = null;
  touchBits &= ~3;
  for (const k of $('pad').children) k.classList.remove('on');
  updateInput();
}
$('pad').addEventListener('pointerdown', (e) => { e.preventDefault(); padId = e.pointerId; $('pad').setPointerCapture(padId); padMove(e); });
$('pad').addEventListener('pointermove', padMove);
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('pad').addEventListener(ev, padUp);
$('touch').addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- hang ----------
let ac, muted = store.get('pislak-nema') === '1';
const setMuteLabel = () => { $('mute').textContent = muted ? 'Hang be' : 'Hang ki'; };
setMuteLabel();
$('mute').onclick = (e) => { muted = !muted; store.set('pislak-nema', muted ? '1' : '0'); setMuteLabel(); e.target.blur(); };
function audio() { try { ac ??= new AudioContext(); ac.resume(); } catch { /* nincs hang */ } }
function note(f, at, len, type = 'triangle', vol = 0.12, to = f) {
  const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  v.gain.setValueAtTime(vol, t);
  v.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(v).connect(ac.destination);
  o.start(t);
  o.stop(t + len);
}
function sound(name) {
  if (!ac || muted) return;
  if (name === 'jump') note(230, 0, 0.12, 'triangle', 0.07, 390);
  if (name === 'flip') note(300, 0, 0.2, 'triangle', 0.09, 620);
  if (name === 'rec') note(660, 0, 0.12, 'square', 0.03);
  if (name === 'snap') note(900, 0, 0.3, 'sine', 0.1, 220);
  if (name === 'splash') note(300, 0, 0.35, 'sine', 0.14, 60);
  if (name === 'flare') note(880, 0, 0.25, 'sine', 0.08, 1100);
  if (name === 'ember') { note(520, 0, 0.18); note(780, 0.09, 0.3); }
  if (name === 'drum1') note(150, 0, 0.18, 'sine', 0.2, 90);
  if (name === 'drum2') note(240, 0, 0.18, 'sine', 0.2, 150);
  if (name === 'wrong') note(200, 0, 0.3, 'sawtooth', 0.05, 110);
  if (name === 'section') [440, 554, 659].forEach((f, i) => note(f, i * 0.1, 0.3));
  if (name === 'lit') [392, 494, 587].forEach((f) => note(f, 0, 0.9, 'sine', 0.09));
  if (name === 'win') [392, 440, 587, 740, 880].forEach((f, i) => note(f, i * 0.13, 0.5));
}

// ---------- rajzolás ----------
const lerp = (a, b, t) => (Math.abs(a - b) > 150 ? b : a + (b - a) * t);

function sample(now) {
  if (!buf.length) return null;
  const tick = (now - offset - DELAY) / TICK_MS;
  let i = buf.length - 1;
  while (i > 0 && buf[i].k > tick) i--;
  const a = buf[i], b = buf[i + 1];
  if (!b) return a;
  return mix(a, b, Math.max(0, Math.min(1, (tick - a.k) / (b.k - a.k))));
}
// Két pillanatkép közti állapot.
function mix(a, b, t) {
  const old = new Map(a.p.map((p) => [p[0], p]));
  return {
    ...a,
    p: b.p.map((p) => { const q = old.get(p[0]) || p; return [p[0], lerp(q[1], p[1], t), lerp(q[2], p[2], t), ...p.slice(3)]; }),
    b: b.b.map((v, j) => [lerp(a.b[j][0], v[0], t), lerp(a.b[j][1], v[1], t), v[2], v[3]]),
    l: b.l.map((v, j) => [lerp(a.l[j][0], v[0], t), v[1], v[2]]),
    e: b.e.map((v, j) => [lerp(a.e[j][0], v[0], t), lerp(a.e[j][1], v[1], t), v[2], v[3]]),
    ec: b.ec?.map((v, j) => (a.ec.length === b.ec.length ? [lerp(a.ec[j][0], v[0], t), lerp(a.ec[j][1], v[1], t), v[2], v[3]] : v)),
  };
}

function rr(x, y, w, h, r, fill) { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function glow(x, y, r, color, alpha) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, color);
  gr.addColorStop(1, `${color}00`);
  g.globalAlpha = alpha;
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}
function text(s, x, y, size, color = '#f3ead8') {
  g.font = `800 ${size}px Baloo, sans-serif`;
  g.textAlign = 'center';
  g.lineWidth = 4;
  g.strokeStyle = '#14283acc';
  g.lineJoin = 'round';
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}

// Világonként más ég és dombok: Alkony, Erdő, Parázs, Délibáb, Éjfél.
const PALETTES = [
  { sky: ['#1b3a52', '#4b6478', '#94808a'], hills: ['#3f6074', '#2f5063', '#234252'], moss: '#5d9a86' },
  { sky: ['#143f46', '#3d7468', '#a3b183'], hills: ['#39705f', '#28594e', '#1e463f'], moss: '#86b45f' },
  { sky: ['#38253f', '#84455a', '#d98a5f'], hills: ['#74405a', '#59324c', '#40273f'], moss: '#c9785a' },
  { sky: ['#1d3f63', '#8a7fae', '#f0b7a4'], hills: ['#7d76a6', '#5f5a8c', '#45436f'], moss: '#f0c987' },
  { sky: ['#0c1430', '#25305e', '#565a93'], hills: ['#2b3766', '#202a52', '#171f3f'], moss: '#7f8fd0' },
];

const palette = () => PALETTES[Math.max(0, alone() ? [0, 3, 4, 2, 1][Math.floor(levelIdx / 4)] : Math.floor(levelIdx / 6))];

function backdrop(vw, vh, now, lit) {
  const pal = palette();
  const sky = g.createLinearGradient(0, 0, 0, vh);
  sky.addColorStop(0, pal.sky[0]);
  sky.addColorStop(0.6, lit ? '#8a6d78' : pal.sky[1]);
  sky.addColorStop(1, lit ? '#e8a27c' : pal.sky[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, vw, vh);
  g.fillStyle = '#f3ead8';
  for (let i = 0; i < 46; i++) { // csillagok
    g.globalAlpha = 0.35 + 0.3 * Math.sin(now / 900 + i * 2.4);
    g.fillRect((i * 397.3) % vw, (i * 131.7) % (vh * 0.5), 2, 2);
  }
  g.globalAlpha = 1;
  [[pal.hills[0], 0.62, 70, 0.0052, 0.15], [pal.hills[1], 0.73, 52, 0.0083, 0.3], [pal.hills[2], 0.84, 34, 0.0131, 0.5]].forEach(([c, y, amp, f, par], k) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, vh);
    for (let x = 0; x <= vw + 16; x += 16) {
      const u = (x + camX * par) * f + k * 9;
      g.lineTo(x, vh * y + Math.sin(u) * amp + Math.sin(u * 2.3) * amp * 0.35);
    }
    g.lineTo(vw, vh);
    g.fill();
  });
}

function drawBeacon(x, y, embers, lit, now) {
  const w = 4 * T;
  if (lit) {
    glow(x + w / 2, y - 176, 260 + Math.sin(now / 200) * 8, '#ffc25c', 0.6);
    g.fillStyle = '#ffc25c22';
    g.fillRect(x, y - 96, w, 96);
  }
  g.fillStyle = '#d9cdb8';
  g.beginPath(); g.moveTo(x + 26, y); g.lineTo(x + 42, y - 150); g.lineTo(x + w - 42, y - 150); g.lineTo(x + w - 26, y); g.fill();
  g.fillStyle = '#b4574a';
  for (const k of [0.18, 0.58]) {
    const i1 = 26 + 16 * k, i2 = 26 + 16 * (k + 0.2);
    g.beginPath(); g.moveTo(x + i1, y - 150 * k); g.lineTo(x + i2, y - 150 * (k + 0.2)); g.lineTo(x + w - i2, y - 150 * (k + 0.2)); g.lineTo(x + w - i1, y - 150 * k); g.fill();
  }
  rr(x + 32, y - 158, w - 64, 10, 3, '#1c3444');
  rr(x + 42, y - 196, w - 84, 38, 4, lit ? '#ffe3a1' : '#36566a');
  g.fillStyle = '#1c3444';
  g.beginPath(); g.moveTo(x + 34, y - 194); g.lineTo(x + w / 2, y - 222); g.lineTo(x + w - 34, y - 194); g.fill();
  embers.forEach((e, i) => { // ennyi parázs kell
    g.fillStyle = e[2] ? '#ffc25c' : '#14283a';
    g.beginPath(); g.arc(x + w / 2 + (i - (embers.length - 1) / 2) * 18, y - 128, 6, 0, 7); g.fill();
  });
}

// Mécses a fejezetek végén.
function drawBrazier(x, y, embers, lit, now) {
  const c = x + 2 * T;
  g.fillStyle = '#1c3444';
  g.beginPath(); g.moveTo(c - 26, y - 46); g.lineTo(c + 26, y - 46); g.lineTo(c + 14, y - 26); g.lineTo(c - 14, y - 26); g.fill();
  g.fillRect(c - 4, y - 28, 8, 28);
  g.fillRect(c - 16, y - 5, 32, 5);
  if (lit) { drawEmber(c, y - 58, now); glow(c, y - 58, 150, '#ffc25c', 0.35); }
  embers.forEach((e, i) => {
    g.fillStyle = e[2] ? '#ffc25c' : '#f3ead850';
    g.beginPath(); g.arc(c + (i - (embers.length - 1) / 2) * 14, y - 38, 4.5, 0, 7); g.fill();
  });
}

function drawPlayer(p, member, now, mine) {
  const [id, x, y, face, ground, run, up] = p, c = COLORS[member?.color ?? 0], cx = x + PW / 2;
  const age = now - (flares.get(id) ?? -1e9), fl = age < 700 ? 1 - age / 700 : 0;
  glow(cx, y + 16, 88 + fl * 130, c, 0.3 + fl * 0.5);
  if (up) { g.save(); g.translate(0, 2 * y + PH); g.scale(1, -1); }
  const step = run && ground ? Math.sin(now / 45) * 3 : 0;
  rr(x + 4, y + PH - 6 + Math.min(0, step), 7, 6, 2, '#14283a');
  rr(x + PW - 11, y + PH - 6 + Math.min(0, -step), 7, 6, 2, '#14283a');
  rr(x, y + 6, PW, PH - 9, 8, c); // üvegtest
  rr(x + 3, y + 9, PW - 6, 7, 5, '#ffffff66');
  g.fillStyle = '#233a4d'; // kupak
  g.beginPath(); g.moveTo(x + 1, y + 8); g.lineTo(x + 7, y); g.lineTo(x + PW - 7, y); g.lineTo(x + PW - 1, y + 8); g.fill();
  const blink = (now + id * 700) % 3400 < 110;
  g.fillStyle = '#1b2a38';
  for (const d of [-5, 5]) g.fillRect(cx + d + face * 4 - 1.5, y + (blink ? 19 : 16), 3.5, blink ? 1.5 : 7);
  if (up) g.restore();
  if (member?.name) text(member.name, cx, y - 9, mine ? 15 : 13, mine ? '#fff' : '#d5dfda');
}

// Mennyire világít meg egy pontot egy friss felvillanás (0–1).
function flareAt(s, x, y, now) {
  let a = 0;
  for (const p of s.p) {
    const age = now - (flares.get(p[0]) ?? -1e9);
    if (age > 1800) continue;
    const d = Math.hypot(p[1] - x, p[2] - y);
    a = Math.max(a, (1 - age / 1800) * Math.max(0, Math.min(1, (460 - d) / 200)));
  }
  return a;
}

function drawEmber(x, y, now, heavy) {
  if (heavy) { // nehéz parázs: kőbe zárva
    glow(x, y, 60, '#ff9a4d', 0.6);
    rr(x - 14, y - 12, 28, 24, 7, '#4a4350');
    rr(x - 14, y - 12, 28, 7, 5, '#6a6072');
    rr(x - 6, y - 3, 12, 9, 4, '#ff7a3c');
    return;
  }
  glow(x, y, 54 + Math.sin(now / 130) * 5, '#ff9a4d', 0.75);
  g.fillStyle = '#ff7a3c';
  g.beginPath(); g.moveTo(x, y - 12); g.quadraticCurveTo(x + 11, y, x, y + 9); g.quadraticCurveTo(x - 11, y, x, y - 12); g.fill();
  g.fillStyle = '#ffe9b0';
  g.beginPath(); g.arc(x, y + 2, 3.5, 0, 7); g.fill();
}

// Osztott képernyő: [bal kamera, jobb kamera], vagy null, ha mindenki elfér egy képen.
let split = null;

// A kamera új helye, ha `x`-et szeretnénk középen látni.
function follow(cam, x, vw) {
  const max = level.w * T - vw;
  // Érintőképernyőn a pálya szélén is hagyunk helyet a gomboknak.
  const pad = $('touch').hidden ? 0 : 260;
  const target = max < 0 && !pad ? max / 2 : Math.max(-pad, Math.min(Math.max(max, 0) + pad, x - vw / 2));
  return Math.abs(target - cam) > 700 ? target : cam + (target - cam) * 0.12;
}

function drawWorld(s, now, vw, vh) {
  // Alacsony képernyőn közelebb vagyunk, ezért függőlegesen is követünk.
  const mine = s.p.filter((p) => room.mine.includes(p[0]));
  const wantY = mine.length ? mine.reduce((a, p) => a + p[2], 0) / mine.length - vh * 0.5 : camY;
  const under = $('touch').hidden ? 0 : 70; // a gombok a talajra kerüljenek, ne a játékra
  camY = vh >= 704 + under ? -(vh - 704 - under) * 0.6 : // álló telefonon lejjebb kerül a pálya
     camY + (Math.max(-60, Math.min(704 + under - vh, wantY)) - camY) * 0.12;
  let xs = s.p.filter((p) => alone() || room.mine.includes(p[0])).map((p) => p[1] + PW / 2).sort((a, b) => a - b);
  if (alone()) xs = [(xs[0] + xs.at(-1)) / 2]; // az ikreddel együtt vagy középen
  const apart = xs.length === 2 ? xs[1] - xs[0] : 0;
  // Két külön küszöb, hogy a határon ne villogjon oda-vissza.
  if (!split && apart > vw - 160) split = [camX, camX + vw / 2];
  else if (split && apart < vw - 320) { camX = (split[0] + split[1] - vw / 2) / 2; split = null; }

  if (split) {
    const half = vw / 2;
    split = split.map((cam, i) => follow(cam, xs[i], half));
    split.forEach((cam, i) => {
      g.save();
      g.beginPath();
      g.rect(i * half, 0, half, vh);
      g.clip();
      g.translate(i * half, 0);
      camX = cam;
      drawView(s, now, half, vh);
      g.restore();
    });
    g.fillStyle = '#14283a';
    g.fillRect(half - 3, 0, 6, vh);
  } else {
    if (xs.length) camX = follow(camX, xs.reduce((a, x) => a + x, 0) / xs.length, vw);
    drawView(s, now, vw, vh);
  }
  if (winAt) text(levelIdx + 1 < levels().length ? 'Ég a torony! Jön a következő.' : 'Ég az utolsó torony is!', vw / 2, vh * 0.42, Math.min(52, vw / 17), '#ffe3a1');
  else if (!solo && s.p.length < 2) text('Várunk még egy játékosra', vw / 2, vh * 0.42, 34);
}

// Egyetlen nézet kirajzolása a camX kamerával.
function drawView(s, now, vw, vh) {
  const L = level, worldW = L.w * T;
  backdrop(vw, vh, now, s.bc[0]);
  g.save();
  g.translate(-camX, -camY);
  g.fillStyle = '#17303d';
  g.fillRect(-1000, camY, 1000, vh);
  g.fillRect(worldW, camY, 1000, vh);
  const seen = (x, w) => (x + w) * T > camX - 80 && x * T < camX + vw + 80;
  L.sections.forEach((sec, i) => {
    if (!seen(sec.beacon - 3, 10)) return;
    const embers = s.e.filter((_, j) => L.embers[j].sec === i), last = i === L.sections.length - 1;
    const lit = i < s.c || (i === s.c && s.bc[0]), x = sec.beacon * T, y = 19 * T;
    if (i === s.c && lit && !s.w) { g.fillStyle = '#ffc25c26'; g.fillRect(x, y - 96, 4 * T, 96); }
    (last ? drawBeacon : drawBrazier)(x, y, embers, lit, now);
    if (i === s.c && lit && !s.w) text(`${s.bc[1]}/${alone() ? 1 : s.p.length}`, x + 2 * T, y - (last ? 234 : 92), 22, '#ffe3a1');
  });

  L.lights.forEach(([x, y, w], i) => {
    if (!seen(x, w)) return;
    if (s.lt[i] === '1') { rr(x * T, y * T, w * T, 9, 3, '#ffe3a1'); glow(x * T + w * T / 2, y * T + 4, 60, '#ffc25c', 0.3); } else {
      g.strokeStyle = '#ffe3a180'; g.lineWidth = 2; g.setLineDash([5, 6]);
      g.strokeRect(x * T + 2, y * T + 1, w * T - 4, 7); g.setLineDash([]);
    }
  });
  L.crumbles.forEach(([x, y, w], i) => {
    if (!seen(x, w) || s.cr[i] === '2') return;
    const shake = s.cr[i] === '1' ? Math.sin(now / 18) * 2 : 0;
    rr(x * T + 1 + shake, y * T, w * T - 2, T / 2, 4, '#b98a6a');
    g.strokeStyle = '#6b4a3c'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x * T + 16 + shake, y * T); g.lineTo(x * T + 24 + shake, y * T + 9); g.lineTo(x * T + 38 + shake, y * T + 5); g.lineTo(x * T + 46 + shake, y * T + 16); g.stroke();
  });
  L.shy.forEach(([x, y, w], i) => { // félénk palló: szemes, ijedős
    if (!seen(x, w)) return;
    if (s.sh[i] === '1') {
      rr(x * T, y * T, w * T, 9, 3, '#b8f0e0');
      g.fillStyle = '#1b2a38';
      g.fillRect(x * T + w * T / 2 - 7, y * T + 2, 3, 5); g.fillRect(x * T + w * T / 2 + 4, y * T + 2, 3, 5);
    } else {
      g.strokeStyle = '#b8f0e060'; g.lineWidth = 2; g.setLineDash([2, 8]);
      g.strokeRect(x * T + 2, y * T + 1, w * T - 4, 7); g.setLineDash([]);
    }
  });
  L.hidden.forEach(([x, y, w, h]) => {
    const a = seen(x, w) ? flareAt(s, (x + w / 2) * T, y * T, now) : 0;
    if (!a) return;
    g.globalAlpha = a;
    rr(x * T, y * T, w * T, h * T, 5, '#e3d7f7');
    g.globalAlpha = 1;
  });
  L.winds.forEach(([x, w]) => {
    if (!seen(x, w)) return;
    g.strokeStyle = '#f3ead8'; g.lineWidth = 2;
    for (let i = 0; i < w * 2.5; i++) {
      const len = 40 + (i * 37) % 60, span = w * T - len;
      const px = x * T + span - ((now * (0.45 + (i % 5) * 0.07) + i * 211) % span), py = 90 + (i * 83.7) % 510;
      g.globalAlpha = 0.12 + (i % 4) * 0.07;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + len / 2, py - 5, px + len, py); g.stroke();
    }
    g.globalAlpha = 1;
  });
  const numbered = new Set(L.seqs.flatMap((q) => q.plates));
  L.plates.forEach((p, i) => {
    if (!seen(p.x, p.w)) return;
    const on = s.pl[i] === '1', h = on ? 3 : 8;
    rr(p.x * T + 1, p.y * T - (p.up ? 2 : h), p.w * T - 2, h + 2, 3, on ? '#ffc25c' : numbered.has(p.id) ? '#9d86d6' : '#d0705c');
  });
  L.gates.forEach((d, i) => {
    if (!seen(d.x, d.w)) return;
    const open = s.g[i] === '1', h = open ? 10 : d.h * T;
    const y = open && d.low ? (d.y + d.h) * T - h : d.y * T; // az alacsony kapu lesüllyed
    rr(d.x * T, y, d.w * T, h, 3, d.on ? '#d0705c' : '#c99a4a');
    g.fillStyle = d.on ? '#9c4a42' : '#8d6730';
    for (let k = 12; k < h - 6; k += 20) g.fillRect(d.x * T + 5, y + k, d.w * T - 10, 5);
  });
  L.lifts.forEach((l, i) => {
    const [y, load, need] = s.l[i];
    rr(l.x * T + 1, y, l.w * T - 2, T, 5, '#5f8f95');
    g.fillStyle = '#8fc0bd'; g.fillRect(l.x * T + 5, y, l.w * T - 10, 4);
    if (need) text(`${load}/${need}`, (l.x + l.w / 2) * T, y + 24, 19, load >= need ? '#ffe3a1' : '#f3ead8');
  });
  s.b.forEach(([x, y, n, need], i) => {
    const w = L.blocks[i].w * T, h = L.blocks[i].h * T;
    rr(x, y, w, h, 6, '#a9714b');
    g.strokeStyle = '#6f4631'; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    text(`${n}/${need}`, x + w / 2, y + h / 2 + 8, 22, n >= need ? '#ffe3a1' : '#f3ead8');
  });
  const moss = palette().moss;
  for (const [x, y, w, h] of L.solids) {
    if (!seen(x, w)) continue;
    const bottom = y + h >= 22 ? Math.max(h * T, camY + vh - y * T) : h * T;
    g.fillStyle = '#17303d'; g.fillRect(x * T, y ? y * T : Math.min(0, camY), w * T, y ? bottom : bottom - Math.min(0, camY));
    if (y === 0 && w > 1) { g.fillStyle = moss; g.fillRect(x * T, h * T - 6, w * T, 6); } // plafon
    if (y > 0) { g.fillStyle = moss; g.fillRect(x * T, y * T, w * T, 6); }
  }
  // Feliratok a talajon, ezért a talaj után rajzoljuk őket.
  L.plates.forEach((p, i) => {
    if (p.need > 1 && s.pl[i] !== '1' && seen(p.x, p.w)) text(`${p.need} fő`, (p.x + p.w / 2) * T, p.y * T + 28, 17);
  });
  L.seqs.forEach((q) => {
    if (!seen(q.x - 30, 34)) return;
    q.plates.forEach((id, j) => {
      const p = L.plates.find((o) => o.id === id), px = (p.x + p.w / 2) * T;
      const a = q.secret ? flareAt(s, px, p.y * T, now) : 1;
      if (!a) return;
      g.globalAlpha = a;
      text(String(q.secret ? q.order.indexOf(j) + 1 : j + 1), px, p.y * T + 34, 28, '#ffe3a1');
      g.globalAlpha = 1;
    });
  });
  L.seqs.forEach((q, i) => {
    if (!seen(q.x - 30, 34)) return;
    const n = q.order.length, done = s.q[i], x0 = q.x * T - (n - 1) * 17;
    rr(x0 - 22, q.y * T - 24, (n - 1) * 34 + 44, 40, 10, '#14283ae0');
    q.order.forEach((v, k) => {
      if (q.secret) { g.fillStyle = k < done ? '#ffc25c' : '#f3ead850'; g.beginPath(); g.arc(x0 + k * 34, q.y * T - 4, 8, 0, 7); g.fill(); } else text(String(v + 1), x0 + k * 34, q.y * T + 5, 26, k < done ? '#ffc25c' : k === done ? '#ffffff' : '#9fb4b8');
    });
  });
  L.thorns.forEach(([x, y, w, h]) => {
    if (!seen(x, w)) return;
    const root = y + h >= 19 ? y + h : y, tip = root === y ? y + h : y; // a talajból vagy a plafonból nő
    g.fillStyle = '#e0637a';
    for (let i = 0; i < w * 2; i++) {
      const a = (x + i / 2) * T;
      g.beginPath(); g.moveTo(a, root * T); g.lineTo(a + 8, tip * T); g.lineTo(a + 16, root * T); g.fill();
    }
  });
  if (s.rec) { // a felvétel kezdőpontja és a hátralévő idő
    const [x, y, used] = s.rec, cx = x + PW / 2;
    g.strokeStyle = '#d9c8ff'; g.lineWidth = 2; g.setLineDash([4, 5]);
    g.beginPath(); g.roundRect(x, y, PW, PH, 8); g.stroke(); g.setLineDash([]);
    const me = s.p[0], mx = me[1] + PW / 2;
    g.lineWidth = 4;
    g.strokeStyle = '#14283a99'; g.beginPath(); g.arc(mx, me[2] - 20, 10, 0, 7); g.stroke();
    g.strokeStyle = '#ff6b6b'; g.beginPath(); g.arc(mx, me[2] - 20, 10, -Math.PI / 2, -Math.PI / 2 + (1 - used) * Math.PI * 2); g.stroke();
    glow(cx, y + 15, 50, '#b79cff', 0.4);
  }
  s.ec?.forEach(([x, y, face, live]) => {
    g.globalAlpha = 0.85;
    rr(x + 4, y + PH - 6, 7, 6, 2, '#3b3560'); rr(x + PW - 11, y + PH - 6, 7, 6, 2, '#3b3560');
    rr(x, y + 6, PW, PH - 9, 8, live ? '#b79cff' : '#8a7cc0');
    g.fillStyle = '#3b3560';
    g.beginPath(); g.moveTo(x + 1, y + 8); g.lineTo(x + 7, y); g.lineTo(x + PW - 7, y); g.lineTo(x + PW - 1, y + 8); g.fill();
    for (const d of [-5, 5]) g.fillRect(x + PW / 2 + d + face * 4 - 1.5, y + 17, 3.5, 5);
    g.globalAlpha = 1;
  });
  for (const p of s.p) drawPlayer(p, room.members.find((m) => m.id === p[0]), now, room.mine.includes(p[0]));
  s.e.forEach((e, i) => { if (!e[2]) drawEmber(e[0], e[1] + (e[3] ? 0 : Math.sin(now / 350) * 3), now, L.embers[i].heavy); });
  for (const [x, y, w, h] of L.water) {
    if (!seen(x, w)) continue;
    g.fillStyle = '#5fa9b8b8';
    g.beginPath(); g.moveTo(x * T, Math.max(camY + vh, (y + h) * T));
    for (let k = 0; k <= w * T; k += 8) g.lineTo(x * T + k, y * T + Math.sin(k / 22 + now / 420) * 3);
    g.lineTo((x + w) * T, Math.max(camY + vh, (y + h) * T)); g.fill();
  }
  g.restore();
}

// A főképernyő háttere: alvó torony és néhány lámpás.
function drawTitle(now, vw, vh) {
  camX = 0;
  backdrop(vw, vh, now, 0);
  const gy = vh - 96, x0 = Math.max(vw * 0.66, 420);
  g.fillStyle = '#17303d'; g.fillRect(0, gy, vw, 96);
  g.fillStyle = '#5d9a86'; g.fillRect(0, gy, vw, 6);
  drawBeacon(x0 + 170, gy, [[], []], 0, now);
  const n = room ? room.members.length : 4;
  for (let i = 0; i < n; i++) {
    const m = room?.members[i];
    const hop = Math.max(0, Math.sin(now / 260 + i * 1.7)) * 5;
    const stacked = !room && i === 3;
    drawPlayer([i + 1, x0 - (stacked ? 1 : i) * 42, gy - PH - (stacked ? PH + 5 : hop), 1, 1, 0], m || { color: i, name: '' }, now, false);
  }
}

let zoom = 0;
function frame() {
  controllers.poll();
  const now = performance.now(), dpr = Math.min(2, devicePixelRatio || 1);
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  // Telefonon közelebb megyünk, hogy ne legyen minden apró.
  const near = coarse.matches && room?.playing ? 0.75 * dpr : 0;
  let scale = Math.max(H / 704 * 0.5, Math.min(W / 1000, H / 704), Math.min(near, W / 620));
  // Tükrös fejezetnél az egész teremnek látszania kell.
  const sec = solo && level.sections[chapter];
  if (sec?.twin && !solo.world.met) scale = Math.min(scale, W / ((sec.beacon - sec.x + 3) * T));
  zoom = zoom && room?.playing ? zoom + (scale - zoom) * 0.08 : scale;
  scale = zoom;
  const vw = W / scale, vh = H / scale;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const s = solo ? localFrame(now) : room?.playing && levelIdx >= 0 ? sample(now) : null;
  if (s) drawWorld(s, now, vw, vh); else drawTitle(now, vw, vh);
  requestAnimationFrame(frame);
}
showUI();
frame();
