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

const wait = async (fn, what) => { for (let i = 0; i < 2400; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); } assert.fail(`nem történt meg: ${what}`); };
function client(s, first) {
  const c = { s, got: [], room: null, closed: null, say: (m) => s.send(JSON.stringify(m)) };
  s.onopen = () => c.say(first);
  s.onmessage = (e) => { const m = JSON.parse(e.data); c.got.push(m); if (m.t === 'room') c.room = m; };
  s.onclose = (e) => { c.closed = e; };
  return c;
}
const host = (code, more) => client(hostSocket(code), { t: 'create', name: 'Gazda', ...more });
const guest = (code, more) => client(guestSocket(code, more?.key), { t: 'join', code, name: 'Vendég', ...more });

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

test('nézők és külön kontrollerek: két gép, két telefon, két figura', async () => {
  const h = host('', { role: 'view' });
  const { code } = await wait(() => h.room, 'szoba');
  assert.ok(h.room.host && !h.room.mine.length && h.room.viewers[0].me);
  const v = guest(code, { role: 'view', key: 'v' });
  await wait(() => v.room, 'másik néző');
  h.say({ t: 'start', level: 0 });
  await wait(() => h.got.some((m) => m.t === 'error'), 'játékos nélkül nem indul');
  const a = guest(code, { role: 'pad', pair: 'gep1', name: 'A', key: 'a' });
  await wait(() => a.room, 'telefon');
  // A nézőként belépettnek nem jár figura, a telefonnak igen; a pár neve megtisztítva jut el mindenkihez.
  const b = guest(code, { role: 'play', name: 'B', key: 'b' });
  await wait(() => b.room, 'játékos');
  b.say({ t: 'second', name: 'B2' });
  await wait(() => h.room.members.length === 3, 'második figura');
  b.say({ t: 'role', role: 'pad', pair: '<b>' });
  await wait(() => h.room.members.length === 2 && h.room.members[1].pad, 'szerepcsere');
  assert.deepEqual(h.room.members.map((m) => m.pair), ['gep1', '']);
  h.say({ t: 'start', level: 0 });
  await wait(() => v.got.some((m) => m.t === 's'), 'a néző is kap képet');
  assert.equal(v.got.findLast((m) => m.t === 's').p.length, 2);
  // Szünet: bármelyik játékos megállíthatja, a néző nem; bármelyikük folytathatja.
  v.say({ t: 'pause', on: true });
  a.say({ t: 'pause', on: true });
  await wait(() => b.room.paused === 'A', 'szünet');
  const stopped = b.got.findLast((m) => m.t === 's').tm;
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(b.got.findLast((m) => m.t === 's').tm, stopped);
  a.say({ t: 'respawn', s: 0 }); // szünetben nem számít bukásnak
  b.say({ t: 'pause', on: false });
  await wait(() => !a.room.paused && b.got.findLast((m) => m.t === 's').tm > stopped, 'folytatás');
  assert.equal(b.got.findLast((m) => m.t === 's').fa, 0);
  v.say({ t: 'role', role: 'play' }); // játék közben nem lehet cserélni
  const time = () => h.got.findLast((m) => m.t === 's').tm, before = time();
  v.s.close();
  await wait(() => h.room.viewers.length === 1, 'a néző elment');
  assert.ok(h.room.playing && h.room.members.length === 2 && time() >= before);
  a.s.close(); b.s.close();
  await wait(() => !h.room.playing && !h.room.members.length, 'játékos nélkül vissza a lobbiba');
  h.say({ t: 'role', role: 'play' });
  await wait(() => h.room.mine.length === 1, 'a házigazda beszáll');
  h.s.close();
});

test('egymás ellen: körök, lökés, emote, kinézet, kilépés', async () => {
  const h = host('', { look: [6, 4, 2] });
  const { code } = await wait(() => h.room, 'szoba');
  const a = guest(code, { key: 'a', look: [6, 99, 'x'] }), b = guest(code, { key: 'b', look: [7, 1, 0] });
  await wait(() => h.room.members.length === 3 && a.room && b.room, 'belépés');
  assert.deepEqual(h.room.members.map((m) => m.color).sort(), [0, 6, 7], 'foglalt szín helyett szabadot kap');
  assert.equal(a.room.members.find((m) => m.id === a.room.mine[0]).hat, 0);
  a.say({ t: 'look', s: 0, look: [6, 3, 1] });
  await wait(() => h.room.members.some((m) => m.hat === 3 && m.beam === 1 && m.color === 0), 'átöltözés');
  a.say({ t: 'start', versus: 'lopas' }); // vendég nem indíthat
  h.say({ t: 'start', versus: 'nincs' });
  h.say({ t: 'start', versus: 'lopas' });
  await wait(() => a.room.playing && a.room.versus?.game === 'lopas', 'indulás');
  const last = (c) => c.got.findLast((m) => m.t === 's');
  await wait(() => last(a)?.vs.cd === 0, 'visszaszámlálás');
  assert.equal(last(a).n, -101);
  a.say({ t: 'emote', s: 0, e: 4 }); a.say({ t: 'emote', s: 0, e: 5 }); a.say({ t: 'emote', s: 0, e: 77 });
  await wait(() => h.got.some((m) => m.t === 'emote'), 'emote');
  h.say({ t: 'flare', s: 0 }); h.say({ t: 'flare', s: 0 });
  await wait(() => b.got.some((m) => m.t === 'flare'), 'lökés');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(h.got.filter((m) => m.t === 'emote').length, 1, 'a sűrű és a hibás emote nem megy tovább');
  assert.equal(b.got.filter((m) => m.t === 'flare').length, 1);
  h.say({ t: 'restart' });
  b.s.close();
  await wait(() => h.room.members.length === 2 && last(h).vs.sc.length === 2, 'hárman voltak, ketten maradtak');
  assert.ok(h.room.playing);
  a.s.close();
  await wait(() => !h.room.playing && !h.room.versus, 'egyedül vissza a lobbiba');
  h.s.close();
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
