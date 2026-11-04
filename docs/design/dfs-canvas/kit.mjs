// DFS canvas kit: reuses the Dashboard canvas kit (page shell, real chrome, markers, notes, sample Riverside data) by import and adds
// (1) a board writer with extra in-window state groups (section tabs, style chips) and (2) a style-aware chart kit: every mark carries a
// class and reads CSS variables of its .sty wrapper (data-s = A1..B6, data-k = skin, data-t = light/dark), the way DFS-021 asks
// Chart.jsx to read tokens. Design source, not part of the app.
export * from '../dash-canvas/kit.mjs';
import { page, WEEKS, SD } from '../dash-canvas/kit.mjs';

// ---------------------------------------------------------------- the 12 uiux styles (E:/dev/yravgUIUX, docs/roadmap/template-groups.md)
export const STYLES = [
  ['A1', 'Own', 'own', '<name>.tsx', 'radius 18 · dashed grid 2/4 · mono ticks 10 · lines 2 round · number 32/650'],
  ['A2', 'Ledger', 'ledger', '.t2.tsx', '13 px · tabular · 1 px lines · radius 4/6 · toolbar with count and kbd'],
  ['A3', 'Editorial', 'editorial', '.t3.tsx', 'serif numerals 56 · hairlines · 2 px top rule · margin index'],
  ['A4', 'Console', 'console', '.t4.tsx', 'mono 12 · // labels · ● ▲ ✕ glyphs · radius 3 · command line'],
  ['A5', 'Tactile', 'tactile', '.t5.tsx', 'radius 24 · soft shadow · pills · inset wells · lines 3'],
  ['A6', 'Poster', 'poster', '.t10.tsx', '2 px ink frame · offset shadow 4/4 · accent band · number 64/800'],
  ['B1', 'affectUI', 'affect', '.t1.tsx', 'radius 10 · hairline shadow · 13 px Inter · title 15/500 · value 24/500'],
  ['B2', 'Ledger', 'ledger', '.t6.tsx', 'affectUI layout · 13/20 · bar with kbd · value 24/600'],
  ['B3', 'Editorial', 'editorial', '.t7.tsx', 'affectUI layout · serif amount 48 · italic underlined delta · margin list'],
  ['B4', 'Console', 'console', '.t8.tsx', 'affectUI layout · mono 12/18 · status dot · UPPERCASE path · input'],
  ['B5', 'Tactile', 'tactile', '.t9.tsx', 'affectUI layout · radius 24 · plot well radius 16 · value 32/700'],
  ['B6', 'Poster', 'poster', '.t11.tsx', 'affectUI layout · title on accent band · amount 56/800 · 2 px ink grid'],
];
export const SKINS = [['sol', 'Solvarium', '#0A7473'], ['buds', 'buds', '#0E7A47'], ['tide', 'tide', '#0A3B22'], ['neutral', 'neutral', '#0A0A0A'], ['blu', 'blu', '#0B75B0']];

// ---------------------------------------------------------------- board writer (header views + in-window groups)
export const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
export const STORIES = [], BOARDS = [];
/** buttons of an in-window group g: items [[id, label, extra?]] */
export const seg = (g, items, cls = 'segc', label = g) => `<div class="${cls}" role="group" aria-label="${label}">${items.map(([id, l, x = '']) => `<button type="button" aria-pressed="{{on_${g}_${id}}}" onClick="{{set_${g}_${id}}}">${x}${l}</button>`).join('')}</div>`;
/** content shown when group g is on id */
export const when = (g, id, html, first = false) => `<sc-if value="{{on_${g}_${id}}}" hint-placeholder-val="{{ ${first ? 'true' : 'false'} }}">${html}</sc-if>`;
/** the bound value of group g, for an attribute (data-s="${val('s')}") */
export const val = (g) => `{{g_${g}}}`;
export const aside = ({ must, motion, stories, where }) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${stories.map(([id, st, tx, today, miss]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">DFS</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${tx}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${today} · <b>Missing:</b> ${miss}</span>` : today ? `<span class="today">Where today: ${today}</span>` : ''}</div>`).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const TIER = { MVP: 'MVP', LATER: 'LATER · MILESTONE 5', MIX: 'MVP + LATER' };
const header = (code, tier, name, ext, lives, views) => `<div class="hd"><div class="hdt"><span class="ey"><span class="tier${tier === 'LATER' ? ' later' : ''}">${TIER[tier]}</span>${code} · DASHBOARD FORMAT &amp; STYLES (DFS)</span><h1 class="ttl">${name}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext">Lives in: ${lives}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
const logicOf = (views, start, groups) => {
  const gs = Object.entries(groups);
  return `state = { v: '${start}'${gs.map(([g, [d]]) => `, ${g}: '${d}'`).join('')} };
renderVals() {
const s = this.state, v = s.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')}${gs.map(([g, [, ids]]) => `, g_${g}: s.${g}, ${ids.map(id => `on_${g}_${id}: s.${g} === '${id}', set_${g}_${id}: () => this.setState({ ${g}: '${id}' })`).join(', ')}`).join('')} };
}`;
};
/** groups: { name: [defaultId, [ids]] } */
export function board(R, write, { file, code, tier = 'MVP', name, ext, lives, views, groups = {}, side, start }) {
  const s = start || views.find(v => v.id !== 'before').id;
  side.stories.forEach(([id, st, tx, today, miss]) => STORIES.push({ id, st, t: tx, today, miss, code, file: file + '.dc.html' }));
  const body = `<div class="board">${header(code, tier, name, ext, lives, views)}<div class="rw"><div class="win">
${views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.id === s ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n')}
</div>${aside(side)}</div></div>`;
  write(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s, groups), 1640, 1600));
  BOARDS.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, tier, name });
}
export { page };

// ---------------------------------------------------------------- style-aware chart kit (classes + CSS variables, no hex in marks)
const f1 = (n) => (+n).toFixed(1);
const T = (x, y, s, cls = 's-t', a = '') => `<text x="${f1(x)}" y="${f1(y)}" class="${cls}"${a ? ` text-anchor="${a}"` : ''}>${s}</text>`;
export const ssvg = (w, h, label, inner, cls = '') => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" class="sch ${cls}">${inner}</svg>`;
/** series over WEEKS. s: { v, kind: line|dash|col|area|step, c: 1..8 (palette slot) or col: css colour, name, w, mk, lab: end|above, stack, y2, dim }
 *  o: { ymin, ymax, step, grid=true, yfmt, ytitle, y2fmt, y2max, legend: top|bottom|right|none, sd, band:[i,j], cap, neg, tip: index, hi: index, mini, cond: v=>slot } */
export function sts(w, h, label, series, o = {}) {
  const lg = o.legend || 'top', mini = o.mini, n = o.n || WEEKS.length;
  const L = mini ? 4 : 40, R = mini ? 4 : (series.some(s => s.y2) ? 40 : (lg === 'right' ? 120 : 10)), Tp = mini ? 4 : (lg === 'top' ? 24 : 10) + (o.ytitle ? 8 : 0), B = mini ? 4 : (lg === 'bottom' ? 36 : 20);
  const pw = (w - L - R) / n, stacks = {};
  series.filter(s => s.kind === 'col' && !s.y2).forEach(s => { const k = s.stack || s.name; (stacks[k] ||= []).push(s); });
  let max = 0, min = 0;
  series.filter(s => !s.y2).forEach(s => s.v.forEach(v => { if (v != null) { max = Math.max(max, v); min = Math.min(min, v); } }));
  Object.values(stacks).forEach(g => { for (let i = 0; i < n; i++) max = Math.max(max, g.reduce((a, s) => a + Math.max(0, s.v[i] || 0), 0)); });
  if (o.cap) max = Math.max(max, o.cap); max *= 1.08; if (min < 0) min *= 1.12;
  if (o.ymax != null) max = o.ymax; if (o.ymin != null) min = o.ymin;
  const y = (v) => Tp + (h - Tp - B) * (max - Math.max(min, Math.min(max, v))) / (max - min), x = (i) => L + i * pw;
  const y2m = o.y2max || Math.max(1, ...series.filter(s => s.y2).flatMap(s => s.v.filter(v => v != null))) * 1.08, yy2 = (v) => Tp + (h - Tp - B) * (1 - v / y2m);
  const fmt = o.yfmt || ((v) => Math.round(v)), st = o.step || (max - min) / 4;
  let g = '';
  if (o.neg && min < 0) g += `<rect x="${L}" y="${f1(y(0))}" width="${w - L - R}" height="${f1(y(min) - y(0))}" class="s-negz"/>`;
  if (o.band) { const [a, b] = o.band.map(i => series[i]); const up = a.v.map((v, i) => [x(i) + pw / 2, y(v)]), lo = b.v.map((v, i) => [x(i) + pw / 2, y(v)]).reverse(); g += `<path d="M${[...up, ...lo].map(p => f1(p[0]) + ' ' + f1(p[1])).join('L')}Z" class="s-band"/>`; }
  if (!mini) for (let v = min, k = 0; v <= max + 1e-9 && k < 9; v += st, k++) { if (o.grid !== false) g += `<line x1="${L}" x2="${w - R}" y1="${f1(y(v))}" y2="${f1(y(v))}" class="s-g"/>`; g += T(L - 5, y(v) + 3, fmt(v), 's-t s-yt', 'end'); }
  if (!mini) g += `<line x1="${L}" x2="${w - R}" y1="${f1(y(Math.max(0, min)))}" y2="${f1(y(Math.max(0, min)))}" class="s-base"/>`;
  if (!mini && series.some(s => s.y2)) for (let k = 0; k <= 4; k++) g += T(w - R + 5, yy2(y2m * k / 4) + 3, (o.y2fmt || Math.round)(y2m * k / 4), 's-t s-yt');
  if (!mini) WEEKS.slice(0, n).forEach((wk, i) => { if (i % (o.every || 3) === 0) g += T(x(i) + pw / 2, h - B + 13, wk, 's-t', 'middle'); });
  if (o.ytitle && !mini) g += T(L - 34, Tp - 8, o.ytitle, 's-t s-axt');
  const groups = Object.values(stacks), gw = pw * 0.7 / Math.max(1, groups.length);
  groups.forEach((grp, gi) => { for (let i = 0; i < n; i++) { let base = 0; grp.forEach(s => { const v = s.v[i] || 0; if (!v) return; const y0 = v >= 0 ? y(base + v) : y(0), hh = Math.abs(y(base + v) - y(base)); const slot = o.cond ? o.cond(v, i, s) : s.c; const over = o.cap && s.over && base + v > o.cap; const dim = o.hi != null && o.hi !== i; g += `<rect x="${f1(x(i) + pw * 0.15 + gi * gw)}" y="${f1(y0)}" width="${f1(gw - 1)}" height="${f1(Math.max(0.5, hh))}" class="s-bar c${over ? 'r' : slot}${dim ? ' s-dim' : ''}"${s.col ? ` style="--c:${s.col}"` : ''}/>`; if (s.lab && !mini && i % 2 === 0) g += T(x(i) + pw / 2, y0 - 3, Math.round(v), 's-t s-dl', 'middle'); if (v > 0) base += v; }); } });
  series.filter(s => s.kind === 'col' && s.y2).forEach(s => s.v.forEach((v, i) => { if (v) g += `<rect x="${f1(x(i) + pw * .3)}" y="${f1(yy2(v))}" width="${f1(pw * .4)}" height="${f1(h - B - yy2(v))}" class="s-bar c${s.c}"/>`; }));
  series.filter(s => s.kind !== 'col').forEach(s => {
    const yf = s.y2 ? yy2 : y, pts = s.v.map((v, i) => v == null ? null : [x(i) + pw / 2, yf(v), v, i]).filter(Boolean); if (!pts.length) return;
    const d = s.kind === 'step' ? pts.map((p, i) => `${i ? 'H' + f1(p[0] - pw / 2) + 'V' : 'M' + f1(p[0] - pw / 2) + ' '}${f1(p[1])}`).join('') + 'H' + f1(pts[pts.length - 1][0] + pw / 2) : pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join('');
    if (s.kind === 'area') g += `<path d="${d}L${f1(pts[pts.length - 1][0])} ${f1(y(Math.max(0, min)))}L${f1(pts[0][0])} ${f1(y(Math.max(0, min)))}Z" class="s-area c${s.c}"/>`;
    g += `<path d="${d}" class="s-ln c${s.c}${s.kind === 'dash' ? ' s-dash' : ''}${s.dim ? ' s-dim' : ''}"${s.col || s.w ? ` style="${s.col ? `--c:${s.col};` : ''}${s.w ? `stroke-width:${s.w}px` : ''}"` : ''}/>`;
    if (s.mk) pts.forEach(p => { g += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="3" class="s-mk c${s.c}"${s.col ? ` style="--c:${s.col}"` : ''}/>`; });
    if (s.lab === 'end' && !mini) { const p = pts[pts.length - 1]; g += T(p[0] + 4, p[1] + 3, Math.round(p[2]), 's-t s-dl'); }
    if (s.lab === 'above' && !mini) pts.forEach((p, k) => { if (k % 3 === 0) g += T(p[0], p[1] - 6, Math.round(p[2]), 's-t s-dl', 'middle'); });
  });
  if (o.cap) g += `<line x1="${L}" x2="${w - R}" y1="${f1(y(o.cap))}" y2="${f1(y(o.cap))}" class="s-cap"/>` + (mini ? '' : T(w - R - 2, y(o.cap) - 4, (o.capLab || 'available ') + o.cap, 's-t s-capt', 'end'));
  if (o.ref) o.ref.forEach(([v, l]) => { g += `<line x1="${L}" x2="${w - R}" y1="${f1(y(v))}" y2="${f1(y(v))}" class="s-cap"/>` + T(w - R - 2, y(v) - 4, l, 's-t s-capt', 'end'); });
  if (o.sd != null) { const xs = x(o.sd) + (o.sdMid ? pw / 2 : 0); g += `<line x1="${f1(xs)}" x2="${f1(xs)}" y1="${Tp}" y2="${h - B}" class="s-sd"/>` + (mini ? '' : T(xs + 4, Tp + 10, 'data date', 's-t s-sdt')); }
  if (o.tip != null && !mini) { const i = o.tip, xs = x(i) + pw / 2, rows = series.filter(s => s.v[i] != null); const tw = 168, tx = xs + tw + 14 > w - R ? xs - tw - 10 : xs + 10, th = 22 + rows.length * 15; g += `<line x1="${f1(xs)}" x2="${f1(xs)}" y1="${Tp}" y2="${h - B}" class="s-cross"/>` + rows.map(s => `<circle cx="${f1(xs)}" cy="${f1((s.y2 ? yy2 : y)(s.v[i]))}" r="3.5" class="s-mk c${s.c}"/>`).join('') + `<g class="s-tip"><rect x="${f1(tx)}" y="${Tp + 4}" width="${tw}" height="${th}" class="s-tipb"/>${T(tx + 8, Tp + 18, 'Week of ' + WEEKS[i] + '/24', 's-t s-tiph')}${rows.map((s, k) => `<rect x="${f1(tx + 8)}" y="${Tp + 26 + k * 15}" width="8" height="8" class="s-bar c${s.c}"/>${T(tx + 21, Tp + 34 + k * 15, s.name, 's-t s-tipt')}${T(tx + tw - 8, Tp + 34 + k * 15, (+s.v[i]).toFixed(1), 's-t s-tipv', 'end')}`).join('')}</g>`; }
  if (lg !== 'none' && !mini) {
    if (lg === 'right') series.forEach((s, k) => { g += `<rect x="${w - R + 12}" y="${Tp + k * 16}" width="9" height="${s.kind === 'col' ? 9 : 3}" class="s-key c${s.c}"${s.col ? ` style="--c:${s.col}"` : ''}/>` + T(w - R + 25, Tp + 8 + k * 16, s.name, 's-t s-lg'); });
    else { let lx = L; const ly = lg === 'top' ? 8 : h - 12; series.forEach(s => { g += `<rect x="${lx}" y="${ly - (s.kind === 'col' ? 4 : 1)}" width="9" height="${s.kind === 'col' ? 9 : 3}" class="s-key c${s.c}"${s.col ? ` style="--c:${s.col}"` : ''}/>` + T(lx + 12, ly + 4, s.name, 's-t s-lg'); lx += 22 + s.name.length * 5.4; }); }
  }
  return ssvg(w, h, label, g);
}
/** horizontal bars. rows [label, value, slot?, text?]; o: { mid (diverging), lw, rh, max, sel: label, dim, other } */
export function shb(w, rows, o = {}) {
  const lw = o.lw || 120, rh = o.rh || 22, max = o.max || Math.max(...rows.map(r => Math.abs(r[1]))) * 1.12, h = rows.length * rh + 6;
  const mid = o.mid ? lw + (w - lw - 44) / 2 : lw, sc = (o.mid ? (w - lw - 44) / 2 : w - lw - 44) / max;
  let g = o.mid ? `<line x1="${mid}" x2="${mid}" y1="0" y2="${h}" class="s-base"/>` : '';
  rows.forEach(([l, v, c = 1, tx], i) => { const yy = i * rh + 3, bw = Math.abs(v) * sc, xx = v < 0 ? mid - bw : mid, dim = o.sel && o.sel !== l; g += T(4, yy + rh * .62, l, 's-t s-bl' + (o.sel === l ? ' s-on' : '')) + `<rect x="${f1(xx)}" y="${yy + 3}" width="${f1(Math.max(.5, bw))}" height="${rh - 8}" class="s-bar s-hb c${c}${dim ? ' s-dim' : ''}"/>` + T(v < 0 ? xx - 4 : xx + bw + 4, yy + rh * .62, tx ?? v, 's-t s-dl', v < 0 ? 'end' : ''); });
  return ssvg(w, h, o.label || 'Bar chart: ' + rows.map(r => r[0] + ' ' + r[1]).join(', '), g);
}
export const sgauge = (sz, pct, lab = '') => { const r = sz / 2 - 9, c = sz / 2, Lc = 2 * Math.PI * r; return ssvg(sz, sz, `Gauge ${pct} percent ${lab}`, `<circle cx="${c}" cy="${c}" r="${r}" class="s-gtr"/><circle cx="${c}" cy="${c}" r="${r}" class="s-gv" stroke-dasharray="${f1(Lc * pct / 100)} ${f1(Lc)}" transform="rotate(-90 ${c} ${c})"/>${T(c, c + 5, pct + '%', 's-t s-gn', 'middle')}${lab ? T(c, c + 19, lab, 's-t', 'middle') : ''}`); };
export const sspark = (v, w = 90, h = 22, slot = 1) => { const mx = Math.max(...v), mn = Math.min(...v); return ssvg(w, h, 'trend ' + v.join(', '), `<path d="M${v.map((x, i) => f1(2 + i * (w - 4) / (v.length - 1)) + ' ' + f1(h - 3 - (h - 6) * (x - mn) / ((mx - mn) || 1))).join('L')}" class="s-ln s-sp c${slot}"/><circle cx="${w - 2}" cy="${f1(h - 3 - (h - 6) * (v[v.length - 1] - mn) / ((mx - mn) || 1))}" r="2.2" class="s-mk c${slot}"/>`); };
/** heatmap: rows [label, values[]], cols labels; 3-colour scale lo / mid / hi on slots */
export function sheat(w, rows, cols, o = {}) {
  const lw = o.lw || 130, ch = o.ch || 20, cw = (w - lw) / cols.length, h = rows.length * ch + 18, all = rows.flatMap(r => r[1]), mx = o.max ?? Math.max(...all), mn = o.min ?? Math.min(...all), md = o.mid ?? (mx + mn) / 2;
  let g = cols.map((c, i) => (i % (o.every || 2) === 0 ? T(lw + i * cw + cw / 2, 10, c, 's-t', 'middle') : '')).join('');
  rows.forEach(([l, vs], r) => { g += T(4, 18 + r * ch + ch * .62, l, 's-t s-bl'); vs.forEach((v, i) => { const k = v == null ? null : v <= md ? 0.15 + 0.85 * (md - v) / ((md - mn) || 1) : 0.15 + 0.85 * (v - md) / ((mx - md) || 1); g += `<rect x="${f1(lw + i * cw + .5)}" y="${18 + r * ch + .5}" width="${f1(cw - 1)}" height="${ch - 1}" class="s-hc ${v == null ? 's-hn' : v <= md ? 'lo' : 'hi'}" style="opacity:${v == null ? 1 : f1(k)}"><title>${l} · ${cols[i]}: ${v ?? '—'}</title></rect>`; }); });
  return ssvg(w, h, o.label || 'Heatmap', g);
}
export const WK = WEEKS, SDI = SD;
