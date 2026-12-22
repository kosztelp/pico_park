// Szobák szerver nélkül: a játék a házigazda böngészőjében fut, a többiek WebRTC-n, közvetlenül hozzá kapcsolódnak.
// A két fél a PeerJS ingyenes, nyilvános párosítóján át talál egymásra. Kívülről mindkét oldal úgy viselkedik, mint egy WebSocket.
import { Conn, Room, clock, randomCode, receive } from './shared/room.js';
import { loadPeer, peerOptions } from './controllers.js';

const PREFIX = 'pislak-szoba-', BEAT = 3000, SILENT = 12000, MAX_CONNS = 12;
const VERSION = new URL(import.meta.url).searchParams.get('v') || ''; // eltérő verzióval más pályák futnának a két gépen
const newKey = () => Math.random().toString(36).slice(2, 14);
// A párosító csak ezzel a kulccsal adja vissza a kódot a frissített lapnak, amíg a régi kapcsolat foglalása él.
const token = (() => {
  const fresh = newKey();
  try { const t = sessionStorage.getItem('pislak-gazda-kulcs') || fresh; sessionStorage.setItem('pislak-gazda-kulcs', t); return t; } catch { return fresh; }
})();
const me = newKey(); // erről ismeri meg a házigazda, aki visszalép

// Jelzés másodpercenként sokszor, akkor is, ha a lap a háttérben van: a Worker óráját a böngésző nem lassítja le.
function ticker(fn) {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 8)'], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = fn;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch { const t = setInterval(fn, 8); return () => clearInterval(t); }
}
// Ha a telefon aludt, a kimaradt idő nem számít csendnek.
function watch(fn) {
  let last = Date.now();
  const t = setInterval(() => { const now = Date.now(), slept = now - last > BEAT * 2; last = now; fn(now, slept); }, BEAT);
  return () => clearInterval(t);
}

function socket() {
  return {
    p2p: true, readyState: 0, ends: [],
    onopen: null, onmessage: null, onclose: null,
    opened() { this.readyState = 1; this.onopen?.(); },
    // text: ezt lássa a játékos, ha nem sikerült
    ended(text) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.ends.forEach((f) => f());
      this.onclose?.({ text });
    },
    close() { this.ended(); },
  };
}

// code: ezt a szobát nyissa újra (a házigazda frissítette az oldalt); különben újat.
export function hostSocket(code = '') {
  const s = socket(), conns = new Set();
  let room = null, peer = null, tries = 0, wanted = code;
  const own = new Conn({
    get readyState() { return s.readyState; },
    send: (data) => queueMicrotask(() => { if (s.readyState === 1) s.onmessage?.({ data }); }),
    close() {},
  });
  const hub = { create: () => (room ??= new Room(wanted)), find: () => room };
  s.send = (data) => receive(hub, own, data);
  s.ends.push(() => {
    for (const c of conns) c.send('{"t":"bye"}');
    room = null;
    const p = peer;
    setTimeout(() => p?.destroy(), 400); // a búcsú még menjen ki
  });

  function welcome(dc) {
    if (conns.size >= MAX_CONNS) { dc.on('open', () => dc.close()); return; }
    const conn = new Conn({
      get readyState() { return dc.open ? 1 : 3; },
      get bufferedAmount() { return (dc.dataChannel?.bufferedAmount || 0) + (dc.bufferSize || 0) * 1000; },
      send: (data) => dc.send(data),
      close: () => dc.close(),
    });
    conn.key = String(dc.metadata?.key || '').slice(0, 20);
    conns.add(conn);
    const gone = () => { if (conns.delete(conn)) conn.gone(); };
    conn.drop = () => { gone(); dc.close(); };
    dc.on('open', () => {
      if (String(dc.metadata?.v ?? '') !== VERSION) {
        conn.send(JSON.stringify({ t: 'error', text: 'Nem ugyanaz a játék verziója nálatok. Mindketten frissítsétek az oldalt!' }));
        setTimeout(conn.drop, 400);
        return;
      }
      for (const old of conns) if (old !== conn && conn.key && old.key === conn.key) old.drop(); // ő lépett vissza
      dc.on('data', (data) => { if (typeof data === 'string' && conns.has(conn)) receive(hub, conn, data); });
    });
    dc.on('close', gone);
    dc.on('error', gone);
  }

  function listen(Peer) {
    if (s.readyState === 3) return;
    const id = wanted ||= randomCode(), p = peer = new Peer(PREFIX + id, { token, ...peerOptions() });
    const late = setTimeout(() => { if (s.readyState === 0) { p.destroy(); s.ended('Nem érem el a párosító szolgáltatást. Van internet? Próbáld újra.'); } }, 15000);
    p.on('open', () => {
      clearTimeout(late);
      if (s.readyState) return; // csak a párosítóhoz tért vissza
      const run = clock(() => room?.step());
      s.ends.push(ticker(run), watch((now, slept) => {
        for (const c of conns) {
          if (slept) c.seen = now;
          if (now - c.seen > SILENT) c.drop(); else c.send('{"t":"hb"}');
        }
      }));
      s.opened();
    });
    p.on('connection', welcome);
    // A párosító kiesése a futó játékot nem bántja, csak új belépő nem találna ide: visszatérünk hozzá.
    p.on('disconnected', () => { setTimeout(() => { if (p === peer && s.readyState === 1 && p.disconnected && !p.destroyed) p.reconnect(); }, 2000); });
    p.on('error', (e) => {
      if (s.readyState) return;
      clearTimeout(late);
      p.destroy();
      if (e.type === 'unavailable-id' && ++tries < 8) {
        if (!code) wanted = '';
        setTimeout(() => listen(Peer), code ? 1500 : 0); // frissítés után a régi foglalás pár mp-ig még élhet
      } else s.ended(e.type === 'unavailable-id' ? 'Ez a szoba már nyitva van egy másik lapon.' : 'Nem érem el a párosító szolgáltatást. Van internet? Próbáld újra.');
    });
  }
  loadPeer().then(listen, () => s.ended('Nem sikerült betölteni a kapcsolódáshoz szükséges fájlt. Frissítsd az oldalt!'));
  return s;
}

export function guestSocket(code, key = me) {
  const s = socket();
  let dc = null, seen = 0;
  s.send = (data) => { if (dc?.open) dc.send(data); };
  loadPeer().then((Peer) => {
    if (s.readyState === 3) return;
    const p = new Peer(peerOptions());
    let found = false;
    const late = setTimeout(() => s.ended(found
      ? 'Nem sikerült összekapcsolódni a házigazdával. Lehet, hogy az egyik hálózat tiltja: próbáljátok másik Wi-Firől vagy mobilnetről.'
      : 'Nem érem el a párosító szolgáltatást. Van internet? Próbáld újra.'), 15000);
    s.ends.push(() => { clearTimeout(late); setTimeout(() => p.destroy(), 200); });
    p.on('error', (e) => {
      if (s.readyState) return; // élő játéknál a párosító hibája nem számít
      s.ended(e.type === 'peer-unavailable' ? 'Nem találom ezt a szobát. Ellenőrizd a kódot, és hogy a házigazdánál nyitva van-e a játék.' : 'Nem érem el a párosító szolgáltatást. Van internet? Próbáld újra.');
    });
    p.on('open', () => {
      if (dc || s.readyState === 3) return;
      found = true;
      dc = p.connect(PREFIX + code, { metadata: { key, v: VERSION }, reliable: true, serialization: 'raw' });
      dc.on('open', () => {
        clearTimeout(late);
        seen = Date.now();
        s.ends.push(watch((now, slept) => {
          if (slept) seen = now;
          if (now - seen > SILENT) s.ended(); else s.send('{"t":"hb"}');
        }));
        s.opened();
      });
      dc.on('data', (data) => { seen = Date.now(); if (typeof data === 'string' && s.readyState === 1) s.onmessage?.({ data }); });
      dc.on('close', () => s.ended());
    });
  }, () => s.ended('Nem sikerült betölteni a kapcsolódáshoz szükséges fájlt. Frissítsd az oldalt!'));
  return s;
}
