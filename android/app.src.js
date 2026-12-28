import {Input, ALL_FORMATS, BlobSource, VideoSampleSink, AudioSampleSink, Output, Mp4OutputFormat, StreamTarget,
  CanvasSource, AudioSampleSource, AudioSample, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec} from 'mediabunny';

const $ = id => document.getElementById(id), native = window.Android, RATE = 48000, PFPS = 30;
const status = t => { $('status').textContent = t; clearTimeout(status.h); if (t) status.h = setTimeout(() => $('status').textContent = '', 6000); };
window.onerror = (m, s, l) => status('Error: ' + m + ' (' + l + ')');
window.onunhandledrejection = e => status('Error: ' + (e.reason && e.reason.message || e.reason));
const store = {get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }};
const fmtT = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- projekt ----------------
const sources = [];   // {file, name, el, input, vt, at, t0, dur, w, h, thumbs}
const blank = () => ({game: '', clips: [], texts: [], moments: {}, format: 'orig', look: 'none', trans: 'none', zoom: false, slow: false, shake: false, mvol: 30, sfx: 'none', flash: false, mstart: 0, duck: false, mfade: true, sharp: 100, bright: 100, sat: 100, ramp: false, freeze: false, panx: 50, inset: null, insetPos: 'top'});
let P = blank(), undoStack = [], redoStack = [], nextId = 1;
let T = 0, playing = false, sel = null, pps = 40, busy = false, cancel = false, music = null;
window.project = () => P;

const snap = () => JSON.stringify(P);
function commit(fn) {
  const before = snap(); fn();
  if (snap() !== before) { undoStack.push(before); if (undoStack.length > 60) undoStack.shift(); redoStack = []; }
  refresh();
}
function restore(from, to) { if (!from.length) return; to.push(snap()); P = JSON.parse(from.pop()); sel = null; syncControls(); refresh(); }

// za vsako izhodno sliko: cas v izvirniku in povecava ob oznacenih trenutkih
function plan(c, fps) {
  const times = [], rates = [], zooms = [], marks = P.moments[c.src] || [];
  let t = c.a, holds = [], done = new Set();
  while (t < c.b - .5 / fps * c.speed) {
    const m = marks.find(m => t >= m - 1 && t <= m + .8), near = m !== undefined;
    let rate = P.slow && near ? c.speed * .5 : c.speed;
    if (P.ramp) { if (marks.some(m => t >= m - .6 && t < m + .5)) rate = c.speed * .4; else if (marks.some(m => t >= m - 2.5 && t < m - .6)) rate = c.speed * 2; else rate = c.speed; }
    const k = near ? clamp(Math.min((t - m + 1) / .3, (m + .8 - t) / .3), 0, 1) : 0;
    const fx = {z: P.zoom ? 1 + .18 * k : 1, s: P.shake ? k : 0};
    const hit = P.freeze ? marks.find(m => !done.has(m) && t >= m && t < m + rate / fps) : undefined;
    if (hit !== undefined) { done.add(hit); const n = Math.round(.6 * fps); holds.push([times.length, times.length + n]); for (let j = 0; j < n; j++) { times.push(t); rates.push(0); zooms.push({z: fx.z + .12 * j / n, s: 0}); } }
    times.push(t); rates.push(rate); zooms.push(fx);
    t += rate / fps;
  }
  return {times, rates, zooms, holds};
}
let layout = {items: [], total: 0};
function relayout() {
  let start = 0;
  layout.items = P.clips.map(c => { const p = plan(c, PFPS), len = p.times.length / PFPS, it = {c, p, start, len}; start += len; return it; });
  layout.total = start;
}
const itemAt = t => layout.items.find(i => t < i.start + i.len) || layout.items.at(-1);

// ---------------- risanje (enako za predogled in izvoz) ----------------
function outSize(maxShort) {
  const fixed = {v_blur: [9, 16], v_crop: [9, 16], h: [16, 9], s: [1, 1]}[P.format];
  const first = sources[P.clips[0]?.src] || sources[0];
  const [aw, ah] = fixed || [first.w, first.h];
  const k = maxShort / Math.min(aw, ah), limit = maxShort * 16 / 9;
  const k2 = Math.min(k, limit / Math.max(aw, ah), fixed ? 1e9 : 1);
  return [Math.round(aw * k2 / 2) * 2, Math.round(ah * k2 / 2) * 2];
}
const small = document.createElement('canvas'), sx = small.getContext('2d');
let boxes = [];
const LOOKS = {none: 'none', vivid: 'saturate(1.35) contrast(1.08)', bw: 'grayscale(1) contrast(1.05)', warm: 'sepia(.25) saturate(1.15)', cold: 'hue-rotate(12deg) saturate(1.1) brightness(1.03)', dark: 'brightness(.88) contrast(1.25)'};
function compose(x, W, H, s, draw, fx, t, fade) {
  x.filter = 'none'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (draw) {
    const fit = (w, h, cover) => { const k = (cover ? Math.max : Math.min)(w / s.w, h / s.h); return [(w - s.w * k) / 2, (h - s.h * k) / 2, s.w * k, s.h * k]; };
    if (P.format === 'v_blur') {
      small.width = Math.max(2, Math.round(W / 20)); small.height = Math.max(2, Math.round(H / 20));
      draw(sx, ...fit(small.width, small.height, true));
      x.filter = `blur(${W / 90}px) brightness(.65)`; x.drawImage(small, -W * .03, -H * .03, W * 1.06, H * 1.06);
    }
    const adj = `brightness(${P.bright}%) saturate(${P.sat}%) contrast(${P.sharp}%)`;
    x.filter = (LOOKS[P.look] === 'none' ? '' : LOOKS[P.look] + ' ') + adj;
    x.save(); x.translate(W / 2 + Math.sin(t * 90) * fx.s * W * .012, H / 2 + Math.cos(t * 70) * fx.s * H * .008);
    x.translate((fx.dx || 0) * W, 0); x.scale(fx.z * (fx.tz || 1), fx.z * (fx.tz || 1)); x.translate(-W / 2, -H / 2);
    const box = fit(W, H, P.format === 'v_crop');
    if (P.format === 'v_crop') box[0] = (W - box[2]) * P.panx / 100;
    draw(x, ...box); x.restore();
    if (P.inset) {
      const [rx, ry, rw, rh] = P.inset, k = Math.min(W * .92 / (rw * s.w), H * .3 / (rh * s.h)), w = rw * s.w * k, h = rh * s.h * k;
      const ix = (W - w) / 2, iy = P.insetPos === 'top' ? H * .06 : H * .94 - h;
      x.save(); x.beginPath(); x.rect(ix, iy, w, h); x.clip(); draw(x, ix - rx * s.w * k, iy - ry * s.h * k, s.w * k, s.h * k); x.restore();
      x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, W / 250); x.strokeRect(ix, iy, w, h);
    }
    x.filter = 'none';
  }
  if (fade > 0) { x.globalAlpha = fade; x.fillStyle = P.trans === 'flash' ? '#fff' : '#000'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
  if (fx.white > 0) { x.globalAlpha = fx.white; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
  boxes = [];
  for (const o of P.texts) if (t >= o.start && t < o.start + o.dur) drawText(x, W, H, o, t - o.start);
}
const images = new Map();
function drawText(x, W, H, o, age) {
  const unit = Math.min(W, H), size = unit * o.size / 100, cx = o.x * W, cy = o.y * H;
  const pop = o.anim ? 1 + .35 * Math.max(0, 1 - age / .18) : 1;
  x.save(); x.translate(cx, cy); x.scale(pop, pop); x.lineJoin = 'round'; x.lineCap = 'round';
  let w, h;
  if (o.img) {
    const im = images.get(o.img);
    if (!im) { x.restore(); return; }
    w = W * o.size / 25; h = w * im.height / im.width; x.drawImage(im, -w / 2, -h / 2, w, h);
  } else if (o.shape) {
    w = h = size * 3; x.strokeStyle = o.color; x.lineWidth = size * .22; x.beginPath();
    if (o.shape === 'circle') x.arc(0, 0, size * 1.3, 0, 7);
    else if (o.shape === 'arrow') { x.moveTo(-size * 1.3, -size * 1.3); x.lineTo(size, size); x.moveTo(size, -size * .2); x.lineTo(size, size); x.lineTo(-size * .2, size); }
    else { x.arc(0, 0, size, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(a * size * .45, b * size * .45); x.lineTo(a * size * 1.5, b * size * 1.5); } }
    x.stroke();
  } else {
    x.font = `800 ${size}px 'Roboto Condensed', sans-serif-condensed, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const rows = [''];
    for (const word of o.text.split(/\s+/)) { const next = (rows.at(-1) + ' ' + word).trim(); if (x.measureText(next).width > W * .9 && rows.at(-1)) rows.push(word); else rows[rows.length - 1] = next; }
    w = Math.max(...rows.map(r => x.measureText(r).width)) + size * .7; h = rows.length * size * 1.15 + size * .2;
    if (o.style === 'box') { x.fillStyle = o.color; x.fillRect(-w / 2, -h / 2, w, h); }
    rows.forEach((r, i) => {
      const y = (i - (rows.length - 1) / 2) * size * 1.15;
      if (o.style === 'outline') { x.strokeStyle = '#000'; x.lineWidth = size * .2; x.strokeText(r, 0, y); }
      x.fillStyle = o.style === 'box' ? (o.color === '#ffffff' || o.color === '#ffe14a' ? '#111' : '#fff') : o.color; x.fillText(r, 0, y);
    });
  }
  x.restore();
  boxes.push({o, x: cx - w / 2, y: cy - h / 2, w, h});
}
// ucinki v tocki: povecava ob killu + prehod med odseki + blisk ob killu
function fxAt(i, k, local, solo) {
  const f = {...i.p.zooms[k]}, n = layout.items.indexOf(i), d = .22;
  const inn = !solo && n > 0 ? clamp(1 - local / d, 0, 1) : 0, outt = !solo && n < layout.items.length - 1 ? clamp(1 - (i.len - local) / d, 0, 1) : 0;
  if (P.trans === 'zoom') f.tz = 1 + .5 * Math.max(inn, outt) ** 2;
  if (P.trans === 'slide') f.dx = inn ** 2 - outt ** 2;
  if (P.flash) { const marks = P.moments[i.c.src] || [], t = i.p.times[k]; const m = marks.find(m => t >= m && t < m + .18); if (m !== undefined) f.white = .7 * (1 - (t - m) / .18); }
  return f;
}
const fadeAt = (i, local) => {
  if (P.trans !== 'fade' && P.trans !== 'flash') return 0;
  const n = layout.items.indexOf(i), d = .2;
  return Math.max(0, n > 0 ? 1 - local / d : 0, n < layout.items.length - 1 ? 1 - (i.len - local) / d : 0);
};

// ---------------- zvoki ob killu ----------------
const sfxCache = {};
function sfxData(kind) {
  if (sfxCache[kind]) return sfxCache[kind];
  const len = {hit: .12, boom: .9, ding: .5}[kind] * RATE | 0, d = new Float32Array(len);
  let phase = 0, seed = 7;
  const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823 - 1;
  for (let i = 0; i < len; i++) {
    const t = i / RATE;
    if (kind === 'hit') d[i] = (noise() * .5 + Math.sin(2 * Math.PI * 1900 * t) * .5) * Math.exp(-t * 45);
    else if (kind === 'boom') { phase += 2 * Math.PI * (45 + 90 * Math.exp(-t * 9)) / RATE; d[i] = Math.sin(phase) * Math.exp(-t * 4) + noise() * .3 * Math.exp(-t * 30); }
    else d[i] = (Math.sin(2 * Math.PI * 1320 * t) + .5 * Math.sin(2 * Math.PI * 1980 * t)) * .45 * Math.exp(-t * 8);
  }
  return sfxCache[kind] = d;
}
// casi killov na casovnici projekta
function hitTimes() {
  const out = [];
  for (const i of layout.items) for (const m of P.moments[i.c.src] || []) if (m >= i.c.a && m < i.c.b) { const k = i.p.times.findIndex(t => t >= m); if (k >= 0) out.push(i.start + k / PFPS); }
  return out;
}
let actx = null, lastT = 0;
function previewSfx() {
  if (P.sfx === 'none' || !playing) { lastT = T; return; }
  for (const h of hitTimes()) if (h > lastT && h <= T && T - lastT < .5) {
    actx ||= new AudioContext(); const d = sfxData(P.sfx), b = actx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0);
    const src = actx.createBufferSource(); src.buffer = b; src.connect(actx.destination); src.start();
  }
  lastT = T;
}

// ---------------- predogled ----------------
const view = $('view'), vx = view.getContext('2d');
let current = null;
function render() {
  if (!P.clips.length) { vx.fillStyle = '#000'; vx.fillRect(0, 0, view.width, view.height); return; }
  const [W, H] = outSize(540);
  const i = itemAt(T), s = sources[i.c.src], local = clamp(T - i.start, 0, i.len - 1 / PFPS);
  const k = Math.min(i.p.times.length - 1, Math.floor(local * PFPS));
  // med iskanjem obdrzi zadnjo sliko namesto crnega bliska
  if (s.el.readyState < 2) return;
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  compose(vx, W, H, s, (c, ...a) => c.drawImage(s.el, ...a), fxAt(i, k, local), T, fadeAt(i, local));
}
function seekSource() {
  const i = itemAt(T); if (!i) return;
  const s = sources[i.c.src], k = clamp(Math.floor((T - i.start) * PFPS), 0, i.p.times.length - 1);
  if (current !== s) { activeEl?.pause(); current = s; }
  const target = i.p.times[k];
  if (Math.abs(s.el.currentTime - target) > .02) s.el.currentTime = target;
}
// drugi predvajalnik vnaprej poisce zacetek naslednjega odseka, da pri preklopu ni cakanja
let activeEl = null, playingItem = null, hold = null, held_ = new Set();
// naslednji odsek se poisce vnaprej in tik pred rezom ze tece (utisan), zato ob preklopu ni zagona
const PRE = .6;
let standby = null;
function prepare(i) {
  standby = null;
  const n = layout.items[layout.items.indexOf(i) + 1];
  if (!n || joined(i, n)) return;
  const v = sources[n.c.src].alt, target = n.p.times[0], rate = n.p.rates[0] || 1;
  v.pause(); v.currentTime = Math.max(0, target - PRE * rate);
  standby = {v, target, rate};
}
function preroll(left) {
  if (!standby) return;
  const {v, target, rate} = standby;
  if (!v.paused || v.seeking || v.readyState < 2 || left > (target - v.currentTime) / rate) return;
  v.muted = true; v.playbackRate = rate; v.play().catch(() => {});
}
const joined = (a, b) => a.c.src === b.c.src && Math.abs(a.c.b - b.c.a) < .05;
function startItem(i, at) {
  const s = sources[i.c.src], target = i.p.times[clamp(Math.floor(at * PFPS), 0, i.p.times.length - 1)];
  const ready = !s.alt.seeking && s.alt.readyState >= 2 && Math.abs(s.alt.currentTime - target) < .35;
  if (ready) [s.el, s.alt] = [s.alt, s.el];
  activeEl?.pause(); activeEl = s.el; current = s; playingItem = i; hold = null; held_ = new Set(i.p.holds.filter(h => h[1] <= at * PFPS).map(h => h[0]));
  if (!ready) s.el.currentTime = target;
  s.el.muted = !i.c.vol; s.el.volume = Math.min(1, i.c.vol / 100);
  s.el.playbackRate = i.p.rates[0] || 1;
  s.el.play().catch(() => { s.el.muted = true; s.el.play().catch(() => stop()); });
  prepare(i);
}
function play() {
  if (!P.clips.length) return;
  if (T >= layout.total - .1) T = 0;
  playing = true; const i = itemAt(T); startItem(i, T - i.start);
  if (music) { music.el.currentTime = (P.mstart + T) % (music.el.duration || 1); music.el.volume = Math.min(1, P.mvol / 100); music.el.play().catch(() => {}); }
  setPlayIcon();
}
function stop() { playing = false; hold = null; standby = null; for (const s of sources) { s.el.pause(); s.alt.pause(); } music?.el.pause(); setPlayIcon(); }
function follow() {
  const i = playingItem, s = sources[i.c.src], cur = s.el.currentTime, times = i.p.times;
  if (hold) {
    T = i.start + hold.k0 / PFPS + (performance.now() - hold.at) / 1000;
    if (T < i.start + hold.k1 / PFPS) return;
    T = i.start + hold.k1 / PFPS; hold = null; s.el.play().catch(() => {}); return;
  }
  if (cur >= i.c.b - .05 || s.el.ended) {
    const n = layout.items[layout.items.indexOf(i) + 1];
    if (!n) { T = layout.total; return stop(); }
    T = n.start;
    // razrezan odsek, ki se nadaljuje, tece naprej brez iskanja
    if (joined(i, n) && !s.el.ended) { playingItem = n; held_ = new Set(); s.el.muted = !n.c.vol; s.el.volume = Math.min(1, n.c.vol / 100); prepare(n); return; }
    return startItem(n, 0);
  }
  if (s.el.seeking) return;
  preroll((i.c.b - .05 - cur) / (s.el.playbackRate || 1));
  let lo = 0, hi = times.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (times[m] <= cur) lo = m; else hi = m - 1; }
  const h = i.p.holds.find(h => !held_.has(h[0]) && lo >= h[0]);
  if (h) { held_.add(h[0]); hold = {k0: h[0], k1: h[1], at: performance.now()}; s.el.pause(); standby?.v.pause(); T = i.start + h[0] / PFPS; return; }
  T = i.start + lo / PFPS;
  if (i.p.rates[lo] && s.el.playbackRate !== i.p.rates[lo]) s.el.playbackRate = i.p.rates[lo];
}
function loop() {
  if (!busy && sources.length) {
    if (playing) { follow(); scrollToT(); }
    previewSfx();
    render();
    $('time').textContent = fmtT(T) + ' / ' + fmtT(layout.total);
  }
  requestAnimationFrame(loop);
}
const icon = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const setPlayIcon = () => $('play').innerHTML = playing ? icon('M7 5h3v14H7zM14 5h3v14h-3z') : icon('M7 5v14l12-7z');
$('play').onclick = () => playing ? stop() : play();

// premikanje besedil po predogledu
let grab = null;
const canvasPoint = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * view.width, (e.clientY - r.top) / r.height * view.height]; };
view.onpointerdown = e => {
  const [px, py] = canvasPoint(e);
  const hit = [...boxes].reverse().find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (!hit) return playing ? stop() : play();
  stop(); view.setPointerCapture(e.pointerId);
  grab = {o: hit.o, dx: hit.o.x - px / view.width, dy: hit.o.y - py / view.height, before: snap()};
  sel = {type: 'text', id: hit.o.id}; refresh();
};
view.onpointermove = e => { if (!grab) return; const [px, py] = canvasPoint(e); grab.o.x = clamp(px / view.width + grab.dx, .02, .98); grab.o.y = clamp(py / view.height + grab.dy, .02, .98); };
view.onpointerup = view.onpointercancel = () => { if (grab && grab.before !== snap()) { undoStack.push(grab.before); redoStack = []; } grab = null; };

// ---------------- casovnica ----------------
const tl = $('tl'), track = $('track');
let auto = false;
function scrollToT() { auto = true; tl.scrollLeft = T * pps; }
tl.addEventListener('scroll', () => {
  if (auto) { auto = false; if (Math.abs(tl.scrollLeft - T * pps) < 2) return; }
  if (playing) return;
  T = clamp(tl.scrollLeft / pps, 0, Math.max(0, layout.total - .001)); seekSource();
});
tl.addEventListener('pointerdown', () => { if (playing) stop(); auto = false; });
let pinch = 0;
tl.addEventListener('touchmove', e => {
  if (e.touches.length !== 2) return;
  e.preventDefault();
  const d = Math.abs(e.touches[0].clientX - e.touches[1].clientX);
  if (pinch && Math.abs(d - pinch) > 6) { pps = clamp(pps * d / pinch, 6, 240); drawTimeline(); pinch = d; } else if (!pinch) pinch = d;
}, {passive: false});
tl.addEventListener('touchend', () => pinch = 0);
$('zin').onclick = () => { pps = Math.min(240, pps * 1.6); drawTimeline(); };
$('zout').onclick = () => { pps = Math.max(6, pps / 1.6); drawTimeline(); };

function handle(parent, side, onMove) {
  const h = document.createElement('b'); h.className = 'grip ' + side; parent.appendChild(h);
  h.onpointerdown = e => {
    e.stopPropagation(); stop(); h.setPointerCapture(e.pointerId);
    const before = snap(), x0 = e.clientX; let apply = onMove();
    h.onpointermove = ev => { apply((ev.clientX - x0) / pps); relayout(); resize(); };
    h.onpointerup = h.onpointercancel = () => { h.onpointermove = null; if (snap() !== before) { undoStack.push(before); redoStack = []; } refresh(); };
  };
}
// med vlecenjem samo posodobi sirine, da prijemalo ne izgine
function resize() {
  for (const i of layout.items) { const e = track.querySelector(`[data-clip="${i.c.id}"]`); if (e) e.style.width = i.len * pps + 'px'; }
  for (const o of P.texts) { const e = track.querySelector(`[data-text="${o.id}"]`); if (e) { e.style.left = o.start * pps + 'px'; e.style.width = o.dur * pps + 'px'; } }
}
function drawTimeline() {
  track.innerHTML = '';
  const half = tl.clientWidth / 2;
  track.style.width = layout.total * pps + 'px'; track.style.margin = `0 ${half}px`;
  const video = document.createElement('div'); video.className = 'row video';
  for (const i of layout.items) {
    const e = document.createElement('div'), s = sources[i.c.src];
    e.className = 'clip' + (sel?.type === 'clip' && sel.id === i.c.id ? ' sel' : ''); e.dataset.clip = i.c.id; e.style.width = i.len * pps + 'px';
    const strip = document.createElement('div'); strip.className = 'strip';
    const n = clamp(Math.ceil(i.len * pps / 44), 1, 60);
    for (let k = 0; k < n; k++) { const img = document.createElement('span'), src = s.thumbs[Math.floor((i.c.a + (k + .5) / n * (i.c.b - i.c.a)) / s.dur * s.thumbs.length)]; if (src) img.style.backgroundImage = `url(${src})`; strip.appendChild(img); }
    e.appendChild(strip);
    for (const m of P.moments[i.c.src] || []) if (m >= i.c.a && m < i.c.b) { const k = i.p.times.findIndex(t => t >= m); const mk = document.createElement('u'); mk.style.left = k / PFPS * pps + 'px'; e.appendChild(mk); }
    const label = document.createElement('small'); label.textContent = fmtT(i.len) + (i.c.speed !== 1 ? ' · ' + i.c.speed + '×' : ''); e.appendChild(label);
    e.onclick = () => { sel = {type: 'clip', id: i.c.id}; refresh(); };
    if (sel?.type === 'clip' && sel.id === i.c.id) {
      handle(e, 'l', () => { const a = i.c.a; return d => i.c.a = clamp(a + d * i.c.speed, 0, i.c.b - .2); });
      handle(e, 'r', () => { const b = i.c.b; return d => i.c.b = clamp(b + d * i.c.speed, i.c.a + .2, s.dur); });
    }
    video.appendChild(e);
  }
  track.appendChild(video);
  const texts = document.createElement('div'); texts.className = 'row texts';
  const lanes = [], lane = new Map();
  for (const o of [...P.texts].sort((a, b) => a.start - b.start)) { let n = lanes.findIndex(end => end <= o.start + .01); if (n < 0) n = lanes.length; lanes[n] = o.start + o.dur; lane.set(o, n); }
  texts.style.height = Math.max(1, lanes.length) * 30 - 2 + 'px';
  for (const o of P.texts) {
    const e = document.createElement('div'); e.className = 'tblock' + (sel?.type === 'text' && sel.id === o.id ? ' sel' : ''); e.dataset.text = o.id;
    e.style.top = lane.get(o) * 30 + 'px'; e.style.left = o.start * pps + 'px'; e.style.width = o.dur * pps + 'px';
    e.textContent = o.img ? '▣ image' : o.shape ? {circle: '◯ circle', arrow: '↘ arrow', cross: '⌖ crosshair'}[o.shape] : o.text;
    e.onclick = () => { sel = {type: 'text', id: o.id}; T = clamp(T, o.start, o.start + o.dur - .05); seekSource(); refresh(); scrollToT(); };
    if (sel?.type === 'text' && sel.id === o.id) {
      handle(e, 'l', () => { const st = o.start, end = o.start + o.dur; return d => { o.start = clamp(st + d, 0, end - .3); o.dur = end - o.start; }; });
      handle(e, 'r', () => { const du = o.dur; return d => o.dur = Math.max(.3, du + d); });
    }
    texts.appendChild(e);
  }
  track.appendChild(texts);
  if (music) { const m = document.createElement('div'); m.className = 'row audio'; m.textContent = '♪ ' + music.name; track.appendChild(m); }
  scrollToT();
}

// ---------------- orodja ----------------
const clip = () => sel?.type === 'clip' ? P.clips.find(c => c.id === sel.id) : null;
const text = () => sel?.type === 'text' ? P.texts.find(o => o.id === sel.id) : null;
function refresh() {
  relayout();
  T = clamp(T, 0, Math.max(0, layout.total - .001));
  if (sel && !clip() && !text()) sel = null;
  drawTimeline(); seekSource(); save();
  $('nav-main').hidden = !!sel; $('nav-clip').hidden = sel?.type !== 'clip'; $('nav-text').hidden = sel?.type !== 'text';
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
  const c = clip(); if (c) { $('speed').value = c.speed; $('vol').value = c.vol; }
  const o = text(); if (o) { $('ttext').value = o.shape || o.img ? '' : o.text; $('tsize').value = o.size; $('tcolor').value = o.color; $('tstyle').value = o.style; $('tanim').checked = o.anim; }
}
function syncControls() {
  for (const id of ['format', 'look', 'trans', 'mvol', 'sfx', 'bright', 'sat', 'sharp', 'mstart', 'panx', 'insetPos']) $(id).value = P[id];
  for (const id of ['zoom', 'slow', 'shake', 'flash', 'duck', 'mfade', 'ramp', 'freeze']) $(id).checked = P[id];
}
function openPanel(name) { document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === 'p-' + name)); }
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => openPanel(b.dataset.p));
document.querySelectorAll('.done').forEach(b => b.onclick = () => openPanel(''));
$('undo').onclick = () => { stop(); restore(undoStack, redoStack); };
$('redo').onclick = () => { stop(); restore(redoStack, undoStack); };
$('back').onclick = () => { sel = null; openPanel(''); refresh(); };
$('back2').onclick = () => { sel = null; openPanel(''); refresh(); };
$('edit').onclick = () => { const i = itemAt(T); if (i) { sel = {type: 'clip', id: i.c.id}; refresh(); } };

$('split').onclick = () => commit(() => {
  const i = itemAt(T); if (!i) return;
  const k = clamp(Math.round((T - i.start) * PFPS), 0, i.p.times.length - 1), at = i.p.times[k];
  if (at < i.c.a + .15 || at > i.c.b - .15) return status('Move the playhead closer to the middle of the clip.');
  const n = {...i.c, id: nextId++, a: at};
  i.c.b = at; P.clips.splice(P.clips.indexOf(i.c) + 1, 0, n); sel = {type: 'clip', id: n.id};
});
$('del').onclick = () => commit(() => { const c = clip(); if (!c) return; if (P.clips.length === 1) return status('You can’t delete the last clip.'); P.clips.splice(P.clips.indexOf(c), 1); sel = null; });
$('dup').onclick = () => commit(() => { const c = clip(); if (!c) return; const n = {...c, id: nextId++}; P.clips.splice(P.clips.indexOf(c) + 1, 0, n); sel = {type: 'clip', id: n.id}; });
const move = d => () => commit(() => { const c = clip(); if (!c) return; const n = P.clips.indexOf(c), j = n + d; if (j >= 0 && j < P.clips.length) [P.clips[n], P.clips[j]] = [P.clips[j], P.clips[n]]; });
$('left').onclick = move(-1); $('right').onclick = move(1);
$('speed').onchange = () => commit(() => { const c = clip(); if (c) c.speed = +$('speed').value; });
$('vol').onchange = () => commit(() => { const c = clip(); if (c) c.vol = +$('vol').value; });
for (const id of ['format', 'look', 'trans', 'sfx', 'insetPos']) $(id).onchange = () => commit(() => P[id] = $(id).value);
for (const id of ['zoom', 'slow', 'shake', 'flash', 'duck', 'mfade', 'ramp', 'freeze']) $(id).onchange = () => commit(() => P[id] = $(id).checked);
for (const id of ['mvol', 'bright', 'sat', 'sharp', 'mstart', 'panx']) $(id).onchange = () => commit(() => P[id] = +$(id).value);
$('sfx').addEventListener('change', () => { if (P.sfx !== 'none') { actx ||= new AudioContext(); const d = sfxData(P.sfx), b = actx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); const x = actx.createBufferSource(); x.buffer = b; x.connect(actx.destination); x.start(); } });

function addText(extra) {
  stop();
  commit(() => {
    const o = {id: nextId++, text: 'Your text', start: Math.floor(T * 10) / 10, dur: 2.5, x: .5, y: .22, size: 9, color: '#ffffff', style: 'outline', anim: true, ...extra};
    P.texts.push(o); sel = {type: 'text', id: o.id};
  });
}
$('addtext').onclick = () => { addText(); openPanel('text'); $('ttext').select(); };
document.querySelectorAll('[data-sticker]').forEach(b => b.onclick = () => {
  const k = b.dataset.sticker;
  addText(['circle', 'arrow', 'cross'].includes(k) ? {shape: k, color: '#ff3b30', y: .5, text: ''} : {text: k, style: 'box', color: k === 'HEADSHOT' ? '#ffe14a' : '#ff3b30', size: 11, dur: 1.5});
  openPanel('');
});
let textBefore = null;
$('ttext').oninput = () => { const o = text(); if (!o || o.shape) return; textBefore ||= snap(); o.text = $('ttext').value.slice(0, 120); };
$('ttext').onchange = () => { if (textBefore) { undoStack.push(textBefore); redoStack = []; textBefore = null; } refresh(); };
for (const [id, key, num] of [['tsize', 'size', 1], ['tcolor', 'color'], ['tstyle', 'style']]) $(id).onchange = () => commit(() => { const o = text(); if (o) o[key] = num ? +$(id).value : $(id).value; });
$('tanim').onchange = () => commit(() => { const o = text(); if (o) o.anim = $('tanim').checked; });
$('imgf').onchange = async () => {
  const f = $('imgf').files[0]; $('imgf').value = ''; if (!f) return;
  try { const key = f.name + '/' + f.size; images.set(key, await createImageBitmap(f)); addText({img: key, text: '', size: 8, x: .5, y: .12, dur: 4, anim: false}); openPanel('text'); }
  catch (e) { status('Can’t open this image.'); }
};
$('wholething').onclick = () => commit(() => { const o = text(); if (o) { o.start = 0; o.dur = layout.total; } });
$('tedit').onclick = () => openPanel('text');
$('tdel').onclick = () => commit(() => { P.texts = P.texts.filter(o => o !== text()); sel = null; openPanel(''); });
$('tdup').onclick = () => commit(() => { const o = text(); if (!o) return; const n = {...o, id: nextId++, y: clamp(o.y + .1, 0, .95)}; P.texts.push(n); sel = {type: 'text', id: n.id}; });

$('split2').onclick = () => $('split').onclick();
$('mf').onchange = () => {
  const f = $('mf').files[0]; if (!f) return;
  stop(); music = {file: f, name: f.name, el: Object.assign(new Audio(URL.createObjectURL(f)), {loop: true})}; openPanel(''); refresh();
};
$('nomusic').onclick = () => { stop(); music = null; $('mf').value = ''; refresh(); };

// ---------------- uvoz ----------------
async function load(file) {
  const input = new Input({formats: ALL_FORMATS, source: new BlobSource(file)});
  const vt = await input.getPrimaryVideoTrack();
  if (!vt) throw new Error('No video in this file.');
  if (!await vt.canDecode()) throw new Error('The phone can’t open this format.');
  let at = await input.getPrimaryAudioTrack();
  if (at && !await at.canDecode()) at = null;
  const t0 = await vt.getFirstTimestamp();
  const url = URL.createObjectURL(file);
  const [el, alt] = [0, 1].map(() => { const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = url; $('pool').appendChild(v); return v; });
  return {file, name: file.name, el, alt, input, vt, at, t0, dur: await input.computeDuration() - t0, w: await vt.getDisplayWidth(), h: await vt.getDisplayHeight(), thumbs: []};
}
async function thumbs(s) {
  const n = clamp(Math.ceil(s.dur / 3), 8, 60), c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); s.thumbs = Array(n).fill('');
  let k = 0;
  for await (const f of new VideoSampleSink(s.vt).samplesAtTimestamps([...Array(n).keys()].map(i => s.t0 + (i + .5) * s.dur / n))) {
    if (busy) { f?.close(); break; }
    if (f) { const r = Math.max(64 / s.w, 64 / s.h); f.draw(x, (64 - s.w * r) / 2, (64 - s.h * r) / 2, s.w * r, s.h * r); f.close(); s.thumbs[k] = c.toDataURL('image/jpeg', .5); }
    if (++k % 6 === 0 || k === n) drawTimeline();
  }
}
let held = false;
async function addFiles(files) {
  const fresh = !sources.length;
  if (fresh) files = savedOrder(files);
  for (const f of files) {
    status('Opening ' + f.name + '...');
    try {
      const s = await load(f); sources.push(s); held = fresh;
      const c = {id: nextId++, src: sources.length - 1, a: 0, b: s.dur, speed: 1, vol: 100};
      document.body.classList.add('open');
      if (P.clips.length) commit(() => P.clips.push(c)); else { P.clips.push(c); refresh(); }
      status(s.at ? '' : 'This video has no sound (or the phone can’t read it).');
      if (fresh && f === files[files.length - 1]) { held = false; s.el.currentTime = .01; recover(); save(); }
    } catch (e) { status('Error: ' + e.message); }
  }
  held = false;
  for (const s of sources) if (!s.thumbs.length) await thumbs(s);
  save();
  if (fresh && wanted && sources.length && key() !== wanted) status('That is a different video, so this is a new project.');
  wanted = '';
  if (fresh && sources.length) {
    // ze urejen posnetek obdrzi svojo igro, da se delo ne pomesa
    const done = Object.values(P.moments).some(m => m.length), g = done ? null : GAMES.find(g => g.id === pendingGame);
    if (g) P.game = g.id;
    else if (pendingGame && done && P.game && P.game !== pendingGame) status('This video already has a ' + GAMES.find(x => x.id === P.game).name + ' edit.');
    pendingGame = '';
    loadExamples();
    $('killtitle').textContent = 'Kills' + (P.game ? ' · ' + GAMES.find(x => x.id === P.game).name : '');
    if (g) { save(); if (examples.length || builtin().length) await $('find').onclick(); else { openPanel('kill'); status('Add a ' + g.name + ' kill banner once. It is saved for next time.'); } }
  }
}
$('new').addEventListener('click', e => { if (e.target.id !== 'file') { pendingGame = ''; wanted = ''; } });
$('file').onchange = async () => { const f = [...$('file').files]; $('file').value = ''; await addFiles(f); };
$('more').onchange = async () => { const f = [...$('more').files]; $('more').value = ''; stop(); await addFiles(f); };
$('close').onclick = () => {
  if (busy) return;
  if ($('news').style.display === 'flex') return $('newsok').onclick();
  if ($('smoothbox').style.display === 'flex') return closeSmooth();
  stop(); save(); for (const s of sources) for (const v of [s.el, s.alt]) { v.removeAttribute('src'); v.load(); }
  sources.length = 0; $('pool').innerHTML = ''; proxy = null; player.removeAttribute('src'); P = blank(); undoStack = []; redoStack = []; sel = null; T = 0; current = null; music = null;
  syncControls(); openPanel(''); relayout(); document.body.classList.remove('open'); loadExamples(); showHome();
};

// ---------------- analiza: kili, trenutki, samodejno ----------------
function work(t) { busy = true; cancel = false; stop(); $('over').style.display = 'flex'; $('prog').textContent = t; native?.busy(true); }
function idle() { busy = false; $('over').style.display = 'none'; native?.busy(false); }
$('cancel').onclick = () => { cancel = true; $('prog').textContent = 'Cancelling...'; };
const stopIf = () => { if (cancel) throw new Error('Cancelled'); };
const used = () => [...new Set(P.clips.map(c => c.src))];

// novi odseki okoli trenutkov, po vrstnem redu posnetkov
function clipsAround(events, pre, post) {
  const out = [];
  for (const src of Object.keys(events).map(Number)) {
    let last = null;
    for (const [first, end] of events[src]) {
      const a = Math.max(0, first - pre), b = Math.min(sources[src].dur, end + post);
      if (last && a <= last.b) last.b = Math.max(last.b, b); else { last = {id: nextId++, src, a, b, speed: 1, vol: 100}; out.push(last); }
    }
  }
  return out;
}
$('mark').onclick = () => commit(() => {
  const i = itemAt(T); if (!i) return;
  const at = i.p.times[clamp(Math.round((T - i.start) * PFPS), 0, i.p.times.length - 1)];
  (P.moments[i.c.src] ||= []).push(at); P.moments[i.c.src].sort((a, b) => a - b);
  status('Moment marked. "Keep" cuts out everything else.');
});
$('keep').onclick = () => commit(() => {
  const ev = {};
  for (const [src, list] of Object.entries(P.moments)) if (list.length) ev[src] = list.map(m => [m, m]);
  if (!Object.keys(ev).length) return status('Mark moments or find kills first.');
  P.clips = clipsAround(ev, +$('pre').value, +$('post').value); sel = null; T = 0; openPanel('');
});

const TW = 64, TH = 32, VIEW = 960;
let examples = [];
try { examples = JSON.parse(store.get('examples') || '[]'); } catch (e) {}
function viewCanvas(w, h) { const k = VIEW / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); return c; }
// vsaka igra ima svoje shranjene primere
const GAMES = [{id: 'bs', name: 'Blood Strike', find: 'bloodstrike', short: 'BS'}, {id: 'pubg', name: 'PUBG Mobile', find: 'pubg', short: 'PG'}];
// Blood Strike: napisi ob killu so ze vgrajeni (Kill Bonus, KILL CONFIRMED, TEAM WIPE)
const BUILTIN = {bs: [{"rect":[0.6276,0.42889,0.07292,0.03386],"sig":[-0.0182,-0.02,-0.02,-0.0194,-0.0184,-0.018,-0.0185,-0.0179,-0.0189,-0.0193,-0.0194,-0.0195,-0.0202,-0.0176,-0.0174,-0.0188,-0.0199,-0.0198,-0.0182,-0.0204,-0.0197,-0.0189,-0.0163,-0.0122,-0.0098,-0.0121,-0.0141,-0.0148,-0.0141,-0.014,-0.0143,-0.0177,-0.0188,-0.0187,-0.0173,-0.0175,-0.0198,-0.0182,-0.0164,-0.0176,-0.0177,-0.02,-0.0188,-0.0171,-0.0156,-0.0174,-0.0194,-0.0196,-0.0194,-0.0194,-0.0201,-0.0186,-0.0187,-0.0202,-0.0203,-0.0195,-0.0177,-0.0168,-0.0151,-0.0148,-0.0184,-0.0206,-0.0185,-0.0206,-0.0189,-0.019,-0.0201,-0.0199,-0.019,-0.0176,-0.0191,-0.0184,-0.0195,-0.0204,-0.0195,-0.0192,-0.02,-0.0177,-0.0169,-0.0193,-0.02,-0.0186,-0.018,-0.02,-0.0201,-0.0184,-0.0148,-0.0115,-0.0131,-0.0174,-0.019,-0.0191,-0.0175,-0.0175,-0.0175,-0.0185,-0.0197,-0.0202,-0.0177,-0.0165,-0.0168,-0.018,-0.016,-0.0174,-0.0169,-0.0183,-0.0173,-0.017,-0.0163,-0.0176,-0.02,-0.0206,-0.0191,-0.0183,-0.0191,-0.0192,-0.0187,-0.0201,-0.0203,-0.0189,-0.0166,-0.0168,-0.015,-0.0159,-0.02,-0.0193,-0.0172,-0.0206,-0.0186,-0.0194,-0.0185,-0.0133,-0.0175,-0.0174,-0.0187,-0.013,-0.014,-0.02,-0.0175,-0.015,-0.0188,-0.0177,-0.013,-0.0148,-0.0201,-0.0193,-0.0124,-0.0177,-0.0189,-0.0181,-0.0152,-0.0123,-0.0147,-0.0136,-0.014,-0.014,-0.0129,-0.0159,-0.0183,-0.0185,-0.0194,-0.0195,-0.0171,-0.0157,-0.0168,-0.0174,-0.0158,-0.0174,-0.017,-0.0181,-0.0179,-0.0165,-0.0174,-0.0176,-0.0194,-0.0186,-0.0181,-0.0185,-0.0199,-0.0193,-0.0184,-0.0201,-0.0199,-0.0168,-0.0155,-0.017,-0.0157,-0.0169,-0.0194,-0.0193,-0.0177,-0.0206,-0.0184,-0.0169,-0.0104,0.0056,-0.0122,-0.0179,-0.0122,0.0031,0.0019,-0.0182,-0.0092,-0.0005,-0.0139,-0.0134,-0.0026,0.0018,-0.0191,-0.0116,0.0061,-0.0109,-0.0182,-0.0169,-0.018,-0.0143,-0.0121,-0.0018,-0.0017,-0.0012,-0.0028,-0.0105,-0.0173,-0.0183,-0.0193,-0.0198,-0.0163,-0.0148,-0.0169,-0.0174,-0.016,-0.0183,-0.0179,-0.0179,-0.0168,-0.0181,-0.0188,-0.0182,-0.0188,-0.0173,-0.0176,-0.0186,-0.0197,-0.0195,-0.0181,-0.0201,-0.0183,-0.0157,-0.0155,-0.0179,-0.0179,-0.0186,-0.0188,-0.0186,-0.0175,-0.0206,-0.0191,-0.0104,0.0053,0.0228,-0.0086,-0.0192,0.008,0.0037,0.0185,-0.0094,0.0007,0.0123,-0.0079,0.0,0.0035,0.0186,-0.0167,0.0061,0.0217,-0.0035,-0.018,-0.0169,-0.0177,-0.0133,0.0044,0.0003,-0.0003,-0.0023,0.0036,-0.0003,-0.0147,-0.018,-0.0189,-0.0189,-0.0156,-0.0147,-0.0159,-0.0165,-0.0148,-0.0178,-0.0184,-0.0184,-0.0183,-0.0184,-0.0188,-0.0176,-0.0186,-0.0142,-0.0153,-0.0185,-0.0195,-0.0192,-0.0182,-0.0202,-0.0173,-0.0143,-0.016,-0.0178,-0.0186,-0.0191,-0.0189,-0.0178,-0.018,-0.0206,-0.0197,-0.0036,0.0227,0.0295,-0.0008,-0.0151,0.0341,0.0004,0.0355,0.0003,0.0063,0.0135,-0.007,0.0155,0.0047,0.0224,-0.0127,0.0217,0.0222,-0.0017,-0.0173,-0.0163,-0.017,-0.0116,0.0217,-0.008,-0.018,-0.0148,-0.0063,0.009,-0.0016,-0.0179,-0.0192,-0.0184,-0.0139,-0.0142,-0.0164,-0.0172,-0.0136,-0.016,-0.0172,-0.0176,-0.0185,-0.0173,-0.0183,-0.0164,-0.0174,-0.0127,-0.0128,-0.0169,-0.0189,-0.0198,-0.0162,-0.0171,-0.0144,-0.0129,-0.0157,-0.0192,-0.0204,-0.0201,-0.0183,-0.0178,-0.0169,-0.0206,-0.0199,0.0044,0.0275,0.0505,-0.0086,-0.0015,0.0355,0.0318,0.0209,0.0069,0.0068,0.02,-0.0072,0.0295,-0.0034,0.0272,-0.0114,0.0292,0.033,-0.0017,-0.0175,-0.0157,-0.0162,-0.0093,0.0301,-0.0033,-0.0151,-0.015,-0.014,0.012,0.0134,-0.0171,-0.0198,-0.0171,-0.0139,-0.0137,-0.0169,-0.0179,-0.0132,-0.0148,-0.0177,-0.0176,-0.0176,-0.0172,-0.0181,-0.0188,-0.0168,-0.0156,-0.0166,-0.0145,-0.0196,-0.0189,-0.0168,-0.0159,-0.014,-0.0131,-0.0171,-0.0198,-0.0198,-0.0198,-0.0187,-0.0184,-0.0174,-0.0206,-0.0203,0.0136,0.0242,0.0621,-0.0075,0.0198,0.0427,0.0713,-0.0136,0.013,0.0155,0.0429,-0.0029,0.0472,-0.0095,0.0296,-0.0091,0.0388,0.0363,-0.0042,-0.0177,-0.0157,-0.0156,-0.0068,0.0386,-0.0017,0.0093,0.0002,0.0188,0.0081,0.0164,-0.0144,-0.016,-0.0132,-0.0137,-0.0138,-0.0178,-0.0198,-0.0146,-0.0134,-0.0148,-0.018,-0.0192,-0.019,-0.02,-0.02,-0.0145,-0.0189,-0.0151,-0.0111,-0.0194,-0.0164,-0.0201,-0.0185,-0.0163,-0.0182,-0.0198,-0.0197,-0.018,-0.0192,-0.0203,-0.0182,-0.0177,-0.0206,-0.0192,0.0142,0.0264,0.0596,-0.0032,0.0376,0.0126,0.0565,-0.0157,-0.0008,0.0086,0.0275,-0.0102,0.0454,-0.0076,0.0302,-0.0085,0.0414,0.0371,-0.0026,-0.0178,-0.0151,-0.015,-0.0049,0.0415,0.0214,0.0106,0.0029,0.0284,-0.0024,0.0218,-0.0138,-0.0142,-0.014,-0.0143,-0.015,-0.0177,-0.0194,-0.0152,-0.0148,-0.0112,-0.0154,-0.0198,-0.0198,-0.0188,-0.0183,-0.0169,-0.0182,-0.0189,-0.0136,-0.0194,-0.0162,-0.02,-0.0177,-0.0172,-0.019,-0.0201,-0.0186,-0.0182,-0.0195,-0.0191,-0.0193,-0.0182,-0.0206,-0.0175,0.014,0.0284,0.0556,-0.002,0.0694,0.0472,0.0317,-0.0174,-0.0172,-0.0098,-0.0067,-0.0127,0.0422,-0.0054,0.0285,-0.0086,0.0438,0.0369,-0.0009,-0.0187,-0.0151,-0.0148,-0.0023,0.0421,0.0443,-0.0113,-0.014,0.0196,-0.0122,0.0277,-0.0123,-0.0142,-0.0095,0.0013,0.0012,0.0029,-0.0045,-0.0179,-0.02,-0.0018,0.0015,-0.0035,0.0009,-0.0029,-0.0148,-0.0176,-0.0073,-0.0084,-0.0182,-0.0181,-0.0101,-0.0113,-0.0153,-0.0155,-0.0048,0.003,0.0046,-0.0038,-0.0157,-0.02,-0.02,-0.0188,-0.0206,-0.0182,0.0138,0.0295,0.0551,0.0197,0.0421,0.063,0.0167,-0.0169,-0.009,0.0013,0.0095,-0.0119,0.0402,-0.0044,0.0288,-0.0083,0.0447,0.0373,-0.0008,-0.0189,-0.0151,-0.0141,-0.0009,0.0423,0.0479,-0.0136,-0.0162,0.0181,-0.0137,0.0324,-0.0089,-0.0061,0.0048,0.0079,0.0096,0.0198,0.0143,-0.0168,-0.0076,0.0074,0.0074,0.0051,0.0128,0.0167,-0.0102,-0.0053,-0.0035,0.0019,-0.0182,-0.0143,-0.0064,0.0018,-0.0092,-0.0037,0.0078,0.0123,0.0195,0.0121,-0.0102,-0.02,-0.0198,-0.0175,-0.0206,-0.0175,0.0133,0.0294,0.0557,0.0649,0.0029,0.0684,-0.0136,-0.0158,0.0051,0.0027,0.0115,-0.0115,0.0344,-0.004,0.0297,-0.0089,0.0451,0.0374,-0.0003,-0.0195,-0.0163,-0.0147,-0.0,0.0432,0.0482,-0.0017,-0.0037,0.0303,-0.0099,0.0372,-0.0097,0.0134,0.0146,-0.018,-0.0127,0.0019,0.032,-0.0142,0.0075,0.007,-0.0033,-0.0076,-0.0043,0.0212,-0.007,0.0102,-0.0108,0.0096,-0.0194,-0.0057,-0.0083,0.0144,-0.0017,0.0126,0.005,-0.0137,0.0042,0.0193,-0.007,-0.0192,-0.0195,-0.0168,-0.0206,-0.0179,0.0136,0.03,0.0416,0.0668,0.0272,0.0534,-0.006,-0.0155,0.0105,0.0053,0.0153,-0.0099,0.0341,-0.0038,0.0306,-0.009,0.0453,0.0375,0.0003,-0.0199,-0.0164,-0.0144,0.0006,0.0425,0.0362,0.0034,0.0039,0.0316,-0.0072,0.0374,-0.0052,0.0269,0.0018,-0.0035,0.0098,-0.0031,0.0523,-0.0118,0.0166,0.0081,-0.0077,-0.0134,-0.001,0.0224,-0.0045,0.0181,-0.0141,0.0198,-0.0174,0.0019,-0.0084,0.0245,0.0063,0.0161,-0.0098,-0.0029,0.0037,0.0286,-0.0037,-0.0182,-0.0193,-0.0159,-0.0206,-0.0178,0.0138,0.0321,0.0177,0.0385,0.058,0.004,-0.0108,-0.0181,0.0156,0.0082,0.0157,-0.0079,0.0375,-0.0032,0.0303,-0.0091,0.0457,0.0376,0.0004,-0.0204,-0.0176,-0.0145,0.0015,0.042,0.0178,-0.0029,-0.0016,0.0155,0.0001,0.0364,0.0032,0.0309,0.004,0.0044,0.0091,0.019,0.0581,-0.0111,0.0216,0.0009,0.0003,0.005,0.0105,0.0225,-0.0038,0.0249,-0.016,0.0259,-0.0148,0.0114,-0.0148,0.0265,0.0153,0.008,-0.0002,-0.0051,0.0293,0.0355,0.0037,-0.0182,-0.0195,-0.0156,-0.0206,-0.0178,0.0146,0.034,-0.0013,0.0161,0.0709,-0.0169,-0.0118,-0.0164,0.0179,0.0068,0.0172,-0.0025,0.0442,-0.0032,0.0301,-0.0092,0.0455,0.0377,0.0004,-0.0204,-0.0182,-0.0148,0.0031,0.0422,0.003,-0.004,-0.0018,0.006,0.0059,0.0346,0.0076,0.0299,0.0137,0.0069,0.0038,0.0396,0.0577,-0.0113,0.0227,-0.0084,0.0216,0.0098,0.0153,0.0228,-0.0025,0.0275,-0.0156,0.0288,-0.0128,0.0159,-0.0163,0.0273,0.0206,0.0023,0.0111,-0.0038,0.0278,0.051,0.007,-0.0174,-0.0186,-0.0158,-0.0206,-0.0188,0.0146,0.0332,-0.0192,-0.007,0.0578,-0.0064,-0.0145,-0.0157,0.0134,0.0016,0.022,-0.0018,0.047,-0.0048,0.0298,-0.0094,0.0454,0.0376,0.0003,-0.0204,-0.0189,-0.0159,0.0041,0.0432,-0.0112,-0.0137,-0.0098,-0.0093,0.0175,0.0245,0.0102,0.0249,0.0223,-0.0002,-0.0054,0.0454,0.0579,-0.0105,0.0216,-0.0172,0.0231,0.0046,0.0189,0.0236,-0.0026,0.0272,-0.0154,0.0325,-0.0114,0.0173,-0.0168,0.0261,0.0239,-0.0022,0.0163,-0.0041,0.0034,0.0206,-0.0142,-0.018,-0.0182,-0.0159,-0.0206,-0.0191,0.0146,0.0335,-0.0189,0.0193,0.0675,0.0031,-0.0172,-0.0151,0.0106,-0.0018,0.0245,-0.0019,0.0478,-0.0065,0.0297,-0.0097,0.0454,0.0375,0.0003,-0.0204,-0.0195,-0.017,0.0053,0.0435,-0.0044,0.0204,0.0295,0.0294,0.0229,0.0354,0.0117,0.0213,0.0253,-0.0041,-0.0098,0.047,0.0603,-0.0109,0.021,-0.0115,0.0226,0.003,0.0233,0.0252,-0.0034,0.0271,-0.0156,0.0359,-0.0095,0.0193,-0.0179,0.0283,0.0223,0.0073,0.0089,0.019,0.0057,0.0067,-0.0103,-0.0182,-0.0182,-0.0165,-0.0206,-0.0193,0.0155,0.0299,0.0074,0.0353,0.0521,0.0106,-0.0168,-0.0148,0.0112,-0.0014,0.0256,-0.0014,0.0482,-0.0069,0.0297,-0.0093,0.0454,0.0376,0.0003,-0.02,-0.0195,-0.0182,0.0065,0.0431,0.0322,0.0187,0.0115,0.0387,-0.0063,0.0415,0.011,0.0201,0.0237,-0.0031,-0.008,0.0499,0.0609,-0.0139,0.0202,-0.0147,0.0211,-0.0044,0.026,0.0243,-0.0033,0.0272,-0.0158,0.0396,-0.0093,0.0209,-0.0198,0.0279,0.009,0.0155,-0.0133,0.0051,0.008,0.0123,-0.0131,-0.0182,-0.0182,-0.0174,-0.0206,-0.0198,0.0149,0.029,0.028,0.0514,0.0581,0.0327,-0.0085,-0.0143,0.0121,-0.0003,0.026,-0.0016,0.0488,-0.0069,0.0303,-0.0086,0.0466,0.0376,0.0012,-0.0198,-0.0197,-0.0197,0.0071,0.0432,0.0559,0.0002,-0.0092,0.0348,0.0039,0.0415,0.0109,0.0186,0.021,-0.0019,-0.0067,0.051,0.0597,-0.0165,0.0202,-0.016,0.0232,-0.0046,0.0296,0.0236,-0.0032,0.0277,-0.0156,0.0425,-0.0086,0.0219,-0.0174,0.0268,-0.002,0.018,0.0216,0.0215,0.0047,0.0326,-0.0043,-0.0179,-0.0182,-0.0174,-0.0206,-0.0204,0.015,0.0275,0.0401,0.0366,0.0048,0.0423,-0.0012,-0.0176,0.0115,0.0005,0.0258,-0.0017,0.0486,-0.0069,0.031,-0.0084,0.0472,0.0382,0.001,-0.0191,-0.0198,-0.0199,0.0075,0.0427,0.0555,-0.0064,-0.0119,0.0307,-0.0013,0.0423,0.0117,0.0187,0.0204,-0.0011,-0.0057,0.0511,0.0609,-0.0171,0.0203,-0.015,0.0245,-0.0066,0.0314,0.0199,-0.0028,0.0282,-0.0159,0.0451,-0.0089,0.0214,-0.0166,0.0278,-0.011,-0.0034,0.0094,0.012,0.0001,0.0392,0.005,-0.0177,-0.0183,-0.0177,-0.0206,-0.0202,0.0149,0.0264,0.0496,0.0167,0.03,0.0416,0.0195,-0.0169,0.0123,0.0011,0.025,-0.0017,0.0476,-0.0066,0.0327,-0.0077,0.0482,0.0385,0.0016,-0.0183,-0.0189,-0.0196,0.0082,0.0423,0.0545,-0.0045,-0.0159,0.0245,-0.0008,0.0454,0.014,0.0198,0.0198,0.0004,-0.0049,0.0564,0.0658,-0.0156,0.0217,-0.0152,0.0243,-0.0091,0.0303,0.0189,-0.0008,0.031,-0.0148,0.0468,-0.0075,0.0286,-0.0112,0.0296,-0.0153,-0.0064,0.0044,0.0053,0.0361,0.035,0.0092,-0.0182,-0.0183,-0.018,-0.0206,-0.02,0.0153,0.0268,0.05,-0.0013,0.0364,0.0097,0.0365,-0.013,0.0125,0.0016,0.0239,-0.0018,0.0473,-0.006,0.0338,-0.008,0.0497,0.0388,0.0026,-0.0186,-0.0189,-0.0195,0.0082,0.0413,0.0461,0.0019,-0.0166,0.0212,0.0009,0.0461,0.0147,0.022,0.0198,0.0017,0.0012,0.044,0.0616,-0.0159,0.0241,-0.015,0.0259,-0.0063,0.0319,0.0218,-0.0002,0.0319,-0.0137,0.046,-0.0028,0.0292,-0.0071,0.0278,-0.0014,-0.0056,0.0033,-0.0116,0.046,0.0336,0.0045,-0.0185,-0.0181,-0.0179,-0.0206,-0.02,0.0163,0.0269,0.0504,-0.0156,0.0316,0.0062,0.0416,0.0059,0.012,0.0016,0.023,-0.0026,0.0454,-0.006,0.0349,-0.0084,0.0504,0.039,0.0032,-0.0188,-0.0192,-0.0196,0.009,0.0417,0.0424,0.0318,0.0278,0.0615,0.0213,0.0498,0.0149,0.0269,0.0207,0.0284,0.042,0.055,0.0578,-0.0069,0.026,-0.0142,0.0286,-0.0049,0.0332,0.0235,-0.0009,0.0316,-0.0022,0.0556,0.0388,0.0577,0.0076,0.0257,0.0119,-0.0137,0.0181,0.018,0.0785,0.0356,0.003,-0.0182,-0.0179,-0.0175,-0.0206,-0.0203,0.016,0.0266,0.0503,-0.0177,0.0115,0.0335,0.0306,0.0217,0.0117,0.0015,0.0222,-0.0026,0.0456,-0.0056,0.0353,-0.0085,0.051,0.0389,0.004,-0.0185,-0.0192,-0.0197,0.0085,0.0452,0.016,0.0112,0.0207,0.0339,0.0067,0.0456,0.0121,0.0326,-0.0049,0.0166,0.0284,0.0222,0.0656,0.0006,0.0266,-0.0158,0.0289,-0.0052,0.0342,0.0238,-0.0003,0.0213,0.0178,0.0268,0.0305,0.0307,0.0154,0.0291,0.011,0.0029,-0.0022,0.01,0.044,0.0476,-0.0031,-0.0184,-0.0177,-0.0165,-0.0206,-0.0186,0.0143,0.0368,0.0804,-0.0168,-0.0082,0.0476,0.0434,0.0327,0.0124,0.0111,0.042,0.0028,0.0439,0.0171,0.056,-0.0086,0.0545,0.0618,0.0115,-0.0187,-0.0197,-0.02,0.0086,0.0561,0.0227,0.0108,0.0044,0.0062,0.0406,0.0671,0.0103,0.0458,0.0166,0.0103,0.0106,0.0157,0.1059,0.0012,0.0295,-0.0003,0.046,-0.0053,0.0403,0.0465,0.01,0.0173,0.0447,0.0208,0.0153,0.0076,0.0476,0.0485,0.0105,0.0275,0.0114,0.0048,0.0109,0.0901,-0.0062,-0.0185,-0.0169,-0.0164,-0.0206,-0.0186,0.0035,0.017,0.0539,-0.0132,-0.0155,0.023,0.0262,0.0235,0.0021,0.0001,0.0284,-0.0046,0.0204,0.0142,0.0362,-0.0116,0.0348,0.0454,0.0055,-0.0191,-0.0199,-0.0201,0.0012,0.0322,0.0146,0.0134,0.0099,0.017,0.0425,0.0406,-0.0003,0.0285,0.0221,0.01,0.0053,0.0243,0.0728,-0.0009,0.0157,-0.0009,0.0303,-0.0111,0.0236,0.0347,0.0044,0.0055,0.0338,0.0153,0.0132,0.0176,0.0332,0.0314,-0.0004,0.0176,0.0112,0.0082,0.015,0.0601,-0.0133,-0.0177,-0.0164,-0.0168,-0.0206,-0.0188,-0.0067,-0.0069,0.0113,-0.0115,-0.0196,-0.0052,-0.0076,0.005,-0.0078,-0.0145,0.003,-0.0175,-0.0032,-0.0023,0.007,-0.0142,0.0144,0.0256,-0.0022,-0.0192,-0.0203,-0.0201,-0.0057,0.0074,-0.0005,0.0005,-0.0015,0.0087,0.0224,-0.0086,-0.0118,0.0027,0.0086,-0.0008,0.0067,0.0108,0.0185,-0.0032,0.001,-0.0075,0.0115,-0.0138,0.0056,0.0143,-0.0069,-0.0078,0.008,0.0007,-0.0035,0.0071,-0.0006,0.0054,-0.0106,-0.0016,-0.0046,-0.0069,0.0062,-0.0012,-0.0136,-0.0177,-0.0173,-0.0156,-0.0206,-0.018,-0.0127,-0.0163,-0.0104,-0.0124,-0.0203,-0.0169,-0.0154,-0.0076,-0.0148,-0.0139,-0.0108,-0.02,-0.0137,-0.0074,-0.0082,-0.0167,-0.0035,0.0075,-0.0094,-0.0186,-0.0204,-0.0189,-0.0121,-0.0056,-0.0078,-0.0065,-0.0091,-0.0,0.0047,-0.0179,-0.0152,-0.0118,-0.0041,-0.007,0.0017,-0.0018,-0.0063,-0.0064,-0.0087,-0.009,-0.0018,-0.0151,-0.0054,-0.0017,-0.0177,-0.0112,-0.0056,-0.0069,-0.0107,0.0003,-0.0052,-0.0125,-0.0161,-0.0122,-0.0116,-0.0147,-0.0052,-0.0163,-0.0132,-0.0176,-0.0164,-0.017,-0.0206,-0.0183,-0.0171,-0.0191,-0.0173,-0.0169,-0.0202,-0.02,-0.0197,-0.0178,-0.0188,-0.0166,-0.0175,-0.0192,-0.017,-0.0051,-0.0191,-0.0191,-0.0183,-0.0124,-0.0174,-0.019,-0.0196,-0.0192,-0.0174,-0.0135,-0.0127,-0.011,-0.0153,-0.0107,-0.0121,-0.0179,-0.0183,-0.0179,-0.0142,-0.0142,-0.0128,-0.0148,-0.0177,-0.0078,-0.0131,-0.0081,-0.0128,-0.0176,-0.0133,-0.0152,-0.015,-0.0165,-0.0189,-0.0137,-0.017,-0.0072,-0.0115,-0.0127,-0.0175,-0.0175,-0.0153,-0.0172,-0.0151,-0.0187,-0.0174,-0.017,-0.0157,-0.0177,-0.0206,-0.0179,-0.0188,-0.0198,-0.016,-0.0172,-0.0204,-0.0198,-0.0185,-0.0188,-0.019,-0.0177,-0.0183,-0.0186,-0.0192,-0.0088,-0.018,-0.0181,-0.0168,-0.0177,-0.0193,-0.0193,-0.0194,-0.019,-0.0198,-0.0189,-0.0174,-0.014,-0.0196,-0.0164,-0.0161,-0.0195,-0.0192,-0.0187,-0.0188,-0.02,-0.0162,-0.0147,-0.0186,-0.0119,-0.0161,-0.0113,-0.0192,-0.0194,-0.0174,-0.0172,-0.0119,-0.0194,-0.0154,-0.0156,-0.0189,-0.0099,-0.006,-0.0109,-0.0165,-0.0189,-0.0165,-0.0189,-0.0186,-0.0182,-0.0186,-0.0164,-0.0156,-0.0176,-0.0206,-0.0186,-0.0184,-0.0203,-0.018,-0.0167,-0.0197,-0.0194,-0.0194,-0.0191,-0.0192,-0.0183,-0.0177,-0.0176,-0.016,-0.0158,-0.0197,-0.0181,-0.018,-0.0185,-0.0197,-0.0197,-0.0198,-0.0186,-0.0197,-0.02,-0.0184,-0.0137,-0.0186,-0.0186,-0.0159,-0.0189,-0.0183,-0.018,-0.0188,-0.0175,-0.019,-0.0145,-0.0181,-0.0153,-0.0198,-0.0167,-0.0197,-0.0192,-0.0171,-0.0162,-0.0127,-0.0185,-0.0159,-0.017,-0.0179,-0.0144,-0.0096,-0.0147,-0.019,-0.0175,-0.0183,-0.0197,-0.0197,-0.019,-0.0186,-0.016,-0.015,-0.0168,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206,-0.0206]},{"rect":[0.4625,0.20203,0.07396,0.02483],"sig":[-0.0137,-0.0197,-0.021,-0.021,-0.0209,-0.0216,-0.0218,-0.0209,-0.0222,-0.0135,-0.0174,-0.0214,-0.0209,-0.0177,-0.019,-0.0195,-0.0211,-0.0201,-0.0196,-0.0176,-0.0144,-0.0072,-0.0207,-0.0228,-0.0192,-0.0104,-0.0185,-0.0201,-0.0159,-0.0134,0.0141,-0.0009,-0.0001,0.0139,0.0225,-0.0045,-0.0198,-0.0203,-0.0213,-0.0207,-0.0213,-0.0201,-0.0197,-0.0211,-0.0228,-0.0207,-0.0163,-0.0172,-0.0171,-0.0194,-0.0205,-0.0229,-0.0221,-0.0214,-0.0138,0.001,0.0013,-0.009,-0.0164,-0.02,-0.0199,-0.0188,-0.019,-0.0235,-0.0134,-0.0204,-0.0214,-0.0211,-0.0217,-0.022,-0.022,-0.0209,-0.0222,-0.0133,-0.019,-0.023,-0.0218,-0.0225,-0.0192,-0.0195,-0.023,-0.0219,-0.0192,-0.0131,-0.0146,-0.0049,-0.0206,-0.0228,-0.0179,-0.0112,-0.0191,-0.0193,-0.0155,-0.0168,0.0024,-0.0089,-0.0029,0.0025,0.0141,-0.0109,-0.0208,-0.0214,-0.0212,-0.0218,-0.0212,-0.0207,-0.0203,-0.0218,-0.0228,-0.0214,-0.0182,-0.0187,-0.0179,-0.0178,-0.0214,-0.0225,-0.0227,-0.0186,-0.0095,-0.0007,-0.0038,-0.0133,-0.0178,-0.0186,-0.022,-0.0209,-0.0198,-0.0235,-0.0128,-0.0195,-0.0213,-0.0208,-0.0213,-0.022,-0.0226,-0.0207,-0.0222,-0.0132,-0.019,-0.0204,-0.0211,-0.0193,-0.019,-0.0185,-0.0212,-0.0212,-0.0192,-0.0093,-0.0166,-0.0005,-0.0175,-0.0226,-0.0166,-0.0114,-0.0202,-0.0201,-0.0142,-0.0197,-0.008,-0.013,-0.0101,-0.0126,0.003,-0.0206,-0.0214,-0.0222,-0.022,-0.022,-0.0228,-0.022,-0.0205,-0.0199,-0.0194,-0.0201,-0.0194,-0.019,-0.0185,-0.0165,-0.0201,-0.0223,-0.0207,-0.0144,-0.0035,-0.0004,-0.0092,-0.0188,-0.0162,-0.0164,-0.0202,-0.0195,-0.0206,-0.0235,-0.0136,-0.0193,-0.0225,-0.0222,-0.022,-0.0218,-0.0227,-0.0218,-0.0226,-0.013,-0.0191,-0.0188,-0.0187,-0.0158,-0.0174,-0.0157,-0.0212,-0.0216,-0.0193,-0.0068,-0.0188,0.0018,-0.0126,-0.0218,-0.0148,-0.0133,-0.0213,-0.0198,-0.0137,-0.0218,-0.015,-0.0176,-0.0211,-0.0189,-0.0045,-0.0185,-0.0187,-0.0195,-0.0195,-0.0193,-0.0193,-0.0196,-0.0191,-0.0174,-0.0163,-0.0188,-0.0207,-0.0195,-0.0197,-0.0174,-0.0196,-0.0207,-0.0195,-0.0109,-0.0014,-0.0061,-0.0166,-0.0227,-0.0177,-0.0153,-0.0179,-0.0194,-0.0224,-0.0235,-0.0138,-0.0174,-0.0214,-0.0222,-0.0222,-0.0212,-0.0229,-0.0221,-0.0221,-0.0109,-0.0175,-0.0179,-0.0137,-0.0152,-0.0133,-0.0157,-0.0204,-0.0218,-0.0195,-0.0075,-0.0162,0.0028,-0.0078,-0.0218,-0.0143,-0.0139,-0.0207,-0.0194,-0.014,-0.0207,-0.0162,-0.0177,-0.0218,-0.0195,-0.0068,-0.0171,-0.0181,-0.0192,-0.0187,-0.0187,-0.0187,-0.0185,-0.0163,-0.0155,-0.0123,-0.0179,-0.0213,-0.0184,-0.0192,-0.0176,-0.0199,-0.0203,-0.019,-0.0072,-0.0009,-0.0081,-0.0187,-0.021,-0.02,-0.0161,-0.0175,-0.0195,-0.022,-0.0235,-0.0153,-0.0183,-0.0123,-0.0211,-0.015,-0.017,-0.0163,-0.0197,-0.0223,0.0039,-0.0154,-0.0175,-0.0098,-0.0123,-0.0081,-0.0126,-0.0175,-0.0205,-0.02,-0.0092,0.0003,0.0075,0.0053,-0.0155,-0.0101,-0.0021,-0.0095,-0.0067,-0.0064,-0.019,-0.0058,-0.0095,-0.0168,-0.0119,-0.0078,-0.0092,-0.0071,-0.0088,-0.0112,-0.0157,-0.0113,-0.019,-0.0073,-0.0058,0.0008,-0.003,-0.0204,-0.0092,-0.0057,-0.0183,-0.0187,-0.0049,-0.0102,0.0018,0.0114,-0.0051,-0.0124,-0.0161,-0.0172,-0.0083,-0.0072,-0.0075,-0.0204,-0.0235,-0.0141,-0.0069,0.004,-0.0127,-0.0038,-0.0097,-0.0079,-0.0111,-0.0077,0.0356,-0.014,-0.0153,-0.0037,-0.0099,0.0012,-0.0099,-0.015,-0.0164,-0.0175,0.003,0.0126,0.0115,0.0216,-0.0068,0.0032,0.0102,0.0029,0.0126,0.0074,-0.008,0.002,0.0043,-0.0062,0.0007,-0.0143,0.0007,0.0075,0.0061,0.002,-0.0081,0.0051,-0.0092,0.0053,0.0067,0.0112,0.0266,-0.0111,-0.0037,0.0228,-0.0199,-0.0046,0.0134,0.0007,0.019,0.0198,0.002,0.0044,-0.009,-0.0052,0.0012,0.003,0.0138,-0.0159,-0.0235,-0.0115,0.0111,0.0171,-0.0012,0.0004,-0.0093,-0.0056,-0.0035,0.0214,0.0649,-0.0173,-0.0128,0.0069,-0.015,0.0119,-0.0125,-0.0158,-0.0142,-0.0137,0.0226,0.0031,0.0036,0.0288,-0.0032,0.0228,0.0038,0.0005,0.02,0.0171,0.0114,-0.0024,0.0135,0.008,0.0102,-0.0046,0.0031,0.0052,0.008,0.0077,-0.0015,0.0197,0.0095,0.0085,0.003,0.0019,0.0496,0.0034,0.0038,0.0448,-0.0188,0.0209,0.0194,0.0043,0.0355,0.0067,-0.004,0.0131,-0.008,0.0053,-0.0033,-0.0016,0.0297,-0.0104,-0.0235,-0.0092,0.0254,0.0243,0.0145,0.0,-0.0109,-0.0085,-0.0001,0.0459,0.0784,-0.0209,-0.0128,0.0154,-0.0173,0.0165,-0.013,-0.018,-0.0123,-0.0078,0.0367,-0.0136,-0.0007,0.0242,-0.0043,0.0397,-0.0182,-0.0039,0.0134,0.0244,0.0255,-0.0071,0.018,0.0178,0.0096,0.0038,-0.0031,-0.0144,0.0008,0.0065,-0.0032,0.025,0.0254,0.0028,-0.0139,-0.0107,0.0589,0.0157,0.0013,0.0593,-0.0101,0.0455,0.0162,0.0013,0.0459,-0.0066,-0.014,0.0153,-0.0074,0.0069,-0.0211,-0.0121,0.0304,-0.0066,-0.0235,-0.0075,0.0332,0.0199,0.0139,0.0045,0.0005,-0.0105,0.0012,0.0556,0.0807,-0.0218,-0.013,0.0184,-0.0173,0.0219,-0.0159,-0.0199,-0.014,-0.0039,0.0425,-0.005,0.0024,0.0247,-0.0089,0.0354,-0.0028,0.0171,0.0105,0.0302,0.0336,-0.0131,0.0207,0.0193,0.0124,0.0134,-0.0159,0.0055,0.0125,0.0083,0.0053,0.0243,0.0311,-0.0174,0.0044,0.0272,0.059,0.018,0.0092,0.0611,-0.0087,0.0514,0.0117,-0.0023,0.0404,0.0103,-0.0024,0.0217,0.0031,0.0053,-0.0037,0.0083,0.0331,-0.0047,-0.0235,-0.0069,0.0365,0.0169,0.0098,0.0144,0.009,-0.0106,0.0012,0.0564,0.0819,-0.0214,-0.0128,0.0193,-0.0157,0.0238,-0.017,-0.0204,-0.0157,-0.0003,0.0415,0.0183,0.0172,0.0119,-0.013,0.0231,0.0174,0.0311,0.0067,0.038,0.0369,-0.0147,0.0253,0.0181,0.0152,0.0168,-0.0132,0.0171,0.0131,0.0032,0.0095,0.024,0.0309,-0.0109,0.0158,0.0602,0.0607,0.0164,0.02,0.0635,-0.0079,0.051,0.0151,-0.0002,0.0328,0.0244,0.0024,0.0153,0.0112,-0.0028,0.0084,0.0286,0.0296,-0.0023,-0.0235,-0.0057,0.0402,0.0117,-0.0023,0.0345,0.0149,-0.0099,0.001,0.0566,0.082,-0.0208,-0.0128,0.0185,-0.0126,0.0217,-0.02,-0.0194,-0.018,0.0017,0.0408,0.0462,0.0052,-0.0107,-0.0087,0.0031,0.0323,0.0151,0.0202,0.0395,0.0399,-0.0173,0.026,0.0214,0.0166,0.0168,0.0006,0.0153,-0.0116,0.0045,0.0122,0.0242,0.0309,0.0115,0.0047,0.0654,0.0628,0.0153,0.0337,0.0568,-0.0102,0.0461,0.0145,-0.0013,0.0229,0.0332,-0.0141,-0.0156,0.0094,-0.0144,0.0097,0.0293,0.0184,-0.0007,-0.0235,-0.0052,0.0445,0.0128,-0.0181,0.0354,0.021,-0.0109,0.0022,0.0574,0.0824,-0.0202,-0.013,0.0197,-0.0128,0.0207,-0.0202,-0.0199,-0.0207,0.0038,0.0408,0.0513,-0.0036,-0.0093,-0.004,0.0002,0.0343,0.0093,0.0252,0.0402,0.0378,-0.0198,0.0198,0.0179,0.0196,0.0191,-0.0069,0.0219,0.0029,0.005,0.0143,0.0233,0.0305,0.0093,0.01,0.073,0.0637,0.0112,0.0364,0.049,-0.0107,0.0432,0.0159,-0.0017,0.0235,0.0311,-0.0063,-0.0012,0.0086,-0.0164,0.0109,0.0315,0.0165,-0.0007,-0.0235,-0.0046,0.0506,0.0122,0.0026,0.0227,0.0261,-0.0109,0.0014,0.0574,0.0828,-0.0198,-0.012,0.0183,-0.0134,0.0186,-0.0211,-0.0187,-0.0149,0.0045,0.0395,0.0499,-0.0129,-0.0138,0.0069,-0.002,0.0315,0.0045,0.028,0.0398,0.0342,-0.0159,0.0107,0.0067,0.0226,0.0202,-0.0229,0.0141,0.0052,-0.009,0.0167,0.0229,0.0305,0.0003,0.0049,0.0607,0.0635,0.0027,0.0354,0.033,-0.015,0.0371,0.0184,-0.0043,0.0271,0.0188,-0.0071,0.0091,0.0059,-0.0171,0.0124,0.0338,0.0159,-0.0011,-0.0235,-0.0035,0.0557,0.009,0.0174,0.0035,0.028,-0.0118,0.0017,0.058,0.0829,-0.0195,-0.013,0.0191,-0.0138,0.0175,-0.0218,-0.0208,-0.0121,0.0062,0.0386,0.0483,-0.0209,-0.0146,0.0134,-0.0,0.028,0.0014,0.0278,0.0385,0.0316,-0.0119,0.011,-0.0059,0.0292,0.0211,-0.0105,0.0005,-0.0064,-0.0045,0.02,0.0231,0.0307,-0.0073,0.0028,0.0609,0.0718,-0.0065,0.0305,0.019,-0.0142,0.036,0.0214,-0.0039,0.0304,0.005,-0.0176,0.01,0.0043,-0.018,0.0129,0.0338,0.0145,-0.0011,-0.0235,-0.0029,0.0568,0.0089,0.0224,-0.0004,0.0293,-0.0121,0.002,0.0585,0.0832,-0.019,-0.0123,0.0178,-0.0124,0.0164,-0.0213,-0.021,-0.0147,0.0049,0.0375,0.0486,-0.0195,-0.0164,0.0134,0.0025,0.0271,0.0003,0.028,0.0397,0.0288,-0.0174,-0.0003,-0.0056,0.0337,0.0219,-0.015,-0.0002,-0.0053,-0.0068,0.0171,0.0233,0.0311,-0.0156,-0.0096,0.0288,0.0618,-0.0061,0.0261,0.0056,-0.0169,0.0229,0.0218,-0.0081,0.0281,0.0061,-0.0142,0.0121,0.0065,-0.018,0.0137,0.0328,0.0146,-0.0019,-0.0235,-0.0022,0.0575,0.0101,0.0233,-0.0012,0.0304,-0.0121,0.0023,0.0592,0.0832,-0.019,-0.012,0.0183,-0.0115,0.0167,-0.021,-0.0206,-0.0192,0.0038,0.0357,0.0492,-0.0161,-0.0146,0.015,0.0058,0.0252,0.0002,0.0282,0.0397,0.0266,-0.0176,-0.0082,-0.001,0.0383,0.0214,-0.0205,-0.0012,-0.0059,-0.0115,0.0145,0.0231,0.0302,-0.023,-0.0122,0.0043,0.0534,-0.0047,0.0231,-0.0024,-0.0128,0.0125,0.0219,-0.0109,0.0279,0.0096,-0.0122,0.0096,0.0091,-0.0163,0.0145,0.0331,0.0157,-0.0035,-0.0235,-0.0022,0.0585,0.0179,0.029,0.0112,0.0337,-0.0116,0.0019,0.0602,0.0832,-0.0155,-0.0123,0.0184,-0.01,0.0184,-0.022,-0.02,-0.0214,-0.0029,0.0333,0.0502,-0.0136,-0.0054,0.0273,0.0071,0.0232,0.0009,0.0267,0.0402,0.0241,-0.0135,-0.0111,0.0031,0.0412,0.0191,-0.0173,-0.0043,-0.0013,-0.0084,0.0061,0.0235,0.0302,-0.0156,0.0047,0.0216,0.033,-0.0009,0.0193,-0.0136,-0.0078,-0.0071,0.0218,-0.0183,0.0236,0.0146,-0.0028,0.0091,0.0124,-0.0179,0.0149,0.0316,0.0172,-0.0062,-0.0235,-0.0022,0.0519,0.0168,0.0109,0.026,0.0314,-0.0111,0.0026,0.0602,0.079,-0.0172,-0.0137,0.0192,-0.0134,0.0224,-0.0223,-0.0191,-0.0198,-0.0045,0.0342,0.0506,-0.0182,-0.0054,0.0159,0.0062,0.0251,0.0014,0.0268,0.0412,0.0246,-0.0088,-0.0054,0.0093,0.0464,0.0192,-0.0112,0.0035,-0.0007,-0.0076,0.0062,0.0223,0.0295,-0.0183,0.002,0.0014,0.0424,0.0043,0.0148,-0.0096,-0.005,-0.0037,0.0177,-0.0177,0.0214,0.0247,-0.005,0.0041,0.0142,-0.0201,0.0157,0.0335,0.017,-0.0052,-0.0235,-0.0031,0.044,0.0125,-0.0144,0.0369,0.0266,-0.0109,0.0029,0.0596,0.0717,-0.0165,-0.0167,0.0195,-0.0175,0.0258,-0.0188,-0.0172,-0.0171,-0.0087,0.0347,0.0503,-0.0009,-0.0078,-0.0043,0.0031,0.0267,0.0024,0.0269,0.0423,0.0248,-0.0025,-0.0009,0.0162,0.0509,0.0187,-0.0039,0.0094,-0.006,0.0017,0.0065,0.0218,0.0295,-0.0028,-0.0068,0.0199,0.0517,0.0091,0.0096,-0.0051,-0.005,-0.0018,0.0133,-0.0175,0.0181,0.0367,-0.008,-0.004,0.0155,-0.0228,0.0148,0.0344,0.0157,-0.005,-0.0235,-0.0036,0.0373,0.0031,0.0055,0.038,0.0311,-0.0098,0.0031,0.0609,0.0717,0.0068,0.0084,0.0324,-0.0199,0.0445,0.0169,0.0049,-0.0126,-0.0129,0.0346,0.0516,0.0452,0.0012,-0.0099,-0.0002,0.0395,0.0313,0.0461,0.0525,0.0248,0.0046,0.0024,0.0328,0.0583,0.0177,0.002,0.01,-0.0208,0.0015,0.0068,0.022,0.029,0.0104,-0.0195,0.0371,0.0556,0.0185,0.0045,-0.0021,0.0046,0.0128,0.0093,-0.0161,0.0162,0.0516,0.0143,0.004,0.0236,-0.0193,0.0314,0.0625,0.0171,-0.001,-0.0235,-0.003,0.0364,0.0169,0.0124,0.0211,0.0164,-0.01,0.0029,0.0663,0.0513,-0.0001,0.0095,0.0169,-0.0059,0.0254,0.0226,0.0096,-0.0168,-0.013,0.0371,0.0212,0.0274,0.0077,-0.0083,0.0118,0.0204,0.0179,0.0141,0.0421,0.0225,0.0058,-0.0052,0.034,0.0496,0.0185,0.0024,0.0098,-0.0203,0.0017,0.0068,0.0211,0.0293,0.013,-0.0104,0.0474,0.048,0.0095,0.0019,0.0104,-0.0008,0.0241,0.0061,-0.0177,0.0232,0.0277,0.0022,0.0142,0.0169,-0.0069,0.0178,0.0316,0.0224,-0.0019,-0.0235,-0.0026,0.0373,0.0319,0.0207,0.0104,0.0053,-0.0073,0.0052,0.0714,0.0334,-0.0061,0.0176,0.0027,0.0124,0.0081,0.0279,0.0242,-0.0189,-0.0126,0.0397,-0.0024,0.0145,0.0185,-0.0071,0.0226,0.0011,0.0047,-0.0092,0.0383,0.022,0.0112,-0.0095,0.0383,0.047,0.0202,0.0057,0.0117,-0.02,0.0014,0.0089,0.0242,0.0292,0.0193,-0.002,0.0577,0.0458,0.0029,0.0013,0.0258,-0.0024,0.0367,0.0064,-0.016,0.0315,0.0032,0.0045,0.0224,0.0112,0.004,0.0047,0.0061,0.0265,-0.0009,-0.0235,-0.0028,0.0366,0.056,0.0181,0.0053,-0.0061,-0.0002,0.011,0.0732,0.044,-0.0051,0.0265,-0.0084,0.035,0.0059,0.0307,0.0326,-0.0221,-0.0133,0.0398,0.0027,0.0037,0.0442,0.0029,0.0342,0.0029,-0.0026,0.0259,0.0343,0.0198,0.0202,-0.014,0.0356,0.0465,0.0228,0.0168,0.0171,-0.0201,-0.0006,0.0119,0.033,0.0278,0.0339,0.0084,0.0546,0.0567,-0.0038,0.0065,0.0467,-0.0157,0.0326,0.0129,-0.0095,0.0436,0.0071,0.0119,0.0362,0.0083,0.0285,0.0067,0.0084,0.0459,0.0009,-0.0235,-0.0058,0.021,0.0447,0.007,0.0007,-0.0067,0.0009,0.0068,0.0454,0.0348,-0.0033,0.0219,-0.0088,0.0269,0.007,0.0263,0.024,-0.0223,-0.0161,0.0228,0.0047,0.0054,0.035,0.0005,0.0192,0.0062,0.0046,0.0241,0.0233,0.0098,0.0162,-0.0141,0.0263,0.0369,0.0157,0.0141,0.012,-0.0219,-0.0064,0.0049,0.0234,0.0117,0.026,0.0034,0.0311,0.0426,-0.0068,0.0018,0.0354,-0.0151,0.0191,0.0093,-0.0057,0.033,0.0095,0.0126,0.029,0.0037,0.0234,0.0092,0.0114,0.0375,-0.0059,-0.0235,-0.0096,0.0004,0.0198,-0.0089,-0.0064,-0.012,-0.0033,-0.0022,0.0096,0.0048,-0.0075,0.0065,-0.0143,0.0109,-0.0025,0.0097,0.0077,-0.0217,-0.0187,0.0012,-0.0049,-0.0046,0.0107,-0.0102,-0.0018,-0.0036,0.002,0.0073,-0.0007,-0.0042,0.0026,-0.0176,0.01,0.0142,0.0042,0.005,-0.0025,-0.022,-0.014,-0.0072,0.0027,-0.0074,0.0074,-0.0075,0.0026,0.0118,-0.014,-0.0105,0.0096,-0.0156,0.0024,-0.0021,-0.0069,0.0128,-0.002,0.0019,0.009,-0.0065,0.0088,-0.0007,0.0039,0.0155,-0.0157,-0.0235,-0.012,-0.0149,-0.0055,-0.022,-0.0131,-0.0165,-0.0081,-0.0107,-0.0156,-0.0008,-0.0102,-0.0071,-0.0163,-0.0039,-0.0126,-0.005,-0.0056,-0.0217,-0.0206,-0.0151,-0.0196,-0.0164,-0.0172,-0.0195,-0.0171,-0.0172,-0.0056,-0.0149,-0.0193,-0.0135,-0.0102,-0.0207,-0.0057,-0.0056,-0.0047,-0.0028,-0.0129,-0.0207,-0.0185,-0.0179,-0.0168,-0.0187,-0.0131,-0.019,-0.0173,-0.0191,-0.0187,-0.018,-0.0135,-0.0163,-0.0106,-0.0169,-0.0116,-0.0074,-0.0155,-0.0118,-0.0108,-0.0161,-0.0068,-0.0128,-0.006,-0.0066,-0.0185,-0.0235,-0.0136,-0.0183,-0.0098,-0.0223,-0.0178,-0.0194,-0.0118,-0.0136,-0.0202,-0.004,-0.0132,-0.012,-0.0179,-0.0105,-0.0145,-0.0109,-0.0119,-0.0226,-0.0213,-0.0185,-0.0195,-0.0173,-0.0184,-0.0203,-0.0204,-0.017,-0.011,-0.0178,-0.0201,-0.0164,-0.0144,-0.0214,-0.013,-0.011,-0.0104,-0.0095,-0.0166,-0.0209,-0.0193,-0.0196,-0.0176,-0.0187,-0.0157,-0.0202,-0.0216,-0.0197,-0.0193,-0.0194,-0.019,-0.0172,-0.0139,-0.0177,-0.0142,-0.014,-0.018,-0.0154,-0.0161,-0.0178,-0.0129,-0.0142,-0.0112,-0.0108,-0.0195,-0.0235,-0.0147,-0.022,-0.0153,-0.0231,-0.0216,-0.0186,-0.0147,-0.0161,-0.0151,-0.0077,-0.0158,-0.0165,-0.0173,-0.0158,-0.0164,-0.0161,-0.0178,-0.0225,-0.0219,-0.0208,-0.019,-0.0187,-0.0196,-0.0205,-0.0187,-0.0173,-0.0154,-0.0197,-0.0207,-0.0182,-0.0172,-0.0226,-0.0183,-0.0147,-0.0157,-0.0154,-0.019,-0.0215,-0.0205,-0.0205,-0.0171,-0.0195,-0.0188,-0.0211,-0.0216,-0.0207,-0.0201,-0.02,-0.0206,-0.0173,-0.0162,-0.0168,-0.0173,-0.0195,-0.0184,-0.0178,-0.019,-0.0185,-0.018,-0.0164,-0.0158,-0.0138,-0.0202,-0.0235,-0.0154,-0.0215,-0.0216,-0.0226,-0.0216,-0.0208,-0.0202,-0.02,-0.0127,-0.0123,-0.0226,-0.0212,-0.0198,-0.0207,-0.0212,-0.0202,-0.021,-0.022,-0.0232,-0.023,-0.0199,-0.0216,-0.0228,-0.0226,-0.0193,-0.02,-0.0217,-0.0213,-0.0223,-0.0207,-0.0221,-0.0218,-0.0231,-0.0223,-0.0212,-0.0218,-0.0223,-0.0222,-0.0221,-0.0224,-0.0205,-0.0221,-0.0221,-0.0227,-0.0186,-0.023,-0.0225,-0.022,-0.0199,-0.0177,-0.0176,-0.0188,-0.0212,-0.023,-0.0221,-0.0217,-0.0202,-0.021,-0.0217,-0.0228,-0.0229,-0.0192,-0.0207,-0.0235,-0.0156,-0.0223,-0.022,-0.0224,-0.0214,-0.021,-0.0201,-0.02,-0.0147,-0.0151,-0.0227,-0.0207,-0.019,-0.0202,-0.0212,-0.0199,-0.0214,-0.0221,-0.023,-0.0227,-0.0201,-0.0212,-0.0228,-0.0222,-0.02,-0.0202,-0.0219,-0.0226,-0.0224,-0.0207,-0.0218,-0.0227,-0.0232,-0.0227,-0.0221,-0.0224,-0.023,-0.0223,-0.022,-0.0223,-0.0207,-0.0229,-0.022,-0.0228,-0.0195,-0.0233,-0.0223,-0.0225,-0.0205,-0.0187,-0.0183,-0.0193,-0.0215,-0.0228,-0.0225,-0.022,-0.0209,-0.0216,-0.0223,-0.0223,-0.023,-0.0205,-0.0218,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235,-0.0235]},{"rect":[0.47396,0.20203,0.05104,0.02483],"sig":[-0.0138,-0.0156,-0.0138,-0.0063,-0.0195,-0.0161,-0.0146,-0.0149,-0.0075,-0.0008,-0.0031,-0.0067,-0.0041,-0.0159,-0.0148,-0.0071,-0.0162,-0.0076,-0.0148,-0.0166,-0.0206,-0.0156,-0.0209,-0.0158,-0.014,-0.0178,-0.0153,-0.0051,0.0039,-0.0135,-0.0143,-0.0193,-0.0138,-0.0177,-0.0159,0.0009,0.008,0.0043,-0.0191,-0.0199,-0.0199,-0.0201,-0.0218,-0.0225,-0.0224,-0.0227,-0.0232,-0.023,-0.023,-0.0219,-0.0218,-0.0205,-0.0214,-0.0206,-0.0193,-0.0185,-0.0176,-0.0171,-0.0185,-0.0193,-0.0188,-0.0157,-0.0143,-0.0232,-0.0131,-0.0187,-0.0141,-0.0065,-0.0211,-0.0179,-0.0146,-0.012,-0.0143,-0.0067,-0.0062,-0.012,-0.0088,-0.0169,-0.0183,-0.0158,-0.0148,-0.0074,-0.0128,-0.0209,-0.0187,-0.0195,-0.0211,-0.017,-0.0118,-0.0195,-0.0182,-0.0088,0.0009,-0.012,-0.0168,-0.0203,-0.0144,-0.0154,-0.0116,0.0023,0.0049,-0.0011,-0.0213,-0.0211,-0.0208,-0.0198,-0.0221,-0.0227,-0.0229,-0.0227,-0.023,-0.0227,-0.0222,-0.0229,-0.0207,-0.0216,-0.0211,-0.0209,-0.0224,-0.0197,-0.0176,-0.0174,-0.0196,-0.0204,-0.0182,-0.0166,-0.0166,-0.0232,-0.0139,-0.0212,-0.0144,-0.0046,-0.0177,-0.015,-0.0091,-0.0026,-0.0159,-0.015,-0.0166,-0.0215,-0.0183,-0.017,-0.0211,-0.0188,-0.0145,-0.0114,-0.0109,-0.0162,-0.0169,-0.0192,-0.0199,-0.0177,-0.0087,-0.0162,-0.02,-0.0114,-0.0017,-0.0117,-0.0196,-0.0211,-0.0141,-0.0108,-0.0049,0.0042,0.0026,-0.0079,-0.0212,-0.0202,-0.0205,-0.0189,-0.0215,-0.0195,-0.0216,-0.0208,-0.0179,-0.0194,-0.0214,-0.0195,-0.0129,-0.016,-0.0148,-0.016,-0.0172,-0.0181,-0.013,-0.0102,-0.0102,-0.0111,-0.0104,-0.0124,-0.0156,-0.0232,-0.014,-0.0198,-0.0159,-0.0028,-0.0124,-0.0143,-0.0075,0.0055,-0.0155,-0.0093,-0.0065,-0.0099,-0.0119,-0.008,-0.0154,-0.0194,-0.0096,-0.0104,-0.0123,-0.011,-0.0117,-0.0203,-0.0177,-0.0143,-0.0037,-0.0145,-0.0216,-0.0136,-0.0043,-0.0132,-0.0192,-0.0201,-0.0172,-0.0094,-0.0034,0.0031,-0.0028,-0.0136,-0.0187,-0.0198,-0.0195,-0.0192,-0.0205,-0.0171,-0.0212,-0.0171,-0.012,-0.0155,-0.0192,-0.0127,-0.0061,-0.0108,-0.0081,-0.0101,-0.0162,-0.0201,-0.0138,-0.0081,-0.005,-0.0055,-0.0064,-0.0129,-0.0175,-0.0232,-0.012,-0.0176,-0.0172,-0.0014,-0.0099,-0.0118,-0.0065,0.0129,-0.0134,-0.0059,-0.0043,-0.0063,-0.0088,0.0006,-0.0068,-0.0223,-0.0086,-0.0171,-0.0155,-0.008,-0.0085,-0.0219,-0.0149,-0.0101,-0.001,-0.0071,-0.0203,-0.0127,-0.003,-0.011,-0.0181,-0.017,-0.0197,-0.0079,-0.004,0.0006,-0.0036,-0.0146,-0.016,-0.0185,-0.0176,-0.0195,-0.0179,-0.014,-0.0206,-0.0089,-0.0056,-0.0097,-0.0154,-0.0036,-0.0033,-0.0086,-0.0035,-0.004,-0.0154,-0.0144,-0.0098,-0.0052,-0.0018,-0.0002,0.0018,-0.0058,-0.0149,-0.0232,-0.0118,-0.0128,-0.0087,0.0037,-0.0,-0.0018,-0.0076,0.0142,-0.0146,-0.0008,0.0026,-0.0026,-0.0065,0.004,-0.0005,-0.0159,-0.0139,-0.0135,-0.0078,0.0048,-0.0027,-0.0213,-0.0133,0.0008,0.0094,0.0067,-0.0153,-0.0123,-0.0022,0.0003,-0.0111,-0.0114,-0.0193,-0.0105,-0.0054,-0.0038,0.0001,-0.0123,-0.0136,-0.0053,-0.0049,-0.0172,-0.0134,-0.002,-0.0152,0.0016,0.0016,-0.0064,-0.012,0.0079,0.0029,-0.0076,-0.0004,0.0079,0.0016,-0.0075,0.0032,0.0013,-0.007,-0.0024,0.0008,-0.005,-0.0152,-0.0232,-0.0068,-0.0048,0.0032,0.0164,0.01,0.0048,0.0011,0.019,-0.0072,0.0094,0.0096,0.0029,-0.0037,0.011,0.0048,-0.0127,-0.0102,0.0053,0.0039,0.0262,0.0065,-0.0195,-0.0068,0.0162,0.0196,0.0275,-0.0091,-0.0091,0.009,0.0084,0.0009,-0.0045,-0.0159,-0.0153,-0.0104,-0.0068,0.0074,-0.0062,0.0009,0.0119,0.0168,-0.0168,0.0001,0.0167,-0.009,0.0137,0.0175,-0.0017,-0.005,0.0245,0.0172,-0.001,0.0009,0.0182,0.0337,0.0063,0.0152,0.0058,-0.0048,0.0038,0.0042,-0.0025,-0.0139,-0.0232,0.0002,0.0042,0.0101,0.0191,0.0061,0.0053,0.0065,0.0243,0.012,0.0108,0.0033,-0.0034,-0.0006,0.0154,0.0073,-0.0133,-0.0042,0.0224,0.0015,0.0395,0.0133,-0.0182,0.0059,0.0288,0.0113,0.0426,-0.0033,-0.0033,0.0233,0.0021,0.0077,0.0022,-0.014,-0.0153,0.0031,-0.0166,0.0092,-0.0017,0.0299,0.0116,0.0322,-0.0143,0.0225,0.0248,-0.0035,0.0289,0.0293,0.0016,0.0061,0.0386,0.0214,-0.0035,-0.0021,0.0083,0.059,0.0272,0.0117,0.0008,-0.0068,0.0079,0.0077,-0.0004,-0.0119,-0.0232,0.006,0.0136,0.0163,0.0142,-0.0122,-0.0064,0.01,0.0384,0.0337,-0.0002,-0.0202,-0.0111,0.005,0.0253,0.0142,-0.0126,-0.0029,0.0426,-0.0117,0.0399,0.022,-0.0162,0.0162,0.0356,-0.0039,0.0551,0.0049,0.0036,0.0369,-0.0055,0.0103,0.0032,-0.0085,-0.0056,0.0108,-0.0191,0.0089,0.0061,0.0612,0.0006,0.0392,-0.0049,0.0411,0.0196,-0.0053,0.0412,0.0328,0.0045,0.0136,0.0447,0.0106,-0.0104,0.0065,-0.014,0.0691,0.0494,0.002,-0.0127,-0.008,0.0148,0.0149,0.0034,-0.0094,-0.0232,-0.0001,0.0115,0.0252,0.0398,-0.0009,0.0127,0.0256,0.0366,0.0467,-0.0031,-0.0057,0.0072,0.0154,0.0272,0.0142,-0.0134,0.0083,0.0404,-0.0192,0.0315,0.0287,-0.0151,0.02,0.0382,-0.0072,0.0594,0.0073,0.0069,0.0425,-0.0143,0.0136,0.0094,-0.0078,-0.0049,0.0136,-0.0136,0.0022,0.004,0.0629,-0.0117,0.0321,0.0045,0.0427,0.0198,-0.0069,0.046,0.0298,0.0074,0.0146,0.0463,0.025,0.0086,0.0298,0.0071,0.065,0.0534,-0.0155,0.0094,0.0051,0.0228,0.0164,0.0042,-0.0094,-0.0232,-0.0094,0.0031,0.0248,0.0576,0.005,0.0226,0.0319,0.0285,0.0546,-0.0087,0.0064,0.0185,0.0171,0.0224,0.0084,-0.016,0.02,0.0313,-0.0201,0.0207,0.0376,-0.0135,0.0198,0.0406,0.0019,0.0664,0.0099,0.0084,0.0454,-0.0154,0.0194,0.0136,-0.0083,-0.0055,0.0155,-0.0092,-0.0024,0.0018,0.0519,-0.0172,0.0255,0.0166,0.0363,0.0191,-0.0097,0.0469,0.0283,0.0115,0.0126,0.0424,0.0402,0.0203,0.0463,0.0285,0.0592,0.0487,-0.0175,0.0236,0.0135,0.0187,0.0113,0.0003,-0.0106,-0.0232,-0.0182,-0.0181,0.0008,0.0538,0.006,0.0195,0.0133,-0.0132,0.051,-0.0201,0.0136,0.0146,-0.0088,-0.007,-0.0137,-0.0162,0.0333,0.0141,-0.0129,0.0162,0.0427,-0.0123,0.0195,0.0439,0.0094,0.0648,0.0128,0.0178,0.0476,-0.0169,0.0249,0.0193,-0.0104,-0.0084,0.0162,0.0009,-0.012,-0.0034,0.0357,-0.0161,0.013,0.0203,0.0325,0.0191,-0.0117,0.046,0.0237,0.0109,0.0084,0.0374,0.054,0.0092,0.0305,0.0339,0.0551,0.0377,-0.0013,0.0321,0.0049,-0.0048,-0.0125,-0.0169,-0.0169,-0.0232,-0.0186,-0.019,-0.0026,0.0521,0.0055,0.0175,0.0066,-0.0127,0.0533,-0.0132,0.0139,0.026,0.0098,0.0123,-0.0036,-0.0148,0.0407,-0.0014,-0.0086,0.0052,0.0492,-0.0111,0.0186,0.042,0.0085,0.0588,0.0097,0.0171,0.0405,-0.0133,0.0288,0.0213,-0.0111,-0.0097,0.012,0.0088,-0.0193,-0.0047,0.0183,-0.01,0.0038,0.0198,0.0203,0.019,-0.0146,0.045,0.0246,0.0123,0.009,0.0387,0.054,0.013,0.0415,0.0385,0.0579,0.0415,-0.0088,0.0334,0.0191,0.019,0.0043,-0.009,-0.0177,-0.0232,-0.022,-0.0203,-0.0089,0.0516,0.0067,0.0124,0.0018,-0.0127,0.0503,-0.0034,-0.0011,0.0168,0.0118,0.0225,0.0048,-0.0136,0.0487,-0.0058,-0.0107,-0.0055,0.0541,-0.0103,0.0181,0.0381,-0.0002,0.036,0.0009,0.0085,0.0227,-0.0146,0.0296,0.0213,-0.014,-0.014,0.0039,0.0133,-0.005,-0.0101,-0.0096,-0.0085,-0.0134,0.0149,-0.0013,0.0167,-0.0154,0.0437,0.0257,0.0102,0.0108,0.0398,0.0462,0.0034,0.0337,0.0247,0.0617,0.0451,-0.0182,0.0159,0.0107,0.0282,0.0137,-0.0032,-0.0182,-0.0232,-0.0195,-0.0215,-0.0135,0.0496,0.0054,0.0073,-0.0014,-0.0158,0.047,0.0045,-0.0172,0.0014,0.0049,0.0269,0.0103,-0.0109,0.0654,0.0128,-0.0193,0.0033,0.0585,-0.0042,0.0178,0.0346,-0.0057,0.0259,-0.0074,0.0031,0.0069,-0.0053,0.0344,0.0197,-0.0174,-0.0182,-0.0014,0.0156,0.0058,-0.0156,0.0089,-0.0074,-0.0081,0.0105,-0.0025,0.0123,-0.0121,0.0429,0.0272,0.0068,0.011,0.0422,0.039,-0.0029,0.0236,0.0108,0.0832,0.0536,-0.0056,-0.0021,-0.0017,0.0312,0.0163,0.0014,-0.0167,-0.0232,-0.0192,-0.0208,-0.0127,0.0486,0.0019,0.0073,-0.0002,-0.017,0.0452,-0.0013,-0.0101,0.0084,0.0094,0.024,0.0029,-0.0035,0.0624,0.0159,-0.0182,0.0097,0.0553,0.0016,0.0158,0.0304,-0.02,0.0014,-0.0172,-0.008,-0.0158,-0.0035,0.031,0.0188,-0.0208,-0.0199,-0.0045,0.0186,0.0135,-0.0146,0.0225,-0.0072,0.0029,0.0013,0.0129,0.012,-0.0104,0.0419,0.0262,0.006,0.0127,0.0424,0.031,-0.0051,0.0065,-0.0015,0.0706,0.057,-0.0112,0.009,0.0068,0.0257,0.0155,-0.0006,-0.0175,-0.0232,-0.0196,-0.0199,-0.0107,0.049,-0.0004,0.0081,0.0011,-0.0179,0.0453,-0.0082,-0.0011,0.0141,0.0119,0.0178,-0.0058,0.0034,0.0603,0.0185,-0.0174,0.01,0.0528,0.0083,0.0148,0.0272,-0.0064,0.0076,-0.0115,-0.0036,-0.0034,0.0074,0.0288,0.0184,-0.0195,-0.0199,-0.0064,0.0213,0.0186,-0.0116,0.0369,-0.0052,0.013,-0.0057,0.0292,0.0132,-0.0076,0.0413,0.0264,0.0048,0.0119,0.0424,0.0251,-0.0027,-0.0063,-0.013,0.0587,0.0612,-0.0193,0.0214,0.0145,0.0179,0.0107,-0.0022,-0.0192,-0.0232,-0.0211,-0.0217,-0.0111,0.0498,-0.0035,0.007,0.0018,-0.0193,0.0426,-0.0159,0.0011,0.0025,-0.0024,-0.0113,-0.0175,0.0132,0.0573,0.0202,-0.0227,0.0059,0.0482,0.0269,0.017,0.0238,0.0048,0.0222,0.0034,0.0081,0.0293,0.0036,0.0191,0.0148,-0.0197,-0.021,-0.0083,0.0233,0.0253,-0.0141,0.0481,-0.0065,0.027,-0.0145,0.0404,0.0147,-0.0062,0.0408,0.026,0.0042,0.0117,0.043,0.0221,0.0073,0.0008,0.008,0.0303,0.0583,-0.013,0.0217,-0.006,-0.0156,-0.0085,-0.0121,-0.0227,-0.0232,-0.0209,-0.0211,-0.011,0.0506,-0.0055,0.0077,0.0032,-0.0201,0.0412,-0.0165,0.003,0.0068,-0.0084,-0.0126,-0.0135,0.022,0.0392,0.014,-0.0229,0.0019,0.024,0.0449,0.0122,0.0233,0.0132,0.0202,-0.0002,0.0097,0.0197,0.0067,0.0204,0.0155,-0.019,-0.021,-0.0081,0.0256,0.0268,-0.0196,0.0479,-0.0103,0.029,-0.0004,0.0541,0.0158,-0.0038,0.0398,0.0268,0.0032,0.0111,0.0382,0.0346,0.0109,0.0042,0.0068,0.019,0.0571,-0.0123,0.0215,-0.0041,-0.0161,-0.0098,-0.0132,-0.0225,-0.0232,-0.021,-0.0215,-0.0111,0.0514,-0.0069,0.0077,0.0043,-0.021,0.0405,-0.0174,0.0041,0.0101,-0.0154,-0.0143,-0.0095,0.0281,0.0145,0.0049,-0.0229,-0.0023,-0.0058,0.057,0.0026,0.0217,0.0223,0.0156,-0.0083,0.0049,0.0029,0.0091,0.02,0.0159,-0.0193,-0.0203,-0.0088,0.0277,0.0291,-0.0141,0.0446,-0.0154,0.0288,0.0193,0.0658,0.0172,-0.002,0.0396,0.0285,0.0007,0.0103,0.0325,0.0463,0.0099,-0.0009,-0.0011,0.0015,0.0569,-0.0117,0.0218,-0.0033,-0.0184,-0.0128,-0.0159,-0.0225,-0.0232,-0.0217,-0.0227,-0.0113,0.0526,-0.0066,0.0121,0.0066,-0.0213,0.0379,-0.0175,0.0162,0.0387,0.0265,0.0149,0.01,0.0356,-0.0181,0.0152,0.0045,0.0205,0.0088,0.0509,-0.0099,0.0218,0.0326,0.0045,-0.0021,0.0095,-0.0112,0.0097,0.0217,0.0153,-0.0196,-0.0217,-0.0101,0.0317,0.0368,0.0012,0.0512,-0.0169,0.0291,0.0406,0.075,0.0248,0.0009,0.0388,0.0293,-0.0013,0.0098,0.0277,0.0534,-0.0048,-0.0197,-0.0222,-0.0203,0.0567,-0.0111,0.0362,0.03,0.0185,0.0157,0.0008,-0.0156,-0.0232,-0.0208,-0.0214,-0.0105,0.047,-0.0044,0.0082,0.0031,-0.0202,0.0389,-0.0077,-0.0015,0.0204,0.0126,0.0239,-0.0029,0.0283,-0.0008,0.0144,0.0005,0.0214,0.0259,0.0509,-0.0124,0.0208,0.0295,-0.0153,-0.0044,-0.0031,-0.0025,0.0097,0.0191,0.0148,-0.0211,-0.0211,-0.0128,0.0272,0.0322,0.0014,0.0427,-0.0177,0.0246,0.0403,0.0722,0.0188,0.0039,0.0389,0.0296,-0.0016,0.0094,0.0282,0.0526,-0.0042,-0.0194,-0.0227,-0.0202,0.0552,-0.0197,0.0165,0.0172,0.0162,0.0249,0.0096,-0.0116,-0.0232,-0.0205,-0.0202,-0.01,0.0425,0.0006,0.0102,0.0031,-0.0194,0.0405,0.006,-0.0188,0.0014,0.0133,0.0295,-0.011,0.021,0.024,0.0184,0.0017,0.026,0.0441,0.0553,-0.0126,0.0214,0.0304,-0.0122,-0.0017,0.0018,0.0071,0.0118,0.0217,0.0152,-0.0214,-0.0208,-0.0146,0.0245,0.032,0.0081,0.0412,-0.0148,0.0238,0.0449,0.0768,0.018,0.0068,0.0407,0.0354,0.0008,0.0107,0.0299,0.0576,-0.0036,-0.0198,-0.0227,-0.0192,0.0544,-0.0033,-0.0052,0.004,0.0146,0.0314,0.0168,-0.0086,-0.0232,-0.02,-0.0192,-0.01,0.0349,0.016,0.0183,0.0064,-0.0128,0.042,0.0331,0.0242,0.0166,0.0321,0.0515,0.0038,0.0254,0.0645,0.0043,-0.0192,0.0081,0.0471,0.0718,-0.0094,0.024,0.0401,0.0107,-0.0164,-0.0091,0.0082,0.0178,0.0343,0.0226,-0.0184,-0.0191,-0.0177,0.0183,0.0331,0.0224,0.0398,-0.0138,0.0184,0.0484,0.0914,0.0134,0.0057,0.0455,0.0565,0.011,0.0143,0.0405,0.0787,0.0024,-0.0178,-0.0225,-0.0182,0.0494,0.0274,0.0123,0.0108,0.0265,0.0477,0.0276,-0.0055,-0.0232,-0.0217,-0.019,-0.0118,0.0155,0.0171,0.0155,0.0037,-0.0127,0.0246,0.0278,0.0268,0.024,0.0347,0.0427,0.004,0.0158,0.0501,-0.0003,-0.0192,0.0002,0.0304,0.0566,-0.0102,0.0135,0.0333,0.0038,-0.0169,-0.0128,0.0026,0.0098,0.0282,0.0152,-0.0182,-0.0189,-0.0198,0.0065,0.0235,0.0214,0.0306,-0.0134,0.0094,0.0356,0.0733,0.0079,-0.0033,0.0279,0.0463,0.0058,0.0064,0.0285,0.0611,-0.0024,-0.0195,-0.0223,-0.0196,0.0262,0.0238,0.0176,0.0186,0.0278,0.0402,0.0201,-0.0085,-0.0232,-0.0226,-0.019,-0.0141,-0.0094,0.0041,0.0013,-0.0074,-0.0179,-0.0005,0.0065,0.0087,0.0082,0.0108,0.0126,-0.0062,-0.0036,0.0172,-0.0094,-0.0209,-0.0103,0.0032,0.0197,-0.0166,-0.0063,0.0083,-0.0108,-0.0193,-0.018,-0.0073,-0.0075,0.0061,-0.0004,-0.0179,-0.0175,-0.0228,-0.0093,0.0029,0.0032,0.0067,-0.0173,-0.0055,0.0103,0.0333,-0.0057,-0.015,0.0001,0.0144,-0.0076,-0.0081,0.0039,0.0197,-0.0133,-0.0211,-0.0221,-0.0208,-0.0009,0.0042,0.0042,0.0053,0.0092,0.0123,-0.0001,-0.0148,-0.0232,-0.0221,-0.0185,-0.0149,-0.0156,-0.0122,-0.0173,-0.0218,-0.0204,-0.0185,-0.0203,-0.0215,-0.0218,-0.0226,-0.0194,-0.0204,-0.0188,-0.0201,-0.0207,-0.0214,-0.0151,-0.016,-0.0162,-0.0196,-0.0212,-0.0192,-0.0199,-0.0202,-0.0205,-0.0155,-0.0179,-0.017,-0.0175,-0.0163,-0.0139,-0.0214,-0.0204,-0.0183,-0.021,-0.0199,-0.0207,-0.0176,-0.014,-0.0078,-0.0182,-0.0226,-0.0221,-0.0214,-0.0204,-0.0204,-0.0207,-0.0221,-0.0215,-0.0212,-0.0211,-0.0211,-0.0195,-0.0206,-0.0201,-0.0201,-0.02,-0.0205,-0.0201,-0.0207,-0.0232,-0.0214,-0.0192,-0.0164,-0.0146,-0.0153,-0.0208,-0.023,-0.0204,-0.0189,-0.021,-0.0222,-0.0217,-0.022,-0.0202,-0.0206,-0.0209,-0.0199,-0.0217,-0.0198,-0.0151,-0.0166,-0.0154,-0.0187,-0.021,-0.0198,-0.0192,-0.0206,-0.0201,-0.0174,-0.0185,-0.0207,-0.0207,-0.0182,-0.0181,-0.0212,-0.0214,-0.0199,-0.0218,-0.0195,-0.0216,-0.0186,-0.0169,-0.014,-0.0202,-0.0228,-0.0226,-0.0215,-0.0203,-0.0206,-0.0214,-0.0228,-0.0225,-0.0217,-0.0214,-0.021,-0.0207,-0.0211,-0.0198,-0.0207,-0.0213,-0.0211,-0.0208,-0.0208,-0.0232,-0.021,-0.0206,-0.0179,-0.0118,-0.0196,-0.0208,-0.0219,-0.0212,-0.0201,-0.0217,-0.0217,-0.0227,-0.0204,-0.0213,-0.0204,-0.0211,-0.021,-0.0224,-0.019,-0.0137,-0.016,-0.014,-0.0169,-0.0202,-0.0211,-0.0159,-0.0209,-0.0199,-0.0186,-0.0192,-0.0202,-0.0225,-0.0193,-0.0197,-0.0216,-0.0226,-0.0211,-0.0221,-0.0204,-0.0214,-0.0206,-0.0192,-0.018,-0.0216,-0.0228,-0.0221,-0.0221,-0.0218,-0.022,-0.0214,-0.0227,-0.0222,-0.0221,-0.0213,-0.0208,-0.021,-0.0213,-0.02,-0.0218,-0.0196,-0.0214,-0.0214,-0.0208,-0.0232,-0.02,-0.0201,-0.0203,-0.0126,-0.0218,-0.0207,-0.0211,-0.0218,-0.0208,-0.0211,-0.0227,-0.0224,-0.0195,-0.0224,-0.0214,-0.0215,-0.0223,-0.0227,-0.018,-0.0143,-0.0168,-0.0133,-0.0153,-0.0185,-0.0213,-0.0138,-0.0217,-0.0211,-0.0201,-0.0211,-0.0199,-0.0211,-0.0211,-0.0214,-0.0214,-0.0225,-0.0217,-0.0221,-0.021,-0.0223,-0.0227,-0.0224,-0.0211,-0.0217,-0.0221,-0.022,-0.0226,-0.0227,-0.0225,-0.0225,-0.023,-0.0229,-0.0226,-0.0223,-0.0215,-0.0223,-0.0219,-0.0223,-0.0214,-0.021,-0.0227,-0.023,-0.0226,-0.0232,-0.0197,-0.0206,-0.0213,-0.0127,-0.0217,-0.0204,-0.0215,-0.0218,-0.0209,-0.0206,-0.0218,-0.023,-0.0188,-0.0226,-0.0214,-0.0213,-0.023,-0.0221,-0.0183,-0.0141,-0.0144,-0.0131,-0.0134,-0.017,-0.0213,-0.0127,-0.0215,-0.0201,-0.0204,-0.0211,-0.0196,-0.0218,-0.0208,-0.0209,-0.0214,-0.023,-0.022,-0.0221,-0.0208,-0.0227,-0.0224,-0.0225,-0.0216,-0.0214,-0.0217,-0.0219,-0.023,-0.0227,-0.0225,-0.0223,-0.0227,-0.0226,-0.0224,-0.0224,-0.021,-0.0221,-0.0217,-0.0214,-0.0222,-0.0217,-0.0225,-0.0229,-0.0231,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232,-0.0232]}]};
const builtin = () => BUILTIN[P.game] || [];
const exKey = g => g ? 'examples:' + g : 'examples';
function loadExamples() { try { examples = JSON.parse(store.get(exKey(P.game)) || '[]'); } catch (e) { examples = []; } showExamples(); }
let pendingGame = '';
const sigCanvas = Object.assign(document.createElement('canvas'), {width: TW, height: TH}), sigx = sigCanvas.getContext('2d', {willReadFrequently: true});
// robovi izrezanega obmocja, normalizirani: napis ostane enak, tudi ko se ozadje spreminja
function signature(source, r) {
  sigx.drawImage(source, r[0] * source.width, r[1] * source.height, r[2] * source.width, r[3] * source.height, 0, 0, TW, TH);
  const d = sigx.getImageData(0, 0, TW, TH).data, g = new Float32Array(TW * TH), e = new Float32Array(TW * TH);
  for (let i = 0; i < g.length; i++) g[i] = .3 * d[i * 4] + .6 * d[i * 4 + 1] + .1 * d[i * 4 + 2];
  for (let y = 0; y < TH - 1; y++) for (let k = 0; k < TW - 1; k++) { const i = y * TW + k; e[i] = Math.abs(g[i + 1] - g[i]) + Math.abs(g[i + TW] - g[i]); }
  const mean = e.reduce((a, b) => a + b, 0) / e.length;
  let len = 0; for (let i = 0; i < e.length; i++) { e[i] -= mean; len += e[i] * e[i]; }
  len = Math.sqrt(len); if (len < 50) return null;
  for (let i = 0; i < e.length; i++) e[i] /= len;
  return e;
}
const similar = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
function showExamples() {
  $('examples').replaceChildren(...examples.map(ex => {
    const c = document.createElement('canvas'); c.width = TW; c.height = TH;
    const x = c.getContext('2d'), img = x.createImageData(TW, TH);
    ex.sig.forEach((q, i) => { const v = clamp(q * 3000, 0, 255); img.data.set([v, v, v, 255], i * 4); });
    x.putImageData(img, 0, 0); return c;
  }));
}
showExamples();
function choose(done) {
  stop();
  const i = itemAt(T); if (!i) return;
  const s = sources[i.c.src], full = viewCanvas(s.w, s.h); full.getContext('2d').drawImage(s.el, 0, 0, full.width, full.height);
  const box = $('box'), shot = $('shot'), mark = $('boxmark');
  shot.width = full.width; shot.height = full.height; shot.getContext('2d').drawImage(full, 0, 0);
  box.style.display = 'flex'; mark.style.cssText = '';
  let from, rect;
  const point = e => { const r = shot.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  shot.onpointerdown = e => { shot.setPointerCapture(e.pointerId); from = point(e); };
  shot.onpointermove = e => {
    if (!from) return; const p = point(e);
    rect = [Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])];
    const r = shot.getBoundingClientRect();
    Object.assign(mark.style, {display: 'block', left: r.left + rect[0] * r.width + 'px', top: r.top + rect[1] * r.height + 'px', width: rect[2] * r.width + 'px', height: rect[3] * r.height + 'px'});
  };
  shot.onpointerup = () => {
    box.style.display = 'none'; mark.style.display = 'none';
    if (!rect || rect[2] < .02 || rect[3] < .01) return status('Area too small, try again.');
    done(full, rect);
  };
}
$('pick').onclick = () => choose((full, rect) => {
    const sig = signature(full, rect);
    if (!sig) return status('Nothing distinct there, circle the kill banner.');
    examples.push({rect, sig: Array.from(sig, q => Math.round(q * 1e4) / 1e4)}); examples = examples.slice(-8);
    store.set(exKey(P.game), JSON.stringify(examples)); showExamples(); status('Example saved. Press Search.');
});
$('inset').onclick = () => choose((full, rect) => { commit(() => { P.inset = rect; if (P.format === 'orig' || P.format === 'h') P.format = 'v_blur'; }); syncControls(); status('That area is now enlarged on the video.'); });
$('noinset').onclick = () => commit(() => P.inset = null);
$('boxclose').onclick = () => $('box').style.display = 'none';
$('forget').onclick = () => { examples = []; store.set(exKey(P.game), '[]'); showExamples(); };
$('find').onclick = async () => {
  if (!examples.length && !builtin().length) return status('Add at least one example first.');
  work('Searching for kills...');
  try {
    const found = {}, limit = +$('sens').value, list = used(); let count = 0;
    for (const [n, src] of list.entries()) {
      const s = sources[src], full = viewCanvas(s.w, s.h), x = full.getContext('2d'), step = .5, total = Math.floor(s.dur / step), events = [];
      let i = 0;
      for await (const f of new VideoSampleSink(s.vt).samplesAtTimestamps((function*() { for (let k = 0; k < total; k++) yield s.t0 + k * step; })())) {
        if (cancel) { f?.close(); stopIf(); }
        const t = i * step;
        if (f) {
          f.draw(x, 0, 0, full.width, full.height); f.close();
          const seen = (ex, min) => { const sig = signature(full, ex.rect); return sig && similar(sig, ex.sig) >= min; };
          if (builtin().some(ex => seen(ex, .75)) || examples.some(ex => seen(ex, limit))) {
            if (events.length && t - events.at(-1)[1] <= 2) events.at(-1)[1] = t; else events.push([t, t]);
          }
        }
        if (++i % 10 === 0) { $('prog').textContent = (list.length > 1 ? `Video ${n + 1}/${list.length} · ` : '') + 'Searching ' + Math.round(100 * i / total) + ' %'; await new Promise(r => setTimeout(r)); }
      }
      if (events.length) { found[src] = events; count += events.length; }
    }
    if (!count) status('Nothing found. Choose "Loose" or add a new example.');
    else {
      commit(() => { P.moments = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.map(e => e[0])])); P.clips = clipsAround(found, +$('pre').value, +$('post').value); sel = null; T = 0; });
      openPanel(''); status('Kills found: ' + count + '. Check them and export.');
    }
  } catch (e) { status(e.message); }
  idle();
};
$('auto').onclick = async () => {
  // ce igra pozna svoje napise, samodejno pomeni: poisci kille
  if (builtin().length) return $('find').onclick();
  work('Analysing...');
  try {
    const out = [], list = used();
    for (const [num, src] of list.entries()) {
      const s = sources[src], label = list.length > 1 ? `Video ${num + 1}/${list.length} · ` : '';
      const n = Math.min(150, Math.ceil(s.dur)), step = s.dur / n, motion = Array(n).fill(0), loud = Array(n).fill(0), cnt = Array(n).fill(0);
      const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d', {willReadFrequently: true});
      let prev, k = 0;
      for await (const f of new VideoSampleSink(s.vt).samplesAtTimestamps([...Array(n).keys()].map(i => s.t0 + i * step))) {
        if (cancel) { f?.close(); stopIf(); }
        if (f) {
          f.draw(x, 0, 0, 64, 36); f.close();
          const d = x.getImageData(0, 0, 64, 36).data;
          if (prev) for (let j = 0; j < d.length; j += 4) motion[k] += Math.abs(d[j + 1] - prev[j + 1]);
          prev = d;
        }
        $('prog').textContent = label + 'Analysing ' + Math.round(100 * ++k / n) + ' %';
      }
      if (s.at) { const sink = new AudioSampleSink(s.at); for (let j = 0; j < n; j++) { stopIf(); for await (const a of sink.samples(s.t0 + j * step, s.t0 + j * step + .1)) { const o = {planeIndex: 0, format: 'f32-planar'}, data = new Float32Array(a.allocationSize(o) / 4); a.copyTo(data, o); a.close(); for (const q of data) loud[j] += q * q; cnt[j] += data.length; } } }
      const norm = a => { const m = a.reduce((p, q) => p + q, 0) / a.length || 1; return a.map(q => q / m); };
      const mm = norm(motion), l = norm(loud.map((q, i) => cnt[i] ? Math.sqrt(q / cnt[i]) : 0)), score = mm.map((q, i) => q + l[i]);
      const target = clamp(s.dur * .4, 8, 60), w = Math.max(1, Math.round(3 / step)), cand = [];
      for (let i = 0; i + w <= n; i++) cand.push([score.slice(i, i + w).reduce((p, q) => p + q, 0), i * step]);
      cand.sort((a, b) => b[0] - a[0]);
      const picked = []; let total = 0;
      for (const [, a] of cand) { const b = Math.min(a + 3, s.dur); if (picked.every(([p, q]) => b <= p || a >= q)) { picked.push([a, b]); total += b - a; if (total >= target - .5) break; } }
      picked.sort((a, b) => a[0] - b[0]);
      let last = null;
      for (const [a, b] of s.dur <= 8 ? [[0, s.dur]] : picked) if (last && a - last.b < .3) last.b = b; else { last = {id: nextId++, src, a, b, speed: 1, vol: 100}; out.push(last); }
    }
    commit(() => { P.clips = out; sel = null; T = 0; });
    openPanel(''); status('Picked the most active parts. Check them.');
  } catch (e) { status(e.message); }
  idle();
};

// ---------------- ritem glasbe ----------------
async function findBeats(file) {
  const a = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await file.arrayBuffer());
  const d = a.getChannelData(0), hop = 512, n = Math.floor(d.length / hop), env = new Float32Array(n);
  let prevE = 0, low = 0;
  for (let k = 0; k < n; k++) {
    let e = 0; for (let i = k * hop; i < (k + 1) * hop; i++) { low += (d[i] - low) * .06; e += low * low; }
    e = Math.sqrt(e / hop); env[k] = Math.max(0, e - prevE); prevE = e;
  }
  const rate = 22050 / hop; let best = 0, lag = Math.round(rate / 2);
  for (let l = Math.round(rate * 60 / 180); l <= Math.round(rate * 60 / 70); l++) {
    let s = 0; for (let k = l; k < n; k++) s += env[k] * env[k - l];
    s /= n - l; if (s > best) { best = s; lag = l; }
  }
  // natancnejsa perioda in faza
  let period = lag, phase = 0, top = -1;
  for (let p = lag - 1; p <= lag + 1; p += .05) for (let off = 0; off < p; off++) {
    let s = 0, c = 0; for (let t = off; t < n - 1; t += p) { const i = Math.round(t); s += env[i] + .5 * (env[i - 1] || 0) + .5 * (env[i + 1] || 0); c++; }
    if (c && s / c > top) { top = s / c; period = p; phase = off; }
  }
  return {beat: period / rate, first: phase / rate, bpm: Math.round(60 * rate / period), dur: a.duration};
}
// dolzino vsakega odseka poravnaj na cele udarce, kill naj pade na udarec
function beatFit(b, per) {
  const out = [];
  for (const c of P.clips) {
    const marks = (P.moments[c.src] || []).filter(m => m >= c.a && m < c.b);
    const unit = b.beat * c.speed, dur = sources[c.src].dur;
    if (!marks.length) { const n = Math.max(2, Math.floor((c.b - c.a) / unit)); out.push({...c, b: Math.min(dur, c.a + n * unit)}); continue; }
    const before = per, after = Math.max(1, Math.ceil((marks.at(-1) - marks[0]) / unit) + Math.ceil(per / 2));
    out.push({...c, a: Math.max(0, marks[0] - before * unit), b: Math.min(dur, marks[0] + after * unit)});
  }
  return out;
}
async function syncBeats() {
  if (!music) { openPanel('audio'); return status('Choose music first.'); }
  work('Listening for the beat...');
  try {
    const b = await findBeats(music.file);
    commit(() => { P.mstart = b.first; P.slow = false; P.ramp = false; P.freeze = false; P.clips = beatFit(b, +$('beats').value); });
    T = 0; refresh(); openPanel(''); status('Synced to the beat (' + b.bpm + ' BPM).');
  } catch (e) { status('Can’t read this music file.'); }
  idle();
}
$('sync').onclick = syncBeats;
// en gumb: montaza iz oznacenih killov
$('montage').onclick = async () => {
  if (!Object.values(P.moments).some(m => m.length)) { if (examples.length || builtin().length) await $('find').onclick(); else { openPanel('kill'); return status('Find kills first (add an example).'); } }
  if (!Object.values(P.moments).some(m => m.length)) return;
  commit(() => {
    const ev = {}; for (const [src, list] of Object.entries(P.moments)) if (list.length) ev[src] = list.map(m => [m, m]);
    P.clips = clipsAround(ev, 3, 2); Object.assign(P, {trans: 'zoom', zoom: true, flash: true, shake: true, sfx: 'hit', duck: true, format: 'v_blur', look: 'vivid'});
  });
  T = 0; syncControls(); refresh();
  if (music) await syncBeats();
  openPanel(''); status('Your montage is ready. Play it, then export.');
};

// ---------------- shranjevanje dela ----------------
const key = () => 'proj:' + sources.map(s => s.name + '/' + s.file.size).join('|');
const readJSON = (k, d) => { try { return JSON.parse(store.get(k)) ?? d; } catch (e) { return d; } };
function cover() {
  const s = sources[P.clips[0].src];
  if (s.el.readyState < 2) return s.thumbs[Math.floor(s.thumbs.length / 2)] || '';
  const c = Object.assign(document.createElement('canvas'), {width: 360, height: 200}), k = Math.max(360 / s.w, 200 / s.h);
  c.getContext('2d').drawImage(s.el, (360 - s.w * k) / 2, (200 - s.h * k) / 2, s.w * k, s.h * k);
  return c.toDataURL('image/jpeg', .6);
}
function save() {
  if (held || !sources.length || !P.clips.length) return;
  const k = key(), old = readJSON('meta:' + k, {});
  store.set(k, JSON.stringify(P));
  store.set('meta:' + k, JSON.stringify({name: sources[0].name.replace(/\.[^.]+$/, '') + (sources.length > 1 ? ' +' + (sources.length - 1) : ''), clips: P.clips.length, dur: layout.total, thumb: old.thumb || cover()}));
  const all = [k, ...readJSON('projects', []).filter(x => x !== k)];
  all.slice(8).forEach(x => { store.set(x, ''); store.set('meta:' + x, ''); });
  store.set('projects', JSON.stringify(all.slice(0, 8)));
}
// domaci zaslon: zadnji projekt in ostali
let wanted = '';
const mmss = t => Math.floor(t / 60) + ':' + String(Math.round(t % 60)).padStart(2, '0');
function item(k, main) {
  const m = readJSON('meta:' + k, null) || {name: k.slice(5).split('/')[0]};
  const box = make('div', main ? 'card' : 'row-p'), pic = make('div', 'pic'), words = make('div', 'words'), drop = make('button', 'drop', '✕');
  if (m.thumb) pic.style.backgroundImage = `url(${m.thumb})`;
  if (main) words.append(make('small', '', 'CONTINUE EDITING'));
  words.append(make('b', '', m.name), make('em', '', m.clips ? m.clips + (m.clips === 1 ? ' clip · ' : ' clips · ') + mmss(m.dur) : ''));
  if (main) { const info = make('div', 'info'); info.append(words, make('span', '', '→')); box.append(pic, info, drop); }
  else box.append(pic, words, drop);
  box.onclick = () => { pendingGame = ''; wanted = k; status('Pick the same video again: ' + m.name); $('file').click(); };
  drop.onclick = e => {
    e.stopPropagation();
    if (!drop.classList.contains('sure')) { drop.classList.add('sure'); drop.textContent = 'Remove?'; setTimeout(() => { drop.classList.remove('sure'); drop.textContent = '✕'; }, 3000); return; }
    store.set(k, ''); store.set('meta:' + k, ''); store.set('projects', JSON.stringify(readJSON('projects', []).filter(x => x !== k))); showHome();
  };
  return box;
}
const icons = {};
function gameTile(g) {
  const box = make('button', 'game'), pic = make('div', 'gicon'), words = make('div', 'words');
  icons[g.id] ||= native?.gameIcon?.(g.find) || '';
  if (icons[g.id]) pic.style.backgroundImage = `url("${icons[g.id].replace(/"/g, '%22')}")`; else pic.textContent = g.short;
  const n = readJSON(exKey(g.id), []).length;
  words.append(make('b', '', g.name), make('em', '', BUILTIN[g.id] ? 'Ready to use' : n + (n === 1 ? ' banner' : ' banners')));
  box.append(pic, words);
  box.onclick = () => { pendingGame = g.id; wanted = ''; $('file').click(); };
  return box;
}
function showHome() {
  $('games').replaceChildren(...GAMES.map(gameTile));
  const [first, ...rest] = readJSON('projects', []);
  $('cont').replaceChildren(...first ? [item(first, true)] : []);
  $('recent').replaceChildren(...rest.map(k => item(k)));
  $('recenth').hidden = !rest.length;
}
$('startbtn').onclick = () => {
  $('splash').classList.add('go');
  setTimeout(() => { $('splash').hidden = true; $('hub').hidden = false; showHome(); }, 300);
};
// pri vec posnetkih jih odpri v istem vrstnem redu kot takrat, da se delo obnovi
function savedOrder(files) {
  const ids = files.map(f => f.name + '/' + f.size), same = readJSON('projects', []).find(k => k.slice(5).split('|').sort().join('|') === [...ids].sort().join('|'));
  if (!same) return files;
  return same.slice(5).split('|').map(id => files[ids.indexOf(id)]);
}

function recover() {
  try {
    const old = JSON.parse(store.get(key()) || 'null');
    if (old && old.clips?.every(c => c.src < sources.length)) { P = {...blank(), ...old}; nextId = Math.max(0, ...P.clips.map(c => c.id), ...P.texts.map(o => o.id)) + 1; undoStack = []; sel = null; syncControls(); refresh(); status('Restored your work on this video.'); }
  } catch (e) {}
}

// ---------------- izvoz ----------------
function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
function reader(s, c, times, rates, fps) {
  const it = s.at ? new AudioSampleSink(s.at).samples(s.t0 + c.a, s.t0 + c.b) : null;
  let cur = null, done = !it, n = 0;
  async function next() {
    const {value, done: end} = await it.next();
    if (end || !value) { done = true; cur = null; return; }
    const ch = [0, 1].map(k => { const o = {planeIndex: Math.min(k, value.numberOfChannels - 1), format: 'f32-planar'}, d = new Float32Array(value.allocationSize(o) / 4); value.copyTo(d, o); return d; });
    cur = {t: value.timestamp - s.t0, rate: value.sampleRate, ch}; value.close();
  }
  return {
    async read(L, R) {
      for (let i = 0; i < L.length; i++, n++) {
        const k = Math.min(times.length - 1, Math.floor(n * fps / RATE));
        if (!rates[k]) continue;
        const t = times[k] + (n / RATE - k / fps) * rates[k];
        while (!done && (!cur || t >= cur.t + cur.ch[0].length / cur.rate)) await next();
        if (!cur || t < cur.t) continue;
        const p = (t - cur.t) * cur.rate, j = Math.floor(p), f = p - j, last = cur.ch[0].length - 1;
        L[i] = cur.ch[0][Math.min(j, last)] * (1 - f) + cur.ch[0][Math.min(j + 1, last)] * f;
        R[i] = cur.ch[1][Math.min(j, last)] * (1 - f) + cur.ch[1][Math.min(j + 1, last)] * f;
      }
    },
    close: () => it?.return()
  };
}
async function exportVideo(only, suffix, label, preview) {
  const fps = preview ? 30 : +$('fps').value, [W, H] = outSize(preview ? 480 : +$('res').value), disk = !preview && native;
  const verb = preview ? 'Preparing preview ' : 'Exporting ';
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const x = canvas.getContext('2d', {alpha: false});
  let song = null;
  if (music) song = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await music.file.arrayBuffer());
  const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], {width: W, height: H});
  const acodec = await getFirstEncodableAudioCodec(['aac', 'opus'], {numberOfChannels: 2, sampleRate: RATE});
  if (!vcodec) throw new Error('The phone can’t encode this size. Choose 720p.');
  const chunks = [];
  if (disk && !native.begin()) throw new Error('Can’t create the file.');
  const target = new StreamTarget(new WritableStream({write(c) {
    if (disk) { if (!native.write(c.position, b64(c.data))) throw new Error('Not enough storage.'); }
    else chunks.push({p: c.position, d: c.data.slice()});
  }}), {chunked: true, chunkSize: 1 << 20});
  const out = new Output({format: new Mp4OutputFormat({fastStart: false}), target});
  const vs = new CanvasSource(canvas, {codec: vcodec, bitrate: Math.round(W * H * fps * .13)});
  out.addVideoTrack(vs, {frameRate: fps});
  const list = only || layout.items;
  let as = null;
  if (acodec && (song || P.sfx !== 'none' || list.some(i => sources[i.c.src].at && i.c.vol))) { as = new AudioSampleSource({codec: acodec, bitrate: 160000}); out.addAudioTrack(as); }
  await out.start();
  const plans = list.map(i => plan(i.c, fps)), all = plans.reduce((p, q) => p + q.times.length, 0);
  let frame = 0, samples = 0;
  const hits = hitTimes().map(t => t * RATE), fxs = P.sfx === 'none' ? null : sfxData(P.sfx);
  try {
    for (const [n, item] of list.entries()) {
      const c = item.c, s = sources[c.src], {times, rates, zooms} = plans[n], count = times.length;
      const frames = new VideoSampleSink(s.vt).samplesAtTimestamps((function*() { for (const t of times) yield s.t0 + Math.min(t, s.dur - .001); })());
      const sound = reader(s, c, times, rates, fps), from = samples, len = Math.round(count / fps * RATE);
      let last = null;
      for (let k = 0; k < count; k++, frame++) {
        stopIf();
        const {value} = await frames.next();
        if (value) { last?.close(); last = value; }
        // cas na casovnici projekta, da so besedila tam kot v predogledu
        const t = item.start + Math.min(k / fps, item.len), fade = only ? 0 : fadeAt(item, k / fps);
        compose(x, W, H, s, last ? (cx, ...a) => last.draw(cx, ...a) : null, fxAt(item, k, k / fps, !!only), t, fade);
        await vs.add(frame / fps, 1 / fps);
        if (as && (k % (fps / 2) === fps / 2 - 1 || k === count - 1)) {
          const end = Math.round((frame + 1) / fps * RATE), size = end - samples, data = new Float32Array(size * 2), L = data.subarray(0, size), R = data.subarray(size);
          if (c.vol) await sound.read(L, R);
          const own = c.vol / 100, ramp = RATE * .02, loud = P.mvol / 100, songAt = Math.round((item.start + P.mstart) * RATE) - from;
          const atProject = item.start * RATE - from, endProject = only ? Infinity : layout.total * RATE;
          for (let ch = 0; ch < 2; ch++) {
            const d = ch ? R : L, m = song && song.getChannelData(Math.min(ch, song.numberOfChannels - 1));
            for (let i = 0; i < size; i++) {
              const pos = samples + i - from, f = clamp(Math.min(pos / ramp, (len - pos) / ramp), 0, 1);
              const now = samples + i + atProject;
              let mg = loud;
              if (P.mfade) mg *= clamp((endProject - now) / (RATE * 1.5), 0, 1);
              if (P.duck && hits.some(h => now > h - RATE * .2 && now < h + RATE * .7)) mg *= .35;
              let v = d[i] * own * f + (m ? m[(samples + i + songAt) % m.length] * mg : 0);
              if (fxs) for (const h of hits) { const j = Math.round(now - h); if (j >= 0 && j < fxs.length) v += fxs[j] * .8; }
              d[i] = clamp(v, -1, 1);
            }
          }
          const smp = new AudioSample({data, format: 'f32-planar', numberOfChannels: 2, sampleRate: RATE, timestamp: samples / RATE});
          await as.add(smp); smp.close(); samples = end;
        }
        if (k % 10 === 0) { $('prog').textContent = label + verb + Math.round(100 * frame / all) + ' %'; await new Promise(r => setTimeout(r)); }
      }
      last?.close(); await frames.return(); await sound.close();
    }
    await out.finalize();
  } catch (e) { await out.cancel().catch(() => {}); if (disk) native.abort(); throw e; }
  const name = 'KillReel_' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + suffix + '.mp4';
  if (disk) { const err = native.finish(name); if (err) throw new Error(err); return 'Saved to Gallery (Movies/KillReel): ' + name; }
  const buf = new Uint8Array(Math.max(...chunks.map(c => c.p + c.d.length))); chunks.forEach(c => buf.set(c.d, c.p));
  if (preview) return new Blob([buf], {type: 'video/mp4'});
  window.result = new Blob([buf], {type: 'video/mp4'}); (window.results ||= []).push(window.result);
  return 'Exported (' + (buf.length / 1e6).toFixed(1) + ' MB)';
}
// gladek predogled: majhna kopija montaze, ki se predvaja kot en sam video
let proxy = null;
const player = $('player');
function closeSmooth() { player.pause(); $('smoothbox').style.display = 'none'; }
$('smoothclose').onclick = closeSmooth;
$('smooth').onclick = async () => {
  if (!P.clips.length || busy) return;
  stop(); openPanel('');
  const want = snap() + (music ? music.name : '');
  if (proxy?.key !== want) {
    work('Preparing preview...');
    try {
      const blob = await exportVideo(null, '', '', true);
      if (proxy) URL.revokeObjectURL(proxy.url);
      proxy = {key: want, url: URL.createObjectURL(blob)}; player.src = proxy.url;
    } catch (e) { status('Error: ' + e.message); idle(); return seekSource(); }
    idle(); seekSource();
  }
  $('smoothbox').style.display = 'flex'; player.currentTime = 0; player.play().catch(() => {});
};
$('go').onclick = () => { stop(); openPanel('export'); };
$('start').onclick = async () => {
  openPanel(''); work('Preparing export...');
  try {
    if ($('each').checked && layout.items.length > 1) {
      for (const [i, item] of layout.items.entries()) await exportVideo([item], '_' + (i + 1), `Video ${i + 1}/${layout.items.length} · `);
      status('Videos saved: ' + layout.items.length + (native ? ' (Gallery, Movies/KillReel)' : ''));
    } else status(await exportVideo(null, '', ''));
  } catch (e) { status('Error: ' + e.message); }
  idle(); seekSource();
};

// vrstica napredka iz besedila "... 45 %", s priblizno oceno preostalega casa
let mark = null;
new MutationObserver(() => {
  const m = $('prog').textContent.match(/^(.*?)(\d+) %/);
  if (!m) { $('fill').style.width = '0'; $('eta').textContent = ''; mark = null; return; }
  const pct = +m[2]; $('fill').style.width = pct + '%';
  if (!mark || mark.what !== m[1] || pct < mark.pct) mark = {what: m[1], pct, t: Date.now()};
  if (pct - mark.pct >= 3) { const left = Math.round((Date.now() - mark.t) / (pct - mark.pct) * (100 - pct) / 1000); $('eta').textContent = 'about ' + (left >= 60 ? Math.ceil(left / 60) + ' min left' : left + ' s left'); }
}).observe($('prog'), {childList: true});

// posodobitve
window.updated = msg => { if (msg) status(msg); else location.reload(); };
for (const b of document.querySelectorAll('.upd')) b.onclick = () => { if (!native?.update) return status('Updates work only in the app.'); status('Checking for updates...'); native.update(); };
// okence "kaj je novega": enkrat po vsaki posodobitvi, spet s pritiskom na stevilko razlicice
const NEWS = [
  {version: 26, date: '28 Dec', title: 'Blood Strike kills', items: [
    ['new', 'No circling needed', 'Kill Bonus, Kill Confirmed and Team Wipe are recognised out of the box.'],
    ['better', 'Auto on Blood Strike', 'Cuts around your kills, not around random movement.']]},
  {version: 25, date: '28 Dec', title: 'Your games', items: [
    ['new', 'Blood Strike and PUBG Mobile', 'Each has its own tile and saved kill banners. Pick one, pick a video, kills are searched.'],
    ['new', 'Game icons', 'Taken from the games on your phone. Needs the new app file once.']]},
  {version: 24, date: '28 Dec', title: 'Small fix', items: [
    ['fixed', 'Plus button', 'It stays a clean plus while it spins.']]},
  {version: 23, date: '28 Dec', title: 'New home', items: [
    ['new', 'Start screen', 'Tap Start editing and the scope locks on.'],
    ['new', 'Continue editing', 'Your last project sits right on top, older ones under Recent.'],
    ['better', 'New project button', 'With a little spin.']]},
  {version: 22, date: '28 Dec', title: 'Start screen', items: [
    ['better', 'New start screen', 'One big viewfinder to tap, and your last edit is remembered.']]},
  {version: 21, date: '28 Dec', title: 'Name', items: [
    ['fixed', 'Window name', 'It is called "What\'s new" again.']]},
  {version: 20, date: '28 Dec', title: 'New look', items: [
    ['better', 'This window got a makeover', 'Easier to skim, with a tag on every change.'],
    ['new', 'Older updates', 'Missed one? Open the list at the bottom.']]},
  {version: 19, date: '28 Dec', title: 'Know what changed', items: [
    ['new', "What's new window", 'Shows up once after each update.']]},
  {version: 18, date: '28 Dec', title: 'Smoother watching', items: [
    ['new', 'Smooth preview', 'Button at the top. Watch your montage as one video, no stutter at cuts.'],
    ['fixed', 'Black flash', 'Gone when jumping between clips.']]},
  {version: 17, date: '28 Dec', title: 'Cuts', items: [
    ['fixed', 'Stutter between clips', 'The next clip now gets ready before the cut.']]},
  {version: 16, date: '28 Dec', title: 'English', items: [
    ['better', 'New language', 'The whole app is now in English.']]}
];
const make = (tag, cls, text) => Object.assign(document.createElement(tag), {className: cls || '', textContent: text || ''});
function release(r) {
  const list = make('ul');
  list.append(...r.items.map(([kind, head, body]) => {
    const li = make('li'), words = make('div');
    words.append(make('b', '', head), make('p', '', body));
    li.append(make('i', kind, kind), words);
    return li;
  }));
  return list;
}
function showNews() {
  const [latest, ...older] = NEWS;
  $('newsver').textContent = 'Version ' + latest.version + ' · ' + latest.date;
  $('newstitle').textContent = "What's new";
  $('newsbody').replaceChildren(release(latest));
  $('newsold').replaceChildren(...older.flatMap(r => [make('h4', '', 'Version ' + r.version + ' · ' + r.title), release(r)]));
  $('newsold').hidden = true; $('newsmore').textContent = 'Earlier updates';
  $('news').style.display = 'flex';
}
$('newsmore').onclick = () => { const open = $('newsold').hidden; $('newsold').hidden = !open; $('newsmore').textContent = open ? 'Hide earlier updates' : 'Earlier updates'; };
$('newsok').onclick = () => { $('news').style.display = 'none'; store.set('seen', NEWS[0].version); };
for (const v of document.querySelectorAll('.ver')) v.onclick = showNews;
$('news').onclick = e => { if (e.target === $('news')) $('newsok').onclick(); };
if (+store.get('seen') !== NEWS[0].version) showNews();
setPlayIcon(); syncControls(); loop();
if (native?.ready) native.ready();
