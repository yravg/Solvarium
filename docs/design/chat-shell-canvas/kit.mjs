// Shared parts of the ALICE placement canvas: page shell, real chrome, markers, aside, chart kit and the one synthetic sample
// project (Riverside Depot demo, illustrative numbers) every board uses. Design source, not part of the app.
// Board format: the Milestone feature-windows canvas (window left, What it must show / Motion / Stories / Where it lives right),
// copied from docs/design/cpa-canvas/build.mjs.

export const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en" data-theme="light" data-skin="neutral">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="a2.css">
<link rel="stylesheet" href="alice.css">
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{margin:0}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
${logic}
}
</script>
</body>
</html>
`;

// ---------------------------------------------------------------- markers and notes (board-anatomy.md)
export const NEW = '<span class="newtag">NEW</span>';
export const PART = '<span class="parttag">PARTIAL</span>';
export const nw = (inner, style = '') => `<div class="isnew" style="${style}">${NEW}${inner}</div>`;
export const pt = (inner, e, m, style = '') => `<div class="part" style="${style}">${PART}${inner}${e ? `<div class="note pn" data-pin><b>Exists:</b> ${e} · <b>Missing:</b> ${m}</div>` : ''}</div>`;
export const sn = (html) => `<div class="note" style="position:static;max-width:none">${html}</div>`;
export const spn = (e, m) => `<div class="note pn" style="position:static;max-width:none"><b>Exists:</b> ${e} · <b>Missing:</b> ${m}</div>`;
export const flow = (...n) => `<div class="nflow">${n.join('')}</div>`;

// ---------------------------------------------------------------- real chrome: captured from :33033 on 2026-11-04 (Riverside demo,
// Dashboard tab), cut by slice.mjs at the DOM lines and scaled to the 1100 px window.
export const chrome = (inner, notes = []) => `<div class="v"><img src="img/c-top.png" width="1100" height="155" alt="Solvarium title row, ribbon and project tab row"><div class="mid"><div class="rail"><img src="img/c-rail.png" width="18" height="520" alt="Left icon rail"></div><main class="pg">${inner}${notes.join('')}</main><div class="rail r"><img src="img/c-rrail.png" width="18" height="520" alt="Right icon rail"></div></div><img src="img/c-status.png" width="1100" height="15" alt="Status bar"></div>`;
export const shot = (f, alt, cap) => `<div class="v" style="background:#fff"><img src="img/${f}.png" width="1100" height="691" alt="${alt}"><div class="cap">${cap}</div></div>`;

// ---------------------------------------------------------------- small UI parts in the app's look (A2 neutral, Solvarium accent)
export const b2 = (t, go, dis) => `<button type="button" class="b2${go ? ' go' : ''}"${dis ? ' aria-disabled="true"' : ''}>${t}</button>`;
export const fld = (l, v) => `<div class="fld">${l}<span class="inp">${v}</span></div>`;
export const pill = (k, t) => `<span class="pill ${k}">${t}</span>`;
export const src = (k) => `<span class="srcb ${k === 'By Solvarium' ? 'sol' : k === 'By Spider Mode' ? 'spd' : k === 'By your company' ? 'co' : ''}">${k}</span>`;
export const tile = (title, inner, { span = 6, right = '', h } = {}) => `<section class="tile" style="grid-column:span ${span}${h ? `;height:${h}px` : ''}"><div class="th"><strong>${title}</strong><span class="sp"></span>${right}<span class="tm" aria-hidden="true">⋯</span></div><div class="tb">${inner}</div></section>`;
export const kpi = (l, v, sub, k = '') => `<div class="kp ${k}"><span>${l}</span><b>${v}</b><em>${sub}</em></div>`;
export const box = (title, inner, right = '') => `<section class="box"><div class="bar"><strong>${title}</strong><span class="sp"></span>${right}</div><div class="body">${inner}</div></section>`;
export const tbl = (heads, rows, w = []) => `<table class="tbl"><colgroup>${heads.map((_, i) => `<col${w[i] ? ` style="width:${w[i]}px"` : ''}>`).join('')}</colgroup><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ---------------------------------------------------------------- the one sample project (illustrative, Riverside demo)
// 19 weekly periods from Mon 15-Jul-24; status date 30-Aug-24 (end of week 7); BAC £223k; finish 20-Nov-24.
export const WEEKS = ['15/07', '22/07', '29/07', '05/08', '12/08', '19/08', '26/08', '02/09', '09/09', '16/09', '23/09', '30/09', '07/10', '14/10', '21/10', '28/10', '04/11', '11/11', '18/11'];
export const SD = 7; // status date index (after week 7)
export const EARLY = [2, 4, 6, 9, 12, 15, 17, 18, 19, 18, 17, 16, 15, 14, 12, 10, 8, 5, 6]; // £k per week, sum 223
export const LATE = (() => { const l = [0, 0, ...EARLY.slice(0, -2)]; l[l.length - 1] += EARLY[17] + EARLY[18]; return l; })();
export const ACT = EARLY.slice(0, SD).map((v, i) => +(v * [0.9, 1, 0.95, 1.05, 0.9, 0.85, 0.9][i]).toFixed(1));
export const BASE = EARLY.map((v, i) => (i < 2 ? v : EARLY[i - 1] * 0.5 + v * 0.5));
export const cum = (a) => { let s = 0; return a.map(v => +(s += v).toFixed(1)); };
export const part = (a, f) => a.map(v => +(v * f).toFixed(1));
export const LAB = [120, 160, 200, 230, 250, 270, 260, 280, 290, 300, 260, 240, 220, 200, 180, 150, 120, 80, 40]; // labour hours / week
export const CAP = 240;
export const PIL = [0, 0, 0, 0, 40, 80, 80, 90, 60, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0];
export const CONC_IN = [0, 0, 0, 0, 60, 0, 60, 0, 80, 0, 60, 0, 40, 0, 0, 0, 0, 0, 0]; // m³ delivered
export const CONC_OUT = [0, 0, 0, 0, 20, 35, 40, 45, 50, 40, 35, 30, 25, 20, 0, 0, 0, 0, 0]; // m³ poured
export const PAY = [0, 0, 0, 30, 0, 0, 0, 45, 0, 0, 0, 50, 0, 0, 0, 55, 0, 0, 43]; // client payments £k

// ---------------------------------------------------------------- chart kit (SVG strings; every chart has a role and a label)
const C = { acc: '#0A7473', acc2: '#7FB9B7', acc3: '#C9E2E0', ink: '#262626', dim: '#737373', grid: '#E5E5E5', axis: '#D4D4D4', red: '#DC2626', amber: '#D97706', green: '#16A34A', navy: '#1E3A8A', gray: '#A3A3A3' };
export const COL = C;
const svg = (w, h, label, inner) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" class="ch">${inner}</svg>`;
const t = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.fs || 9.5}" fill="${o.c || C.dim}"${o.a ? ` text-anchor="${o.a}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''}>${s}</text>`;

/** Time series over WEEKS. series: [{ v:[], kind:'col'|'line'|'dash'|'area', c, name, stack, over }]; opts: { cap, sd, neg, max, legend, band } */
export function ts(w, h, label, series, o = {}) {
  const L = o.mini ? 4 : 34, R = o.mini ? 4 : 8, T = o.legend === false ? 8 : 22, B = o.mini ? 4 : 18, n = WEEKS.length, pw = (w - L - R) / n;
  const stacks = {}; series.filter(s => s.kind === 'col').forEach(s => { const k = s.stack || s.name; (stacks[k] ||= []).push(s); });
  let max = o.max || 0, min = 0;
  if (!o.max) { series.forEach(s => s.v.forEach(v => { max = Math.max(max, v ?? 0); min = Math.min(min, v ?? 0); })); Object.values(stacks).forEach(g => { for (let i = 0; i < n; i++) max = Math.max(max, g.reduce((a, s) => a + Math.max(0, s.v[i] || 0), 0)); }); if (o.cap) max = Math.max(max, o.cap); max *= 1.08; if (min < 0) min *= 1.1; }
  const y = (v) => T + (h - T - B) * (max - v) / (max - min), x = (i) => L + i * pw;
  let g = '';
  for (let k = 0; k <= 3; k++) { const v = min + (max - min) * k / 3; g += `<line x1="${L}" x2="${w - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${C.grid}"/>` + (o.mini ? '' : t(L - 4, y(v) + 3, Math.round(v), { a: 'end' })); }
  if (min < 0) g += `<line x1="${L}" x2="${w - R}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="${C.gray}"/>`;
  WEEKS.forEach((wk, i) => { if (!o.mini && i % 3 === 0) g += t(x(i) + pw / 2, h - 5, wk, { a: 'middle', fs: 8.5 }); });
  const groups = Object.values(stacks), gw = pw * 0.72 / Math.max(1, groups.length);
  groups.forEach((grp, gi) => { for (let i = 0; i < n; i++) { let base = 0; grp.forEach(s => { const v = s.v[i] || 0; if (!v) return; const y0 = v >= 0 ? y(base + v) : y(0), hh = Math.abs(y(base + v) - y(base)); const over = o.cap && s.over && (base + v) > o.cap; g += `<rect x="${(x(i) + pw * 0.14 + gi * gw).toFixed(1)}" y="${y0.toFixed(1)}" width="${(gw - 1).toFixed(1)}" height="${Math.max(0.5, hh).toFixed(1)}" fill="${over ? C.red : s.c}"/>`; if (v > 0) base += v; }); } });
  series.filter(s => s.kind !== 'col').forEach(s => { const pts = s.v.map((v, i) => v == null ? null : [x(i) + pw / 2, y(v)]).filter(Boolean); if (!pts.length) return; const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(''); if (s.kind === 'area') g += `<path d="${d}L${pts[pts.length - 1][0].toFixed(1)} ${y(0).toFixed(1)}L${pts[0][0].toFixed(1)} ${y(0).toFixed(1)}Z" fill="${s.c}" opacity=".18"/>`; g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.wd || 2}"${s.kind === 'dash' ? ' stroke-dasharray="5 4"' : ''}/>`; });
  if (o.band) { const [a, b] = o.band; const up = a.map((v, i) => [x(i) + pw / 2, y(v)]), lo = b.map((v, i) => [x(i) + pw / 2, y(v)]).reverse(); g = `<path d="M${[...up, ...lo].map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z" fill="${C.acc3}" opacity=".7"/>` + g; }
  if (o.cap) g += `<line x1="${L}" x2="${w - R}" y1="${y(o.cap).toFixed(1)}" y2="${y(o.cap).toFixed(1)}" stroke="${C.navy}" stroke-width="1.5" stroke-dasharray="6 3"/>` + (o.mini ? '' : t(w - R - 2, y(o.cap) - 3, 'available ' + o.cap, { a: 'end', c: C.navy }));
  if (o.neg) g = `<rect x="${L}" y="${y(0).toFixed(1)}" width="${w - L - R}" height="${(y(min) - y(0)).toFixed(1)}" fill="#FDECEC" opacity=".7"/>` + g;
  if (o.sd != null) { const xs = x(o.sd); g += `<line x1="${xs.toFixed(1)}" x2="${xs.toFixed(1)}" y1="${T}" y2="${h - B}" stroke="${C.red}" stroke-width="1.2"/>` + t(xs + 3, T + 9, 'data date', { c: C.red, fs: 8.5 }); }
  if (o.legend !== false) { let lx = L; series.forEach(s => { g += `<rect x="${lx}" y="${s.kind === 'col' ? 6 : 9}" width="9" height="${s.kind === 'col' ? 9 : 3}" fill="${s.c}"/>` + t(lx + 12, 14, s.name, { c: C.ink, fs: 9 }); lx += 18 + s.name.length * 5.2; }); }
  return svg(w, h, label, g);
}

export const hbars = (w, rows, o = {}) => { // rows [label, value, color?, text?]; diverging when o.mid
  const lw = o.lw || 120, rh = o.rh || 20, max = o.max || Math.max(...rows.map(r => Math.abs(r[1]))) * 1.1, h = rows.length * rh + 6;
  let g = ''; const mid = o.mid ? lw + (w - lw - 40) / 2 : lw, sc = (o.mid ? (w - lw - 40) / 2 : w - lw - 40) / max;
  if (o.mid) g += `<line x1="${mid}" x2="${mid}" y1="0" y2="${h}" stroke="${C.gray}"/>`;
  rows.forEach(([l, v, c, tx], i) => { const yy = i * rh + 3, bw = Math.abs(v) * sc, xx = v < 0 ? mid - bw : mid; g += t(4, yy + rh * 0.62, l, { c: C.ink, fs: 10 }) + `<rect x="${xx.toFixed(1)}" y="${yy + 3}" width="${bw.toFixed(1)}" height="${rh - 7}" rx="2" fill="${c || C.acc}"/>` + t(v < 0 ? xx - 3 : xx + bw + 3, yy + rh * 0.62, tx ?? v, { a: v < 0 ? 'end' : 'start', c: C.ink, fs: 9.5 }); });
  return svg(w, h, o.label || 'Bar chart', g);
};

export const donut = (sz, pct, c = C.acc, lab = '') => { const r = sz / 2 - 8, cx = sz / 2, L = 2 * Math.PI * r; return svg(sz, sz, `Gauge ${pct} percent ${lab}`, `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${C.grid}" stroke-width="10"/><circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${c}" stroke-width="10" stroke-dasharray="${(L * pct / 100).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 ${cx} ${cx})" stroke-linecap="round"/>${t(cx, cx + 4, pct + '%', { a: 'middle', fs: 17, c: C.ink, w: 600 })}${lab ? t(cx, cx + 18, lab, { a: 'middle', fs: 9 }) : ''}`); };

export const pie = (sz, parts) => { const r = sz / 2 - 4, cx = sz / 2; let a = -Math.PI / 2, g = ''; const tot = parts.reduce((s, p) => s + p[1], 0); parts.forEach(([, v, c]) => { const b = a + 2 * Math.PI * v / tot, la = b - a > Math.PI ? 1 : 0; g += `<path d="M${cx} ${cx}L${(cx + r * Math.cos(a)).toFixed(1)} ${(cx + r * Math.sin(a)).toFixed(1)}A${r} ${r} 0 ${la} 1 ${(cx + r * Math.cos(b)).toFixed(1)} ${(cx + r * Math.sin(b)).toFixed(1)}Z" fill="${c}" stroke="#fff"/>`; a = b; }); return svg(sz, sz, 'Pie: ' + parts.map(p => p[0] + ' ' + p[1]).join(', '), g); };

export const dist = (w, h, label, o = {}) => { // histogram + cumulative + P50 / P80 + required line
  const bins = o.bins || [1, 3, 6, 11, 16, 19, 16, 12, 8, 5, 2, 1], L = 30, B = 20, T = 14, n = bins.length, bw = (w - L - 10) / n, mx = Math.max(...bins) * 1.15; let g = '', c = 0; const tot = bins.reduce((a, b) => a + b, 0);
  const pts = [];
  bins.forEach((v, i) => { g += `<rect x="${(L + i * bw + 1).toFixed(1)}" y="${(T + (h - T - B) * (1 - v / mx)).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${((h - T - B) * v / mx).toFixed(1)}" fill="${C.acc2}"/>`; c += v; pts.push([L + (i + 1) * bw, T + (h - T - B) * (1 - c / tot)]); });
  g += `<path d="M${L} ${h - B}${pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}" fill="none" stroke="${C.navy}" stroke-width="2"/>`;
  (o.lines || [['P50', 5.4], ['P80', 7.3]]).forEach(([l, i]) => { const xx = L + i * bw; g += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${T}" y2="${h - B}" stroke="${C.ink}" stroke-dasharray="3 3"/>` + t(xx + 2, T + 8, l, { c: C.ink, fs: 9 }); });
  if (o.req) { const yy = T + (h - T - B) * (1 - o.req); g += `<line x1="${L}" x2="${w - 10}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${C.red}" stroke-dasharray="6 3"/>` + t(w - 12, yy - 3, 'required ' + Math.round(o.req * 100) + '%', { a: 'end', c: C.red, fs: 9 }); }
  (o.ticks || ['13-Nov', '20-Nov', '27-Nov', '03-Dec', '10-Dec']).forEach((s, i, a) => { g += t(L + i * (w - L - 10) / (a.length - 1), h - 6, s, { a: 'middle', fs: 8.5 }); });
  return svg(w, h, label, g);
};

export const scatter = (w, h, label) => { let g = `<rect x="40" y="10" width="${((w - 50) * 0.55).toFixed(1)}" height="${((h - 30) * 0.5).toFixed(1)}" fill="#ECF8F0" stroke="${C.green}" stroke-dasharray="4 3"/>` + t(44, 22, 'target area: finish ≤ 27-Nov, cost ≤ £235k', { c: C.green, fs: 9 }); let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280; for (let i = 0; i < 90; i++) { const a = r(), b = r(); const xx = 40 + (w - 50) * (0.15 + 0.7 * (a * 0.6 + b * 0.4)), yy = 10 + (h - 30) * (0.15 + 0.7 * (a * 0.5 + r() * 0.5)); g += `<circle cx="${xx.toFixed(1)}" cy="${(h - 20 - (yy - 10)).toFixed(1)}" r="2.4" fill="${C.acc}" opacity=".7"/>`; } g += `<line x1="40" x2="${w - 10}" y1="${h - 20}" y2="${h - 20}" stroke="${C.axis}"/><line x1="40" x2="40" y1="10" y2="${h - 20}" stroke="${C.axis}"/>` + t(w - 10, h - 6, 'finish →', { a: 'end' }) + t(4, 18, 'cost', {}); return svg(w, h, label, g); };

export const tloc = (w, h) => { const locs = ['Zone A', 'Zone B', 'Zone C', 'Roof'], L = 50, ys = (i) => 10 + i * (h - 28) / (locs.length - 1); let g = locs.map((l, i) => `<line x1="${L}" x2="${w - 8}" y1="${ys(i)}" y2="${ys(i)}" stroke="${C.grid}"/>` + t(4, ys(i) + 3, l, { c: C.ink })).join(''); const crews = [['Excavation', C.acc, 0], ['Piling', C.amber, 0.12], ['Concrete', C.navy, 0.26], ['Steel', '#7C3AED', 0.46]]; crews.forEach(([n, c, o]) => { const pts = locs.map((_, i) => [L + (w - L - 10) * (o + i * 0.12), ys(i)]); g += `<path d="M${pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}" stroke="${c}" stroke-width="3" fill="none"/>`; g += t(pts[3][0] + 4, ys(3) + 12, n, { c, fs: 9 }); }); g += `<rect x="${(L + (w - L - 10) * 0.37).toFixed(1)}" y="${ys(2) - 5}" width="14" height="${ys(3) - ys(2) + 10}" fill="none" stroke="${C.red}" stroke-width="1.5"/>` + t(L + (w - L - 10) * 0.37 + 18, ys(2) + 18, 'buffer clash', { c: C.red, fs: 9 }); return svg(w, h, 'Time x Location: crews by zone', g); };

export const net = (w, h) => { const nodes = [['A1', 10, 40], ['A2', 80, 40], ['A3', 150, 40], ['A4', 220, 10], ['A5', 220, 70], ['A7', 290, 10], ['A9', 360, 10], ['A12', 430, 40]]; const ed = [[0, 1], [1, 2], [2, 3], [2, 4], [3, 5], [5, 6], [6, 7], [4, 7]]; const crit = new Set([0, 1, 2, 3, 5, 6, 7]); let g = ed.map(([a, b]) => `<line x1="${nodes[a][1] + 50}" y1="${nodes[a][2] + 12}" x2="${nodes[b][1]}" y2="${nodes[b][2] + 12}" stroke="${crit.has(a) && crit.has(b) ? C.red : C.gray}" stroke-width="1.4"/>`).join(''); g += nodes.map(([n, x, y], i) => `<rect x="${x}" y="${y}" width="50" height="24" rx="4" fill="#fff" stroke="${crit.has(i) ? C.red : C.gray}" stroke-width="1.4"/>` + t(x + 25, y + 15, n, { a: 'middle', c: C.ink, fs: 10, w: 600 })).join(''); return svg(w, h, 'Activity network, critical path in red', g); };

export const tree = (w, h, label, root, kids) => { const kw = (w - 20) / kids.length; let g = `<rect x="${w / 2 - 70}" y="4" width="140" height="24" rx="4" fill="${C.acc}"/>` + t(w / 2, 20, root, { a: 'middle', c: '#fff', fs: 10, w: 600 }); kids.forEach((k, i) => { const x = 10 + i * kw + kw / 2; g += `<path d="M${w / 2} 28V40H${x.toFixed(1)}V50" fill="none" stroke="${C.gray}"/><rect x="${(x - kw / 2 + 4).toFixed(1)}" y="50" width="${(kw - 8).toFixed(1)}" height="24" rx="4" fill="#fff" stroke="${C.gray}"/>` + t(x, 66, k, { a: 'middle', c: C.ink, fs: 9.5 }); }); return svg(w, h, label, g); };

export const ganttStrip = (w, rows, o = {}) => { const lw = 110, rh = 18, h = rows.length * rh + 18; let g = ''; WEEKS.forEach((wk, i) => { if (i % 4 === 0) g += t(lw + i * (w - lw) / WEEKS.length, 10, wk, { fs: 8.5 }); }); rows.forEach(([l, s, d, c, s2, d2], i) => { const yy = 14 + i * rh, sc = (w - lw) / WEEKS.length; g += t(2, yy + 12, l, { c: C.ink, fs: 9.5 }) + `<rect x="${(lw + s * sc).toFixed(1)}" y="${yy + (s2 != null ? 2 : 4)}" width="${(d * sc).toFixed(1)}" height="${s2 != null ? 6 : 10}" rx="2" fill="${c || C.acc}"/>`; if (s2 != null) g += `<rect x="${(lw + s2 * sc).toFixed(1)}" y="${yy + 10}" width="${(d2 * sc).toFixed(1)}" height="6" rx="2" fill="${C.gray}"/>`; }); if (o.sd != null) { const xs = lw + o.sd * (w - lw) / WEEKS.length; g += `<line x1="${xs.toFixed(1)}" x2="${xs.toFixed(1)}" y1="12" y2="${h}" stroke="${C.red}"/>`; } return svg(w, h, o.label || 'Gantt strip', g); };

export const waterfall = (w, h, steps) => { const L = 10, bw = (w - 20) / steps.length, mx = Math.max(...steps.map(s => s[2] ?? 0)) * 1.1 || 1; let run = 0, g = ''; steps.forEach(([l, v, tot], i) => { const y0 = tot != null ? 0 : run, y1 = tot != null ? tot : run + v; const top = h - 20 - (h - 34) * Math.max(y0, y1) / mx, hh = (h - 34) * Math.abs(y1 - y0) / mx; g += `<rect x="${(L + i * bw + 4).toFixed(1)}" y="${top.toFixed(1)}" width="${(bw - 8).toFixed(1)}" height="${Math.max(1, hh).toFixed(1)}" fill="${tot != null ? C.navy : v < 0 ? C.red : C.acc}"/>` + t(L + i * bw + bw / 2, h - 6, l, { a: 'middle', fs: 8.5 }) + t(L + i * bw + bw / 2, top - 3, tot != null ? tot : (v > 0 ? '+' : '') + v, { a: 'middle', fs: 9, c: C.ink }); run = y1; }); return svg(w, h, 'Waterfall', g); };

export const trigger = (w, h) => { let g = `<line x1="30" x2="${w - 8}" y1="${h - 18}" y2="${h - 18}" stroke="${C.axis}"/>`; const pts = [[0, 0.1], [0.2, 0.15], [0.35, 0.4], [0.5, 0.42], [0.62, 0.7], [0.8, 0.72], [1, 0.9]]; g += `<path d="M${pts.map(([a, b]) => (30 + a * (w - 40)).toFixed(1) + ' ' + (h - 18 - b * (h - 30)).toFixed(1)).join('L')}" fill="none" stroke="${C.amber}" stroke-width="2"/>`; const ty = h - 18 - 0.6 * (h - 30); g += `<line x1="30" x2="${w - 8}" y1="${ty.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${C.red}" stroke-dasharray="5 3"/>` + t(w - 10, ty - 4, 'trigger 60 %', { a: 'end', c: C.red, fs: 9 }); return svg(w, h, 'Trigger graph: risk exposure against its trigger', g); };

export const spark = (v, c = C.acc, w = 70, h = 20) => { const mx = Math.max(...v), mn = Math.min(...v); return svg(w, h, 'trend', `<path d="M${v.map((x, i) => (2 + i * (w - 4) / (v.length - 1)).toFixed(1) + ' ' + (h - 2 - (h - 4) * (x - mn) / ((mx - mn) || 1)).toFixed(1)).join('L')}" fill="none" stroke="${c}" stroke-width="1.6"/>`); };

export const stepper = (ms) => `<div class="stepper">${ms.map(([n, bl, fc, st]) => `<div class="ms ${st}"><i></i><b>${n}</b><span>BL ${bl}</span><span>${st === 'done' || st === 'donelate' ? 'Actual' : 'Forecast'} ${fc}</span><em>${st === 'late' ? 'ongoing late' : st === 'donelate' ? 'done late' : st === 'done' ? 'done on time' : 'on track'}</em></div>`).join('')}</div>`;

export const chips = (c) => `<div class="chips">${c.map(([l, n, k]) => `<span class="chip ${k || ''}"><b>${n}</b>${l}</span>`).join('')}</div>`;

export const prog = (rows) => `<div class="prog">${rows.map(([l, p, a]) => `<div><span>${l}</span><i><b style="width:${a}%"></b><u style="left:${p}%"></u></i><em>${a}% / ${p}%</em></div>`).join('')}</div>`;

// mini preview used on template cards (not to scale)
export const mini = (kind) => {
  const m = { exec: [[12, 'k'], [8, 'l'], [4, 'g'], [6, 'c'], [6, 'c'], [12, 's']], ms: [[12, 'k'], [12, 's'], [12, 't']], cost: [[12, 'k'], [6, 'c'], [6, 'l'], [12, 't']], cash: [[12, 'k'], [8, 'c'], [4, 'g'], [12, 'w']], res: [[6, 'c'], [6, 'c'], [12, 't']], dcma: [[12, 'k'], [6, 'h'], [6, 'g'], [12, 't']], risk: [[6, 'd'], [6, 'h'], [12, 'l']], look: [[12, 'k'], [12, 't']], spider: [[12, 'c'], [12, 'c'], [12, 'c']], delay: [[12, 'k'], [6, 'h'], [6, 'c'], [12, 'l']], site: [[12, 'k'], [6, 'c'], [6, 't']], kpi: [[4, 'g'], [4, 'g'], [4, 'g'], [12, 't']], prog: [[12, 'h'], [12, 'h']], pmo: [[4, 'g'], [8, 'c'], [12, 't']], eva: [[12, 'l'], [6, 'l'], [6, 'k']], mat: [[6, 'c'], [6, 'l'], [12, 'c']] }[kind] || [[12, 'k']];
  return `<div class="mini">${m.map(([s, k]) => `<i class="mk ${k}" style="grid-column:span ${s}"></i>`).join('')}</div>`;
};

// ---------------------------------------------------------------- aside, header, board writer
export const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
export const aside = ({ must, motion, stories, where }) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${stories.map(([id, st, tx, today, miss]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">ALICE</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${tx}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${today} · <b>Missing:</b> ${miss}</span>` : today ? `<span class="today">Where today: ${today}</span>` : ''}</div>`).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const header = (code, tier, name, ext, lives, views) => `<div class="hd"><div class="hdt"><span class="ey"><span class="tier${tier === 'LATER' ? ' later' : ''}">${tier}</span>${code} · ${tier === 'LATER' ? 'LATER' : 'CORE'} · ALICE</span><h1 class="ttl">${name}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext">Lives in: ${lives}</p></div>${views.length < 2 ? '' : `<div class="${views.some(v => v.id === 'before') ? 'vw' : 'vw vs'}" role="group" aria-label="${views.some(v => v.id === 'before') ? 'Compare' : 'States'}">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div>`}</div>`;
const logicOf = (views, start) => `state = { v: '${start}' };
renderVals() {
const v = this.state.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };
}`;
const swaps = (views) => views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.first ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');

export const STORIES = [];
export const BOARDS = [];
export function board(R, writeFileSync, { file, code, tier = 'MVP', name, ext, lives, views, side, start, refs }) {
  const s = start || views.find(v => v.id !== 'before').id;
  views.forEach(v => { v.first = v.id === s; });
  side.stories.forEach(([id, st, tx, today, miss]) => STORIES.push({ id, st, t: tx, today, miss, code, file: file + '.dc.html' }));
  // refs: reference snapshots of the original UI, drawn under the board (owner asked, 2026-11-04)
  const shots = refs ? refs.shots : [], rows = shots.length ? Math.ceil(shots.length / 3) : 0, h = 1600 + (rows ? 64 + rows * 330 : 0);
  const refHtml = rows ? `<section class="refs" style="height:${rows * 330 + 40}px"><h3>Reference: the original UI <span>${refs && refs.note || ''}</span></h3><div class="refg">${shots.map(r => `<figure><img src="${r.img}" alt="${r.cap}" loading="lazy"><figcaption>${r.cap}</figcaption></figure>`).join('')}</div></section>` : '';
  const body = `<div class="board" style="height:${h}px">${header(code, tier, name, ext, lives, views)}<div class="rw"><div class="win">
${swaps(views)}
</div>${aside(side)}</div>${refHtml}</div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s), 1640, h));
  BOARDS.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, tier, name, h });
}
