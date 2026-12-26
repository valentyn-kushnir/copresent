/*! copresent · HTML slides with drawing, presenter view and live co-presenters · MIT */
(function () {
'use strict';

/* =========================================================
   One file, four views of the same page, picked by the hash:
     index.html#3       the deck, opened on slide 3
     index.html#notes   presenter view: current + next slide, notes, timer
     index.html#screen  clean audience window to share in Zoom or Meet
     index.html#print   every slide as a page, for "Save as PDF"
   The deck window is the source of truth. The other windows are its
   children and talk to it with postMessage, so it also works from file://
   ========================================================= */

const script = document.currentScript;
const opt = {
  name: script.dataset.name || document.title || 'Presentation',
  brand: script.dataset.brand || '',
  background: script.dataset.background !== 'off',
  peerjs: script.dataset.peerjs || 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
};
const PEERJS_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
const W = 1920, H = 1080, TAG = 'copresent';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get(k) { try { return localStorage.getItem(TAG + '.' + k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(TAG + '.' + k, v); } catch (_) {} },
};
const VIEW = ({ '#notes': 'notes', '#screen': 'screen', '#print': 'print' })[location.hash] || 'deck';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const body = document.body;
body.classList.add('view-' + VIEW);

/* ---------- slides and notes ---------- */
const slides = $$('.slide'), N = slides.length;
if (!N) { console.error('copresent: no <section class="slide"> found'); return; }
const titles = slides.map((s, i) => s.dataset.title || (($('h1,h2,h3', s) || {}).textContent || 'Slide ' + (i + 1)).trim());
const notes = slides.map(s => { const n = $('.notes', s); if (!n) return ''; n.remove(); return n.innerHTML; });
let cur = 0;
const clamp = i => Math.max(0, Math.min(N - 1, i | 0));

/* ---------- page skeleton ---------- */
const icon = {
  live: '<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 000 7M15.5 8.5a5 5 0 010 7M5.6 5.6a9 9 0 000 12.8M18.4 5.6a9 9 0 010 12.8"/>',
  pen: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  notes: '<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>',
  pdf: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  fs: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  hl: '<path d="M9 14l-5 5v1h5l2-2"/><path d="M9 14l7-9 4 4-9 7z"/><path d="M8 13l4 4"/>',
  laser: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  eraser: '<path d="M15 4l5 5-10 10H6l-3-3z"/><path d="M11 8l5 5M10 20h10"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  clear: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${icon[k]}</svg>`;
function add(html, parent = body) { const t = document.createElement('template'); t.innerHTML = html.trim(); const el = t.content.firstElementChild; parent.appendChild(el); return el; }

const stage = document.createElement('div'); stage.className = 'stage';
slides[0].before(stage); slides.forEach(s => stage.appendChild(s));
const opener = $('.opener');

/* ---------- numbers that count up: <b data-count="1200"> ---------- */
const fmt = (el, v) => { const d = +(el.dataset.dec || 0); return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
function finishCounts(root) { $$('[data-count]', root).forEach(e => { e.textContent = fmt(e, +e.dataset.count); }); }
function countUp(el) {
  const to = +el.dataset.count, from = +(el.dataset.from || 0), t0 = performance.now(), run = el._run = {};
  (function f(t) { if (el._run !== run) return; const p = Math.min(1, Math.max(0, (t - t0) / 1800)), e = 1 - Math.pow(1 - p, 4);
    el.textContent = fmt(el, from + (to - from) * e); if (p < 1) requestAnimationFrame(f); })(t0);
}

/* =========================================================
   PRINT VIEW
   ========================================================= */
if (VIEW === 'print') {
  if (opener) opener.remove();
  slides.forEach(s => s.classList.add('on'));
  finishCounts(document);
  const ready = document.fonts && document.fonts.ready || Promise.resolve();
  const pics = $$('img').map(i => { i.loading = 'eager'; return i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }); });
  Promise.all([ready, ...pics]).then(() => setTimeout(() => window.print(), 300));
  return;
}

/* =========================================================
   DRAWING MODEL, shared by all views (stage coordinates, 1920×1080)
   ========================================================= */
const COLORS = ['#4CFFE9', '#F2C100', '#FF4D8D', '#FFFFFF', '#B154FB'];
const WIDTH = { pen: 5, hl: 26 };
const LASER_MS = 600;
const ink = new Map(), byId = new Map(), lasers = new Map();
let dirty = true;
const canvas = document.createElement('canvas'); canvas.className = 'ink';
const RES = VIEW === 'notes' ? 1 : 2;
canvas.width = W * RES; canvas.height = H * RES;
const ctx = canvas.getContext('2d'); ctx.scale(RES, RES);

const list = n => { if (!ink.has(n)) ink.set(n, []); return ink.get(n); };
/* Everything that arrives from another browser is checked before it is used. */
const okId = v => typeof v === 'string' && v.length < 80;
const okColor = c => /^#[0-9a-f]{6}$/i.test(c) ? c : COLORS[0];
const okPts = a => (Array.isArray(a) ? a.slice(0, 5000) : []).filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).map(q => [q[0], q[1]]);
function addStroke(o) {
  const p = okPts(o.p);
  if (!okId(o.id) || byId.has(o.id) || !p.length) return;
  const s = { id: o.id, s: clamp(o.s), c: okColor(o.c), k: o.k === 'hl' ? 'hl' : 'pen', p };
  list(s.s).push(s); byId.set(s.id, s); dirty = true; toChildren({ type: 'ink', m: { t: 's0', ...s } });
}
function addPts(id, pts) { const s = byId.get(id); pts = okPts(pts); if (!s || !pts.length || s.p.length > 50000) return; s.p.push(...pts); dirty = true; toChildren({ type: 'ink', m: { t: 's1', id, p: pts } }); }
function delIds(ids) {
  if (!Array.isArray(ids)) return;
  ids.forEach(id => { const s = byId.get(id); if (!s) return; const a = list(s.s); a.splice(a.indexOf(s), 1); byId.delete(id); });
  dirty = true; toChildren({ type: 'ink', m: { t: 'del', ids } });
}
function clearSlide(n) { n = clamp(n); list(n).forEach(s => byId.delete(s.id)); ink.set(n, []); dirty = true; toChildren({ type: 'ink', m: { t: 'clear', s: n } }); }
function laser(who, pts, c, name) {
  pts = okPts(pts); if (!pts.length) return; who = String(who).slice(0, 80); name = String(name || '').slice(0, 40); c = okColor(c);
  if (!lasers.has(who)) lasers.set(who, { pts: [] });
  const L = lasers.get(who), t = performance.now(), h = pts[pts.length - 1];
  pts.forEach(p => L.pts.push({ x: p[0], y: p[1], t }));
  L.c = c; L.n = who === 'me' ? '' : name; L.hx = h[0]; L.hy = h[1]; L.last = t;
  toChildren({ type: 'ink', m: { t: 'lz', a: who === 'me' ? 'host' : who, p: pts, c, n: name } });
}
function applyInk(m) {
  switch (m && m.t) {
    case 's0': addStroke(m); return true;
    case 's1': addPts(m.id, m.p); return true;
    case 'del': delIds(m.ids); return true;
    case 'clear': clearSlide(m.s); return true;
    case 'lz': laser(m.a, m.p, m.c, m.n); return true;
  }
  return false;
}
function loadStrokes(a) { ink.clear(); byId.clear(); (Array.isArray(a) ? a : []).forEach(addStroke); dirty = true; }

function trace(p) {
  ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
  if (p.length === 1) { ctx.lineTo(p[0][0] + .1, p[0][1]); return; }
  for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
  const l = p[p.length - 1]; ctx.lineTo(l[0], l[1]);
}
function drawStroke(s) {
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = s.c; ctx.lineWidth = WIDTH[s.k];
  if (s.k === 'hl') ctx.globalAlpha = .42; else { ctx.shadowColor = s.c; ctx.shadowBlur = 10; }
  trace(s.p); ctx.stroke(); ctx.restore();
}
function drawLaser(L, now) {
  const p = L.pts, age = now - L.last;
  ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = ctx.strokeStyle = L.c; ctx.shadowBlur = 18;
  for (let i = 1; i < p.length; i++) { const a = Math.max(0, 1 - (now - p[i].t) / LASER_MS); ctx.globalAlpha = a; ctx.lineWidth = 2 + 6 * a; ctx.beginPath(); ctx.moveTo(p[i - 1].x, p[i - 1].y); ctx.lineTo(p[i].x, p[i].y); ctx.stroke(); }
  if (age < 1200) {
    const dot = (r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(L.hx, L.hy, r, 0, 6.283); ctx.fill(); };
    ctx.globalAlpha = 1 - age / 1200; ctx.shadowBlur = 28; dot(7, '#fff'); dot(3.5, L.c);
    if (L.n) {
      ctx.shadowBlur = 0; ctx.font = '600 15px Inter,system-ui,sans-serif';
      const w = ctx.measureText(L.n).width + 20, x = L.hx + 14, y = L.hy + 12;
      ctx.fillStyle = 'rgba(14,13,36,.88)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, 26, 13) : ctx.rect(x, y, w, 26); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(L.n, x + 10, y + 18);
    }
  }
  ctx.restore();
}
(function loop() {
  const now = performance.now(); let moving = false;
  lasers.forEach((L, k) => { L.pts = L.pts.filter(q => now - q.t < LASER_MS); if (now - L.last < 1300) moving = true; else { lasers.delete(k); dirty = true; } });
  if (dirty || moving) { ctx.clearRect(0, 0, W, H); list(cur).forEach(drawStroke); lasers.forEach(L => drawLaser(L, now)); dirty = false; }
  requestAnimationFrame(loop);
})();

/* =========================================================
   WINDOWS: deck (parent) <-> notes and screen (children)
   ========================================================= */
const children = new Map();                       // window -> 'notes' | 'screen'
function toChildren(m) { children.forEach((_, w) => { if (w.closed) children.delete(w); else w.postMessage({ ...m, tag: TAG }, '*'); }); }
const toDeck = m => { try { window.opener && window.opener.postMessage({ ...m, tag: TAG }, '*'); } catch (_) {} };
let zoomed = null;
function setZoom(src) { zoomed = src || null; const b = $('.zoom'); if (!b) return; if (zoomed) $('img', b).src = zoomed; b.classList.toggle('on', !!zoomed); toChildren({ type: 'zoom', src: zoomed }); }

/* Children say hello every 2 seconds, so the link survives a reload of either window. */
function linkToDeck(onMessage) {
  addEventListener('message', e => { if (e.source === window.opener && e.data && e.data.tag === TAG) onMessage(e.data); });
  const hi = fresh => toDeck({ type: 'hello', view: VIEW, fresh });
  hi(true); setInterval(hi, 2000, false);
}

/* ---------- show a slide ---------- */
const afterShow = [];
function show(i) {
  cur = clamp(i);
  slides.forEach((s, k) => s.classList.toggle('on', k === cur));
  $$('[data-count]', slides[cur]).forEach(e => { if (calm) { e.textContent = fmt(e, +e.dataset.count); return; } e.textContent = fmt(e, +(e.dataset.from || 0)); setTimeout(() => countUp(e), 350); });
  $('.foot .cnt').textContent = String(cur + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0');
  $('.prog').style.width = (cur + 1) / N * 100 + '%';
  if (VIEW === 'deck') try { history.replaceState(null, '', '#' + (cur + 1)); } catch (_) {}
  dirty = true; toChildren({ type: 'slide', i: cur });
  afterShow.forEach(f => f(cur));
}
const NEXT = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'], PREV = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];
/* which slide a key asks for, or null */
const keyTarget = e => NEXT.includes(e.key) ? cur + 1 : PREV.includes(e.key) ? cur - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? N - 1 : null;
const typing = e => e.target.closest && (e.target.closest('input,textarea,select,[contenteditable]') || ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button,a')));
const modified = e => e.metaKey || e.ctrlKey || e.altKey;
/* a mouse click must not leave focus on a button, or Space would press it again */
addEventListener('click', e => { const b = e.detail && e.target.closest('button'); if (b) b.blur(); });
function toggleFs() { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); }

/* =========================================================
   PRESENTER VIEW
   ========================================================= */
if (VIEW === 'notes') {
  if (opener) opener.remove();
  document.title = 'Notes · ' + opt.name;
  add(`<div class="pn">
    <section class="pn-now">
      <header><b class="pn-num"></b><span class="pn-title"></span><i class="pn-off">Not connected to the deck</i></header>
      <div class="pv pv-cur"><div class="pv-in"></div></div>
      <div class="pn-bar">
        <button class="pn-b" data-a="prev">← Back</button><button class="pn-b main" data-a="next">Next →</button>
        <div class="pn-time"><b class="pn-timer">00:00</b><button class="pn-l" data-a="pause">Pause</button><button class="pn-l" data-a="reset">Reset</button></div>
        <div class="pn-clock"></div>
      </div>
    </section>
    <section class="pn-side">
      <header><b>Next</b><span class="pn-next"></span></header>
      <div class="pv pv-next"><div class="pv-in"></div></div>
      <header class="pn-nh"><b>Notes</b><span></span><button class="pn-l" data-a="less" title="Smaller text (-)">A−</button><button class="pn-l" data-a="more" title="Larger text (+)">A+</button></header>
      <div class="pn-body" tabindex="0"></div>
    </section></div>`);
  const fit = () => $$('.pv').forEach(p => p.style.setProperty('--s', p.clientWidth / W));
  addEventListener('resize', fit); addEventListener('load', fit); fit();
  const ro = new ResizeObserver(fit); $$('.pv').forEach(p => ro.observe(p));
  const preview = (box, i) => {
    box.innerHTML = '';
    if (i >= N) { box.innerHTML = '<div class="pv-end">End of the presentation</div>'; return; }
    const c = slides[i].cloneNode(true); c.classList.add('on'); finishCounts(c); box.appendChild(c);
  };
  const render = i => {
    cur = clamp(i); dirty = true;
    preview($('.pv-cur .pv-in'), cur); $('.pv-cur .pv-in').appendChild(canvas); preview($('.pv-next .pv-in'), cur + 1);
    $('.pn-num').textContent = (cur + 1) + ' / ' + N; $('.pn-title').textContent = titles[cur];
    $('.pn-next').textContent = cur < N - 1 ? titles[cur + 1] : '';
    $('.pn-body').innerHTML = notes[cur] || '<p class="pn-none">No notes for this slide.</p>'; $('.pn-body').scrollTop = 0;
  };
  const go = i => toDeck({ type: 'go', i: clamp(i) });
  let seen = 0;
  linkToDeck(d => {
    seen = Date.now();
    if (d.type === 'slide') { if (d.i !== cur) render(d.i); }
    else if (d.type === 'ink') applyInk(d.m);
    else if (d.type === 'state') { loadStrokes(d.strokes); render(d.cur); }
  });
  setInterval(() => body.classList.toggle('offline', Date.now() - seen > 5000), 1000);

  /* timer: starts when the window opens */
  let base = 0, from = Date.now();
  const elapsed = () => base + (from ? Date.now() - from : 0);
  const tick = () => { const s = Math.floor(elapsed() / 1000), h = Math.floor(s / 3600), p = n => String(n).padStart(2, '0');
    $('.pn-timer').textContent = (h ? h + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
    $('.pn-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  setInterval(tick, 250); tick();

  let size = +(store.get('noteSize') || 22);
  const setSize = v => { size = Math.max(14, Math.min(44, v)); $('.pn-body').style.fontSize = size + 'px'; store.set('noteSize', size); };
  setSize(size);
  const act = {
    prev: () => go(cur - 1), next: () => go(cur + 1), less: () => setSize(size - 2), more: () => setSize(size + 2),
    reset: () => { base = 0; if (from) from = Date.now(); tick(); },
    pause: () => { if (from) { base = elapsed(); from = 0; } else from = Date.now(); $('[data-a=pause]').textContent = from ? 'Pause' : 'Resume'; },
  };
  $('.pn').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act[b.dataset.a](); });
  addEventListener('keydown', e => {
    if (typing(e) || modified(e)) return;
    if (e.key === '+' || e.key === '=') return act.more(); if (e.key === '-') return act.less();
    /* up and down scroll long notes when the notes have focus */
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.closest('.pn-body')) return;
    const t = keyTarget(e); if (t !== null) { e.preventDefault(); go(t); }
  });
  render(0);
  return;
}

/* =========================================================
   STAGE, used by the deck and by the audience window
   ========================================================= */
stage.appendChild(canvas);
add(`<div class="foot"><span>${esc(opt.brand)}</span><span class="cnt"></span></div>`, stage);
add('<div class="prog"></div>');
add('<div class="zoom"><img alt=""></div>');
const fitStage = () => stage.style.setProperty('--s', Math.min(innerWidth / W, innerHeight / H));
addEventListener('resize', fitStage); fitStage();

if (opt.background) {
  const bg = document.createElement('div'); bg.className = 'bg'; bg.innerHTML = '<i></i><i></i><i></i><i></i>';
  const fx = document.createElement('canvas'); fx.className = 'fx'; body.prepend(bg, fx);
  if (!calm) particles(fx);
}
function particles(cv) {
  const cx = cv.getContext('2d'), C = ['#4CFFE9', '#B154FB', '#00E4A6', '#476AFF', '#F2C100'];
  let w, h, d, mx = .5, my = .5;
  const rs = () => { d = devicePixelRatio || 1; w = cv.width = innerWidth * d; h = cv.height = innerHeight * d; };
  rs(); addEventListener('resize', rs); addEventListener('mousemove', e => { mx = e.clientX / innerWidth; my = e.clientY / innerHeight; });
  const P = Array.from({ length: 100 }, (_, i) => ({ x: Math.random(), y: Math.random(), z: Math.random(), a: Math.random() * 6.28, c: C[i % 5] }));
  (function tick(t) {
    cx.clearRect(0, 0, w, h);
    P.forEach((p, i) => { p.y -= .00022 * (p.z + .3); p.x += Math.sin(t / 3000 + p.a) * .0002; if (p.y < -.02) p.y = 1.02;
      cx.globalAlpha = .7 * Math.max(0, .45 + .55 * Math.sin(t / 700 + i)); cx.fillStyle = p.c; cx.beginPath();
      cx.arc((p.x + (mx - .5) * .02 * p.z) * w, (p.y + (my - .5) * .02 * p.z) * h, (p.z * 1.6 + .4) * d, 0, 6.28); cx.fill(); });
    cx.globalAlpha = .07; cx.strokeStyle = '#4CFFE9'; cx.lineWidth = d * .6;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], dx = (a.x - b.x) * w, dy = (a.y - b.y) * h; if (dx * dx + dy * dy < (110 * d) ** 2) { cx.beginPath(); cx.moveTo(a.x * w, a.y * h); cx.lineTo(b.x * w, b.y * h); cx.stroke(); } }
    requestAnimationFrame(tick);
  })(0);
}

/* =========================================================
   AUDIENCE WINDOW: slides and drawings only
   ========================================================= */
if (VIEW === 'screen') {
  if (opener) opener.remove();
  document.title = 'Screen · ' + opt.name;
  addEventListener('keydown', e => { if (modified(e)) return; if (e.key === 'f' || e.key === 'F') return toggleFs(); const t = keyTarget(e); if (t !== null) { e.preventDefault(); toDeck({ type: 'go', i: clamp(t) }); } });
  addEventListener('dblclick', toggleFs);
  show(0);
  linkToDeck(d => {
    if (d.type === 'slide') { if (d.i !== cur) show(d.i); }
    else if (d.type === 'ink') applyInk(d.m);
    else if (d.type === 'zoom') setZoom(d.src);
    else if (d.type === 'state') { loadStrokes(d.strokes); if (d.cur !== cur) show(d.cur); setZoom(d.zoom); }
  });
  return;
}

/* =========================================================
   DECK
   ========================================================= */
const ctl = add(`<div class="ctl">
  <button data-a="live" title="Live session with co-presenters"><span class="dot"></span>${svg('live')}<span class="t">Live</span></button>
  <button data-a="draw" title="Draw on slides (D)">${svg('pen')}Draw</button>
  <button data-a="screen" title="Clean window to share in Zoom or Meet (S)">${svg('screen')}Screen</button>
  <button data-a="notes" title="Presenter view: current slide, next slide, notes (N)">${svg('notes')}Notes</button>
  <button data-a="pdf" title="Save all slides as a PDF">${svg('pdf')}PDF</button>
  <button data-a="fs" title="Fullscreen (F)">${svg('fs')}<span class="t">Fullscreen</span></button></div>`);
const tb = add(`<div class="tb">
  <button data-tool="pen" title="Pen (P)">${svg('pen')}</button><button data-tool="hl" title="Highlighter (H)">${svg('hl')}</button>
  <button data-tool="laser" title="Laser pointer (L)">${svg('laser')}</button><button data-tool="eraser" title="Eraser (E)">${svg('eraser')}</button>
  <div class="sep"></div>${COLORS.map((c, i) => `<button class="sw" data-c="${c}" title="Colour ${i + 1} (${i + 1})"><i style="background:${c};color:${c}"></i></button>`).join('')}<div class="sep"></div>
  <button data-a="undo" title="Undo (Z)">${svg('undo')}</button><button data-a="clear" title="Clear this slide (C)">${svg('clear')}</button><button data-a="close" title="Stop drawing (D or Esc)">${svg('x')}</button></div>`);
const lv = add('<div class="lv"><h5>Live session<button data-a="close" title="Close">×</button></h5><div class="lv-b"></div></div>');
const nav = add('<div class="nav"><button data-d="-1" title="Previous">←</button><button data-d="1" title="Next">→</button></div>');
const toastEl = add('<div class="toast" role="status"></div>');
function toast(t) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => toastEl.classList.remove('on'), 2800); }

function openChild(view, size) {
  const w = window.open(location.href.split('#')[0] + '#' + view, TAG + view + location.pathname.replace(/\W/g, ''), size);
  if (!w) toast('The browser blocked the window. Allow pop-ups for this page.'); else w.focus();
}
const openNotes = () => openChild('notes', 'width=1440,height=860');
const openScreen = () => openChild('screen', 'width=1280,height=760');
const openPrint = () => openChild('print', 'width=1280,height=760');
addEventListener('message', e => {
  const d = e.data; if (!d || d.tag !== TAG || !e.source || e.source.opener !== window) return;
  if (d.type === 'hello' && (d.fresh || !children.has(e.source))) { children.set(e.source, d.view); e.source.postMessage({ tag: TAG, type: 'state', cur, zoom: zoomed, strokes: [...byId.values()] }, '*'); }
  else if (d.type === 'hello') e.source.postMessage({ tag: TAG, type: 'alive' }, '*');
  if (d.type === 'go') go(d.i);
});
setInterval(() => { children.forEach((_, w) => w.closed && children.delete(w)); $('[data-a=screen]', ctl).classList.toggle('open', [...children.values()].includes('screen')); }, 1000);

/* ---------- pointer input: mouse, trackpad, touch, stylus ---------- */
const rnd = n => { const a = crypto.getRandomValues(new Uint8Array(n)); return Array.from(a, b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join(''); };
const me = { id: rnd(8), name: store.get('name') || '' };
const st = { tool: 'pen', color: COLORS[0], on: false, down: false, sid: null, seq: 0, mine: [] };
const canDraw = () => net.role !== 'guest' || net.perm.draw;
const pos = e => { const r = canvas.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width * W).toFixed(1), +((e.clientY - r.top) / r.height * H).toFixed(1)]; };
canvas.addEventListener('pointerdown', e => {
  if (!st.on || !canDraw() || e.button) return; e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  const p = pos(e); st.down = true;
  if (st.tool === 'laser') return; if (st.tool === 'eraser') return erase(p);
  const o = { id: me.id + '.' + (++st.seq), s: cur, c: st.color, k: st.tool, p: [p] };
  st.sid = o.id; st.mine.push(o.id); addStroke(o); send({ t: 's0', ...o });
});
canvas.addEventListener('pointermove', e => {
  if (!st.on || !canDraw()) return;
  const ev = e.getCoalescedEvents ? e.getCoalescedEvents() : [], pts = (ev.length ? ev : [e]).map(pos);
  if (st.tool === 'laser') { laser('me', pts, st.color, me.name); send({ t: 'lz', a: me.id, p: pts, c: st.color, n: me.name }); return; }
  if (!st.down) return; if (st.tool === 'eraser') return pts.forEach(erase);
  if (st.sid) { addPts(st.sid, pts); send({ t: 's1', id: st.sid, p: pts }); }
});
const lift = () => { st.down = false; st.sid = null; };
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
function erase(p) { const hit = list(cur).filter(s => s.p.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < WIDTH[s.k] / 2 + 14)).map(s => s.id); if (hit.length) { delIds(hit); send({ t: 'del', ids: hit }); } }
function undo() { while (st.mine.length) { const id = st.mine.pop(); if (byId.has(id)) { delIds([id]); send({ t: 'del', ids: [id] }); return; } } }
function clearCur() { if (!list(cur).length) return; clearSlide(cur); send({ t: 'clear', s: cur }); toast('Drawings cleared on this slide'); }
function setDraw(v) { if (v && !canDraw()) return toast('Ask the presenter for drawing rights'); st.on = v; lift(); body.classList.toggle('drawing', v); $('[data-a=draw]', ctl).classList.toggle('on', v); }
function setTool(t) { if (!st.on) setDraw(true); if (!st.on) return; st.tool = t; markTool(); }
function markTool() { $$('[data-tool]', tb).forEach(b => b.classList.toggle('on', b.dataset.tool === st.tool)); $$('.sw', tb).forEach(b => b.classList.toggle('on', b.dataset.c === st.color)); body.classList.toggle('t-laser', st.tool === 'laser'); }
function setColor(c) { st.color = c; markTool(); }
markTool();
tb.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const { tool, c, a } = b.dataset; if (tool) setTool(tool); else if (c) setColor(c); else if (a === 'undo') undo(); else if (a === 'clear') clearCur(); else setDraw(false); });

/* =========================================================
   LIVE SESSION over WebRTC (PeerJS). The host relays everything,
   and only the host decides who may switch slides or draw.
   ========================================================= */
const pid = c => 'copresent-' + c.toLowerCase();
const net = { role: null, peer: null, host: null, guests: new Map(), perm: { nav: false, draw: false }, code: '', hostName: '', status: '' };
function relay(m, except) { net.guests.forEach((g, id) => { if (id !== except && g.conn.open) g.conn.send(m); }); }
function send(m) { if (net.role === 'host') relay(m); else if (net.role === 'guest' && net.host && net.host.open) net.host.send(m); }
function loadPeer() {
  return window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = opt.peerjs;
    if (!script.dataset.peerjs) { s.integrity = PEERJS_SRI; s.crossOrigin = 'anonymous'; }
    s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Could not load PeerJS. Check the internet connection.')); }; document.head.appendChild(s); });
}
function saveName() { const el = $('.lv-name'), v = (el ? el.value : me.name).trim(); if (!v) { toast('Enter your name first'); if (el) el.focus(); return false; } me.name = v.slice(0, 40); store.set('name', me.name); return true; }
async function begin(status) { if (!saveName()) return false; net.status = status; renderLv(); try { await loadPeer(); return true; } catch (err) { net.status = ''; renderLv(); toast(err.message); return false; } }

async function startHost() {
  if (!await begin('Starting the session…')) return;
  const code = rnd(6), peer = net.peer = new window.Peer(pid(code));
  peer.on('open', () => { if (net.role) return; net.role = 'host'; net.code = code; net.status = ''; renderLv(); toast('Live session started. Code ' + code); });
  peer.on('connection', conn => {
    conn.on('data', m => fromGuest(conn, m));
    conn.on('close', () => { const g = net.guests.get(conn.peer); if (g) { net.guests.delete(conn.peer); toast(g.name + ' left the session'); renderLv(); } });
  });
  peer.on('disconnected', () => { if (net.role === 'host' && !peer.destroyed) try { peer.reconnect(); } catch (_) {} });
  peer.on('error', err => { if (err.type === 'unavailable-id' && !net.role) { peer.destroy(); startHost(); return; } if (!net.role) { net.status = ''; renderLv(); } toast('Live session: ' + err.type); });
}
function fromGuest(conn, m) {
  if (!m || !m.t) return; let g = net.guests.get(conn.peer);
  if (m.t === 'hello') {
    if (g) return; g = { conn, name: String(m.name || 'Guest').slice(0, 40), nav: false, draw: false }; net.guests.set(conn.peer, g);
    conn.send({ t: 'state', cur, strokes: [...byId.values()], host: me.name, perm: { nav: false, draw: false } });
    toast(g.name + ' joined'); renderLv(); return;
  }
  if (!g) return;
  if (m.t === 'go') { if (g.nav) show(m.i); return; }
  if (!g.draw) return;
  m.a = conn.peer; if (m.t === 'lz') m.n = g.name;
  if (applyInk(m)) relay(m, conn.peer);
}
const pushPerm = g => g.conn.open && g.conn.send({ t: 'perm', nav: g.nav, draw: g.draw });
function setPerm(id, key) { const g = net.guests.get(id); if (!g) return; g[key] = !g[key]; pushPerm(g); renderLv(); }
function setAll(p) { net.guests.forEach(g => { Object.assign(g, p); pushPerm(g); }); renderLv(); }

async function join(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) return toast('Enter the 6-character session code');
  if (!await begin('Connecting…')) return;
  const peer = net.peer = new window.Peer();
  const late = setTimeout(() => { if (!net.role && net.peer === peer) { toast('Could not reach the session. Check the code.'); leave(); } }, 15000);
  peer.on('open', () => { const c = net.host = peer.connect(pid(code), { reliable: true });
    c.on('open', () => { clearTimeout(late); net.role = 'guest'; net.code = code; net.status = ''; c.send({ t: 'hello', name: me.name }); renderLv(); });
    c.on('data', fromHost);
    c.on('close', () => { if (net.role === 'guest') { toast('The live session has ended'); leave(); } }); });
  peer.on('error', err => { if (err.type === 'peer-unavailable') { clearTimeout(late); toast('No live session with code ' + code); leave(); } else toast('Live session: ' + err.type); });
}
function fromHost(m) {
  if (!m || !m.t) return;
  if (m.t === 'state') { net.hostName = String(m.host || 'the presenter'); net.perm = { nav: false, draw: false }; loadStrokes(m.strokes); show(m.cur); toChildren({ type: 'state', cur, zoom: zoomed, strokes: [...byId.values()] }); renderLv(); }
  else if (m.t === 'slide') show(m.i);
  else if (m.t === 'end') { toast('The presenter ended the session'); leave(); }
  else if (m.t === 'perm') {
    const was = net.perm; net.perm = { nav: !!m.nav, draw: !!m.draw };
    if (net.perm.draw && !was.draw) toast('You can draw now. Press D'); else if (net.perm.nav && !was.nav) toast('You can switch slides now');
    if (!net.perm.nav && was.nav) toast('The presenter took back slide control');
    if (!net.perm.draw && was.draw) { toast('The presenter took back drawing rights'); setDraw(false); }
    renderLv();
  } else applyInk(m);
}
function leave() {
  if (net.role === 'host') send({ t: 'end' });
  const p = net.peer; setTimeout(() => { try { p && p.destroy(); } catch (_) {} }, 200);
  Object.assign(net, { role: null, peer: null, host: null, perm: { nav: false, draw: false }, status: '', code: '' }); net.guests.clear(); renderLv();
}
addEventListener('beforeunload', () => { if (net.role === 'host') send({ t: 'end' }); });
afterShow.push(i => { if (net.role === 'host') send({ t: 'slide', i }); });
/* every request to change the slide goes through here: keys, buttons, notes and screen windows */
function go(i) {
  if (net.role !== 'guest') return show(i);
  if (!net.perm.nav) return toast('The presenter is switching the slides');
  i = clamp(i); if (i !== cur) send({ t: 'go', i });
}

/* ---------- live session panel ---------- */
function renderLv() {
  const b = $('[data-a=live]', ctl); b.classList.toggle('live', !!net.role);
  $('.t', b).textContent = net.role === 'host' ? 'Hosting ' + net.code + (net.guests.size ? ' (' + net.guests.size + ')' : '') : net.role === 'guest' ? 'Joined ' + net.code : 'Live';
  let h;
  if (net.status) h = `<p>${esc(net.status)}</p>`;
  else if (net.role === 'host') {
    const gs = [...net.guests];
    h = `<label>Session code</label><div class="code">${net.code}</div><button class="b g" data-a="copy">Copy invite</button><label>Co-presenters (${gs.length})</label>
    ${gs.length ? `<div class="ppl">${gs.map(([id, g]) => `<div class="pp"><span>${esc(g.name)}</span><button class="chip ${g.nav ? 'on' : ''}" data-a="nav" data-id="${esc(id)}">Slides</button><button class="chip ${g.draw ? 'on' : ''}" data-a="drw" data-id="${esc(id)}">Draw</button></div>`).join('')}</div>
      <div class="row"><button class="chip" data-a="all">Everyone can draw</button><button class="chip" data-a="none">Take back all rights</button></div>` : '<small>Nobody has joined yet. Send the code to your co-presenters.</small>'}
    <small>Click Slides or Draw to give a right or take it back. Share the <b>Screen</b> window (S) in Zoom or Meet: viewers see the slides and the drawings, without buttons.</small><button class="b g" data-a="leave">End session</button>`;
  } else if (net.role === 'guest') {
    h = `<p>You joined <b>${esc(net.hostName)}</b> as <b>${esc(me.name)}</b>.</p><label>Your rights</label><div class="row"><span class="chip ro ${net.perm.nav ? 'on' : ''}">Slides</span><span class="chip ro ${net.perm.draw ? 'on' : ''}">Draw</span></div>
    <small>${net.perm.nav ? 'Arrow keys switch the slides for everyone.' : 'The presenter switches the slides.'} ${net.perm.draw ? 'Press D to draw, L for the laser pointer.' : 'Ask the presenter for drawing rights.'}</small><button class="b g" data-a="leave">Leave session</button>`;
  } else {
    h = `<label>Your name</label><input class="lv-name" value="${esc(me.name)}" placeholder="e.g. Alex" maxlength="40"><button class="b" data-a="host">Start a session</button><div class="or">or join one</div>
    <label>Session code</label><div class="row"><input class="lv-code" placeholder="ABC234" maxlength="8" autocomplete="off"><button class="b" data-a="join">Join</button></div>
    <small>Everyone opens the same presentation. Slides and drawings go from browser to browser. The free PeerJS server only helps the browsers find each other.</small>`;
  }
  $('.lv-b').innerHTML = h;
}
const invite = () => { const web = location.protocol.startsWith('http'); return `Join the presentation: open ${web ? location.href.split('#')[0] : 'the presentation file'}, click Live, enter your name and the code ${net.code}, then click Join.`; };
const lvAct = {
  close: () => lv.classList.remove('on'), host: startHost, join: () => join($('.lv-code').value), leave, nav: b => setPerm(b.dataset.id, 'nav'), drw: b => setPerm(b.dataset.id, 'draw'),
  all: () => setAll({ draw: true }), none: () => setAll({ nav: false, draw: false }),
  copy: () => (navigator.clipboard ? navigator.clipboard.writeText(invite()) : Promise.reject()).then(() => toast('Invite copied'), () => toast('Code: ' + net.code)),
};
lv.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) lvAct[b.dataset.a](b); });
lv.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.lv-code')) join(e.target.value); });
renderLv();

/* ---------- buttons, keys, zoom ---------- */
const ctlAct = { live: () => lv.classList.toggle('on'), draw: () => setDraw(!st.on), screen: openScreen, notes: openNotes, pdf: openPrint, fs: toggleFs };
ctl.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ctlAct[b.dataset.a](); });
nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(cur + +b.dataset.d); });
document.addEventListener('fullscreenchange', () => { $('[data-a=fs] .t', ctl).textContent = document.fullscreenElement ? 'Exit' : 'Fullscreen'; });
stage.addEventListener('click', e => { const z = e.target.closest('[data-zoom]'); if (z) setZoom(z.dataset.zoom || z.currentSrc || z.src); });
$('.zoom').addEventListener('click', () => setZoom(null));
const TOOLKEY = { p: 'pen', h: 'hl', l: 'laser', e: 'eraser' };
addEventListener('keydown', e => {
  if (typing(e)) return; const k = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && k === 'z' && st.on) { e.preventDefault(); return undo(); }
  if (modified(e)) return;
  const t = keyTarget(e); if (t !== null) { e.preventDefault(); setZoom(null); return go(t); }
  if (k === 'f') toggleFs(); else if (k === 'n') openNotes(); else if (k === 's') openScreen(); else if (k === 'd') setDraw(!st.on);
  else if (TOOLKEY[k]) setTool(TOOLKEY[k]);
  else if (k === 'escape') { if (zoomed) setZoom(null); else if (st.on) setDraw(false); else lv.classList.remove('on'); }
  else if (st.on && k >= '1' && k <= '5') setColor(COLORS[+k - 1]); else if (st.on && k === 'z') undo(); else if (st.on && k === 'c') clearCur();
});

/* ---------- boot ---------- */
const start = clamp((parseInt(location.hash.slice(1), 10) || 1) - 1);
show(start);
if (opener) { if (start || calm) opener.remove(); else runOpener(opener); }

/* optional terminal intro: <div class="opener" data-title="talk.sh"><p>line</p>…</div> */
function runOpener(el) {
  const lines = $$('p', el), text = lines.map(p => p.textContent.trim());
  const win = document.createElement('div'); win.className = 'term';
  win.innerHTML = `<div class="term-bar"><i></i><i></i><i></i><span>${esc(el.dataset.title || '')}</span></div>`;
  const box = document.createElement('div'); box.className = 'term-b'; lines.forEach(p => { p.textContent = ''; box.appendChild(p); });
  win.appendChild(box); el.appendChild(win); add('<small>Click or press any key to skip</small>', el);
  const caret = document.createElement('span'); caret.className = 'caret'; el.classList.add('on');
  let li = 0, ci = 0, done = false;
  const end = () => { if (done) return; done = true; removeEventListener('keydown', skip, true); el.classList.add('out'); show(cur); setTimeout(() => el.remove(), 650); };
  const skip = e => { if (['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); end(); };
  addEventListener('keydown', skip, true); el.onclick = end;
  (function type() {
    if (done) return; if (li >= text.length) { setTimeout(end, 900); return; }
    lines[li].textContent = text[li].slice(0, ++ci); lines[li].appendChild(caret);
    if (ci >= text[li].length) { li++; ci = 0; setTimeout(type, 260); } else setTimeout(type, 24);
  })();
}
})();
