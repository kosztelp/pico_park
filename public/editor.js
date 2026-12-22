// Pályaszerkesztő. A rajzolást és a játékot a client.js adja (env), itt a felület és a szerkesztés van.
import { World, T } from './shared/sim.js';
import { SoloWorld } from './shared/solo.js';
import {
  MAX_CHAPTERS, ROWS, THEME_LIST, TILES, TOP, TRICKS, cleanHint, cleanName, decode, emptyChapter, encode, idOf, margin, pieces, put, resize, toLevel, usable,
} from './shared/custom.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function editor(env) {
  let list = []; // kódok, a legújabb elöl
  try { list = (JSON.parse(env.store.get('pislak-palyak')) || []).filter((c) => decode(c)); } catch { /* üres */ }
  let level = null, slot = -1, at = 0, tool = 'a', shot = null, undo = [], redo = [], cam = null, near = false, incoming = null;
  // A pálya mentése sikerült-e: a tárhely lehet letiltva vagy tele.
  const saveList = () => {
    env.store.set('pislak-palyak', JSON.stringify(list));
    if (env.store.get('pislak-palyak') !== JSON.stringify(list)) env.toast('Nem tudtam elmenteni a pályát ebben a böngészőben. Oszd meg a linkjét, hogy ne vesszen el!', 8000);
  };

  // ---------- műhely: a pályák listája ----------
  function openShop() {
    $('shop').hidden = false;
    env.showUI();
    $('shopGift').hidden = !incoming;
    if (incoming) {
      $('giftName').textContent = incoming.name;
      $('giftInfo').textContent = describe(incoming);
    }
    $('shopList').replaceChildren(...list.map((code, i) => {
      const l = decode(code), done = env.results.stars[idOf(l)] || 0;
      const button = (text, fn, cls = '') => el('button', { type: 'button', className: cls, textContent: text, onclick: fn });
      return el('li', {}, el('div', {}, el('strong', { textContent: l.name }), env.starRow(done)), el('small', { textContent: describe(l) }),
        el('div', { className: 'row' }, button('Játék', () => play(l, 'shop')), button('Szerkesztés', () => edit(i)), button('Megosztás', () => share(l)),
          button('Törlés', (e) => { // két kattintás kell hozzá
            if (e.target.dataset.sure) { list.splice(i, 1); saveList(); openShop(); return; }
            e.target.dataset.sure = 1; e.target.textContent = 'Biztosan?';
            setTimeout(() => { delete e.target.dataset.sure; e.target.textContent = 'Törlés'; }, 3000);
          }, 'quiet')));
    }));
    $('shopEmpty').hidden = list.length > 0;
  }
  const describe = (l) => `${l.mode === 'duo' ? 'Kettőben' : 'Egyedül'}, ${l.chapters.length} fejezet${l.time ? `, célidő ${env.clockText(l.time, true)}` : ', még senki nem játszotta végig'}`;

  function create(mode) {
    const c = emptyChapter(24);
    for (const x of [9, 10, 11]) put(c, x, ROWS - 1, ' '); // egy gödör és egy parázs indulásnak
    put(c, 10, ROWS - 4, 'e');
    list.unshift(encode({ name: 'Új pálya', mode, theme: 'alkony', time: 0, chapters: [c] }));
    saveList();
    edit(0);
  }
  const play = (l, back, section = 0) => { env.audio(); $('shop').hidden = true; env.play(l, back, section); };

  async function share(l) {
    const link = `${env.base()}#palya=${encode(l)}`;
    const note = l.time ? 'Kimásoltam a linket. Aki megnyitja, a te idődet próbálja megverni.' : 'Kimásoltam a linket. Ezt a pályát még nem játszottad végig: próbáld ki, hogy tényleg teljesíthető-e!';
    if (env.coarse() && navigator.share) {
      try { await navigator.share({ title: `Pislák: ${l.name}`, url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(link); env.toast(note, 7000); } catch { prompt('Másold ki a linket:', link); }
  }

  // Megosztott link megnyitása.
  function receive(code) {
    incoming = decode(code);
    if (!incoming) { env.toast('Ez a pályalink hibás vagy csonka. Kérd el újra!', 8000); return; }
    openShop();
  }

  // ---------- szerkesztő ----------
  const chapter = () => level.chapters[at];
  function edit(i, section = 0) {
    slot = i;
    level = decode(list[i]);
    at = Math.min(section, level.chapters.length - 1);
    undo = []; redo = []; cam = null;
    $('shop').hidden = true;
    $('edit').hidden = false;
    $('edSettings').hidden = true;
    env.showUI();
    refresh();
  }
  // Minden változás után: mentés, új előnézet. A célidő csak a változatlan pályára igaz.
  let saveTimer;
  function changed(timeToo = true) {
    if (timeToo) level.time = 0;
    list[slot] = encode(level);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveList, 300);
    refresh(false);
  }
  const remember = () => { undo.push(encode(level)); if (undo.length > 100) undo.shift(); redo = []; };
  function step(from, to) {
    if (!from.length) return;
    to.push(encode(level));
    level = decode(from.pop());
    at = Math.min(at, level.chapters.length - 1);
    changed();
    refresh();
  }

  function refresh(controls = true) {
    const def = toLevel({ ...level, chapters: [chapter()] });
    const world = level.mode === 'duo' ? new World(def, [1, 2]) : new SoloWorld(def);
    shot = { def, snap: world.snapshot(), size: level.mode === 'duo' ? 2 : 1 };
    $('edUndo').disabled = !undo.length;
    $('edRedo').disabled = !redo.length;
    if (!controls) return;
    if (document.activeElement !== $('edName')) $('edName').value = level.name;
    $('edTabs').replaceChildren(...level.chapters.map((_, i) => el('button', {
      type: 'button', textContent: i + 1, ariaLabel: `${i + 1}. fejezet`, ariaPressed: String(i === at), onclick: () => { at = i; cam = null; refresh(); },
    })), ...(level.chapters.length < MAX_CHAPTERS ? [el('button', {
      type: 'button', textContent: '+', ariaLabel: 'Új fejezet', onclick: () => { remember(); level.chapters.splice(++at, 0, emptyChapter(24)); cam = null; changed(); refresh(); },
    })] : []));
    const c = chapter();
    $('edTheme').value = level.theme;
    $('edTrick').replaceChildren(...TRICKS.filter((t) => t[2].includes(level.mode)).map(([k, name]) => new Option(name, k)));
    $('edTrick').value = c.trick;
    $('edHint').value = c.hint;
    $('edDark').checked = c.dark; $('edChase').checked = c.chase; $('edLow').checked = c.low;
    $('edWidth').textContent = c.rows[0].length;
    $('edDrop').disabled = level.chapters.length < 2;
    palette();
  }

  const icons = new Map();
  // A gombok képe a játék saját rajza egy apró pályáról.
  function icon(tile) {
    const key = `${tile}|${level.theme}|${level.mode}`;
    if (!icons.has(key)) {
      const c = emptyChapter(12);
      const cells = { v: [[4, 11]], C: [[3, 10], [4, 10], [5, 10]], D: [[3, 10], [4, 10], [5, 10]], Q: [[2, 11], [3, 11], [4, 11], [5, 11], [6, 11]], I: [[4, 11], [9, 11]], K: [[4, 11], [9, 11]], j: [[3, 10], [4, 10], [5, 10]] }[tile]
        || ('azABy'.includes(tile) ? [[3, 11], [4, 11], [5, 11]] : 'nsouOPig'.includes(tile) ? [[4, 9], [4, 10], [4, 11]] : 'fMNwxh'.includes(tile) ? [[3, 10], [4, 10], [5, 10]] : [[4, 11]]);
      for (const [x, y] of cells) put(c, x, y, tile);
      const def = toLevel({ name: '', mode: level.mode, theme: level.theme, chapters: [c] });
      const world = level.mode === 'duo' ? new World(def, [1, 2]) : new SoloWorld(def);
      const snap = world.snapshot();
      snap.p = [];
      if (tile === 'x') snap.lt = '1';
      icons.set(key, env.picture(def, snap, level.mode === 'duo' ? 2 : 1, (margin(level.mode) + 4.5) * T, (TOP + 10.6) * T, 3.2 * T));
    }
    const img = icons.get(key), copy = el('canvas', { width: img.width, height: img.height, className: 'tile' });
    copy.getContext('2d').drawImage(img, 0, 0);
    return copy;
  }
  function palette() {
    const tiles = Object.keys(TILES).filter((k) => usable(k, level.mode, chapter().trick));
    if (tool.length === 1 && tool !== ' ' && !tiles.includes(tool)) tool = 'a';
    const make = (key, face, name) => el('button', {
      type: 'button', title: TILES[key]?.[1] || name, ariaPressed: String(tool === key),
      onclick: (e) => {
        tool = key;
        for (const b of $('edTiles').children) b.ariaPressed = String(b === e.currentTarget);
        $('edHelp').textContent = help();
      },
    }, face, el('span', { textContent: name }));
    const svg = (d) => { const s = el('span', { className: 'glyph' }); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return s; };
    $('edTiles').replaceChildren(
      make('kez', svg('M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'), 'Mozgatás'),
      make(' ', svg('M4 16l9-10 7 6-8 8H7zM9 11l7 6M4 20h17'), 'Radír'),
      ...tiles.map((k) => make(k, icon(k), TILES[k][0])));
    $('edHelp').textContent = help();
  }
  const help = () => (tool === 'kez' ? 'Húzd odébb a pályát.' : tool === ' ' ? 'Töröl. Ha egy elemre ugyanazzal koppintasz, az is törli.' : TILES[tool][1]);

  // ---------- rajz ----------
  let view = null;
  function frame(now, W, H, dpr) {
    if (!shot) return;
    const top = $('edTop').offsetHeight * dpr, bottom = $('edBottom').offsetHeight * dpr;
    const free = Math.max(80, H - top - bottom), rows = ROWS + 1.6;
    const scale = (free / (rows * T)) * (near ? 1.8 : 1), vw = W / scale, vh = H / scale;
    const wide = shot.def.sections.length && env.width(shot) * T, high = free / scale, x0 = margin(level.mode);
    cam ??= { x: -40, y: near ? 22 * T - high : (TOP - 0.6) * T };
    const slackX = wide - vw, lowest = (TOP + rows - 0.6) * T - high;
    cam.x = slackX < -80 ? slackX / 2 : Math.max(-40, Math.min(slackX + 40, cam.x));
    cam.y = Math.max((TOP - 0.6) * T, Math.min(Math.max(lowest, (TOP - 0.6) * T), cam.y));
    const cy = cam.y - top / scale;
    view = { scale, dpr, cy, x0 };
    env.draw(shot, now, scale, vw, vh, cam.x, cy, (g) => {
      const c = chapter(), w = c.rows[0].length;
      g.strokeStyle = '#ffffff1f'; g.lineWidth = 1 / scale * dpr;
      g.beginPath();
      for (let i = 0; i <= w; i++) { g.moveTo((x0 + i) * T, TOP * T); g.lineTo((x0 + i) * T, (TOP + ROWS) * T); }
      for (let i = 0; i <= ROWS; i++) { g.moveTo(x0 * T, (TOP + i) * T); g.lineTo((x0 + w) * T, (TOP + i) * T); }
      g.stroke();
      g.strokeStyle = '#ffc25c'; g.lineWidth = 2; g.strokeRect(x0 * T, TOP * T, w * T, ROWS * T);
      // Meddig ér el, ami mozog; és ami magában nem működik.
      g.setLineDash([6, 6]); g.strokeStyle = '#ffffff90';
      const all = pieces(c.rows);
      for (const [ch, px, py, pw] of all) {
        const x = (x0 + px) * T, y = (TOP + py) * T;
        g.strokeStyle = '#ffffff90'; g.lineWidth = 2;
        if (ch === 'C' || ch === 'F') g.strokeRect(x + 4 * T, y, pw * T, T / 2);
        if (ch === 'D' || ch === 'H') g.strokeRect(x, y - 4 * T, pw * T, T / 2);
        const pair = all.filter((p) => p[0] === ch), nth = pair.findIndex((p) => p[1] === px && p[2] === py);
        const alone = (ch === 'I' || ch === 'K') && (pair.length < 2 || nth > 1); // az első kettő tartozik össze
        if (alone || (ch === 'Q' && pw < 4)) {
          g.fillStyle = '#e0637a60'; g.fillRect(x, y, pw * T, T);
          env.text(ch === 'Q' ? 'min. 4 széles' : nth > 1 ? 'csak kettő lehet' : 'kell a párja', x + pw * T / 2, y - 8, 18, '#ffb3bd');
        }
      }
      g.setLineDash([]);
    });
  }

  // ---------- festés ----------
  const cell = (e) => {
    const x = (e.clientX * view.dpr) / view.scale + cam.x, y = (e.clientY * view.dpr) / view.scale + view.cy;
    return [Math.floor(x / T) - view.x0, Math.floor(y / T) - TOP];
  };
  // Ami a talajon áll, az a talajsorra koppintva a talaj tetejére kerül, és nem üt bele lyukat.
  const onFloor = (c, r, tile) => r === ROWS - 1 && 'cevlrmtQkIK'.includes(tile) && 'azABy'.includes(chapter().rows[r][c]);
  const target = (e) => { const [c, r] = cell(e); return [c, onFloor(c, r, stroke?.tile ?? tool) ? r - 1 : r]; };
  const fingers = new Map();
  let stroke = null, pan = null;
  const canvas = $('c');
  canvas.addEventListener('pointerdown', (e) => {
    if ($('edit').hidden || !view) return;
    document.activeElement?.blur();
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    if (fingers.size > 1 || tool === 'kez' || e.button === 1) {
      if (stroke?.changed) { level = decode(undo.pop()); changed(false); } // a két ujjas húzás első ujja ne fessen
      stroke = null;
      pan = [e.clientX, e.clientY, e.pointerId];
      return;
    }
    const [c, r] = target(e), same = chapter().rows[r]?.[c] === tool;
    // Ugyanarra koppintva töröl, de csak ha nem húzás lesz belőle.
    stroke = { tile: e.button === 2 ? ' ' : tool, last: [c, r], changed: false, tap: same && [c, r] };
    paint(c, r);
  });
  function paint(c, r) {
    if (stroke.tap && (stroke.tap[0] !== c || stroke.tap[1] !== r)) stroke.tap = null;
    const { tile } = stroke, [a, b] = stroke.last, n = Math.max(1, Math.abs(c - a), Math.abs(r - b));
    const before = encode(level);
    let any = false;
    for (let i = 0; i <= n; i++) any = put(chapter(), Math.round(a + (c - a) * i / n), Math.round(b + (r - b) * i / n), tile) || any;
    stroke.last = [c, r];
    if (!any) return;
    // A túl zsúfolt pályát már nem lehetne megosztani.
    if (!decode(encode(level))) { level = decode(before); env.toast('Ennél több elem már nem fér ebbe a fejezetbe.'); return; }
    if (!stroke.changed) { undo.push(before); if (undo.length > 100) undo.shift(); redo = []; stroke.changed = true; }
    changed();
  }
  canvas.addEventListener('pointermove', (e) => {
    if ($('edit').hidden) return;
    if (pan && pan[2] === e.pointerId) {
      cam.x -= ((e.clientX - pan[0]) * view.dpr) / view.scale; cam.y -= ((e.clientY - pan[1]) * view.dpr) / view.scale;
      pan[0] = e.clientX; pan[1] = e.clientY;
    } else if (stroke) for (const p of e.getCoalescedEvents?.() || [e]) paint(...target(p));
  });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, (e) => {
    if (stroke?.tap && ev === 'pointerup') { const [c, r] = stroke.tap; stroke.tap = null; stroke.tile = ' '; paint(c, r); }
    fingers.delete(e.pointerId); if (!fingers.size) { stroke = null; pan = null; }
  });
  canvas.addEventListener('contextmenu', (e) => { if (!$('edit').hidden) e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => { if (cam && !$('edit').hidden) { cam.x += (e.deltaX + e.deltaY) * 0.8; } }, { passive: true });
  addEventListener('keydown', (e) => {
    if ($('edit').hidden || e.target.matches?.('input,select')) return;
    if (e.code === 'ArrowLeft') cam.x -= 48;
    if (e.code === 'ArrowRight') cam.x += 48;
    if (e.code === 'ArrowUp') cam.y -= 48;
    if (e.code === 'ArrowDown') cam.y += 48;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); step(redo, undo); }
  });

  // ---------- gombok ----------
  $('workshop').onclick = () => { env.audio(); openShop(); };
  $('shopBack').onclick = () => { $('shop').hidden = true; incoming = null; env.showUI(); };
  $('newSolo').onclick = () => create('solo');
  $('newDuo').onclick = () => create('duo');
  $('giftPlay').onclick = () => play(incoming, 'shop');
  $('giftKeep').onclick = () => {
    const code = encode(incoming);
    if (!list.includes(code)) { list.unshift(code); saveList(); }
    incoming = null;
    openShop();
    env.toast('Bekerült a pályáid közé, ott át is alakíthatod.');
  };
  $('edBack').onclick = () => { clearTimeout(saveTimer); saveList(); $('edit').hidden = true; shot = null; openShop(); };
  $('edPlay').onclick = () => { clearTimeout(saveTimer); saveList(); $('edit').hidden = true; play(level, 'edit', at); };
  $('edShare').onclick = () => share(level);
  $('edUndo').onclick = () => step(undo, redo);
  $('edRedo').onclick = () => step(redo, undo);
  $('edZoom').onclick = () => { near = !near; $('edZoom').ariaPressed = String(near); if (cam) cam.y = near ? 1e6 : 0; };
  $('edGear').onclick = () => { $('edSettings').hidden = !$('edSettings').hidden; $('edGear').ariaPressed = String(!$('edSettings').hidden); };
  $('edName').onchange = (e) => { level.name = cleanName(e.target.value) || 'Névtelen pálya'; changed(false); };
  $('edName').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
  THEME_LIST.forEach(([k, name]) => $('edTheme').append(new Option(name, k)));
  const setting = (id, fn) => { $(id).onchange = (e) => { remember(); fn(e.target); changed(); refresh(); }; };
  setting('edTheme', (t) => { level.theme = t.value; });
  setting('edHint', (t) => { chapter().hint = cleanHint(t.value); });
  setting('edDark', (t) => { chapter().dark = t.checked; });
  setting('edChase', (t) => { chapter().chase = t.checked; });
  setting('edLow', (t) => { chapter().low = t.checked; });
  // Más trükkel a régi trükk elemei nem működnének: kikerülnek.
  setting('edTrick', (t) => {
    const c = chapter();
    c.trick = t.value;
    c.rows = c.rows.map((line) => line.replace(/\S/g, (ch) => (usable(ch, level.mode, c.trick) ? ch : ' ')));
  });
  const width = (d) => () => { remember(); resize(chapter(), chapter().rows[0].length + d); changed(); refresh(); };
  $('edWider').onclick = width(4);
  $('edNarrower').onclick = width(-4);
  $('edCopy').onclick = () => {
    if (level.chapters.length >= MAX_CHAPTERS) return env.toast(`Egy pálya legfeljebb ${MAX_CHAPTERS} fejezetből állhat.`);
    remember();
    level.chapters.splice(at + 1, 0, structuredClone(chapter()));
    at++;
    changed(); refresh();
  };
  $('edDrop').onclick = () => { remember(); level.chapters.splice(at, 1); at = Math.max(0, at - 1); cam = null; changed(); refresh(); env.toast('Töröltem a fejezetet. A visszavonás gombbal visszahozhatod.'); };

  return {
    frame, receive, openShop,
    get open() { return !$('edit').hidden; },
    duoLevels: () => list.map((code) => ({ code, level: decode(code) })).filter((o) => o.level.mode === 'duo'),
    // Vissza próbajátékból. time: ha az egész pályát végigjátszotta, ennyi mp alatt.
    done(back, played, time, section) {
      if (time) {
        const i = list.findIndex((c) => idOf(decode(c)) === idOf(played)), l = list[i] && decode(list[i]);
        // A saját pályánál a készítő legjobb ideje lesz a célidő.
        if (l && back === 'edit' && (!l.time || time < l.time)) { l.time = time; list[i] = encode(l); saveList(); }
      }
      if (back === 'edit' && list[slot]) edit(slot, section); else openShop();
    },
  };
}
