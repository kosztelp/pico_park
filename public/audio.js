// Hang: minden hangot és zenét a böngésző állít elő, nincs letöltött hangfájl.
// A zene világonként más: hangnem, tempó, akkordmenet és hangszín a TUNES táblában.
let ac = null, out, musicBus, sfxBus, echo, noise, muffle;
let vol = { music: 0.6, sfx: 0.8, muted: false };
const last = new Map();

export function wake() {
  try {
    if (!ac) build();
    if (ac.state !== 'running' && !document.hidden) ac.resume();
  } catch { ac = null; /* nincs hang */ }
}
export function setVolume(v) { vol = { ...vol, ...v }; levels(); }
function levels() {
  if (!ac) return;
  const t = ac.currentTime;
  musicBus.gain.setTargetAtTime(vol.muted ? 0 : vol.music ** 2 * 2, t, 0.05);
  sfxBus.gain.setTargetAtTime(vol.muted ? 0 : vol.sfx ** 2 * 1.9, t, 0.02);
}
function build() {
  ac = new AudioContext();
  out = ac.createDynamicsCompressor(); // a sok egyszerre szóló hang se recsegjen
  out.threshold.value = -14; out.ratio.value = 5;
  out.connect(ac.destination);
  muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 14000;
  musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(muffle).connect(out);
  sfxBus = ac.createGain(); sfxBus.connect(out);
  echo = ac.createDelay(1); echo.delayTime.value = 0.33;
  const back = ac.createGain(), wet = ac.createGain(), tone = ac.createBiquadFilter();
  back.gain.value = 0.35; wet.gain.value = 0.5; tone.type = 'lowpass'; tone.frequency.value = 2400;
  echo.connect(tone).connect(back).connect(echo); tone.connect(wet).connect(musicBus);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  levels();
  setInterval(schedule, 60);
  document.addEventListener('visibilitychange', () => { if (document.hidden) ac.suspend(); else ac.resume(); });
}

function note(f, at, len, type = 'triangle', v = 0.12, to = f) {
  const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(v, t + 0.006);
  a.gain.exponentialRampToValueAtTime(0.0005, t + len);
  o.connect(a).connect(sfxBus);
  o.start(t); o.stop(t + len + 0.02);
}
// Zajlöket: por, víz, robbanás, léghuzat.
function puff(at, len, v, from, to = from, type = 'bandpass', bus = sfxBus) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(), t = at > 50 ? at : ac.currentTime + at;
  s.buffer = noise; f.type = type; f.Q.value = 0.8;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.0005, t + len);
  s.connect(f).connect(a).connect(bus);
  s.start(t, Math.random() * 0.5, len + 0.02);
}

const SOUNDS = {
  jump() { note(230, 0, 0.13, 'triangle', 0.08, 400); puff(0, 0.07, 0.025, 1800, 900); },
  land() { note(120, 0, 0.07, 'sine', 0.04, 70); puff(0, 0.08, 0.025, 700, 300); },
  click() { note(640, 0, 0.05, 'triangle', 0.05, 760); },
  flip() { note(300, 0, 0.2, 'triangle', 0.09, 620); puff(0, 0.2, 0.03, 500, 2200); },
  swap() { note(500, 0, 0.12, 'triangle', 0.09, 900); note(900, 0.08, 0.14, 'triangle', 0.08, 500); },
  boing() { note(170, 0, 0.3, 'triangle', 0.13, 620); },
  portal() { note(700, 0, 0.35, 'sine', 0.09, 180); puff(0, 0.3, 0.04, 2600, 400); },
  small() { note(420, 0, 0.18, 'triangle', 0.08, 900); },
  big() { note(600, 0, 0.22, 'triangle', 0.09, 220); },
  bubble() { note(500, 0, 0.16, 'sine', 0.09, 760); note(700, 0.07, 0.12, 'sine', 0.05, 980); },
  pop() { note(900, 0, 0.07, 'square', 0.03, 300); puff(0, 0.05, 0.08, 3000, 1200); },
  boom() { note(120, 0, 0.4, 'sawtooth', 0.12, 36); puff(0, 0.45, 0.28, 900, 90, 'lowpass'); note(300, 0.02, 0.3, 'triangle', 0.07, 900); },
  mirror() { note(1200, 0, 0.12, 'triangle', 0.07, 1600); note(2400, 0.04, 0.2, 'sine', 0.03); },
  chime() { [880, 1175, 1568].forEach((f, i) => note(f, i * 0.07, 0.5, 'sine', 0.08)); },
  trap() { note(300, 0, 0.08, 'square', 0.05, 180); puff(0, 0.06, 0.1, 2400, 1200); note(520, 0.1, 0.25); },
  moth() { note(90, 0, 0.6, 'sawtooth', 0.08, 150); note(93, 0, 0.6, 'sawtooth', 0.05, 157); },
  thud() { note(80, 0, 0.35, 'sine', 0.24, 32); puff(0, 0.25, 0.16, 400, 80, 'lowpass'); },
  crack() { puff(0, 0.12, 0.09, 1400, 500); puff(0.05, 0.14, 0.06, 900, 300); },
  gate() { note(95, 0, 0.22, 'triangle', 0.08, 140); puff(0, 0.25, 0.05, 500, 800); },
  freeze() { note(1300, 0, 0.35, 'sine', 0.07, 1250); note(1950, 0.05, 0.4, 'sine', 0.03); },
  rec() { note(660, 0, 0.12, 'square', 0.03); },
  snap() { note(900, 0, 0.3, 'sine', 0.1, 220); },
  splash() { note(300, 0, 0.35, 'sine', 0.12, 60); puff(0, 0.4, 0.14, 1600, 260); },
  flare() { note(880, 0, 0.25, 'sine', 0.08, 1100); puff(0, 0.25, 0.02, 3000, 5000); },
  ember() { [523, 784, 1047].forEach((f, i) => note(f, i * 0.07, 0.35, 'triangle', 0.1)); },
  drum1() { note(150, 0, 0.18, 'sine', 0.2, 90); },
  drum2() { note(240, 0, 0.18, 'sine', 0.2, 150); },
  wrong() { note(200, 0, 0.3, 'sawtooth', 0.05, 110); },
  section() { [440, 554, 659, 880].forEach((f, i) => note(f, i * 0.09, 0.35)); },
  lit() { [392, 494, 587].forEach((f) => note(f, 0, 0.9, 'sine', 0.09)); puff(0, 0.5, 0.06, 500, 1800); },
  emote() { note(620, 0, 0.09, 'triangle', 0.08, 820); },
  shove() { note(260, 0, 0.16, 'square', 0.04, 90); puff(0, 0.12, 0.1, 900, 400); },
  steal() { note(740, 0, 0.1, 'triangle', 0.1, 990); note(990, 0.08, 0.14, 'triangle', 0.1); },
  out() { note(330, 0, 0.5, 'sawtooth', 0.05, 80); },
  tick() { note(520, 0, 0.09, 'triangle', 0.1); },
  go() { note(1040, 0, 0.35, 'triangle', 0.12); },
  star() { note(1047, 0, 0.12, 'triangle', 0.09); note(1568, 0.06, 0.4, 'triangle', 0.09); },
  win() { [392, 494, 587, 784, 988, 1175].forEach((f, i) => note(f, i * 0.11, 0.55)); },
};
export const SOUND_NAMES = Object.keys(SOUNDS);
export function play(name) {
  if (!ac || ac.state !== 'running' || vol.muted || !vol.sfx || !SOUNDS[name]) return;
  const now = ac.currentTime;
  if (now - (last.get(name) ?? -1) < 0.045) return; // egyszerre többen ugranak: egy hang elég
  last.set(name, now);
  SOUNDS[name]();
}

// ---------- zene ----------
// key: alaphang (MIDI), steps: skála, chords: az akkordok foka ütemenként, wave: a dallam hangszíne, beat: ütős réteg
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], LYDIAN = [0, 2, 4, 6, 7, 9, 11], PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
export const TUNES = {
  menu: { key: 57, steps: DORIAN, chords: [0, 5, 2, 6], bpm: 76, wave: 'triangle', beat: 0, seed: 3 },
  alkony: { key: 57, steps: DORIAN, chords: [0, 3, 5, 4], bpm: 88, wave: 'triangle', beat: 1, seed: 5 },
  erdo: { key: 55, steps: MAJOR, chords: [0, 4, 5, 3], bpm: 96, wave: 'triangle', beat: 1, seed: 8 },
  parazs: { key: 52, steps: MINOR, chords: [0, 5, 3, 4], bpm: 92, wave: 'sawtooth', beat: 1, seed: 11 },
  delibab: { key: 62, steps: PHRYGIAN, chords: [0, 1, 0, 6], bpm: 84, wave: 'triangle', beat: 1, seed: 14 },
  ejfel: { key: 50, steps: MINOR, chords: [0, 5, 2, 6], bpm: 72, wave: 'sine', beat: 0, seed: 17 },
  vasar: { key: 60, steps: MAJOR, chords: [0, 3, 4, 0], bpm: 116, wave: 'square', beat: 2, seed: 20 },
  jeg: { key: 64, steps: LYDIAN, chords: [0, 1, 5, 4], bpm: 80, wave: 'sine', beat: 0, seed: 23 },
  ora: { key: 55, steps: MINOR, chords: [0, 3, 0, 4], bpm: 120, wave: 'square', beat: 2, seed: 26 },
  tenger: { key: 53, steps: LYDIAN, chords: [0, 2, 1, 5], bpm: 68, wave: 'sine', beat: 0, seed: 29 },
  csillag: { key: 59, steps: DORIAN, chords: [0, 6, 3, 5], bpm: 90, wave: 'sine', beat: 1, seed: 32 },
  tukor: { key: 61, steps: LYDIAN, chords: [0, 4, 1, 5], bpm: 86, wave: 'triangle', beat: 1, seed: 35 },
  felho: { key: 65, steps: MAJOR, chords: [0, 5, 3, 4], bpm: 104, wave: 'triangle', beat: 1, seed: 38 },
  moly: { key: 51, steps: PHRYGIAN, chords: [0, 5, 1, 6], bpm: 82, wave: 'sawtooth', beat: 1, seed: 41 },
  ketvilag: { key: 58, steps: DORIAN, chords: [0, 2, 3, 6], bpm: 98, wave: 'square', beat: 1, seed: 44 },
  kert: { key: 60, steps: DORIAN, chords: [0, 4, 3, 0], bpm: 82, wave: 'triangle', beat: 0, seed: 47 },
  fu: { key: 67, steps: MAJOR, chords: [0, 1, 4, 3], bpm: 108, wave: 'triangle', beat: 1, seed: 50 },
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const degree = (tune, d) => tune.key + tune.steps[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
// A dallam: két ütemes motívum, A A' B A formában. A mag miatt mindig ugyanaz szól ugyanott.
export function melody(tune) {
  let x = tune.seed * 7919;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const motif = () => {
    const list = []; let d = [0, 2, 4][Math.floor(rnd() * 3)];
    for (let s = 0; s < 32; s += [2, 2, 4, 4, 6, 8][Math.floor(rnd() * 6)]) {
      list.push([s, d]);
      d += [-2, -1, -1, 1, 1, 2, 3][Math.floor(rnd() * 7)];
      d = Math.max(-2, Math.min(7, d));
    }
    list[list.length - 1][1] = [0, 2, 4][Math.floor(rnd() * 3)]; // nyugvóponton ér véget
    return list;
  };
  const a = motif(), b = motif(), a2 = a.map(([s, d], i) => [s, i > a.length - 3 ? d + 1 : d]);
  return [a, a2, b, a];
}
// Hangsúlyos helyen a dallam az akkord legközelebbi hangjára lép, hogy ne szóljon hamisan.
export function toChord(d, root) {
  let best = d, far = 9;
  for (let o = -14; o <= 14; o += 7) for (const c of [0, 2, 4]) { const v = root + c + o, k = Math.abs(v - d); if (k < far) { far = k; best = v; } }
  return best;
}
let tune = null, wanted = '', tension = 0, step = 0, next = 0, song = null, quiet = 0;
// Melyik világ zenéje szóljon, és mennyire feszülten (0–1).
export function music(name, tense = 0, paused = false) {
  tension = tense;
  if (ac && quiet !== +paused) { quiet = +paused; muffle.frequency.setTargetAtTime(paused ? 420 : 14000, ac.currentTime, 0.15); }
  if (name === wanted) return;
  wanted = name;
  next = 0;
}
function tone(f, t, len, type, v, { attack = 0.01, cut = 0, wet = false, detune = 0 } = {}) {
  const o = ac.createOscillator(), a = ac.createGain();
  o.type = type; o.frequency.value = f; o.detune.value = detune;
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(v, t + attack);
  a.gain.setValueAtTime(v, t + Math.max(attack, len * 0.35));
  a.gain.exponentialRampToValueAtTime(0.0004, t + len);
  let end = o;
  if (cut) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); end = l; }
  end.connect(a); a.connect(musicBus);
  if (wet) a.connect(echo);
  o.start(t); o.stop(t + len + 0.05);
}
function schedule() {
  if (!ac || ac.state !== 'running') return;
  if (!next) {
    tune = TUNES[wanted] || null;
    if (!tune) return;
    song = melody(tune);
    step = 0;
    next = ac.currentTime + 0.25;
    echo.delayTime.setTargetAtTime(60 / tune.bpm * 0.75, ac.currentTime, 0.1);
  }
  if (!tune || vol.muted || !vol.music) { next = Math.max(next, ac.currentTime + 0.1); return; }
  if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05; // sokáig állt a lap
  while (next < ac.currentTime + 0.22) { beat(step++, next); next += 60 / (tune.bpm * (1 + tension * 0.16)) / 4; }
}
function beat(n, t) {
  const bar = Math.floor(n / 16), s = n % 16, root = tune.chords[bar % 4], phrase = Math.floor(bar / 2) % 4, round = Math.floor(bar / 8);
  const len = 60 / tune.bpm, at = (d) => hz(degree(tune, d));
  if (s === 0) { // szőnyeg: a hármashangzat
    for (const d of [0, 2, 4]) for (const c of [-6, 6]) tone(at(root + d - 7), t, len * 4.4, 'sawtooth', 0.014, { attack: 0.7, cut: 620 + tension * 500, detune: c });
  }
  if (s === 0 || s === 10 || (tension > 0.3 && s % 4 === 2)) tone(at(root - 14), t, len * (s ? 0.7 : 1.5), 'triangle', 0.1, { cut: 420 }); // basszus
  if (s % 2 === 0 && (round % 2 || s % 4 === 0 || tension)) { // pengetés
    const d = [0, 2, 4, 7, 4, 2, 4, 9][(s / 2 + bar) % 8];
    tone(at(root + d), t, 0.32, 'triangle', 0.028 + (s === 0 ? 0.01 : 0), { wet: true, cut: 2600 });
  }
  if (bar % 16 >= 4) for (const [k, d] of song[phrase]) { // dallam: négy ütem bevezető után
    if (k === (bar % 2) * 16 + s) tone(at((k % 8 ? d : toChord(d, root)) + 7), t, 0.55, tune.wave, tune.wave === 'sine' ? 0.05 : tune.wave === 'triangle' ? 0.042 : 0.013, { wet: true, attack: 0.02, cut: 2200 });
  }
  const drums = Math.max(tune.beat, tension > 0.3 ? 2 : 0);
  if (drums && bar >= 2) {
    if (s === 0 || (drums > 1 && s === 8)) tone(62, t, 0.16, 'sine', 0.13, {});
    if (s % 4 === 2) puff(t, 0.04, 0.012, 7000, 7000, 'highpass', musicBus);
    if (drums > 1 && s % 8 === 4) puff(t, 0.1, 0.03, 1900, 1200, 'bandpass', musicBus);
  }
}
export const audioState = () => ({ state: ac?.state, wanted, step, tension, vol });
