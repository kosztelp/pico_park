// Cloudflare Workers belépési pont. Minden szoba egy saját Durable Objectben fut.
import { DurableObject } from 'cloudflare:workers';
import { Room, Conn, receive, clock, randomCode } from './room.js';

const SILENT_MS = 45000; // ennyi csend után halottnak vesszük a kapcsolatot

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/healthz') return new Response('ok');
    if (url.pathname !== '/ws') return new Response('Nincs ilyen oldal.', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket kell.', { status: 426 });
    const wanted = (url.searchParams.get('szoba') || '').toUpperCase();
    if (wanted && !/^[A-Z]{4}$/.test(wanted)) return new Response('Hibás szobakód.', { status: 400 });
    for (let i = 0; i < 5; i++) {
      const code = wanted || randomCode();
      const target = new URL(`/ws?szoba=${code}${wanted ? '' : '&uj=1'}`, url);
      const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(target, request));
      if (wanted || res.status !== 409) return res; // 409: ez a kód már foglalt
    }
    return new Response('Most nem sikerült szobát nyitni.', { status: 503 });
  },
};

export class GameRoom extends DurableObject {
  conns = new Set();
  room = null;
  loop = null;

  fetch(request) {
    const params = new URL(request.url).searchParams, code = params.get('szoba');
    if (params.has('uj') && this.conns.size) return new Response('Foglalt', { status: 409 });
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const conn = new Conn(server);
    this.conns.add(conn);
    const hub = {
      create: () => (this.room ? null : (this.room = new Room(code, () => { this.room = null; }))),
      find: () => this.room,
    };
    const gone = () => { conn.gone(); this.conns.delete(conn); this.tidy(); };
    server.addEventListener('message', (e) => { if (typeof e.data === 'string') receive(hub, conn, e.data); });
    server.addEventListener('close', () => { try { server.close(); } catch { /* már zárva */ } gone(); });
    server.addEventListener('error', gone);
    if (!this.loop) {
      const run = clock(() => this.room?.step());
      this.loop = setInterval(() => { run(); this.sweep(); }, 8);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  sweep() {
    const now = Date.now();
    for (const c of this.conns) if (now - c.seen > SILENT_MS) { c.close(); this.conns.delete(c); }
    this.tidy();
  }

  // Üres szobánál leáll az óra, hogy ne fogyassza a keretet.
  tidy() {
    if (!this.conns.size && this.loop) { clearInterval(this.loop); this.loop = null; }
  }
}
