// Teljes képernyő gépen és telefonon. Ahol a böngésző nem tudja (pl. iPhone), a főképernyőre tett játék indul így.
const doc = document, root = doc.documentElement;
const enter = root.requestFullscreen || root.webkitRequestFullscreen;
const leave = doc.exitFullscreen || doc.webkitExitFullscreen;
const can = !!enter && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? true);
export const isFull = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

const mode = (m) => matchMedia(`(display-mode: ${m})`).matches;
// Főképernyőről indítva már eleve nincs böngészősáv.
const already = mode('fullscreen') || (!can && (navigator.standalone || mode('standalone')));

export async function toggleFull() {
  try {
    if (isFull()) return void await leave.call(doc);
    await enter.call(root);
    await screen.orientation?.lock?.('landscape');
  } catch { /* gépen nincs mit elforgatni, vagy nem engedi a böngésző */ }
}

// Álló telefonon egy érintéssel teljes képernyő fekvő helyzetben, akkor is, ha a telefonon tiltva van az elforgatás.
export function turnButton(b) {
  b.hidden = already || !can || !screen.orientation?.lock;
  b.onclick = async () => {
    try {
      if (!isFull()) await enter.call(root);
      await screen.orientation.lock('landscape');
    } catch { /* marad a kézi elforgatás */ }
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
