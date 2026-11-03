// Writes the CPA canvas (community plugins and agent doors, PRD docs/plans/community-plugins-agent.prd.md) into project/.
// Design source, not part of the app. Version 2 (2026-11-03, owner review): the board format of the Milestone feature-windows canvas
// (window on the left; What it must show, Motion, Stories and Where it lives on the right), uiux A2 components (project/a2.css, read from
// the uiux previews by a2dump.mjs), clear box outlines, and the placement checked against zzTakeOff: Store on the Add-ins tab's own page,
// Community as its own top tab, an installed plugin window as its own top tab, agent access in Settings.
// Numbers on the fragnet and progress boards are live output of app/src/agent/analysisLive.js on the construction demo.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));

writeFileSync(R + '/cpa.css', String.raw`/* CPA boards: board frame (Milestone canvas format) + Solvarium overrides of the A2 neutral tokens */
:root[data-skin="neutral"]{--accent:#0A7473;--line:#D4D4D4;--line-strong:#A3A3A3}
*{box-sizing:border-box}
button{font:inherit;color:inherit;cursor:default}
.board{width:1640px;height:1500px;padding:48px 56px;background:#ECEEF1;font-family:var(--font);color:#171717;font-size:13px;line-height:1.4;display:flex;flex-direction:column;gap:22px;overflow:hidden}
.hd{display:flex;align-items:flex-end;gap:24px}
.hdt{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.ey{display:flex;align-items:center;gap:10px;font:500 11.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;color:#525252}
.tier{font:600 11px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;padding:5px 9px;border-radius:99px;background:#0A7473;color:#fff}
.tier.later{background:#525252}
.ttl{margin:0;font-size:36px;line-height:42px;font-weight:600;letter-spacing:-.8px}
.ext{margin:0;font-size:14px;color:#525252}.ext b{color:#171717;font-weight:600}
.vw{display:inline-flex;gap:2px;padding:3px;border-radius:8px;background:#fff;border:1px solid #A3A3A3}
.vw button{height:30px;padding:0 14px;border:0;border-radius:6px;background:transparent;font-size:13px;font-weight:500;color:#525252}
.vw button[aria-pressed=true]{background:#171717;color:#fff}
.rw{display:flex;gap:36px;align-items:flex-start;flex:1;min-height:0}
.win{width:1100px;height:1240px;flex:none;background:#fff;border:1px solid #A3A3A3;border-radius:8px;box-shadow:0 24px 60px -30px rgba(23,27,38,.45);overflow:hidden;position:relative}
.v{width:100%;height:100%;display:flex;flex-direction:column}
.v>img{display:block}
.chrome-top{position:relative;flex:none;height:56px}
.chrome-top img{display:block}
.mid{flex:1;min-height:0;display:flex}
.rail{flex:none;width:18px;background:#F8F8F8;border-right:1px solid #DEDEDE;overflow:hidden}
.rail img{display:block}
.pg{flex:1;min-width:0;overflow:hidden;background:var(--canvas);padding:16px;display:flex;flex-direction:column;gap:14px;position:relative}
/* annotations (F14 format): yellow outline + NEW pill = new; dark note = how to use it */
.isnew{outline:2px solid #EAB308;outline-offset:2px;border-radius:6px;position:relative}
.newtag{position:absolute;top:-10px;left:8px;background:#FACC15;color:#171717;font:700 9.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.1em;padding:3px 6px;border-radius:99px;z-index:2}
.note{position:absolute;max-width:270px;background:#123B3A;color:#fff;font-size:11.5px;line-height:16px;padding:7px 10px;border-radius:8px;box-shadow:0 8px 20px -8px rgba(23,27,38,.5);z-index:3}
.note b{color:#FACC15;font-weight:600}
.note code{font:500 10.5px ui-monospace,Consolas,monospace;color:#A7F3D0}
.box.isnew{overflow:visible}
.today{font:500 11px/15px ui-monospace,Consolas,monospace;color:#0A5C5B;background:#EEF7F6;border:1px solid #BFDCDA;border-radius:5px;padding:4px 6px;margin-top:3px}
.newtabs{position:absolute;top:34px;display:flex;gap:3px}
.newtab{height:20px;padding:0 5px;display:flex;align-items:center;font:500 8.8px/1 Inter,'Segoe UI',sans-serif;color:#404040;background:#fff;outline:1.5px solid #EAB308;outline-offset:-1px;border-radius:3px;white-space:nowrap}
.newtab.on{color:#171717;font-weight:600;box-shadow:inset 0 -2px 0 #0A7473}
.unsel{position:absolute;top:49px;height:7px;background:#fff}
.aside{width:392px;flex:none;display:flex;flex-direction:column;gap:14px}
.card{background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.lbl{font:600 10.5px/1.2 ui-monospace,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:#525252}
.must{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;line-height:17px}
.motion{display:flex;flex-direction:column;gap:6px;font-size:12.5px;line-height:17px}
.motion .m{display:flex;gap:8px}.motion .m span:first-child{font:600 11px ui-monospace,Consolas,monospace;color:#0A7473;white-space:nowrap;min-width:84px}
.stories{display:flex;flex-direction:column}
.sto{display:flex;flex-direction:column;gap:2px;border-top:1px solid #E5E5E5;padding:6px 0}
.sti{display:flex;align-items:center;gap:8px}
.sid{font:600 11.5px ui-monospace,Consolas,monospace}
.src{font:600 10px/1 ui-monospace,Consolas,monospace;padding:3px 6px;border-radius:5px;background:#F2F2F2;color:#525252}
.stat{margin-left:auto;font:600 10.5px/1 ui-monospace,Consolas,monospace;padding:3px 7px;border-radius:99px}
.stat.built{background:#ECF8F0;color:#166534;border:1px solid #BBE3C8}
.stat.partial{background:#FDF6E3;color:#854D0E;border:1px solid #EFD9A0}
.stat.new{background:#0A7473;color:#fff}
.stat.later{background:#E5E5E5;color:#404040}
.stt{font-size:12.5px;line-height:17px}
.where{font-size:12.5px;line-height:17px;display:flex;flex-direction:column;gap:4px}
.where b{font-weight:600}
/* body pieces in the A2 look: same tokens, clear 1px outlines */
.box{background:var(--surface);border:1px solid var(--line-strong);border-radius:6px;display:flex;flex-direction:column;overflow:hidden}
.bar{min-height:38px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);font-size:13px}
.bar strong{font-weight:600}
.bar .sp{flex:1}
.cnt{height:18px;padding:0 6px;border-radius:4px;background:var(--track);border:1px solid var(--line);font-size:11px;font-weight:600;line-height:16px;color:var(--ink)}
.dim{color:var(--ink-dim)}
.body{padding:12px;display:flex;flex-direction:column;gap:10px}
.b2{height:28px;padding:0 10px;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line-strong);border-radius:4px;background:var(--surface);font-weight:600;font-size:12px;white-space:nowrap}
.b2.go{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.b2[aria-disabled=true]{color:var(--ink-off);border-color:var(--line)}
.acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.acts .sp{flex:1}
.tbl{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}
.tbl th{height:30px;padding:0 10px;text-align:left;font-size:11.5px;font-weight:500;color:var(--ink-dim);border-bottom:1px solid var(--line-strong);background:color-mix(in srgb,var(--ink) 2%,var(--surface))}
.tbl td{height:34px;padding:0 10px;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tbl .num{text-align:right;font-variant-numeric:tabular-nums}
.st{display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:12px}
.st::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.st.ok{color:var(--ok)}.st.no{color:#B91C1C}.st.off{color:var(--ink-faint);font-weight:400}
.mono{font-family:ui-monospace,'Cascadia Mono',Consolas,monospace;font-size:12px;line-height:18px;white-space:pre-wrap;background:color-mix(in srgb,var(--ink) 3%,var(--surface));border:1px solid var(--line);border-radius:4px;padding:10px 12px;margin:0;color:var(--ink)}
.term{font-family:ui-monospace,'Cascadia Mono',Consolas,monospace;font-size:12.5px;line-height:19px;white-space:pre-wrap;background:#0A0A0A;color:#E5E5E5;border:1px solid #404040;border-radius:6px;padding:14px 16px;margin:0}
.term b{color:#7DD3C8;font-weight:500}
.kv{display:flex;gap:28px}.kv div{display:flex;flex-direction:column}.kv span{font-size:11.5px;color:var(--ink-dim)}.kv b{font-size:17px;line-height:24px;font-weight:600;font-variant-numeric:tabular-nums}
.fld{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--ink-dim)}
.inp{height:30px;border:1px solid var(--line-strong);border-radius:4px;padding:0 9px;display:flex;align-items:center;font-size:13px;color:var(--ink);background:var(--surface)}
.g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.gl{display:grid;grid-template-columns:130px 1fr;gap:7px 12px;align-items:center;font-size:12.5px}
.gb{height:16px;border-radius:3px;background:var(--accent);display:inline-block;vertical-align:middle}
.gb.f{background:#EAB308}.gb.g{background:var(--line)}
.alert{border:1px solid #F5C2C2;background:#FDECEC;border-radius:6px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.alert b{color:#B91C1C}
.tabs2{display:flex;gap:18px;border-bottom:1px solid var(--line);padding:0 12px;height:36px;align-items:stretch}
.tabs2 span{display:flex;align-items:center;font-size:13px;font-weight:500;color:var(--ink-dim);border-bottom:2px solid transparent}
.tabs2 span.on{color:var(--ink);font-weight:600;border-bottom-color:var(--accent)}
.cvr{width:1640px;background:#ECEEF1;font-family:var(--font);color:#171717;padding:64px 80px;display:flex;flex-direction:column;gap:28px;overflow:hidden}
.cvr h1{margin:0;font-size:54px;line-height:62px;font-weight:600;letter-spacing:-1.2px}
.lead{margin:0;max-width:1180px;font-size:18px;line-height:28px;color:#404040}
.stl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.stl div{background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:16px 20px;display:flex;flex-direction:column;gap:2px}
.stl b{font-size:34px;line-height:40px;font-weight:600}.stl span{font-size:13px;color:#525252}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.blk{background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:18px 22px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:21px}
.blk h2{margin:0;font:600 11px/1.2 ui-monospace,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:#525252}
.blk ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px}
.idx{width:100%;border-collapse:collapse;background:#fff;border:1px solid #A3A3A3;border-radius:10px;overflow:hidden;font-size:13.5px}
.idx th{height:34px;padding:0 14px;text-align:left;font-size:12px;font-weight:500;color:#525252;border-bottom:1px solid #A3A3A3}
.idx td{padding:9px 14px;border-bottom:1px solid #E5E5E5;line-height:19px;vertical-align:top}
.idx a{color:#0A7473;font-weight:600;text-decoration:none}
`);

const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en" data-theme="light" data-skin="neutral">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="a2.css">
<link rel="stylesheet" href="cpa.css">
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

// ---------------------------------------------------------------- real chrome (captured from the app on :33033, 3 Nov 2026, Add-ins tab
// selected), scaled to the 1100 px window. Tabs the app does not have yet are drawn on top with a yellow NEW outline.
const K = 1100 / 1528, TAB_END = 826 * K;
const tabs = (extra = [], on = null) => (on ? `<span class="unsel" style="left:${(724 * K).toFixed(1)}px;width:${(64 * K).toFixed(1)}px"></span>` : '')
  + (extra.length ? `<span class="newtabs" style="left:${(TAB_END + 3).toFixed(1)}px">${extra.map(t => `<span class="newtab${t === on ? ' on' : ''}">${t}</span>`).join('')}</span>` : '');
const NEW = '<span class="newtag">NEW</span>';
const nw = (inner, style = '') => `<div class="isnew" style="${style}">${NEW}${inner}</div>`;
const note = (x, y, html, w = 270) => `<div class="note" style="left:${x}px;top:${y}px;max-width:${w}px">${html}</div>`;
const chrome = (inner, { extra = [], on = null, notes = [] } = {}) => `<div class="v"><div class="chrome-top"><img src="img/c-A-top.png" width="1100" height="56" alt="Title row and tab row">${tabs(extra, on)}</div><div class="mid"><div class="rail"><img src="img/c-A-rail.png" width="18" height="618" alt="Icon rail"></div><main class="pg">${inner}${notes.join('')}</main></div><img src="img/c-A-status.png" width="1100" height="17" alt="Status bar"></div>`;
const shot = (f, alt, w = 1528, h = 960) => `<div class="v" style="background:#fff"><img src="img/${f}.png" width="1100" height="${Math.round(h * 1100 / w)}" alt="${alt}"></div>`;
const text = (inner, notes = []) => `<div class="v" style="background:var(--canvas);padding:28px 32px;gap:16px;position:relative">${inner}${notes.join('')}</div>`;

const STAT = { built: 'Built', partial: 'Partial', new: 'New', later: 'Later' };
const STORIES = [];
const aside = ({ must, motion, stories, where }) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion (animate-ui)</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${stories.map(([id, st, t, today]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">CPA</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${t}</span>${today ? `<span class="today">Where today: ${today}</span>` : ''}</div>`).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const header = (code, tier, name, ext, views) => `<div class="hd"><div class="hdt"><span class="ey"><span class="tier${tier === 'LATER' ? ' later' : ''}">${tier}</span>${code} · ${tier === 'LATER' ? 'MILESTONE 4-5' : 'MVP'}</span><h1 class="ttl">${name}</h1><p class="ext">${ext}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
const logicOf = (views, start) => `state = { v: '${start}' };
renderVals() {
const v = this.state.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };
}`;
const swaps = (views) => views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.first ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');

const boards = [];
function board(file, code, tier, name, ext, views, side, start) {
  const s = start || views.find(v => v.id !== 'before').id;
  views.forEach(v => { v.first = v.id === s; });
  side.stories.forEach(([id, st, t, today]) => STORIES.push({ id, st, t, today, code, file: file + '.dc.html' }));
  const body = `<div class="board">${header(code, tier, name, ext, views)}<div class="rw"><div class="win">
${swaps(views)}
</div>${aside(side)}</div></div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s), 1640, 1500));
  boards.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, tier, name, ext });
}
const b2 = (t, go, dis) => `<button type="button" class="b2${go ? ' go' : ''}"${dis ? ' aria-disabled="true"' : ''}>${t}</button>`;
const fld = (l, v) => `<div class="fld">${l}<span class="inp">${v}</span></div>`;
const box = (title, inner, right = '') => `<section class="box"><div class="bar"><strong>${title}</strong>${right}</div><div class="body">${inner}</div></section>`;

// ---------------------------------------------------------------- A2 integrations screen as the Store of the Add-ins page
const cat = (n, c, on) => `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}"><span>${n}</span><small>${c}</small></button>`;
const appRow = (l, n, d, c, st, act) => `<tr><td style="width:46%;max-width:0"><div class="yr-integrations-t2__app-cell"><span class="yr-integrations-t2__logo" aria-hidden="true" style="color:var(--accent);background:color-mix(in srgb,var(--accent) 15%,transparent)">${l}</span><span style="min-width:0"><b>${n}</b><small>${d}</small></span></div></td><td class="yr-integrations-t2__dim">${c}</td><td><span class="yr-integrations-t2__st" data-s="${st === 'Installed' ? 'on' : 'off'}">${st}</span></td><td><span class="yr-integrations-t2__acts">${act}</span></td></tr>`;
const ibtn = (t, dis) => `<button type="button" class="yr-integrations-t2__btn"${dis ? ' disabled' : ''}>${t}</button>`;
const STORE_ROWS = [
  ['F', 'Fragnet and EOT kit', 'A delay event becomes a fragnet on a copy: finish shift, float used, draft EOT notice.', 'Contracts', 'Not installed', ibtn('Install')],
  ['P', 'Field progress capture', 'A field sheet (CSV, xlsx) matched to activities: actuals, %, refused rows.', 'Field', 'Not installed', ibtn('Install')],
  ['L', 'Three-week look-ahead', 'Look-ahead Gantt layout and a slip-one-week proposal.', 'Planning', 'Installed', ibtn('Open') + ibtn('Remove')],
  ['O', 'Offshore calendars', 'Marine and offshore working calendars.', 'Planning', 'Installed', ibtn('Open') + ibtn('Remove')],
  ['D', 'DCMA strict', 'The strict DCMA 14 check set.', 'Analysis', 'Not installed', ibtn('Install')],
  ['C', 'Critical path watcher', 'Home band: what changed on the critical path.', 'Analysis', 'Not installed', ibtn('Install')],
  ['Q', 'Productivity duration model', 'Quantity x rate x crew. Milestone 4.', 'Planning', 'Coming', ibtn('Follow')],
  ['W', 'Weather window planner', 'Workable-day calendars from a metocean table. Milestone 4.', 'Planning', 'Coming', ibtn('Follow')],
  ['M', 'Monthly report and narrative', 'S-curve, variance, draft narrative. Milestone 5.', 'Reports', 'Coming', ibtn('Follow')],
];
const store = `<div class="yr-integrations-t2"><div class="yr-integrations-t2__app" style="height:1110px;border-color:var(--line-strong)"><nav class="yr-integrations-t2__rail" aria-label="Add-ins"><div class="yr-integrations-t2__ws"><i aria-hidden="true">S</i>Add-ins</div><div><div class="yr-integrations-t2__lab">Store</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('All', 9, true)}${cat('Installed', 2)}${cat('Company store', 0)}</div></div><div><div class="yr-integrations-t2__lab">Categories</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('Planning', 5)}${cat('Contracts', 1)}${cat('Field', 1)}${cat('Analysis', 2)}${cat('Reports', 1)}</div></div><div><div class="yr-integrations-t2__lab">Build</div><div class="yr-integrations-t2__cats">${cat('Dev Tools', '')}${cat('Build with AI', '')}${cat('Company rules', '')}</div></div><div class="yr-integrations-t2__sum"><span><b>2</b> of 9 installed</span><div class="yr-integrations-t2__meter"><i style="width:22%"></i></div></div></nav><main class="yr-integrations-t2__main"><div class="yr-integrations-t2__head"><h2>Store</h2><span class="yr-integrations-t2__count">9</span><span class="yr-integrations-t2__dim">all add-ins</span></div><div class="yr-integrations-t2__tool"><label class="yr-integrations-t2__search"><input placeholder="Search add-ins" aria-label="Search add-ins"><kbd aria-hidden="true">/</kbd></label><label class="yr-integrations-t2__only"><input type="checkbox">Installed only</label><div class="yr-integrations-t2__keys" aria-hidden="true"><span><kbd>/</kbd> search</span><span><kbd>↵</kbd> open page</span></div></div><div class="yr-integrations-t2__scroll"><table class="yr-integrations-t2__table"><thead><tr><th scope="col">Add-in</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col"><span class="yr-integrations-t2__dim">Action</span></th></tr></thead><tbody>${STORE_ROWS.map(r => appRow(...r)).join('')}</tbody></table></div></main></div></div>`;

board('CP01-addins-store', 'CP01', 'MVP', 'Add-ins page: the Store with the five community plugins', 'Lives in: <b>Add-ins tab, its own page</b>. Today the Add-ins tab has no page and the Home body stays under it (Before).', [
  { id: 'before', label: 'Before', html: shot('b-addins', 'Today: Add-ins selected, the Home page stays under it') },
  { id: 'old', label: 'Store window today', html: shot('b-store', 'Today: the Store as a floating window') },
  { id: 'after', label: 'After', html: chrome(nw(store), { notes: [note(300, 640, '<b>Press /</b> to search; <b>Enter</b> on a row opens its plugin page (CP02).'), note(590, 640, '<b>Install</b> asks for your OK first (CP03). <b>Coming</b> rows offer Follow, never a dead Install.'), note(300, 720, '<b>Installed</b> lists what you added; <b>Remove</b> puts every store back as it was.')] }) },
], {
  must: ['The Add-ins tab opens its own page: Store, Installed, Company store, categories, and the Build group (Dev Tools, Build with AI, Company rules)', 'One row per add-in: name, one-line job, category, status, action', 'The five CPA plugins listed; the three later ones say Coming with Follow, never a dead Install', 'Search with / and Installed only, as the A2 integrations screen', 'Counts and the installed meter from the registry, never typed'],
  motion: [['Tabs', 'Category list: sliding highlight, 180 ms'], ['List', 'Rows fade in 4 px, 20 ms stagger, on filter'], ['Button', 'Install becomes a spinner, then Installed with a check'], ['Reduce Motion', 'Swap in place, no slide or stagger']],
  stories: [['CPA-001', 'new', 'Add-ins tab opens its own Store page'], ['CPA-002', 'new', 'The five plugins on the Store (two MVP, three Coming)'], ['CPA-003', 'built', 'Packs of today listed (F171 catalogue)', 'Add-ins tab > Store window (F171), or the command palette: Store']],
  where: '<span><b>zzTakeOff:</b> Plugin Store is its own page (/app/plugins), left nav All Plugins, Installed Plugins, Categories.</span><span><b>Solvarium:</b> the Add-ins tab exists; it gets that page. The Store window (F171) stays reachable from the palette.</span>',
});

// ---------------------------------------------------------------- CP02 plugin page
const copyBlock = `<pre class="mono"># CLI (from the repo today; one-line installer: host to pick)
node server/bridge/solv.mjs cpa fragnet --dataset construction --event "late permit" --days 10 --before A4
# MCP (Claude Code, Cursor, Hermes)
{ "mcpServers": { "solvarium": { "command": "node", "args": ["server/bridge/solv.mjs", "mcp"] } } }
# Tools: solv.cpa.fragnet · solv.cpa.progress · solv.cpa.help · solv.cpa.registry
# WebMCP (open tab, Settings > Agent access on): cpa_fragnet · cpa_progress · cpa_help</pre>`;
const included = `<table class="tbl"><thead><tr><th>Included</th><th>Kind</th><th>Placement</th></tr></thead><tbody><tr><td>Fragnet and EOT</td><td>Window</td><td>Top tab, Gantt row menu</td></tr><tr><td>cpa_fragnet</td><td>Agent tool</td><td>Chat, MCP, CLI, WebMCP</td></tr><tr><td>EOT notice</td><td>Report layout</td><td>Report · Export</td></tr></tbody></table>`;
const plugPage = `<div class="g2" style="grid-template-columns:1.15fr 1fr"><div class="isnew" style="display:flex;flex-direction:column;gap:12px">${NEW}
<section class="yr-integration-settings-t2" style="max-width:none;border-color:var(--line-strong)"><div class="yr-integration-settings-t2__bar"><span class="yr-integration-settings-t2__logo" aria-hidden="true" style="background:var(--accent)">F</span><span class="yr-integration-settings-t2__name">Fragnet and EOT kit</span><span class="yr-integration-settings-t2__state" data-on="0">Not installed</span></div><div class="yr-integration-settings-t2__rows"><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Version</span><span>cpa.fragnet 1.0.0 · Solvarium Community · MIT</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Works with</span><span>Day grid and P6 profiles</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">It may</span><span>Read the schedule and its CPM · Propose a change you accept · Save a file you click to export</span></div></div></section>
<div class="tabs2" style="background:var(--surface);border:1px solid var(--line-strong);border-radius:6px 6px 0 0"><span class="on">Overview</span><span>Discussion</span><span>Help</span><span>Release notes</span></div>
<div class="box" style="margin-top:-15px;border-radius:0 0 6px 6px"><div class="body"><span>Turn a delay event into a one-activity fragnet, insert it on a copy, show the finish shift, float used and a draft EOT notice. Nothing is written until you Accept.</span>${included}</div></div>
<div class="acts">${b2('Install', true)}${b2('Try on the demo')}${b2('Ask for help')}</div></div>
<div class="box isnew">${NEW}<div class="bar"><strong>Copy for agent</strong><span class="sp"></span>${b2('Copy block', true)}</div><div class="body">${copyBlock}<span class="dim">Plain text, no key. Tool names come from server/bridge/registry.json.</span></div></div></div>`;
board('CP02-plugin-page', 'CP02', 'MVP', 'Plugin page with Overview, Discussion, Help and Copy for agent', 'Lives in: <b>Add-ins page, a row opens its page</b>. One page per plugin, the zzTakeOff detail layout in the A2 settings look.', [
  { id: 'before', label: 'Before', html: shot('b-store', 'Today: a Store card opens the install dialog; there is no page per plugin') },
  { id: 'after', label: 'After', html: chrome(plugPage, { notes: [note(16, 700, '<b>Copy block</b> copies plain text for Claude Code, Cursor or Hermes; no key inside.'), note(300, 700, '<b>Discussion</b> opens the plugin channel in the Community tab (CP06).'), note(584, 700, '<b>Try on the demo</b> runs it on the construction demo; nothing is saved.')] }) },
], {
  must: ['Name, version, author, licence, profiles it works with', 'It may: the scopes in plain words (scopeText)', 'Tabs Overview, Discussion (its Community thread), Help, Release notes', 'Included: windows, agent tools, report layouts and where each is placed', 'Copy for agent: CLI line, MCP config, tool names; no secret', 'Install, Try on the demo, Ask for help'],
  motion: [['Tabs', 'Underline slides between tabs (util/motion.js), 200 ms'], ['Copy', 'Copied check replaces the icon for 1.2 s'], ['Reduce Motion', 'Underline jumps, no slide']],
  stories: [['CPA-004', 'new', 'Plugin page with tabs and Included list'], ['CPA-005', 'new', 'Copy for agent block (uiux.yraveragehub.io pattern)']],
  where: '<span><b>zzTakeOff:</b> detail page with tabs Overview / Discussion, INCLUDED panel, RELEASE NOTES.</span><span><b>Solvarium:</b> same page inside Add-ins; Discussion links the plugin channel of the Community tab.</span>',
});

// ---------------------------------------------------------------- CP03 install consent
const consent = `<div class="yr-permission-request-t2" style="max-width:560px"><section class="yr-permission-request-t2__card" style="border-color:var(--line-strong)"><div class="yr-permission-request-t2__bar"><strong>Install Fragnet and EOT kit</strong><span class="yr-permission-request-t2__pending">Needs your OK</span><span class="yr-permission-request-t2__id">cpa.fragnet 1.0.0</span></div><dl class="yr-permission-request-t2__fields"><dt>Author</dt><dd><span class="yr-permission-request-t2__agent"><span class="yr-permission-request-t2__av" aria-hidden="true">S</span>Solvarium Community</span></dd><dt>Access</dt><dd>Read the schedule; propose changes</dd><dt>Scope</dt><dd><span class="yr-permission-request-t2__scope"><span class="yr-permission-request-t2__verb" data-v="read">read</span><span>schedule:read</span></span> <span class="yr-permission-request-t2__scope"><span class="yr-permission-request-t2__verb" data-v="write">propose</span><span>schedule:propose</span></span></dd><dt>Will</dt><dd><ul class="yr-permission-request-t2__list"><li>Add a Fragnet and EOT tab and a Gantt row menu entry</li><li>Show a proposal you Accept or discard</li></ul></dd><dt>Will not</dt><dd><ul class="yr-permission-request-t2__list yr-permission-request-t2__list--not"><li>Change the schedule without your Accept</li><li>Reach the internet</li></ul></dd></dl><div class="yr-permission-request-t2__acts"><button type="button" class="yr-permission-request-t2__btn yr-permission-request-t2__btn--go">Install</button><button type="button" class="yr-permission-request-t2__btn">Cancel</button></div></section></div>`;
board('CP03-install', 'CP03', 'MVP', 'Install consent and a clean uninstall', 'Lives in: <b>Add-ins page, Install on a row or the plugin page</b>. A2 permission request; the org policy can require an admin.', [
  { id: 'before', label: 'Before', html: shot('b-store', 'Today: the install dialog of the Store window (PLG-012)') },
  { id: 'after', label: 'After', html: chrome(`<div class="g2"><div class="isnew">${NEW}${consent}</div>${box('After install', `<span>The Fragnet and EOT tab appears after Community; the row menu gains "Fragnet from this activity". Remove in Installed puts every store back byte for byte (PLG-010).</span><div class="acts">${b2('Open the tab', true)}${b2('Remove')}</div>`)}</div>`, { notes: [note(16, 560, '<b>Install</b> needs your OK; a company store can require an admin to approve.'), note(300, 560, '<b>Remove</b> in Installed restores every store byte for byte (PLG-010).')] }) },
], {
  must: ['What it may and will not do, in plain words, before anything installs', 'Scopes with their tier (read, propose)', 'Org policy: admin approval when the company store says so', 'Remove leaves every store byte-identical'],
  motion: [['Dialog', 'Fade + scale 0.98 to 1, 160 ms; focus on Install'], ['Toast', 'Installed toast slides up 8 px, Undo for 6 s'], ['Reduce Motion', 'Fade only']],
  stories: [['CPA-006', 'built', 'Consent dialog and policy (PLG-012, F172)', 'Store window > Install opens the consent dialog; company policy in Connectors (F172)'], ['CPA-007', 'new', 'Consent in the A2 permission look with Will / Will not']],
  where: '<span><b>zzTakeOff:</b> install dialog then a disclaimer, from the store page.</span><span><b>Solvarium:</b> from the Add-ins page; the tab it adds sits in the top tab row.</span>',
});

// ---------------------------------------------------------------- CP04 fragnet tab
const FR = `Completion 21/11/2024 → 05/12/2024 (+10 wd).
Fragnet draft: late permit 10 wd; tie-ins A3 → F1, F1 → A4.
Float used: none. Critical path 15 activities before, 15 after.
Entitlement 10 wd by prospective TIA (MIP 3.6/3.7). Assumptions to check: durations and
tie-ins as stated; liability not assessed; concurrent delay not netted off; no mitigation.
Recovery A14 10 → 1 wd · A7 9 → 8 wd recovers 10 of 10 wd.`;
const notice = `DRAFT FOR REVIEW — not a notice until you edit and send it.
Subject: Notice of delay event — late permit
The event "late permit" holds up A4 Bulk excavation — zone A.
On the current programme (rev 1) the prospective impact is
10 working days to completion (21/11/2024 → 05/12/2024).
Method: prospective TIA (MIP 3.6/3.7). Liability is not assessed.
[Contract clause and wording: yours]`;
const gantt = `<div class="gl"><span>A3 Site clearing</span><span><i class="gb" style="width:72px;margin-left:60px"></i></span><span>F1 late permit</span><span><i class="gb f" style="width:120px;margin-left:132px"></i></span><span>A4 Bulk exc. A</span><span><i class="gb g" style="width:96px;margin-left:132px"></i> <i class="gb" style="width:96px;margin-left:24px"></i></span><span>Completion</span><span class="dim">21/11/2024 → 05/12/2024</span></div>`;
const fragnet = (needs) => `<div class="g3">${fld('Event', 'late permit')}${fld('Working days', needs ? '—' : '10')}${fld('Holds up', 'before A4 Bulk excavation — zone A')}</div>` + (needs
  ? `<div class="alert" role="alert"><b>A fragnet needs the delay in working days</b><span>Say it in one line, for example "fragnet: late steel delivery, 8 days before A4". Nothing is assumed.</span></div>`
  : `${nw(box('Impact on a copy', `${gantt}<pre class="mono">${FR}</pre>`, '<span class="sp"></span><span class="cnt">TIA prospective</span>'))}<div class="g2">${nw(box('Draft EOT notice', `<pre class="mono">${notice}</pre><div class="acts">${b2('Export .docx')}${b2('Copy')}</div>`, '<span class="sp"></span><span class="dim">export needs a click</span>'))}<div class="yr-approval-card-t2" style="border-color:var(--line-strong)"><div class="yr-approval-card-t2__bar"><strong>Proposal</strong><span class="yr-approval-card-t2__count">not applied</span></div><div class="yr-approval-card-t2__body"><p class="yr-approval-card-t2__what">Insert fragnet F1 late permit (10 wd) between A3 and A4</p><div class="yr-approval-card-t2__facts"><div><span>By</span><b>cpa.fragnet</b></div><div><span>Finish</span><b>+10 wd</b></div><div><span>Undo</span><b>one step</b></div></div><p class="yr-approval-card-t2__why">Accept inserts it in this update as one undo step. Save as delay event keeps it in Forensics · TIA instead.</p></div><div class="acts" style="padding:0 14px 14px">${b2('Accept', true)}${b2('Discard')}${b2('Save as delay event')}</div></div></div>`)
  + `<div class="acts">${b2('Preview', !needs)}<span class="sp"></span>${b2('Ask for help')}</div>`;
board('CP04-fragnet', 'CP04', 'MVP', 'Fragnet and EOT kit: its own tab after install', 'Lives in: <b>its own top tab, "Fragnet and EOT"</b>, plus the Gantt row menu. Numbers are live output of today\'s TIA fragnet code on the construction demo.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: the same answer comes only as a chat reply in Assist') },
  { id: 'needs', label: 'Needs input', html: chrome(fragnet(true), { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [note(16, 300, '<b>A missing value is named</b>: fill Working days and press Preview. Nothing is assumed.')] }) },
  { id: 'after', label: 'Result', html: chrome(fragnet(false), { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [note(16, 760, '<b>Type the event</b>, or right-click an activity in the Gantt: <b>Fragnet from this activity</b> fills Holds up.'), note(300, 760, '<b>Hover a bar</b> to see its old and new dates; the yellow bar F1 is the fragnet.'), note(584, 760, '<b>Accept</b> inserts F1 as one undo step; <b>Ctrl+Z</b> takes it back.')] }) },
], {
  must: ['Event, working days, the activity it holds up', 'A missing value is named, nothing is assumed (draftFragnet need list)', 'Split bars: fragnet F1 and the moved activities, completion before and after', 'TIA text: float used, critical path, entitlement with its assumptions, recovery', 'Draft EOT notice, neutral, "draft for review", export on a click', 'Proposal: Accept = one undo step; or save as a delay event'],
  motion: [['Bars', 'Impacted bars slide right to their new start, spring 300 / 30'], ['Counter', 'Completion date and +wd count up on Preview'], ['Popover', 'Activity picker: fade + 4 px rise, 140 ms'], ['Reduce Motion', 'Bars and numbers swap in place']],
  stories: [['CPA-010', 'partial', 'Fragnet from a delay event: one core for every door', 'Assist chat: type "fragnet: late permit, 10 days before A4"; terminal: solv cpa fragnet; MCP: solv.cpa.fragnet. No tab yet'], ['CPA-011', 'partial', 'Draft EOT notice, neutral template', 'solv cpa fragnet returns the notice text (field notice); no Export .docx yet'], ['CPA-012', 'new', 'Fragnet and EOT tab (needs a PLG-002 structural edit row)']],
  where: '<span><b>zzTakeOff:</b> an installed plugin adds ONE new top tab after Community (Project Schedule).</span><span><b>Solvarium:</b> the same: a placement "top tab" for an extension window; also the Gantt row menu and the chat.</span>',
}, 'after');

// ---------------------------------------------------------------- CP05 progress tab
const progTable = `<table class="tbl"><thead><tr><th style="width:70px">Row id</th><th>Activity</th><th class="num" style="width:60px">%</th><th style="width:110px">Start</th><th style="width:110px">Finish</th><th style="width:150px">Result</th></tr></thead><tbody><tr><td>A2</td><td>Mobilise &amp; site setup</td><td class="num">100</td><td>15/07/2024</td><td>19/07/2024</td><td><span class="st ok">Complete</span></td></tr><tr><td>A3</td><td>Site clearing</td><td class="num">50</td><td>22/07/2024</td><td>—</td><td><span class="st ok">Active, 3 left</span></td></tr><tr><td>ZZ9</td><td class="dim">no match</td><td class="num">10</td><td>—</td><td>—</td><td><span class="st no">Refused: unknown</span></td></tr></tbody></table>`;
const progress = (empty) => empty
  ? box('field-return-empty.csv', `<div class="alert" role="alert"><b>The return reports no progress</b><span>Every progress cell is empty. Fill % complete, actual start or finish, then drop it again. Your open project was not changed.</span></div>`)
  : `${nw(box('field-return-week-30.csv', `<div class="kv"><div><span>Rows</span><b>3</b></div><div><span>Matched</span><b>2</b></div><div><span>Refused</span><b>1</b></div><div><span>Status date</span><b>22/07/2024</b></div><div><span>Changes</span><b>8</b></div></div>${progTable}`, '<span class="sp"></span><span class="cnt">preview</span>'))}<div class="g2">${box('Preview text (same on every door)', `<pre class="mono">Progress as of 22/07/2024 (partial): 8 changes on 2 activities.
- A2 status — → Complete · actStart 15/07/2024 · actFinish 19/07/2024
- A3 status — → Active · actStart 22/07/2024 · remain 3
Refused: ZZ9 (unknown activity).
Preview only: nothing is changed in the schedule.</pre>`)}${box('Accept', `<span>Propose update puts it in the proposal list; Accept commits "Progress as of 22/07/2024" as one undo step (progressLive).</span><div class="acts">${b2('Propose update', true)}${b2('Download refused rows')}${b2('Ask for help')}</div>`)}</div>`;
board('CP05-progress', 'CP05', 'MVP', 'Field progress capture: its own tab after install', 'Lives in: <b>its own top tab, "Field progress"</b>, plus Import and drop on Home. Rows are matched, refused rows are named, nothing changes until Accept.', [
  { id: 'before', label: 'Before', html: shot('b-import', 'Today: a sheet goes through the schedule import dialog unless it is attached in the chat') },
  { id: 'after', label: 'Preview', html: chrome(progress(false), { extra: ['Community', 'Field progress'], on: 'Field progress', notes: [note(16, 700, '<b>Drop a .csv or .xlsx</b> field sheet on this tab or on Home: it previews here, nothing changes.'), note(300, 700, '<b>Hover a refused row</b> to see why; <b>Download refused rows</b> gives them back as a CSV.'), note(584, 700, '<b>Propose update</b>, then <b>Accept</b>: one named undo step, Progress as of 22/07/2024.')] }) },
  { id: 'empty', label: 'Nothing reported', html: chrome(progress(true), { extra: ['Community', 'Field progress'], on: 'Field progress', notes: [note(16, 200, '<b>Fill % complete</b>, an actual start or finish, then drop the sheet again.')] }) },
], {
  must: ['Drop or pick CSV / xlsx; the sheet name and status date', 'Counts: rows, matched, refused, changes', 'One row per sheet row: activity, %, actual start and finish, result', 'Refused rows with the reason; download them', 'Same preview text from the CLI, MCP and WebMCP', 'Propose, then Accept = one named undo step'],
  motion: [['List', 'Rows appear as they are matched, 20 ms stagger'], ['Counter', 'Matched and Refused count up'], ['Dropzone', 'Outline pulses once on drag over'], ['Reduce Motion', 'All rows at once']],
  stories: [['CPA-020', 'partial', 'Progress preview from a field sheet: one core for every door', 'Assist chat: attach the sheet with the paperclip or paste the table; terminal: solv cpa progress --csv @sheet.csv. No tab yet'], ['CPA-021', 'partial', 'Refused rows listed with reasons and download', 'solv cpa progress lists refused rows with the reason; no Download yet'], ['CPA-022', 'new', 'Field progress tab (needs a PLG-002 progress edit row)']],
  where: '<span><b>zzTakeOff:</b> plugin windows are top tabs; imports also sit in toolbar placements.</span><span><b>Solvarium:</b> its own top tab after install; Solvarium for Excel reuses the matcher.</span>',
});

// ---------------------------------------------------------------- CP06 community tab
const channel = (n, on, c = '') => `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}"><span>${n}</span><small>${c}</small></button>`;
const post = (t, ch, st, n, ex) => `<tr><td style="width:52%;max-width:0"><div class="yr-integrations-t2__app-cell"><span style="min-width:0"><b>${t}</b><small>${ex}</small></span></div></td><td class="yr-integrations-t2__dim">${ch}</td><td><span class="yr-integrations-t2__st" data-s="${st === 'Answered' ? 'on' : 'off'}">${st}</span></td><td class="yr-integrations-t2__dim">${n}</td></tr>`;
const community = `<div class="yr-integrations-t2"><div class="yr-integrations-t2__app" style="height:1110px;border-color:var(--line-strong)"><nav class="yr-integrations-t2__rail" aria-label="Community"><div class="yr-integrations-t2__ws"><i aria-hidden="true">C</i>Community</div><div><div class="yr-integrations-t2__lab">Channels</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${channel('All channels', true, 24)}${channel('Q &amp; A', false, 9)}${channel('Feature requests', false, 6)}${channel('Bug reports', false, 4)}${channel('Product updates', false, 3)}</div></div><div><div class="yr-integrations-t2__lab">Plugins</div><div class="yr-integrations-t2__cats">${channel('Fragnet and EOT kit', false, 3)}${channel('Field progress capture', false, 2)}${channel('Developers, AI and MCP', false, 5)}</div></div></nav><main class="yr-integrations-t2__main"><div class="yr-integrations-t2__head"><h2>All channels</h2><span class="yr-integrations-t2__count">24</span><span class="yr-integrations-t2__dim">recent posts across every channel</span></div><div class="yr-integrations-t2__tool"><label class="yr-integrations-t2__search"><input placeholder="Search posts" aria-label="Search posts"><kbd aria-hidden="true">/</kbd></label><label class="yr-integrations-t2__only"><input type="checkbox">My posts</label><span style="flex:1"></span>${b2('New post', true)}</div><div class="tabs2"><span class="on">All</span><span>Planned</span><span>Under review</span><span>In progress</span><span>Completed</span><span>Ready to test</span></div><div class="yr-integrations-t2__scroll"><table class="yr-integrations-t2__table"><thead><tr><th scope="col">Post</th><th scope="col">Channel</th><th scope="col">Status</th><th scope="col">Replies</th></tr></thead><tbody>${post('Fragnet tie-in on an SS successor', 'Fragnet and EOT kit', 'Open', 2, 'The fragnet ties FS to a successor that has an SS link. Repro pack attached.')}${post('Refused rows: activity codes with a prefix', 'Field progress capture', 'Answered', 4, 'My sheet uses "ACT-A2"; the matcher refuses it.')}${post('Connect Claude Code over MCP', 'Developers, AI and MCP', 'Answered', 6, 'Which command starts the MCP server from the repo?')}${post('Weather windows from a metocean CSV', 'Feature requests', 'Planned', 11, 'Hs limits per vessel, workable days per month.')}${post('Float on SF links after a recalc', 'Q &amp; A', 'Ready to test', 3, 'Fix is in the next release; please test on your copy.')}</tbody></table></div></main></div></div>`;
board('CP06-community', 'CP06', 'MVP', 'Community: its own top tab with channels and plugin threads', 'Lives in: <b>its own top tab, "Community"</b>, as in zzTakeOff. Today Community opens as windows from Add-ins.', [
  { id: 'before', label: 'Before', html: shot('b-addins', 'Today: no Community tab; it opens as windows (F173-F177)') },
  { id: 'after', label: 'After', html: chrome(nw(community), { extra: ['Community'], on: 'Community', notes: [note(300, 680, '<b>Pick a plugin channel</b> to see only its threads; the Discussion tab of a plugin page opens it.'), note(590, 680, '<b>Ready to test</b>: open the post, test the fix on your copy, then reply.'), note(300, 760, '<b>New post</b> previews the anonymised repro pack before anything is sent.')] }) },
], {
  must: ['Channel list: All, Q &amp; A, Feature requests, Bug reports, Product updates', 'One channel per plugin, linked from its page (Discussion)', 'Status tabs: All, Planned, Under review, In progress, Completed, Ready to test', 'Search, My posts, New post', 'Posts show channel, status and replies; signed in only'],
  motion: [['Tabs', 'Status underline slides, 200 ms'], ['List', 'Posts cross-fade on channel change, 120 ms'], ['Composer', 'New post expands from the button, 180 ms'], ['Reduce Motion', 'Swap in place']],
  stories: [['CPA-032', 'new', 'Community as its own top tab'], ['CPA-033', 'built', 'Channels, posts, statuses, repro packs (COM-001..007)', 'Add-ins tab > Community windows (F173-F177)'], ['CPA-034', 'new', 'One channel per installed plugin']],
  where: '<span><b>zzTakeOff:</b> top tab bar Plans | Takeoff | Reports | <b>Community</b>; left channel sidebar; status tabs with Ready to Test.</span><span><b>Solvarium:</b> new top tab after Add-ins; the Community windows of today become its pages.</span>',
});

// ---------------------------------------------------------------- CP07 ask for help
const cited = `<article class="yr-cited-answer-t2" style="max-width:none;border-color:var(--line-strong)"><div class="yr-cited-answer-t2__bar"><strong>Answer</strong><span class="yr-cited-answer-t2__count">2</span><span class="yr-cited-answer-t2__hide-sm">sources</span></div><div class="yr-cited-answer-t2__body"><div><span class="yr-cited-answer-t2__label">Question</span><h3 class="yr-cited-answer-t2__q">Why is the fragnet tied A3 → F1 → A4?</h3></div><p class="yr-cited-answer-t2__text"><span><span class="yr-cited-answer-t2__sent" data-lit="1">"before A4" puts the delay between A4 and its predecessors, so each predecessor of A4 (here A3) drives F1 and F1 drives A4.</span><button type="button" class="yr-cited-answer-t2__ref" data-lit="1">1</button> </span><span><span class="yr-cited-answer-t2__sent">Say "after A4" to tie it to the successors instead.</span><button type="button" class="yr-cited-answer-t2__ref">2</button></span></p></div></article>`;
const postDraft = box('Post this question to Community · preview', `${fld('Channel', 'Fragnet and EOT kit')}${fld('Title', 'Fragnet tie-in on an SS successor')}<pre class="mono">Question: the fragnet ties FS to a successor that has an SS link.
Repro pack (anonymised): 3 activities renamed X1..X3, dates shifted,
no project name, no client code. 2 KB.</pre><div class="acts">${b2('Send', true)}${b2('Edit')}${b2('Cancel')}</div>`);
board('CP07-help', 'CP07', 'MVP', 'Ask for help: an answer with sources, or a post you preview', 'Lives in: <b>the plugin page (Help), the plugin tab, the chat, and every agent door</b>. Answers, never edits.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: questions go to the general chat, with no plugin context') },
  { id: 'answer', label: 'Answered', html: chrome(`<div class="g2" style="grid-template-columns:1.2fr 1fr">${nw(cited)}${box('Sources', `<span>1 · Fragnet and EOT kit help · Tie-ins</span><span>2 · Fragnet and EOT kit help · Before or after</span><div class="acts">${b2('Open help page')}${b2('Not answered')}</div>`)}</div>`, { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [note(16, 420, '<b>Hover a source number</b> to light its sentence; a click opens the help page.'), note(300, 420, '<b>Not answered</b> turns the question into a Community post you preview (next view).')] }) },
  { id: 'post', label: 'Not answered', html: chrome(`<div class="g2">${nw(postDraft)}${box('Guard', '<span>Nothing is posted until Send. The repro pack goes through the anonymiser and leak check (COM-002) first. The post lands in the plugin channel of the Community tab.</span>')}</div>`, { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [note(16, 420, '<b>Send</b> is the only step that posts; Edit or Cancel keeps it on your machine.')] }) },
], {
  must: ['The question, a short answer, numbered sources from the plugin help pages', 'Not answered: a Community post draft with an anonymised repro pack the person previews', 'Same help tool on chat, MCP, CLI, WebMCP (solv.cpa.help, cpa_help)', 'Never an edit'],
  motion: [['Citation', 'Source chip highlights its sentence on hover, 120 ms'], ['Sheet', 'Post preview slides in from the right, 220 ms'], ['Reduce Motion', 'No slide, highlight only']],
  stories: [['CPA-030', 'partial', 'Help tool answers from plugin help pages with sources', 'terminal: solv cpa help --question "..."; MCP: solv.cpa.help; not in the app chat yet'], ['CPA-031', 'partial', 'Unanswered becomes a Community post preview with a repro pack', 'solv.cpa.help returns the post draft (answered: false); no Send from the app yet']],
  where: '<span><b>zzTakeOff:</b> help is the Community (Q &amp; A, Developers / AI / MCP channels).</span><span><b>Solvarium:</b> the help tool first; Community last, in the plugin channel.</span>',
}, 'answer');

// ---------------------------------------------------------------- CP08 agent access settings
const sw = (on, label, help) => `<div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">${label}</span><div class="yr-integration-settings-t2__swrow"><button type="button" role="switch" aria-checked="${on}" class="yr-integration-settings-t2__sw"></button><span>${help}</span></div></div>`;
const access = `<div class="g2" style="grid-template-columns:1.1fr 1fr"><div class="isnew">${NEW}<form class="yr-integration-settings-t2" style="max-width:none;border-color:var(--line-strong)"><div class="yr-integration-settings-t2__bar"><span class="yr-integration-settings-t2__logo" aria-hidden="true" style="background:var(--accent)">A</span><span class="yr-integration-settings-t2__name">Agent access</span><span class="yr-integration-settings-t2__state" data-on="1">MCP on</span></div><div class="yr-integration-settings-t2__rows">${sw(true, 'MCP relay', 'An assistant connects through this tab after you approve it')}${sw(false, 'WebMCP', 'Off. A browser agent may use this tab (Chrome WebMCP). This browser: not supported')}${sw(true, 'Read-only', 'New connections can view, not propose')}</div><fieldset class="yr-integration-settings-t2__rows" style="border-top:1px solid var(--line)"><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Connected</span><span>No AI assistants are connected.</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Tools</span><span>sol_* reads and propose · cpa_fragnet · cpa_progress · cpa_help. No install, deploy, commit or download tool.</span></div></fieldset></form></div>
<div style="display:flex;flex-direction:column;gap:12px"><div class="yr-tool-call-card-t2" data-status="success"><div class="yr-tool-call-card-t2__head" style="border:1px solid var(--line-strong);border-radius:6px"><code class="yr-tool-call-card-t2__name">cpa_fragnet</code><span class="yr-tool-call-card-t2__sum">late permit, 10 wd before A4 → +10 wd</span><span class="yr-tool-call-card-t2__meta"><span class="yr-tool-call-card-t2__dot" aria-hidden="true"></span><span>webmcp</span></span></div></div>${box('Audit', '<span>Every call is a row: agent:&lt;name&gt;, tool, argument digest, result. Revoke forces a new approval.</span>')}</div></div>`;
board('CP08-agent-access', 'CP08', 'MVP', 'Agent access: MCP relay and WebMCP switch in Settings', 'Lives in: <b>Settings, Agent access</b>, as zzTakeOff puts MCP / AI agents in Settings. WebMCP is off by default.', [
  { id: 'before', label: 'Before', html: text(`<div class="box"><div class="bar"><strong>Today</strong></div><div class="body">MCP connections live in the F173 window (tab relay, approve, revoke). There is no WebMCP and no single Agent access page.</div></div>`) },
  { id: 'after', label: 'After', html: chrome(access, { notes: [note(16, 560, '<b>Turn WebMCP on</b>, then a browser agent sees the tools of this tab only. Off by default.'), note(300, 560, '<b>Revoke</b> drops a connection; its next call needs your approval again.'), note(584, 560, '<b>Read-only</b> on: new connections can read, not propose.')] }) },
], {
  must: ['MCP relay switch and the connected assistants with Revoke', 'WebMCP switch, default off, with the browser support status', 'Read-only default for new connections', 'The tool list the doors expose; no write, install or deploy tool', 'Audit row per call'],
  motion: [['Switch', 'Knob slides, spring 400 / 32'], ['Row', 'A new connection fades in at the top'], ['Reduce Motion', 'Switch flips without slide']],
  stories: [['CPA-042', 'built', 'MCP relay and tab tools (PLG-051, F173)', 'MCP connections window (F173), opened from Add-ins: approve, revoke'], ['CPA-043', 'partial', 'WebMCP tools behind a switch, default off', 'app/src/plugins/webmcp.js built and tested (test:cpa); no switch on screen yet'], ['CPA-044', 'new', 'One Agent access page in Settings']],
  where: '<span><b>zzTakeOff:</b> Settings > MCP / AI Agents: "only inside a browser tab you approve"; revoke.</span><span><b>Solvarium:</b> Settings > Agent access; the F173 window stays as the detail.</span>',
});

// ---------------------------------------------------------------- CP09 CLI
const repl = `$ node server/bridge/solv.mjs
solv> <b>tools cpa</b>
solv.cpa.fragnet    Fragnet impact and draft EOT notice
solv.cpa.progress   Field progress preview
solv.cpa.help       Ask for help (answers, never edits)
solv.cpa.registry   Plugins, tools and doors
solv> <b>cpa fragnet --dataset construction --event "late permit" --days 10 --before A4</b>
{ "ok": true, "finish": { "before": "2024-11-21", "after": "2024-12-05" }, "shiftWd": 10, ... }
solv> <b>exit</b>`;
board('CP09-cli', 'CP09', 'MVP', 'solv CLI: REPL, SKILL.md, registry file', 'Lives in: <b>the terminal</b> (and CI). CLI-Anything parity; the uiux one-line installer pattern once a host is picked.', [
  { id: 'before', label: 'Before', html: text(`<pre class="term">$ node server/bridge/solv.mjs
solv — Solvarium scheduling engine from the command line and over MCP
solv tools | solv help &lt;tool&gt; | solv &lt;tool&gt; --flags | solv mcp | solv serve | solv console | ...</pre><div class="box"><div class="bar"><strong>Today</strong></div><div class="body">CLI and MCP are built. No REPL, no SKILL.md, no registry file, no CPA tools.</div></div>`) },
  { id: 'after', label: 'After', html: text(`${nw(`<pre class="term">${repl}</pre>`)}<div class="g2">${box('server/bridge/SKILL.md', '<span>Front matter (name: solv), what each CPA tool does, the REPL, the exit codes. An agent loads it.</span>')}${box('server/bridge/registry.json', '<span>Plugins, tools and the doors that list them. <code>solv registry --write</code>; a test fails when it is stale.</span>')}</div>${box('Installer (pattern, host to pick)', '<pre class="mono">npx -y https://&lt;host&gt;/cli/solv-&lt;version&gt;.tgz add cpa.fragnet</pre>')}`, [note(32, 760, '<b>Type solv</b> alone in a terminal to open the REPL; <b>exit</b> leaves.'), note(320, 760, '<b>solv registry --write</b> refreshes registry.json; test:cpa fails when it is stale.'), note(608, 760, 'Inside the REPL <code>mcp</code>, <code>serve</code> and <code>console</code> are refused: start them from the shell.')]) },
], {
  must: ['Bare solv in a terminal opens the REPL; piped it prints help as today', 'tools cpa lists the CPA tools; quoted flags work', 'SKILL.md names every CPA tool and the REPL', 'registry.json generated, checked fresh by test:cpa', 'Same JSON as MCP and WebMCP for the same input'],
  motion: [['None', 'Terminal output only']],
  stories: [['CPA-040', 'built', 'solv cpa tools and the REPL', 'terminal: node server/bridge/solv.mjs opens the REPL; solv tools cpa'], ['CPA-041', 'built', 'SKILL.md and registry.json', 'server/bridge/SKILL.md, server/bridge/registry.json (solv registry --write)'], ['CPA-045', 'later', 'One-line installer (host: owner)']],
  where: '<span><b>uiux.yraveragehub.io:</b> npx -y …/cli/yravg-ui-0.2.0.tgz add all.</span><span><b>Solvarium:</b> node server/bridge/solv.mjs from the repo until a host is picked.</span>',
});

// ---------------------------------------------------------------- CP10-12 later
const later = (file, code, name, ext, inner, side) => board(file, code, 'LATER', name, ext, [
  { id: 'before', label: 'Before', html: text(`<div class="box"><div class="bar"><strong>Today</strong></div><div class="body">Not in the app. No pack, no tab.</div></div>`) },
  { id: 'after', label: 'Drawn', html: chrome(nw(inner), { extra: ['Community', name.split(' (')[0]], on: name.split(' (')[0] }) },
], side);
later('CP10-productivity', 'CP10', 'Productivity (milestone 4)', 'Durations from quantity x rate x crew. Drawn so the Store row is honest.',
  box('Productivity duration model', `<table class="tbl"><thead><tr><th>Activity</th><th class="num">Quantity</th><th>Unit</th><th class="num">Rate / crew day</th><th class="num">Crews</th><th class="num">Duration</th><th class="num">Today</th></tr></thead><tbody><tr><td>A7 Piling — zone A</td><td class="num">180</td><td>piles</td><td class="num">10</td><td class="num">2</td><td class="num">9 wd</td><td class="num">9 wd</td></tr><tr><td>A12 Ground slab A</td><td class="num">1,200</td><td>m²</td><td class="num">150</td><td class="num">1</td><td class="num">8 wd</td><td class="num">6 wd</td></tr></tbody></table><div class="acts">${b2('Propose durations', true)}${b2('Rate library')}</div>`),
  { must: ['Quantity, unit, rate, crews per activity', 'Proposed duration beside today\'s', 'Community rate library with a licence field'], motion: [['Counter', 'Duration recomputes as a sliding number']], stories: [['CPA-050', 'later', 'Productivity duration model']], where: '<span>Its own top tab after install; engine rule duration.model.</span>' });
later('CP11-weather', 'CP11', 'Weather windows (milestone 4)', 'Workable-day calendars from a metocean table, for offshore and marine work.',
  box('Weather window planner', `<div class="g3">${fld('Metocean table', 'synthetic-hs-2027.csv')}${fld('Limit Hs', '1.5 m')}${fld('Calendar', 'Marine ops 7d')}</div><div class="gl"><span>Jan</span><span><i class="gb" style="width:80px"></i><i class="gb g" style="width:60px"></i><i class="gb" style="width:100px"></i></span><span>Feb</span><span><i class="gb g" style="width:90px"></i><i class="gb" style="width:150px"></i></span></div><div class="acts">${b2('Propose calendar', true)}${b2('Risk P80')}</div>`),
  { must: ['Metocean table, limit, calendar', 'Workable windows per month', 'Calendar proposal after Accept (T2)'], motion: [['Bars', 'Windows grow from the left, 200 ms']], stories: [['CPA-051', 'later', 'Weather window planner']], where: '<span>Its own top tab after install; calendar.pack, risk.model.</span>' });
later('CP12-monthly', 'CP12', 'Monthly report (milestone 5)', 'S-curve, variance, critical path change and a draft narrative. Read only, export on a click. Numbers illustrative.',
  box('Monthly report · period Aug 2024', `<div class="kv"><div><span>Planned</span><b>18%</b></div><div><span>Earned</span><b>15%</b></div><div><span>Finish change</span><b>+5 wd</b></div><div><span>Critical joined</span><b>2</b></div></div><pre class="mono">DRAFT NARRATIVE — for review. Progress in August was 15% against 18% planned...</pre><div class="acts">${b2('Export report', true)}${b2('Ask: summarise this month')}</div>`),
  { must: ['Period KPIs, S-curve, variance', 'Draft narrative for review', 'Export on a click'], motion: [['Chart', 'S-curve draws left to right, 400 ms']], stories: [['CPA-052', 'later', 'Monthly report and narrative']], where: '<span>Its own top tab after install; report layout and dashboard tile.</span>' });

// ---------------------------------------------------------------- CP00 workflow: how to use the plugins and the agent doors
writeFileSync(R + '/cpa.css', String.raw`
.wf{width:1640px;height:1500px;background:#ECEEF1;font-family:var(--font);color:#171717;padding:56px 80px;display:flex;flex-direction:column;gap:22px;overflow:hidden}
.wf h1{margin:0;font-size:40px;line-height:48px;font-weight:600;letter-spacing:-.8px}
.lane{background:#fff;border:1px solid #A3A3A3;border-radius:10px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.lane h2{margin:0;font-size:17px;font-weight:600;display:flex;align-items:center;gap:10px}
.lane h2 span{font:600 10.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.1em;padding:4px 8px;border-radius:99px;background:#0A7473;color:#fff}
.steps{display:flex;align-items:stretch;gap:0}
.stp{flex:1;min-width:0;border:1px solid #D4D4D4;border-radius:8px;padding:10px 11px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;line-height:17px;background:#FCFCFC}
.stp .n{display:flex;align-items:center;gap:7px;font-weight:600;font-size:13px}
.stp .n i{font-style:normal;width:22px;height:22px;border-radius:50%;background:#171717;color:#fff;display:inline-flex;align-items:center;justify-content:center;font:600 11px ui-monospace,Consolas,monospace;flex:none}
.stp .w{font:500 10.5px/14px ui-monospace,Consolas,monospace;color:#525252}
.stp .ft{margin-top:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.arr{flex:none;width:22px;display:flex;align-items:center;justify-content:center;color:#737373;font-size:18px}
.chipb{font:600 10px/1 ui-monospace,Consolas,monospace;padding:3px 6px;border-radius:5px;background:#F2F2F2;color:#404040;border:1px solid #E5E5E5}
.wf .term{font-size:12px;line-height:18px}
`, { flag: 'a' });
const wstep = (n, t, d, where, codes, st, today) => `<div class="stp${st === 'new' ? ' isnew' : ''}">${st === 'new' ? NEW : ''}<div class="n"><i>${n}</i>${t}</div><span>${d}</span><span class="w">${where}</span>${today ? `<span class="today">Today: ${today}</span>` : ''}<div class="ft">${codes.map(c => `<span class="chipb">${c}</span>`).join('')}<span class="stat ${st}" style="margin-left:auto">${STAT[st]}</span></div></div>`;
const lane = (title, tag, steps) => `<section class="lane"><h2><span>${tag}</span>${title}</h2><div class="steps">${steps.map((s, i) => (i ? '<span class="arr" aria-hidden="true">→</span>' : '') + wstep(i + 1, ...s)).join('')}</div></section>`;
const planner = lane('The planner, in the app', 'PLANNER', [
  ['Open the Store', 'Click the Add-ins tab: the Store lists every add-in, the five community plugins among them.', 'Add-ins tab · Store page', ['CP01'], 'new', 'the Store window (F171), opened from Add-ins'],
  ['Read the plugin page', 'What it may do, what it includes, where it shows up, its Discussion and Help.', 'Add-ins · plugin page', ['CP02'], 'new'],
  ['Install', 'Approve the scopes (read, propose). Remove later puts everything back.', 'Add-ins · consent', ['CP03'], 'built', 'Store window > Install'],
  ['Work in its tab', 'Fragnet & EOT: event, days, activity. Field progress: drop the field sheet.', 'Top tab after Community', ['CP04', 'CP05'], 'partial', 'Assist chat: "fragnet: late permit, 10 days before A4" or attach the sheet'],
  ['Preview, then Accept', 'The proposal shows the finish shift. Accept = one undo step; Ctrl+Z takes it back.', 'Plugin tab · Proposal', ['CP04', 'CP05'], 'partial', 'chat preview; "commit progress ..." in the chat'],
  ['Ask for help', 'An answer with sources, or a Community post you preview before Send.', 'Plugin tab · Help · Community tab', ['CP07', 'CP06'], 'partial', 'solv cpa help; Community windows (F173-F177)'],
]);
const agentLane = lane('An AI agent (Claude Code, Cursor, Hermes, a browser agent)', 'AGENT', [
  ['Pick a door', 'Terminal: solv repl. MCP: solv mcp in the agent config. Browser: Settings > Agent access > WebMCP on.', 'Terminal · MCP config · Settings', ['CP09', 'CP08'], 'built', 'CLI and MCP built; WebMCP code built, switch not on screen'],
  ['Discover the tools', 'solv tools cpa, MCP tools/list, server/bridge/registry.json, SKILL.md.', 'solv tools cpa', ['CP09'], 'built'],
  ['Choose the schedule', '--dataset construction, or solv.project.import gives a p-id. WebMCP uses the open tab.', 'solv.project.import', ['CP09'], 'built'],
  ['Call a tool', 'solv.cpa.fragnet or solv.cpa.progress: the same JSON on every door (test:cpa).', 'solv.cpa.* · cpa_*', ['CP04', 'CP05'], 'built'],
  ['Hand over a proposal', 'The result carries the chat sentence or the preview. Nothing is written.', 'proposal.text · preview', ['CP04'], 'partial', 'paste the sentence in the Assist chat; tab Accept is new'],
  ['Not sure? Ask', 'solv.cpa.help answers with sources or returns a post draft. Never an edit.', 'solv.cpa.help · cpa_help', ['CP07'], 'built'],
]);
const doors = `<table class="idx"><thead><tr><th style="width:150px">Door</th><th style="width:300px">For</th><th>How to start</th><th style="width:120px">Status</th><th style="width:420px">Where today</th></tr></thead><tbody>
<tr><td><b>Plugin tab</b></td><td>The planner, after install</td><td>Add-ins > Install, then its top tab</td><td><span class="stat new">New</span></td><td>—</td></tr>
<tr><td><b>In-app chat</b></td><td>The planner</td><td>Assist: type the sentence or attach the sheet</td><td><span class="stat partial">Partial</span></td><td>fragnet and progress answers; help tool not wired yet</td></tr>
<tr><td><b>CLI</b></td><td>Scripts, CI, an agent in a terminal</td><td><code>node server/bridge/solv.mjs</code> (REPL)</td><td><span class="stat built">Built</span></td><td>solv cpa fragnet / progress / help / registry</td></tr>
<tr><td><b>MCP</b></td><td>Claude Code, Cursor, Hermes</td><td><code>solv mcp</code> (stdio) or <code>solv serve</code> (HTTP)</td><td><span class="stat built">Built</span></td><td>tools solv.cpa.*; tab relay in the MCP window (F173)</td></tr>
<tr><td><b>WebMCP</b></td><td>A browser agent on the open tab</td><td>Settings > Agent access > WebMCP on</td><td><span class="stat partial">Partial</span></td><td>app/src/plugins/webmcp.js, no switch on screen yet</td></tr>
</tbody></table>`;
writeFileSync(R + '/CP00-workflow.dc.html', page('CP00 Workflow', `<div class="wf"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">WORKFLOW</span>CP00 · START HERE</span><h1>How to use the community plugins and the agent doors</h1><p class="ext">Two ways in, one answer. The planner works in the app; an agent works through a door. Both end in a proposal the planner accepts in the app.</p></div>
${planner}${agentLane}
<div class="g2" style="grid-template-columns:1.5fr 1fr;gap:18px"><div style="display:flex;flex-direction:column;gap:10px"><span class="lbl">Which door when</span>${doors}</div><div style="display:flex;flex-direction:column;gap:10px"><span class="lbl">Try it now (terminal, from the repo)</span><pre class="term">$ node server/bridge/solv.mjs
solv> <b>tools cpa</b>
solv> <b>cpa fragnet --dataset construction --event "late permit" --days 10 --before A4</b>
solv> <b>cpa progress --dataset construction --csv @field-return.csv</b>
solv> <b>cpa help --question "why is the fragnet tied to A3?"</b>
solv> <b>exit</b></pre><div class="card"><span class="lbl">Rules on every door</span><ul class="must"><li>Read and propose only: no tool installs, deploys, commits or writes the schedule</li><li>The planner accepts in the app; Accept is one undo step</li><li>Same input, same answer on every door (test:cpa holds it)</li><li>Client schedules stay local; a Community post is anonymised and previewed first</li></ul></div></div></div></div>`, 'renderVals() { return {}; }', 1640, 1500));

// ---------------------------------------------------------------- cover, index
const nS = STORIES.length, cnt = (s) => STORIES.filter(x => x.st === s).length;
writeFileSync(R + '/Main.dc.html', page('CPA canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">MILESTONE 0</span>canvas version 3 · 3 Nov 2026</span><h1>Community plugins and agent doors</h1></div><p class="lead">Five community plugins on the Store, one loop (discover, install, propose, Accept, report, ask for help), and four doors on one schema: in-app agent, MCP, the solv CLI and WebMCP. PRD docs/plans/community-plugins-agent.prd.md.</p><div class="stl"><div><b>${boards.length}</b><span>boards</span></div><div><b>${nS}</b><span>stories</span></div><div><b>${cnt('built') + cnt('partial')}</b><span>built or partial today</span></div><div><b>${cnt('new')}</b><span>new in the MVP</span></div></div><div class="two"><div class="blk"><h2>Where things live (checked against zzTakeOff)</h2><ul><li>Store: the Add-ins tab gets its own page (zzTakeOff: Plugin Store page)</li><li>Community: its own top tab (zzTakeOff: Community tab)</li><li>An installed plugin window: its own top tab (zzTakeOff: Project Schedule tab)</li><li>Agent access: Settings (zzTakeOff: Settings > MCP / AI Agents)</li></ul></div><div class="blk"><h2>How to read a board</h2><ul><li>Left: the window, real Solvarium chrome captured on 3 Nov 2026; Before is the app today</li><li>Start with CP00 Workflow: the planner steps and the agent steps side by side</li><li>Yellow outline with a NEW pill: a tab or block that is new</li><li>Dark note in the window: how to use it (drop, hover, press)</li><li>Teal "Where today" line under a Built or Partial story: where to find it in the app or the terminal now</li><li>Right: What it must show, Motion (animate-ui), Stories, Where it lives</li><li>Body pieces are uiux A2 (tpl 2, neutral) with Solvarium teal; outlines 1 px #A3A3A3</li></ul></div><div class="blk"><h2>MVP (PRD 8)</h2><ul><li>Plugins 1 and 4: one core shared by every door</li><li>Help tool on every door; CLI REPL, SKILL.md, registry file</li><li>WebMCP read + propose behind a switch, default off</li></ul></div><div class="blk"><h2>Owner decisions open</h2><ul><li>Tabs: Community as a top tab; plugin windows as top tabs (new placement)</li><li>PLG-002 schema row for structural and progress proposals (plugin tabs)</li><li>Installer host; Hub card code</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 1180));
const IH = 220 + STORIES.length * 40 + STORIES.filter(x => x.today).length * 30;
writeFileSync(R + '/Index.dc.html', page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Story</th><th>What</th><th style="width:120px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.today ? `<div class="today">Where today: ${s.today}</div>` : ''}</td><td><span class="stat ${s.st}">${STAT[s.st]}</span></td><td><a href="${s.file}">${s.code}</a> ${boards.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const W = 1640, H = 1500, gx = 80, gy = 120;
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: 1180, title: 'Cover: Community plugins and agent doors' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every story and its board' }, 'CP00-workflow.dc.html': { x: 2 * (W + gx), y: 300, w: W, h: 1500, title: 'CP00 · Workflow: how to use the community plugins and the agent doors' } };
const tiers = [['Add-ins page: Store, plugin page, install (3 boards)', ['CP01', 'CP02', 'CP03']], ['Plugin tabs, Community tab and help (4 boards)', ['CP04', 'CP05', 'CP06', 'CP07']], ['Agent doors: Settings and CLI (2 boards)', ['CP08', 'CP09']], ['Later: milestones 4 and 5, drawn only (3 boards)', ['CP10', 'CP11', 'CP12']]];
const notes = { 'n-start': { x: 0, y: 0, text: 'CPA canvas: start here', kind: 'title1', maxW: 3 * W + 2 * gx } };
let y = 300 + Math.max(1500, IH) + 420;
tiers.forEach(([t, codes], k) => {
  notes['n-t' + k] = { x: 0, y: y - 300, text: t, kind: 'title1', maxW: 4 * W + 3 * gx };
  codes.forEach((c, i) => { const x = boards.find(q => q.code === c); b[x.file] = { x: i * (W + gx), y, w: W, h: H, title: x.title, is_interactive: true }; });
  y += H + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-03T08:20:00Z' }, title: 'Solvarium Community plugins and agent doors', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards, ' + STORIES.length + ' stories');
