// Window manager of the workspace (U02): pure geometry and a reducer over the window state, no React and no DOM, so node tests
// drive it (scripts/test-ws-w1.mjs). The App keeps the result in state.ws (state/wsWindows.js); WindowHost.jsx renders it.
//
//   ws = { v, wins: { [key]: { key, id, props } }, groups: [group], focus: key|null, z, seq, dock: { left, right, bottom }, panels: { status } }
//   group = { gid, mode: 'float' | 'dock', zone: 'left'|'right'|'bottom'|'center'|'home'|null, x, y, w, h, z, keys: [key], active: key, max, min }
//
// A window belongs to exactly one group; a group with several keys is a tab group (one tab visible). A dock zone holds at most one
// group. Coordinates are workspace pixels (the area below the header), host = { w, h }. Every function returns a new ws.

export const MIN_W = 240, MIN_H = 160;     // smallest float
export const SNAP_PX = 8;                  // magnetism to workspace and window edges
export const EDGE_PX = 12;                 // edge band: halves, quarters, maximise, dock bottom
export const HINT_R = 22;                  // radius of a dock hint target
export const DOCK_MIN = 160;
// UX-01: the main view (the Gantt) keeps MAIN_MIN px under a bottom dock; below DOCK_MIN of room the dock folds to its title bar (DOCK_FOLDED)
export const MAIN_MIN = 560, DOCK_FOLDED = 38;
export const bottomDockHeight = (want, hostH) => { const room = hostH - MAIN_MIN; return room >= DOCK_MIN ? Math.min(want, room) : Math.min(want, DOCK_FOLDED); };
// `home` is the work pane of the Home page (docs/requirements/home-hub.prd.md HUB-001): WindowHost renders it on Home only, and no drag hint targets it.
export const ZONES = ['left', 'right', 'bottom', 'center', 'home'];
export const DOCK_DEFAULT = { left: 320, right: 380, bottom: 260, home: 560 };
export const HOME_MIN = 420, HOME_MAX_SHARE = 0.6; // HUB-004: the pane is 420 px to 60 % of the window wide
const ZONE_ORDER = { left: 0, center: 1, right: 2, home: 2.5, bottom: 3 };

export const emptyWs = () => ({ v: 1, wins: {}, groups: [], focus: null, z: 0, seq: 0, dock: { ...DOCK_DEFAULT }, panels: { status: true } });

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d) => (Number.isFinite(v) ? v : d);

// Keep a rect inside the float area, at least the minimum size and at most that area. The area is the workspace, or host.bounds
// ({ x0, y0, x1, y1 } in workspace pixels) when the host lets floats go further: the browser viewport, over the header rows (Spider style).
export function clampRect(r, host, { dragging = false } = {}) {
  const b = host.bounds || { x0: 0, y0: 0, x1: host.w, y1: host.h }, bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const w = Math.round(clampN(num(r.w, MIN_W), Math.min(MIN_W, bw), bw));
  const h = Math.round(clampN(num(r.h, MIN_H), Math.min(MIN_H, bh), bh));
  const left = dragging ? b.x0 - Math.max(0, w - 320) : b.x0;
  const right = b.x1 - (dragging ? Math.min(w, 96) : w);
  const bottom = b.y1 - (dragging ? Math.min(h, 40) : h);
  return { x: Math.round(clampN(num(r.x, 0), left, right)), y: Math.round(clampN(num(r.y, 0), b.y0, bottom)), w, h };
}

// Magnetism: an edge within px of a workspace edge or of another window's edge jumps onto it; guides say where (axis + position).
export function snapRect(r, host, others = [], px = SNAP_PX) {
  const xs = [0, host.w], ys = [0, host.h];
  for (const o of others) { xs.push(o.x, o.x + o.w); ys.push(o.y, o.y + o.h); }
  const best = (lo, size, targets) => {
    let pick = null;
    for (const t of targets) {
      for (const [edge, shift] of [[lo, 0], [lo + size, size]]) {
        const d = Math.abs(edge - t);
        if (d <= px && (!pick || d < pick.d)) pick = { d, pos: t - shift, at: t };
      }
    }
    return pick;
  };
  const bx = best(r.x, r.w, xs), by = best(r.y, r.h, ys), guides = [];
  if (bx) guides.push({ axis: 'x', at: bx.at });
  if (by) guides.push({ axis: 'y', at: by.at });
  return { rect: { ...r, x: bx ? bx.pos : r.x, y: by ? by.pos : r.y }, guides };
}

// A resize grip drag: edge in n s e w ne nw se sw, dx / dy since the press. The opposite sides stay where they are.
export function resizeRect(r, edge, dx, dy) {
  let { x, y, w, h } = r;
  if (edge.includes('e')) w = Math.max(MIN_W, r.w + dx);
  if (edge.includes('s')) h = Math.max(MIN_H, r.h + dy);
  if (edge.includes('w')) { w = Math.max(MIN_W, r.w - dx); x = r.x + r.w - w; }
  if (edge.includes('n')) { h = Math.max(MIN_H, r.h - dy); y = r.y + r.h - h; }
  return { x, y, w, h };
}

// Where the dock hint targets sit while a title is dragged.
export const dockHints = (host) => [
  { zone: 'left', x: 28, y: Math.round(host.h / 2) },
  { zone: 'right', x: host.w - 28, y: Math.round(host.h / 2) },
  { zone: 'bottom', x: Math.round(host.w / 2), y: host.h - 28 },
  { zone: 'center', x: Math.round(host.w / 2), y: Math.round(host.h / 2) },
];

export function zonePreview(zone, host, dock = DOCK_DEFAULT) {
  if (zone === 'left') return { x: 0, y: 0, w: Math.min(dock.left, host.w), h: host.h };
  if (zone === 'right') return { x: host.w - Math.min(dock.right, host.w), y: 0, w: Math.min(dock.right, host.w), h: host.h };
  if (zone === 'bottom') return { x: 0, y: host.h - Math.min(dock.bottom, host.h), w: host.w, h: Math.min(dock.bottom, host.h) };
  return { x: 0, y: 0, w: host.w, h: host.h };
}

const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// What a drop at pointer p would do: { kind: 'dock', zone } | { kind: 'tab', gid } | { kind: 'max' } | { kind: 'half', side }
// | { kind: 'quarter', corner } | { kind: 'float' }, with the preview rect drawn while dragging.
// opts: { host, titles: [{ gid, rect }] (title bars / tab strips of other groups), self: gid being dragged, dock: sizes,
// edges: false = no edge-band snaps (halves, quarters, maximise, bottom dock): the mouse drag floats freely like SDPM Layout }
export function dropTarget(p, { host, titles = [], self = null, dock = DOCK_DEFAULT, edges = true }) {
  for (const h of dockHints(host)) {
    if (Math.hypot(p.x - h.x, p.y - h.y) <= HINT_R) return { kind: 'dock', zone: h.zone, preview: zonePreview(h.zone, host, dock) };
  }
  for (const t of titles) if (t.gid !== self && inRect(p, t.rect)) return { kind: 'tab', gid: t.gid, preview: t.rect };
  if (!edges) return { kind: 'float', preview: null };
  const W = host.w, H = host.h, hw = Math.round(W / 2), hh = Math.round(H / 2);
  const L = p.x <= EDGE_PX, R = p.x >= W - EDGE_PX, T = p.y <= EDGE_PX, B = p.y >= H - EDGE_PX;
  if ((L || R) && (T || B)) {
    const corner = (T ? 't' : 'b') + (L ? 'l' : 'r');
    return { kind: 'quarter', corner, preview: { x: L ? 0 : W - hw, y: T ? 0 : H - hh, w: L ? hw : W - hw, h: T ? hh : H - hh } };
  }
  if (L) return { kind: 'half', side: 'left', preview: { x: 0, y: 0, w: hw, h: H } };
  if (R) return { kind: 'half', side: 'right', preview: { x: W - hw, y: 0, w: W - hw, h: H } };
  if (T) return { kind: 'max', preview: { x: 0, y: 0, w: W, h: H } };
  if (B) return { kind: 'dock', zone: 'bottom', preview: zonePreview('bottom', host, dock) };
  return { kind: 'float', preview: null };
}

// ---------- reducer helpers ----------
const clone = (ws) => ({ ...ws, wins: { ...ws.wins }, groups: ws.groups.map(g => ({ ...g, keys: [...g.keys] })), dock: { ...ws.dock }, panels: { ...ws.panels } });
const gIdx = (ws, gid) => ws.groups.findIndex(g => g.gid === gid);
export const groupOf = (ws, key) => ws.groups.find(g => g.keys.includes(key)) || null;
export const groupById = (ws, gid) => ws.groups.find(g => g.gid === gid) || null;
const dockGroupOf = (ws, zone) => ws.groups.find(g => g.mode === 'dock' && g.zone === zone) || null;
export const tabsOf = (ws, gid) => { const g = groupById(ws, gid); return g ? g.keys.map(k => ({ key: k, id: (ws.wins[k] || {}).id, active: k === g.active })) : []; };

// Focus goes to the top visible float, else the first docked group's active tab.
function refocus(ws) {
  const vis = ws.groups.filter(g => !g.min);
  const floats = vis.filter(g => g.mode === 'float').sort((a, b) => b.z - a.z);
  const top = floats[0] || vis.sort((a, b) => b.z - a.z)[0];
  ws.focus = top ? top.active : null;
  return ws;
}
function dropKey(ws, key) {
  const g = groupOf(ws, key);
  if (!g) return ws;
  g.keys = g.keys.filter(k => k !== key);
  if (!g.keys.length) ws.groups.splice(gIdx(ws, g.gid), 1);
  else if (g.active === key) g.active = g.keys[g.keys.length - 1];
  return ws;
}
const newGid = (ws) => 'g' + (++ws.seq);

// Next key for a feature: its id for a singleton (or the first instance), id#n for further instances.
export function nextKey(ws, feature) {
  if (feature.singleton !== false || !ws.wins[feature.id]) return feature.id;
  let n = 2; while (ws.wins[feature.id + '#' + n]) n++;
  return feature.id + '#' + n;
}

function centred(ws, size, host) {
  const w = Math.min(num(size && size.w, 760), host.w), h = Math.min(num(size && size.h, 520), host.h);
  const k = ws.groups.filter(g => g.mode === 'float').length % 6;
  return clampRect({ x: Math.round((host.w - w) / 2) + k * 28 - 56, y: Math.round((host.h - h) / 2) + k * 24 - 40, w, h }, host);
}

function addToDock(ws, key, zone) {
  const d = dockGroupOf(ws, zone);
  if (d) { d.keys.push(key); d.active = key; d.min = false; d.z = ++ws.z; return d; }
  const g = { gid: newGid(ws), mode: 'dock', zone, x: 0, y: 0, w: 0, h: 0, z: ++ws.z, keys: [key], active: key, max: false, min: false };
  ws.groups.push(g);
  return g;
}

// Open (or re-focus) a feature window. feature = descriptor ({ id, singleton, size, dock }).
export function openWin(ws0, feature, props, host) {
  const ws = clone(ws0);
  const key = nextKey(ws, feature);
  if (ws.wins[key]) {
    if (props != null) ws.wins[key] = { ...ws.wins[key], props };
    return focusWin(ws, key);
  }
  ws.wins[key] = { key, id: feature.id, props: props == null ? null : props };
  if (ZONES.includes(feature.dock)) addToDock(ws, key, feature.dock);
  else ws.groups.push({ gid: newGid(ws), mode: 'float', zone: null, ...centred(ws, feature.size, host), z: ++ws.z, keys: [key], active: key, max: false, min: false });
  ws.focus = key;
  return ws;
}

export function closeWin(ws0, key) {
  if (!ws0.wins[key]) return ws0;
  const ws = clone(ws0);
  delete ws.wins[key];
  dropKey(ws, key);
  if (ws.focus === key || !ws.wins[ws.focus]) refocus(ws);
  return ws;
}

export function focusWin(ws0, key) {
  const ws = clone(ws0), g = groupOf(ws, key);
  if (!g) return ws0;
  g.z = ++ws.z; g.active = key; g.min = false; ws.focus = key;
  return ws;
}

export function setActive(ws0, gid, key) {
  const g0 = groupById(ws0, gid);
  if (!g0 || !g0.keys.includes(key)) return ws0;
  return focusWin(ws0, key);
}

export function moveGroup(ws0, gid, x, y, host) {
  const ws = clone(ws0), g = groupById(ws, gid);
  if (!g || g.mode !== 'float') return ws0;
  Object.assign(g, clampRect({ x, y, w: g.w, h: g.h }, host));
  return ws;
}

export function resizeGroup(ws0, gid, rect, host) {
  const ws = clone(ws0), g = groupById(ws, gid);
  if (!g || g.mode !== 'float') return ws0;
  Object.assign(g, clampRect(rect, host), { max: false });
  return ws;
}

// Dock a whole group into a zone; an occupied zone becomes a tab group with the dropped window active.
export function dockGroup(ws0, gid, zone) {
  if (!ZONES.includes(zone)) return ws0;
  const ws = clone(ws0), g = groupById(ws, gid);
  if (!g) return ws0;
  const d = dockGroupOf(ws, zone);
  if (d && d !== g) {
    d.keys.push(...g.keys); d.active = g.active; d.min = false; d.z = ++ws.z;
    ws.groups.splice(gIdx(ws, g.gid), 1);
    ws.focus = d.active;
    return ws;
  }
  Object.assign(g, { mode: 'dock', zone, max: false, min: false, z: ++ws.z });
  ws.focus = g.active;
  return ws;
}

// Tear one window out of its group into a float of its own (or move/resize it when it is already alone in a float).
export function floatWin(ws0, key, rect, host) {
  const g0 = groupOf(ws0, key);
  if (!g0) return ws0;
  const ws = clone(ws0), r = clampRect(rect || centred(ws, null, host), host);
  const g = groupOf(ws, key);
  if (g.mode === 'float' && g.keys.length === 1) { Object.assign(g, r, { max: false, min: false, z: ++ws.z }); ws.focus = key; return ws; }
  dropKey(ws, key);
  ws.groups.push({ gid: newGid(ws), mode: 'float', zone: null, ...r, z: ++ws.z, keys: [key], active: key, max: false, min: false });
  ws.focus = key;
  return ws;
}

// Move one window into another group as a tab.
export function joinGroup(ws0, key, targetGid) {
  const src = groupOf(ws0, key);
  if (!src || src.gid === targetGid || !groupById(ws0, targetGid)) return ws0;
  const ws = clone(ws0);
  dropKey(ws, key);
  const t = groupById(ws, targetGid);
  t.keys.push(key); t.active = key; t.min = false; t.z = ++ws.z; ws.focus = key;
  return ws;
}

// Move every tab of a group into another group.
export function mergeGroup(ws0, gid, targetGid) {
  if (gid === targetGid) return ws0;
  const g = groupById(ws0, gid), t0 = groupById(ws0, targetGid);
  if (!g || !t0) return ws0;
  const ws = clone(ws0), t = groupById(ws, targetGid);
  t.keys.push(...g.keys); t.active = g.active; t.min = false; t.z = ++ws.z;
  ws.groups.splice(gIdx(ws, gid), 1);
  ws.focus = t.active;
  return ws;
}

export function toggleMax(ws0, gid) {
  const ws = clone(ws0), g = groupById(ws, gid);
  if (!g) return ws0;
  g.max = !g.max; g.min = false; g.z = ++ws.z; ws.focus = g.active;
  return ws;
}

export function setMin(ws0, gid, on) {
  const ws = clone(ws0), g = groupById(ws, gid);
  if (!g) return ws0;
  g.min = !!on;
  if (on) { if (g.keys.includes(ws.focus)) refocus(ws); } else { g.z = ++ws.z; ws.focus = g.active; }
  return ws;
}

function toFloat(ws, g, rect, host, options) {
  Object.assign(g, { mode: 'float', zone: null, ...clampRect(rect || centred(ws, null, host), host, options), max: false, min: false, z: ++ws.z });
  ws.focus = g.active;
}

// Apply a drop target (dropTarget) to a dragged group. opts.key = only that tab was dragged: it is torn off first.
export function applyDrop(ws0, gid, target, host, opts = {}) {
  let ws = ws0, id = gid;
  if (opts.key) {
    const g = groupOf(ws, opts.key);
    if (!g) return ws0;
    if (g.keys.length > 1) {
      if (target.kind === 'tab' && target.gid === g.gid) return ws0;
      if (target.kind === 'tab') return joinGroup(ws, opts.key, target.gid);
      ws = floatWin(ws, opts.key, target.rect || target.preview || null, host);
    }
    id = groupOf(ws, opts.key).gid;
  }
  const g0 = groupById(ws, id);
  if (!g0) return ws0;
  if (target.kind === 'dock') return dockGroup(ws, id, target.zone);
  if (target.kind === 'tab') return mergeGroup(ws, id, target.gid);
  const next = clone(ws), g = groupById(next, id);
  if (target.kind === 'max') {
    if (g.mode !== 'float') toFloat(next, g, null, host);
    g.max = true; g.z = ++next.z; next.focus = g.active;
    return next;
  }
  const rect = target.kind === 'half' || target.kind === 'quarter' ? target.preview : (target.rect || (g.mode === 'float' ? g : null));
  toFloat(next, g, rect, host, { dragging: target.kind === 'float' });
  return next;
}

// Keyboard path (Alt+Shift+arrows): a float snaps to halves, maximises, restores, then docks at the bottom; a docked group
// moves between zones and floats on Up.
export function keySnap(ws0, gid, dir, host) {
  const g = groupById(ws0, gid);
  if (!g) return ws0;
  const hw = Math.round(host.w / 2);
  if (g.mode === 'dock') {
    if (dir === 'up') { const ws = clone(ws0); toFloat(ws, groupById(ws, gid), null, host); return ws; }
    return dockGroup(ws0, gid, dir === 'down' ? 'bottom' : dir);
  }
  if (dir === 'left' || dir === 'right') {
    const ws = clone(ws0), x = groupById(ws, gid);
    Object.assign(x, { x: dir === 'left' ? 0 : host.w - hw, y: 0, w: dir === 'left' ? hw : host.w - hw, h: host.h, max: false, min: false, z: ++ws.z });
    ws.focus = x.active;
    return ws;
  }
  if (dir === 'up') return g.max ? ws0 : toggleMax(ws0, gid);
  if (g.max) return toggleMax(ws0, gid);
  return dockGroup(ws0, gid, 'bottom');
}

export function setDockSize(ws0, zone, px, host) {
  if (!(zone in ws0.dock)) return ws0;
  const ws = clone(ws0), home = zone === 'home', lo = home ? HOME_MIN : DOCK_MIN, max = Math.round((zone === 'bottom' ? host.h : host.w) * (home ? HOME_MAX_SHARE : 0.7));
  ws.dock[zone] = Math.round(clampN(num(px, DOCK_DEFAULT[zone]), lo, Math.max(lo, max)));
  return ws;
}

export function setPanel(ws0, k, on) { const ws = clone(ws0); ws.panels[k] = !!on; return ws; }

// Every window in a stable reading order: docked left, centre, right, bottom, then floats in opening order (Ctrl+Alt+1..9).
export function visibleOrder(ws) {
  const gs = [...ws.groups].sort((a, b) => (a.mode === b.mode ? (a.mode === 'dock' ? ZONE_ORDER[a.zone] - ZONE_ORDER[b.zone] : Number(a.gid.slice(1)) - Number(b.gid.slice(1))) : a.mode === 'dock' ? -1 : 1));
  return gs.flatMap(g => g.keys);
}
export function focusIndex(ws, n) { const k = visibleOrder(ws)[n - 1]; return k ? focusWin(ws, k) : ws; }

// Window > Cascade / Tile (APP-004): arrange the visible floating windows in the room the docks leave. Docked, minimised and no-window
// states come back as they are; a maximised float is restored. Cascade keeps each size up to 3/4 of the room (so there is room to step) and steps 28 / 24 px (back to front, wrapping to the
// corner when the next step would leave the room); Tile makes a near-square grid in opening order and stretches a short last row.
// ponytail: a centre dock is ignored (it covers the whole workspace anyway); upgrade path = take the free rect from the dock groups.
const freeRect = (ws, host) => {
  const on = (z) => { const d = dockGroupOf(ws, z); return d && !d.min; };
  const l = on('left') ? Math.min(ws.dock.left, host.w) : 0, r = on('right') ? Math.min(ws.dock.right, host.w) : 0, b = on('bottom') ? bottomDockHeight(ws.dock.bottom, host.h) : 0;
  return { x: l, y: 0, w: Math.max(MIN_W, host.w - l - r), h: Math.max(MIN_H, host.h - b) };
};
export function arrange(ws0, how, host) {
  const gs = ws0.groups.filter(g => g.mode === 'float' && !g.min);
  if (!gs.length) return ws0;
  const ws = clone(ws0), a = freeRect(ws, host), set = (g, r) => Object.assign(groupById(ws, g.gid), clampRect(r, host), { max: false });
  if (how === 'cascade') {
    gs.sort((p, q) => p.z - q.z).forEach((g, i) => {
      const w = Math.min(g.w, Math.round(a.w * 0.75)), h = Math.min(g.h, Math.round(a.h * 0.75)), steps = Math.max(1, Math.min(Math.floor((a.w - w) / 28), Math.floor((a.h - h) / 24)) + 1), k = i % steps;
      set(g, { x: a.x + k * 28, y: a.y + k * 24, w, h });
    });
  } else {
    const order = gs.sort((p, q) => Number(p.gid.slice(1)) - Number(q.gid.slice(1))), cols = Math.ceil(Math.sqrt(order.length)), rows = Math.ceil(order.length / cols);
    order.forEach((g, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = r === rows - 1 ? order.length - cols * r : cols;
      const x0 = a.x + Math.round(c * a.w / inRow), x1 = a.x + Math.round((c + 1) * a.w / inRow), y0 = a.y + Math.round(r * a.h / rows), y1 = a.y + Math.round((r + 1) * a.h / rows);
      set(g, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    });
  }
  return ws;
}

// The browser shrank: pull every float back inside the workspace.
export function fitToHost(ws0, host) {
  const ws = clone(ws0);
  for (const g of ws.groups) if (g.mode === 'float') Object.assign(g, clampRect(g, host));
  return ws;
}
