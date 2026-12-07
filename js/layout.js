// Automatic layouts. Nothing is ever placed by hand, so the map always reads cleanly.
const TAU = Math.PI * 2;

// Focus: one idea in the middle, its children in a ring, grandchildren as small dots fanned outward.
export function focusLayout(map, focusId) {
  const nodes = [], edges = [];
  const CR = 80;
  nodes.push({ id: focusId, x: 0, y: 0, r: CR, kind: 'center' });
  const kids = map.nodes[focusId].children;
  const n = kids.length;
  if (!n) return { nodes, edges };
  const r = n <= 6 ? 54 : n <= 9 ? 46 : n <= 14 ? 38 : 32;
  const anyGrand = kids.some(k => map.nodes[k].children.length);
  const reach = r + (anyGrand ? 30 : 0);
  let R = CR + r + 64;
  if (n > 1) R = Math.max(R, (reach + 12) / Math.sin(Math.PI / n));
  kids.forEach((k, i) => {
    const a = -Math.PI / 2 + (i * TAU) / n;
    const x = Math.cos(a) * R, y = Math.sin(a) * R;
    nodes.push({ id: k, x, y, r, kind: 'child' });
    edges.push([focusId, k]);
    const g = map.nodes[k].children.slice(0, 12);
    const m = g.length;
    if (!m) return;
    const gr = m <= 5 ? 11 : 8;
    const dist = r + gr + 14;
    const step = Math.min((2 * gr + 6) / dist, m > 1 ? (Math.PI * 1.15) / (m - 1) : 0);
    g.forEach((gid, j) => {
      const b = a + (j - (m - 1) / 2) * step;
      nodes.push({ id: gid, x: x + Math.cos(b) * dist, y: y + Math.sin(b) * dist, r: gr, kind: 'grand', owner: k });
      edges.push([k, gid]);
    });
  });
  return { nodes, edges };
}

// Whole map: radial tree, each branch gets a wedge sized by how many ideas it holds.
const SIZES = [70, 48, 34, 26, 20, 16];
export const sizeAt = d => SIZES[Math.min(d, SIZES.length - 1)];

export function wholeLayout(map) {
  const root = map.rootId;
  const W = {}, D = {};
  const weigh = (id, d) => {
    D[id] = d;
    const ch = map.nodes[id].children;
    W[id] = ch.length ? ch.reduce((s, c) => s + weigh(c, d + 1), 0) : 1;
    return W[id];
  };
  weigh(root, 0);
  const ids = Object.keys(D);
  const maxD = Math.max(...ids.map(i => D[i]));
  const total = W[root];
  const R = [0];
  for (let d = 1; d <= maxD; d++) {
    let need = R[d - 1] + sizeAt(d - 1) + sizeAt(d) + (d === 1 ? 56 : 30);
    for (const id of ids) {
      if (D[id] !== d) continue;
      const span = (W[id] / total) * TAU;
      need = Math.max(need, (sizeAt(d) * 2 + 10) / Math.min(span, Math.PI));
    }
    R[d] = need;
  }
  const nodes = [{ id: root, x: 0, y: 0, r: sizeAt(0), kind: 'center' }], edges = [];
  const place = (id, a0, a1) => {
    let a = a0;
    for (const c of map.nodes[id].children) {
      const span = ((a1 - a0) * W[c]) / W[id];
      const mid = a + span / 2, d = D[c];
      nodes.push({ id: c, x: Math.cos(mid) * R[d], y: Math.sin(mid) * R[d], r: sizeAt(d), kind: 'node' });
      edges.push([id, c]);
      place(c, a, a + span);
      a += span;
    }
  };
  const first = map.nodes[root].children[0];
  const off = first ? ((W[first] / total) * TAU) / 2 : 0;
  place(root, -Math.PI / 2 - off, -Math.PI / 2 - off + TAU);
  return { nodes, edges };
}

export function bounds(L) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of L.nodes) {
    x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r);
    x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
