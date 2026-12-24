import { fullButtons, mustTurn, toggleFull, turnButton, turned, updateTurn } from './view.js';
import { LEVELS, WORLDS, buildLevel } from './shared/levels.js';
import { World, T, TICK_MS, PW, PH, LEFT, RIGHT, JUMP, SMALL, TURN_R } from './shared/sim.js';
import { SOLO_LEVELS, SOLO_WORLDS, SoloWorld, TRICK } from './shared/solo.js';
import { bigBack, bigFront, bigGleam, bigLights } from './big-art.js';
import { CAREFUL, FAST, FINISHED, MAX_FALLS, count, parFor, record } from './shared/score.js';
import { decode, idOf, toLevel } from './shared/custom.js';
import { GAMES, MIXED, Series, VERSUS, WINS, arenaOf, isVersus } from './shared/versus.js';
import { COLORS as PALETTE, EMOTES, EMOTE_MS, KINDS, beamColor, drawBeam, drawEmote, drawHat, emoteButtons, hatHeight } from './look.js';
import { editor } from './editor.js';
import { drawQr } from './qr.js';
import { stick } from './stick.js';
import { controllers, isCode } from './controllers.js';
import * as sfx from './audio.js';
import * as fx from './fx.js';
import { cover, groundFill, mist, vignette } from './scenery.js';
import * as nav from './nav.js';
import { guestSocket, hostSocket } from './net.js';

const $ = (id) => document.getElementById(id);
const COLORS = PALETTE.map(([c]) => c);
const DELAY = 50; // ms interpolációs puffer
const canvas = $('c');
let g = canvas.getContext('2d');

let ws, room = null, buf = [], offset = null, levelIdx = -1, level = null, size = 0, chapter = -1, camX = 0, camY = 0, winAt = 0;
const flares = new Map(), emotes = new Map(); // játékos → mikor (és mit)
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* privát mód */ } } };

// ---------- hálózat ----------
const levels = () => (alone() ? SOLO_LEVELS : LEVELS);
const alone = () => !!solo && !solo.duo;
const CUSTOM = -2; // saját pálya sorszáma
const customNow = () => (solo ? solo.custom : room?.custom ? decode(room.custom) : null);
const send = (m) => { if (solo) localSend(m); else if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

// Szerver nélkül (GitHub Pages) a házigazda böngészője a szerver, a többiek közvetlenül hozzá kapcsolódnak.
let p2p = location.hostname.endsWith('github.io'), retry = 0;
const HOSTED = 'pislak-gazda'; // a szoba, amit ez a lap nyitott: frissítés után újranyitjuk
const hosted = {
  get() { try { return sessionStorage.getItem(HOSTED) || ''; } catch { return ''; } },
  set(code) { try { sessionStorage.setItem(HOSTED, code); } catch { /* privát mód */ } },
};
const session = {
  get(k) { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* privát mód */ } },
};
// Ez az eszköz a szobában: play – itt játszik; view – csak a képet mutatja; pad – csak irányít.
const params = new URLSearchParams(location.search);
const screenKey = session.get('pislak-kepernyo') || Math.random().toString(36).slice(2, 12);
session.set('pislak-kepernyo', screenKey);
const pair = /^[a-z0-9]{1,12}$/.exec(params.get('irany') || '')?.[0] || ''; // a nézőképernyő, amelynek a QR-kódjáról jöttünk
const [oldCode, oldRole] = session.get('pislak-szerep').split(':');
let role = pair ? 'pad' : oldCode && oldCode === params.get('szoba') ? oldRole : 'play';
const entry = (m) => ({ ...m, name: $('name').value, role, pair, look: looks[0] });

// Nézőként kit követ a kép: akit kiválasztottunk, különben akiknek a telefonja ehhez a képernyőhöz tartozik.
let followed = [], picked = '', pairedBefore = 0;
function chooseFollowed() {
  if (room.solo || room.role !== 'view') { followed = room.mine; return; }
  const all = room.members, me = room.viewers.find((v) => v.me)?.name, paired = all.filter((m) => m.pair === screenKey || (m.pad && !m.pair && m.name === me && me !== 'Névtelen')); // kóddal belépve a név köti össze
  if (paired.length > pairedBefore) picked = '';
  pairedBefore = paired.length;
  const one = all.find((m) => m.id === picked.id) || all.find((m) => m.name === picked.name) || (!paired.length && (all.find((m) => m.id === followed[0]) || all[0]));
  followed = one ? [one.id] : paired.slice(0, 2).map((m) => m.id);
}
function watchPlayer(m) { picked = { id: m.id, name: m.name }; chooseFollowed(); showUI(); }
const isPad = () => !!room && !room.solo && room.role === 'pad';

function connect(first) {
  stopLocal();
  first = entry(first);
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  // A szobakód a címben is benne van: a Cloudflare ez alapján találja meg a szobát.
  const query = first.code ? `?szoba=${encodeURIComponent(first.code)}` : '';
  if (p2p) {
    if (first.t === 'join' && first.code === hosted.get()) first = { ...first, t: 'create' };
    ws = first.t === 'create' ? hostSocket(first.code) : guestSocket(first.code);
    if (!retry) toast('Kapcsolódás…', 15000);
  } else ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${query}`);
  ws.onopen = () => send(first);
  ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = (e) => {
    // Telefonon a képernyőzár is bontja a kapcsolatot: magától visszalépünk.
    if (room || (retry && first.t === 'join')) {
      const code = room?.code || first.code;
      if (retry < (p2p ? 20 : 6)) {
        retry++;
        toast('Megszakadt a kapcsolat, visszalépek…');
        buf = [];
        const again = () => { if (retry) connect({ t: 'join', code }); };
        if (document.hidden) document.addEventListener('visibilitychange', again, { once: true }); else setTimeout(again, 1500);
        return;
      }
    }
    toast(!room && e.text ? e.text : room ? 'Megszakadt a kapcsolat. Lépj be újra a kóddal.' : 'Nem érem el a szervert. Próbáld újra.');
    if (room) $('code').value = room.code;
    room = null;
    retry = 0;
    openOnline();
  };
}

setInterval(() => send({ t: 'hb' }), 15000); // életjel

function receive(m) {
  if (m.t === 's') {
    const now = performance.now(), o = now - m.k * TICK_MS;
    offset = offset === null || Math.abs(o - offset) > 1000 ? o : Math.min(offset + 0.1, o);
    if (m.n !== levelIdx || m.z !== size) {
      if (m.n !== levelIdx) onlineFrom = m.c ? null : m.n; // aki közben csatlakozott, annak nem számít
      setLevel(m.n, m.z);
    }
    if (m.c !== chapter) setChapter(m.c);
    if (m.vs) versusLabel(m.vs);
    if (m.w && !winAt) finish(online, 'pislak-online', m.tm, m.fa, onlineFrom === m.n);
    winAt = m.w ? winAt || now : 0;
    m.ev.forEach(sound);
    buf.push(m);
    if (buf.length > 40) buf.shift();
  } else if (m.t === 'room') {
    const wasPlaying = room?.playing;
    retry = 0;
    if (!room) $('toast').hidden = true; // „Kapcsolódás…”
    if (p2p && m.host) hosted.set(m.code);
    room = m;
    role = m.role;
    session.set('pislak-szerep', `${m.code}:${role}`);
    chooseFollowed();
    history.replaceState(null, '', `?szoba=${m.code}${pair && role === 'pad' ? `&irany=${pair}` : ''}`);
    if (!m.playing) { buf = []; levelIdx = -1; }
    if (m.playing !== wasPlaying) { held.fill(0); offset = null; }
    showUI();
  } else if (m.t === 'flare') {
    flares.set(m.id, performance.now());
    sound('flare');
  } else if (m.t === 'emote') showEmote(m.id, m.e);
  else if (m.t === 'finished') toast('Ég a fény minden toronyban. Végigvittétek a játékot!', 8000);
  else if (m.t === 'bye') {
    toast('A házigazda bezárta a szobát.', 6000);
    leaveRoom();
  } else if (m.t === 'error') {
    toast(m.text, 7000);
    if (p2p && !room) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; } // nem fogadott be a szoba
    if (retry) { retry = 0; room = null; showUI(); }
  }
}

const parNow = () => (isVersus(levelIdx) ? 0 : levelIdx === CUSTOM ? customPar : parFor(alone(), levelIdx, size));
let customPar;
// A pálya végén: csillagok és rekord. whole: az elejétől játszotta-e.
let levelAt = 0; // mikor kezdődött a pálya: ehhez igazodik a nyitókép
let result = null, onlineFrom = null;
function finish(save, key, ticks, falls, whole = true) {
  const time = Math.round(ticks / 6) / 10, par = parNow();
  if (levelIdx === CUSTOM) { save = customSave; key = 'pislak-palya-eredmeny'; }
  chimed = 0;
  const before = starTotal();
  result = whole ? record(save, levelIdx === CUSTOM ? idOf(customNow()) : levelIdx, { time, falls, par }) : null;
  if (whole) store.set(key, JSON.stringify(save));
  unlocked(before);
}

function setLevel(n, z) {
  levelIdx = n;
  size = z;
  const own = n === CUSTOM ? customNow() : null, vs = isVersus(n) ? versusNow() : null;
  const def = own ? toLevel(own) : vs ? arenaOf(vs.game, vs.arena).level : levels()[n];
  customPar = own?.time || undefined;
  level = buildLevel(def, z);
  level.theme = def.theme;
  chapter = -1;
  if (!solo && !own && !vs) store.set('pislak-szint', n);
  buf = [];
  winAt = 0;
  camX = 0;
  split = null;
  levelAt = performance.now();
  fx.reset();
  after(false);
  $('lvName').textContent = own ? own.name : vs ? GAMES[vs.game].name : `${n + 1}. ${def.name}`;
  $('board').hidden = !vs;
  $('lvHint').hidden = false;
}

function setChapter(c) {
  chapter = c;
  $('lvChapter').textContent = isVersus(levelIdx) ? `${VERSUS - levelIdx}. kör` : `Fejezet: ${c + 1}/${level.sections.length}`;
  $('lvHint').textContent = (coarse.matches ? level.sections[c].hint.replace('(E)', '(✦)') : level.sections[c].hint) + (level.sections[c].mode ? trickHelp() : '');
  showTrick();
}

const coarse = matchMedia('(pointer: coarse)');
const trickHelp = () => {
  const m = level.sections[chapter].mode;
  return m === 'twin' || m === 'nagy' ? '' : ` (${coarse.matches ? '✦ gomb' : 'E'})`;
};
// A ✦ gomb azt írja ki, amit éppen csinál.
function showTrick() {
  const mode = alone() && level ? level.sections[chapter]?.mode : null;
  const label = isVersus(levelIdx) ? 'Lök' : mode === 'echo' ? (solo.world.rec ? 'Állj' : 'Felvétel')
    : mode === 'zsugor' ? (solo.world.me.small ? 'Megnő' : 'Összemegy')
      : { flip: 'Fordít', valt: 'Vált', csere: 'Csere', ido: 'Megállít', tukor: 'Fordít', lo: 'Tűz', csali: 'Csali' }[mode === 'nagy' ? level.sections[chapter].trick : mode || level?.sections[chapter]?.trick] || '';
  $('trick').hidden = mode === 'twin' || (alone() && !!level && !mode);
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
// [szín, kalap, fénycsóva] az első és a második helyi játékosnak
const looks = [[0, 0, 0], [1, 0, 0]].map((d, i) => { const v = load('pislak-kinezet')[i]; return d.map((x, k) => (KINDS[k][v?.[k]] ? v[k] : x)); });
const online = load('pislak-online'), customSave = load('pislak-palya-eredmeny');
for (const p of [saved.solo, saved.duo, online, customSave]) {
  p.best ??= {}; // pálya → legjobb idő mp-ben
  if (!p.stars) { // a csillagok előtti mentésből is jár, ami biztos
    p.stars = {};
    for (const [n, t] of Object.entries(p.best)) p.stars[n] = FINISHED | (t <= parFor(p === saved.solo, n) ? FAST : 0);
  }
  // A 7–60. közös pálya hosszabb lett: a régi idejük már nem összemérhető, a csillagok maradnak.
  if ((p === saved.duo || p === online) && p.v !== 2) for (let n = 6; n < 60; n++) delete p.best[n];
  p.v = 2;
}

function startLocal(duo, n, section = 0, time = 0, falls = 0, custom = null, back = '') {
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
  retry = 0;
  const def = custom ? toLevel(custom) : (duo ? LEVELS : SOLO_LEVELS)[n];
  const world = duo ? new World(def, [1, 2], { section }) : new SoloWorld(def, section);
  Object.assign(world, { time, falls });
  const whole = custom ? !section && !time && !falls ? true : !!solo?.whole : true; // saját pályát középről is lehet próbálni
  solo = { duo, n, custom, back, whole, world, last: performance.now(), acc: 0, winTicks: 0, bits: [0, 0], pulse: 0 };
  solo.prev = solo.cur = world.snapshot();
  const [color, hat, beam] = looks[0];
  room = { solo: true, playing: true, host: true, mine: duo ? [1, 2] : [1], max: 1, min: 1, members: duo ? pairOfPlayers() : [
    { id: 1, name: '', color, hat, beam }, { id: 2, name: '', color: color === 3 ? 0 : 3, hat: 0, beam: 0 }, // a 2. az iker
  ] };
  chooseFollowed();
  held.fill(0); sent.fill(0);
  setLevel(n, duo ? 2 : 1);
  setChapter(section);
  saveLocal();
  $('soloMenu').hidden = true;
  showUI();
  updateInput(); // ami épp le van nyomva, az számítson
}
// ---------- egymás ellen ----------
const versusNow = () => (solo ? solo.series?.info() : room?.versus);
const nameOf = (id) => { const m = room?.members.find((p) => p.id === id); return !m ? '?' : solo ? `${m.name}. játékos` : m.name; };
function startVersus(mode) {
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
  retry = 0;
  const series = new Series(mode, [1, 2]);
  solo = { duo: true, series, n: series.n, world: series.world, last: performance.now(), acc: 0, bits: [0, 0], pulse: 0 };
  solo.prev = solo.cur = series.snapshot();
  room = { solo: true, playing: true, host: true, mine: [1, 2], max: 1, min: 1, members: pairOfPlayers() };
  chooseFollowed();
  held.fill(0); sent.fill(0);
  setLevel(series.n, 2);
  setChapter(0);
  versusLabel(solo.cur.vs);
  $('versus').hidden = true;
  showUI();
  updateInput();
}
// Állás a fejlécben: pont (vagy megtett út), és ennyi megnyert kör.
let boardShown = '';
function versusLabel(vs) {
  $('lvHint').hidden = !vs.cd;
  const key = JSON.stringify([levelIdx, versusNow()?.game, vs.sc, vs.out, room?.members]);
  if (key === boardShown) return;
  boardShown = key;
  const { game } = versusNow() || {}, unit = { lopas: ' mp', verseny: '%' }[game];
  $('board').replaceChildren(...vs.sc.map(([id, n, wins]) => {
    const box = document.createElement('span'), dot = document.createElement('i'), pips = document.createElement('b');
    dot.style.background = COLORS[room?.members.find((m) => m.id === id)?.color ?? 0];
    pips.textContent = '●'.repeat(wins) + '○'.repeat(Math.max(0, WINS - wins));
    pips.ariaLabel = `${wins} megnyert kör`;
    const name = document.createElement('span');
    name.className = vs.out.includes(id) ? 'out' : '';
    name.textContent = `${nameOf(id)}${unit ? ` ${n}${unit}` : ''}`;
    box.append(dot, name, pips);
    return box;
  }));
}
// Két helyi játékos: a saját kinézetük, de sosem azonos színnel.
function pairOfPlayers() {
  return [0, 1].map((i) => {
    const [c, hat, beam] = looks[i], color = i && c === looks[0][0] ? (c === 1 ? 0 : 1) : c;
    return { id: i + 1, name: String(i + 1), color, hat, beam };
  });
}

function stopLocal() { if (solo) { solo = null; room = null; levelIdx = -1; } }
function saveLocal() {
  if (solo.custom || solo.series) return;
  const key = solo.duo ? 'duo' : 'solo';
  Object.assign(saved[key], { level: solo.n, section: solo.world.section, time: solo.world.time, falls: solo.world.falls });
  store.set(solo.duo ? 'pislak-ketten' : 'pislak-egyedul', JSON.stringify(saved[key]));
}
function localSend(m) {
  const w = solo.world, { duo } = solo;
  if (m.t === 'input') { solo.bits[m.s] = m.b; solo.series?.setInput(m.s + 1, m.b); }
  if (m.t === 'emote') showEmote(m.s + 1, m.e);
  if (m.t === 'flare' && !room.paused) {
    if (!duo) { if (w.mode !== 'twin') solo.pulse = 2; } else if (w.flare(m.s + 1) !== false) { flares.set(m.s + 1, performance.now()); sound('flare'); }
  }
  if (m.t === 'pause') { room.paused = m.on ? 'te' : ''; showUI(); }
  if (room.paused && m.t !== 'restart' && m.t !== 'lobby') return;
  if (m.t === 'respawn' && !w.won) { w.falls++; w.respawn(m.s + 1); }
  if (m.t === 'restart' && !w.won && !solo.series) startLocal(duo, solo.n, w.section, w.time, w.falls + 1, solo.custom, solo.back);
  if (m.t === 'lobby') leaveLocal();
}
// Vissza oda, ahonnan a játék indult.
function leaveLocal(time = 0) {
  const { duo, custom, back, world, series } = solo;
  stopLocal();
  if (series) { $('versus').hidden = false; showUI(); return; }
  if (custom) workshop.done(back, custom, time, world.section); else openMenu(duo);
}
// A pálya végén: tovább, újra vagy vissza; ha senki nem nyúl hozzá, magától megy tovább.
const AFTER = 110, AFTER_WAIT = 720; // lépésben
function after(on) {
  if ($('after').hidden === !on) return;
  $('after').hidden = !on;
  if (room) showUI();
  if (on) $('afterNext').focus({ preventScroll: true });
}
function afterNext() {
  if (!solo) return;
  after(false);
  const { duo, n, custom, whole, world } = solo;
  if (custom) { leaveLocal(whole ? Math.round(world.time / 6) / 10 : 0); return; }
  if (levels()[n + 1]) { startLocal(duo, n + 1); return; }
  stopLocal();
  openMenu(duo);
  toast('Ég a fény minden toronyban. Végigvittétek a játékot!', 8000);
}
function afterAgain() { if (solo) { const { duo, n, custom, back } = solo; after(false); startLocal(duo, n, 0, 0, 0, custom, back); } }
function localFrame(now) {
  // Álló telefonon az elforgatásra várunk, addig áll a játék.
  const dt = document.hidden || mustTurn() || room.paused ? 0 : Math.min(100, now - solo.last);
  solo.last = now;
  solo.acc += dt;
  while (solo.acc >= TICK_MS) {
    solo.acc -= TICK_MS;
    if (solo.series) {
      const after = solo.series.step();
      solo.world.events.forEach(sound);
      if (after === 'end') { leaveLocal(); return null; }
      if (after === 'next') {
        solo.world = solo.series.next([1, 2]);
        solo.cur = solo.series.snapshot();
        setLevel(solo.series.n, 2);
        setChapter(0);
      }
      solo.prev = solo.cur;
      solo.cur = solo.series.snapshot();
      versusLabel(solo.cur.vs);
      continue;
    }
    const { duo, n, world: w } = solo;
    if (duo) { w.setInput(1, solo.bits[0]); w.setInput(2, solo.bits[1]); }
    else w.setInput(1, solo.bits[0] | (solo.pulse > 0 ? TRICK : 0));
    if (solo.pulse > -1) solo.pulse--;
    w.step();
    w.events.forEach(sound);
    if (!duo && w.events.includes('flare')) flares.set(1, now);
    if (w.section !== chapter) { setChapter(w.section); saveLocal(); }
    if (w.won) {
      if (!solo.winTicks++) {
        winAt = now;
        const save = saved[duo ? 'duo' : 'solo'];
        if (!solo.custom && levels()[n + 1]) Object.assign(save, { level: n + 1, section: 0, time: 0, falls: 0 }); // legközelebb a következővel folytatja
        finish(save, duo ? 'pislak-ketten' : 'pislak-egyedul', w.time, w.falls, solo.whole);
      }
      if (solo.winTicks === AFTER) after(true);
      const jump = (controllers.bits(0) | controllers.bits(1)) & JUMP; // telefonos kontrollerről is tovább lehet menni
      if (solo.winTicks > AFTER + 40 && jump && !solo.jump) { afterNext(); return null; }
      solo.jump = jump;
      if (solo.winTicks > AFTER) $('afterNext').textContent = `${solo.custom || !levels()[n + 1] ? 'Kész' : 'Tovább'} (${Math.max(1, Math.ceil((AFTER + AFTER_WAIT - solo.winTicks) / 60))})`;
      if (solo.winTicks > AFTER + AFTER_WAIT) { afterNext(); return null; }
    }
    solo.prev = solo.cur;
    solo.cur = w.snapshot();
  }
  showTrick();
  return mix(solo.prev, solo.cur, solo.acc / TICK_MS);
}
const clockText = (t, fine) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${fine ? `,${Math.floor(t * 10 + 1e-6) % 10}` : ''}`;
// Három kis csillag a listákba.
function starRow(mask) {
  const box = document.createElement('span');
  box.className = 'stars';
  box.role = 'img';
  box.ariaLabel = `${count(mask)} csillag a 3-ból`;
  box.innerHTML = [FINISHED, CAREFUL, FAST].map((bit) => `<svg viewBox="0 0 24 24" aria-hidden="true"${mask & bit ? ' class="on"' : ''}><path d="M12 2.5l2.9 6.2 6.7.8-5 4.6 1.4 6.7-6-3.4-6 3.4 1.4-6.7-5-4.6 6.7-.8z"/></svg>`).join('');
  return box;
}
function openMenu(duo) {
  $('soloMenu').hidden = false;
  showUI();
  const list = duo ? LEVELS : SOLO_LEVELS, worlds = duo ? WORLDS : SOLO_WORLDS, per = duo ? 6 : 4;
  const p = saved[duo ? 'duo' : 'solo'];
  const sum = (from, to) => list.slice(from, to).reduce((a, _, i) => a + count(p.stars[from + i] || 0), 0);
  $('menuTitle').textContent = duo ? 'Ketten' : 'Egyedül';
  $('menuStars').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.7.8-5 4.6 1.4 6.7-6-3.4-6 3.4 1.4-6.7-5-4.6 6.7-.8z"/></svg>${sum(0)} / ${list.length * 3}`;
  $('menuStars').title = `Pályánként három csillag jár: ha végigérsz, ha legfeljebb ${MAX_FALLS} bukással, és ha célidőn belül.`;
  $('menuLead').textContent = !duo ? 'Nincs, aki segítsen. Csak az árnyékod, az ikred és a feje tetejére állt világ.'
    : coarse.matches ? 'Az egyik játékos az érintőgombokkal játszik, a másiknak kontroller vagy egy másik telefon kell.' : 'Az 1. játékos az A, D, W gombokkal, a 2. a nyilakkal mozog.';
  const at = list[p.level] ? p.level : 0;
  const inside = list[at].sections[p.section] && p.section > 0;
  $('soloGo').textContent = p.level === undefined ? 'Kezdés' : `Folytatás: ${at + 1}. pálya, ${(inside ? p.section : 0) + 1}. fejezet`;
  $('soloGo').onclick = () => { audio(); startLocal(duo, at, inside ? p.section : 0, inside ? p.time || 0 : 0, inside ? p.falls || 0 : 0); };
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  let current = null;
  $('soloList').replaceChildren(...worlds.map((name, k) => {
    const pic = el('canvas'), src = banner((duo ? COOP_THEMES : SOLO_THEMES)[k]), got = sum(k * per, k * per + per);
    pic.width = src.width; pic.height = src.height;
    pic.getContext('2d').drawImage(src, 0, 0);
    const head = el('header', '', pic, el('h3', '', name), el('small', got === per * 3 ? 'full' : '', `★ ${got}/${per * 3}`));
    const box = el('div', 'tiles', ...list.slice(k * per, k * per + per).map((l, i) => {
      const n = k * per + i, best = p.best[n], done = p.stars[n] & FINISHED;
      const b = el('button', done ? 'done' : '', el('b', '', String(n + 1)), el('span', '', l.name), starRow(p.stars[n] || 0), el('small', '', best !== undefined ? clockText(best, true) : `${l.sections.length} fejezet`));
      b.type = 'button';
      b.title = `Célidő: ${clockText(parFor(!duo, n))}`;
      if (n === at) { b.classList.add('now'); current = b; }
      b.onclick = () => { audio(); startLocal(duo, n); };
      return b;
    }));
    box.style.setProperty('--n', duo ? 3 : 4);
    return el('section', 'world', head, box);
  }));
  if (at) current?.scrollIntoView({ block: 'center' }); else $('soloMenu').scrollTop = 0;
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
  const overlay = !$('soloMenu').hidden || !$('ctrl').hidden || !$('shop').hidden || !$('edit').hidden || !$('help').hidden || !$('versus').hidden || !$('look').hidden || !$('settings').hidden;
  if (room) $('online').hidden = true;
  $('home').hidden = !!room || overlay || !$('online').hidden;
  $('menuFull').classList.toggle('away', !!room?.playing || !$('edit').hidden);
  $('lobby').hidden = !room || room.playing || overlay;
  $('hud').hidden = !room?.playing;
  const paused = room?.playing && room.paused, canPause = room && (room.host || room.mine.length > 0);
  if (paused && $('pause').hidden) { down.clear(); touchBits = 0; updateInput(); }
  if ($('pause').hidden === !!paused) { $('pause').hidden = !paused; if (paused && canPause) $('resume').focus({ preventScroll: true }); }
  $('pauseBtn').hidden = $('resume').hidden = !canPause;
  $('pausedBy').hidden = !room || room.solo;
  $('pausedBy').textContent = paused ? `${room.paused} megállította a játékot.` : '';
  $('quit').hidden = !room || !!room.solo;
  $('emoteBtn').hidden = !room?.mine.length || alone();
  if (!room?.playing || paused) openEmotes(false);
  $('padStyle').hidden = !coarse.matches && !isPad();
  $('touch').hidden = !room?.playing || !$('after').hidden || (!coarse.matches && !isPad()) || room.role === 'view';
  document.body.classList.toggle('pad', isPad());
  $('mute').hidden = isPad();
  $('follow').hidden = !room || room.role !== 'view' || room.members.length < 2;
  $('follow').textContent = `Kép: ${followed.map((id) => room?.members.find((m) => m.id === id)?.name).join(' és ')}`;
  showRole();
  document.body.classList.toggle('playing', !!room?.playing);
  showTrick();
  keepAwake();
  if (!room) return;
  $('restart').hidden = !room.host || !!versusNow();
  $('toLobby').hidden = !room.host;
  $('toLobby').textContent = room.solo ? 'Vissza a menübe' : 'Vissza a lobbiba';
  if (room.solo) return;
  labelLevels();
  showInvite();
  $('roomCode').textContent = room.code;
  $('members').replaceChildren(...room.members.map((p) => {
    const li = document.createElement('li');
    li.append(portrait(p, 44, 46, 54), p.name);
    if (p.pad && !room.mine.includes(p.id)) li.append(Object.assign(document.createElement('small'), { textContent: 'külön kontrollerrel' }));
    if (room.role === 'view') {
      const b = document.createElement('button'), on = followed.includes(p.id);
      b.type = 'button';
      b.textContent = on ? 'Őt mutatja a kép' : 'Mutasd őt';
      b.ariaPressed = String(on);
      b.onclick = () => watchPlayer(p);
      li.append(b);
    }
    if (room.mine.includes(p.id)) {
      const s = document.createElement('small');
      s.textContent = p.id === room.mine[0] ? 'te' : 'te, 2. játékos';
      li.append(s);
    }
    return li;
  }), ...room.viewers.map((v) => {
    const li = document.createElement('li');
    li.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-screen"/></svg>';
    li.append(v.name, Object.assign(document.createElement('small'), { textContent: v.me ? 'te, csak nézed' : 'nézi' }));
    return li;
  }));
  document.querySelector('#lobby .openCtrl').hidden = room.role !== 'play';
  const enough = room.members.length >= room.min;
  $('hostBox').hidden = !room.host;
  $('start').disabled = !enough;
  $('second').hidden = room.role !== 'play' || room.mine.length > 1 || room.members.length >= room.max;
  document.querySelectorAll('.p2').forEach((e) => { e.hidden = room.mine.length < 2; });
  $('waitMsg').textContent = !enough ? `Még legalább ${room.min - room.members.length === 1 ? 'egy' : 'két'} játékos kell az induláshoz.` : room.host ? '' : 'A házigazda indítja a játékot.';
  $('hostNote').hidden = !(p2p && room.host);
}

// ---------- pályaszerkesztő ----------
const workshop = editor({
  store, toast, showUI, starRow, clockText, text, results: customSave,
  audio: () => audio(), coarse: () => coarse.matches,
  base: () => (isLocal(location.host) ? PAGES : new URL('.', location.href).href),
  play: (custom, back, section) => startLocal(custom.mode === 'duo', CUSTOM, section, 0, 0, custom, back),
  width: (shot) => (shot.built ??= buildLevel(shot.def, shot.size)).w,
  draw(shot, now, scale, vw, vh, x, y, over) {
    g.setTransform(scale, 0, 0, scale, 0, 0);
    still(shot, now, vw, vh, x, y);
    g.translate(-x, -y);
    over(g);
  },
  // Kivágott kép a pálya egy pontjáról; a fő vászonra rajzol, amit a következő képkocka úgyis felülír.
  picture(def, snap, size, cx, cy, span) {
    const px = 88, c = document.createElement('canvas');
    c.width = c.height = px;
    g.setTransform(px / span, 0, 0, px / span, 0, 0);
    plain = true;
    still({ def, snap, size }, 400, span, span, cx - span / 2, cy - span / 2);
    plain = false;
    c.getContext('2d').drawImage(canvas, 0, 0, px, px, 0, 0, px, px);
    return c;
  },
});
let plain = false; // díszlet nélkül, az ikonokhoz
// Álló pálya rajza a megadott kamerával.
function still(shot, now, vw, vh, x, y) {
  const old = [level, camX, camY];
  level = shot.built ??= buildLevel(shot.def, shot.size);
  level.theme = shot.def.theme;
  [camX, camY] = [x, y];
  drawView(shot.snap, now, vw, vh);
  [level, camX, camY] = old;
}

const inviteLink = () => `${room.share ? `${room.share}/` : new URL('.', location.href).href}?szoba=${room.code}`;
function showInvite() {
  // A nézőképernyő kódja a saját telefonunkat hívja kontrollernek, a többié új játékost.
  const view = room.role === 'view', link = inviteLink() + (view ? `&irany=${screenKey}&nev=${encodeURIComponent(room.viewers.find((v) => v.me)?.name || '')}` : ''), c = $('qr').querySelector('canvas');
  $('qr').lastElementChild.textContent = view ? 'Olvasd be a telefonoddal: azzal irányítasz, és ez a képernyő téged mutat.' : 'Telefonnal beolvasva egyből ide lehet belépni.';
  $('qr').hidden = isLocal(new URL(link).host) || !(drawQr(c, link) || drawQr(c, link.replace(/&nev=.*/, ''))); // localhost címmel a telefon nem menne semmire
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

turnButton($('turn'));
fullButtons(document.querySelectorAll('.fullBtn'));
// Kattintás után ne maradjon a gombon a fókusz, különben a szóköz ugrás helyett újra megnyomná.
$('hudBtns').addEventListener('click', (e) => { if (e.detail) document.activeElement?.blur(); });
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,select')) return;
  toggleFull();
});
$('solo').onclick = () => { audio(); openMenu(false); };
$('duo').onclick = () => { audio(); openMenu(true); };

// ---------- kontrollerek ----------
// A telefon ide lép be; localhostról a telefon nem érné el ezt a gépet, ezért ott a GitHubos oldal a cél.
const PAGES = 'https://kosztelp.github.io/pico_park/public/';
const isLocal = (host) => /^(localhost|127\.|\[::1\])/.test(host);
let ctrlFrom = null;
document.querySelectorAll('.openCtrl').forEach((b) => { b.onclick = () => {
  audio();
  ctrlFrom = ['soloMenu', 'versus'].find((id) => !$(id).hidden);
  if (ctrlFrom) $(ctrlFrom).hidden = true;
  $('ctrl').hidden = false;
  showUI();
  controllers.open();
  showControllers();
}; });
$('ctrlDone').onclick = () => { $('ctrl').hidden = true; if (ctrlFrom) $(ctrlFrom).hidden = false; showUI(); };
// Telefonon, QR-kód nélkül: a gép kódja a helyi kontrollerhez, a szoba kódja az onlinehoz visz.
$('padCode').value = store.get('pislak-gep')?.toUpperCase() || '';
$('bePad').onsubmit = (e) => {
  e.preventDefault();
  const code = $('padCode').value.trim();
  if (isCode(code.toLowerCase())) { location.href = `kontroller.html#${code.toLowerCase()}`; return; }
  if (!/^[a-z]{4}$/i.test(code)) return toast('A kód 5 jel, vagy online szobánál 4 betű.');
  $('ctrl').hidden = true;
  if (room) { ctrlFrom = null; showUI(); return toast('Előbb lépj ki ebből a szobából.'); }
  $('code').value = code.toUpperCase();
  role = 'pad';
  showRole();
  openOnline();
};
function showControllers() {
  if ($('ctrl').hidden) return;
  const { id, state, devices } = controllers;
  $('ctrlState').textContent = { ready: devices.some((d) => d.phone) ? '' : 'Várom a telefont…', error: 'Nem sikerült elérni a párosító szolgáltatást. Van internet? Újrapróbálom.' }[state] ?? 'Kapcsolódás…';
  const base = isLocal(location.host) ? PAGES : new URL('.', location.href).href;
  $('ctrlQr').hidden = state !== 'ready' || !drawQr($('ctrlQr'), `${base}kontroller.html#${id}`);
  $('ctrlCode').hidden = state !== 'ready';
  $('ctrlCode').lastElementChild.textContent = id.toUpperCase();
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
  action: (a, slot, e) => { if (a === 'pause') pause(!room?.paused); else if (room?.playing) send({ t: a, s: room.mine.length > 1 ? slot : 0, e }); },
  change: (text) => { if (text) toast(text); showControllers(); },
};

// Van-e mögöttünk játékszerver? GitHub Pagesen nincs, ott a házigazda böngészője az.
(async () => {
  let server = false;
  await null; // előbb fusson végig a fájl többi része (a szobakód mezője is lejjebb töltődik ki)
  try { server = !location.hostname.endsWith('github.io') && (await (await fetch('healthz')).text()).trim() === 'ok'; } catch { /* nincs */ }
  p2p = !server;
  const code = $('code').value;
  if (p2p && code && code === hosted.get() && !room && !solo) connect({ t: 'create', code, name: $('name').value });
})();
const ROLE_HELP = {
  play: 'Itt látod a játékot, és innen irányítod a figurádat.',
  view: 'Csak a kép van itt. Irányítani a telefonoddal tudsz: a szobában kapsz hozzá QR-kódot.',
  pad: 'Ez az eszköz csak kontroller. A képet egy másik képernyőn nézed.',
};
function showRole() {
  document.querySelectorAll('[data-role]').forEach((b) => { b.ariaPressed = String(b.dataset.role === role); });
  document.querySelectorAll('.roleHelp').forEach((e) => { e.textContent = ROLE_HELP[role]; });
}
document.querySelectorAll('[data-role]').forEach((b) => { b.onclick = () => {
  if (room) { send({ t: 'role', role: b.dataset.role, pair }); return; } // a szoba válasza állítja át
  role = b.dataset.role;
  showRole();
}; });
$('follow').onclick = (e) => {
  const all = room.members, i = all.findIndex((m) => m.id === followed.at(-1));
  if (all.length) watchPlayer(all[(i + 1) % all.length]);
  e.target.blur();
};
// Meghívó linkkel érkezve a belépés az első, különben az új szoba.
function openOnline() {
  const code = $('code').value;
  $('online').classList.toggle('invited', !!code);
  $('online').classList.toggle('paired', !!(pair && code));
  $('create').classList.toggle('primary', !code);
  $('join').classList.toggle('primary', !!code);
  $('onlineLead').textContent = pair && code ? `Ez a telefon lesz a kontrollered a(z) ${code} szobában.` : code ? `Meghívtak a(z) ${code} szobába.` : 'Nyiss egy szobát, vagy lépj be egy meglévőbe.';
  $('online').hidden = false;
  showUI();
}
$('friends').onclick = () => { audio(); openOnline(); };
$('onlineBack').onclick = () => { $('online').hidden = true; showUI(); };
// Versus menü
let game = Object.hasOwn(GAMES, store.get('pislak-versus') || '') ? store.get('pislak-versus') : MIXED;
const GAME_LIST = [[MIXED, 'Vegyes', 'Minden körben másik játék jön.'], ...Object.entries(GAMES).map(([k, v]) => [k, v.name, v.rule])];
function showGames() {
  $('games').replaceChildren(...GAME_LIST.map(([k, name, rule]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.ariaPressed = String(k === game);
    b.append(Object.assign(document.createElement('strong'), { textContent: name }), Object.assign(document.createElement('small'), { textContent: rule }));
    b.onclick = () => { game = k; store.set('pislak-versus', k); showGames(); };
    return b;
  }));
}
$('rivals').onclick = () => { audio(); showGames(); $('versus').hidden = false; showUI(); };
$('versusBack').onclick = () => { $('versus').hidden = true; showUI(); };
$('versusGo').onclick = () => { audio(); startVersus(game); };
let wantVersus = false;
$('versusOnline').onclick = () => { audio(); wantVersus = true; $('versus').hidden = true; openOnline(); };
$('openHelp').onclick = () => { $('help').hidden = false; showUI(); };
$('helpBack').onclick = () => { $('help').hidden = true; showUI(); };
$('soloBack').onclick = () => { $('soloMenu').hidden = true; showUI(); };

WORLDS.forEach((name, k) => {
  const group = document.createElement('optgroup');
  group.label = name;
  LEVELS.slice(k * 6, k * 6 + 6).forEach((l, i) => group.append(new Option('', k * 6 + i)));
  $('level').append(group);
});
const rivalsGroup = Object.assign(document.createElement('optgroup'), { id: 'vsLevels', label: 'Egymás ellen' });
rivalsGroup.append(...GAME_LIST.map(([k, name]) => new Option(name, `v:${k}`)));
$('level').append(rivalsGroup);
function labelLevels() {
  const own = workshop.duoLevels(), group = $('ownLevels') || document.createElement('optgroup'), chosen = $('level').value;
  Object.assign(group, { id: 'ownLevels', label: 'Saját pályák' });
  group.replaceChildren(...own.map((o) => new Option(o.level.name, o.code)));
  if (own.length) $('level').append(group); else group.remove();
  if (chosen) $('level').value = chosen;
  if (wantVersus) { wantVersus = false; $('level').value = `v:${game}`; }
  if (!$('level').value) $('level').value = 0;
  for (const o of $('level').querySelectorAll('optgroup:not(#ownLevels,#vsLevels) option')) {
    const n = +o.value, c = count(online.stars[n] || 0);
    o.textContent = `${n + 1}. ${LEVELS[n].name}${c ? ` ${'★'.repeat(c)}` : ''}`;
  }
}
labelLevels();
$('level').value = LEVELS[store.get('pislak-szint')] ? store.get('pislak-szint') : 0; // ott folytatod, ahol abbahagytad
$('name').value = store.get('pislak-nev') || (pair && params.get('nev')?.slice(0, 12)) || '';
$('code').value = new URLSearchParams(location.search).get('szoba')?.slice(0, 4).toUpperCase() || '';
showRole();
if ($('code').value) openOnline();
const myName = () => { store.set('pislak-nev', $('name').value); return $('name').value; };
$('create').onclick = () => { audio(); connect({ t: 'create', name: myName() }); };
$('homeForm').onsubmit = (e) => {
  e.preventDefault();
  audio();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return toast('A szobakód 4 betű.');
  connect({ t: 'join', code, name: myName() });
};
$('second').onclick = () => send({ t: 'second', name: `${($('name').value || 'Névtelen').slice(0, 10)} 2`, look: looks[1] });
$('start').onclick = () => {
  audio();
  const v = $('level').value;
  send(v.startsWith('v:') ? { t: 'start', versus: v.slice(2) } : v.startsWith('1.') ? { t: 'start', custom: v } : { t: 'start', level: +v }); $('start').blur(); };
$('restart').onclick = (e) => { send({ t: 'restart' }); e.target.blur(); };
const pause = (on) => { if (room?.playing) send({ t: 'pause', on }); };
$('pauseBtn').onclick = (e) => { e.currentTarget.blur(); pause(true); };
$('resume').onclick = () => pause(false);
$('quit').onclick = () => $('leave').click();
$('afterNext').onclick = afterNext;
$('afterAgain').onclick = afterAgain;
$('afterMenu').onclick = () => { after(false); if (solo) leaveLocal(solo.custom && solo.whole ? Math.round(solo.world.time / 6) / 10 : 0); };
$('toLobby').onclick = () => send({ t: 'lobby' });
function leaveRoom() {
  if (p2p && ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; hosted.set(''); }
  room = null;
  retry = 0;
  history.replaceState(null, '', location.pathname);
  showUI();
}
$('leave').onclick = () => { send({ t: 'leave' }); leaveRoom(); };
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
const inMenu = () => !room?.playing || room.paused || !$('after').hidden || !$('settings').hidden;
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  if (!inMenu() || workshop.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = /^(text|)$/.test(e.target.type ?? 'x') && e.target.tagName === 'INPUT', dir = DIRS[e.code];
  if (e.code === 'Escape' && !room?.paused) nav.back();
  if (e.code === 'Escape' && !$('settings').hidden) { $('settings').hidden = true; showUI(); e.stopImmediatePropagation(); return; }
  if (!dir || (typing && dir[0]) || e.target.tagName === 'SELECT' || (e.target.type === 'range' && dir[0])) return;
  e.preventDefault();
  nav.move(...dir);
});
addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'));
controllers.on.inMenu = () => inMenu() && !workshop.open;
controllers.on.menu = (what) => { if (what === 'ok') nav.press(); else if (what === 'back') { if (room?.paused && $('settings').hidden) pause(false); else nav.back(); } else nav.move(...DIRS[what]); };
addEventListener('keydown', (e) => {
  if (!room?.playing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code in WASD || e.code in ARROWS) {
    if (e.target.tagName !== 'BUTTON' || e.code !== 'Space') e.preventDefault();
    down.add(e.code);
    updateInput();
  } else if (!e.repeat) {
    if (e.code === 'KeyP' || e.code === 'Escape') pause(!room.paused);
    if (room.paused) return;
    if (e.code === 'KeyE') send({ t: 'flare', s: 0 });
    if (e.code === 'KeyR') send({ t: 'respawn', s: 0 });
    if (e.code === 'Period') send({ t: 'flare', s: 1 });
    if (e.code === 'KeyQ') openEmotes($('emotes').hidden);
    const digit = /^(Digit|Numpad)([1-8])$/.exec(e.code);
    if (digit) sendEmote(digit[2] - 1, digit[1] === 'Numpad' && room.mine.length > 1 ? 1 : 0);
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
    if (isPad()) navigator.vibrate?.(8);
    if (bit) { b.setPointerCapture(e.pointerId); touchBits |= bit; updateInput(); } else send({ t: b.dataset.a, s: 0 });
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    b.addEventListener(ev, () => { b.classList.remove('on'); if (bit) { touchBits &= ~bit; updateInput(); } });
  }
});
stick($('pad'), (d) => { touchBits = (touchBits & ~3) | d; updateInput(); }, { toggle: $('padStyle') });
$('touch').addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- emote-ok és kinézet ----------
function openEmotes(open) { $('emotes').hidden = !open; $('emoteBtn').ariaExpanded = String(open); }
function sendEmote(e, s = 0) { if (room?.playing && room.mine.length && !room.paused) send({ t: 'emote', s, e }); openEmotes(false); }
function showEmote(id, e) {
  if (!EMOTES[e]) return;
  emotes.set(id, [performance.now(), e]);
  sound('emote');
}
emoteButtons($('emotes'), (e) => sendEmote(e));
$('emoteBtn').onclick = (e) => { e.currentTarget.blur(); openEmotes($('emotes').hidden); };

let lookWho = 0;
const starTotal = () => [saved.solo, saved.duo, online].reduce((a, p) => a + Object.values(p.stars).reduce((b, m) => b + count(m), 0), 0);
function unlocked(before) {
  const now = starTotal(), fresh = KINDS.flat().filter(([, need]) => need > before && need <= now).map(([name]) => name);
  if (fresh.length) toast(`Új a lámpásodhoz: ${fresh.join(', ')}. A „Lámpásom” menüben veheted fel.`, 7000);
}
// Egy lámpás kis képen. size: ennyi játékbeli képpont fér a szélességébe.
function portrait(member, w, h, size, c = document.createElement('canvas'), now = 400) {
  const px = 2, main = g;
  if (c.width !== w * px || c.height !== h * px) { c.width = w * px; c.height = h * px; }
  c.className ||= 'face';
  g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  const k = (w * px) / size;
  g.setTransform(k, 0, 0, k, 0, 0);
  drawPlayer([0, size / 2 - PW / 2, (h * px) / k - PH - (size > 60 ? 12 : 1), 1, 1, 0, 0, 0, 0], { ...member, name: '' }, now, false);
  g = main;
  return c;
}
function showLook() {
  const have = starTotal(), mine = looks[lookWho];
  $('lookStars').textContent = `${have} csillagod van. A pályákon szerzettek számítanak, egyedül, ketten és online is.`;
  document.querySelectorAll('[data-look]').forEach((b) => { b.ariaPressed = String(+b.dataset.look === lookWho); });
  KINDS.forEach((list, kind) => $(`pick${kind}`).replaceChildren(...list.map(([name, need], i) => {
    const b = document.createElement('button'), at = [...mine], locked = need > have;
    at[kind] = i;
    b.type = 'button';
    b.ariaPressed = String(mine[kind] === i);
    b.classList.toggle('locked', locked);
    b.append(portrait({ color: at[0], hat: at[1], beam: at[2] }, 52, 52, kind === 2 ? 70 : 52), locked ? `★ ${need}` : name);
    if (locked) b.ariaLabel = `${name}, ${need} csillag kell hozzá`;
    b.title = name;
    b.onclick = () => {
      if (locked) return toast(`${name}: ${need} csillag kell hozzá, neked ${have} van.`);
      looks[lookWho] = at;
      store.set('pislak-kinezet', JSON.stringify(looks));
      if (room && !room.solo && room.mine[lookWho]) send({ t: 'look', s: lookWho, look: at });
      showLook();
      $(`pick${kind}`).children[i].focus({ preventScroll: true });
    };
    return b;
  })));
}
document.querySelectorAll('[data-look]').forEach((b) => { b.onclick = () => { lookWho = +b.dataset.look; showLook(); }; });
document.querySelectorAll('.openLook').forEach((b) => { b.onclick = () => { audio(); lookWho = 0; $('look').hidden = false; showLook(); showUI(); }; });
$('lookBack').onclick = () => { $('look').hidden = true; showUI(); };

// ---------- hang ----------
const settings = { music: 0.6, sfx: 0.8, muted: store.get('pislak-nema') === '1', shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, rich: true, ...load('pislak-beallitas') };
const audio = () => sfx.wake();
function applySettings(keep = true) {
  sfx.setVolume(settings);
  fx.setFx(settings);
  if (keep) store.set('pislak-beallitas', JSON.stringify(settings));
  $('mute').textContent = settings.muted ? 'Hang be' : 'Hang ki';
  for (const k of ['music', 'sfx']) { $(`set-${k}`).value = settings[k] * 100; $(`out-${k}`).textContent = settings.muted ? 'néma' : `${Math.round(settings[k] * 100)}%`; }
  for (const k of ['shake', 'rich', 'muted']) $(`set-${k}`).checked = settings[k];
}
for (const k of ['music', 'sfx']) {
  $(`set-${k}`).oninput = (e) => { audio(); settings[k] = e.target.value / 100; settings.muted = false; applySettings(); };
  $(`set-${k}`).onchange = () => { if (k === 'sfx') sound('ember'); };
}
for (const k of ['shake', 'rich', 'muted']) $(`set-${k}`).onchange = (e) => { audio(); settings[k] = e.target.checked; applySettings(); };
$('mute').onclick = (e) => { audio(); settings.muted = !settings.muted; applySettings(); e.target.blur(); };
document.querySelectorAll('.openSettings').forEach((b) => { b.onclick = () => { audio(); $('settings').hidden = false; showUI(); }; });
$('settingsBack').onclick = () => { $('settings').hidden = true; showUI(); };
applySettings(false);
// A hang a nézőképernyőn szól, a kontrolleren nem.
function sound(name) { if (!isPad()) { sfx.play(name); fx.cue(name); } }
// A böngésző csak érintés vagy gombnyomás után enged hangot.
for (const e of ['pointerdown', 'keydown']) addEventListener(e, audio, { capture: true, passive: true });
document.addEventListener('click', (e) => { if (e.target.closest('button') && !e.target.closest('#touch')) sfx.play('click'); });
// Mennyire feszült a helyzet: ehhez igazodik a zene.
function tension(s) {
  if (!s || s.w) return 0;
  if (s.vs) return 0.7;
  if (s.mo && !['alszik', 'legyőzve'].includes(s.mo[2])) return 1;
  return s.ch || s.fl !== undefined ? 1 : 0;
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
const pairs = (a, b, t) => b.map((v, j) => (a?.length === b.length ? [lerp(a[j][0], v[0], t), lerp(a[j][1], v[1], t), ...v.slice(2)] : v));
// Két pillanatkép közti állapot.
function mix(a, b, t) {
  const old = new Map(a.p.map((p) => [p[0], p]));
  return {
    ...a,
    p: b.p.map((p) => { const q = old.get(p[0]) || p; return [p[0], lerp(q[1], p[1], t), lerp(q[2], p[2], t), ...p.slice(3)]; }),
    b: b.b.map((v, j) => [lerp(a.b[j][0], v[0], t), lerp(a.b[j][1], v[1], t), v[2], v[3]]),
    l: b.l.map((v, j) => [lerp(a.l[j][0], v[0], t), v[1], v[2]]),
    e: b.e.map((v, j) => [lerp(a.e[j][0], v[0], t), lerp(a.e[j][1], v[1], t), v[2], v[3]]),
    mv: b.mv.map((v, j) => [lerp(a.mv[j][0], v[0], t), lerp(a.mv[j][1], v[1], t), v[2]]),
    ch: a.ch && b.ch ? lerp(a.ch, b.ch, t) : b.ch,
    ...(b.bu && { bu: pairs(a.bu, b.bu, t) }),
    ...(b.im && { im: pairs(a.im, b.im, t) }),
    mo: b.mo && pairs([a.mo || b.mo], [b.mo], t)[0],
    fl: b.fl === undefined || a.fl === undefined ? b.fl : lerp(a.fl, b.fl, t),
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

// Világonként más ég, dombok és díszlet.
const theme = (kind, sky, hills, moss, ground = '#17303d') => ({ kind, sky, hills, moss, ground });
const THEMES = {
  alkony: theme('madarak', ['#1b3a52', '#4b6478', '#94808a'], ['#3f6074', '#2f5063', '#234252'], '#5d9a86'),
  erdo: theme('fak', ['#143f46', '#3d7468', '#a3b183'], ['#39705f', '#28594e', '#1e463f'], '#86b45f', '#15332f'),
  parazs: theme('hamu', ['#38253f', '#84455a', '#d98a5f'], ['#74405a', '#59324c', '#40273f'], '#c9785a', '#2b1c30'),
  delibab: theme('nap', ['#1d3f63', '#8a7fae', '#f0b7a4'], ['#7d76a6', '#5f5a8c', '#45436f'], '#f0c987', '#2c2b4c'),
  ejfel: theme('hold', ['#0c1430', '#25305e', '#565a93'], ['#2b3766', '#202a52', '#171f3f'], '#7f8fd0', '#111831'),
  vasar: theme('vasar', ['#2a1f4f', '#7a3f77', '#e08a72'], ['#5c3a70', '#472c5c', '#332148'], '#f2b84b', '#26183a'),
  jeg: theme('jeg', ['#0f2747', '#2f6f8f', '#a9dbe0'], ['#7fb4c6', '#5b93ad', '#3c6f8d'], '#e6f6f7', '#1f4560'),
  ora: theme('fogaskerek', ['#2b2420', '#6b4d35', '#c99a5b'], ['#6a5040', '#503b31', '#392a25'], '#d9a441', '#261c19'),
  tenger: theme('tenger', ['#04202f', '#0b4a5c', '#1b8079'], ['#0f5560', '#0b434f', '#08323d'], '#46c2a0', '#062630'),
  csillag: theme('bolygok', ['#07061a', '#1d1442', '#4a2a68'], ['#33235c', '#261a49', '#1a1236'], '#b48cf0', '#120c28'),
  ketvilag: theme('ketvilag', ['#3a2440', '#7a4660', '#d08a70'], ['#6a4560', '#523650', '#3a2740'], '#d8c7b0', '#241a30'),
  kert: theme('oszlopok', ['#28405a', '#7d93a0', '#e6cfa8'], ['#7f9583', '#61796d', '#475f57'], '#9fc06b', '#26393a'),
  tukor: theme('uveg', ['#12304a', '#3f7c96', '#f0d9b0'], ['#4f8ba0', '#3a6d84', '#28516a'], '#ffe3a1', '#1a3448'),
  felho: theme('felhok', ['#2a5f9e', '#7fb6e0', '#ffe6d0'], ['#a9cbe6', '#86b0d6', '#6592bf'], '#ffffff', '#33598a'),
  moly: theme('molyok', ['#150f26', '#3d2a55', '#8a5a78'], ['#38284e', '#2a1e3e', '#1e152e'], '#c9a9ff', '#17101f'),
  fu: theme('fuszalak', ['#19493f', '#69a26a', '#e4e39a'], ['#4f8a55', '#3a7048', '#29553b'], '#b7d957', '#1b3a2a'),
};
const COOP_THEMES = ['alkony', 'erdo', 'parazs', 'delibab', 'ejfel', 'vasar', 'jeg', 'ora', 'tenger', 'csillag', 'tukor', 'felho', 'moly'];
const SOLO_THEMES = ['alkony', 'delibab', 'ejfel', 'parazs', 'erdo', 'ketvilag', 'kert', 'fu', 'ora', 'csillag', 'felho', 'moly'];
const themeName = () => { const t = level?.theme || (alone() ? SOLO_THEMES[Math.floor(levelIdx / 4)] : COOP_THEMES[Math.floor(levelIdx / 6)]); return THEMES[t] ? t : 'alkony'; };
const palette = () => THEMES[themeName()];
// Egy világ képe a pályaválasztóhoz.
const banners = new Map();
function banner(theme) {
  if (!banners.has(theme)) {
    const c = document.createElement('canvas'), old = [g, level, camX, camY];
    c.width = 1200; c.height = 260;
    g = c.getContext('2d');
    level = { theme }; camX = 300; camY = 0;
    backdrop(1200, 260, 4000, 0, { ph: 0, p: [], mv: [] });
    [g, level, camX, camY] = old;
    banners.set(theme, c);
  }
  return banners.get(theme);
}

const disc = (x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
function gear(x, y, r, teeth, turn, fill) {
  g.save();
  g.translate(x, y); g.rotate(turn);
  g.fillStyle = fill;
  g.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / teeth) * Math.PI, q = i % 2 ? r : r * 0.84, d = Math.PI / teeth * 0.36;
    g.lineTo(Math.cos(a - d) * q, Math.sin(a - d) * q); g.lineTo(Math.cos(a + d) * q, Math.sin(a + d) * q);
  }
  g.closePath();
  g.moveTo(r * 0.3, 0); g.arc(0, 0, r * 0.3, 0, Math.PI * 2, true);
  g.fill('evenodd');
  g.restore();
}
// Ismétlődő díszlet: a kamerával lassabban mozog, mint az előtér.
function each(step, par, vw, draw) {
  const off = camX * par;
  for (let i = Math.floor((off - step) / step); i * step - off < vw + step; i++) draw(i * step - off, i);
}
const seed = (i, m) => (((i * 7919 + 104729) % m) + m) % m;

const SCENES = {
  madarak(vw, vh, now) {
    g.strokeStyle = '#1b3a52a0'; g.lineWidth = 2.5;
    for (let i = 0; i < 5; i++) {
      const x = (now * 0.02 + i * 330) % (vw + 100) - 50, y = vh * (0.2 + (i % 3) * 0.07), f = Math.sin(now / 160 + i) * 5;
      g.beginPath(); g.moveTo(x - 10, y - f); g.quadraticCurveTo(x - 4, y - 5, x, y); g.quadraticCurveTo(x + 4, y - 5, x + 10, y - f); g.stroke();
    }
  },
  fak(vw, vh) {
    each(130, 0.35, vw, (x, i) => {
      const h = 170 + seed(i, 120), y = vh * 0.86;
      g.fillStyle = '#1a3f3a'; g.fillRect(x - 6, y - h * 0.5, 12, h * 0.6);
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x - 52 + k * 12, y - h * (0.25 + k * 0.24)); g.lineTo(x, y - h * (0.62 + k * 0.24)); g.lineTo(x + 52 - k * 12, y - h * (0.25 + k * 0.24)); g.fill(); }
    });
  },
  hamu(vw, vh, now) {
    each(900, 0.12, vw, (x) => {
      g.fillStyle = '#4b2a44'; g.beginPath(); g.moveTo(x - 230, vh * 0.75); g.lineTo(x - 45, vh * 0.33); g.lineTo(x + 45, vh * 0.33); g.lineTo(x + 250, vh * 0.75); g.fill();
      glow(x, vh * 0.33, 130 + Math.sin(now / 400) * 12, '#ff8a4d', 0.6);
    });
    drops(vw, vh, now, 34, -0.03, '#ffb070', 2.5);
  },
  nap(vw, vh, now) {
    disc(vw * 0.68, vh * 0.42, 74, '#ffe0b0c0');
    g.fillStyle = '#8a7fae';
    for (let i = 0; i < 4; i++) g.fillRect(vw * 0.68 - 90, vh * 0.42 + 12 + i * 16 + Math.sin(now / 700 + i) * 2, 180, 4 + i);
  },
  hold(vw, vh) { glow(vw * 0.75, vh * 0.22, 150, '#c8d0ff', 0.4); disc(vw * 0.75, vh * 0.22, 40, '#e8ebff'); disc(vw * 0.75 + 15, vh * 0.22 - 8, 34, '#1b2550'); },
  vasar(vw, vh, now) {
    each(760, 0.2, vw, (x, i) => {
      const y = vh * 0.5, R = 130;
      g.strokeStyle = '#432a5a'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(x - 70, vh * 0.86); g.lineTo(x, y); g.lineTo(x + 70, vh * 0.86); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
      for (let k = 0; k < 8; k++) {
        const a = now / 5000 + k * Math.PI / 4 + i, cx = x + Math.cos(a) * R, cy = y + Math.sin(a) * R;
        g.beginPath(); g.moveTo(x, y); g.lineTo(cx, cy); g.stroke();
        rr(cx - 12, cy, 24, 18, 6, ['#f2b84b', '#e0637a', '#6fc3c0'][k % 3]);
      }
      const t = x + 330, b = vh * 0.84; // sátor
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#b9476a' : '#e8c9a0'; g.beginPath(); g.moveTo(t, b - 190); g.lineTo(t - 120 + k * 40, b - 80); g.lineTo(t - 80 + k * 40, b - 80); g.fill(); g.fillRect(t - 120 + k * 40, b - 80, 40, 90); }
    });
    each(60, 0.4, vw, (x, i) => { const y = vh * 0.16 + Math.sin(i * 0.8) * 16; disc(x, y, 5, ['#ffd97a', '#ff9d8a', '#9fe6dc'][seed(i, 3)]); glow(x, y, 26, '#ffd97a', 0.25 + 0.15 * Math.sin(now / 300 + i * 2)); });
  },
  jeg(vw, vh, now) {
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) { // sarki fény
      g.fillStyle = ['#1f8f7030', '#2f6fb030', '#7a4fb028'][k];
      g.beginPath(); g.moveTo(0, 0);
      const y = (x) => vh * (0.2 + k * 0.07) + Math.sin(x / 170 + now / 1900 + k * 2) * 42;
      for (let x = 0; x <= vw + 20; x += 20) g.lineTo(x, y(x) - 90);
      for (let x = vw + 20; x >= 0; x -= 20) g.lineTo(x, y(x) + 50);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    each(240, 0.3, vw, (x, i) => { g.fillStyle = '#cfeef260'; const h = 90 + seed(i, 110); g.beginPath(); g.moveTo(x - 40, vh * 0.86); g.lineTo(x - 8, vh * 0.86 - h); g.lineTo(x + 12, vh * 0.86 - h * 0.7); g.lineTo(x + 44, vh * 0.86); g.fill(); });
    drops(vw, vh, now, 60, 0.045, '#ffffff', 3);
  },
  fogaskerek(vw, vh, now) {
    each(420, 0.18, vw, (x, i) => {
      const d = i % 2 ? 1 : -1;
      gear(x, vh * 0.42, 120 + seed(i, 40), 16, now / 4000 * d, '#59402f90');
      gear(x + 185, vh * 0.6, 74, 11, -now / 2600 * d + 0.2, '#8a643f80');
      gear(x + 90, vh * 0.2, 48, 9, now / 1700 * d, '#a87c4a70');
    });
  },
  tenger(vw, vh, now) {
    for (let k = 0; k < 6; k++) { // fénypászmák
      const x = (k * 260 - camX * 0.1 + Math.sin(now / 2500 + k) * 30) % (vw + 300);
      g.fillStyle = '#9fffe80d'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 70, 0); g.lineTo(x - 90, vh); g.lineTo(x - 230, vh); g.fill();
    }
    each(170, 0.35, vw, (x, i) => { // hínár
      g.strokeStyle = i % 2 ? '#1c7a66' : '#2a8f5f'; g.lineWidth = 11; g.lineCap = 'round';
      const h = 110 + seed(i, 150), y = vh * 0.88;
      g.beginPath(); g.moveTo(x, y);
      for (let t = 1; t <= 6; t++) g.lineTo(x + Math.sin(t * 0.9 + now / 900 + i) * t * 4, y - (h * t) / 6);
      g.stroke(); g.lineCap = 'butt';
    });
    for (let i = 0; i < 6; i++) { // halak
      const d = i % 2 ? 1 : -1, span = vw + 160, x = (((now * 0.03 * d * (1 + i * 0.1) + i * 311 - camX * 0.2) % span) + span) % span - 80, y = vh * (0.25 + i * 0.08);
      g.fillStyle = ['#f2a65a', '#7fd6c2', '#e0637a'][i % 3] + 'a0';
      g.beginPath(); g.ellipse(x, y, 16, 8, 0, 0, 7); g.moveTo(x - d * 13, y); g.lineTo(x - d * 26, y - 8); g.lineTo(x - d * 26, y + 8); g.fill();
    }
    drops(vw, vh, now, 26, -0.05, '#c8fff080', 5);
  },
  bolygok(vw, vh, now) {
    each(980, 0.06, vw, (x, i) => {
      disc(x, vh * 0.26, 66, '#d9826b'); g.fillStyle = '#b8604f'; g.fillRect(x - 60, vh * 0.26 - 8, 120, 10);
      g.strokeStyle = '#f0c987b0'; g.lineWidth = 7; g.beginPath(); g.ellipse(x, vh * 0.26, 112, 22, -0.3, 0, 7); g.stroke();
      disc(x + 460, vh * 0.42, 34, '#6fb6c9'); disc(x + 470, vh * 0.42 - 8, 9, '#4f92a8'); disc(x + 446, vh * 0.42 + 9, 6, '#4f92a8');
      disc(x + 700, vh * 0.16, 18, i % 2 ? '#c9a3f0' : '#a3f0c9');
    });
    const t = (now / 4200) % 1; // hullócsillag
    g.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.8 - t * 3)})`; g.lineWidth = 2;
    const x = vw * ((Math.floor(now / 4200) * 0.37) % 1) + t * 500;
    g.beginPath(); g.moveTo(x, vh * 0.08 + t * 200); g.lineTo(x - 60, vh * 0.08 + t * 200 - 24); g.stroke();
  },
  ketvilag(vw, vh, now, s) {
    g.fillStyle = s?.ph ? '#3a6fd038' : '#d0503a30'; g.fillRect(0, 0, vw, vh);
    each(420, 0.15, vw, (x, i) => {
      const c = s?.ph ? '#6fa0f0' : '#f0906f', y = vh * 0.36 + Math.sin(now / 1500 + i) * 14;
      g.strokeStyle = `${c}70`; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x, y - 90); g.lineTo(x + 60, y); g.lineTo(x, y + 90); g.lineTo(x - 60, y); g.closePath(); g.stroke();
      g.fillStyle = `${c}30`; g.beginPath(); g.moveTo(x + 200, y - 40); g.lineTo(x + 230, y + 10); g.lineTo(x + 200, y + 60); g.lineTo(x + 170, y + 10); g.fill();
    });
  },
  uveg(vw, vh, now) {
    each(210, 0.3, vw, (x, i) => { // üvegtornyok, néha megcsillannak
      const h = 190 + seed(i, 210), y = vh * 0.88, w = 46 + seed(i, 40);
      g.fillStyle = '#bfe4ee50'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h + 40); g.lineTo(x + w / 2, y - h); g.lineTo(x + w, y - h + 40); g.lineTo(x + w, y); g.fill();
      g.fillStyle = '#ffffff30'; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y - h); g.lineTo(x + w, y - h + 40); g.lineTo(x + w, y); g.fill();
      const f = Math.sin(now / 900 + i * 1.7); if (f > 0.8) glow(x + w / 2, y - h + 8, 34, '#fff3c8', (f - 0.8) * 1.6);
    });
  },
  felhok(vw, vh, now) {
    each(330, 0.22, vw + 200, (x0, i) => {
      const x = x0 + Math.sin(now / 6000 + i) * 30, y = vh * (0.2 + seed(i, 45) / 100), k = 0.7 + seed(i, 6) / 10;
      g.globalAlpha = 0.6; g.fillStyle = '#ffffff'; g.beginPath();
      for (const [dx, dy, r] of [[-52, 8, 26], [-20, -8, 36], [22, -4, 40], [58, 10, 24]]) { g.moveTo(x + (dx + r) * k, y + dy * k); g.arc(x + dx * k, y + dy * k, r * k, 0, 7); }
      g.roundRect(x - 78 * k, y + 6 * k, 160 * k, 28 * k, 14 * k); g.fill();
      g.globalAlpha = 1;
    });
  },
  molyok(vw, vh, now) {
    glow(vw * 0.7, vh * 0.3, 170, '#c9a9ff', 0.35); disc(vw * 0.7, vh * 0.3, 34, '#e0d0f0');
    each(300, 0.3, vw, (x, i) => { // száraz, hálós ágak
      const h = 220 + seed(i, 140), y = vh * 0.9;
      g.strokeStyle = '#1a1228'; g.lineWidth = 9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 12, y - h * 0.6, x - 8, y - h); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.moveTo(x + 5, y - h * 0.55); g.lineTo(x + 70, y - h * 0.85); g.moveTo(x + 3, y - h * 0.7); g.lineTo(x - 60, y - h * 0.95); g.stroke();
      g.strokeStyle = '#c9b8e050'; g.lineWidth = 1.5; g.beginPath(); for (let k = 1; k < 4; k++) { g.moveTo(x - 60 * k / 4, y - h * (0.7 + k * 0.0625)); g.quadraticCurveTo(x, y - h * 0.75, x + 70 * k / 4, y - h * (0.55 + k * 0.075)); } g.stroke();
    });
    for (let i = 0; i < 9; i++) {
      const x = (((now * 0.018 * (1 + i % 3) + i * 260 - camX * 0.2) % (vw + 80)) + vw + 80) % (vw + 80) - 40, y = vh * (0.18 + (i % 5) * 0.11) + Math.sin(now / 400 + i * 2) * 20, f = 3 + Math.abs(Math.sin(now / 90 + i)) * 7;
      g.fillStyle = '#d9c8f0a0'; g.beginPath(); g.ellipse(x - f / 2, y, f, 5, 0.5, 0, 7); g.ellipse(x + f / 2, y, f, 5, -0.5, 0, 7); g.fill();
    }
  },
  oszlopok(vw, vh) {
    each(260, 0.3, vw, (x, i) => {
      const h = 150 + seed(i, 130), y = vh * 0.87, broken = seed(i, 3) === 0;
      g.fillStyle = '#d9d2bf70'; g.fillRect(x - 18, y - h, 36, h);
      g.fillStyle = '#b5ad9870'; for (const d of [-9, 0, 9]) g.fillRect(x + d - 1.5, y - h, 3, h);
      g.fillStyle = '#e8e2d070'; g.fillRect(x - 26, y - 12, 52, 12); if (!broken) g.fillRect(x - 28, y - h - 14, 56, 14);
    });
  },
  fuszalak(vw, vh, now) {
    each(95, 0.4, vw, (x, i) => { // egy porszemnek a fű is erdő
      const h = 260 + seed(i, 260), sway = Math.sin(now / 1300 + i) * 14, y = vh * 0.95;
      g.fillStyle = ['#2f6a40a0', '#3f7f48a0', '#26593aa0'][seed(i, 3)];
      g.beginPath(); g.moveTo(x - 15, y); g.quadraticCurveTo(x - 4, y - h * 0.6, x + 34 + sway, y - h); g.quadraticCurveTo(x + 16, y - h * 0.5, x + 15, y); g.fill();
      if (seed(i, 4) === 0) { g.fillStyle = '#e8d8c0b0'; g.fillRect(x + 40, y - 170, 22, 170); g.fillStyle = '#d0604fc0'; g.beginPath(); g.ellipse(x + 51, y - 170, 62, 40, 0, Math.PI, 0); g.fill(); }
    });
    drops(vw, vh, now, 18, 0.012, '#fff6c0', 3);
  },
};
// Hulló hó, felszálló hamu, buborék.
function drops(vw, vh, now, n, speed, color, size) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const y = (((now * speed * (0.6 + (i % 5) * 0.2) + i * 173) % vh) + vh) % vh, x = (((i * 211.7 + Math.sin(now / 900 + i) * 22 - camX * 0.25) % vw) + vw) % vw;
    g.globalAlpha = 0.35 + (i % 4) * 0.15;
    g.beginPath(); g.arc(x, y, size * (0.5 + (i % 3) * 0.3), 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}

function backdrop(vw, vh, now, lit, s) {
  const up = level ? Math.max(0, -camY - Math.max(0, vh - 704)) : 0; // toronyban a dombok lassan lemaradnak
  const pal = palette();
  const sky = g.createLinearGradient(0, 0, 0, vh);
  sky.addColorStop(0, pal.sky[0]);
  sky.addColorStop(0.6, pal.sky[1]);
  sky.addColorStop(1, pal.sky[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, vw, vh);
  if (lit) { g.fillStyle = '#ffb07a30'; g.fillRect(0, 0, vw, vh); }
  if (!['tenger', 'fuszalak', 'fogaskerek'].includes(pal.kind)) {
    g.fillStyle = '#f3ead8';
    for (let i = 0; i < 46; i++) { // csillagok
      g.globalAlpha = 0.35 + 0.3 * Math.sin(now / 900 + i * 2.4);
      g.fillRect((i * 397.3) % vw, (i * 131.7) % (vh * 0.5), 2, 2);
    }
    g.globalAlpha = 1;
  }
  [[pal.hills[0], 0.62, 70, 0.0052, 0.15], [pal.hills[1], 0.73, 52, 0.0083, 0.3], [pal.hills[2], 0.84, 34, 0.0131, 0.5]].forEach(([c, y, amp, f, par], k) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, vh);
    for (let x = 0; x <= vw + 16; x += 16) {
      const u = (x + camX * par) * f + k * 9;
      g.lineTo(x, vh * y + up * par * 0.7 + Math.sin(u) * amp + Math.sin(u * 2.3) * amp * 0.35);
    }
    g.lineTo(vw, vh);
    g.fill();
    if (settings.rich) mist(g, pal, vw, vh, vh * y - amp, k);
    if (k === 1) { g.save(); g.translate(0, up * 0.12); SCENES[pal.kind](vw, vh, now, s); g.restore(); }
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

// A két csapat jele: kör és háromszög (a színes köveken és függönyökön is ez van).
let marks = false;
const TEAM = ['#ffd166', '#7ad7f0'];
function badge(x, y, r, team, color = '#14283a') {
  g.fillStyle = color; g.strokeStyle = '#14283a'; g.lineWidth = 2;
  g.beginPath();
  if (team) { g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.lineTo(x - r, y + r * 0.8); g.closePath(); } else g.arc(x, y, r * 0.9, 0, 7);
  g.stroke(); g.fill();
}

function drawPlayer(p, member, now, mine) {
  if (p[7]) { // összement: ugyanaz a rajz kicsiben
    g.save(); g.translate(p[1], p[2]); g.scale(SMALL, SMALL);
    const small = [...p]; small[1] = small[2] = 0; small[7] = 0;
    drawPlayer(small, member, now, mine);
    g.restore();
    return;
  }
  const [id, x, y, face, ground, run, up, , team] = p, c = COLORS[member?.color ?? 0] || COLORS[0], cx = x + PW / 2, { hat = 0, beam = 0 } = member || {};
  const age = now - (flares.get(id) ?? -1e9), fl = age < 700 ? 1 - age / 700 : 0;
  glow(cx, y + 16, 88 + fl * 130, beamColor(beam, c, now), 0.3 + fl * 0.5);
  drawBeam(g, beam, cx, y + 16, c, now, id);
  if (up) { g.save(); g.translate(0, 2 * y + PH); g.scale(1, -1); }
  const step = run && ground ? Math.sin(now / 45) * 3 : 0;
  rr(x + 4, y + PH - 6 + Math.min(0, step), 7, 6, 2, '#14283a');
  rr(x + PW - 11, y + PH - 6 + Math.min(0, -step), 7, 6, 2, '#14283a');
  rr(x, y + 6, PW, PH - 9, 8, c); // üvegtest
  rr(x + 3, y + 9, PW - 6, 7, 5, '#ffffff66');
  g.fillStyle = '#233a4d'; // kupak
  g.beginPath(); g.moveTo(x + 1, y + 8); g.lineTo(x + 7, y); g.lineTo(x + PW - 7, y); g.lineTo(x + PW - 1, y + 8); g.fill();
  drawHat(g, hat, cx, y, face, now);
  const blink = (now + id * 700) % 3400 < 110;
  g.fillStyle = '#1b2a38';
  for (const d of [-5, 5]) g.fillRect(cx + d + face * 4 - 1.5, y + (blink ? 19 : 16), 3.5, blink ? 1.5 : 7);
  if (up) g.restore();
  if (marks) badge(cx, y - hatHeight(hat) - (member?.name ? 32 : 12), 7, team, '#fff');
  if (member?.name) text(member.name, cx, y - 9 - hatHeight(hat), mine ? 15 : 13, mine ? '#fff' : '#d5dfda');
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

// Függőleges kamera: egy képernyőn elfér a pálya, csak a toronyfejezetek nyúlnak feljebb.
// Alacsony képernyőn közelebb vagyunk, ezért ott mindig követünk.
function followY(cam, y, vh, s) {
  const under = $('touch').hidden ? 0 : s.vs ? 110 : 70; // a gombok a talajra kerüljenek, ne a játékra
  const fits = vh >= 704 + under, tall = (level.sections[s.c].tall || 0) * T;
  const low = fits ? -(vh - 704 - under) * 0.6 : 704 + under - vh, high = Math.min(low, fits && !tall ? low : -60 - tall);
  const target = Math.max(high, Math.min(low, y - vh * 0.5));
  return Math.abs(target - cam) > 1600 ? target : cam + (target - cam) * 0.12;
}

function drawWorld(s, now, vw, vh) {
  fx.update(s, level, `${levelIdx}:${size}`, now, palette().moss, sound);
  const own = s.p.filter((p) => followed.includes(p[0])), mine = own.length || !s.vs ? own : s.p; // aki kiesett, a többieket nézi
  let at = (alone() ? s.p : mine).map((p) => ({ id: p[0], x: p[1] + PW / 2, y: p[2] })).sort((a, b) => a.x - b.x);
  const mean = (k) => at.reduce((a, p) => a + p[k], 0) / at.length;
  if (alone()) at = [{ x: (at[0].x + at.at(-1).x) / 2, y: mean('y') }]; // az ikreddel együtt vagy középen
  const two = at.length === 2 && own.length === 2, tall = level.sections[s.c].tall;
  const apart = two ? at[1].x - at[0].x : 0, high = two && tall ? Math.abs(at[1].y - at[0].y) : 0;
  // Két külön küszöb, hogy a határon ne villogjon oda-vissza.
  const fits = s.vs && level.w * T <= vw; // az egész aréna látszik
  if (!split && (apart > vw - 160 || high > vh - 200) && !fits) split = at.map((p, i) => ({ id: p.id, x: camX + i * vw / 2, y: camY }));
  else if (split && apart < vw - 320 && high < vh - 330) { camX = (split[0].x + split[1].x - vw / 2) / 2; camY = (split[0].y + split[1].y) / 2; split = null; }

  if (split && at.length === 2) {
    const half = vw / 2;
    if (at[0].id !== split[0].id && apart < half) at.reverse(); // egymás fölött nem cserélnek oldalt

    split = split.map((cam, i) => ({ id: at[i].id, x: follow(cam.x, at[i].x, half), y: followY(cam.y, at[i].y, vh, s) }));
    split.forEach((cam, i) => {
      g.save();
      g.beginPath();
      g.rect(i * half, 0, half, vh);
      g.clip();
      g.translate(i * half, 0);
      camX = cam.x; camY = cam.y;
      drawView(s, now, half, vh);
      g.restore();
    });
    g.fillStyle = '#14283a';
    g.fillRect(half - 3, 0, 6, vh);
  } else {
    if (at.length) { camX = follow(camX, mean('x'), vw); camY = followY(camY, mean('y'), vh, s); }
    drawView(s, now, vw, vh);
  }
  drawIntro(s, now, vw, vh);
  showClock(s);
  if (s.vs) drawVersus(s, now, vw, vh);
  else if (winAt) drawResult(now, vw, vh);
  else if (!solo && s.p.length < 2) text('Várunk még egy játékosra', vw / 2, vh * 0.42, 34);
}

// Futó óra a célidővel.
let clockShown = '';
function showClock(s) {
  const par = parNow();
  const t = s.vs ? (s.vs.lt < 0 ? '' : clockText(Math.ceil(s.vs.lt / 60))) : `${clockText(s.tm / 60)}${par ? ` / ${clockText(par, levelIdx === CUSTOM)}` : ''}${s.fa ? ` · ${s.fa} bukás` : ''}`;
  if (t !== clockShown) { clockShown = t; $('lvTime').textContent = t; }
}

// Visszaszámlálás és a kör vége.
let overAt = 0;
function drawVersus(s, now, vw, vh) {
  const { cd, ov, wn, ch, sc } = s.vs, k = Math.min(1, vw / 760, vh / 430), cx = vw / 2;
  if (cd) {
    const f = (cd % 60) / 60 || 1;
    text(String(Math.ceil(cd / 60)), cx, vh * 0.46, 120 * k * (0.8 + f * 0.4), '#ffe3a1');
    return;
  }
  if (!ov) { overAt = 0; return; }
  overAt ||= now;
  const rows = [...sc].sort((a, b) => b[2] - a[2]), h = 74 + rows.length * 38, top = Math.max(20, vh * 0.42 - (h * k) / 2);
  if (ch) for (let i = 0; i < 60; i++) { // konfetti
    const t = ((now - overAt) / 2600 + i * 0.137) % 1;
    g.save(); g.translate((i * 97.3) % vw + Math.sin(now / 400 + i) * 18, t * (vh + 40) - 20); g.rotate(now / 300 + i);
    g.fillStyle = COLORS[i % COLORS.length]; g.fillRect(-5, -3, 10, 6); g.restore();
  }
  rr(cx - 250 * k, top, 500 * k, h * k, 18 * k, '#14283aee');
  text(ch ? `${nameOf(ch)} a bajnok!` : wn ? `${nameOf(wn)} nyerte a kört!` : 'Döntetlen kör', cx, top + 44 * k, 32 * k, '#ffe3a1');
  rows.forEach(([id, , wins], i) => {
    const y = top + (82 + i * 38) * k, m = room?.members.find((p) => p.id === id);
    disc(cx - 200 * k, y - 7 * k, 9 * k, COLORS[m?.color ?? 0]);
    text(nameOf(id), cx - 60 * k, y, 23 * k, id === wn ? '#fff' : '#b9cbcb');
    for (let j = 0; j < WINS; j++) star(cx + (110 + j * 38) * k, y - 8 * k, 14 * k, j < wins ? '#ffc25c' : '#1f3b4e', j < wins ? '#ffe3a1' : '#4d7382');
  });
}
// Emote-ok: ha a küldőjük nincs a képen, a buborék a kép szélére kerül a nevével.
function drawEmotes(s, now, vw, vh) {
  for (const [id, [at, e]] of emotes) {
    if (now - at > EMOTE_MS) { emotes.delete(id); continue; }
    const p = s.p.find((q) => q[0] === id), m = room?.members.find((q) => q.id === id);
    if (!m || (!p && !s.vs)) continue;
    const px = p ? p[1] + PW / 2 - camX : vw / 2, py = p ? p[2] - camY - 26 - hatHeight(m.hat) : 120;
    const x = Math.max(62, Math.min(vw - 62, px)), y = Math.max(92, Math.min(vh - 60, py));
    drawEmote(g, x, y, e, now - at, COLORS[m.color]);
    if (!p || Math.abs(x - px) > 30 || Math.abs(y - py) > 60) text(m.name, x, y + 16, 15, '#fff');
  }
}

function star(x, y, r, fill, stroke) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.48 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.closePath();
  g.lineJoin = 'round';
  g.fillStyle = fill; g.fill();
  g.strokeStyle = stroke; g.lineWidth = r * 0.14; g.stroke();
}
// A pálya végi összegzés: a csillagok egymás után ugranak be.
let chimed = 0; // melyik csillag szólalt már meg
function drawResult(now, vw, vh) {
  const k = Math.min(1, vw / 760, vh / 430), cx = vw / 2, top = vh * 0.5 - 150 * k, own = levelIdx === CUSTOM, last = levelIdx + 1 >= levels().length;
  text(own ? 'Ég a torony!' : last ? 'Ég az utolsó torony is!' : 'Ég a torony!', cx, top, 44 * k, '#ffe3a1');
  if (!result) return;
  const { time, falls, par, mask, total, fresh, isBest, best } = result;
  rr(cx - 330 * k, top + 26 * k, 660 * k, (isBest || time > best ? 208 : 172) * k, 18 * k, '#14283ae8');
  [[FINISHED, 'Végig'], [CAREFUL, `${falls} bukás (max. ${MAX_FALLS})`], [FAST, `${clockText(time, true)} (${par ? `cél ${clockText(par, levelIdx === CUSTOM)}` : 'nincs célidő'})`]].forEach(([bit, label], i) => {
    const age = (now - winAt) / 1000 - 0.35 - i * 0.35, x = cx + (i - 1) * 214 * k, y = top + 90 * k;
    const on = mask & bit, pop = age < 0 ? 0 : 1 + Math.max(0, 0.5 - age * 1.6);
    if (on && age > 0) glow(x, y, 80 * k, '#ffc25c', fresh & bit ? 0.6 : 0.25);
    star(x, y, 36 * k, '#1f3b4e', total & bit ? '#ffc25c' : '#4d7382'); // körvonal: korábban már megvolt
    if (on && pop && !(chimed & bit)) { chimed |= bit; sound('star'); }
    if (on && pop) star(x, y, 36 * k * pop, '#ffc25c', '#ffe3a1');
    text(label, x, top + 164 * k, 23 * k, on ? '#f3ead8' : '#9fb4b8');
  });
  if (isBest) text('Új rekord!', cx, top + 210 * k, 28 * k, '#8fe0b0');
  else if (time > best) text(`Rekordod: ${clockText(best, true)}`, cx, top + 210 * k, 23 * k, '#b9cbcb');
}

// Egyetlen nézet kirajzolása a camX kamerával.
function drawView(s, now, vw, vh) {
  const L = level, worldW = L.w * T;
  if (plain) { g.fillStyle = palette().sky[1]; g.fillRect(0, 0, vw, vh); } else backdrop(vw, vh, now, s.bc[0], s);
  g.save();
  const [sx, sy] = plain ? [0, 0] : fx.shift(now);
  g.translate(-camX + sx, -camY + sy);
  g.fillStyle = palette().ground;
  g.fillRect(-1000, camY, 1000, vh);
  g.fillRect(worldW, camY, 1000, vh);
  const seen = (x, w) => (x + w) * T > camX - 80 && x * T < camX + vw + 80;
  L.sections.forEach((sec, i) => {
    if (!seen(sec.beacon - 3, 10)) return;
    const embers = s.e.filter((_, j) => L.embers[j].sec === i), last = i === L.sections.length - 1;
    const lit = i < s.c || (i === s.c && s.bc[0]), x = sec.beacon * T, y = 19 * T;
    if (i === s.c && lit && !s.w) { g.fillStyle = '#ffc25c26'; g.fillRect(x, y - 96, 4 * T, 96); }
    (last ? drawBeacon : drawBrazier)(x, y, embers, lit, now);
    if (i === s.c && lit && !s.w && !s.vs) text(`${s.bc[1]}/${alone() ? 1 : s.p.length}`, x + 2 * T, y - (last ? 234 : 92), 22, '#ffe3a1');
  });

  const here = L.sections[s.c];
  marks = L.stones.some(([x]) => x > here.x && x < here.beacon) || L.curtains.some(([x]) => x > here.x && x < here.beacon);
  drawExtras(s, now, vw, vh, seen);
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
    g.beginPath(); g.moveTo(x * T + 16 + shake, y * T); g.lineTo(x * T + 24 + shake, y * T + 9); if (w > 1) { g.lineTo(x * T + 38 + shake, y * T + 5); g.lineTo(x * T + 46 + shake, y * T + 16); } g.stroke();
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
    rr(p.x * T + 1, p.y * T - (p.up ? 2 : h), p.w * T - 2, h + 2, 3, on ? '#ffc25c' : p.tint || (numbered.has(p.id) ? '#9d86d6' : '#d0705c'));
  });
  L.gates.forEach((d, i) => {
    if (!seen(d.x, d.w)) return;
    const open = s.g[i] === '1', far = plain ? +open : fx.gateOpen(i, open), h = d.h * T + (10 - d.h * T) * far;
    const y = d.low ? (d.y + d.h) * T - h : d.y * T; // az alacsony kapu lesüllyed
    rr(d.x * T, y, d.w * T, h, 3, d.tint || (d.on ? '#d0705c' : '#c99a4a'));
    g.fillStyle = d.tint ? '#00000040' : d.on ? '#9c4a42' : '#8d6730';
    for (let k = 12; k < h - 6; k += 20) g.fillRect(d.x * T + 5, y + k, d.w * T - 10, 5);
  });
  L.lifts.forEach((l, i) => {
    const [y, load, need] = s.l[i];
    rr(l.x * T + 1, y, l.w * T - 2, T, 5, '#5f8f95');
    g.fillStyle = '#8fc0bd'; g.fillRect(l.x * T + 5, y, l.w * T - 10, 4);
    if (need) text(`${load}/${need}`, (l.x + l.w / 2) * T, y + 24, 19, load >= need ? '#ffe3a1' : '#f3ead8');
  });
  s.b.forEach(([x, y, n, need], i) => {
    if (L.blocks[i].statue) { drawStatue(x, y, s.tg === i, now); return; }
    const w = L.blocks[i].w * T, h = L.blocks[i].h * T;
    rr(x, y, w, h, 6, '#a9714b');
    g.strokeStyle = '#6f4631'; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    text(`${n}/${need}`, x + w / 2, y + h / 2 + 8, 22, n >= need ? '#ffe3a1' : '#f3ead8');
  });
  const moss = palette().moss, soil = settings.rich && !plain ? groundFill(g, palette()) : palette().ground;
  for (const [x, y, w, h] of L.solids) {
    if (!seen(x, w)) continue;
    const bottom = y + h >= 22 ? Math.max(h * T, camY + vh - y * T) : h * T;
    g.fillStyle = soil; g.fillRect(x * T, y ? y * T : Math.min(0, camY), w * T, y ? bottom : bottom - Math.min(0, camY));
    if (y === 0 && w > 1) { g.fillStyle = moss; g.fillRect(x * T, h * T - 6, w * T, 6); } // plafon
    if (y > 0) cover(g, palette(), x * T, y * T, w * T, camX - 20, camX + vw + 20, now);
  }
  const big = { g, L, s, now, seen, glow, rr, text, camY, vh, turnR: TURN_R, mine: (id) => followed.includes(id) || alone(), lamp: (id) => COLORS[room?.members.find((m) => m.id === id)?.color ?? 0] };
  drawTops(now, seen);
  bigBack(big);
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
  L.thorns.forEach(([x, y, w, h, dir]) => {
    if (!seen(x, w)) return;
    const root = dir ? (dir > 0 ? y + h : y) : y + h >= 19 ? y + h : y, tip = root === y ? y + h : y; // a talajból vagy a plafonból nő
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
  for (const p of s.p) {
    if (s.gu?.some((o) => o[1] === p[0])) continue;
    const k = plain ? null : fx.pose(p[0], now), cx = p[1] + PW / 2, feet = p[2] + (p[6] ? 0 : PH * (p[7] ? SMALL : 1));
    if (k) { g.save(); g.translate(cx, feet); g.scale(...k); g.translate(-cx, -feet); }
    drawPlayer(p, room?.members.find((m) => m.id === p[0]), now, !!room && followed.includes(p[0]));
    if (k) g.restore();
  }
  bigFront(big);
  s.e.forEach((e, i) => { if (!e[2]) drawEmber(e[0], e[1] + (e[3] ? 0 : Math.sin(now / 350) * 3), now, L.embers[i].heavy); });
  for (const [x, y, w, h] of L.water) {
    if (!seen(x, w)) continue;
    g.fillStyle = '#5fa9b8b8';
    g.beginPath(); g.moveTo(x * T, Math.max(camY + vh, (y + h) * T));
    for (let k = 0; k <= w * T; k += 8) g.lineTo(x * T + k, y * T + Math.sin(k / 22 + now / 420) * 3);
    g.lineTo((x + w) * T, Math.max(camY + vh, (y + h) * T)); g.fill();
  }
  L.saws.forEach((o, i) => {
    const [x, y, frozen] = s.mv[L.movers.length + i];
    if (!seen(x / T - 2, 4)) return;
    if (o.dy && !o.dx) { g.fillStyle = '#0b172250'; g.fillRect(x - 2, o.y * T, 4, o.dy * T); }
    if (o.dx && !o.dy) { g.fillStyle = '#0b172250'; g.fillRect(o.x * T, y - 2, o.dx * T, 4); }
    gear(x, y, o.r * T, 12, frozen ? 0 : now / 90, frozen ? '#9fd8f0' : '#d8dde0');
    disc(x, y, o.r * T * 0.32, frozen ? '#5fa9d0' : '#8a4b4b');
    if (frozen) glow(x, y, o.r * T * 1.8, '#9fd8f0', 0.4);
  });
  if (s.ch) { // az üldöző sötétség
    const gr = g.createLinearGradient(s.ch - 260, 0, s.ch + 30, 0);
    gr.addColorStop(0, '#05030c'); gr.addColorStop(0.8, '#05030ce8'); gr.addColorStop(1, '#05030c00');
    g.fillStyle = '#05030c'; g.fillRect(camX - 10, camY, Math.max(0, s.ch - 259 - camX + 10), vh);
    g.fillStyle = gr; g.fillRect(s.ch - 260, camY, 290, vh);
    for (let k = 0; k < 7; k++) {
      const y = 60 + k * 90 + Math.sin(now / 500 + k) * 16, x = s.ch - 26 + Math.sin(now / 260 + k * 2) * 14;
      if (Math.sin(now / 700 + k * 3) > -0.7) { disc(x, y, 5, '#ff5a6a'); disc(x + 16, y, 5, '#ff5a6a'); }
    }
  }
  if (!plain) { fx.draw(g, camX - 20, camY - 20, camX + vw + 20, camY + vh + 20); teach(s, now); }
  if (s.vs) drawArena(s, now, vw, vh);
  g.restore();
  if (here.dark && !s.w) {
    drawDark(s, now, vw, vh, L);
    g.save(); g.translate(-camX, -camY); bigGleam(big); g.restore();
  }
  if (!plain) { if (settings.rich) vignette(g, vw, vh); drawEmotes(s, now, vw, vh); }
}

// Versus: az emelkedő víz, a forró parázs ideje, és hogy merre van a parázs, ha kilóg a képből.
function drawArena(s, now, vw, vh) {
  const { td, h, lt } = s.vs, e = s.e[0], { game } = versusNow() || {};
  if (td && td < 22 * T) {
    g.fillStyle = '#5fa9b8c8';
    g.beginPath(); g.moveTo(camX - 10, camY + vh);
    for (let x = camX - 10; x <= camX + vw + 10; x += 10) g.lineTo(x, td + Math.sin(x / 26 + now / 380) * 4);
    g.lineTo(camX + vw + 10, camY + vh); g.fill();
  }
  if (!e || e[2]) return;
  if (game === 'krumpli' && h) {
    const left = lt / 60, beat = left < 5 ? Math.abs(Math.sin(now / 90)) : 0;
    glow(e[0], e[1], 70 + beat * 60, '#ff5a3c', 0.7);
    text(String(Math.ceil(left)), e[0], e[1] - 40, 28 + beat * 10, left < 5 ? '#ff8a6a' : '#fff');
  }
  const x = Math.max(camX + 30, Math.min(camX + vw - 30, e[0]));
  if (Math.abs(x - e[0]) < 40) return;
  const d = Math.sign(e[0] - x), y = Math.max(camY + 110, Math.min(camY + vh - 110, e[1]));
  drawEmber(x - d * 8, y, now);
  g.fillStyle = '#ffe3a1'; g.beginPath(); g.moveTo(x + d * 20, y); g.lineTo(x + d * 8, y - 9); g.lineTo(x + d * 8, y + 9); g.fill();
}

// Sötét fejezet: csak a lámpások, a parazsak és a mécsesek környéke látszik.
let veil = null;
function drawDark(s, now, vw, vh, L) {
  const k = 0.5, W = Math.ceil(vw * k), H = Math.ceil(vh * k);
  veil ??= document.createElement('canvas');
  if (veil.width !== W || veil.height !== H) { veil.width = W; veil.height = H; }
  const v = veil.getContext('2d');
  v.globalCompositeOperation = 'source-over';
  v.clearRect(0, 0, W, H);
  v.fillStyle = '#04060ef4'; v.fillRect(0, 0, W, H);
  v.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => {
    const px = (x - camX) * k, py = (y - camY) * k, gr = v.createRadialGradient(px, py, 0, px, py, r * k);
    gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#000c'); gr.addColorStop(1, '#0000');
    v.fillStyle = gr; v.fillRect(px - r * k, py - r * k, r * 2 * k, r * 2 * k);
  };
  for (const p of s.p) {
    const age = now - (flares.get(p[0]) ?? -1e9);
    hole(p[1] + 13, p[2] + 15, 165 + (age < 1800 ? 330 * (1 - age / 1800) : 0));
  }
  s.ec?.forEach((e) => hole(e[0] + 13, e[1] + 15, 90));
  bigLights({ L, s }).forEach((v) => hole(...v));
  s.e.forEach((e) => { if (!e[2]) hole(e[0], e[1], 70); });
  L.sections.forEach((q, i) => { if (i < s.c || (i === s.c && s.bc[0])) hole((q.beacon + 2) * T, 17 * T, 190); });
  g.drawImage(veil, 0, 0, vw, vh);
}

function drawStatue(x, y, chosen, now) {
  if (chosen) {
    glow(x + 13, y + 15, 60, '#c8f7dc', 0.5);
    g.strokeStyle = '#c8f7dc'; g.lineWidth = 3; g.setLineDash([7, 6]); g.lineDashOffset = -now / 40;
    g.beginPath(); g.arc(x + 13, y + 15, 27, 0, 7); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
  }
  rr(x, y + 6, PW, PH - 6, 7, '#b9b4a6'); rr(x + 3, y + 9, PW - 6, 6, 4, '#dcd7c8');
  g.fillStyle = '#8b8678'; g.beginPath(); g.moveTo(x + 1, y + 8); g.lineTo(x + 7, y); g.lineTo(x + PW - 7, y); g.lineTo(x + PW - 1, y + 8); g.fill();
  g.fillStyle = '#6d695e'; g.fillRect(x + 7, y + 18, 4, 3); g.fillRect(x + 15, y + 18, 4, 3);
}

// Az újabb pályaelemek a talaj alatt-mögött.
function drawExtras(s, now, vw, vh, seen) {
  const L = level;
  L.fans.forEach(([x, y, w, h]) => {
    if (!seen(x, w)) return;
    g.strokeStyle = '#d8fff0'; g.lineWidth = 2;
    for (let i = 0; i < w * 5; i++) {
      const px = x * T + 5 + ((i * 53) % (w * T - 10)), len = 26, span = h * T, py = (y + h) * T - ((now * 0.16 + i * 97) % span);
      g.globalAlpha = 0.25 + (i % 3) * 0.12;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px, Math.max(y * T, py - len)); g.stroke();
    }
    g.globalAlpha = 1;
  });
  L.flips.forEach(([x, y, w, h, c]) => {
    if (!seen(x, w)) return;
    const color = c ? '#5b9bf0' : '#f0705b';
    if (s.ph === c) {
      rr(x * T, y * T, w * T, h * T, 5, color);
      g.fillStyle = '#ffffff50'; g.fillRect(x * T + 4, y * T + 3, w * T - 8, 4);
    } else {
      g.fillStyle = `${color}22`; g.fillRect(x * T, y * T, w * T, h * T);
      g.strokeStyle = `${color}b0`; g.lineWidth = 2; g.setLineDash([6, 6]); g.strokeRect(x * T + 2, y * T + 2, w * T - 4, h * T - 4); g.setLineDash([]);
    }
  });
  L.stones.forEach(([x, y, w, team]) => { if (seen(x, w)) { rr(x * T, y * T, w * T, 14, 6, TEAM[team]); badge((x + w / 2) * T, y * T + 7, 5, team); } });
  L.curtains.forEach(([x, y, w, h, team]) => {
    if (!seen(x, w)) return;
    const top = Math.max(y * T, camY);
    g.fillStyle = `${TEAM[team]}55`;
    for (let k = 0; k < w * 4; k++) { const px = x * T + k * 8 + Math.sin(now / 600 + k) * 2; g.fillRect(px, top, 6, (y + h) * T - top); }
    for (let py = (y + h) * T - 24; py > top; py -= 70) badge((x + w / 2) * T, py, 9, team, TEAM[team]);
  });
  L.webs.forEach(([x, y, w]) => {
    if (!seen(x, w)) return;
    g.strokeStyle = '#f0f4ffd0'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x * T, y * T + 1); g.lineTo((x + w) * T, y * T + 1);
    for (let k = 0; k < w * 2; k++) { const a = (x + k / 2) * T; g.moveTo(a, y * T); g.quadraticCurveTo(a + 8, y * T + 12, a + 16, y * T); g.moveTo(a + 8, y * T); g.lineTo(a + 8, y * T + 9); }
    g.stroke();
  });
  L.seesaws.forEach(([x, y, w], i) => {
    if (!seen(x, w)) return;
    const c = (x + w / 2) * T, a = s.ss[i] * 0.09;
    g.fillStyle = '#8a5a7a'; g.beginPath(); g.moveTo(c, y * T - 14); g.lineTo(c - 20, y * T); g.lineTo(c + 20, y * T); g.fill();
    g.save(); g.translate(c, y * T - 12); g.rotate(a);
    rr(-w * T / 2, -4, w * T, 8, 4, '#c98f5a');
    rr(-w * T / 2, -7, 2 * T, 6, 3, '#f2b84b'); rr(w * T / 2 - 2 * T, -7, 2 * T, 6, 3, '#f2b84b');
    g.restore();
  });
  L.portals.forEach((o, i) => {
    if (!seen(o.x, 1)) return;
    const open = s.po[i] === '1', cx = (o.x + 0.5) * T, cy = (o.y + 1) * T;
    const known = open ? flareAt(s, cx, cy, now) : 0;
    g.save(); g.translate(cx, cy); g.scale(0.55, 1); g.rotate(now / 700);
    g.lineWidth = 5; g.globalAlpha = open ? 1 : 0.3;
    for (let k = 0; k < 3; k++) { g.strokeStyle = ['#7af0e0', '#5b8ff0', '#b48cf0'][k]; g.beginPath(); g.arc(0, 0, 32 - k * 9, k * 2, k * 2 + 4.6); g.stroke(); }
    g.restore(); g.globalAlpha = 1;
    if (open) glow(cx, cy, 70, '#7af0e0', 0.3);
    if (known && L.portals.length > 1 && o.good !== undefined && !o.on) { g.globalAlpha = known; text(o.good ? '✓' : '✗', cx, o.y * T - 10, 30, o.good ? '#8ff0a0' : '#ff8a8a'); g.globalAlpha = 1; }
  });
  L.lifts.forEach((l, i) => { // a mérleg kötelei
    if (l.pan === undefined || !seen(l.x, l.w)) return;
    const c = (l.x + l.w / 2) * T;
    g.strokeStyle = '#e8d8b0'; g.lineWidth = 3; g.beginPath(); g.moveTo(c, 7 * T); g.lineTo(c, s.l[i][0]); g.stroke();
    const o = L.lifts.find((q) => q !== l && q.pan === l.pan && Math.abs(q.x - l.x) < 12);
    if (o && o.x > l.x) { g.beginPath(); g.moveTo(c, 7 * T); g.lineTo((o.x + o.w / 2) * T, 7 * T); g.stroke(); gear(c, 7 * T, 16, 8, s.l[i][0] / 20, '#c99a4a'); gear((o.x + o.w / 2) * T, 7 * T, 16, 8, -s.l[i][0] / 20, '#c99a4a'); }
  });
  L.movers.forEach((m, i) => {
    const [x, y, frozen] = s.mv[i];
    if (!seen(x / T, m.w)) return;
    rr(x, y, m.w * T, T / 2, 6, frozen ? '#8fcbe6' : '#c9954f');
    g.fillStyle = frozen ? '#d8f4ff' : '#f0c987'; g.fillRect(x + 5, y, m.w * T - 10, 4);
    gear(x + m.w * T / 2, y + T / 2, 11, 8, frozen ? 0 : now / 500, frozen ? '#5fa9d0' : '#7a5530');
    if (frozen) glow(x + m.w * T / 2, y + 8, 80, '#9fd8f0', 0.4);
  });
}
// Ami a talaj tetejére kerül: jég, futószalag, trambulin.
function drawTops(now, seen) {
  const L = level;
  L.ice.forEach(([x, y, w]) => { if (seen(x, w)) { rr(x * T, y * T, w * T, 11, 3, '#c8f0fa'); g.fillStyle = '#ffffffb0'; for (let k = 0; k < w; k++) g.fillRect((x + k) * T + 6, y * T + 3, 12, 2); } });
  L.belts.forEach(([x, y, w, v]) => {
    if (!seen(x, w)) return;
    rr(x * T, y * T, w * T, 13, 5, '#4a4a55');
    g.fillStyle = '#f0c987';
    for (let k = 0; k < w; k++) { const px = x * T + ((((k * T + now * v * 0.06) % (w * T)) + w * T) % (w * T)), d = Math.sign(v) * 6; g.beginPath(); g.moveTo(px + d, y * T + 6); g.lineTo(px - d, y * T + 2); g.lineTo(px - d, y * T + 10); g.fill(); }
  });
  L.pads.forEach((p) => {
    if (!seen(p.x, p.w)) return;
    rr(p.x * T, p.y * T - 3, p.w * T, 9, 5, '#e0637a');
    g.fillStyle = '#ffd9a0'; for (let k = 0; k < p.w * 2; k += 2) g.fillRect((p.x + k / 2) * T + 3, p.y * T - 2, 11, 6);
  });
}

// A főképernyő háttere: alvó torony és néhány lámpás.
// Csak kontroller: a pálya helyett a saját figuránk látszik, hogy tudjuk, melyik vagyunk.
function drawPad(now, vw, vh) {
  g.fillStyle = '#14283a'; g.fillRect(0, 0, vw, vh);
  const me = room.members.find((m) => m.id === room.mine[0]), k = 3;
  g.save(); g.translate(vw / 2 - (PW * k) / 2, vh * 0.4 - (PH * k) / 2); g.scale(k, k);
  drawPlayer([me?.id, 0, held[0] & JUMP ? -6 : 0, held[0] & LEFT ? -1 : 1, 1, held[0] & (LEFT | RIGHT) ? 1 : 0, 0], { ...me, name: '' }, now, true);
  g.restore();
  text(winAt ? 'Ég a torony!' : me?.name || '', vw / 2, vh * 0.4 + PH * k / 2 + 44, 34, '#ffe3a1');
}

function drawTitle(now, vw, vh) {
  if (!room?.playing) level = null;
  camX = 0;
  backdrop(vw, vh, now, 0);
  // Álló telefonon a jelenet felül van, a menü alatta.
  const tall = vh > vw && !$('home').hidden, gy = tall ? vh * 0.21 : vh - 96, x0 = vh > vw ? vw * 0.42 : Math.max(vw * 0.66, 420);
  g.fillStyle = groundFill(g, palette()); g.fillRect(0, gy, vw, vh - gy);
  cover(g, palette(), 0, gy, vw, 0, vw, now);
  drawBeacon(x0 + 170, gy, [[], []], 0, now);
  const n = room ? room.members.length : 4;
  for (let i = 0; i < n; i++) {
    const m = room?.members[i];
    const hop = Math.max(0, Math.sin(now / 260 + i * 1.7)) * 5;
    const stacked = !room && i === 3;
    drawPlayer([i + 1, x0 - (stacked ? 1 : i) * 42, gy - PH - (stacked ? PH + 5 : hop), 1, 1, 0], m || { color: i, name: '', ...(!i && { color: looks[0][0], hat: looks[0][1], beam: looks[0][2] }) }, now, false);
  }
}

// Az első fejezetben a figura fölött látszik, mivel mozog és ugrik, amíg ki nem próbálta.
const learned = new Map();
function teach(s, now) {
  if (levelIdx !== 0 || s.c !== 0 || s.w || coarse.matches || controllers.devices.length || room?.role === 'view') return;
  room?.mine.forEach((id, i) => {
    const p = s.p.find((q) => q[0] === id), l = learned.get(id) || { walk: 0, jump: 0 };
    if (!p) return;
    if (p[5]) l.walk++;
    if (!p[4] && now - levelAt > 1200 && held[i] & JUMP) l.jump++;
    learned.set(id, l);
    const keys = l.walk < 25 ? [['A', 'D'], ['←', '→']][i] : l.jump < 3 ? [['W'], ['↑']][i] : null;
    if (!keys) return;
    const y = p[2] - 62 - i * 46 + Math.sin(now / 260) * 3, x0 = p[1] + PW / 2 - (keys.length * 38 - 6) / 2;
    keys.forEach((k, j) => {
      rr(x0 + j * 38, y + 3, 32, 32, 8, '#0b1722'); rr(x0 + j * 38, y, 32, 31, 8, '#f3ead8');
      g.fillStyle = '#14283a'; g.font = '800 19px Baloo, sans-serif'; g.textAlign = 'center'; g.fillText(k, x0 + j * 38 + 16, y + 22);
    });
  });
}
// Pályakezdés: a kép a játékosok köré nyílik ki, közben megjelenik a világ és a pálya neve.
function drawIntro(s, now, vw, vh) {
  const age = now - levelAt;
  if (age < 650 && settings.rich) {
    const own = s.p.find((p) => followed.includes(p[0])) || s.p[0], x = own ? own[1] + PW / 2 - camX : vw / 2, y = own ? own[2] - camY : vh / 2;
    g.fillStyle = '#0b1722'; g.beginPath(); g.rect(0, 0, vw, vh); g.arc(x, y, Math.hypot(vw, vh) * (age / 650) ** 2, 0, 7, true); g.fill();
  }
  if (age > 2600 || s.vs || levelIdx < 0) return;
  g.globalAlpha = Math.min(1, age / 300, (2600 - age) / 500);
  const world = (alone() ? SOLO_WORLDS : WORLDS)[Math.floor(levelIdx / (alone() ? 4 : 6))], k = Math.min(1, vw / 700);
  text(world, vw / 2, vh * 0.36 - 44 * k, 24 * k, '#ffe3a1');
  text(levels()[levelIdx].name, vw / 2, vh * 0.36 + 8 * k, 56 * k, '#fff');
  g.globalAlpha = 1;
}
// Ha a gép nem bírja, kisebb felbontással rajzolunk; ha az nem segít (pl. energiatakarékos 30 kép/mp), visszaállunk.
const quality = { cap: 2, sum: 0, n: 0, slow: 0, fixed: false, last: 0 };
function measure(now) {
  const q = quality, dt = now - q.last;
  q.last = now;
  if (q.fixed || dt > 250 || dt <= 0) { if (dt > 250) q.sum = q.n = 0; return; }
  q.sum += dt;
  if (++q.n < 150) return;
  const mean = q.sum / q.n;
  q.sum = q.n = 0;
  if (q.slow && mean > q.slow * 0.88) { q.cap = Math.min(2, q.cap + 0.5); q.fixed = true; return; }
  if (mean > 23 && Math.min(q.cap, devicePixelRatio || 1) > 1) { q.slow = mean; q.cap = Math.min(q.cap, devicePixelRatio || 1) - 0.5; } else q.slow = 0;
}

let zoom = 0;
function frame() {
  controllers.poll();
  const now = performance.now();
  measure(now);
  const dpr = Math.min(quality.cap, devicePixelRatio || 1);
  updateTurn(!!room?.playing && !isPad() && !workshop.open);
  const [w, h] = turned() ? [innerHeight, innerWidth] : [innerWidth, innerHeight];
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  document.body.classList.toggle('won', !!room?.playing && !!winAt);
  sfx.music(isPad() ? '' : room?.playing && level ? themeName() : 'menu', tension(solo ? solo.cur : room?.playing ? buf.at(-1) : null), !!room?.paused);
  if (workshop.open) { workshop.frame(now, W, H, dpr); requestAnimationFrame(frame); return; }
  // Telefonon közelebb megyünk, hogy ne legyen minden apró.
  let near = coarse.matches && room?.playing ? (isVersus(levelIdx) ? 0.64 : 0.75) * dpr : 0;
  const here = level?.sections[Math.max(0, chapter)];
  if (near && here && level.mirrors.some((o) => o.x > here.x && o.x < here.beacon)) near *= 0.84; // a fény útja férjen a képre
  let scale = Math.max(H / 704 * 0.5, Math.min(W / 1000, H / 704), Math.min(near, W / 620));
  // Tükrös fejezetnél az egész teremnek látszania kell.
  const sec = solo && level?.sections[chapter];
  if (sec?.twin && !solo.world.met) scale = Math.min(scale, W / ((sec.beacon - sec.x + 3) * T));
  zoom = zoom && room?.playing ? zoom + (scale - zoom) * 0.08 : scale;
  scale = zoom;
  const vw = W / scale, vh = H / scale;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const s = solo ? localFrame(now) : room?.playing && levelIdx !== -1 ? sample(now) : null;
  if (isPad() && room.playing) drawPad(now, vw, vh); else if (s) drawWorld(s, now, vw, vh); else drawTitle(now, vw, vh);
  if (!$('look').hidden) portrait({ color: looks[lookWho][0], hat: looks[lookWho][1], beam: looks[lookWho][2] }, 150, 130, 96, $('lookView'), now);
  requestAnimationFrame(frame);
}
showUI();
frame();
window.started = true;
const openShared = () => {
  const code = /^#palya=(.+)$/.exec(location.hash)?.[1];
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (!room) workshop.receive(code);
};
openShared();
addEventListener('hashchange', openShared);
try { sessionStorage.removeItem('pislak-ujra'); } catch { /* nincs tárhely */ }
