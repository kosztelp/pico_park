// Egy kattintásos indító: frissítés + játék + megosztható Cloudflare-tunnel + böngésző.
// Windowson az Inditas.bat futtatja. Minden fájl a projekt mappáján belül marad.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const isWin = process.platform === 'win32';
const CF_FILE = path.join(ROOT, isWin ? 'cloudflared.exe' : 'cloudflared');
const CF_ASSET = {
  'win32-x64': 'cloudflared-windows-amd64.exe', 'win32-arm64': 'cloudflared-windows-amd64.exe',
  'linux-x64': 'cloudflared-linux-amd64', 'linux-arm64': 'cloudflared-linux-arm64',
}[`${process.platform}-${process.arch}`];

const children = [];
let stopping = false;
const log = (msg) => console.log(`[indító] ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  log('Leállítás…');
  for (const c of children) c.kill();
  setTimeout(() => process.exit(code), 500);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stopAll(0));

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', ...opts });
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} kilépési kód: ${code}`))));
  });
}

async function update() {
  if (!fs.existsSync('.git') || process.env.PISLAK_NO_UPDATE) return;
  log('Frissítés keresése…');
  try {
    await run('git', ['pull', '--ff-only', '--quiet'], { timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  } catch { log('Nem sikerült frissíteni, a meglévő változat indul.'); }
}

async function ensureDeps() {
  if (fs.existsSync(path.join('node_modules', 'ws'))) return;
  log('Függőségek telepítése (npm install)…');
  await run(isWin ? 'npm.cmd' : 'npm', ['install'], { shell: isWin });
}

async function ensureCloudflared() {
  if (fs.existsSync(CF_FILE)) return;
  if (!CF_ASSET) throw new Error(`ezen a rendszeren kézzel kell ide tenni a cloudflaredet: ${CF_FILE}`);
  log('cloudflared letöltése a projekt mappájába (csak első alkalommal)…');
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${CF_ASSET}`);
  if (!res.ok) throw new Error(`letöltési hiba: ${res.status}`);
  fs.writeFileSync(`${CF_FILE}.part`, Buffer.from(await res.arrayBuffer()));
  if (!isWin) fs.chmodSync(`${CF_FILE}.part`, 0o755);
  fs.renameSync(`${CF_FILE}.part`, CF_FILE); // félbeszakadt letöltés ne maradjon itt késznek látszva
}

async function freePort(port) {
  for (let p = port; p < port + 20; p++) {
    const free = await new Promise((resolve) => {
      const s = net.createServer().once('error', () => resolve(false));
      s.listen(p, () => s.close(() => resolve(true)));
    });
    if (free) return p;
  }
  throw new Error('nem találtam szabad portot');
}

function startTunnel(port) {
  return new Promise((resolve, reject) => {
    log('Tunnel indítása (ez 5-15 másodperc)…');
    const cf = spawn(CF_FILE, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(cf);
    let url = null, ready = false;
    const fail = (msg) => { clearTimeout(timer); cf.kill(); reject(new Error(msg)); };
    const timer = setTimeout(() => fail('a tunnel 60 másodperc alatt sem indult el'), 60000);
    const reader = () => {
      let buf = '';
      return (chunk) => {
        const lines = (buf + chunk).split(/\r?\n/);
        buf = lines.pop();
        for (const line of lines) {
          if (/\bERR\b/.test(line)) console.log(`[cloudflared] ${line}`);
          url ??= line.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
          if (url && !ready && /Registered tunnel connection/.test(line)) { ready = true; clearTimeout(timer); resolve(url); }
        }
      };
    };
    cf.stdout.on('data', reader());
    cf.stderr.on('data', reader());
    cf.on('error', (e) => fail(e.message));
    cf.on('exit', () => {
      if (stopping) return;
      if (ready) log('A tunnel leállt: a barátaid most nem érnek el. Indítsd újra a programot új linkért.');
      else fail('a cloudflared nem indult el');
    });
  });
}

function startApp(port, url) {
  const app = spawn(process.execPath, ['server.js'], { stdio: 'inherit', env: { ...process.env, PORT: port, PUBLIC_URL: url ?? '' } });
  children.push(app);
  app.on('exit', (code) => { if (!stopping) { log(`A játék leállt (kód: ${code}).`); stopAll(1); } });
}

async function reachable(url, ms) {
  for (const until = Date.now() + ms; Date.now() < until && !stopping;) {
    try { if ((await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(5000) })).ok) return true; } catch { /* még nem */ }
    await sleep(1000);
  }
  return false;
}

function openBrowser(url) {
  if (process.env.PISLAK_NO_BROWSER) return;
  const [cmd, args] = isWin ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

try {
  await update();
  await ensureDeps();
  const port = await freePort(Number(process.env.PORT) || 3000);
  let url = null;
  try {
    await ensureCloudflared();
    url = await startTunnel(port);
  } catch (e) { log(`Nincs megosztható link (${e.message}). Ezen a gépen ettől még lehet játszani.`); }
  startApp(port, url);
  const local = `http://localhost:${port}`;
  if (!(await reachable(local, 15000))) throw new Error('a játék nem indult el');
  const line = '='.repeat(64);
  console.log(`\n${line}\n  Te itt játszol:      ${local}\n${url ? `  Barátaidnak küldd:   ${url}\n` : ''}\n  Hagyd nyitva ezt az ablakot! Leállítás: Ctrl+C, vagy zárd be.\n${line}\n`);
  openBrowser(local);
  const live = url && await reachable(url, 90000);
  if (url && !stopping) log(live ? 'A megosztott link él, küldheted.' : 'A link innen még nem érhető el. Várj egy percet, vagy indítsd újra.');
} catch (e) {
  console.error(`\n[indító] HIBA: ${e.message}\n`);
  stopAll(1);
}
