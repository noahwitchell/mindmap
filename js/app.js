import * as M from './model.js';
import { focusLayout, wholeLayout, bounds } from './layout.js';
import { printMap, mapSVG } from './print.js';

const $ = s => document.querySelector(s);
const svgIcon = (d, w = 2) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  back: svgIcon('<path d="M15 5l-7 7 7 7"/>', 2.4),
  plus: svgIcon('<path d="M12 5v14M5 12h14"/>', 2.6),
  undo: svgIcon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
  outdent: svgIcon('<path d="M11 6l-6 6 6 6"/><path d="M5 12h14"/>'),
  indent: svgIcon('<path d="M13 6l6 6-6 6"/><path d="M5 12h14"/>'),
  up: svgIcon('<path d="M6 11l6-6 6 6"/><path d="M12 5v14"/>'),
  down: svgIcon('<path d="M6 13l6 6 6-6"/><path d="M12 19V5"/>'),
  more: svgIcon('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>'),
};
$('#backBtn').innerHTML = ICON.back;
$('#addBtn').innerHTML = ICON.plus;
$('#newMapBtn').innerHTML = ICON.plus;
$('#undoBtn').innerHTML = ICON.undo;
for (const k of ['outdent', 'indent', 'up', 'down']) document.querySelector(`#obar [data-act="${k}"]`).innerHTML = ICON[k];

// ---------- store ----------
let store = M.loadStore();
if (!store) {
  const m = M.sampleMap();
  store = { maps: { [m.id]: m }, order: [m.id] };
  M.saveStore(store);
}
let map = null, view = 'focus', focusId = null;
let undoStack = [];
let saveT = 0;
function save() {
  if (map) map.updated = Date.now();
  clearTimeout(saveT);
  saveT = setTimeout(() => M.saveStore(store), 250);
}
window.addEventListener('pagehide', () => M.saveStore(store));
document.addEventListener('visibilitychange', () => { if (document.hidden) M.saveStore(store); });

const snap = () => JSON.stringify({ nodes: map.nodes, focusId });
function pushUndo(s) { undoStack.push(s); if (undoStack.length > 80) undoStack.shift(); updateUndo(); }
function updateUndo() { $('#undoBtn').disabled = !undoStack.length; }
function mutate(fn) {
  flushOutlineEdit();
  pushUndo(snap());
  const r = fn();
  save();
  refresh();
  return r;
}
function undo() {
  closeSheet(false);
  flushOutlineEdit();
  const s = undoStack.pop();
  if (!s) return;
  const o = JSON.parse(s);
  map.nodes = o.nodes;
  focusId = map.nodes[o.focusId] ? o.focusId : map.rootId;
  map.focusId = focusId;
  save();
  refresh();
  updateUndo();
}
function refresh() {
  renderCrumbs();
  if (view === 'outline') renderOutline(outlineEl.contains(document.activeElement) ? activeRow : null, caretPos());
  else relayout(true);
}

// ---------- screens ----------
function showScreen(name) {
  $('#home').classList.toggle('hidden', name !== 'home');
  $('#editor').classList.toggle('hidden', name !== 'editor');
}

function renderHome() {
  const list = $('#mapList');
  list.innerHTML = '';
  store.order = store.order.filter(id => store.maps[id]);
  const ids = [...store.order].sort((a, b) => store.maps[b].updated - store.maps[a].updated);
  if (!ids.length) list.innerHTML = '<p class="empty">No maps yet. Tap + to start one.</p>';
  for (const id of ids) {
    const m = store.maps[id];
    const n = Object.keys(m.nodes).length - 1;
    const card = document.createElement('div');
    card.className = 'map-card';
    card.innerHTML = `<div class="thumb">${mapSVG(m, wholeLayout(m), '', true)}</div>
      <div class="info"><div class="t"></div><div class="s">${n} idea${n === 1 ? '' : 's'} · ${new Date(m.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div></div>
      <button class="icon-btn more" aria-label="Map options">${ICON.more}</button>`;
    card.querySelector('.t').textContent = M.mapTitle(m);
    card.addEventListener('click', e => {
      if (e.target.closest('.more')) {
        showActions(M.mapTitle(m), [
          { label: 'Duplicate', fn: () => {
            const c = JSON.parse(JSON.stringify(m));
            c.id = M.uid(); c.updated = Date.now();
            c.nodes[c.rootId].text = M.mapTitle(m) + ' copy';
            store.maps[c.id] = c; store.order.push(c.id); M.saveStore(store); renderHome();
          } },
          { label: 'Delete map', danger: true, fn: () => {
            showActions(`Delete "${M.mapTitle(m)}"? This can't be undone.`, [
              { label: 'Delete', danger: true, fn: () => { delete store.maps[id]; M.saveStore(store); renderHome(); } },
            ]);
          } },
        ]);
        return;
      }
      openMap(id);
    });
    list.append(card);
  }
}

function openMap(id) {
  map = store.maps[id];
  focusId = map.nodes[map.focusId] ? map.focusId : map.rootId;
  view = map.view || 'focus';
  undoStack = [];
  updateUndo();
  for (const s of S.values()) s.el.remove();
  for (const e of E.values()) e.el.remove();
  S.clear(); E.clear();
  firstFit = true;
  showScreen('editor');
  setView(view);
}

function newMapFlow() {
  const m = M.newMap('');
  store.maps[m.id] = m;
  store.order.push(m.id);
  M.saveStore(store);
  openMap(m.id);
  openSheet(m.rootId, false);
}

$('#newMapBtn').addEventListener('click', newMapFlow);
$('#backBtn').addEventListener('click', () => {
  closeSheet();
  flushOutlineEdit();
  M.saveStore(store);
  map = null;
  renderHome();
  showScreen('home');
});

function setView(v) {
  closeSheet();
  flushOutlineEdit();
  view = v;
  map.view = v;
  save();
  for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-selected', b.dataset.view === v);
  $('#stage').classList.toggle('hidden', v === 'outline');
  $('#outline').classList.toggle('hidden', v !== 'outline');
  renderCrumbs();
  if (v === 'outline') renderOutline();
  else { zoomDir = null; relayout(true); }
}
for (const b of document.querySelectorAll('.seg button')) b.addEventListener('click', () => setView(b.dataset.view));

function renderCrumbs() {
  const nav = $('#crumbs');
  nav.innerHTML = '';
  const path = view === 'focus' ? M.pathTo(map, focusId) : [map.rootId];
  path.forEach((id, i) => {
    if (i) { const sep = document.createElement('span'); sep.className = 'sep'; sep.textContent = '›'; nav.append(sep); }
    const b = document.createElement('button');
    b.className = 'crumb' + (i === path.length - 1 ? ' cur' : '');
    b.textContent = M.nodeText(map, id);
    b.dataset.dropId = id;
    const c = M.colorFor(map, id);
    if (!c.root) b.style.setProperty('--cc', c.fill);
    b.addEventListener('click', () => {
      if (view === 'outline') return;
      if (view === 'focus' && id === focusId) { openSheet(id); return; }
      goFocus(id);
    });
    nav.append(b);
  });
  nav.scrollLeft = nav.scrollWidth;
}

// ---------- map renderer ----------
const stage = $('#stage'), world = $('#world'), bubblesEl = $('#bubbles'), edgesEl = $('#edges');
const S = new Map(); // id -> bubble state
const E = new Map(); // edge key -> edge state
let cam = { s: 1, x: 0, y: 0 }, camT = { s: 1, x: 0, y: 0 }, userCam = false, firstFit = true;
let curL = null, zoomDir = null, zoomFrom = null;

function makeBubble(id) {
  const el = document.createElement('div');
  el.className = 'bubble';
  el.dataset.id = id;
  el.innerHTML = '<div class="label"></div>';
  return el;
}

function styleBubble(s, id) {
  const n = map.nodes[id];
  if (!n) return;
  const c = M.colorFor(map, id);
  const el = s.el;
  s.base = s.tgt.r;
  el.style.width = el.style.height = `${s.base * 2}px`;
  el.style.background = c.fill;
  el.style.color = c.ink;
  el.className = `bubble ${s.kind}${c.root ? ' root' : ''}${n.text.trim() ? '' : ' empty'}${n.note.trim() ? ' has-note' : ''}${edit && edit.id === id ? ' editing' : ''}`;
  const label = el.firstChild;
  label.textContent = s.kind === 'grand' ? '' : M.nodeText(map, id);
  label.style.fontSize = `${s.base * (s.kind === 'center' ? 0.24 : 0.27)}px`;
}

function relayout(fit = true) {
  if (!map || view === 'outline') return;
  const L = view === 'focus' ? focusLayout(map, focusId) : wholeLayout(map);
  curL = L;
  const inL = new Map(L.nodes.map(n => [n.id, n]));
  for (const n of L.nodes) {
    let s = S.get(n.id);
    if (!s) {
      const p = map.nodes[n.id].parent, ps = p && S.get(p);
      let from;
      if (ps && !ps.leaving) from = { x: ps.cur.x, y: ps.cur.y, r: 0.01 };
      else if (zoomDir === 'out') from = { x: n.x * 1.8, y: n.y * 1.8, r: n.r * 1.8 };
      else from = { x: n.x, y: n.y, r: n.r * 0.5 };
      s = { el: makeBubble(n.id), cur: { ...from, o: 0 }, tgt: {}, base: n.r };
      S.set(n.id, s);
      bubblesEl.append(s.el);
    }
    s.leaving = false;
    s.kind = n.kind;
    s.owner = n.owner;
    s.tgt = { x: n.x, y: n.y, r: n.r, o: 1 };
    styleBubble(s, n.id);
  }
  // bring the center bubble to the front
  const center = S.get(L.nodes[0].id);
  if (center && center.el !== bubblesEl.lastChild) bubblesEl.append(center.el);

  for (const [id, s] of S) {
    if (inL.has(id) || s.leaving) continue;
    s.leaving = true;
    s.el.classList.add('leaving');
    let a = null;
    if (map.nodes[id]) for (let x = map.nodes[id].parent; x; x = map.nodes[x].parent) if (inL.has(x)) { a = inL.get(x); break; }
    if (!map.nodes[id]) s.tgt = { ...s.cur, r: 0.01, o: 0 };
    else if (a) s.tgt = { x: a.x, y: a.y, r: 0.01, o: 0 };
    else if (zoomDir === 'in' && zoomFrom) s.tgt = { x: (s.cur.x - zoomFrom.x) * 2.4, y: (s.cur.y - zoomFrom.y) * 2.4, r: s.cur.r * 2.2, o: 0 };
    else s.tgt = { ...s.cur, r: s.cur.r * 0.6, o: 0 };
  }

  const keys = new Set();
  for (const [a, b] of L.edges) {
    const k = a + '>' + b;
    keys.add(k);
    let e = E.get(k);
    if (!e) {
      e = { el: document.createElementNS('http://www.w3.org/2000/svg', 'line'), a, b, o: 0 };
      e.el.setAttribute('stroke-linecap', 'round');
      E.set(k, e);
      edgesEl.append(e.el);
    }
    e.leaving = false;
    e.el.setAttribute('stroke', M.colorFor(map, b).line);
    e.el.setAttribute('stroke-width', Math.max(1.5, inL.get(b).r * 0.055).toFixed(2));
  }
  for (const [k, e] of E) if (!keys.has(k)) e.leaving = true;

  if (fit) fitCamera();
  zoomDir = null;
  kick();
}

function fitCamera() {
  if (!curL) return;
  const b = bounds(curL);
  const vw = stage.clientWidth, vh = stage.clientHeight;
  if (!vw || !vh) return;
  const pad = 26, fab = 64;
  const s = Math.min((vw - pad * 2) / b.w, (vh - pad * 2 - fab) / b.h, 1.35);
  camT = { s, x: vw / 2 - (b.x0 + b.w / 2) * s, y: (vh - fab) / 2 + 6 - (b.y0 + b.h / 2) * s };
  userCam = false;
  if (firstFit) { cam = { ...camT }; firstFit = false; }
}

let raf = 0, last = 0;
function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(t) {
  const dt = Math.min(48, t - last);
  last = t;
  const k = 1 - Math.exp(-dt / 80);
  let moving = false;
  const ease = (o, key, tgt) => {
    const d = tgt - o[key];
    if (Math.abs(d) > 0.02) { o[key] += d * k; moving = true; } else o[key] = tgt;
  };
  for (const [id, s] of S) {
    if (!s.drag) for (const key of ['x', 'y', 'r', 'o']) ease(s.cur, key, s.tgt[key]);
    if (s.leaving && s.cur.o < 0.03) { s.el.remove(); S.delete(id); continue; }
    s.el.style.transform = `translate3d(${s.cur.x - s.base}px, ${s.cur.y - s.base}px, 0) scale(${Math.max(0.001, s.cur.r / s.base)})`;
    s.el.style.opacity = s.cur.o;
  }
  if (userCam) cam = { ...camT };
  else for (const key of ['s', 'x', 'y']) ease(cam, key, camT[key]);
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})`;
  for (const [key, e] of E) {
    const a = S.get(e.a), b = S.get(e.b);
    ease(e, 'o', e.leaving ? 0 : 1);
    if (!a || !b || (e.leaving && e.o < 0.03)) { e.el.remove(); E.delete(key); continue; }
    e.el.setAttribute('x1', a.cur.x.toFixed(1)); e.el.setAttribute('y1', a.cur.y.toFixed(1));
    e.el.setAttribute('x2', b.cur.x.toFixed(1)); e.el.setAttribute('y2', b.cur.y.toFixed(1));
    e.el.style.opacity = (e.o * Math.min(a.cur.o, b.cur.o)).toFixed(3);
  }
  raf = moving ? requestAnimationFrame(tick) : 0;
}

window.addEventListener('resize', () => { if (map && view !== 'outline' && !userCam) { fitCamera(); kick(); } });

function goFocus(id) {
  closeSheet();
  if (view !== 'focus') {
    view = 'focus';
    map.view = 'focus';
    for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-selected', b.dataset.view === 'focus');
    $('#stage').classList.remove('hidden');
    $('#outline').classList.add('hidden');
    zoomDir = null;
  } else {
    zoomDir = M.isAncestor(map, focusId, id) ? 'in' : 'out';
    const s = S.get(id);
    zoomFrom = s ? { x: s.cur.x, y: s.cur.y } : { x: 0, y: 0 };
  }
  focusId = id;
  map.focusId = id;
  save();
  renderCrumbs();
  relayout(true);
}

// ---------- gestures ----------
const ptrs = new Map();
let gesture = null, lpT = 0, lastBgTap = 0, dropTarget = null;

function toWorld(cx, cy) {
  const r = stage.getBoundingClientRect();
  return { x: (cx - r.left - cam.x) / cam.s, y: (cy - r.top - cam.y) / cam.s };
}

stage.addEventListener('pointerdown', e => {
  if (edit) { closeSheet(); return; }
  try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) {
    const b = e.target.closest('.bubble');
    const id = b && !b.classList.contains('leaving') ? b.dataset.id : null;
    gesture = { type: 'maybe', id, x0: e.clientX, y0: e.clientY, cam0: { ...cam } };
    clearTimeout(lpT);
    if (id) lpT = setTimeout(() => {
      if (gesture?.type !== 'maybe') return;
      gesture.type = 'lift';
      S.get(id)?.el.classList.add('lifted');
      navigator.vibrate?.(8);
    }, 420);
  } else if (ptrs.size === 2) {
    clearTimeout(lpT);
    if (gesture?.type === 'drag') cancelDrag();
    if (gesture?.id) S.get(gesture.id)?.el.classList.remove('lifted');
    const [a, b] = [...ptrs.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: cam.s, w: toWorld(mid.x, mid.y) };
  }
});

stage.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p || !gesture) return;
  p.x = e.clientX; p.y = e.clientY;
  const dist = Math.hypot(p.x - gesture.x0, p.y - gesture.y0);
  if (gesture.type === 'pinch') {
    const [a, b] = [...ptrs.values()];
    if (!b) return;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const s = Math.min(5, Math.max(0.05, (gesture.s0 * d) / gesture.d0));
    const r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    camT = { s, x: mx - gesture.w.x * s, y: my - gesture.w.y * s };
    userCam = true;
    kick();
    return;
  }
  if (gesture.type === 'maybe' && dist > 8) { clearTimeout(lpT); gesture.type = 'pan'; }
  if (gesture.type === 'pan') {
    camT = { s: gesture.cam0.s, x: gesture.cam0.x + (p.x - gesture.x0), y: gesture.cam0.y + (p.y - gesture.y0) };
    userCam = true;
    kick();
  } else if (gesture.type === 'lift' && dist > 6) {
    if (gesture.id === map.rootId) return;
    gesture.type = 'drag';
    const s = S.get(gesture.id);
    s.drag = true;
    s.el.classList.add('dragging');
    bubblesEl.append(s.el);
  }
  if (gesture.type === 'drag') moveDrag(p.x, p.y);
});

function moveDrag(cx, cy) {
  const s = S.get(gesture.id);
  const w = toWorld(cx, cy);
  s.cur.x = s.tgt.x = w.x;
  s.cur.y = s.tgt.y = w.y;
  const hit = document.elementFromPoint(cx, cy)?.closest('.bubble:not(.dragging):not(.leaving), .crumb');
  const tid = hit ? hit.dataset.id || hit.dataset.dropId : null;
  const ok = tid && map.nodes[tid] && !M.isAncestor(map, gesture.id, tid);
  if (dropTarget && dropTarget !== hit) dropTarget.classList.remove('drop-ok');
  dropTarget = ok ? hit : null;
  dropTarget?.classList.add('drop-ok');
  kick();
}

function cancelDrag() {
  const s = gesture && S.get(gesture.id);
  if (s) { s.drag = false; s.el.classList.remove('dragging', 'lifted'); }
  dropTarget?.classList.remove('drop-ok');
  dropTarget = null;
  relayout(false);
}

function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  clearTimeout(lpT);
  if (!gesture) return;
  if (gesture.type === 'pinch') {
    if (ptrs.size === 1) {
      const [p] = [...ptrs.values()];
      gesture = { type: 'pan', x0: p.x, y0: p.y, cam0: { ...cam } };
    } else if (!ptrs.size) gesture = null;
    return;
  }
  if (ptrs.size) return;
  const g = gesture;
  gesture = null;
  if (g.type === 'maybe' && e.type === 'pointerup') onTap(g.id);
  else if (g.type === 'lift') {
    S.get(g.id)?.el.classList.remove('lifted');
    if (e.type === 'pointerup') openSheet(g.id);
  } else if (g.type === 'drag') {
    const s = S.get(g.id);
    const tid = dropTarget ? dropTarget.dataset.id || dropTarget.dataset.dropId : null;
    dropTarget?.classList.remove('drop-ok');
    dropTarget = null;
    if (s) { s.drag = false; s.el.classList.remove('dragging', 'lifted'); }
    if (tid && tid !== map.nodes[g.id].parent && e.type === 'pointerup') {
      mutate(() => M.moveNode(map, g.id, tid));
      toast(`Moved into “${M.nodeText(map, tid)}”`, 'Undo', undo);
    } else relayout(false);
  }
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);

function onTap(id) {
  if (!id) {
    const now = performance.now();
    if (now - lastBgTap < 320) { fitCamera(); kick(); }
    lastBgTap = now;
    return;
  }
  const s = S.get(id);
  if (view === 'whole') { goFocus(id); return; }
  if (s.kind === 'center') openSheet(id);
  else if (s.kind === 'grand') goFocus(s.owner);
  else goFocus(id);
}

stage.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) {
    const w = toWorld(e.clientX, e.clientY);
    const s = Math.min(5, Math.max(0.05, cam.s * Math.exp(-e.deltaY * 0.01)));
    const r = stage.getBoundingClientRect();
    camT = { s, x: e.clientX - r.left - w.x * s, y: e.clientY - r.top - w.y * s };
  } else camT = { s: cam.s, x: cam.x - e.deltaX, y: cam.y - e.deltaY };
  userCam = true;
  kick();
}, { passive: false });

// ---------- edit sheet ----------
const sheet = $('#sheet'), sTitle = $('#sTitle'), sNote = $('#sNote');
let edit = null;

function autosize(t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }

function openSheet(id, isNew = false) {
  edit = { id, isNew, before: isNew ? null : snap() };
  const n = map.nodes[id];
  sTitle.value = n.text;
  sNote.value = n.note;
  sTitle.placeholder = id === map.rootId ? 'Map title' : 'Type an idea';
  $('#sDelete').disabled = id === map.rootId;
  sheet.classList.remove('hidden');
  autosize(sTitle); autosize(sNote);
  sTitle.focus();
  sTitle.setSelectionRange(sTitle.value.length, sTitle.value.length);
  refreshBubble(id);
}

function refreshBubble(id) {
  const s = S.get(id);
  if (s && !s.leaving) styleBubble(s, id);
}

function closeSheet(cleanup = true) {
  if (!edit) return;
  const { id, isNew, before } = edit;
  edit = null;
  sheet.classList.add('hidden');
  sTitle.blur(); sNote.blur();
  const n = map.nodes[id];
  if (cleanup && isNew && n && !n.text.trim() && !n.note.trim() && !n.children.length) {
    M.removeNode(map, id);
    undoStack.pop();
    updateUndo();
    save();
    refresh();
    return;
  }
  if (before && before !== snap()) pushUndo(before);
  if (n) { refreshBubble(id); renderCrumbs(); }
}

sTitle.addEventListener('input', () => {
  if (!edit) return;
  map.nodes[edit.id].text = sTitle.value.replace(/\n/g, ' ');
  autosize(sTitle);
  refreshBubble(edit.id);
  save();
});
sNote.addEventListener('input', () => {
  if (!edit) return;
  map.nodes[edit.id].note = sNote.value;
  autosize(sNote);
  refreshBubble(edit.id);
  save();
});
sTitle.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  const id = edit.id;
  if (!map.nodes[id].text.trim()) { closeSheet(); return; }
  // Return = next idea: a new child when editing the center, otherwise a new sibling right after this one
  closeSheet(false);
  const n = map.nodes[id];
  const nid = mutate(() => (id === focusId || id === map.rootId)
    ? M.addChild(map, id)
    : M.addChild(map, n.parent, map.nodes[n.parent].children.indexOf(id) + 1));
  openSheet(nid, true);
});
$('#sDone').addEventListener('click', () => closeSheet());
$('#sAdd').addEventListener('click', () => {
  const id = edit.id;
  closeSheet(false);
  if (view === 'focus' && id !== focusId && map.nodes[id].parent !== focusId) goFocus(id);
  const nid = mutate(() => M.addChild(map, id));
  openSheet(nid, true);
});
$('#sDelete').addEventListener('click', () => {
  const id = edit.id;
  const name = M.nodeText(map, id);
  const isNew = edit.isNew;
  edit = null;
  sheet.classList.add('hidden');
  sTitle.blur();
  mutate(() => {
    if (M.isAncestor(map, id, focusId)) { focusId = map.nodes[id].parent; map.focusId = focusId; }
    M.removeNode(map, id);
  });
  if (!isNew) toast(`Deleted “${name}”`, 'Undo', undo);
});
sheet.addEventListener('pointerdown', e => { if (e.target === sheet) closeSheet(); });

// ---------- add button ----------
$('#addBtn').addEventListener('click', () => {
  if (view === 'outline') {
    const nid = mutate(() => M.addChild(map, map.rootId));
    renderOutline(nid, 0);
    return;
  }
  closeSheet();
  const parent = view === 'focus' ? focusId : map.rootId;
  const nid = mutate(() => M.addChild(map, parent));
  openSheet(nid, true);
});
$('#undoBtn').addEventListener('click', undo);
$('#pdfBtn').addEventListener('click', () => {
  closeSheet();
  flushOutlineEdit();
  M.saveStore(store);
  printMap(map);
});

// ---------- outline ----------
const outlineEl = $('#outline'), obar = $('#obar');
let activeRow = null, editSnap = null, noteOpen = null;

function rowEl(id, d) {
  const n = map.nodes[id];
  const row = document.createElement('div');
  row.className = 'orow';
  row.dataset.row = id;
  row.style.setProperty('--d', d);
  const c = M.colorFor(map, id);
  const kids = n.children.length;
  row.innerHTML = `<button class="chev${kids ? '' : ' none'}${n.collapsed ? ' closed' : ''}" aria-label="Expand or collapse"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5l8 7-8 7z" fill="currentColor"/></svg></button><span class="dot"></span><div class="obody"><div class="otext" contenteditable="plaintext-only" data-ph="New idea"></div></div>`;
  row.querySelector('.dot').style.background = c.fill;
  const t = row.querySelector('.otext');
  t.dataset.id = id;
  t.textContent = n.text;
  if (n.collapsed && kids) {
    const badge = document.createElement('span');
    badge.className = 'count';
    badge.textContent = `${M.countDescendants(map, id)}`;
    row.querySelector('.obody').append(badge);
  }
  if (n.note.trim() || noteOpen === id) {
    const note = document.createElement('div');
    note.className = 'onote';
    note.contentEditable = 'plaintext-only';
    note.dataset.note = id;
    note.dataset.ph = 'Note';
    note.textContent = n.note;
    row.querySelector('.obody').append(note);
  }
  return row;
}

function renderOutline(focusRow = null, caret = -1, inNote = false) {
  if (!map) return;
  const scroll = outlineEl.scrollTop;
  outlineEl.innerHTML = '';
  const t = document.createElement('div');
  t.className = 'otitle';
  t.contentEditable = 'plaintext-only';
  t.dataset.id = map.rootId;
  t.dataset.ph = 'Map title';
  t.textContent = map.nodes[map.rootId].text;
  outlineEl.append(t);
  const walk = (id, d) => {
    for (const c of map.nodes[id].children) {
      outlineEl.append(rowEl(c, d));
      if (!map.nodes[c].collapsed) walk(c, d + 1);
    }
  };
  walk(map.rootId, 0);
  if (!map.nodes[map.rootId].children.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Tap + to add your first idea.';
    outlineEl.append(p);
  }
  outlineEl.scrollTop = scroll;
  if (focusRow && map.nodes[focusRow]) {
    const el = outlineEl.querySelector(inNote ? `[data-note="${focusRow}"]` : `[data-id="${focusRow}"]`);
    if (el) placeCaret(el, caret);
  }
}

function placeCaret(el, pos = -1) {
  el.focus();
  const r = document.createRange();
  const tn = el.firstChild;
  if (tn && tn.nodeType === 3) {
    r.setStart(tn, pos < 0 ? tn.length : Math.min(pos, tn.length));
    r.collapse(true);
  } else { r.selectNodeContents(el); r.collapse(false); }
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  el.scrollIntoView({ block: 'nearest' });
}

function caretPos() {
  const sel = getSelection();
  if (!sel.rangeCount) return -1;
  const r = sel.getRangeAt(0);
  return outlineEl.contains(r.startContainer) ? r.startOffset : -1;
}

function flushOutlineEdit() {
  if (editSnap && map && editSnap !== snap()) pushUndo(editSnap);
  editSnap = null;
}

outlineEl.addEventListener('focusin', e => {
  const t = e.target;
  const id = t.dataset.id || t.dataset.note;
  if (!id) return;
  activeRow = id;
  if (!editSnap) editSnap = snap();
  obar.classList.remove('hidden');
  placeObar();
  syncObar();
});
outlineEl.addEventListener('focusout', () => {
  setTimeout(() => {
    if (outlineEl.contains(document.activeElement)) return;
    flushOutlineEdit();
    obar.classList.add('hidden');
    if (noteOpen && !map?.nodes[noteOpen]?.note.trim()) { noteOpen = null; if (view === 'outline') renderOutline(); }
  }, 0);
});
outlineEl.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.id) {
    map.nodes[t.dataset.id].text = t.textContent.replace(/\n/g, ' ');
    if (t.dataset.id === map.rootId) renderCrumbs();
  } else if (t.dataset.note) map.nodes[t.dataset.note].note = t.textContent;
  save();
});
outlineEl.addEventListener('click', e => {
  const chev = e.target.closest('.chev');
  if (!chev || chev.classList.contains('none')) return;
  const id = chev.parentElement.dataset.row;
  map.nodes[id].collapsed = !map.nodes[id].collapsed;
  save();
  renderOutline();
});
outlineEl.addEventListener('keydown', e => {
  const t = e.target;
  const id = t.dataset.id;
  if (!id || e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const pos = caretPos();
    const n = map.nodes[id];
    const text = t.textContent;
    const head = pos >= 0 ? text.slice(0, pos) : text, tail = pos >= 0 ? text.slice(pos) : '';
    const nid = mutate(() => {
      n.text = head;
      if (id === map.rootId) return M.addChild(map, id, 0, tail);
      if (n.children.length && !n.collapsed) return M.addChild(map, id, 0, tail);
      const p = map.nodes[n.parent];
      return M.addChild(map, n.parent, p.children.indexOf(id) + 1, tail);
    });
    activeRow = nid;
    renderOutline(nid, 0);
  } else if (e.key === 'Backspace' && id !== map.rootId && !t.textContent && !map.nodes[id].children.length && !map.nodes[id].note) {
    e.preventDefault();
    const all = [...outlineEl.querySelectorAll('.otitle, .otext')];
    const prev = all[all.indexOf(t) - 1];
    mutate(() => M.removeNode(map, id));
    activeRow = prev?.dataset.id || null;
    renderOutline(activeRow, -1);
  } else if (e.key === 'Tab') {
    e.preventDefault();
    outlineAct(e.shiftKey ? 'outdent' : 'indent');
  }
});

function syncObar() {
  const id = activeRow, n = id && map.nodes[id];
  const isRoot = !n || id === map.rootId;
  const sib = n && !isRoot ? map.nodes[n.parent].children : [];
  const i = sib.indexOf(id);
  const set = (k, on) => { obar.querySelector(`[data-act="${k}"]`).disabled = !on; };
  set('outdent', !isRoot && n.parent !== map.rootId);
  set('indent', !isRoot && i > 0);
  set('up', !isRoot && i > 0);
  set('down', !isRoot && i < sib.length - 1);
  set('note', !!n);
  set('map', !!n);
}

function outlineAct(act) {
  const id = activeRow;
  const n = id && map.nodes[id];
  if (!n) return;
  const pos = caretPos();
  const inNote = document.activeElement?.dataset.note === id;
  if (act === 'note') { noteOpen = id; renderOutline(id, -1, true); return; }
  if (act === 'map') {
    flushOutlineEdit();
    setView('focus');
    goFocus(id);
    return;
  }
  if (id === map.rootId) return;
  const p = map.nodes[n.parent];
  const i = p.children.indexOf(id);
  if (act === 'indent' && i > 0) mutate(() => { const prev = p.children[i - 1]; map.nodes[prev].collapsed = false; M.moveNode(map, id, prev); });
  else if (act === 'outdent' && n.parent !== map.rootId) mutate(() => { const gp = map.nodes[p.parent]; M.moveNode(map, id, p.parent, gp.children.indexOf(p.id) + 1); });
  else if (act === 'up' && i > 0) mutate(() => { [p.children[i - 1], p.children[i]] = [p.children[i], p.children[i - 1]]; });
  else if (act === 'down' && i < p.children.length - 1) mutate(() => { [p.children[i + 1], p.children[i]] = [p.children[i], p.children[i + 1]]; });
  else return;
  renderOutline(id, pos, inNote);
  syncObar();
}
for (const b of obar.querySelectorAll('button')) {
  b.addEventListener('pointerdown', e => e.preventDefault()); // keep the keyboard up
  b.addEventListener('click', () => outlineAct(b.dataset.act));
}

function placeObar() {
  const vv = window.visualViewport;
  const kb = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
  const footer = document.querySelector('.bar').offsetHeight;
  obar.style.bottom = `${kb > 60 ? kb : footer}px`;
}
window.visualViewport?.addEventListener('resize', placeObar);
window.visualViewport?.addEventListener('scroll', placeObar);

// ---------- small UI ----------
let toastT = 0;
function toast(msg, label, fn) {
  const el = $('#toast');
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  el.append(span);
  if (label) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', () => { el.classList.remove('show'); fn(); });
    el.append(b);
  }
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 4000);
}

function showActions(title, items) {
  const wrap = $('#actions'), card = wrap.querySelector('.card');
  card.innerHTML = '';
  const h = document.createElement('div');
  h.className = 'a-title';
  h.textContent = title;
  card.append(h);
  for (const it of [...items, { label: 'Cancel' }]) {
    const b = document.createElement('button');
    b.className = 'a-btn' + (it.danger ? ' danger' : '') + (it.fn ? '' : ' cancel');
    b.textContent = it.label;
    b.addEventListener('click', () => { wrap.classList.add('hidden'); it.fn?.(); });
    card.append(b);
  }
  wrap.classList.remove('hidden');
}
$('#actions').addEventListener('click', e => { if (e.target.id === 'actions') e.currentTarget.classList.add('hidden'); });

// ---------- start ----------
renderHome();
showScreen('home');
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/^(localhost|127\.)/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js');
}
