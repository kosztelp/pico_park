// Balra–jobbra irányító érintőképernyőre: kör alakú joystick vagy két nyíl.
import { LEFT, RIGHT } from './shared/sim.js';
import { boxOf, pointOf } from './view.js';

const KEY = 'pislak-iranyito', DEAD = 0.2; // holtsáv a sugár arányában
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

// el: .stick elem; onDir(0 | LEFT | RIGHT); float: a kör oda ugrik, ahová az ujj leér (nagy felületen, vakon is jó)
// toggle: gomb, ami vált a kör és a nyilak között
export function stick(el, onDir, { float = false, toggle } = {}) {
  el.innerHTML = `<span data-k="${LEFT}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-8 7 8 7z"/></svg></span>
    <span data-k="${RIGHT}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l8 7-8 7z"/></svg></span><i class="base"><i class="knob"></i></i>`;
  const base = el.querySelector('.base'), knob = el.querySelector('.knob');
  let id = null, cx = 0, cy = 0, dir = 0, arrows = read() === 'nyil';

  const show = () => {
    el.classList.toggle('arrows', arrows);
    if (toggle) toggle.textContent = arrows ? 'Joystick' : 'Nyilak';
  };
  const set = (d) => {
    if (d === dir) return;
    dir = d;
    el.querySelectorAll('span').forEach((s) => s.classList.toggle('on', +s.dataset.k === d));
    base.classList.toggle('on', d !== 0);
    onDir(d);
  };
  function move(e) {
    if (e.pointerId !== id) return;
    const box = boxOf(el), p = pointOf(e);
    if (arrows) { set(p.x < box.x + box.width / 2 ? LEFT : RIGHT); return; }
    const r = base.offsetWidth / 2;
    let dx = p.x - cx, dy = p.y - cy;
    if (float && Math.abs(dx) > r) { cx += dx - Math.sign(dx) * r; dx = Math.sign(dx) * r; } // a kör követi az ujjat, így gyors a visszafordulás
    const k = Math.min(1, r / (Math.hypot(dx, dy) || 1));
    base.style.translate = `${cx - box.x - box.width / 2}px ${cy - box.y - box.height / 2}px`;
    knob.style.translate = `${dx * k}px ${dy * k}px`;
    set(dx > r * DEAD ? RIGHT : dx < -r * DEAD ? LEFT : 0);
  }
  function up(e) {
    if (e.pointerId !== id) return;
    id = null;
    base.style.translate = knob.style.translate = '';
    set(0);
  }
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (id !== null) return;
    id = e.pointerId;
    el.setPointerCapture(id);
    const box = boxOf(el), p = pointOf(e);
    cx = float ? p.x : box.x + box.width / 2;
    cy = float ? p.y : box.y + box.height / 2;
    move(e);
  });
  el.addEventListener('pointermove', move);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
  toggle?.addEventListener('click', () => {
    arrows = !arrows;
    try { localStorage.setItem(KEY, arrows ? 'nyil' : 'kor'); } catch { /* privát mód */ }
    show();
    toggle.blur();
  });
  show();
}
