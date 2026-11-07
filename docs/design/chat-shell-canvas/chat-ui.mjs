// Shared pieces for boards CH01-CH06 (worker A): page shell, markers, Home chrome, composer, aside and the board maker.
// Look = Solvarium Home canvas (chat.css). One sample throughout: user Rina, org Riverside Build Co, project Riverside Depot.
import { ROWS, BOARD_NAMES } from './chat-rows.mjs';

export const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="chat.css">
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

// D12: real vendor mark in a white tile (img/vendor-*.svg, img/solvarium-mark.svg for Auto); no mark file = the letter tile
const VM = { auto: ['solvarium-mark', 'Solvarium Auto', ' sv'], anthropic: ['vendor-anthropic', 'Anthropic', ''], openai: ['vendor-openai', 'OpenAI', ''], deepseek: ['vendor-deepseek', 'DeepSeek', ''], gemini: ['vendor-gemini', 'Google Gemini', ''], openrouter: ['vendor-openrouter', 'OpenRouter', ''], meta: ['vendor-meta', 'Meta', ''] };
export const vkey = (s) => /^auto/i.test(s) ? 'auto' : /^(claude|anthropic)/i.test(s) ? 'anthropic' : /^(gpt|openai$)/i.test(s) ? 'openai' : /^deepseek/i.test(s) ? 'deepseek' : /^(gemini|google)/i.test(s) ? 'gemini' : /^openrouter/i.test(s) ? 'openrouter' : /^(llama|meta)/i.test(s) ? 'meta' : '';
export const vmk = (s, letter, big = '') => { const v = VM[vkey(s)]; return v ? `<span class="c-mk${big} v${v[2]}" role="img" aria-label="${v[1]}"><img src="img/${v[0]}.svg" alt=""></span>` : `<span class="c-mk${big}">${letter}</span>`; };
export const ic = (n, cls = '') => `<img src="img/ic-${n}.svg" width="16" height="16" alt=""${cls ? ` class="${cls}"` : ''}>`;
const G = { // small stroke glyphs, currentColor
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
  skill: '<path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 18.5 12 15.6 7 18.5l1.2-5.7L4 9l5.8-.7L12 3z"/>', chevr: '<path d="M9 6l6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>', coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3H15"/>',
};
export const gl = (n, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none">${G[n]}</svg>`;

// ---- markers (board-anatomy.md section 2). Notes are window-level and positioned by the caller, so no clip hides them.
export const nw = (inner, style = '', tag = 'div') => `<${tag} class="isnew" style="${style}"><span class="newtag">NEW</span>${inner}</${tag}>`;
export const pt = (inner, style = '', tag = 'div') => `<${tag} class="part" style="${style}"><span class="parttag">PARTIAL</span>${inner}</${tag}>`;
const at = (x, y, w) => `left:${x}px;top:${y}px${w ? `;width:${w}px` : ''}`;
export const note = (x, y, html, w) => `<div class="note" style="${at(x, y, w)}">${html}</div>`;
export const pnote = (x, y, exists, missing, w = 270) => `<div class="note pn" style="${at(x, y, w)}"><b>Exists:</b> ${exists} · <b>Missing:</b> ${missing}</div>`;

// ---- Home chrome: real title row, rail and status bar captures, the Home menu bar (HomeTab.jsx MenuBar) and the side menu
const FILE = [
  ['New', [['plus', 'New project']]], ['Open', [['folder', 'Open from storage', 'Ctrl+O'], ['file', 'Open a file', 'Ctrl+Shift+O'], ['list', 'Windows and layouts', 'Shift+F5']]],
  ['Open a recent schedule', [['pick', 'Riverside Depot — new build']]], ['Import', [['import', 'Import wizard'], ['import-t', 'Import from text', 'F4']]],
  ['Save and export', [['file', 'Save version', 'Ctrl+S'], ['arrow', 'Export'], ['file', 'Print preview', 'Ctrl+P']]], ['Close', [['err', 'Close project']]],
];
const mi = ([i, t, k]) => i === 'pick' ? `<button type="button" class="pk" aria-haspopup="listbox">${ic('folder')}${t}${ic('chev', 'cv')}</button>` : `<button type="button" class="mi">${i ? ic(i) : ''}${t}${k ? `<kbd>${k}</kbd>` : ''}</button>`;
export const menuBar = (side = true) => `<div class="mb"><div class="mbt" role="tablist" aria-label="Home menu"><button type="button" class="tg" aria-expanded="${side}" aria-label="Side menu">${ic('list')}Side menu</button>${['File', 'Connections', 'Skedy', 'View', 'Help', 'Quick access'].map((t, i) => `<button type="button" role="tab" aria-selected="${i === 0}">${t}</button>`).join('')}</div><div class="mbp" role="tabpanel" aria-label="File">${FILE.map(([g, it]) => `<div class="grp"><div class="gi3">${it.map(mi).join('')}</div><span class="gl">${g}</span></div>`).join('')}<p class="mbd">Start, open, bring in and send out a schedule.<button type="button" class="lnk">More about this tab ${ic('arrow')}</button></p></div></div>`;
const smr = (i, t, n, cls = '') => `<button type="button" class="smr${cls ? ' ' + cls : ''}">${i}<span>${t}</span>${n != null ? `<i>${n}</i>` : ''}</button>`;
export const chatRow = (t, o = {}) => `<button type="button" class="smr${o.on ? ' on' : ''}">${o.pin ? gl('pin', 12).replace('<svg ', '<svg class="pin" ') : ''}<span>${t}</span>${o.run ? '<b class="run" title="Skedy is working"></b>' : ''}${o.more ? '<i class="mo">···</i>' : ''}</button>`;
export const sideMenu = ({ chats, setup = '', schedules = true, fold = true }) => `<nav class="c-sm" id="home-side" aria-label="Home side menu">${chats}`
  + (schedules ? `<div class="smc">${ic('chev')}Schedules</div>${smr(ic('folder'), 'Riverside Depot — new build', 30)}` : '')
  + (fold ? `<div class="smc">${ic('chev')}Places</div><div class="smc">${ic('chev')}Add-ins</div><div class="smc">${ic('chev')}Alerts and what is new</div>` : '') + setup
  + `<div class="smf"><span class="av">R</span><span class="wn">Riverside Build Co</span><span class="sg" role="group" aria-label="Language"><button type="button" aria-pressed="true">EN</button><button type="button" aria-pressed="false">ID</button></span></div></nav>`;
export const homeV = (inner, { side = '', extra = '', h = 920 } = {}) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar(!!side)}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail">${side}<main class="pgc"><div class="col">${inner}</div></main></div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar">${extra}</div>`;
export const hello = (line, ctx) => `<div class="hello"><h1 class="hi">${line || 'Good afternoon, Rina'}</h1><p class="ctx">${ctx || '<b>Riverside Depot — new build</b> · 30 activities · data date 15-Jul-24'}</p></div>`;
export const starts = () => `<section class="sec" aria-label="Start from"><div class="sh"><span class="cap">Start from</span><button type="button" class="lnk">More in Assist ${ic('arrow')}</button></div><div class="starts"><button type="button" class="sb">${ic('import')}Import a schedule</button><button type="button" class="sb">${ic('health')}Schedule health</button><button type="button" class="sb">${ic('crit')}Critical path</button></div></section>`;

const HINT_TXT = 'AI can make mistakes - check important info · <kbd>Enter</kbd> to send · <kbd>Shift+Enter</kbd> for new line';
const HINT = `<p class="c-hint" style="margin:0">${HINT_TXT}</p>`;
// ---- composer. m = markers on or off. Billing row sits inside the card (CMP-09..11), the long hint line under it (CMP-01).
export function composer({ mode = 'credits', model = 'Auto', modelKind = 'single', skill = '', web = 'off', text = '', ready = false, m = false, bal = '240 credits', status, cost = '', hint = true, locked = false, above = '', ph, sched = 'Riverside Depot — new build', pop = '', pa = false } = {}) {
  const attach = `<button type="button" class="ib" aria-label="Attach a schedule file">${ic('clip')}</button>`;
  const modelHtml = `<button type="button" class="ch${modelKind === 'multi' ? ' on' : ''}" aria-haspopup="listbox">${modelKind === 'multi' ? '<span class="c-mk">3</span>' : vmk(model, model[0])}${model}${ic('chev', 'cv')}</button>`;
  const model1 = m ? pt(modelHtml, 'display:inline-flex', 'span') : modelHtml;
  const skillHtml = modelKind === 'multi' ? '' : `<button type="button" class="ch${skill ? ' on' : ''}" aria-haspopup="menu">${gl('skill')}${skill || 'Skill'}${ic('chev', 'cv')}</button>`;
  const skill1 = skillHtml && m ? nw(skillHtml, 'display:inline-flex', 'span') : skillHtml;
  const webHtml = modelKind === 'multi' ? '' : `<button type="button" class="ib${web === 'on' ? ' on' : ''}" aria-label="Web search${web === 'lock' ? ', locked on the Free plan' : ''}" aria-pressed="${web === 'on'}"${web === 'lock' ? ' style="color:var(--dim)"' : ''}>${gl(web === 'lock' ? 'lock' : 'globe')}</button>`;
  const web1 = webHtml && m ? nw(webHtml, 'display:inline-flex', 'span') : webHtml;
  const send = `<button type="button" class="bt"${ready ? '' : ' disabled'}>${ready ? ic('send') : ''}Send</button>`;
  const seg = `<span class="c-seg${locked ? ' lk' : ''}" role="group" aria-label="Billing"><button type="button" aria-pressed="${mode === 'credits'}">${gl('coin')}Use Solvarium credits</button><button type="button" aria-pressed="${mode === 'key'}">${gl('key')}Use my API key</button></span>`;
  const seg1 = m ? nw(seg, 'display:inline-flex', 'span') : seg;
  const stat = status || (mode === 'credits' ? `<button type="button" class="c-chip"><i></i>${bal}</button>` : `<button type="button" class="c-chip ok"><i></i>OpenRouter · sk-or-…a1F9 · Connected</button>`);
  const stat1 = m ? nw(stat, 'display:inline-flex', 'span') : stat;
  return `${above}<div class="cmp rel"><textarea class="tx" aria-label="Message Skedy" placeholder="${ph || 'Ask Skedy about this schedule, or drop a schedule file here'}">${text}</textarea><div class="cf">${pa ? pt(attach, 'display:inline-flex', 'span') : attach}<button type="button" class="ch" aria-haspopup="listbox">${ic('folder')}${sched}${ic('chev', 'cv')}</button>${model1}${skill1}${web1}<span class="hint"></span>${send}</div><div class="c-bill">${seg1}<span class="grow"></span>${cost ? `<span class="c-mono">${cost}</span>` : ''}${stat1}</div>${pop}</div>${hint ? (m ? pt(HINT, 'display:block;margin:8px auto 0;width:fit-content;padding:9px 8px 2px') : `<p class="c-hint">${HINT_TXT}</p>`) : ''}`;
}

// ---- aside: four cards, Stories derived from ROWS so the board, the PRD matrix and the Index agree
const STAT = { built: 'Built', partial: 'Partial', new: 'New' };
export const storiesOf = (board) => ROWS.filter(r => r[1] === board);
const aside = (board, { must, motion, where, open = [] }) => `<div class="aside">
<div class="card" style="grid-area:a"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card" style="grid-area:b"><span class="lbl">Motion</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}<div class="m"><span>Reduce Motion</span><span>No transition: panels, sheets and toasts appear and go at once.</span></div></div></div>
<div class="card" style="grid-area:s"><span class="lbl">Stories</span><div class="stories">${storiesOf(board).map(([id, , st, tx, src, ex, mi2]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="srcl">${src}</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${tx}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${ex}. <b>Missing:</b> ${mi2}.</span>` : ''}</div>`).join('')}</div></div>
<div class="card" style="grid-area:c"><span class="lbl">Where it lives</span><div class="where">${where.map(x => `<span>${x}</span>`).join('')}${open.length ? `<span class="lbl" style="margin-top:6px">Open owner decisions</span>${open.map(x => `<span>${x}</span>`).join('')}` : ''}</div></div>
</div>`;

const refStrip = ({ note: n, shots }) => `<section class="refs"><h3>Reference: the original UI <span>${n}</span></h3><div class="refg">${shots.map(r => `<figure><img src="ref/crops/ref-${r.n}.png" alt="${r.cap}"><figcaption>${r.cap}</figcaption></figure>`).join('')}</div></section>`;

// ---- board maker. winH is the window height; h is the board height (tuned from the render, see HEIGHTS in boards-chat.mjs)
export function mkBoard({ id, slug, title, ext, lives, states, start, winH, h, must, motion, where, open, refs }) {
  const name = BOARD_NAMES[id], s = start || states[0].id;
  const hd = `<div class="hd"><div class="hdt"><span class="ey"><span class="tier">Home chat</span>${id} · CHS · ${name.split(':')[0].toUpperCase()}</span><h1 class="ttl">${title}</h1><p class="ext"><b>Extends:</b> ${ext}</p><p class="ext"><b>Lives in:</b> ${lives}</p></div>${states.length < 2 ? '' : `<div class="vw vs" role="group" aria-label="States">${states.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div>`}</div>`;
  const swaps = states.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.id === s ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');
  const body = `<div class="board" style="height:${h}px">${hd}<div class="win" style="height:${winH}px">\n${swaps}\n</div>${aside(id, { must, motion, where, open })}${refStrip(refs)}</div>`;
  const logic = `state = { v: '${s}' };\nrenderVals() {\nconst v = this.state.v;\nreturn { ${states.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };\n}`;
  return { id, slug, title: `${id} · ${name}`, tier: 'Home chat', html: page(`${id} ${name}`, body, logic, 1640, h), logic, h };
}
