import {Input, ALL_FORMATS, BlobSource, VideoSampleSink, AudioSampleSink, Output, Mp4OutputFormat, StreamTarget,
  EncodedPacketSink, CanvasSource, AudioSampleSource, AudioSample, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec} from 'mediabunny';
const $ = id => document.getElementById(id), v = $('v'), RATE = 48000, FPS = 30;
const native = window.Android;
let moments = [], file, input, vt, at, t0 = 0, dur = 0, segs = [], sel = 0, hist = [], playing = -1, cancel = false, busy = false;
const status = t => $('status').textContent = t;
window.onerror = (m, s, l) => status('Napaka: ' + m + ' (' + l + ')');
window.onunhandledrejection = e => status('Napaka: ' + (e.reason && e.reason.message || e.reason));
const fmtT = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');

$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  status('Odpiram video...');
  try {
    const inp = new Input({formats: ALL_FORMATS, source: new BlobSource(f)});
    const video = await inp.getPrimaryVideoTrack();
    if (!video) throw new Error('V datoteki ni videa.');
    if (!await video.canDecode()) throw new Error('Telefon tega formata ne zna odpreti.');
    let audio = await inp.getPrimaryAudioTrack();
    if (audio && !await audio.canDecode()) audio = null;
    file = f; input = inp; vt = video; at = audio;
    t0 = await vt.getFirstTimestamp();
    dur = await inp.computeDuration() - t0;
    zoomT = 1; viewFrom = 0; $('zoomtl').textContent = '1×';
    segs = [[0, dur]]; sel = 0; hist = []; moments = []; marks = [];
    v.src = URL.createObjectURL(f);
    document.body.classList.add('open');
    status(at ? '' : 'Video je brez zvoka (ali ga telefon ne zna prebrati).');
    draw(); strip();
  } catch (e) { status('Napaka: ' + e.message); }
  $('file').value = '';
};

async function strip() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 64;
  const x = c.getContext('2d'), sink = new VideoSampleSink(vt), mine = vt;
  let i = 0;
  for await (const s of sink.samplesAtTimestamps([...Array(10)].map((_, k) => t0 + (k + .5) * dur / 10))) {
    if (mine !== vt || busy) { s?.close(); break; }
    if (s) { s.draw(x, i * 64, 0, 64, 64); s.close(); $('tl').style.backgroundImage = `url(${c.toDataURL('image/jpeg', .6)})`; }
    i++;
  }
}

// pogled na casovnico: povecava in zacetek vidnega dela
let zoomT = 1, viewFrom = 0;
const span = () => dur / zoomT, pos = t => (t - viewFrom) / span() * 100;
function centre(t) { viewFrom = Math.min(Math.max(0, t - span() / 2), dur - span()); }
function draw() {
  const tl = $('tl'); tl.innerHTML = '';
  tl.style.backgroundSize = zoomT * 100 + '% 52px';
  tl.style.backgroundPosition = (zoomT > 1 ? viewFrom / (dur - span()) * 100 : 0) + '% center';
  const box = (cls, a, b) => { const e = document.createElement('i'); e.className = cls; e.style.left = pos(a) + '%'; e.style.width = (b - a) / span() * 100 + '%'; tl.appendChild(e); };
  let p = 0; for (const [a, b] of [...segs].sort((x, y) => x[0] - y[0])) { if (a > p) box('out', p, a); p = Math.max(p, b); } if (p < dur) box('out', p, dur);
  segs.forEach(([a, b], i) => box('in' + (i === sel ? ' sel' : ''), a, b));
  const h = document.createElement('i'); h.id = 'head'; tl.appendChild(h);
  $('list').replaceChildren(...segs.map(([a, b], i) => { const e = document.createElement('button'); e.textContent = (i + 1) + '. ' + fmtT(a) + '–' + fmtT(b); if (i === sel) e.className = 'sel'; e.onclick = () => { sel = i; v.currentTime = a; if (zoomT > 1) centre(a); draw(); }; return e; }));
  head();
}
function head() {
  const h = $('head'); if (!h) return;
  if (zoomT > 1 && !v.paused && (v.currentTime < viewFrom || v.currentTime > viewFrom + span())) { centre(v.currentTime); return draw(); }
  h.style.left = pos(v.currentTime) + '%';
  $('time').textContent = fmtT(v.currentTime) + ' | končna dolžina ' + fmtT(segs.reduce((n, [a, b]) => n + b - a, 0) / +$('speed').value);
}
$('zoomtl').onclick = () => { zoomT = zoomT >= 8 ? 1 : zoomT * 2; centre(v.currentTime); $('zoomtl').textContent = zoomT + '×'; draw(); };
function tick() {
  if (!v.paused && playing >= 0 && v.currentTime >= segs[playing][1] - .04) {
    if (playing + 1 < segs.length) v.currentTime = segs[++playing][0]; else { v.pause(); playing = -1; }
  }
  head(); requestAnimationFrame(tick);
}
tick();
$('play').onclick = v.onclick = () => {
  if (!v.paused) return v.pause();
  let i = segs.findIndex(([a, b]) => v.currentTime >= a && v.currentTime < b - .1);
  if (i < 0) { i = 0; v.currentTime = segs[0][0]; }
  playing = i; v.playbackRate = +$('speed').value; v.play();
};
const icon = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
v.onplay = () => $('play').innerHTML = icon('M7 5h3v14H7zM14 5h3v14h-3z'); v.onpause = () => $('play').innerHTML = icon('M7 5v14l12-7z');
// vlecenje: rob izbranega odseka ga skrajsa ali podaljsa, drugje premika predvajanje
let drag = null;
const timeAt = e => { const r = $('tl').getBoundingClientRect(); return Math.min(dur, Math.max(0, viewFrom + (e.clientX - r.left) / r.width * span())); };
function seek(e) {
  v.pause(); v.currentTime = timeAt(e);
  const i = segs.findIndex(([a, b]) => v.currentTime >= a && v.currentTime <= b);
  if (i >= 0 && i !== sel) { sel = i; draw(); } else head();
}
$('tl').onpointerdown = e => {
  $('tl').setPointerCapture(e.pointerId);
  const near = 20 / $('tl').getBoundingClientRect().width * span(), t = timeAt(e), [a, b] = segs[sel];
  const edge = Math.abs(t - a) <= Math.abs(t - b) ? 0 : 1;
  if (Math.abs(t - segs[sel][edge]) <= near) { drag = {edge, before: JSON.stringify(segs)}; v.pause(); } else { drag = null; seek(e); }
};
$('tl').onpointermove = e => {
  if (!e.buttons) return;
  if (!drag) return seek(e);
  const t = timeAt(e), [a, b] = segs[sel];
  segs[sel] = drag.edge ? [a, Math.max(t, a + .2)] : [Math.min(t, b - .2), b];
  v.currentTime = segs[sel][drag.edge]; draw();
};
$('tl').onpointerup = $('tl').onpointercancel = () => { if (drag && drag.before !== JSON.stringify(segs)) hist.push(drag.before); drag = null; playing = -1; };
const change = f => () => { const before = JSON.stringify(segs); f(); if (JSON.stringify(segs) !== before) hist.push(before); playing = -1; v.pause(); draw(); };
$('split').onclick = change(() => { const t = v.currentTime, i = segs.findIndex(([a, b]) => t > a + .2 && t < b - .2); if (i >= 0) { const [a, b] = segs[i]; segs.splice(i, 1, [a, t], [t, b]); sel = i + 1; } });
$('del').onclick = change(() => { if (segs.length > 1) { segs.splice(sel, 1); sel = Math.min(sel, segs.length - 1); } });
$('start').onclick = change(() => { if (v.currentTime < segs[sel][1] - .2) segs[sel] = [v.currentTime, segs[sel][1]]; });
$('end').onclick = change(() => { if (v.currentTime > segs[sel][0] + .2) segs[sel] = [segs[sel][0], v.currentTime]; });
const move = d => change(() => { const j = sel + d; if (j >= 0 && j < segs.length) { [segs[sel], segs[j]] = [segs[j], segs[sel]]; sel = j; } });
$('left').onclick = move(-1); $('right').onclick = move(1);
$('reset').onclick = change(() => { segs = [[0, dur]]; sel = 0; });
$('undo').onclick = () => { if (hist.length) { segs = JSON.parse(hist.pop()); sel = 0; draw(); } };
$('speed').onchange = () => { v.playbackRate = +$('speed').value; head(); };
const LOOKS = {none: 'none', vivid: 'saturate(1.35) contrast(1.08)', bw: 'grayscale(1)', warm: 'sepia(.25) saturate(1.1)'};
$('look').onchange = () => v.style.filter = LOOKS[$('look').value];
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const on = !b.classList.contains('on'); document.querySelectorAll('[data-p],.panel').forEach(x => x.classList.remove('on')); if (on) { b.classList.add('on'); $('p-' + b.dataset.p).classList.add('on'); } });
$('close').onclick = () => { if (!busy) { v.pause(); v.removeAttribute('src'); document.body.classList.remove('open'); vt = null; status(''); } };

function work(text) { busy = true; cancel = false; v.pause(); $('over').style.display = 'flex'; $('prog').textContent = text; native?.busy(true); }
// vrstica napredka iz besedila "... 45 %", s priblizno oceno preostalega casa
let mark = null;
new MutationObserver(() => {
  const m = $('prog').textContent.match(/^(.*?)(\d+) %/);
  if (!m) { $('fill').style.width = '0'; $('eta').textContent = ''; mark = null; return; }
  const pct = +m[2]; $('fill').style.width = pct + '%';
  if (!mark || mark.what !== m[1] || pct < mark.pct) mark = {what: m[1], pct, t: Date.now()};
  if (pct - mark.pct >= 3) { const left = Math.round((Date.now() - mark.t) / (pct - mark.pct) * (100 - pct) / 1000); $('eta').textContent = 'še približno ' + (left >= 60 ? Math.ceil(left / 60) + ' min' : left + ' s'); }
}).observe($('prog'), {childList: true});
function idle() { busy = false; $('over').style.display = 'none'; native?.busy(false); }
$('cancel').onclick = () => { cancel = true; $('prog').textContent = 'Prekinjam...'; };

// samodejna izbira: najbolj zivahni 3-sekundni deli (gibanje + glasnost)
$('auto').onclick = async () => {
  if (dur <= 8) return status('Video je prekratek za samodejno rezanje.');
  work('Analiziram...');
  try {
    // hitro: dekodira samo kljucne slike in kratek vzorec zvoka za vsako tocko
    const n = Math.min(150, Math.ceil(dur)), step = dur / n;
    const motion = new Array(n).fill(0), loud = new Array(n).fill(0), count = new Array(n).fill(0);
    const stop = () => { if (cancel) throw new Error('Prekinjeno'); };
    const video = async () => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d', {willReadFrequently: true});
    let prev, last = 0;
    const measure = frame => {
      const d = x.getImageData(0, 0, 64, 36).data;
      if (prev) { let sum = 0; for (let j = 0; j < d.length; j += 4) sum += Math.abs(d[j + 1] - prev[j + 1]); last = sum; }
      prev = d; return last;
    };
    const packets = new EncodedPacketSink(vt), keys = [], found = new Map();
    for (let i = 0; i < n; i++) {
      stop();
      const k = await packets.getKeyPacket(t0 + i * step, {verifyKeyPackets: true});
      keys.push(k ? k.timestamp : t0); if (k) found.set(k.timestamp, k);
    }
    if (found.size >= n / 4) {
      // dekodira samo kljucne slike
      const diff = [], config = await vt.getDecoderConfig();
      let failed, done = 0;
      const decoder = new VideoDecoder({
        output: f => { x.drawImage(f, 0, 0, 64, 36); f.close(); diff.push(measure()); $('prog').textContent = 'Analiziram sliko ' + Math.round(100 * ++done / found.size) + ' %'; },
        error: e => failed = e
      });
      decoder.configure(config);
      for (const k of found.values()) {
        while (decoder.decodeQueueSize > 4 && !failed) await new Promise(r => setTimeout(r, 2));
        if (cancel || failed) break;
        decoder.decode(k.toEncodedVideoChunk());
      }
      stop(); if (failed) throw failed;
      await decoder.flush(); decoder.close();
      const byTime = new Map([...found.keys()].map((t, i) => [t, diff[i] || 0]));
      keys.forEach((t, i) => motion[i] = byTime.get(t) || 0);
    } else {
      // kljucne slike so prevec narazen
      let i = 0;
      for await (const s of new VideoSampleSink(vt).samplesAtTimestamps(keys.map((_, j) => t0 + j * step))) {
        if (cancel) { s?.close(); stop(); }
        if (s) { s.draw(x, 0, 0, 64, 36); s.close(); motion[i] = measure(); }
        $('prog').textContent = 'Analiziram sliko ' + Math.round(100 * ++i / n) + ' %';
      }
    }
    };
    const audio = async () => { if (at) {
      const sink = new AudioSampleSink(at);
      for (let j = 0; j < n; j++) {
        stop();
        const from = t0 + j * step;
        for await (const s of sink.samples(from, from + .1)) {
          const o = {planeIndex: 0, format: 'f32-planar'}, a = new Float32Array(s.allocationSize(o) / 4); s.copyTo(a, o); s.close();
          for (const q of a) loud[j] += q * q; count[j] += a.length;
        }
      }
    } };
    await Promise.all([video(), audio()]);
    const rms = loud.map((q, i) => count[i] ? Math.sqrt(q / count[i]) : 0);
    const norm = a => { const m = a.reduce((p, q) => p + q, 0) / a.length || 1; return a.map(q => q / m); };
    const m = norm(motion), l = norm(rms), score = m.map((q, i) => q + l[i]);
    const target = Math.min(60, Math.max(8, dur * .4)), cand = [];
    const w = Math.max(1, Math.round(3 / step));
    for (let i = 0; i + w <= n; i++) cand.push([score.slice(i, i + w).reduce((p, q) => p + q, 0), i * step]);
    cand.sort((a, b) => b[0] - a[0]);
    const picked = []; let total = 0;
    for (const [, i] of cand) {
      const a = i, b = Math.min(i + 3, dur);
      if (picked.every(([x, y]) => b <= x || a >= y)) { picked.push([a, b]); total += b - a; if (total >= target - .5) break; }
    }
    picked.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [a, b] of picked) if (merged.length && a - merged.at(-1)[1] < .3) merged.at(-1)[1] = b; else merged.push([a, b]);
    hist.push(JSON.stringify(segs)); segs = merged; sel = 0; draw();
    status('Izbrani najbolj živahni deli. Preglej jih.');
  } catch (e) { status(e.message); }
  idle();
};

const SIZES = {orig: null, v_blur: [1080, 1920], v_crop: [1080, 1920], h: [1920, 1080], s: [1080, 1080]};
function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }

function wrap(x, text, max) {
  const out = ['']; for (const w of text.split(/\s+/)) { const t = (out.at(-1) + ' ' + w).trim(); if (x.measureText(t).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = t; } return out;
}

// bere zvok enega odseka in ga sproti pretvori v stereo 48 kHz z izbrano hitrostjo
function reader(a, b, times, rates) {
  const it = at ? new AudioSampleSink(at).samples(t0 + a, t0 + b) : null;
  let cur = null, done = !it, n = 0;
  async function next() {
    const {value, done: end} = await it.next();
    if (end || !value) { done = true; cur = null; return; }
    const ch = [0, 1].map(c => { const o = {planeIndex: Math.min(c, value.numberOfChannels - 1), format: 'f32-planar'}, d = new Float32Array(value.allocationSize(o) / 4); value.copyTo(d, o); return d; });
    cur = {t: value.timestamp - t0, rate: value.sampleRate, ch}; value.close();
  }
  return {
    async read(L, R) {
      for (let i = 0; i < L.length; i++, n++) {
        const k = Math.min(times.length - 1, Math.floor(n * FPS / RATE)), t = times[k] + (n / RATE - k / FPS) * rates[k];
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

// za vsako izhodno sliko: cas v izvirniku, hitrost in povecava
function plan(a, b, speed) {
  const times = [], rates = [], zooms = [], slow = $('slow').checked, zoom = $('zoom').checked;
  let t = a;
  while (t < b - .5 / FPS * speed) {
    const near = moments.find(m => t >= m - 1 && t <= m + .8);
    const rate = slow && near !== undefined ? speed * .5 : speed;
    times.push(t); rates.push(rate);
    zooms.push(zoom && near !== undefined ? 1 + .18 * Math.max(0, Math.min(1, (t - near + 1) / .3, (near + .8 - t) / .3)) : 1);
    t += rate / FPS;
  }
  return {times, rates, zooms};
}

async function exportVideo(list, suffix, label) {
  const speed = +$('speed').value, fmt = $('fmt').value, look = LOOKS[$('look').value], title = $('title').value.trim(), mute = $('mute').checked;
  const sw = await vt.getDisplayWidth(), sh = await vt.getDisplayHeight();
  const scale = Math.min(1, 1920 / Math.max(sw, sh));
  const [W, H] = SIZES[fmt] || [Math.round(sw * scale / 2) * 2, Math.round(sh * scale / 2) * 2];
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const x = canvas.getContext('2d', {alpha: false});
  const small = document.createElement('canvas'); small.width = Math.round(W / 20); small.height = Math.round(H / 20);
  const sx = small.getContext('2d');
  const fit = (w, h, cover) => { const k = (cover ? Math.max : Math.min)(w / sw, h / sh); return [(w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k]; };
  let music = null;
  const mf = $('mf').files[0];
  if (mf) { const ctx = new OfflineAudioContext(2, 1, RATE); music = await ctx.decodeAudioData(await mf.arrayBuffer()); }

  const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], {width: W, height: H});
  const acodec = await getFirstEncodableAudioCodec(['aac', 'opus'], {numberOfChannels: 2, sampleRate: RATE});
  if (!vcodec) throw new Error('Telefon ne zna zakodirati videa te velikosti.');
  const chunks = [];
  if (native && !native.begin()) throw new Error('Ne morem ustvariti datoteke.');
  const target = new StreamTarget(new WritableStream({write(c) {
    if (native) { if (!native.write(c.position, b64(c.data))) throw new Error('Ni prostora na telefonu.'); }
    else chunks.push({p: c.position, d: c.data.slice()});
  }}), {chunked: true, chunkSize: 1 << 20});
  const out = new Output({format: new Mp4OutputFormat({fastStart: false}), target});
  const vs = new CanvasSource(canvas, {codec: vcodec, bitrate: W * H > 1500000 ? 8e6 : 5e6});
  out.addVideoTrack(vs, {frameRate: FPS});
  let as = null;
  if (acodec && (at && !mute || music)) { as = new AudioSampleSource({codec: acodec, bitrate: 160000}); out.addAudioTrack(as); }
  await out.start();

  const plans = list.map(([a, b]) => plan(a, b, speed)), lengths = plans.map(p => p.times.length);
  const all = lengths.reduce((p, q) => p + q, 0);
  let frame = 0, samples = 0;
  try {
    for (let s = 0; s < list.length; s++) {
      const [a, b] = list[s], count = lengths[s], {times, rates, zooms} = plans[s];
      const frames = new VideoSampleSink(vt).samplesAtTimestamps((function*() { for (const t of times) yield t0 + Math.min(t, b - .001); })());
      const sound = reader(a, b, times, rates);
      let last = null;
      const soundFrom = samples, soundLen = Math.round(count / FPS * RATE);
      for (let k = 0; k < count; k++, frame++) {
        if (cancel) throw new Error('Izvoz prekinjen.');
        const {value} = await frames.next();
        if (value) { last?.close(); last = value; }
        x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        if (last) {
          if (fmt === 'v_blur') { last.draw(sx, ...fit(small.width, small.height, true)); x.filter = 'blur(12px) brightness(.7)'; x.drawImage(small, -30, -30, W + 60, H + 60); }
          x.filter = look; x.save(); x.translate(W / 2, H / 2); x.scale(zooms[k], zooms[k]); x.translate(-W / 2, -H / 2);
          last.draw(x, ...fit(W, H, fmt === 'v_crop')); x.restore();
        }
        if (title) {
          x.filter = 'none'; x.font = `bold ${Math.round(Math.min(W, H) / 13)}px sans-serif`; x.textAlign = 'center';
          x.lineWidth = Math.min(W, H) / 120; x.strokeStyle = '#000'; x.fillStyle = '#ff0'; x.lineJoin = 'round';
          wrap(x, title, W * .85).forEach((t, i) => { const y = H * .12 + i * Math.min(W, H) / 11; x.strokeText(t, W / 2, y); x.fillText(t, W / 2, y); });
        }
        // prehod: zatemnitev ali blisk na zacetku in koncu odseka
        const how = $('trans').value;
        if (how !== 'none' && list.length > 1) {
          const inn = s > 0 ? 1 - k / 6 : 0, outt = s < list.length - 1 ? 1 - (count - 1 - k) / 6 : 0, strength = Math.max(0, inn, outt);
          if (strength) { x.filter = 'none'; x.globalAlpha = strength; x.fillStyle = how === 'flash' ? '#fff' : '#000'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
        }
        await vs.add(frame / FPS, 1 / FPS);
        // zvok dodajamo sproti, po pol sekunde
        if (as && (k % 15 === 14 || k === count - 1)) {
          const end = Math.round((frame + 1) / FPS * RATE), len = end - samples, data = new Float32Array(len * 2), L = data.subarray(0, len), R = data.subarray(len);
          if (mute) { } else await sound.read(L, R);
          // glasnost originala, kratek prehod na rezih (brez pokanja) in glasba
          const own = +$('vol').value / 100, ramp = RATE * .02, loud = +$('mvol').value / 100;
          for (let c = 0; c < 2; c++) {
            const d = c ? R : L, m = music && music.getChannelData(Math.min(c, music.numberOfChannels - 1));
            for (let i = 0; i < len; i++) {
              const at0 = samples + i - soundFrom, f = Math.max(0, Math.min(1, at0 / ramp, (soundLen - at0) / ramp));
              d[i] = Math.max(-1, Math.min(1, d[i] * own * f + (m ? m[(samples + i) % m.length] * loud : 0)));
            }
          }
          const smp = new AudioSample({data, format: 'f32-planar', numberOfChannels: 2, sampleRate: RATE, timestamp: samples / RATE});
          await as.add(smp); smp.close(); samples = end;
        }
        if (k % 10 === 0) { $('prog').textContent = label + 'Izvažam ' + Math.round(100 * frame / all) + ' %'; await new Promise(r => setTimeout(r)); }
      }
      last?.close(); await frames.return(); await sound.close();
    }
    await out.finalize();
  } catch (e) { await out.cancel().catch(() => {}); native?.abort(); throw e; }
  const name = 'KillReel_' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + suffix + '.mp4';
  if (native) { const err = native.finish(name); if (err) throw new Error(err); return 'Shranjeno v Galerijo (Movies/KillReel): ' + name; }
  const buf = new Uint8Array(Math.max(...chunks.map(c => c.p + c.d.length))); chunks.forEach(c => buf.set(c.d, c.p));
  window.result = new Blob([buf], {type: 'video/mp4'}); (window.results ||= []).push(window.result);
  return 'Izvoženo (' + (buf.length / 1e6).toFixed(1) + ' MB)';
}
$('go').onclick = async () => {
  work('Pripravljam izvoz...');
  try {
    if ($('each').checked && segs.length > 1) {
      const list = [...segs];
      for (let i = 0; i < list.length; i++) await exportVideo([list[i]], '_' + (i + 1), 'Video ' + (i + 1) + '/' + list.length + ' · ');
      status('Shranjenih videov: ' + list.length + (native ? ' (Galerija, Movies/KillReel)' : ''));
    } else status(await exportVideo(segs, '', ''));
  } catch (e) { status('Napaka: ' + e.message); }
  idle();
};

// posodobitve z racunalnika
window.updated = msg => { if (msg) status(msg); else location.reload(); };
if (native?.ready) native.ready();
// shramba lahko manjka, zato nikoli ne sme povzrociti napake
const store = {get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, val) => { try { localStorage.setItem(k, val); } catch (e) {} }};
$('upd').onclick = () => {
  if (!native?.update) return status('Posodabljanje deluje samo v aplikaciji.');
  status('Preverjam posodobitve...'); native.update();
};

// --- iskanje trenutkov po primeru (kill, assist ...) ---
const TW = 64, TH = 32, VIEW = 960;
let examples = [];
try { examples = JSON.parse(store.get('examples') || '[]'); } catch (e) {}

function viewCanvas(w, h) {
  const k = VIEW / Math.max(w, h), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k); return c;
}
// robovi izrezanega obmocja, normalizirani: napis ostane enak, tudi ko se ozadje spreminja
function signature(source, r) {
  const c = signature.c || (signature.c = Object.assign(document.createElement('canvas'), {width: TW, height: TH}));
  const x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(source, r[0] * source.width, r[1] * source.height, r[2] * source.width, r[3] * source.height, 0, 0, TW, TH);
  const d = x.getImageData(0, 0, TW, TH).data, g = new Float32Array(TW * TH), e = new Float32Array(TW * TH);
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
    ex.sig.forEach((q, i) => { const v = Math.max(0, Math.min(255, q * 3000)); img.data.set([v, v, v, 255], i * 4); });
    x.putImageData(img, 0, 0); return c;
  }));
}
showExamples();

$('pick').onclick = () => {
  v.pause(); const r = v.getBoundingClientRect(), box = $('box');
  Object.assign(box.style, {display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'});
  box.firstChild.style.cssText = '';
  status('Obkroži napis ali ikono na videu.');
  let from, rect;
  const point = e => [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); from = point(e); };
  box.onpointermove = e => {
    if (!from) return; const p = point(e);
    rect = [Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])];
    Object.assign(box.firstChild.style, {left: rect[0] * 100 + '%', top: rect[1] * 100 + '%', width: rect[2] * 100 + '%', height: rect[3] * 100 + '%'});
  };
  box.onpointerup = () => {
    box.style.display = 'none';
    if (!rect || rect[2] < .02 || rect[3] < .01) return status('Območje je premajhno, poskusi znova.');
    const full = viewCanvas(v.videoWidth, v.videoHeight); full.getContext('2d').drawImage(v, 0, 0, full.width, full.height);
    const sig = signature(full, rect);
    if (!sig) return status('V območju ni nič razločnega, obkroži napis.');
    examples.push({rect, sig: Array.from(sig, q => Math.round(q * 1e4) / 1e4)}); examples = examples.slice(-8);
    store.set('examples', JSON.stringify(examples)); showExamples();
    status('Primer shranjen. Pritisni Išči.');
  };
};
$('forget').onclick = () => { examples = []; store.set('examples', '[]'); showExamples(); };

// odsek okoli trenutka; prekrivajoci se zdruzijo
function around(times) {
  const pre = +$('pre').value, post = +$('post').value, out = [];
  for (const [first, last] of times) {
    const a = Math.max(0, first - pre), b = Math.min(dur, last + post);
    if (out.length && a <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], b); else out.push([a, b]);
  }
  return out;
}

$('find').onclick = async () => {
  if (!examples.length) return status('Najprej označi vsaj en primer.');
  work('Iščem trenutke...');
  try {
    const sw = await vt.getDisplayWidth(), sh = await vt.getDisplayHeight(), full = viewCanvas(sw, sh), x = full.getContext('2d');
    const step = .5, n = Math.floor(dur / step), limit = +$('sens').value, events = [];
    let i = 0;
    for await (const s of new VideoSampleSink(vt).samplesAtTimestamps((function*() { for (let k = 0; k < n; k++) yield t0 + k * step; })())) {
      if (cancel) { s?.close(); throw new Error('Prekinjeno'); }
      const t = i * step;
      if (s) {
        s.draw(x, 0, 0, full.width, full.height); s.close();
        if (examples.some(ex => { const sig = signature(full, ex.rect); return sig && similar(sig, ex.sig) >= limit; })) {
          if (events.length && t - events.at(-1)[1] <= 2) events.at(-1)[1] = t; else events.push([t, t]);
        }
      }
      if (++i % 10 === 0) { $('prog').textContent = 'Iščem trenutke ' + Math.round(100 * i / n) + ' %'; await new Promise(r => setTimeout(r)); }
    }
    if (!events.length) status('Nič ni bilo najdeno. Izberi "Ohlapno" ali označi nov primer.');
    else { hist.push(JSON.stringify(segs)); moments = events.map(e => e[0]); segs = around(events); sel = 0; draw(); status('Najdenih trenutkov: ' + events.length + '. Preglej jih in pritisni Izvozi.'); }
  } catch (e) { status(e.message); }
  idle();
};

// rocno: vsak pritisk doda odsek okoli trenutnega mesta
let marks = [], marked = null;
$('mark').onclick = () => {
  if (marked !== JSON.stringify(segs)) marks = [];
  moments = [...new Set([...moments, v.currentTime])];
  marks.push([v.currentTime, v.currentTime]); marks.sort((a, b) => a[0] - b[0]);
  hist.push(JSON.stringify(segs)); segs = around(marks); sel = 0; marked = JSON.stringify(segs); draw();
  status('Označenih trenutkov: ' + marks.length);
};
