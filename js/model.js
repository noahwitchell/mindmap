// Map data: a tree of ideas. Every view (focus, whole map, outline, PDF) reads this one model.
export const PALETTE = [212, 338, 150, 30, 268, 186, 6, 92]; // branch hues
const KEY = 'mindmap.v1';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function newMap(title = '') {
  const rootId = uid();
  const now = Date.now();
  return {
    id: uid(), rootId, created: now, updated: now, focusId: rootId, view: 'focus',
    nodes: { [rootId]: { id: rootId, text: title, note: '', parent: null, children: [] } },
  };
}

export function addChild(map, parentId, index = -1, text = '') {
  const id = uid();
  const p = map.nodes[parentId];
  map.nodes[id] = { id, text, note: '', parent: parentId, children: [] };
  if (index < 0 || index > p.children.length) p.children.push(id);
  else p.children.splice(index, 0, id);
  return id;
}

export function removeNode(map, id) {
  if (id === map.rootId) return;
  const n = map.nodes[id];
  const p = map.nodes[n.parent];
  p.children = p.children.filter(c => c !== id);
  const del = x => { map.nodes[x].children.forEach(del); delete map.nodes[x]; };
  del(id);
}

// true when a is b or one of b's ancestors
export function isAncestor(map, a, b) {
  for (let x = b; x; x = map.nodes[x]?.parent) if (x === a) return true;
  return false;
}

export function moveNode(map, id, newParent, index = -1) {
  if (id === map.rootId || isAncestor(map, id, newParent)) return false;
  const n = map.nodes[id];
  const old = map.nodes[n.parent];
  old.children = old.children.filter(c => c !== id);
  const p = map.nodes[newParent];
  if (index < 0 || index > p.children.length) p.children.push(id);
  else p.children.splice(index, 0, id);
  n.parent = newParent;
  return true;
}

export function depth(map, id) {
  let d = 0;
  for (let x = map.nodes[id].parent; x; x = map.nodes[x].parent) d++;
  return d;
}

export function pathTo(map, id) {
  const a = [];
  for (let x = id; x; x = map.nodes[x].parent) a.unshift(x);
  return a;
}

export function branchIndex(map, id) {
  const p = pathTo(map, id);
  return p.length < 2 ? -1 : map.nodes[map.rootId].children.indexOf(p[1]);
}

export function countDescendants(map, id) {
  return map.nodes[id].children.reduce((s, c) => s + 1 + countDescendants(map, c), 0);
}

// Branch color family: main branch = strong, deeper levels = lighter shades of the same hue.
export function colorFor(map, id) {
  const bi = branchIndex(map, id);
  if (bi < 0) return { root: true, fill: '#232733', ink: '#ffffff', line: '#232733' };
  const h = PALETTE[bi % PALETTE.length];
  const d = depth(map, id);
  if (d === 1) return { fill: `hsl(${h} 60% 48%)`, ink: '#ffffff', line: `hsl(${h} 55% 55%)`, hue: h };
  if (d === 2) return { fill: `hsl(${h} 70% 71%)`, ink: `hsl(${h} 50% 15%)`, line: `hsl(${h} 50% 65%)`, hue: h };
  return { fill: `hsl(${h} 70% 84%)`, ink: `hsl(${h} 45% 17%)`, line: `hsl(${h} 45% 72%)`, hue: h };
}

export function mapTitle(map) {
  return map.nodes[map.rootId].text.trim() || 'Untitled map';
}

export function nodeText(map, id) {
  return map.nodes[id].text.trim() || (id === map.rootId ? 'Untitled map' : 'New idea');
}

export function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.maps && s.order) return s;
  } catch { /* fall through */ }
  return null;
}

export function saveStore(store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function sampleMap() {
  const m = newMap('Mind Map basics');
  const r = m.rootId;
  const tree = [
    ['Tap a bubble to zoom in', ['Tap the center to edit it', 'The trail at the top takes you back']],
    ['+ adds an idea', ['Return adds another one', 'Leave it blank to cancel']],
    ['Hold a bubble to edit it', ['Hold and drag it onto another idea to move it']],
    ['Whole map shows everything', ['Pinch and drag to look around']],
    ['Outline view', ['The same map as a list', 'Good for writing out a plan']],
    ['PDF export', ['The whole map, then each branch with its outline']],
  ];
  for (const [t, kids] of tree) {
    const id = addChild(m, r, -1, t);
    for (const k of kids) addChild(m, id, -1, k);
  }
  return m;
}
