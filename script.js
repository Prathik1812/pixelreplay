(function () {
'use strict';
var KEY = 'pixelreplay.v1', N = 256;
var PAL = ['#1c1c1c','#ffffff','#f65f58','#1f9d7a','#ffd166','#7aa7ff','#ff9ec4','#6b3fa0'];
var $ = function (i) { return document.getElementById(i); };
var gridEl = $('grid'), statusEl = $('status');
var cells = [];
var grid = new Array(N).fill(null);   // current colors (null = empty)
var undoStack = [], redoStack = [];   // each entry = one stroke: [{i, from, to}, ...]
var color = '#f65f58', tool = 'brush';
var stroke = null, visited = null, drawing = false;
var replaying = false, speed = 1, timer = null, token = 0, finalGrid = null;

/* build grid once; all pointer events are delegated to #grid */
for (var i = 0; i < N; i++) {
  var c = document.createElement('div');
  c.className = 'cell'; c.dataset.i = i;
  gridEl.appendChild(c); cells.push(c);
}
PAL.forEach(function (p) {
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'sw'; b.style.background = p;
  b.setAttribute('aria-label', 'Color ' + p); b.setAttribute('aria-pressed', 'false'); b.dataset.color = p;
  $('palette').appendChild(b);
});

function say(t) { statusEl.textContent = t; }
function paint(i, to) { grid[i] = to; cells[i].style.backgroundColor = to || ''; cells[i].style.backgroundImage = to ? 'none' : ''; }
function save() { try { localStorage.setItem(KEY, JSON.stringify({ grid: grid, undo: undoStack, redo: redoStack })); } catch (e) {} }
function load() {
  try {
    var d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.grid && d.grid.length === N) { undoStack = d.undo || []; redoStack = d.redo || []; d.grid.forEach(function (v, i) { paint(i, v); }); }
  } catch (e) {}
}
function ui() {
  $('undo').disabled = replaying || !undoStack.length;
  $('redo').disabled = replaying || !redoStack.length;
  $('replay').textContent = replaying ? '■ Stop' : '● Replay';
  $('replay').disabled = !replaying && !undoStack.length;
  gridEl.classList.toggle('locked', replaying);
  document.body.classList.toggle('rec', replaying);
  var pad = function (n) { return ('000' + n).slice(-3); };
  $('counter').textContent = 'STROKES ' + pad(undoStack.length) + ' · REDO ' + pad(redoStack.length);
}

/* ---- painting (pointer events, delegated) ---- */
function cellFrom(e) {
  var el = document.elementFromPoint(e.clientX, e.clientY);
  return el && el.closest ? el.closest('.cell') : null;
}
function apply(i) {
  if (visited.has(i)) return;            // same cell twice in one drag: first visit wins, "from" is never overwritten
  visited.add(i);
  var to = tool === 'eraser' ? null : color;
  if (grid[i] === to) return;
  stroke.push({ i: i, from: grid[i], to: to });
  paint(i, to);
}
function commit(s) {
  if (s && s.length) { undoStack.push(s); redoStack = []; }   // new edit clears redo branch
  save(); ui();
}
function fill(i) {
  var target = grid[i], to = color;
  if (target === to) return;
  var s = [], seen = new Set([i]), q = [i];
  while (q.length) {
    var k = q.pop();
    s.push({ i: k, from: target, to: to }); paint(k, to);
    var x = k % 16, y = (k / 16) | 0, nb = [];
    if (x > 0) nb.push(k - 1); if (x < 15) nb.push(k + 1); if (y > 0) nb.push(k - 16); if (y < 15) nb.push(k + 16);
    nb.forEach(function (n) { if (!seen.has(n) && grid[n] === target) { seen.add(n); q.push(n); } });
  }
  commit(s);
}
gridEl.addEventListener('pointerdown', function (e) {
  if (replaying) return;
  var c = e.target.closest('.cell'); if (!c) return;
  e.preventDefault();
  try { gridEl.setPointerCapture(e.pointerId); } catch (_) {}
  if (tool === 'bucket') { fill(+c.dataset.i); return; }
  drawing = true; stroke = []; visited = new Set(); apply(+c.dataset.i);
});
gridEl.addEventListener('pointermove', function (e) {
  if (!drawing) return;
  var c = cellFrom(e); if (c) apply(+c.dataset.i);
});
function endStroke() { if (!drawing) return; drawing = false; commit(stroke); stroke = null; }
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { gridEl.addEventListener(n, endStroke); });
window.addEventListener('blur', endStroke);

/* ---- undo / redo ---- */
function undo() {
  if (replaying || !undoStack.length) return;
  var s = undoStack.pop(); s.forEach(function (c) { paint(c.i, c.from); }); redoStack.push(s); save(); ui();
}
function redo() {
  if (replaying || !redoStack.length) return;
  var s = redoStack.pop(); s.forEach(function (c) { paint(c.i, c.to); }); undoStack.push(s); save(); ui();
}
$('undo').onclick = undo; $('redo').onclick = redo;
document.addEventListener('keydown', function (e) {
  if (!(e.ctrlKey || e.metaKey)) return;
  var k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
});

/* ---- replay: reads a snapshot of undoStack (the strokes that produce the current art) ---- */
function stopReplay(restore) {
  token++; clearTimeout(timer); replaying = false;
  if (restore && finalGrid) finalGrid.forEach(function (v, i) { paint(i, v); });
  ui();
}
function startReplay() {
  if (replaying) { stopReplay(true); say('Replay stopped.'); return; }
  if (!undoStack.length) return;
  var my = ++token, steps = [];
  undoStack.forEach(function (s) { s.forEach(function (c) { steps.push(c); }); });
  finalGrid = grid.slice();
  for (var i = 0; i < N; i++) paint(i, null);
  replaying = true; ui(); say('Replaying…');
  var k = 0;
  (function tick() {
    if (my !== token) return;                     // cancelled by Clear/Stop
    if (k >= steps.length) { replaying = false; ui(); say('Replay done.'); return; }
    paint(steps[k].i, steps[k].to); k++;
    timer = setTimeout(tick, Math.round(60 / speed)); // speed re-read every tick
  })();
}
$('replay').onclick = startReplay;

/* ---- export PNG (grid -> 512x512 canvas) ---- */
$('export').onclick = function () {
  var cv = document.createElement('canvas'); cv.width = cv.height = 512;
  var ctx = cv.getContext && cv.getContext('2d'); if (!ctx) { say('Export not supported here.'); return; }
  grid.forEach(function (v, i) { if (v) { ctx.fillStyle = v; ctx.fillRect((i % 16) * 32, ((i / 16) | 0) * 32, 32, 32); } });
  var a = document.createElement('a'); a.download = 'pixelreplay.png'; a.href = cv.toDataURL('image/png');
  document.body.appendChild(a); a.click(); a.remove(); say('Exported pixelreplay.png.');
};

/* ---- clear ---- */
$('clear').onclick = function () {
  token++; clearTimeout(timer); replaying = false; finalGrid = null;   // cancels any running replay
  for (var i = 0; i < N; i++) paint(i, null);
  undoStack = []; redoStack = []; save(); ui(); say('Board cleared.');
};

/* ---- toolbar ---- */
document.querySelectorAll('[data-tool]').forEach(function (b) {
  b.onclick = function () {
    tool = b.dataset.tool;
    document.querySelectorAll('[data-tool]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
  };
});
function setColor(c) {
  color = c; $('picker').value = c;
  if (tool === 'eraser') document.querySelector('[data-tool=brush]').click();
  document.querySelectorAll('.sw').forEach(function (s) { s.setAttribute('aria-pressed', s.dataset.color === c); });
}
$('palette').addEventListener('click', function (e) { var s = e.target.closest('.sw'); if (s) setColor(s.dataset.color); });
$('picker').addEventListener('input', function () { setColor(this.value); });
document.querySelectorAll('[data-speed]').forEach(function (b) {
  b.onclick = function () {
    speed = +b.dataset.speed;
    document.querySelectorAll('[data-speed]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
  };
});

load(); ui();
})();
