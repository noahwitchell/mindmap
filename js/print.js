// PDF export: page 1 = the whole map, then each main branch with its own diagram and outline.
// Built as a print layout so it comes out as a sharp vector PDF (iPhone: Print > Share > Save to Files).
import * as M from './model.js';
import { focusLayout, wholeLayout, bounds } from './layout.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function wrap(text, maxChars, maxLines) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (w.length > maxChars) { // break very long words
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, maxChars - 1) + '-');
      w = w.slice(maxChars - 1);
    }
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.?.?$/, '') + '…';
  }
  return lines;
}

export function mapSVG(map, L, cls = '', themed = false) {
  const b = bounds(L), pad = 12;
  const pos = Object.fromEntries(L.nodes.map(n => [n.id, n]));
  let s = `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0 - pad} ${b.y0 - pad} ${b.w + pad * 2} ${b.h + pad * 2}" font-family="-apple-system, system-ui, Helvetica, Arial, sans-serif">`;
  for (const [a, c] of L.edges) {
    const p = pos[a], q = pos[c];
    const col = M.colorFor(map, c).line;
    s += `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="${col}" stroke-width="${Math.max(1, q.r * 0.06).toFixed(2)}" stroke-linecap="round"/>`;
  }
  for (const n of L.nodes) {
    const c = M.colorFor(map, n.id);
    const rootStyle = themed && c.root ? ' style="fill:var(--root-fill)"' : '';
    s += `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r}" fill="${c.fill}"${rootStyle}/>`;
    if (n.kind === 'grand') continue;
    const fs = n.r * (n.kind === 'center' ? 0.24 : 0.27);
    const maxChars = Math.max(4, Math.floor((n.r * 1.55) / (fs * 0.5)));
    const maxLines = 4;
    const text = M.nodeText(map, n.id);
    const lines = wrap(text, maxChars, maxLines);
    const lh = fs * 1.15;
    const y0 = n.y - ((lines.length - 1) * lh) / 2 + fs * 0.35;
    s += `<text text-anchor="middle" font-size="${fs.toFixed(2)}" font-weight="${n.kind === 'center' ? 700 : 600}" fill="${c.ink}">`;
    lines.forEach((ln, i) => { s += `<tspan x="${n.x.toFixed(1)}" y="${(y0 + i * lh).toFixed(1)}">${esc(ln)}</tspan>`; });
    s += `</text>`;
  }
  return s + '</svg>';
}

function noteHTML(note) {
  return note.trim() ? `<div class="p-note">${esc(note.trim()).replace(/\n/g, '<br>')}</div>` : '';
}

function listHTML(map, id, prefix) {
  const ch = map.nodes[id].children;
  if (!ch.length) return '';
  let s = '<ul class="p-list">';
  ch.forEach((c, i) => {
    const num = `${prefix}.${i + 1}`;
    const n = map.nodes[c];
    s += `<li><div class="p-item"><span class="p-num">${num}</span><span class="p-text">${esc(M.nodeText(map, c))}</span></div>${noteHTML(n.note)}${listHTML(map, c, num)}</li>`;
  });
  return s + '</ul>';
}

export function buildPrint(map) {
  const root = map.nodes[map.rootId];
  const title = M.mapTitle(map);
  const count = Object.keys(map.nodes).length - 1;
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  let s = `<section class="p-cover"><h1>${esc(title)}</h1><div class="p-meta">${date} · ${count} idea${count === 1 ? '' : 's'}</div>${noteHTML(root.note)}`;
  s += `<div class="p-map">${mapSVG(map, wholeLayout(map), 'p-whole')}</div></section>`;
  if (root.children.length) {
    s += `<section class="p-outline"><h2>Outline</h2>`;
    root.children.forEach((b, i) => {
      const n = map.nodes[b];
      const c = M.colorFor(map, b);
      s += `<div class="p-branch" style="--bc:${c.fill}"><h3><span class="p-num">${i + 1}</span>${esc(M.nodeText(map, b))}</h3>${noteHTML(n.note)}`;
      if (n.children.length >= 3) s += `<div class="p-bmap">${mapSVG(map, focusLayout(map, b), 'p-branchsvg')}</div>`;
      s += listHTML(map, b, String(i + 1)) + '</div>';
    });
    s += '</section>';
  }
  return s;
}

export function printMap(map) {
  const el = document.getElementById('print');
  el.innerHTML = buildPrint(map);
  const oldTitle = document.title;
  document.title = M.mapTitle(map); // becomes the PDF file name
  const done = () => { document.title = oldTitle; el.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}
