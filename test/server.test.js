import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';

process.env.PORT = '0';
const { server, wss } = await import('../server.js');
if (!server.listening) await once(server, 'listening');
const port = server.address().port;

function client() {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const log = [];
  ws.on('message', (d) => log.push(JSON.parse(d)));
  return {
    ws, log,
    send: (m) => ws.send(JSON.stringify(m)),
    async until(f) {
      for (let i = 0; i < 300; i++) {
        const m = log.findLast(f);
        if (m) return m;
        await new Promise((r) => setTimeout(r, 10));
      }
      assert.fail('nem érkezett meg a várt üzenet');
    },
  };
}
test.after(() => { wss.clients.forEach((c) => c.terminate()); server.close(); });

test('szoba, indítás, mozgás, kilépés', async () => {
  const a = client(), b = client();
  await Promise.all([once(a.ws, 'open'), once(b.ws, 'open')]);
  a.send({ t: 'create', name: 'Anna' });
  const { code } = await a.until((m) => m.t === 'room');
  a.send({ t: 'start', level: 0 });
  await a.until((m) => m.t === 'error'); // egyedül nem indulhat
  b.send({ t: 'join', code: code.toLowerCase(), name: 'Béla' });
  await b.until((m) => m.t === 'room' && m.members.length === 2);
  b.send({ t: 'start', level: 0 }); // nem házigazda, nem történik semmi
  a.send({ t: 'start', level: 0 });
  const first = await b.until((m) => m.t === 's');
  b.send({ t: 'input', s: 0, b: 2 });
  await a.until((m) => m.t === 's' && m.p[1][1] > first.p[1][1] + 40);
  a.ws.close();
  await b.until((m) => m.t === 'room' && m.host && m.members.length === 1);
});

test('hibás üzenet és útvonal nem dönti le a szervert', async () => {
  const c = client();
  await once(c.ws, 'open');
  for (const m of ['{', 'null', '[]', '{"t":"constructor"}', '{"t":"input","b":"x"}', '{"t":"join","code":{}}']) c.ws.send(m);
  await c.until((m) => m.t === 'error');
  assert.equal((await fetch(`http://localhost:${port}/healthz`)).status, 200);
  assert.equal((await fetch(`http://localhost:${port}/..%2fserver.js`)).status, 404);
  assert.equal((await fetch(`http://localhost:${port}/shared/..%2f..%2fserver.js`)).status, 404);
});
