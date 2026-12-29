// Full-colour toolbar icons, P6-style: our own hand-written SVG on a 24 grid, built from the small shapes below. Each keeps the object and colour family a P6 user
// expects (green activity bar, blue blocks, red cross, gold folder) in a clean modern drawing; none is traced from or derived from another product's bitmap.
// P6_ICONS: icon id -> inner SVG markup (drawn by G in shell/glyphs.jsx as 'p6:<id>'). p6IconOf: the icon of any ribbon item that does the job of a P6 command.
import { P6_BARS, twinOf } from './p6Toolbars.ts';

const g = '#34B36B', gd = '#1E8A4B', b = '#3B8BEB', bd = '#1F5FBF', r = '#E5483D', rd = '#B42C22', y = '#F5BE3B', yd = '#C2860F', o = '#F08A2C', od = '#BF620E', p = '#8A63D2', pd = '#5F3FA8',
  t = '#1BA9AE', td = '#0E7C80', sk = '#F2C29B', n = '#64748B', nl = '#CBD5E1', w = '#FFFFFF', k = '#64758E', bl = '#BBD8FA', gl = '#BDEBD0', yl = '#FDE9B0', rl = '#F9C9C4';

// shapes
const R = (x?: any, yy?: any, ww?: any, h?: any, f?: any, s?: any, rx = 1) => `<rect x="${x}" y="${yy}" width="${ww}" height="${h}" rx="${rx}" fill="${f}"${s ? ` stroke="${s}" stroke-width="1"` : ''}/>`;
const C = (x?: any, yy?: any, rr?: any, f?: any, s?: any) => `<circle cx="${x}" cy="${yy}" r="${rr}" fill="${f}"${s ? ` stroke="${s}" stroke-width="1"` : ''}/>`;
const P = (d?: any, f?: any, s?: any, sw = 1) => `<path d="${d}" fill="${f || 'none'}"${s ? ` stroke="${s}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`;
const L = (d?: any, s = k, sw = 1.6) => P(d, null, s, sw);

// objects
const bar = (x?: any, yy?: any, ww = 16, c = g, d = gd) => R(x, yy, ww, 6, c, d, 2);
const doc = (x = 5, yy = 3, ww = 14, h = 18, f = w, s = bl === f ? bd : n) => P(`M${x} ${yy + 1}a1 1 0 0 1 1-1h${ww - 6}l5 5v${h - 6}a1 1 0 0 1-1 1h-${ww - 2}a1 1 0 0 1-1-1z`, f, s) + P(`M${x + ww - 5} ${yy}v5h5`, null, s);
const lines = (x?: any, yy?: any, ww?: any, c = bd, nn = 3, gap = 3) => L(Array.from({ length: nn }, (_?: any, i?: any) => `M${x} ${yy + i * gap}h${ww}`).join(''), c, 1.4);
const folder = (x = 2, yy = 5, ww = 20, h = 15, c = y, d = yd) => P(`M${x} ${yy + 1}a1 1 0 0 1 1-1h6l2 2.5h${ww - 10}a1 1 0 0 1 1 1V${yy + h - 1}a1 1 0 0 1-1 1H${x + 1}a1 1 0 0 1-1-1z`, c, d);
const folderOpen = P('M3 19V6a1 1 0 0 1 1-1h6l2 2.5h7a1 1 0 0 1 1 1V11', yl, yd) + P('M3 19l3-8.5h16L19 19z', y, yd);
const person = (x = 12, yy = 7, c = b, d = bd) => P(`M${x - 7} ${yy + 13}c0-4.5 3-6.5 7-6.5s7 2 7 6.5z`, c, d) + C(x, yy, 3.6, sk, od);
const people = (c1 = g, d1 = gd, c2 = b, d2 = bd) => person(15, 8, c1, d1) + person(9, 8, c2, d2);
const cursor = P('M14 11.5v10l2.7-2.5 1.9 4 2.2-1.1-1.9-3.9 3.6-.2z', w, k);
const plus = (x = 17.5, yy = 17.5, c = g, d = gd) => C(x, yy, 5, c, d) + L(`M${x - 2.6} ${yy}h5.2M${x} ${yy - 2.6}v5.2`, w, 1.8);
const minus = (x = 17.5, yy = 17.5, c = r, d = rd) => C(x, yy, 5, c, d) + L(`M${x - 2.6} ${yy}h5.2`, w, 1.8);
const cross = (x = 17.5, yy = 17.5) => C(x, yy, 5, r, rd) + L(`M${x - 2} ${yy - 2}l4 4M${x + 2} ${yy - 2}l-4 4`, w, 1.8);
const tick = (x = 17.5, yy = 17.5, c = g, d = gd) => C(x, yy, 5, c, d) + L(`M${x - 2.4} ${yy + .2}l1.8 1.9 3.2-3.8`, w, 1.8);
const warn = (x = 17.5, yy = 17.5) => C(x, yy, 5, r, rd) + L(`M${x} ${yy - 2.6}v3.2M${x} ${yy + 2.6}v.01`, w, 1.8);
const tag = (x = 12, yy = 11, c = y, d = yd) => P(`M${x} ${yy + 1}a1 1 0 0 1 1-1h4l6 6a1 1 0 0 1 0 1.4l-3.6 3.6a1 1 0 0 1-1.4 0l-6-6z`, c, d) + C(x + 3.2, yy + 3.2, 1.1, w, d);
const arrowR = (x?: any, yy?: any, ww = 10, c = b, d = bd) => P(`M${x} ${yy - 1.5}h${ww - 5}v-3l5 4.5-5 4.5v-3h-${ww - 5}z`, c, d);
const arrowL = (x?: any, yy?: any, ww = 10, c = b, d = bd) => P(`M${x + ww} ${yy - 1.5}h-${ww - 5}v-3l-5 4.5 5 4.5v-3h${ww - 5}z`, c, d);
const arrowD = (x?: any, yy?: any, h = 10, c = b, d = bd) => P(`M${x - 1.5} ${yy}v${h - 5}h-3l4.5 5 4.5-5h-3v-${h - 5}z`, c, d);
const arrowU = (x?: any, yy?: any, h = 10, c = b, d = bd) => P(`M${x - 1.5} ${yy + h}v-${h - 5}h-3l4.5-5 4.5 5h-3v${h - 5}z`, c, d);
const mag = (x = 10, yy = 10, rr = 6.5, f = bl) => L(`M${x + rr * .72} ${yy + rr * .72}l6 6`, yd, 3) + C(x, yy, rr, f, bd);
const gear = (x = 17.5, yy = 17.5, c = n) => L(`M${x} ${yy - 5.6}v11.2M${x - 5.6} ${yy}h11.2M${x - 4} ${yy - 4}l8 8M${x + 4} ${yy - 4}l-8 8`, c, 2.2) + C(x, yy, 3.8, nl, c) + C(x, yy, 1.2, w, c);
const pencil = (x = 13, yy = 21) => P(`M${x} ${yy}l1-4 7.5-7.5 3 3-7.5 7.5z`, y, yd) + P(`M${x} ${yy}l1-4 3 3z`, sk, od);
const clock = (x = 11, yy = 11, rr = 8) => C(x, yy, rr, w, bd) + L(`M${x} ${yy - rr * .6}V${yy}l${rr * .45} ${rr * .3}`, r, 1.6);
const table = (x = 3, yy = 4, ww = 18, h = 16, head = b, d = bd) => R(x, yy, ww, h, w, d) + R(x, yy, ww, 4, head, d) + L(`M${x} ${yy + 8}h${ww}M${x} ${yy + 12}h${ww}M${x + ww / 3} ${yy + 4}v${h - 4}M${x + 2 * ww / 3} ${yy + 4}v${h - 4}`, d, 1);
const win = (x = 3, yy = 4, ww = 18, h = 16, c = b, d = bd) => R(x, yy, ww, h, w, d) + R(x, yy, ww, 4, c, d);
const cal = (x = 3, yy = 5, ww = 18, h = 16, c = b, d = bd) => R(x, yy, ww, h, w, d, 2) + R(x, yy, ww, 5, c, d, 2) + L(`M${x + 5} ${yy - 2}v3M${x + ww - 5} ${yy - 2}v3`, d, 1.8) + L(`M${x + 4} ${yy + 8.5}h${ww - 8}M${x + 4} ${yy + 12}h${ww - 8}`, nl, 1.8);
const globe = (x = 12, yy = 12, rr = 9.5) => C(x, yy, rr, b, bd) + P(`M${x - 6} ${yy - 6}c2-1 4-1 5 .5s-1 2.5-2.5 3-3.5 3-3.5 4c-1.6-2-1.6-5.5 1-7.5zM${x + 3} ${yy}c2-1 4.5-.5 5.5.5.2 2.5-1 5-3 6.5-1.5-.5-3.5-2-3.5-4s0-2 1-3z`, g, gd);
const hist = (x?: any, yy?: any, c?: any, d?: any, hs = [6, 11, 8]) => hs.map((h?: any, i?: any) => R(x + i * 4.5, yy - h, 3.5, h, c, d, .6)).join('');
const coin = (x = 12, yy = 12, rr = 7) => C(x, yy, rr, y, yd) + L(`M${x + rr * .35} ${yy - rr * .4}c-.8-.8-3-1-3.4.3s3.2 1 3.2 2.3-2.6 1.4-3.5.4M${x} ${yy - rr * .7}v${rr * 1.4}`, yd, 1.2);
const printer = (f = bl) => R(6, 3, 12, 6, w, n) + R(3, 8, 18, 9, nl, n, 2) + R(6, 13, 12, 8, w, n) + lines(8, 16, 8, n, 2, 2.4) + C(17.5, 11, 1, f === bl ? g : f);
const floppy = (c = b, d = bd) => P('M4 4a1 1 0 0 1 1-1h12.5L21 6.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', c, d) + R(7.5, 3, 8, 6, w, d, .5) + R(7, 13, 10, 8, w, d, .5) + lines(9, 16, 6, nl, 2, 2.4);
const tray = (c = bd) => P('M3 14h5l2 3h4l2-3h5v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', bl, c);
const envelope = (x = 3, yy = 6, ww = 18, h = 13) => R(x, yy, ww, h, yl, yd, 1.5) + L(`M${x} ${yy + 1}l${ww / 2} ${h / 2} ${ww / 2}-${h / 2}`, yd, 1.3);
const clipboard = R(5, 5, 14, 17, yl, yd, 2) + R(9, 3, 6, 4, nl, n);
const briefcase = R(3, 8, 18, 12, o, od, 2) + L('M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2', od, 1.6) + L('M3 13h18', od, 1.2) + R(10.5, 11.5, 3, 3, yl, od, .5);
const bag = P('M9 7c-5 3-6.5 8-6 11 .3 2 2 3 4 3h10c2 0 3.7-1 4-3 .5-3-1-8-6-11z', y, yd) + P('M8.5 3.5h7L14 7h-4z', yl, yd) + L('M13.8 12c-.8-.8-3-1-3.4.3s3.2 1 3.2 2.3-2.6 1.4-3.5.4M12 10.6v7', yd, 1.2);
const gauge = R(9.5, 2.5, 5, 19, w, n, 2.5) + R(10.5, 12, 3, 8.5, g, null, 1.5) + R(10.5, 6, 3, 3, r, null, 1) + L('M5 7.5h4M15 7.5h4M5 15h4M15 15h4', r, 1.6);
const org = (c = g, d = gd) => L('M12 8.5v3.5M5.5 15v-3h13v3M12 12v3', k, 1.2) + R(9, 3, 6, 5.5, b, bd) + R(2.5, 15, 6, 5.5, c, d) + R(9, 15, 6, 5.5, c, d) + R(15.5, 15, 6, 5.5, c, d);
const hideArrow = (x?: any, yy?: any) => P(`M${x - 4} ${yy - 2}h8l-4 4z`, y, yd);
const twoBars = (c = g, d = gd) => bar(2, 4, 11, c, d) + bar(11, 15, 11, c, d);

const reportDoc = doc(4, 3, 14, 18, w, bd) + lines(7, 9, 8, b, 3, 3);

export const P6_ICONS = {
  // Project
  activities: bar(3, 9, 18),
  activities2: bar(3, 11, 15) + C(18, 6.5, 3.2, o, od) + L('M18 3.5v-1M21 6.5h1', o, 1.4),
  wbs: R(3, 3, 11, 10, b, bd, 1.5) + R(10, 11, 11, 10, bd, '#123F85', 1.5),
  assignments: person(8.5, 6, b, bd) + bar(8, 16, 14),
  refdocs: doc(4, 2, 16, 20, bl, bd) + lines(8, 10, 8, bd, 4, 3),
  expenses: R(4, 2, 16, 20, nl, n, 2) + R(6.5, 4.5, 11, 4.5, g, gd, .6) + [0, 1, 2].flatMap((i?: any) => [0, 1, 2].map((j?: any) => R(6.5 + i * 4, 11 + j * 3.4, 3, 2.2, i === 2 ? o : w, n, .4))).join(''),
  thresholds: gauge,
  issues: C(12, 12, 9.5, w, r) + C(12, 12, 7, rl) + L('M12 7v6.5M12 17v.01', r, 2.6),
  risks: P('M4 12l8-5 8 5-8 5z', w, rd) + P('M4 12v6l8 4v-5zM12 22l8-4v-6l-8 5z', r, rd) + C(12, 12, 1.2, r) + C(8, 16.5, .9, w) + C(16, 16.5, .9, w) + P('M9 3.5h6L12 7z', o, od),
  'baseline-assign': L('M12 3v5M5 13V8.5h14V13', k, 1.2) + R(9, 2.5, 6, 4, y, yd, .7) + R(2.5, 12, 6, 4, y, yd, .7) + R(14, 12, 6, 4, y, yd, .7) + cursor,
  baselines: R(8, 3, 8, 5, y, yd, 1) + L('M12 8v12M6 13h12M6 18h12', k, 1.5) + R(3, 11, 5, 4, b, bd, .7) + R(16, 16, 5, 4, b, bd, .7),
  'default-project': folder(2, 6, 18, 15, bl, bd) + L('M18 2v9', k, 1.5) + P('M18 2.5h5l-1.6 2.2 1.6 2.3h-5z', r, rd),
  // Assign
  'assign-resource': person(10, 7, bd, '#123F85') + cursor,
  'assign-by-role': people(nl, n, b, bd) + cursor,
  'assign-role': person(10, 7, nl, n) + cursor,
  'assign-code': bar(2, 4, 16) + tag(5, 11) + cursor,
  'assign-pred': L('M4 3v6h5', k, 1.6) + P('M8 6l4 3-4 3z', k) + bar(3, 12, 14) + cursor,
  'assign-succ': bar(2, 3, 14) + L('M16 9v7h-5', k, 1.6) + P('M12 13l-4 3 4 3z', k) + cursor,
  steps: R(3, 3, 15, 18, yl, od, 1.5) + L('M6 8l1.2 1.2L9.5 7M6 13l1.2 1.2L9.5 12', g, 1.5) + lines(11.5, 8, 4, od, 2, 5) + pencil(12, 22),
  // Edit
  add: P('M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z', b, bd),
  delete: P('M3 6.5L6.5 3 12 8.5 17.5 3 21 6.5 15.5 12l5.5 5.5-3.5 3.5L12 15.5 6.5 21 3 17.5 8.5 12z', r, rd),
  cut: L('M8 16L18 2M16 16L6 2', n, 1.8) + C(7, 18, 3.4, w, b) + C(17, 18, 3.4, w, b),
  copy: doc(3, 2, 12, 15, bl, bd) + doc(9, 7, 12, 15, w, bd) + lines(11.5, 14, 7, b, 2, 3),
  paste: clipboard + doc(9, 9, 12, 13, w, bd) + lines(11.5, 16, 7, b, 2, 2.6),
  dissolve: twoBars() + L('M13 7h3v8', k, 1.4) + cross(7.5, 17.5),
  link: bar(2, 3, 11) + bar(11, 15, 11) + L('M13 6h4v9', k, 1.6) + P('M14.5 13l2.5 3 2.5-3z', k),
  unlink: bar(2, 3, 11) + bar(11, 15, 11) + L('M13 6h4v3', k, 1.6) + cross(7, 16.5),
  undo: P('M9 3L3 9l6 6v-4h6a3.5 3.5 0 0 1 0 7h-3v3h3a6.5 6.5 0 0 0 0-13H9z', b, bd),
  action: P('M13.5 2L5.5 13h6L9.5 22 18.5 11h-6z', y, yd),
  'fill-down': lines(3, 5, 12, k, 3, 5) + arrowD(19, 3, 18, b, bd),
  'select-all': R(3, 3, 18, 18, bl, bd, 1.5) + L('M3 9h18M3 15h18', bd, 1) + tick(17.5, 17.5, b, bd),
  spell: L('M3 11l2.5-7L8 11M3.9 8.8h3.2M10 11V4h2.5a1.7 1.7 0 0 1 0 3.5H10h3a1.8 1.8 0 0 1 0 3.5zM21 5a3 3 0 0 0-5 2.5A3 3 0 0 0 21 10', bd, 1.4) + L('M6 16l5 5L21 13', g, 2.6),
  'doc-private': table(2, 5, 15, 15, b, bd) + R(14, 13, 9, 8, y, yd, 1.5) + L('M16 13v-2a2.5 2.5 0 0 1 5 0v2', yd, 1.5),
  'doc-public': doc(3, 3, 15, 19, w, bd) + lines(6, 11, 9, b, 3, 3) + arrowR(12, 6, 11, o, od),
  discussion: person(8, 8, o, od) + P('M12 3h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-5l-3 3v-3h-1a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', bl, bd),
  send: envelope() + arrowR(13, 18, 10, g, gd),
  'monitor-selected': gauge + tick(17.5, 17.5),
  // Layout
  'layout-new': doc(3, 2, 14, 18, yl, od) + plus(),
  'layout-open': doc(8, 2, 13, 14, w, bd) + folderOpen,
  'layout-save': win(3, 4, 18, 14, b, bd) + R(11, 11, 11, 11, b, bd, 1.5) + R(13.5, 11, 5.5, 4, w, bd, .4) + R(13.5, 17, 6, 5, w, bd, .4),
  'layout-saveas': R(3, 3, 16, 16, b, bd, 1.5) + R(6.5, 3, 7, 5, w, bd, .4) + R(6, 12, 9, 7, w, bd, .4) + pencil(12, 22),
  bars: R(3, 4, 18, 4, bd, null, 1.5) + R(3, 10, 11, 4, y, yd, 1.5) + R(3, 16, 15, 4, g, gd, 1.5),
  columns: R(3, 3, 18, 18, w, bd, 1.5) + R(3, 3, 6, 18, bl, bd, 1.5) + R(9, 3, 6, 18, w, bd, 0) + R(15, 3, 6, 18, bl, bd, 1.5),
  timescale: win(2, 5, 20, 14, b, bd) + L('M5 12v3M9 12v2M13 12v3M17 12v2', bd, 1.2) + R(4, 15.5, 16, 2, y, yd, .5),
  filter: P('M3 4h18l-7 8.5V20l-4-2v-5.5z', b, bd),
  clearf: P('M3 4h18l-7 8.5V20l-4-2v-5.5z', b, bd) + P('M15 15l6 6M21 15l-6 6', null, r, 2),
  group: win() + R(3, 8, 18, 3.4, y, yd, 0) + lines(7, 14, 11, bd, 2, 3),
  'line-numbers': L('M9 4L7 20M17 4l-2 16M4.5 9h16M3.5 15h16', b, 2),
  'table-font': table(2, 3, 16, 15, g, gd) + P('M16 22l3.5-9h1l3.5 9h-2.2l-.7-2h-2.3l-.7 2zm3.4-3.6h1.3l-.6-2z', bd),
  'user-prefs': person(8, 7, r, rd) + L('M15 5h7M15 11h7M15 17h7', n, 1.5) + C(18, 5, 1.7, w, bd) + C(20, 11, 1.7, w, bd) + C(17, 17, 1.7, w, bd),
  // Enterprise
  projects: folder(2, 5, 20, 15, bl, bd),
  resources: person(12, 7, bd, '#123F85'),
  reports: doc(4, 2, 16, 20, w, bd) + lines(7, 10, 10, b, 2, 3) + hist(7, 21, g, gd, [2.5, 3.5, 2]),
  tracking: win() + L('M5 18l4-4 3 2 6-6', r, 1.6) + hist(6, 19, bl, null, [2, 4, 3]),
  eps: P('M12 3l10 16H2z', y, yd) + L('M8.2 10.5h7.6M5.4 15h13.2', yd, 1.2),
  portfolios: briefcase,
  roles: person(12, 7, nl, n),
  obs: R(3, 3, 18, 9, b, bd, 1.5) + person(12, 8, w, n),
  // Print
  print: printer(),
  'print-preview': printer() + mag(16.5, 16, 4.5),
  'page-setup': doc(3, 3, 14, 18, yl, od) + lines(6, 11, 7, od, 3, 3) + L('M21 4v16M19.5 5.5L21 4l1.5 1.5M19.5 18.5L21 20l1.5-1.5', bd, 1.4),
  'print-setup': printer() + gear(),
  // Action
  import: tray() + arrowD(12, 2, 13, b, bd),
  export: tray() + arrowU(12, 2, 13, b, bd),
  'send-project': win(2, 3, 16, 13, b, bd) + envelope(10, 13, 13, 9),
  'check-in': R(3, 13, 18, 8, nl, n, 1.5) + P('M3 13l3-3h12l3 3', w, n) + arrowD(12, 1, 13, g, gd),
  'check-out': R(3, 13, 18, 8, nl, n, 1.5) + P('M3 13l3-3h12l3 3', w, n) + arrowU(12, 1, 13, r, rd),
  'portfolio-select': briefcase + cursor,
  offline: P('M6 19a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 17 9a5 5 0 0 1 1 10z', rl, r) + L('M4 4l16 16', r, 2.4),
  // Administrator
  users: person(12, 7, b, bd) + R(5, 19.5, 14, 2, n, null, .8),
  security: P('M8.5 2.5a5 5 0 0 0-4.6 7L2 17h3l.8 2.4h2.4l1-3.2 2.3-5A5 5 0 0 0 8.5 2.5z', y, yd) + C(8, 7, 1.5, w, yd) + person(17, 11, b, bd),
  'admin-prefs': globe(12, 12, 9.5) + person(17, 13, o, od),
  'admin-categories': globe(10, 10, 8) + tag(11, 11),
  currency: R(2, 6, 17, 9, gl, gd, 1.5) + R(5, 10, 17, 9, g, gd, 1.5) + C(13.5, 14.5, 2.6, gl, gd),
  'fin-periods': cal(2, 4, 16, 16, o, od) + coin(17, 17, 5.5),
  // Bottom Layout
  details: doc(3, 2, 14, 19, w, bd) + lines(6, 9, 8, b, 3, 3) + mag(15, 15, 4.8),
  'act-sheet': table(3, 4, 18, 16, g, gd),
  'act-profile': L('M3 3v18h18', k, 1.5) + hist(6, 20, g, gd, [6, 13, 9]),
  'res-sheet': table(2, 3, 17, 15, b, bd) + person(17, 13, o, od),
  'res-profile': hist(2, 21, r, rd, [10, 16, 12]) + person(17, 9, b, bd),
  'trace-logic': bar(2, 3, 14, nl, n) + L('M9 9v6h5', k, 1.5) + P('M13 12.5l4 2.5-4 2.5z', r) + bar(10, 16, 12, rl, r),
  'no-bottom': win(3, 3, 18, 18, b, bd) + hideArrow(12, 12) + R(5, 15, 14, 4, nl, n, .5),
  // Dictionaries
  'code-resource': people() + tag(11, 11),
  'code-project': folder(2, 3, 17, 14, bl, bd) + tag(11, 11),
  'code-activity': bar(2, 4, 18) + tag(11, 11),
  'code-role': person(9, 7, nl, n) + tag(11, 11),
  'code-assign': person(9, 6, b, bd) + bar(2, 15, 10) + tag(11, 11),
  udf: R(4, 3, 16, 5, r, rd, 2.5) + R(4, 9.5, 16, 5, y, yd, 2.5) + R(4, 16, 16, 5, g, gd, 2.5),
  'stored-image': R(2, 3, 20, 18, bl, p, 1.5) + C(8, 8.5, 2.2, y, yd) + P('M3 19l6-7 4 4 3-3 5 6z', g, gd),
  calendar: cal(),
  shifts: cal(2, 4, 16, 16) + person(17, 13, o, od),
  'step-templates': R(3, 3, 14, 18, yl, od, 1.5) + lines(6, 8, 8, od, 3, 3.6) + plus(),
  'cost-accounts': bag,
  funding: P('M12 2.5L2.5 8v2h19V8z', nl, n) + R(5, 11, 2.6, 7, w, n, .4) + R(10.7, 11, 2.6, 7, w, n, .4) + R(16.4, 11, 2.6, 7, w, n, .4) + R(3, 18.5, 18, 2.5, nl, n, .5) + C(12, 7.2, 1.6, y, yd),
  curves: L('M3 3v18h18', k, 1.5) + L('M5 19c6 0 5-13 8-13s3 10 8 13', b, 2),
  // Display
  'zoom-in': mag() + L('M7 10h6M10 7v6', bd, 1.8),
  'zoom-out': mag() + L('M7 10h6', bd, 1.8),
  'zoom-fit': mag() + R(7, 7.5, 6, 5, w, bd, .6),
  'tabs-h': R(3, 3, 18, 8.5, bl, bd, 1.5) + R(3, 12.5, 18, 8.5, w, bd, 1.5),
  'tabs-merge': P('M12 2l4 4h-2.5v4.5H18V8l4 4-4 4v-2.5h-4.5V18H16l-4 4-4-4h2.5v-4.5H6V16l-4-4 4-4v2.5h4.5V6H8z', bl, bd),
  'tabs-v': R(3, 3, 8.5, 18, bl, bd, 1.5) + R(12.5, 3, 8.5, 18, w, bd, 1.5),
  hints: P('M3 4h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 5v-5H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', y, yd) + lines(6, 8, 12, yd, 2, 3.4),
  expand: R(2, 3, 8, 8, w, k, 1) + L('M4 7h4M6 5v4', k, 1.5) + L('M11 7h3v10h2', n, 1.3) + R(14, 13, 8, 8, w, k, 1) + L('M16 17h4M18 15v4', k, 1.5),
  collapse: R(2, 3, 8, 8, w, k, 1) + L('M4 7h4', k, 1.5) + L('M11 7h3v10h3', n, 1.3) + R(16, 14, 6, 6, w, k, 1) + L('M17.5 17h3', k, 1.4),
  'collapse-to': R(2, 3, 8, 8, w, k, 1) + L('M4 7h4', k, 1.5) + L('M11 7h3v9', n, 1.3) + plus(16, 17, g, gd),
  attach: L('M19.5 11.5l-8 8a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-8.8 8.8a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8', bd, 2),
  help: C(12, 12, 9.5, y, bd) + L('M9 9.5a3 3 0 1 1 4.4 2.6c-.9.5-1.4 1.1-1.4 2M12 17.4v.01', bd, 2.2),
  'whats-new': P('M3 10v4l3 .5 12 5V4.5l-12 5z', t, td) + P('M6 14.5l1.5 5.5h3L9 15.7', bl, td) + L('M21 9.5v5', td, 1.8),
  'help-online': globe() + C(12, 12, 5.5, y, bd) + L('M10.4 10.6a1.7 1.7 0 1 1 2.5 1.5c-.5.3-.9.6-.9 1.1M12 15.3v.01', bd, 1.5),
  // Find
  find: R(3, 8, 8, 12, n, k, 3) + R(13, 8, 8, 12, n, k, 3) + R(5, 3, 4, 6, k, null, 1) + R(15, 3, 4, 6, k, null, 1) + R(10.5, 10, 3, 4, k, null, .5) + C(7, 17, 2, bl) + C(17, 17, 2, bl),
  'find-next': R(2, 6, 7, 11, n, k, 3) + R(10, 6, 7, 11, n, k, 3) + R(3.5, 2.5, 4, 4.5, k, null, 1) + R(11.5, 2.5, 4, 4.5, k, null, 1) + C(5.5, 14, 1.7, bl) + C(13.5, 14, 1.7, bl) + arrowR(12, 19, 11, b, bd),
  replace: L('M3 9.5c0-4 5-4 5 0V11c-2-1.5-5-1-5 .5S7 13 8 10.5M11 3v8c0 1.2 1 1.5 2 1.5s2.5-.7 2.5-3-1.4-3-2.5-3-2 .8-2 1.5', bd, 1.5) + L('M4 15v3a2 2 0 0 0 2 2h5', k, 1.5) + P('M10 17.5l3.5 2.5-3.5 2.5z', k) + L('M15 15.5l3.5 5M18.5 15.5l-3.5 5M21 15.5l-1 5', r, 1.5),
  // Publish
  'web-site': globe(),
  'pub-activity': doc(5, 2, 14, 18, w, n) + bar(3, 9, 18) + L('M6 17h12', n, 1.4),
  'pub-tracking': doc(5, 2, 15, 20, w, bd) + hist(3, 21, bd, null, [5, 9, 7]),
  // Reports
  'report-run': reportDoc + P('M14 12l8 5-8 5z', g, gd),
  'report-batch-run': doc(7, 2, 13, 15, w, n) + doc(3, 5, 14, 17, w, bd) + lines(6, 11, 8, b, 2, 3) + P('M14 13l8 5-8 5z', g, gd),
  'report-modify': reportDoc + pencil(),
  'report-import': reportDoc + arrowD(18, 10, 13, g, gd),
  'report-export': reportDoc + arrowU(18, 10, 13, r, rd),
  'report-wizard': reportDoc + P('M18 11l1.3 3.2 3.2 1.3-3.2 1.3L18 20l-1.3-3.2-3.2-1.3 3.2-1.3z', y, yd),
  checker: folder(2, 5, 19, 15, bl, bd) + tick(),
  'report-groups': R(3, 3, 11, 13, bl, bd, 1) + R(7, 6, 11, 13, w, bd, 1) + lines(9, 10, 7, b, 2, 3) + R(11, 17, 11, 4.5, b, bd, 1),
  'report-batch': doc(8, 2, 13, 15, w, n) + doc(5, 4.5, 13, 15, w, n) + doc(2, 7, 13, 15, w, bd) + lines(5, 13, 7, b, 3, 2.6),
  // Standard
  'project-new': folder(2, 4, 19, 15, bl, bd) + plus(),
  'project-open': folderOpen,
  'close-all': folder(2, 5, 19, 15, bl, bd) + cross(),
  commit: floppy(),
  refresh: L('M4 12a8 8 0 0 1 13.7-5.6', bd, 2.4) + P('M20.5 2.5l-.2 7-7-.2z', b, bd) + L('M20 12a8 8 0 0 1-13.7 5.6', bd, 2.4) + P('M3.5 21.5l.2-7 7 .2z', b, bd),
  // Tools
  timescaled: win(2, 3, 20, 18, t, td) + R(4, 9, 7, 2.6, g, null, 1) + R(11, 12.5, 7, 2.6, o, null, 1) + R(7, 16, 10, 2.6, r, null, 1) + L('M11 10.5h2v2', k, .9),
  schedule: clock() + P('M14 13l8 4.5-8 4.5z', g, gd),
  level: hist(2, 21, b, bd, [6, 8, 7]) + L('M2 11.5h13', r, 1.4) + bar(11, 3, 11),
  spotlight: C(16, 7, 5, yl, yd) + P('M12.5 10.5L3 21h11l3.5-9z', yl) + bar(3, 15, 11, b, bd),
  'progress-line': L('M9 2v20', n, 1.2) + L('M9 2l6 5-8 5 9 5-7 5', r, 2),
  'update-progress': bar(2, 3, 13, b, bd) + R(2, 3, 8, 6, g, null, 2) + win(9, 11, 13, 11, b, bd) + arrowD(15.5, 14, 7, g, gd),
  'global-change': globe() + L('M4.5 19.5l15-15', y, 2),
  'apply-actuals': win(2, 3, 18, 15, b, bd) + arrowD(11, 8, 9, y, yd) + bar(5, 17, 15),
  'top-down': doc(2, 2, 13, 14, yl, od) + arrowD(9, 7, 7, o, od) + R(4, 17, 16, 5, b, bd, 1.5) + L('M9.5 17v5M15 17v5', w, 1),
  reorganize: win() + R(3, 8, 7, 12, bl, bd, 0) + lines(12, 11, 7, bd, 3, 3),
  summarize: folder(2, 5, 20, 15, bl, bd) + L('M16 10h-6l3.5 3.5L10 17h6', k, 1.8),
  'job-services': doc(3, 2, 13, 16, bl, bd) + lines(6, 9, 7, bd, 2, 3) + gear(17, 17, r),
  'period-closeout': cal(2, 3, 18, 15, o, od) + R(11, 11, 11, 11, b, bd, 1.5) + R(13.5, 11, 5.5, 4, w, bd, .4) + R(13.5, 17, 6, 5, w, bd, .4),
  monitor: R(9, 2, 6, 7, r, rd, 1.5) + L('M12 9v3.5M6 15.5V12.5h12v3', k, 1.2) + R(2.5, 15, 7, 6, b, bd, 1) + R(14.5, 15, 7, 6, b, bd, 1),
  integrity: folder(2, 5, 19, 15, nl, n) + L('M10 13l3 3.5 6-9', g, 2.8),
  'recalc-costs': R(2, 3, 16, 17, nl, n, 2) + R(4.5, 5.5, 11, 3.5, g, gd, .5) + lines(5, 12, 10, n, 3, 3) + coin(17, 17, 5.5),
  'issue-nav': R(3, 3, 16, 18, yl, yd, 1.5) + lines(6, 8, 10, yd, 3, 3) + warn(),
  timesheets: table(3, 3, 18, 15, nl, n) + clock(17, 17, 5),
  // Top Layout
  table: table(),
  gantt: win() + R(5, 10, 8, 2.6, b, null, 1) + R(9, 13.2, 9, 2.6, g, null, 1) + R(7, 16.4, 6, 2.6, r, null, 1),
  network: L('M9 6.5h3.5V17H15M12.5 12H15', k, 1.3) + R(2, 3.5, 7, 6, bl, bd, 1.5) + R(15, 9, 7, 6, bl, bd, 1.5) + R(15, 15, 7, 6, gl, gd, 1.5),
  'rel-lines': bar(2, 3, 11) + bar(11, 15, 11) + L('M13 6h4v9', k, 1.8),
  'chart-view': org(),
  'hide-left': R(3, 3, 18, 18, w, k, 1) + R(11, 3, 10, 18, nl, k, 1) + P('M4 12l5-4v8z', y, yd),
  'hide-top': R(3, 3, 18, 18, w, k, 1) + R(3, 12, 18, 9, nl, k, 1) + hideArrow(12, 7),
  arrange: org(nl, n),
  align: L('M6 7.5V19h3M6 13h3M6 19h3', k, 1.3) + R(3, 2.5, 6, 5, b, bd, .8) + R(10, 10.5, 9, 5, nl, n, .8) + R(10, 16.5, 9, 5, nl, n, .8),
  'box-template': R(3, 4, 18, 16, bl, bd, 2) + L('M3 10h18M12 10v10', bd, 1.2),
  // Move
  'move-up': arrowU(12, 3, 18, b, bd),
  'move-down': arrowD(12, 3, 18, b, bd),
  'move-left': arrowL(3, 12, 18, b, bd),
  'move-right': arrowR(3, 12, 18, b, bd),
  // Activity Critical Path
  'cp-res-back': person(9, 6, o, od) + bar(8, 15, 14, r, rd) + P('M9 15.5L4 18l5 2.5z', k),
  'cp-inc': bar(2, 5, 19, r, rd) + bar(2, 12, 13) + plus(18, 18, r, rd),
  'cp-count': R(3, 3, 18, 18, w, n, 2) + L('M9.5 8l2.5-2v12M9 18h6', bd, 2),
  'cp-dec': bar(2, 5, 19, r, rd) + bar(2, 12, 13) + minus(18, 18),
  'cp-select': bar(2, 5, 19, r, rd) + bar(2, 12, 13) + tick(18, 18),
  'cp-group': win() + person(9, 11, o, od) + lines(15, 11, 4, bd, 3, 3),
  'cp-back': bar(4, 4, 18, r, rd) + L('M21 16H6', k, 1.8) + P('M8 12l-5 4 5 4z', k),
  'cp-forward': bar(2, 4, 18, r, rd) + L('M3 16h15', k, 1.8) + P('M16 12l5 4-5 4z', k),
  'cp-both': bar(2, 4, 20, r, rd) + L('M6 16h12', k, 1.8) + P('M7 12l-5 4 5 4zM17 12l5 4-5 4z', k),
  // Check Schedule
  'sc-settings': clock(10, 10, 8) + tick(),
  'sc-rel-types': R(2.5, 4, 19, 16, g, gd, 2) + L('M6 16V8h4M6 12h3M18 9c-1-1.5-4.5-1.5-4.5.8s4.7 1.8 4.7 4.2-3.7 2.2-5 .6', w, 1.8),
  'sc-logic': bar(6, 9, 12) + L('M2 12h4M18 12h4M2 8v8M22 8v8', k, 1.8),
  'sc-neg-lags': bar(2, 3, 12, y, yd) + bar(8, 15, 14) + L('M13 11.5H9', r, 2.2),
  'sc-pos-lags': bar(2, 3, 11) + bar(10, 15, 12) + L('M11 12h3M12.5 10.5v3', g, 2),
  'sc-long-lags': bar(2, 3, 7) + bar(16, 15, 6) + L('M9 6h7v9', o, 1.6) + L('M9 12h4', o, 1.6),
  'sc-hard': L('M1.5 12h6M18 12h4.5', r, 2.2) + P('M6 8.5v7L9.5 12zM18 8.5v7L14.5 12z', r, rd) + R(9, 7, 6, 10, g, gd, 2),
  'sc-soft': L('M2.5 12h5M18 12h3.5', k, 1.6) + P('M6.5 9.5v5L9.5 12zM17.5 9.5v5L14.5 12z', k) + R(9, 8, 6, 8, g, gd, 2),
  'sc-large-float': bar(2, 3, 8) + L('M10 6h10', y, 1.6) + L('M20 3v6', k, 1.6) + bar(12, 15, 10),
  'sc-neg-float': bar(8, 3, 14) + L('M8 6H2', r, 2) + L('M2 3v6', r, 1.8) + bar(2, 15, 13, y, yd) + minus(19, 18),
  'sc-large-dur': bar(2, 9, 20) + L('M2 4.5h20M2 3v3M22 3v3M2 19.5h20M2 18v3M22 18v3', k, 1.4),
  'sc-inv-before': L('M12 2v20', r, 1.6) + bar(2, 9, 20) + P('M2 15l5 3-5 3z', k),
  'sc-inv-after': L('M5 2v20', k, 1.6) + bar(8, 9, 14, b, bd) + R(8, 9, 7, 6, g, null, 2) + P('M22 18l-5 3v-6z', r),
  'sc-res-cost': coin(12, 12, 9.5),
  'sc-late': L('M5 2v20', bd, 1.6) + bar(9, 3, 13, b, bd) + bar(9, 11, 13) + arrowR(9, 19.5, 13, b, bd),
  'sc-no-baseline': L('M4 2v20', bd, 1.6) + R(7, 4, 15, 6, rl, r, 2) + L('M12 3.5l4 7M16 3.5l-4 7', r, 1.3) + bar(7, 13, 15),
  'sc-oos': bar(2, 3, 9) + L('M11 6h3v3', k, 1.2) + bar(2, 15, 9, y, yd) + cross(),
  // coloured twins of the stroke glyphs of shell/glyphs.jsx that have no P6 command (owner 2026-11-04: one colour standard for every icon)
  'g-peaks': P('M2 20l5-14 4 8 3-6 8 12z', bl, bd) + L('M2 20h20', n, 1.4),
  'g-trend': L('M3 3v18h18', n, 1.4) + L('M6 16l4-5 3 3 6-7', r, 2) + P('M16 6.5h4v4z', r, rd),
  'g-dollar': C(12, 12, 9.5, y, yd) + L('M15 8.5c-.8-1-2-1.5-3-1.5-1.7 0-3 .9-3 2.3 0 3.2 6 1.6 6 4.7 0 1.4-1.3 2.5-3 2.5-1.2 0-2.4-.5-3.2-1.5M12 5.5v13', yd, 1.6),
  'g-spark': P('M11 2l2.2 6L19 10l-5.8 2L11 18l-2.2-6L3 10l5.8-2z', p, pd) + P('M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z', y, yd),
  'g-play': C(12, 12, 9.5, g, gd) + P('M10 7.5l6 4.5-6 4.5z', w),
  'g-pause': C(12, 12, 9.5, o, od) + L('M9.5 8v8M14.5 8v8', w, 2.4),
  'g-flag': L('M5 21V3', n, 1.8) + P('M5 4h13l-3 4.5 3 4.5H5z', r, rd),
  'g-clock': clock(12, 12, 9),
  'g-bell': P('M6 9a6 6 0 0 1 12 0c0 6.5 3 8.5 3 8.5H3s3-2 3-8.5z', y, yd) + C(12, 20, 2, o, od),
  'g-eye': P('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', w, bd) + C(12, 12, 3.6, b, bd) + C(12, 12, 1.4, '#123F85'),
  'g-key': C(7.5, 15.5, 4.5, y, yd) + C(7.5, 15.5, 1.5, w, yd) + L('M10.8 12.2L20 3M16.5 6.5l2.5 2.5M14.5 8.5l2 2', yd, 2),
  'g-lock': R(5, 11, 14, 10, y, yd, 2) + L('M8 11V8a4 4 0 0 1 8 0v3', n, 1.8) + C(12, 16, 1.5, yd),
  'g-shield': P('M12 2l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5z', b, bd) + L('M8.5 12l2.5 2.5 4.5-5', w, 2),
  'g-history': C(12, 12, 9, w, bd) + L('M12 7v5l3 2', r, 1.8) + P('M2 4v5h5z', b, bd),
  'g-info': C(12, 12, 9.5, b, bd) + L('M12 11v6M12 7.5v.01', w, 2.2),
  'g-alert': P('M12 3l10 18H2z', y, yd) + L('M12 10v5M12 18h.01', '#7A4B00', 2),
  'g-tag': P('M3 4a1 1 0 0 1 1-1h7l10 10a1 1 0 0 1 0 1.4l-6.6 6.6a1 1 0 0 1-1.4 0L3 11z', y, yd) + C(7.5, 7.5, 1.8, w, yd),
  'g-note': P('M5 4h14v11l-5 5H5z', yl, yd) + P('M14 20v-5h5z', y, yd) + lines(8, 9, 8, yd, 2, 3.5),
  'g-sliders': L('M4 7h16M4 17h16', n, 1.6) + C(15, 7, 2.6, b, bd) + C(9, 17, 2.6, o, od),
  'g-route': L('M6 7v10M18 11c0 4-9 3-12 6', n, 1.6) + C(6, 5, 2.4, g, gd) + C(6, 19, 2.4, r, rd) + C(18, 9, 2.4, b, bd),
  'g-display': R(3, 4, 18, 12, bl, bd, 2) + L('M8 20h8M12 16v4', n, 1.8),
  'g-term': R(2, 4, 20, 16, '#334155', '#1E293B', 2) + L('M6 9l3 3-3 3M12 15h6', gl, 1.8),
  'g-layers': P('M12 3l10 5-10 5L2 8z', b, bd) + P('M2 12.5l10 5 10-5', null, bd) + P('M2 16.5l10 5 10-5', null, g),
  'g-share': L('M8.6 10.7l6.8-3.4M8.6 13.3l6.8 3.4', n, 1.6) + C(6, 12, 3, b, bd) + C(18, 6, 3, g, gd) + C(18, 18, 3, o, od),
  'g-pin': P('M9 3h6l-1 6 4 4H6l4-4z', r, rd) + L('M12 13v8', n, 1.8),
  'g-dl': arrowD(12, 3, 12) + tray(),
  'g-redo': P('M20 9l-5-5v3H10a6 6 0 0 0 0 12h4v-3h-4a3 3 0 0 1 0-6h5v3z', b, bd),
  'g-predin': arrowR(2, 12, 11, g, gd) + R(14, 8, 8, 8, b, bd, 2),
  'g-succout': R(2, 8, 8, 8, b, bd, 2) + arrowR(11, 12, 11, g, gd),
  'g-restore': R(3, 7, 14, 14, w, bd) + R(3, 7, 14, 3.5, b, bd) + L('M8 4h12v12', bd, 1.4),
  'g-sort': arrowU(8, 3, 17, b, bd) + arrowD(16, 4, 17, o, od),
  // PM-025 / M11: new hand-drawn icons for P6 menu items where ribbon had none
  'add-curtain': win(2, 4, 20, 16, b, bd) + R(9, 8, 6, 12, yl, yd) + plus(17.5, 17.5, g, gd),
  'curtains': win(2, 4, 20, 16, b, bd) + R(6, 8, 4, 12, yl, yd) + R(14, 8, 4, 12, yl, yd),
  'text-attach': doc(3, 2, 14, 18, w, bd) + L('M6 7h8M6 11h8M6 15h5', bd, 1.4) + L('M19 12l-4 4a2.5 2.5 0 0 1-3.5-3.5l4.5-4.5a1.5 1.5 0 0 1 2.1 2.1l-4.5 4.5', n, 1.4),
  'ext-apps': win(2, 4, 16, 16, b, bd) + P('M13 3h8v8h-2.5V7.2l-6.8 6.8-1.7-1.7 6.8-6.8H13z', g, gd),
  'sched-compare': win(2, 4, 9, 14, b, bd) + win(13, 4, 9, 14, o, od) + L('M7 19h10', k, 1.4) + P('M15 17l3 2-3 2zM9 17l-3 2 3 2z', k),
  'reset-toolbars': R(2, 6, 20, 12, nl, n, 1.5) + R(4, 9, 3, 6, b, bd, .5) + R(9, 9, 3, 6, g, gd, .5) + L('M19 12a4 4 0 1 1-1.2-2.8', r, 1.6) + P('M18 6.5v3h3z', r, rd),
  'lock-toolbars': R(2, 6, 16, 12, nl, n, 1.5) + R(4, 9, 3, 6, b, bd, .5) + R(9, 9, 3, 6, g, gd, .5) + R(14, 12, 8, 8, y, yd, 1.5) + L('M16 12V9.5a2 2 0 0 1 4 0V12', n, 1.5),
};

export const NEW_P6_ICON_IDS = ['add-curtain', 'curtains', 'text-attach', 'ext-apps', 'sched-compare', 'reset-toolbars', 'lock-toolbars'];

// spec key -> the icon of the first P6 command doing that job, so a command looks the same on every toolbar
const BY_SPEC = new Map<any, any>();
for (const [, , , rows] of P6_BARS) for (const row of rows) if (row[2] && !BY_SPEC.has(twinOf(row[2]))) BY_SPEC.set(twinOf(row[2]), 'p6:' + row[3]);
export const p6IconOf = (it?: any) => (String(it.icon).startsWith('p6:') ? it.icon : BY_SPEC.get(twinOf(it.spec || it.key)));
