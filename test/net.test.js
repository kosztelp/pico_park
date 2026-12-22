// Szobák szerver nélkül: a PeerJS helyén egy memóriában működő utánzat van.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const peers = new Map(), taken = new Set();
const later = (fn) => setTimeout(fn, 1);
class Dc extends EventEmitter {
  constructor(metadata) { super(); this.metadata = metadata; this.open = false; }
  send(d) { assert.ok(this.open); const o = this.other; later(() => { if (o.open) o.emit('data', d); }); }
  close() { for (const e of [this, this.other]) if (e.open) { later(() => { if (e.open) { e.open = false; e.emit('close'); } }); } }
}
let all = [];
globalThis.Peer = class extends EventEmitter {
  constructor(id) {
    super();
    if (typeof id !== 'string') id = `v${Math.random()}`;
    all.push(this);
    this.dcs = [];
    later(() => {
      if (peers.has(id) || taken.has(id)) return this.emit('error', { type: 'unavailable-id' });
      peers.set(this.id = id, this);
      this.emit('open', id);
    });
  }
  connect(id, { metadata }) {
    const a = new Dc(metadata), b = new Dc(metadata), to = peers.get(id);
    a.other = b; b.other = a;
    this.dcs.push(a);
    later(() => {
      if (!to) return this.emit('error', { type: 'peer-unavailable' });
      to.dcs.push(b);
      to.emit('connection', b);
      later(() => { a.open = b.open = true; b.emit('open'); a.emit('open'); });
    });
    return a;
  }
  destroy() { if (peers.get(this.id) === this) peers.delete(this.id); this.dcs.forEach((d) => d.close()); }
};
const { hostSocket, guestSocket } = await import('../public/net.js');

const wait = async (fn, what) => { for (let i = 0; i < 600; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(`nem történt meg: ${what}`); };
function client(s, first) {
  const c = { s, got: [], room: null, closed: null, say: (m) => s.send(JSON.stringify(m)) };
  s.onopen = () => c.say(first);
  s.onmessage = (e) => { const m = JSON.parse(e.data); c.got.push(m); if (m.t === 'room') c.room = m; };
  s.onclose = (e) => { c.closed = e; };
  return c;
}
const host = (code) => client(hostSocket(code), { t: 'create', name: 'Gazda' });
const guest = (code) => client(guestSocket(code), { t: 'join', code, name: 'Vendég' });

test('szoba a böngészőben: belépés, játék, visszalépés, búcsú', async () => {
  const h = host();
  const { code } = await wait(() => h.room, 'szoba');
  assert.match(code, /^[A-Z]{4}$/);
  assert.ok(h.room.host);
  const g = guest(code);
  await wait(() => g.room?.members.length === 2 && h.room.members.length === 2, 'belépés');
  assert.ok(!g.room.host);
  g.say({ t: 'start', level: 0 }); // vendég nem indíthat
  h.say({ t: 'start', level: 0 });
  await wait(() => g.got.filter((m) => m.t === 's').length > 5, 'pillanatképek');
  const x = () => g.got.findLast((m) => m.t === 's').p.find((p) => p[0] === g.room.mine[0])[1], from = x();
  g.say({ t: 'input', s: 0, b: 2 });
  await wait(() => x() > from + 20, 'a vendég mozog');
  // Ugyanaz a lap új kapcsolattal: a régi helyét veszi át, nem lesz harmadik játékos.
  const g2 = guest(code);
  await wait(() => g2.room && g.closed, 'visszalépés');
  await wait(() => h.room.members.length === 2, 'nincs kísértet');
  h.s.close();
  await wait(() => g2.got.some((m) => m.t === 'bye'), 'búcsú');
  await wait(() => g2.closed, 'lezárás');
});

test('a frissített házigazda ugyanazt a szobát nyitja meg, akkor is, ha a kód még foglalt', async () => {
  taken.add('pislak-szoba-QWER');
  const h = host('QWER');
  setTimeout(() => taken.clear(), 700);
  assert.equal((await wait(() => h.room, 'szoba')).code, 'QWER');
  h.s.close();
});

test('nem létező szobánál érthető hiba jön', async () => {
  const g = guest('ZZZZ');
  await wait(() => g.closed, 'hiba');
  assert.match(g.closed.text, /Nem találom/);
});

test('hibás és túl hosszú üzenet nem árt a szobának', async () => {
  const h = host();
  const { code } = await wait(() => h.room, 'szoba');
  const g = guest(code);
  await wait(() => g.room, 'belépés');
  g.s.send('nem json'); g.say({ t: '__proto__' }); g.say(null);
  g.s.send('x'.repeat(5000));
  await wait(() => g.closed && h.room.members.length === 1, 'kidobás');
  h.s.close();
});
test.after(() => all.forEach((p) => p.destroy()));
