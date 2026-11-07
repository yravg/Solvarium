// Shared parts of the Settings boards (CH07-CH14): Settings window shell (Back to app, search, grouped nav, scope bar, focused page),
// small controls in Solvarium tokens, board writer, story registry. Design source, not app code.
import { page, NEW, PART } from './kit.mjs';

// ---------------------------------------------------------------- icons (16 px, stroke only, muted in the nav)
const P = {
  back: 'M10 3 5 8l5 5M5 8h8', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm3.5-1.5L14 14', chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z', bot: 'M3 5.5h10v7H3zM8 5.5V3M6 9h.01M10 9h.01',
  key: 'M10.5 6.5a3 3 0 1 1-1-2.2M9.5 6.5 3 13l-.5 1h2l1-1V12h1v-1h1l1.5-1.5', flow: 'M8 2v4M3.5 10V8h9v2M8 6v2M2 10h3v3H2zM11 10h3v3h-3zM6.5 2h3v3h-3z',
  chart: 'M3 13V8M7 13V3M11 13V6M14 13H2', cpu: 'M5 5h6v6H5zM8 2v3M8 11v3M2 8h3M11 8h3', pulse: 'M1.5 8h3l2-4.5 3 9 2-4.5h3', sliders: 'M2 4h6M12 4h2M2 8h2M8 8h6M2 12h8M13 12h1M10 2.5v3M6 6.5v3M11 10.5v3',
  list: 'M3 4l1 1 2-2M3 9l1 1 2-2M8 4.5h5M8 9.5h5M3 13h.01M8 13.5h5', plug: 'M6 2v3M10 2v3M4.5 5h7v3a3.5 3.5 0 0 1-7 0zM8 11.5V14', users: 'M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M11 3a2.3 2.3 0 0 1 0 4.5M12 9.8c1.5.4 2.5 1.6 2.5 3.7',
  card: 'M2 4.5h12v8H2zM2 7.5h12M4 10.5h3', refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3', chev: 'm4 6 4 4 4-4', lock: 'M4.5 7.5h7v5.5h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2', check: 'm3.5 8.5 3 3 6-7', plus: 'M8 3v10M3 8h10',
  x: 'm4 4 8 8M12 4l-8 8', up: 'M8 13V3M4 7l4-4 4 4', down: 'M8 3v10M4 9l4 4 4-4', folder: 'M2 4.5h4l1.5 1.5H14v7H2z', info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 7.5V11M8 5h.01', ext: 'M9 3h4v4M13 3 7 9M11 9.5V13H3V5h3.5',
  drive: 'M5.5 2.5h5l4 7-2.5 4h-8l-2.5-4zM5.5 2.5l4 7h5M9.5 9.5l-2 4', file: 'M4 2h5l3 3v9H4zM9 2v3h3', mcp: 'M3 8a5 5 0 0 1 10 0M5 8a3 3 0 0 1 6 0M8 8v5.5', globe: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12',
};
export const ic = (n, s = 16) => `<svg class="ni" width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`;

// ---------------------------------------------------------------- controls
export const tg = (on, dis) => `<span class="s-tg${on ? ' on' : ''}${dis ? ' dis' : ''}" role="switch" aria-checked="${!!on}"><i></i></span>`;
export const sl = (t, w) => `<span class="s-sl"${w ? ` style="min-width:${w}px"` : ''}>${t}<span class="cv">${ic('chev', 14)}</span></span>`;
export const inp = (t, o = {}) => `<span class="s-in${o.ph ? ' ph' : ''}${o.mono ? ' mono' : ''}${o.w ? ' w' : ''}"${o.min ? ` style="min-width:${o.min}px"` : ''}>${t}</span>`;
export const bt = (t, k = '', al = '') => `<button type="button" class="s-bt ${k}"${al ? ` aria-label="${al}"` : ''}${k.includes('dis') ? ' aria-disabled="true"' : ''}>${t}</button>`;
export const sg = (items, on, dis = []) => `<span class="s-sg" role="group">${items.map((x, i) => `<span class="${i === on ? 'on' : ''}${dis.includes(i) ? ' dis' : ''}">${x}</span>`).join('')}</span>`;
export const pl = (t, k = '') => `<span class="s-pl ${k}">${t}</span>`;
export const dot = (k = '') => `<span class="s-dot ${k}"></span>`;
export const cc = (done) => `<span class="s-cc${done ? ' done' : ''}">${done ? ic('check', 12) : ''}</span>`;
export const bn = (k, html) => `<div class="s-bn ${k}" role="${k === 'bad' ? 'alert' : 'status'}">${html}</div>`;
export const mk = (s, q) => (q ? s.replace(new RegExp(`(${q})`, 'ig'), '<mark>$1</mark>') : s);

// ---------------------------------------------------------------- page parts
export const row = (t, d, ctl = '', o = {}) => `<div class="s-r${o.lock ? ' lk' : ''}"><div class="s-rt"><b>${t}</b>${d ? `<span>${d}</span>` : ''}${o.lock ? `<span class="s-why">${ic('lock', 12)} ${o.lock}</span>` : ''}</div><div class="s-rc">${ctl}</div></div>`;
export const card = (title, desc, rows, o = {}) => `<section class="s-card${o.cls ? ' ' + o.cls : ''}"><div class="s-ch">${title}<span class="s-sp"></span>${o.right || ''}</div>${desc ? `<div class="s-cd">${desc}</div>` : ''}${rows}</section>`;
export const table = (heads, rows, w = []) => `<table class="s-t"><colgroup>${heads.map((_, i) => `<col${w[i] ? ` style="width:${w[i]}px"` : ''}>`).join('')}</colgroup><thead><tr>${heads.map((h, i) => `<th${/^(Passed|Score|Credits|Balance|Used)$/.test(h) ? ' class="num"' : ''}${w[i] ? ` style="width:${w[i]}px"` : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${(r.c || r).map((c, i) => `<td class="${/^(Passed|Score|Credits|Balance|Used)$/.test(heads[i]) ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
// markers (board-anatomy.md): outline + tag on the element; the Exists / Missing note goes in `pn` where it reads best
export const nw = (inner, style = '') => `<div class="isnew" style="${style}">${NEW}${inner}</div>`;
export const pt = (inner, style = '') => `<div class="part" style="${style}">${PART}${inner}</div>`;
export const pn = (what, e, m) => `<div class="note pn"><b>Exists:</b> ${what} — ${e} · <b>Missing:</b> ${m}</div>`;
export const nt = (html) => `<div class="note">${html}</div>`;
export const notes = (...n) => `<div class="s-nr">${n.join('')}</div>`;
export const pageHd = (t, d) => `<h1 class="s-h">${t}</h1><p class="s-d">${d}</p>`;

// ---------------------------------------------------------------- the Settings window
export const NAV = [
  ['AI capabilities', [['chat', 'Chat', 'chat'], ['agents', 'Agents', 'bot'], ['accounts', 'AI Provider Accounts', 'key', 'OPTIONAL'], ['orch', 'Orchestration', 'flow']]],
  ['Quality', [['bench', 'Accuracy benchmark', 'chart'], ['solvers', 'Solvers', 'cpu'], ['ready', 'Readiness', 'pulse']]],
  ['Set up', [['general', 'General', 'sliders'], ['onboard', 'Onboarding checklist', 'list'], ['integ', 'Integrations', 'plug', 'BETA'], ['team', 'Team & access', 'users']]],
  ['Account', [['billing', 'Billing & credits', 'card'], ['updates', 'Updates & licences', 'refresh']]],
];
const nav = ({ active, search, unread }) => {
  const q = (search || '').toLowerCase();
  const hit = (key) => !q || (SEARCH[q] || []).includes(key);
  const groups = NAV.map(([g, items]) => [g, items.filter(i => hit(i[0]))]).filter(([, items]) => items.length);
  return `<aside class="s-nav" aria-label="Settings sections"><div class="s-back">${ic('back')} Back to app</div>
<div class="s-srch${search ? ' on' : ''}">${ic('search', 14)}<span>${search || 'Search settings'}</span><span class="s-kbd">${search ? 'Esc' : 'Ctrl + F'}</span></div>
${groups.length ? groups.map(([g, items]) => `<div class="s-ng">${g}</div>${items.map(([k, l, i, b]) => `<div class="s-ni${k === active ? ' on' : ''}">${ic(i)}${mk(l, search && SEARCH_WORD[q])}${b ? `<span class="s-bd">${b}</span>` : ''}${k === 'updates' && unread ? '<span class="s-dot-u" title="Update available"></span>' : ''}</div>`).join('')}`).join('') : `<div class="s-nomatch">No matching settings.</div>`}</aside>`;
};
// search sample: "key" finds these pages (the nav hides the rest)
export const SEARCH = { key: ['chat', 'accounts', 'ready', 'billing'] };
const SEARCH_WORD = { key: 'key' };

/** scope: label of the scope select; hint: what the scope means on this page. */
export const win = ({ active, search, unread, scope = 'Personal', hint, title, desc, body, bare, wide, dense, over = '' }) => `<div class="s-win">
<div class="s-top"><img src="img/c-top.png" width="1100" height="155" alt="Solvarium title row"></div>
<div class="s-body">${nav({ active, search, unread })}<div class="s-main">
<div class="s-scope"><b>Scope</b>${sl(scope, 190)}<span>${hint}</span></div>
<div class="s-scroll"><div class="s-col${wide ? ' wide' : ''}${dense ? ' dense' : ''}">${bare ? body : pageHd(title, desc) + body}</div></div></div></div>
<div class="s-stat"><img src="img/c-status.png" width="1100" height="15" alt="Status bar"></div>${over}</div>`;

// ---------------------------------------------------------------- aside (kit layout, source tag CHS)
const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
export const STORIES = [];
const aside = ({ must, motion, stories, where }) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${stories.map(([id, st, tx, today, miss]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">CHS</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${tx}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${today} · <b>Missing:</b> ${miss}</span>` : today ? `<span class="today">Where today: ${today}</span>` : ''}</div>`).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;

/** One board. views: [{ id, label, html }]; refs: { note, shots: [{ n, cap }] } (crops in project/ref/crops). Returns the exported array item. */
export function mkBoard({ id, slug, title, name, ext, lives, views, side, refs, start, grow = 0, wh = 0, H }) {
  const s = start || views[0].id, shots = refs.shots, rows = Math.ceil(shots.length / 3), h = H || 1600 + 64 + rows * 330 + grow + wh;
  side.stories.forEach(([sid, st, tx, today, miss, src]) => STORIES.push({ id: sid, st, t: tx, today, miss, src, board: id }));
  const hd = `<div class="hd"><div class="hdt"><span class="ey"><span class="tier">SETTINGS</span>${id} · CHS · ${name.toUpperCase()}</span><h1 class="ttl">${title}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext">Lives in: ${lives}</p></div>${views.length < 2 ? '' : `<div class="vw vs" role="group" aria-label="States">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div>`}</div>`;
  const swaps = views.map((v, i) => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${i === views.findIndex(x => x.id === s) ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');
  const refHtml = `<section class="refs" style="height:${rows * 330 + 40}px"><h3>Reference: the original UI <span>${refs.note}</span></h3><div class="refg">${shots.map(r => `<figure><img src="ref/crops/ref-${r.n}.png" alt="${r.cap}" loading="lazy"><figcaption>${r.cap}</figcaption></figure>`).join('')}</div></section>`;
  const body = `<div class="board" style="height:${h}px">${hd}<div class="rw"><div class="win" style="height:auto">\n${swaps}\n</div>${aside(side)}</div>${refHtml}</div>`;
  const logic = `state = { v: '${s}' };\nrenderVals() {\nconst v = this.state.v;\nreturn { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };\n}`;
  let html = page(`${id} ${name}`, body, logic, 1640, h);
  html = html.replace('<link rel="stylesheet" href="alice.css">', '<link rel="stylesheet" href="alice.css">\n<link rel="stylesheet" href="settings.css">');
  return { id, slug, title: `${id} · ${name}`, tier: 'Settings', html, logic, h };
}
