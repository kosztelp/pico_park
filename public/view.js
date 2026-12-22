// Teljes képernyő gépen és telefonon. Ahol a böngésző nem tudja (pl. iPhone), a főképernyőre tett játék indul így.
const doc = document, root = doc.documentElement;
const enter = root.requestFullscreen || root.webkitRequestFullscreen;
const leave = doc.exitFullscreen || doc.webkitExitFullscreen;
const can = !!enter && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true);
export const isFull = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

const mode = (m) => matchMedia(`(display-mode: ${m})`).matches;
// Főképernyőről indítva már eleve nincs böngészősáv.
const already = mode('fullscreen') || (!can && (navigator.standalone || mode('standalone')));

// ---------- véletlen nagyítás ----------
// Az iPhone nem veszi figyelembe a viewport tiltását, ezért a kétujjas mozdulatot magunk fogjuk le.
// Ha valahogy mégis nagyítva van a lap, mindent elengedünk, hogy bárhol vissza lehessen csippenteni.
const CONTROLS = '.stick,#jump,#touch button,#mid button,#emotes button,#rotate';
const zoomed = () => (visualViewport?.scale || 1) > 1.01;
const block = (e) => { if (e.cancelable && !zoomed()) e.preventDefault(); };
for (const ev of ['gesturestart', 'gesturechange']) doc.addEventListener(ev, block, { passive: false });
doc.addEventListener('touchmove', (e) => { if (e.touches.length > 1) block(e); }, { passive: false });
// A játék gombjai pointer-eseményekkel élnek, ott már az érintés kezdetét is lefoghatjuk. (A többi gombnak kell a kattintás.)
doc.addEventListener('touchstart', (e) => { if (e.target.closest?.(CONTROLS) && !e.target.closest('#turn')) block(e); }, { passive: false });
const viewport = doc.querySelector('meta[name=viewport]');
let unzoom = null;
function checkZoom() {
  const on = zoomed();
  root.classList.toggle('zoomed', on);
  if (on) { // a beállítás újraírására a böngésző visszaállhat az eredeti méretre
    const want = viewport.content;
    viewport.content = want.replace('initial-scale=1,', 'initial-scale=1,minimum-scale=1,');
    setTimeout(() => { viewport.content = want; }, 60);
  }
}
visualViewport?.addEventListener('resize', () => { clearTimeout(unzoom); unzoom = setTimeout(checkZoom, 250); });

// iPhone: a böngészősáv csak a főképernyőre tett játékból tűnik el. code: amit az ikonról indítva be kell írni.
export function installHelp(code = '') {
  doc.getElementById('install')?.remove();
  const box = doc.createElement('div'), card = doc.createElement('div');
  box.id = 'install';
  box.role = 'dialog';
  box.ariaLabel = 'Teljes képernyő iPhone-on';
  card.innerHTML = `<h2>Teljes képernyő</h2><p>Az iPhone a böngészőben ezt nem engedi, a főképernyőről indítva viszont nincs böngészősáv. Egyszer kell beállítani:</p>
    <ol><li>Safariban nyomd meg a <b>Megosztás</b> gombot (lehet, hogy a <b>•••</b> mögött van).</li><li>Válaszd a <b>Főképernyőhöz adás</b> pontot.</li><li>Indítsd a <b>Pislák</b> ikont, és ott nyomd meg a <b>Kontroller</b> gombot.</li><li>Írd be a kódot<span></span>.</li></ol>`;
  if (code) card.querySelector('span').append(': ', Object.assign(doc.createElement('b'), { className: 'code', textContent: code.toUpperCase() }));
  else card.querySelector('span').textContent = ', amit a gép képernyőjén látsz';
  const ok = Object.assign(doc.createElement('button'), { type: 'button', className: 'primary', textContent: 'Értem' });
  ok.onclick = () => box.remove();
  card.append(ok);
  box.append(card);
  doc.body.append(box);
  ok.focus({ preventScroll: true });
}
export const installed = already;

export async function toggleFull() {
  try {
    if (isFull()) return void await leave.call(doc);
    await enter.call(root);
    await screen.orientation?.lock?.('landscape');
  } catch { /* gépen nincs mit elforgatni, vagy nem engedi a böngésző */ }
}

// Ahol a böngésző nem fordítható el (iPhone), a játék maga rajzolja magát 90 fokkal elfordítva.
// Csak álló képernyőn él: ha a telefon mégis átfordul, magától kikapcsol.
const upright = matchMedia('(pointer: coarse) and (orientation: portrait)');
const KEY = 'pislak-elforgatva';
let wish = false;
try { wish = localStorage.getItem(KEY) === '1'; } catch { /* privát mód */ }
export const turned = () => root.classList.contains('turned');
export const updateTurn = (active = true) => root.classList.toggle('turned', wish && active && upright.matches);
export const mustTurn = () => upright.matches && !turned();
// Érintés helye és elem doboza a játék saját (elfordított) irányai szerint.
export const pointOf = (e) => (turned() ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
export function boxOf(el) {
  const { x, y, width, height } = el.getBoundingClientRect();
  return turned() ? { x: y, y: innerWidth - x - width, width: height, height: width } : { x, y, width, height };
}

// Álló telefonon egy érintéssel fekvő kép, akkor is, ha a telefonon tiltva van az elforgatás.
export function turnButton(b) {
  const lockable = !already && can && screen.orientation?.lock;
  if (!lockable) b.textContent = 'Játék elforgatva';
  b.onclick = async () => {
    try {
      if (!lockable) throw 0;
      if (!isFull()) await enter.call(root);
      await screen.orientation.lock('landscape');
    } catch {
      wish = true;
      try { localStorage.setItem(KEY, '1'); } catch { /* privát mód */ }
      updateTurn();
    }
  };
}

// help: mit tegyünk, ha a böngésző nem tudja; nélküle ilyenkor a gomb sem látszik.
export function fullButtons(buttons, help) {
  const show = () => {
    const text = isFull() ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő';
    for (const b of buttons) {
      b.hidden = already || (!can && !help);
      b.classList.toggle('isFull', isFull());
      if (b.querySelector('svg')) { b.setAttribute('aria-label', text); b.title = text; } else b.textContent = text;
    }
  };
  for (const b of buttons) b.addEventListener('click', () => (can ? toggleFull() : help()));
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) doc.addEventListener(ev, show);
  show();
}
