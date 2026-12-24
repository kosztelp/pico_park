// Telefonok és USB/Bluetooth-kontrollerek. A telefon WebRTC-n, közvetlenül küldi a gombokat;
// a két fél a PeerJS ingyenes, nyilvános párosító szolgáltatásán át talál egymásra.
import { LEFT, RIGHT, JUMP } from './shared/sim.js';

export const PREFIX = 'pislak-';
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789', MAX_PHONES = 4, CODE = 5, SILENT_MS = 3500;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(CODE)), (b) => ABC[b % ABC.length]).join('');
export const isCode = (v) => new RegExp(`^[${ABC}]{${CODE}}$`).test(v);
// A gép kódja megmarad, hogy a telefon máskor is ugyanazzal léphessen be. A kulcs bizonyítja a párosítónak, hogy a miénk.
const memory = (k, v) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) || ''; } catch { return v || ''; } };
const keep = (id) => memory('pislak-gepkod', id);
const kept = () => { const id = memory('pislak-gepkod'); return isCode(id) ? id : ''; };
const token = memory('pislak-gepkulcs') || memory('pislak-gepkulcs', newId() + newId() + newId());

let loading;
export const loadPeer = () => globalThis.Peer ? Promise.resolve(globalThis.Peer) : loading ??= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = new URL('./vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => resolve(globalThis.Peer);
  s.onerror = () => { loading = undefined; reject(new Error('nem tölthető be')); };
  document.head.append(s);
});
export const peerOptions = () => globalThis.PISLAK_PEER || {}; // teszthez saját párosító szerver adható meg

let peer = null, label = '', count = 0;
export const controllers = {
  id: '', state: 'off', devices: [], on: {},

  bits(slot) { return this.devices.reduce((a, d) => (d.slot === slot ? a | d.bits : a), 0); },

  add(d) {
    // Az első kontroller az 1. játékosé, a következő a 2.-é.
    const used = this.devices.map((o) => o.slot);
    d.slot ??= used.includes(0) && !used.includes(1) ? 1 : 0;
    this.devices.push(d);
    this.on.change?.(`Csatlakozott: ${d.name} (${d.slot + 1}. játékos)`);
  },
  remove(d) {
    if (!this.devices.includes(d)) return;
    this.devices = this.devices.filter((o) => o !== d);
    this.on.input?.();
    this.on.change?.(`Lecsatlakozott: ${d.name}`);
  },
  assign(d, slot) {
    d.slot = slot;
    this.tell(d);
    this.on.input?.();
    this.on.change?.();
  },
  press(d, bits) { if (d.bits !== bits) { d.bits = bits; this.on.input?.(); } },
  tell(d) { if (d.phone && d.conn.open) d.conn.send({ slot: d.slot, label }); },
  setLabel(text) { label = text; this.devices.forEach((d) => this.tell(d)); },

  // Elérhetővé válik a telefonoknak.
  async open() {
    if (peer) return;
    peer = {}; // foglalt, amíg betölt
    this.set('wait');
    try {
      const Peer = await loadPeer();
      this.id = kept() || newId();
      this.listen(new Peer(PREFIX + this.id, { token, ...peerOptions() }));
    } catch { this.retry(); }
  },
  set(state) { this.state = state; this.on.change?.(); },
  retry() {
    peer?.destroy?.();
    peer = null;
    this.set('error');
    setTimeout(() => { if (!peer) this.open(); }, 5000);
  },
  listen(p) {
    peer = p;
    p.on('open', () => { keep(this.id); this.set('ready'); });
    p.on('connection', (conn) => this.phone(conn));
    p.on('disconnected', () => { if (p === peer && !p.destroyed) setTimeout(() => { if (p === peer && p.disconnected && !p.destroyed) p.reconnect(); }, 2000); });
    p.on('error', (e) => {
      if (p !== peer) return;
      if (e.type === 'unavailable-id' || e.type === 'invalid-id') { keep(''); this.retry(); return; }
      // Egy telefon hibája vagy a párosító kiesése a már élő kapcsolatokat nem bántja.
      if (this.state !== 'ready') this.retry();
    });
  },
  phone(conn) {
    let d = null;
    conn.on('open', () => {
      if (this.devices.filter((o) => o.phone).length >= MAX_PHONES) { conn.close(); return; }
      const key = String(conn.metadata?.key || '').slice(0, 20);
      const old = this.devices.find((o) => o.phone && key && o.key === key); // ugyanaz a telefon tért vissza
      if (old) { this.devices = this.devices.filter((o) => o !== old); old.conn.close(); }
      d = { phone: true, key, name: old?.name || `${++count}. telefon`, slot: old?.slot, bits: 0, conn, seen: Date.now() };
      this.add(d);
      this.tell(d);
    });
    conn.on('data', (m) => {
      if (!d || !m || typeof m !== 'object') return;
      d.seen = Date.now();
      if (Number.isInteger(m.b)) this.press(d, m.b & 7);
      if (m.a === 'flare' || m.a === 'respawn' || m.a === 'pause' || m.a === 'emote') this.on.action?.(m.a, d.slot, m.e);
      if (m.slot === 0 || m.slot === 1) this.assign(d, m.slot);
    });
    const gone = () => { if (d) this.remove(d); };
    conn.on('close', gone);
    conn.on('error', gone);
  },

  // Képkockánként: kontrollerek beolvasása, elnémult telefonok kezelése.
  poll() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p?.connected) : [];
    for (const d of this.devices) {
      if (d.phone && Date.now() - d.seen > SILENT_MS) this.press(d, 0); // ne ragadjon be a gomb
      if (d.phone && Date.now() - d.seen > 20000) { d.conn.close(); this.remove(d); }
      if (!d.phone && !pads.some((p) => p.index === d.index)) this.remove(d);
    }
    for (const p of pads) {
      const on = (i) => !!p.buttons[i]?.pressed, x = p.axes[0] || 0;
      let d = this.devices.find((o) => !o.phone && o.index === p.index);
      if (!d) { d = { index: p.index, name: `${p.index + 1}. kontroller`, bits: 0, was: {} }; this.add(d); }
      const left = x < -0.4 || on(14), right = x > 0.4 || on(15);
      // Menüben a kontroller a gombok között lép.
      const y = p.axes[1] || 0, menu = this.on.inMenu?.();
      for (const [name, now] of [['ArrowLeft', left], ['ArrowRight', right], ['ArrowUp', y < -0.5 || on(12)], ['ArrowDown', y > 0.5 || on(13)], ['ok', on(0)], ['back', on(1)]]) {
        if (menu && now && !d.was[`m${name}`]) this.on.menu?.(name);
        d.was[`m${name}`] = now;
      }
      this.press(d, (left && !right ? LEFT : 0) | (right && !left ? RIGHT : 0) | (on(0) || on(1) ? JUMP : 0));
      for (const [name, now] of [['flare', on(2) || on(3)], ['respawn', on(8)], ['pause', on(9)], ['emote1', on(4)], ['emote4', on(5)]]) {
        if (now && !d.was[name]) this.on.action?.(name.replace(/\d/, ''), d.slot, +name.slice(5) || undefined);
        d.was[name] = now;
      }
    }
  },
};
