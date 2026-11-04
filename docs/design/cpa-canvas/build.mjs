// Writes the CPA canvas (community add-ins and agent doors, PRD docs/plans/community-plugins-agent.prd.md) into project/.
// Design source, not part of the app. Version 2 (2026-11-03, owner review): the board format of the Milestone feature-windows canvas
// (window on the left; What it must show, Motion, Stories and Where it lives on the right), uiux A2 components (project/a2.css, read from
// the uiux previews by a2dump.mjs), clear box outlines, and the placement checked against zzTakeOff: Store on the Add-ins tab's own page,
// Community as its own top tab, an installed add-in window as its own top tab, agent access in Settings.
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
.part{outline:2px dashed #D97706;outline-offset:2px;border-radius:6px;position:relative}
.box.part{overflow:visible}
.parttag{position:absolute;top:-10px;left:8px;background:#FEF3C7;color:#92400E;border:1px solid #D97706;font:700 9.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.1em;padding:2px 6px;border-radius:99px;z-index:2}
.note.pn{border-left:4px solid #F59E0B}
.gap{font-size:12px;line-height:16px;color:#78350F;background:#FFFBEB;border:1px solid #FCD34D;border-radius:5px;padding:4px 6px;margin-top:3px}
.gap b{font-weight:600}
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
/* add-in window parts: GridCraft grid, header strip, pills, month bars (design doc 2026-11-03) */
.gc{border:1px solid var(--line-strong);border-radius:6px;background:var(--surface);overflow:hidden;flex:none}
.isnew>.gc,.part>.gc{overflow:hidden}
.gcbar{height:34px;display:flex;align-items:center;gap:8px;padding:0 10px;border-bottom:1px solid var(--line);font-size:12.5px}
.gcbar .sp{flex:1}
.gcl{font:600 9px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;padding:3px 5px;border-radius:4px;background:#E7F1EF;color:#0A5C5B;border:1px solid #BFDCDA}
.gc table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px}
.gc th,.gc td{border:1px solid #E1E1E1;height:26px;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}
.gc tr.gcL th{height:17px;font:500 9.5px ui-monospace,Consolas,monospace;color:#8A8A8A;background:#F6F6F6;text-align:center}
.gc thead tr:not(.gcL) th{background:#F1F5F4;font-weight:600;color:#262626;font-size:11.5px}
.gc tbody th,.gc thead th:first-child{background:#F6F6F6;color:#8A8A8A;font:500 9.5px ui-monospace,Consolas,monospace;text-align:center}
.gc td.n{text-align:right;font-variant-numeric:tabular-nums}
.gc td.calc{background:#F5F5F5;color:#404040}
.gc td.ed{background:#FFF8DB;box-shadow:inset 0 0 0 1px #EAB308}
.gc td.ok{color:#166534;font-weight:600}
.gc td.warn{background:#FFFBEB;color:#92400E}
.gc td.bad{background:#FDECEC;color:#B91C1C}
.gc td.sel{box-shadow:inset 0 0 0 2px #0A7473;font-weight:600}
.strip{display:flex;align-items:center;gap:8px;padding:7px 10px;background:var(--surface);border:1px solid var(--line-strong);border-radius:6px;font-size:13px;flex:none}
.strip .sp{flex:1}
.srcb{font:600 10px/1 ui-monospace,Consolas,monospace;padding:3px 6px;border-radius:99px;background:#E7F1EF;color:#0A5C5B;border:1px solid #BFDCDA;white-space:nowrap}
.srcb.sol{background:#F2F2F2;color:#404040;border-color:#D4D4D4}
.sw{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;white-space:nowrap}
.sw i{width:28px;height:16px;border-radius:99px;background:#D4D4D4;position:relative;display:inline-block}
.sw i::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff}
.sw i.on{background:var(--accent)}.sw i.on::after{left:14px}
.pill{display:inline-block;font:600 10.5px/1 ui-monospace,Consolas,monospace;padding:3px 6px;border-radius:5px;white-space:nowrap}
.pill.ok{background:#ECF8F0;color:#166534}.pill.warn{background:#FEF3C7;color:#92400E}.pill.bad{background:#FDECEC;color:#B91C1C}.pill.neu{background:#F2F2F2;color:#525252}
.mbars{display:flex;align-items:flex-end;gap:5px;height:150px;padding-top:6px;border-bottom:1px solid var(--line)}
.mbars span{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10.5px;color:var(--ink-dim)}
.mbars em{font-style:normal;font-size:9.5px}
.mbars b{display:flex;align-items:flex-end;gap:1px;height:100px;width:100%}
.mbars i{flex:1;background:var(--accent);border-radius:2px 2px 0 0;display:block}
.mbars i.p80{background:#7FB9B7}
.lh{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-left:4px solid var(--accent);background:#F6FAF9;font-size:12px}
.nflow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;flex:none;margin-top:4px}
.rel{display:grid;grid-template-columns:70px 1fr auto;gap:6px 12px;font-size:12.5px;align-items:center}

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
const PART = '<span class="parttag">PARTIAL</span>';
const pt = (inner, style = '') => `<div class="part" style="${style}">${PART}${inner}</div>`;
const pnote = (x, y, exists, missing, w = 290) => `<div class="note pn" style="left:${x}px;top:${y}px;max-width:${w}px"><b>Exists:</b> ${exists} · <b>Missing:</b> ${missing}</div>`;
const chrome = (inner, { extra = [], on = null, notes = [] } = {}) => `<div class="v"><div class="chrome-top"><img src="img/c-A-top.png" width="1100" height="56" alt="Title row and tab row">${tabs(extra, on)}</div><div class="mid"><div class="rail"><img src="img/c-A-rail.png" width="18" height="618" alt="Icon rail"></div><main class="pg">${inner}${notes.join('')}</main></div><img src="img/c-A-status.png" width="1100" height="17" alt="Status bar"></div>`;
const shot = (f, alt, w = 1528, h = 960) => `<div class="v" style="background:#fff"><img src="img/${f}.png" width="1100" height="${Math.round(h * 1100 / w)}" alt="${alt}"></div>`;
const text = (inner, notes = []) => `<div class="v" style="background:var(--canvas);padding:28px 32px;gap:16px;position:relative">${inner}${notes.join('')}</div>`;

const STAT = { built: 'Built', partial: 'Partial', new: 'New', later: 'Later' };
const STORIES = [];
const aside = ({ must, motion, stories, where }) => `<div class="aside">
<div class="card"><span class="lbl">What it must show</span><ul class="must">${must.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="card"><span class="lbl">Motion (animate-ui)</span><div class="motion">${motion.map(([a, b]) => `<div class="m"><span>${a}</span><span>${b}</span></div>`).join('')}</div></div>
<div class="card"><span class="lbl">Stories</span><div class="stories">${stories.map(([id, st, t, today, miss]) => `<div class="sto"><div class="sti"><span class="sid">${id}</span><span class="src">CPA</span><span class="stat ${st}">${STAT[st]}</span></div><span class="stt">${t}</span>${st === 'partial' ? `<span class="gap"><b>Exists:</b> ${today} · <b>Missing:</b> ${miss}</span>` : today ? `<span class="today">Where today: ${today}</span>` : ''}</div>`).join('')}</div></div>
<div class="card"><span class="lbl">Where it lives</span><div class="where">${where}</div></div>
</div>`;
const EXTENDS = { CP01: 'Add-ins tab page (built 307e37c1f: the Store window F171 inside the tab, panes and ribbon still around it)', CP13: 'Installed add-in windows (today: Gantt ribbon Add-ins group, palette) and mods (Home band, Mods F184)', CP02: 'New (add-in page); today a Store card opens the install dialog', CP03: 'Install consent dialog (PLG-012) of the Store window', CP04: 'Assist chat fragnet answer (agent/analysisLive.js) and Forensics · TIA', CP05: 'Assist chat progress preview (agent/progressAttach.js) and Import', CP06: 'Community windows (F173-F177)', CP07: 'New (cpa help tool); today the general Assist chat', CP08: 'MCP connections window (F173)', CP09: 'solv CLI (server/bridge/solv.mjs)', CP10: 'New (cpa.productivity)', CP11: 'New (cpa.weather)', CP12: 'New (cpa.monthly)' };
const header = (code, tier, name, ext, views) => `<div class="hd"><div class="hdt"><span class="ey"><span class="tier${tier === 'LATER' ? ' later' : ''}">${tier}</span>${code} · ${tier === 'LATER' ? 'MILESTONE 4-5' : 'MVP'}</span><h1 class="ttl">${name}</h1><p class="ext"><b>Extends:</b> ${EXTENDS[code]}</p><p class="ext">${ext}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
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
  side.stories.forEach(([id, st, t, today, miss]) => STORIES.push({ id, st, t, today, miss, code, file: file + '.dc.html' }));
  const body = `<div class="board">${header(code, tier, name, ext, views)}<div class="rw"><div class="win">
${swaps(views)}
</div>${aside(side)}</div></div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s), 1640, 1500));
  boards.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, tier, name, ext });
}
const b2 = (t, go, dis) => `<button type="button" class="b2${go ? ' go' : ''}"${dis ? ' aria-disabled="true"' : ''}>${t}</button>`;
const fld = (l, v) => `<div class="fld">${l}<span class="inp">${v}</span></div>`;
const box = (title, inner, right = '') => `<section class="box"><div class="bar"><strong>${title}</strong>${right}</div><div class="body">${inner}</div></section>`;

// ---------------------------------------------------------------- add-in window parts (design doc docs/superpowers/specs/2026-11-03-cpa-community-addins-design.md)
// Every table in an add-in window is a GridCraft grid (the F182 mount): column letters, row numbers, frozen header, cell states.
const COLS = 'ABCDEFGHIJKLMNOP';
const cell = (c) => typeof c === 'string' ? `<td>${c}</td>` : `<td class="${c.k || ''}">${c.v}</td>`;
const gc = (title, heads, rows, { w = [], right = '' } = {}) => `<div class="gc"><div class="gcbar"><span class="gcl">GRIDCRAFT</span><strong>${title}</strong><span class="sp"></span>${right}</div><table><colgroup><col style="width:30px">${heads.map((_, i) => `<col${w[i] ? ` style="width:${w[i]}px"` : ''}>`).join('')}</colgroup><thead><tr class="gcL"><th></th>${heads.map((_, i) => `<th>${COLS[i]}</th>`).join('')}</tr><tr><th>1</th>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r, j) => `<tr><th>${j + 2}</th>${r.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
const N = (v, k = '') => ({ v, k: ('n ' + k).trim() });
const C = (v, k = '') => ({ v, k: ('n calc ' + k).trim() });
const E = (v, k = '') => ({ v, k: ('ed ' + k).trim() });
const pill = (k, t) => `<span class="pill ${k}">${t}</span>`;
// Header strip of every add-in tab: source, version, Live preview switch (D5), Preview, the Excel round trip, Help.
const strip = (name, ver, live = true, extra = '', imp = true) => `<div class="strip"><span class="srcb">By Community</span><b>${name}</b><span class="dim">${ver}</span>${extra}<span class="sp"></span><span class="sw"><i class="${live ? 'on' : ''}"></i>Live preview</span>${b2('Preview', !live)}${b2('Export .xlsx')}${imp ? b2('Import .xlsx') : ''}${b2('Help')}</div>`;
const share = (sheet, what) => box('Community', `<span>Starter sheet <b>${sheet}</b>: ${what}</span><div class="acts">${b2('Share sheet')}${b2('Customize')}${b2('Open channel')}</div>`, '<span class="sp"></span><span class="dim">MIT · a fork is By your company</span>');
const proposal = (what, facts, why, acts) => `<div class="yr-approval-card-t2" style="border-color:var(--line-strong)"><div class="yr-approval-card-t2__bar"><strong>Proposal</strong><span class="yr-approval-card-t2__count">not applied</span></div><div class="yr-approval-card-t2__body"><p class="yr-approval-card-t2__what">${what}</p><div class="yr-approval-card-t2__facts">${facts.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div><p class="yr-approval-card-t2__why">${why}</p></div><div class="acts" style="padding:0 14px 14px">${acts}</div></div>`;
const applied = (label, n) => box('Applied', `<div class="kv"><div><span>Undo step</span><b>${label}</b></div><div><span>Written</span><b>${n}</b></div><div><span>Verified</span><b>${n} of ${n}</b></div></div><span>Read back after the write: every value matches. <b>Ctrl+Z</b> undoes the whole batch.</span>`, '<span class="sp"></span><span class="st ok">verified</span>');
const svgS = (pl, ea, w = 470, h = 170) => { const xs = (i) => 30 + i * (w - 40) / (pl.length - 1), ys = (p) => h - 20 - p * (h - 40) / 100; const path = (a) => a.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(p).toFixed(1)}`).join(' '); return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="S-curve: planned and earned percent"><line x1="30" y1="${h - 20}" x2="${w - 10}" y2="${h - 20}" stroke="#D4D4D4"/><line x1="30" y1="10" x2="30" y2="${h - 20}" stroke="#D4D4D4"/><path d="${path(pl)}" fill="none" stroke="#A3A3A3" stroke-width="2" stroke-dasharray="5 4"/><path d="${path(ea)}" fill="none" stroke="#0A7473" stroke-width="2.5"/><text x="${w - 12}" y="${(ys(pl[pl.length - 1]) - 6).toFixed(1)}" font-size="10.5" text-anchor="end" fill="#525252">Planned</text><text x="${(xs(ea.length - 1) + 6).toFixed(1)}" y="${(ys(ea[ea.length - 1]) + 4).toFixed(1)}" font-size="10.5" fill="#0A7473">Earned</text></svg>`; };
// Notes in a row under the content on the add-in boards, so none hides a control.
const sn = (html) => `<div class="note" style="position:static;max-width:none">${html}</div>`;
const spn = (e, m) => `<div class="note pn" style="position:static;max-width:none"><b>Exists:</b> ${e} · <b>Missing:</b> ${m}</div>`;
const flow = (...n) => `<div class="nflow">${n.join('')}</div>`;
const bars = (rows) => `<div class="mbars">${rows.map(([m, a, b]) => `<span><em>${a}%</em><b><i style="height:${a}px"></i><i class="p80" style="height:${b}px"></i></b>${m}</span>`).join('')}</div>`;

// ---------------------------------------------------------------- A2 integrations screen as the Store of the Add-ins page
const cat = (n, c, on) => `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}"><span>${n}</span><small>${c}</small></button>`;
const appRow = (l, n, d, c, st, act) => // n may carry a source badge (By Solvarium / By Community)
  `<tr><td style="width:46%;max-width:0"><div class="yr-integrations-t2__app-cell"><span class="yr-integrations-t2__logo" aria-hidden="true" style="color:var(--accent);background:color-mix(in srgb,var(--accent) 15%,transparent)">${l}</span><span style="min-width:0"><b>${n}</b><small>${d}</small></span></div></td><td class="yr-integrations-t2__dim">${c}</td><td><span class="yr-integrations-t2__st" data-s="${st === 'Installed' ? 'on' : 'off'}">${st}</span></td><td><span class="yr-integrations-t2__acts">${act}</span></td></tr>`;
const ibtn = (t, dis) => `<button type="button" class="yr-integrations-t2__btn"${dis ? ' disabled' : ''}>${t}</button>`;
const STORE_ROWS = [
  ['F', 'Fragnet and EOT kit <span class="srcb">By Community</span>', 'A delay event becomes a fragnet on a copy: finish shift, float used, draft EOT notice.', 'Contracts', 'Installed', ibtn('Open') + ibtn('Remove')],
  ['P', 'Field progress capture <span class="srcb">By Community</span>', 'A field sheet (CSV, xlsx) matched to activities: actuals, %, refused rows.', 'Field', 'Installed', ibtn('Open') + ibtn('Remove')],
  ['L', 'Three-week look-ahead <span class="srcb sol">By Solvarium</span>', 'Look-ahead Gantt layout and a slip-one-week proposal.', 'Planning', 'Not installed', ibtn('Install')],
  ['O', 'Offshore calendars <span class="srcb sol">By Solvarium</span>', 'Marine and offshore working calendars.', 'Planning', 'Not installed', ibtn('Install')],
  ['D', 'DCMA strict <span class="srcb sol">By Solvarium</span>', 'The strict DCMA 14 check set.', 'Analysis', 'Not installed', ibtn('Install')],
  ['C', 'Critical path watcher <span class="srcb sol">By Solvarium</span>', 'Shows on: Home, a band at the top. What changed on the critical path.', 'Analysis', 'Installed', ibtn('Go there') + ibtn('Remove')],
  ['Q', 'Productivity duration model <span class="srcb">By Community</span>', 'Quantity x rate x crew. Milestone 4.', 'Planning', 'Coming', ibtn('Follow')],
  ['W', 'Weather window planner <span class="srcb">By Community</span>', 'Workable-day calendars from a metocean table. Milestone 4.', 'Planning', 'Coming', ibtn('Follow')],
  ['M', 'Monthly report and narrative <span class="srcb">By Community</span>', 'S-curve, variance, draft narrative. Milestone 5.', 'Reports', 'Coming', ibtn('Follow')],
];
// v3 (owner, 4 Nov 2026): the Add-ins tab is a focused page (no ribbon, Navigator, Properties or bottom pane) and an installed add-in
// opens inside it from My add-ins (CP13). MINE = the installed add-ins of the sample: [letter, name, where it shows].
const MINE = [['F', 'Fragnet and EOT kit', 'here'], ['P', 'Field progress capture', 'here'], ['C', 'Critical path watcher', 'Home band']];
const mine = (on) => `<div class="isnew" style="padding:2px">${NEW}<div class="yr-integrations-t2__lab">My add-ins</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${MINE.map(([, n, w]) => cat(n, w === 'here' ? '' : w, n === on)).join('')}</div></div>`;
const store = `<div class="yr-integrations-t2"><div class="yr-integrations-t2__app" style="height:1110px;border-color:var(--line-strong)"><nav class="yr-integrations-t2__rail" aria-label="Add-ins"><div class="yr-integrations-t2__ws"><i aria-hidden="true">S</i>Add-ins</div><div><div class="yr-integrations-t2__lab">Store</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('All', 9, true)}${cat('Installed', 3)}${cat('Company store', 0)}</div></div>${mine(null)}<div class="isnew" style="padding:2px">${NEW}<div class="yr-integrations-t2__lab">Source</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('By Solvarium', 4)}${cat('By Community', 5)}${cat('By your company', 0)}</div></div><div><div class="yr-integrations-t2__lab">Categories</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('Planning', 5)}${cat('Contracts', 1)}${cat('Field', 1)}${cat('Analysis', 2)}${cat('Reports', 1)}</div></div><div><div class="yr-integrations-t2__lab">Build</div><div class="yr-integrations-t2__cats">${cat('Dev Tools', '')}${cat('Build with AI', '')}${cat('Company rules', '')}</div></div><div class="yr-integrations-t2__sum"><span><b>3</b> of 9 installed</span><div class="yr-integrations-t2__meter"><i style="width:33%"></i></div></div></nav><main class="yr-integrations-t2__main"><div class="yr-integrations-t2__head"><h2>Store</h2><span class="yr-integrations-t2__count">9</span><span class="yr-integrations-t2__dim">all add-ins</span></div><div class="yr-integrations-t2__tool"><label class="yr-integrations-t2__search"><input placeholder="Search add-ins" aria-label="Search add-ins"><kbd aria-hidden="true">/</kbd></label><label class="yr-integrations-t2__only"><input type="checkbox">Installed only</label><div class="yr-integrations-t2__keys" aria-hidden="true"><span><kbd>/</kbd> search</span><span><kbd>↵</kbd> open page</span></div></div><div class="yr-integrations-t2__scroll"><table class="yr-integrations-t2__table"><thead><tr><th scope="col">Add-in</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col"><span class="yr-integrations-t2__dim">Action</span></th></tr></thead><tbody>${STORE_ROWS.map(r => appRow(...r)).join('')}</tbody></table></div></main></div></div>`;

board('CP01-addins-store', 'CP01', 'MVP', 'Add-ins page: one Store, Community is a source', 'Lives in: <b>Add-ins tab, its own focused page</b>. Today (Before, 4 Nov) the Store sits inside the tab, with the ribbon, Navigator, Properties and bottom pane still around it.', [
  { id: 'before', label: 'Before', html: shot('b-addins-page', 'Today (4 Nov): the Store window inside the Add-ins tab, with the ribbon, Navigator, Properties and bottom pane around it') },
  { id: 'nopage', label: 'Before 3 Nov', html: shot('b-addins', 'Before 3 Nov: Add-ins selected, the Home page stays under it') },
  { id: 'old', label: 'Store window today', html: shot('b-store', 'Today: the Store as a floating window') },
  { id: 'after', label: 'After', html: chrome(pt(store), { notes: [note(300, 640, '<b>Press /</b> to search; <b>Enter</b> on a row opens its add-in page (CP02).'), note(590, 640, '<b>Install</b> asks for your OK first (CP03). <b>Coming</b> rows offer Follow, never a dead Install.'), note(300, 720, '<b>Installed</b> lists what you added; <b>Remove</b> puts every store back as it was.'), note(590, 720, '<b>Focused page</b>: on the Add-ins tab the ribbon, Navigator, Properties and bottom pane are hidden; the tab row and status bar stay.'), note(300, 800, '<b>Go there</b> on an add-in that lives elsewhere (a Home band) takes you to it; <b>Open</b> opens the add-in inside this tab (CP13).'), pnote(590, 800, 'the Store window F171 inside the Add-ins tab (307e37c1f): All / Installed / Company / Updates, categories, Source, Build, Follow, Shows on line (793c1d12d)', 'focused page (panes and ribbon hidden), table rows, My add-ins, Open inside, Go there, / to search')] }) },
], {
  must: ['The Add-ins tab is a focused page: no ribbon, Navigator, Properties or bottom pane; tab row and status bar stay', 'Left list: Store, My add-ins (NEW), Source, categories, and the Build group (Dev Tools, Build with AI, Company rules)', 'An add-in that lives elsewhere says where (Shows on) and offers Go there', 'One row per add-in: name, one-line job, category, status, action', 'The five CPA plugins listed; the three later ones say Coming with Follow, never a dead Install', 'Source filter and a badge on every row: one word, Add-in; Community is who made it', 'Search with / and Installed only, as the A2 integrations screen', 'Counts and the installed meter from the registry, never typed'],
  motion: [['Tabs', 'Category list: sliding highlight, 180 ms'], ['List', 'Rows fade in 4 px, 20 ms stagger, on filter'], ['Button', 'Install becomes a spinner, then Installed with a check'], ['Reduce Motion', 'Swap in place, no slide or stagger']],
  stories: [['CPA-001', 'partial', 'Add-ins tab opens its own Store page', 'the Store window F171 inside the Add-ins tab (307e37c1f)', 'focused page without the ribbon and panes, table rows'], ['CPA-060', 'new', 'Focused Add-ins page: ribbon, Navigator, Properties and bottom pane hidden on this tab'], ['CPA-002', 'new', 'The five community add-ins on the Store (two MVP, three Coming)'], ['CPA-008', 'new', 'Source filter and badge: By Solvarium, By Community, By your company'], ['CPA-003', 'built', 'Packs of today listed (F171 catalogue)', 'Add-ins tab > Store window (F171), or the command palette: Store']],
  where: '<span><b>zzTakeOff:</b> Plugin Store is its own page (/app/plugins), left nav All Plugins, Installed Plugins, Categories.</span><span><b>Solvarium:</b> the Add-ins tab exists; it gets that page. The Store window (F171) stays reachable from the palette.</span>',
});

// ---------------------------------------------------------------- CP02 add-in page
const copyBlock = `<pre class="mono"># CLI (from the repo today; one-line installer: host to pick)
node server/bridge/solv.mjs cpa fragnet --dataset construction --event "late permit" --days 10 --before A4
# MCP (Claude Code, Cursor, Hermes)
{ "mcpServers": { "solvarium": { "command": "node", "args": ["server/bridge/solv.mjs", "mcp"] } } }
# Tools: solv.cpa.fragnet · solv.cpa.progress · solv.cpa.help · solv.cpa.registry
# WebMCP (open tab, Settings > Agent access on): cpa_fragnet · cpa_progress · cpa_help</pre>`;
const included = `<table class="tbl"><thead><tr><th>Included</th><th>Kind</th><th>Placement</th></tr></thead><tbody><tr><td>Fragnet and EOT</td><td>Top tab</td><td>after Community</td></tr><tr><td>Fragnet from this activity</td><td>Popover</td><td>Gantt right-click</td></tr><tr><td>EOT notice (3 layouts)</td><td>Report layouts</td><td>Report · Export</td></tr><tr><td>Delay event log</td><td>Starter sheet</td><td>GridCraft, Export .xlsx</td></tr><tr><td>Help</td><td>Help part</td><td>tab and right-click</td></tr><tr><td>cpa_fragnet</td><td>Agent tool</td><td>Chat, MCP, CLI, WebMCP</td></tr></tbody></table>`;
const plugPage = `<div class="g2" style="grid-template-columns:1.15fr 1fr"><div class="isnew" style="display:flex;flex-direction:column;gap:12px">${NEW}
<section class="yr-integration-settings-t2" style="max-width:none;border-color:var(--line-strong)"><div class="yr-integration-settings-t2__bar"><span class="yr-integration-settings-t2__logo" aria-hidden="true" style="background:var(--accent)">F</span><span class="yr-integration-settings-t2__name">Fragnet and EOT kit</span><span class="srcb">By Community</span><span class="pill neu">Contracts</span><span class="pill neu">Customizable</span><span class="dim">0 installs</span><span class="yr-integration-settings-t2__state" data-on="0">Not installed</span></div><div class="yr-integration-settings-t2__rows"><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Version</span><span>cpa.fragnet 1.0.0 · Solvarium Community · MIT</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Works with</span><span>Day grid and P6 profiles</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">It may</span><span>Read the schedule and its CPM · Propose a change you accept · Save a file you click to export</span></div></div></section>
<div class="tabs2" style="background:var(--surface);border:1px solid var(--line-strong);border-radius:6px 6px 0 0"><span class="on">Overview</span><span>Discussion</span><span>Help</span><span>Release notes</span></div>
<div class="box" style="margin-top:-15px;border-radius:0 0 6px 6px"><div class="body"><span>Turn a delay event into a one-activity fragnet, insert it on a copy, show the finish shift, float used and a draft EOT notice. Nothing is written until you Accept.</span>${included}</div></div>
<div class="acts">${b2('Install', true)}${b2('Try on the demo')}${b2('Ask for help')}</div>${box('Release notes', '<div class="rel"><b>1.0.0</b><span>First version: delay log, impact on a copy, EOT notice, four doors</span><span class="pill ok">Current</span></div>', '<span class="sp"></span><span class="dim">03/11/2026</span>')}</div>
<div class="box isnew">${NEW}<div class="bar"><strong>Copy for agent</strong><span class="sp"></span>${b2('Copy block', true)}</div><div class="body">${copyBlock}<span class="dim">Plain text, no key. Tool names come from server/bridge/registry.json.</span></div></div></div>`;
board('CP02-plugin-page', 'CP02', 'MVP', 'Add-in page with Overview, Discussion, Help and Copy for agent', 'Lives in: <b>Add-ins page, a row opens its page</b>. One page per plugin, the zzTakeOff detail layout in the A2 settings look.', [
  { id: 'before', label: 'Before', html: shot('b-store', 'Today: a Store card opens the install dialog; there is no page per plugin') },
  { id: 'after', label: 'After', html: chrome(plugPage, { notes: [note(16, 700, '<b>Copy block</b> copies plain text for Claude Code, Cursor or Hermes; no key inside.'), note(300, 700, '<b>Discussion</b> opens the add-in channel in the Community tab (CP06).'), note(584, 700, '<b>Try on the demo</b> runs it on the construction demo; nothing is saved.')] }) },
], {
  must: ['Name, version, author, licence, profiles it works with', 'It may: the scopes in plain words (scopeText)', 'Tabs Overview, Discussion (its Community thread), Help, Release notes', 'Included: every part of the suite (tab, popover, report layouts, starter sheet, help, agent tool) and where each is placed', 'Tags, source badge, install count, release notes with the Current version', 'Copy for agent: CLI line, MCP config, tool names; no secret', 'Install, Try on the demo, Ask for help'],
  motion: [['Tabs', 'Underline slides between tabs (util/motion.js), 200 ms'], ['Copy', 'Copied check replaces the icon for 1.2 s'], ['Reduce Motion', 'Underline jumps, no slide']],
  stories: [['CPA-004', 'new', 'Add-in page with tabs and Included list'], ['CPA-005', 'new', 'Copy for agent block (uiux.yraveragehub.io pattern)'], ['CPA-009', 'new', 'Suite contents, tags, installs and release notes (zzTakeOff store detail)']],
  where: '<span><b>zzTakeOff:</b> detail page with tabs Overview / Discussion, INCLUDED panel, RELEASE NOTES.</span><span><b>Solvarium:</b> same page inside Add-ins; Discussion links the add-in channel of the Community tab.</span>',
});

// ---------------------------------------------------------------- CP03 install consent
const consent = `<div class="yr-permission-request-t2" style="max-width:560px"><section class="yr-permission-request-t2__card" style="border-color:var(--line-strong)"><div class="yr-permission-request-t2__bar"><strong>Install Fragnet and EOT kit</strong><span class="yr-permission-request-t2__pending">Needs your OK</span><span class="yr-permission-request-t2__id">cpa.fragnet 1.0.0</span></div><dl class="yr-permission-request-t2__fields"><dt>Author</dt><dd><span class="yr-permission-request-t2__agent"><span class="yr-permission-request-t2__av" aria-hidden="true">S</span>Solvarium Community</span></dd><dt>Access</dt><dd>Read the schedule; propose changes</dd><dt>Scope</dt><dd><span class="yr-permission-request-t2__scope"><span class="yr-permission-request-t2__verb" data-v="read">read</span><span>schedule:read</span></span> <span class="yr-permission-request-t2__scope"><span class="yr-permission-request-t2__verb" data-v="write">propose</span><span>schedule:propose</span></span></dd><dt>Will</dt><dd><ul class="yr-permission-request-t2__list"><li>Add a Fragnet and EOT tab and a Gantt row menu entry</li><li>Show a proposal you Accept or discard</li></ul></dd><dt>Will not</dt><dd><ul class="yr-permission-request-t2__list yr-permission-request-t2__list--not"><li>Change the schedule without your Accept</li><li>Reach the internet</li></ul></dd></dl><div class="yr-permission-request-t2__acts"><button type="button" class="yr-permission-request-t2__btn yr-permission-request-t2__btn--go">Install</button><button type="button" class="yr-permission-request-t2__btn">Cancel</button></div></section></div>`;
board('CP03-install', 'CP03', 'MVP', 'Install consent and a clean uninstall', 'Lives in: <b>Add-ins page, Install on a row or the add-in page</b>. A2 permission request; the org policy can require an admin.', [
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
tie-ins as stated; liability not assessed; concurrent delay not netted off; no mitigation.`;
const notice = `DRAFT FOR REVIEW — not a notice until you edit and send it.
Subject: Notice of delay event — late permit
The event "late permit" holds up A4 Bulk excavation — zone A.
On the current programme (rev 1) the prospective impact is
10 working days to completion (21/11/2024 → 05/12/2024).
Method: prospective TIA (MIP 3.6/3.7). Liability is not assessed.
[Contract clause and wording: yours]`;
const gantt = `<div class="gl"><span>A3 Site clearing</span><span><i class="gb" style="width:72px;margin-left:60px"></i></span><span>F1 late permit</span><span><i class="gb f" style="width:120px;margin-left:132px"></i></span><span>A4 Bulk exc. A</span><span><i class="gb g" style="width:96px;margin-left:132px"></i> <i class="gb" style="width:96px;margin-left:24px"></i></span><span>Completion</span><span class="dim">21/11/2024 → 05/12/2024</span></div>`;
const LOG = gc('Delay event log · construction demo', ['Event', 'Cause', 'Notified', 'Days (wd)', 'Holds up', 'Tie', 'Status', 'Finish shift', 'Float used'], [
  [{ v: 'late permit', k: 'sel' }, 'Employer', '18/07/2024', N('10'), 'A4 Bulk exc. A', 'before', pill('neu', 'Draft'), C('+10 wd'), C('0 wd')],
  ['design change slab A', 'Employer', '—', E('8'), 'A12 Ground slab A', 'before', pill('neu', 'Draft'), C('press Preview'), C('—')],
  ['rain, week 31', 'Neutral', '02/08/2024', N('3'), 'A7 Piling A', 'after', pill('warn', 'Notified'), C('—'), C('—')],
  ['late steel delivery', 'Contractor', '—', { v: '—', k: 'bad' }, 'A15 Steel frame', 'before', pill('bad', 'Needs days'), C('—'), C('—')],
], { w: [150, 82, 86, 70, 130, 56, 92, 100, 78], right: `<span class="dim">4 events · row 2 selected</span>${b2('Preview all')}` });
const fragnet = (needs) => (needs
  ? `${strip('Fragnet and EOT kit', 'cpa.fragnet 1.0.0', true, '', false)}<div class="g3">${fld('Event', 'late steel delivery')}${fld('Working days', '—')}${fld('Holds up', 'before A15 Steel frame')}</div><div class="alert" role="alert"><b>A fragnet needs the delay in working days</b><span>Fill Days (wd) on row 5 of the log, or say it in one line: "fragnet: late steel delivery, 8 days before A15". Nothing is assumed.</span></div>`
  : `${strip('Fragnet and EOT kit', 'cpa.fragnet 1.0.0', true, '', false)}${nw(LOG)}<div class="g2" style="grid-template-columns:1.25fr 1fr">${pt(box('Impact on a copy · row 2', `${gantt}<pre class="mono">${FR}</pre>`, '<span class="sp"></span><span class="cnt">TIA prospective</span>'))}${proposal('Insert fragnet F1 late permit (10 wd) between A3 and A4', [['By', 'cpa.fragnet'], ['Finish', '+10 wd'], ['Undo', 'one step']], 'Apply inserts it in this update as one undo step. Save as delay event keeps it in Forensics · TIA instead.', `${b2('Apply', true)}${b2('Discard')}${b2('Save as delay event')}`)}</div>`);
const noticeV = `${strip('Fragnet and EOT kit', 'cpa.fragnet 1.0.0', true, `<span class="tabs2" style="height:28px;border:0;padding:0 0 0 10px"><span>Log</span><span class="on">Notice</span><span>Company</span></span>`, false)}<div class="g2" style="grid-template-columns:1fr 1.35fr">${nw(box('Notice layout', `${fld('Layout', 'Neutral letter (1 of 3 starter layouts)')}${fld('Company profile', 'Construction demo Ltd · used by me')}${fld('Events', 'row 2 late permit')}${fld('Signed by', 'Planning lead')}<span class="dim">Layouts are a starter sheet; your company Customizes them. Contract wording stays yours.</span>`))}${pt(box('Draft EOT notice · preview', `<div class="lh"><b>Construction demo Ltd</b><span>Letterhead from the company profile</span></div><pre class="mono">${notice}</pre><div class="acts">${b2('Export .docx', true)}${b2('Print / PDF')}${b2('Copy')}</div>`, '<span class="sp"></span><span class="dim">export needs a click</span>'))}</div>`;
board('CP04-fragnet', 'CP04', 'MVP', 'Fragnet and EOT kit: delay log, impact, notice', 'Lives in: <b>its own top tab, "Fragnet and EOT"</b>, plus the Gantt right-click popover. Row 2 numbers are live output of today\'s TIA fragnet code on the construction demo; rows 3-5 are illustrative.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: the same answer comes only as a chat reply in Assist') },
  { id: 'after', label: 'Delay log', html: chrome(fragnet(false), { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [flow(spn('the same impact text in the Assist chat and from solv cpa fragnet', 'this tab, the log grid, the split bars and Apply'), sn('<b>Type a row</b> in the log, or right-click an activity in the Gantt: <b>Fragnet from this activity</b> adds a row with Holds up filled.'), sn('<b>Live preview on</b>: the impact reruns 300 ms after you stop typing. Off: press Preview.'), sn('<b>Preview all</b> runs the events in log order on one copy, cumulative; concurrent events are flagged, never netted.'), sn('<b>Export .xlsx</b> writes the impact sheet (F182 GridCraft). Excel in comes after v1.'))] }) },
  { id: 'needs', label: 'Needs input', html: chrome(fragnet(true), { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [flow(sn('<b>A missing value is named</b>: fill the cell and the preview runs. Nothing is assumed.'), sn('<b>Before and after together</b> is refused with the reason; pick one tie.'))] }) },
  { id: 'notice', label: 'EOT notice', html: chrome(noticeV, { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [flow(spn('the notice text from solv cpa fragnet', 'layouts, letterhead and Export .docx'), sn('<b>Pick a layout</b>: the preview redraws with your letterhead. <b>Export .docx</b> writes a file only on that click.'))] }) },
], {
  must: ['Delay event log as a GridCraft grid: event, cause, notified, days, holds up, tie, status; finish shift and float used computed (grey)', 'A missing value is named on its row, nothing is assumed; before and after together refused', 'Live preview switch (300 ms after the last edit) and a Preview button; Preview all = log order, cumulative, on one copy', 'Split bars: fragnet F1 yellow, moved activities, completion before and after; TIA text with its assumptions', 'Proposal: Apply = one undo step; or Save as delay event (Forensics · TIA)', 'EOT notice: 3 starter layouts, company letterhead, Export .docx and Print on a click', 'Export .xlsx: the impact sheet through GridCraft F182; no Excel in for v1'],
  motion: [['Bars', 'Impacted bars slide right to their new start, spring 300 / 30'], ['Cells', 'Computed cells flash teal 400 ms when they change'], ['Counter', 'Completion date and +wd count up on Preview'], ['Popover', 'Right-click popover: fade + 4 px rise, 140 ms'], ['Reduce Motion', 'Bars, cells and numbers swap in place']],
  stories: [['CPA-010', 'partial', 'Fragnet from a delay event: one core for every door', 'Assist chat: type "fragnet: late permit, 10 days before A4"; terminal: solv cpa fragnet; MCP: solv.cpa.fragnet', 'the Fragnet & EOT tab and the Gantt right-click popover'], ['CPA-011', 'partial', 'Draft EOT notice, neutral template', 'solv cpa fragnet returns the notice text (field notice)', 'layouts, letterhead and Export .docx'], ['CPA-012', 'new', 'Fragnet and EOT tab (needs a PLG-002 structural edit row)'], ['CPA-013', 'new', 'Delay event log in a GridCraft grid with Preview all (cumulative)'], ['CPA-014', 'new', 'Notice layouts (starter sheet) and the company profile letterhead'], ['CPA-015', 'new', 'Impact sheet Export .xlsx through F182 (Excel in after v1)']],
  where: '<span><b>zzTakeOff:</b> an installed plugin adds its own top tab after Community; Help and tools sit on right-click and toolbar popovers.</span><span><b>Solvarium:</b> inside the Add-ins tab, My add-ins (CP13, owner 4 Nov; was its own top tab), Gantt right-click popover, Assist chat, solv.cpa.fragnet.</span><span><b>Open:</b> PLG-002 schema row for structural proposals.</span>',
}, 'after');

// ---------------------------------------------------------------- CP13 installed add-in inside the Add-ins tab (owner, 4 Nov 2026)
const addinApp = (on, main) => `<div class="yr-integrations-t2"><div class="yr-integrations-t2__app" style="height:1110px;border-color:var(--line-strong)"><nav class="yr-integrations-t2__rail" aria-label="Add-ins"><div class="yr-integrations-t2__ws"><i aria-hidden="true">S</i>Add-ins</div><div><div class="yr-integrations-t2__lab">Store</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${cat('All', 9)}${cat('Installed', 3)}${cat('Company store', 0)}</div></div>${mine(on)}<div><div class="yr-integrations-t2__lab">Build</div><div class="yr-integrations-t2__cats">${cat('Dev Tools', '')}${cat('Build with AI', '')}${cat('Company rules', '')}</div></div><div class="yr-integrations-t2__sum"><span><b>3</b> of 9 installed</span><div class="yr-integrations-t2__meter"><i style="width:33%"></i></div></div></nav><main class="yr-integrations-t2__main" style="padding:12px;gap:10px;display:flex;flex-direction:column;overflow:hidden">${main}</main></div></div>`;
const ahead = (l, n, by, ver, shows, acts) => `<div class="strip isnew">${NEW}<span aria-hidden="true" style="color:var(--accent);background:color-mix(in srgb,var(--accent) 15%,transparent);width:26px;height:26px;display:grid;place-items:center;border-radius:6px;font-weight:600">${l}</span><b>${n}</b><span class="srcb${by === 'By Solvarium' ? ' sol' : ''}">${by}</span><span class="dim">${ver}</span><span class="dim">· Shows on: ${shows}</span><span class="sp"></span>${acts}</div>`;
const fragIn = addinApp('Fragnet and EOT kit', ahead('F', 'Fragnet and EOT kit', 'By Community', '1.0.0', '<b>here</b> · Gantt right-click · palette', b2('Pop out') + b2('Help') + b2('Remove')) + `<div style="display:flex;flex-direction:column;gap:10px;zoom:.84">${fragnet(false)}</div>`);
const band = `<div class="lh"><span><b>Mod · Critical path watcher:</b> After the last recalculation 1 joined and 0 left the critical path (12 critical now). The finish moved from 21/11/2024 to 05/12/2024.</span><span class="dim">+ F1 late permit joined</span></div>`;
const elsewhere = addinApp('Critical path watcher', ahead('C', 'Critical path watcher', 'By Solvarium', '1.0.0', 'Home, a band at the top', b2('Go there', true) + b2('Remove')) + `<div class="g2" style="grid-template-columns:1.2fr 1fr">${nw(box('Where it shows', `<span>This add-in has no window. After each recalculation it draws a band at the top of <b>Home</b>. It reads the schedule only; it never changes it.</span><span class="lbl" style="margin-top:6px">Preview of the band</span>${band}<div class="acts">${b2('Go there', true)}<span class="sw"><i class="on"></i>On</span></div>`))}${box('Also', `<ul class="must"><li><b>Turn off for a while:</b> the On switch, or Mods (F184)</li><li><b>Close the band:</b> x on the band; it comes back after the next recalculation</li><li><b>Permissions:</b> T0 · Read</li></ul>`)}</div>`);
const emptyMine = addinApp(null, `<div class="yr-integrations-t2__head"><h2>My add-ins</h2><span class="yr-integrations-t2__count">0</span></div><div class="box"><div class="body"><b>No add-ins installed yet</b><span>Pick one in the Store; it shows here after Install, and opens inside this tab.</span><div class="acts">${b2('Open the Store', true)}</div></div></div>`);
board('CP13-addin-inside', 'CP13', 'MVP', 'An installed add-in opens inside the Add-ins tab', 'Lives in: <b>Add-ins tab, My add-ins</b>. An add-in with a window opens here; one that lives elsewhere says where and takes you there. Today (Before) Fragnet opens from the Gantt ribbon and the watcher only shows on Home.', [
  { id: 'before', label: 'Before', html: shot('b-addins-installed', 'Today (4 Nov): Installed lists the add-ins with a Shows on line; the windows open from the Gantt ribbon, the watcher shows on Home') },
  { id: 'after', label: 'Window inside', html: chrome(fragIn, { notes: [note(300, 790, '<b>Click Fragnet and EOT kit</b> under My add-ins: it opens in this pane; the tab row stays, nothing else around it.'), note(590, 790, '<b>Pop out</b> floats the same window over another tab, as today, so it can sit beside the Gantt.'), pnote(300, 870, 'the window x:solvarium.cpa-fragnet:main opens from the Gantt ribbon Add-ins group and the palette', 'My add-ins list, the window inside the Add-ins pane, the header strip with Shows on, Pop out')] }) },
  { id: 'elsewhere', label: 'Lives elsewhere', html: chrome(elsewhere, { notes: [note(300, 760, '<b>Go there</b> switches to Home and scrolls to the band.'), note(590, 760, '<b>On</b> turns the mod off without removing it (same as Mods F184).'), pnote(300, 850, 'Shows on line in the Installed rows (793c1d12d), On switch, Mods F184', 'this panel, Go there, the band preview')] }) },
  { id: 'empty', label: 'Nothing installed', html: chrome(emptyMine, { notes: [note(300, 760, '<b>Open the Store</b> goes to All; Install puts the add-in under My add-ins.'), note(590, 760, '<b>My add-ins</b> is empty: the Store list stays as it is.')] }) },
], {
  must: ['My add-ins in the left list: every installed add-in; the ones that live elsewhere say where (Home band)', 'An add-in with a window opens in the right pane, under a header strip: name, source, version, Shows on, Pop out, Help, Remove', 'An add-in without a window: where it shows, a preview, Go there and its On switch', 'Pop out keeps the floating window of today; the Gantt ribbon Add-ins group and the palette keep their entries (no control removed)', 'Empty state: no add-ins yet, Open the Store'],
  motion: [['Pane', 'The add-in window fades in 4 px, 160 ms'], ['List', 'Selected add-in: sliding highlight, 180 ms'], ['Go there', 'Tab switch, then the band flashes teal once'], ['Reduce Motion', 'Swap in place']],
  stories: [['CPA-061', 'new', 'An installed add-in with a window opens inside the Add-ins tab, from My add-ins'], ['CPA-062', 'partial', 'An add-in that lives elsewhere says where and Go there takes you', 'Shows on line in Add-ins > Installed (793c1d12d)', 'My add-ins panel, Go there, band preview'], ['CPA-063', 'built', 'Pop out: the same window floats over any tab', 'Gantt ribbon > Add-ins group, or the command palette']],
  where: '<span><b>Owner, 4 Nov 2026:</b> add-ins get one focused area, the Add-ins tab; an add-in shows elsewhere only when it must, and then says where clearly.</span><span><b>Changes CP04 / CP05:</b> Fragnet and EOT and Field progress open inside the Add-ins tab, not as their own top tabs.</span>',
}, 'after');


// ---------------------------------------------------------------- CP05 progress tab
const MAP = gc('Map the columns · field-return-week-30.xlsx (first import)', ['Sheet column', 'Example (row 2)', 'Maps to', 'Check'], [
  ['Ref', 'A2', E('Activity id'), pill('ok', 'ok')],
  ['Description', 'Mobilise & site setup', E('Activity name (shown, not matched)'), pill('ok', 'ok')],
  ['% Done', '100', E('% complete'), pill('ok', '0-100')],
  ['Start date', '15/07/2024', E('Actual start'), pill('ok', 'dd/mm/yyyy')],
  ['End date', '19/07/2024', E('Actual finish'), pill('ok', 'dd/mm/yyyy')],
  ['Days left', '—', E('Remaining (wd)'), pill('neu', 'empty ok')],
  ['Foreman', 'J. Site', { v: 'Ignore', k: 'ed' }, pill('neu', 'not used')],
], { w: [170, 210, 230, 130], right: `${b2('Download F182 template')}${b2('Save mapping as sheet')}` });
const progTable = gc('field-return-week-30.csv · preview', ['Row id', 'Activity', '% Now → New', 'Start', 'Finish', 'Result'], [
  ['A2', 'Mobilise & site setup', C('0 → 100'), N('15/07/2024'), N('19/07/2024'), pill('ok', 'Complete')],
  ['A3', 'Site clearing', C('0 → 50'), N('22/07/2024'), '—', pill('ok', 'Active, 3 left')],
  [{ v: 'ZZ9', k: 'bad' }, { v: 'no match', k: 'bad' }, N('10'), '—', '—', pill('bad', 'Refused: unknown')],
], { w: [70, 220, 110, 110, 110, 150] });
const REV = gc('Review · field-return-week-31.xlsx (illustrative)', ['Row id', 'Activity', '% Now → New', 'Start Now → New', 'Finish Now → New', 'Writes', 'Check'], [
  ['A3', 'Site clearing', C('50 → 100'), N('22/07 = 22/07'), C('— → 26/07'), N('2'), pill('ok', 'ok')],
  ['A4', 'Bulk excavation — zone A', C('0 → 30'), C('— → 29/07'), '—', N('2'), pill('ok', 'ok')],
  ['A5', 'Bulk excavation — zone B', C('0 → 100'), N('05/08'), { v: '01/08', k: 'bad' }, N('0'), pill('bad', 'finish before start')],
  ['A6', 'Drainage', C('20 → 40'), N('24/07'), '—', N('0'), pill('warn', 'changed in Solvarium since export')],
  ['A7', 'Piling — zone A', { v: '120', k: 'bad' }, '—', '—', N('0'), pill('bad', '% over 100')],
  ['A8', 'Pile caps', C('0 → 10'), C('— → 30/07'), '—', N('0'), pill('warn', 'duplicate row 9')],
  ['ZZ9', { v: 'no match', k: 'bad' }, N('10'), '—', '—', N('0'), pill('bad', 'unknown activity')],
], { w: [60, 190, 100, 120, 120, 56, 220], right: '<span class="dim">7 rows · 4 writes · 5 left alone</span>' });
const TRACK = gc('Progress by WBS group · status date 22/07/2024 (illustrative)', ['WBS group', 'Activities', 'Not started', 'Started', 'Complete', '% complete', 'Last sheet'], [
  ['1 Site setup', N('3'), N('1'), N('1'), N('1'), C('50 %'), 'week 30'],
  ['2 Earthworks', N('5'), N('4'), N('1'), N('0'), C('10 %'), 'week 30'],
  ['3 Piling', N('3'), N('3'), N('0'), N('0'), C('0 %'), '—'],
  ['4 Concrete', N('6'), N('6'), N('0'), N('0'), C('0 %'), '—'],
], { w: [170, 80, 90, 80, 80, 90, 100] });
const progress = (v) => v === 'track'
  ? `${strip('Field progress capture', 'cpa.progress 1.0.0')}${nw(box('Tracker', `<div class="kv"><div><span>Activities</span><b>17</b></div><div><span>Started</span><b>2</b></div><div><span>Complete</span><b>1</b></div><div><span>Refused last sheet</span><b>1</b></div><div><span>Status date</span><b>22/07/2024</b></div></div>`))}${nw(TRACK)}<div class="g2">${nw(box('Set a status by hand', `<span>Right-click an activity on the Gantt: <b>Not started</b>, <b>Started</b>, <b>Complete</b>. It becomes one proposal like a sheet row.</span>`))}${share('Field sheet template', 'download it, fill it on site, drop it back.')}</div>`
  : v === 'empty'
  ? `${strip('Field progress capture', 'cpa.progress 1.0.0')}${box('field-return-empty.csv', `<div class="alert" role="alert"><b>The return reports no progress</b><span>Every progress cell is empty. Fill % complete, actual start or finish, then drop it again. Your open project was not changed.</span></div>`)}`
  : v === 'map'
    ? `${strip('Field progress capture', 'cpa.progress 1.0.0')}${nw(MAP)}<div class="g2">${nw(box('Status date', `${fld('Progress as of', '22/07/2024 (from the sheet name; change it here)')}<span class="dim">A date after the status date is refused, never moved.</span>`))}${share('Field sheet mappings', 'P6 export, a common site form; your mapping saves as a company copy.')}</div>`
      : v === 'review'
        ? `${strip('Field progress capture', 'cpa.progress 1.0.0')}${nw(REV)}<div class="g2">${nw(box('Before you Apply', `<span>${pill('ok', 'ok')} written · ${pill('warn', 'changed since export')} skipped so a stale number never wins · ${pill('bad', 'refused')} listed with the reason, never guessed.</span><span>A fresh export imported with no edits shows no changes.</span><div class="acts">${b2('Apply 4 writes', true)}${b2('Download refused rows')}${b2('Discard')}</div>`))}${applied('Progress as of 29/07/2024', 4)}</div>`
        : `${strip('Field progress capture', 'cpa.progress 1.0.0')}${pt(box('field-return-week-30.csv', `<div class="kv"><div><span>Rows</span><b>3</b></div><div><span>Matched</span><b>2</b></div><div><span>Refused</span><b>1</b></div><div><span>Status date</span><b>22/07/2024</b></div><div><span>Changes</span><b>8</b></div></div>${progTable}`, '<span class="sp"></span><span class="cnt">preview</span>'))}<div class="g2">${box('Preview text (same on every door)', `<pre class="mono">Progress as of 22/07/2024 (partial): 8 changes on 2 activities.
- A2 status — → Complete · actStart 15/07/2024 · actFinish 19/07/2024
- A3 status — → Active · actStart 22/07/2024 · remain 3
Refused: ZZ9 (unknown activity).
Preview only: nothing is changed in the schedule.</pre>`)}${box('Next', `<span>Review shows Now → New per activity; Apply commits "Progress as of 22/07/2024" as one undo step, then reads it back.</span><div class="acts">${b2('Review', true)}${b2('Download refused rows')}${b2('Ask for help')}</div>`)}</div>`;
const PT = { extra: ['Community', 'Field progress'], on: 'Field progress' };
board('CP05-progress', 'CP05', 'MVP', 'Field progress capture: map, preview, review, apply', 'Lives in: <b>its own top tab, "Field progress"</b>, plus Import and drop on Home. Preview numbers are live output on the construction demo; the week 31 review is illustrative.', [
  { id: 'before', label: 'Before', html: shot('b-import', 'Today: a sheet goes through the schedule import dialog unless it is attached in the chat') },
  { id: 'map', label: 'Map columns', html: chrome(progress('map'), { ...PT, notes: [flow(sn('<b>Drop a .csv or .xlsx</b> on this tab or on Home: the first time, map its columns here.'), sn('<b>Pick Maps to</b> per column; Check turns green when the example row reads. <b>Ignore</b> leaves a column out.'), sn('<b>Save mapping as sheet</b>: next week the same sheet skips this step.'))] }) },
  { id: 'after', label: 'Preview', html: chrome(progress('preview'), { ...PT, notes: [flow(spn('the same preview in the Assist chat (paperclip) and from solv cpa progress', 'this tab, the mapping, the review and Apply'), sn('<b>Hover a refused row</b> to see why; <b>Download refused rows</b> gives them back as .xlsx.'))] }) },
  { id: 'review', label: 'Review', html: chrome(progress('review'), { ...PT, notes: [flow(sn('<b>Read the Check pills</b> before Apply: they say what the table cannot show.'), sn('<b>Apply</b> writes only the ok rows under one named undo step, then reads them back: verified 4 of 4.'), sn('<b>Changed since export</b>: someone edited A6 while your sheet was open, so it is skipped.'))] }) },
  { id: 'track', label: 'Tracker', html: chrome(progress('track'), { ...PT, notes: [flow(sn('<b>Click a group</b> to filter the Gantt to it; counts follow the last applied sheet.'), sn('<b>Right-click an activity</b> to set its status by hand; it goes through the same review.'))] }) },
  { id: 'empty', label: 'Nothing reported', html: chrome(progress('empty'), { ...PT, notes: [flow(sn('<b>Fill % complete</b>, an actual start or finish, then drop the sheet again.'))] }) },
], {
  must: ['Drop or pick CSV / xlsx, or fill the F182 template; rows match by activity id only; first import maps the columns', 'Status date from the sheet name, editable; later dates refused', 'Preview: rows, matched, refused, changes; same text from the CLI, MCP and WebMCP', 'Review grid: Now → New per activity, writes per row, Check pills (unknown, duplicate, finish before start, % over 100, changed since export)', 'Apply writes only ok rows as one named undo step, then verifies n of n', 'Refused rows downloadable as .xlsx; nothing reported state'],
  motion: [['List', 'Rows appear as they are matched, 20 ms stagger'], ['Counter', 'Matched and Refused count up'], ['Dropzone', 'Outline pulses once on drag over'], ['Verify', 'Verified count ticks to n of n after Apply'], ['Reduce Motion', 'All rows at once, no count-up']],
  stories: [['CPA-020', 'partial', 'Progress preview from a field sheet: one core for every door', 'Assist chat: attach the sheet with the paperclip or paste the table; terminal: solv cpa progress --csv @sheet.csv', 'the Field progress tab, the mapping and the drop on Home'], ['CPA-021', 'partial', 'Refused rows listed with reasons and download', 'solv cpa progress lists refused rows with the reason', 'the Download refused rows button'], ['CPA-022', 'new', 'Field progress tab (needs a PLG-002 progress edit row)'], ['CPA-023', 'new', 'Column mapping on first import, saved as a shareable sheet'], ['CPA-024', 'new', 'Review with Check pills; Apply = one undo step, verified after write'], ['CPA-025', 'new', 'Tracker: KPI tiles and % complete per WBS group; right-click status']],
  where: '<span><b>zzTakeOff:</b> a CSV round trip with a review screen and pills, one undo point, a verify count (Price Sync).</span><span><b>Solvarium:</b> inside the Add-ins tab, My add-ins (CP13, owner 4 Nov; was its own top tab); Solvarium for Excel reuses the matcher.</span>',
}, 'after');

// ---------------------------------------------------------------- CP06 community tab
const channel = (n, on, c = '') => `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}"><span>${n}</span><small>${c}</small></button>`;
const post = (t, ch, st, n, ex) => `<tr><td style="width:52%;max-width:0"><div class="yr-integrations-t2__app-cell"><span style="min-width:0"><b>${t}</b><small>${ex}</small></span></div></td><td class="yr-integrations-t2__dim">${ch}</td><td><span class="yr-integrations-t2__st" data-s="${st === 'Answered' ? 'on' : 'off'}">${st}</span></td><td class="yr-integrations-t2__dim">${n}</td></tr>`;
const community = `<div class="yr-integrations-t2"><div class="yr-integrations-t2__app" style="height:1110px;border-color:var(--line-strong)"><nav class="yr-integrations-t2__rail" aria-label="Community"><div class="yr-integrations-t2__ws"><i aria-hidden="true">C</i>Community</div><div><div class="yr-integrations-t2__lab">Channels</div><div class="yr-integrations-t2__cats" role="tablist" aria-orientation="vertical">${channel('All channels', true, 24)}${channel('Q &amp; A', false, 9)}${channel('Feature requests', false, 6)}${channel('Bug reports', false, 4)}${channel('Product updates', false, 3)}</div></div><div><div class="yr-integrations-t2__lab">Plugins</div><div class="yr-integrations-t2__cats">${channel('Fragnet and EOT kit', false, 3)}${channel('Field progress capture', false, 2)}${channel('Developers, AI and MCP', false, 5)}</div></div></nav><main class="yr-integrations-t2__main"><div class="yr-integrations-t2__head"><h2>All channels</h2><span class="yr-integrations-t2__count">24</span><span class="yr-integrations-t2__dim">recent posts across every channel</span></div><div class="yr-integrations-t2__tool"><label class="yr-integrations-t2__search"><input placeholder="Search posts" aria-label="Search posts"><kbd aria-hidden="true">/</kbd></label><label class="yr-integrations-t2__only"><input type="checkbox">My posts</label><span style="flex:1"></span>${b2('New post', true)}</div><div class="tabs2"><span class="on">All</span><span>Planned</span><span>Under review</span><span>In progress</span><span>Completed</span><span>Ready to test</span></div><div class="yr-integrations-t2__scroll"><table class="yr-integrations-t2__table"><thead><tr><th scope="col">Post</th><th scope="col">Channel</th><th scope="col">Status</th><th scope="col">Replies</th></tr></thead><tbody>${post('Fragnet tie-in on an SS successor', 'Fragnet and EOT kit', 'Open', 2, 'The fragnet ties FS to a successor that has an SS link. Repro pack attached.')}${post('Refused rows: activity codes with a prefix', 'Field progress capture', 'Answered', 4, 'My sheet uses "ACT-A2"; the matcher refuses it.')}${post('Connect Claude Code over MCP', 'Developers, AI and MCP', 'Answered', 6, 'Which command starts the MCP server from the repo?')}${post('Weather windows from a metocean CSV', 'Feature requests', 'Planned', 11, 'Hs limits per vessel, workable days per month.')}${post('Float on SF links after a recalc', 'Q &amp; A', 'Ready to test', 3, 'Fix is in the next release; please test on your copy.')}</tbody></table></div></main></div></div>`;
board('CP06-community', 'CP06', 'MVP', 'Community: its own top tab with channels and add-in threads', 'Lives in: <b>its own top tab, "Community"</b>, as in zzTakeOff. Today Community opens as windows from Add-ins.', [
  { id: 'before', label: 'Before', html: shot('b-addins', 'Today: no Community tab; it opens as windows (F173-F177)') },
  { id: 'after', label: 'After', html: chrome(nw(community), { extra: ['Community'], on: 'Community', notes: [note(300, 680, '<b>Pick a add-in channel</b> to see only its threads; the Discussion tab of a add-in page opens it.'), note(590, 680, '<b>Ready to test</b>: open the post, test the fix on your copy, then reply.'), note(300, 760, '<b>New post</b> previews the anonymised repro pack before anything is sent.')] }) },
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
board('CP07-help', 'CP07', 'MVP', 'Ask for help: an answer with sources, or a post you preview', 'Lives in: <b>the add-in page (Help), the add-in tab, the chat, and every agent door</b>. Answers, never edits.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: questions go to the general chat, with no plugin context') },
  { id: 'answer', label: 'Answered', html: chrome(`<div class="g2" style="grid-template-columns:1.2fr 1fr">${pt(cited)}${box('Sources', `<span>1 · Fragnet and EOT kit help · Tie-ins</span><span>2 · Fragnet and EOT kit help · Before or after</span><div class="acts">${b2('Open help page')}${b2('Not answered')}</div>`)}</div>`, { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [pnote(16, 500, 'answers with sources from solv cpa help and MCP solv.cpa.help', 'the help tool in the app chat and on the add-in page'), note(16, 420, '<b>Hover a source number</b> to light its sentence; a click opens the help page.'), note(300, 420, '<b>Not answered</b> turns the question into a Community post you preview (next view).')] }) },
  { id: 'post', label: 'Not answered', html: chrome(`<div class="g2">${pt(postDraft)}${box('Guard', '<span>Nothing is posted until Send. The repro pack goes through the anonymiser and leak check (COM-002) first. The post lands in the add-in channel of the Community tab.</span>')}</div>`, { extra: ['Community', 'Fragnet & EOT'], on: 'Fragnet & EOT', notes: [pnote(16, 500, 'the post draft from solv.cpa.help (answered: false)', 'Send from the app and the anonymised repro pack'), note(16, 420, '<b>Send</b> is the only step that posts; Edit or Cancel keeps it on your machine.')] }) },
], {
  must: ['The question, a short answer, numbered sources from the plugin help pages', 'Not answered: a Community post draft with an anonymised repro pack the person previews', 'Same help tool on chat, MCP, CLI, WebMCP (solv.cpa.help, cpa_help)', 'Never an edit'],
  motion: [['Citation', 'Source chip highlights its sentence on hover, 120 ms'], ['Sheet', 'Post preview slides in from the right, 220 ms'], ['Reduce Motion', 'No slide, highlight only']],
  stories: [['CPA-030', 'partial', 'Help tool answers from plugin help pages with sources', 'terminal: solv cpa help --question "..."; MCP: solv.cpa.help', 'the help tool in the app chat and on the add-in page'], ['CPA-031', 'partial', 'Unanswered becomes a Community post preview with a repro pack', 'solv.cpa.help returns the post draft (answered: false)', 'Send from the app and the anonymised repro pack']],
  where: '<span><b>zzTakeOff:</b> help is the Community (Q &amp; A, Developers / AI / MCP channels).</span><span><b>Solvarium:</b> the help tool first; Community last, in the add-in channel.</span>',
}, 'answer');

// ---------------------------------------------------------------- CP08 agent access settings
const sw = (on, label, help) => `<div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">${label}</span><div class="yr-integration-settings-t2__swrow"><button type="button" role="switch" aria-checked="${on}" class="yr-integration-settings-t2__sw"></button><span>${help}</span></div></div>`;
const access = `<div class="g2" style="grid-template-columns:1.1fr 1fr"><div class="isnew">${NEW}<form class="yr-integration-settings-t2" style="max-width:none;border-color:var(--line-strong)"><div class="yr-integration-settings-t2__bar"><span class="yr-integration-settings-t2__logo" aria-hidden="true" style="background:var(--accent)">A</span><span class="yr-integration-settings-t2__name">Agent access</span><span class="yr-integration-settings-t2__state" data-on="1">MCP on</span></div><div class="yr-integration-settings-t2__rows">${sw(true, 'MCP relay', 'An assistant connects through this tab after you approve it')}<div class="part" style="margin:4px">${PART}${sw(false, 'WebMCP', 'Off. A browser agent may use this tab (Chrome WebMCP). This browser: not supported')}</div>${sw(true, 'Read-only', 'New connections can view, not propose')}</div><fieldset class="yr-integration-settings-t2__rows" style="border-top:1px solid var(--line)"><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Connected</span><span>No AI assistants are connected.</span></div><div class="yr-integration-settings-t2__row"><span class="yr-integration-settings-t2__lab">Tools</span><span>sol_* reads and propose · cpa_fragnet · cpa_progress · cpa_help. No install, deploy, commit or download tool.</span></div></fieldset></form></div>
<div style="display:flex;flex-direction:column;gap:12px"><div class="yr-tool-call-card-t2" data-status="success"><div class="yr-tool-call-card-t2__head" style="border:1px solid var(--line-strong);border-radius:6px"><code class="yr-tool-call-card-t2__name">cpa_fragnet</code><span class="yr-tool-call-card-t2__sum">late permit, 10 wd before A4 → +10 wd</span><span class="yr-tool-call-card-t2__meta"><span class="yr-tool-call-card-t2__dot" aria-hidden="true"></span><span>webmcp</span></span></div></div>${box('Audit', '<span>Every call is a row: agent:&lt;name&gt;, tool, argument digest, result. Revoke forces a new approval.</span>')}</div></div>`;
board('CP08-agent-access', 'CP08', 'MVP', 'Agent access: MCP relay and WebMCP switch in Settings', 'Lives in: <b>Settings, Agent access</b>, as zzTakeOff puts MCP / AI agents in Settings. WebMCP is off by default.', [
  { id: 'before', label: 'Before', html: text(`<div class="box"><div class="bar"><strong>Today</strong></div><div class="body">MCP connections live in the F173 window (tab relay, approve, revoke). There is no WebMCP and no single Agent access page.</div></div>`) },
  { id: 'after', label: 'After', html: chrome(access, { notes: [pnote(16, 640, 'app/src/plugins/webmcp.js registers the tools when on (test:cpa)', 'this switch; it calls registerWebMcp(app)'), note(16, 560, '<b>Turn WebMCP on</b>, then a browser agent sees the tools of this tab only. Off by default.'), note(300, 560, '<b>Revoke</b> drops a connection; its next call needs your approval again.'), note(584, 560, '<b>Read-only</b> on: new connections can read, not propose.')] }) },
], {
  must: ['MCP relay switch and the connected assistants with Revoke', 'WebMCP switch, default off, with the browser support status', 'Read-only default for new connections', 'The tool list the doors expose; no write, install or deploy tool', 'Audit row per call'],
  motion: [['Switch', 'Knob slides, spring 400 / 32'], ['Row', 'A new connection fades in at the top'], ['Reduce Motion', 'Switch flips without slide']],
  stories: [['CPA-042', 'built', 'MCP relay and tab tools (PLG-051, F173)', 'MCP connections window (F173), opened from Add-ins: approve, revoke'], ['CPA-043', 'partial', 'WebMCP tools behind a switch, default off', 'app/src/plugins/webmcp.js, built and tested (test:cpa)', 'the WebMCP switch in Settings > Agent access'], ['CPA-044', 'new', 'One Agent access page in Settings']],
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
  stories: [['CPA-040', 'built', 'solv cpa tools and the REPL', 'terminal: node server/bridge/solv.mjs opens the REPL; solv tools cpa'], ['CPA-041', 'built', 'SKILL.md and registry.json', 'server/bridge/SKILL.md, server/bridge/registry.json (solv registry --write)'], ['CPA-045', 'new', 'One-line installer (host: owner to pick)']],
  where: '<span><b>uiux.yraveragehub.io:</b> npx -y …/cli/yravg-ui-0.2.0.tgz add all.</span><span><b>Solvarium:</b> node server/bridge/solv.mjs from the repo until a host is picked.</span>',
});

// ---------------------------------------------------------------- CP10-12 later add-ins, drawn to the same depth (numbers illustrative, synthetic)
const notYet = (what) => text(`<div class="box"><div class="bar"><strong>Today</strong></div><div class="body">Not in the app. ${what}</div></div>`);
// CP10 productivity
const PROD = gc('Durations from productivity · construction demo', ['Activity', 'Quantity', 'Unit', 'Rate / crew day', 'Crews', 'Eff. %', 'Proposed wd', 'Today wd', 'Change', 'Rate source'], [
  ['A7 Piling — zone A', N('180'), 'piles', N('10'), N('2'), N('100'), C('9'), N('9'), C('0'), 'Piling · lib v1.2'],
  ['A9 Bulk exc. — zone B', N('4,800'), 'm³', N('400'), E('2'), N('90'), C('7'), N('8'), C('−1', 'ok'), 'Earthworks · lib v1.2'],
  ['A10 Formwork slab A', N('640'), 'm²', N('40'), N('2'), N('100'), C('8'), N('10'), C('−2', 'ok'), 'Concrete · lib v1.2'],
  [{ v: 'A12 Ground slab A', k: 'sel' }, N('1,200'), 'm²', E('150'), N('1'), N('100'), C('8'), N('6'), C('+2', 'warn'), 'Concrete · company copy'],
  ['A13 Rebar slab A', N('36'), 't', N('2.5'), N('2'), N('80'), C('9'), N('9'), C('0'), 'Concrete · lib v1.2'],
  ['A15 Blockwork', N('210'), { v: 'm³', k: 'bad' }, N('18'), N('2'), N('100'), C('—', 'bad'), N('12'), C('—'), { v: 'unit mismatch: rate is per m²', k: 'bad' }],
  ['A2 Mobilise', N('1'), 'lot', '—', '—', '—', C('—'), N('5'), C('—'), pill('neu', 'started, left alone')],
], { w: [190, 72, 50, 110, 54, 54, 90, 70, 62, 160], right: '<span class="dim">Proposed = ceil(Q ÷ (rate × crews × eff))</span>' });
const LIB = gc('Rate library · Concrete (community, v1.2)', ['Trade', 'Work', 'Unit', 'Rate / crew day', 'Crew size', 'Licence', 'Source', 'Country'], [
  ['Concrete', 'Ground slab, pump', 'm²', N('150'), N('6'), 'MIT', 'Community', 'any'],
  ['Concrete', 'Formwork, slab edge', 'm²', N('40'), N('4'), 'MIT', 'Community', 'any'],
  ['Concrete', 'Rebar fix', 't', N('2.5'), N('5'), 'MIT', 'Community', 'any'],
  ['Earthworks', 'Bulk exc., 30 t excavator', 'm³', N('400'), N('3'), 'MIT', 'Community', 'any'],
  ['Piling', 'CFA 600 mm', 'piles', N('10'), N('5'), 'MIT', 'Community', 'any'],
  [{ v: 'Concrete', k: 'ed' }, { v: 'Ground slab, pump', k: 'ed' }, 'm²', E('150'), N('6'), 'Company', 'By your company', 'ID'],
], { w: [100, 200, 60, 110, 80, 80, 140, 80], right: `${b2('Use for A12', true)}` });
const prod = (v) => v === 'lib'
  ? `${strip('Productivity duration model', 'cpa.productivity 0.1 · drawn')}${nw(LIB)}<div class="g2">${nw(box('Where a library lives', `<div class="kv"><div><span>Starter</span><b>3 libraries</b></div><div><span>Company copies</span><b>1</b></div><div><span>Saved to</span><b>company</b></div></div><span>A company copy keeps a link to the community row it came from; an update of the community library shows as a diff, never an overwrite.</span>`))}${share('Rate libraries', 'earthworks, concrete, piling; each row carries its licence and source.')}</div>`
  : v === 'insp'
    ? `${strip('Productivity duration model', 'cpa.productivity 0.1 · drawn')}<div class="g2" style="grid-template-columns:1fr 360px">${box('Gantt · A12 selected', `<div class="gl"><span>A10 Formwork slab A</span><span><i class="gb" style="width:120px;margin-left:20px"></i></span><span><b>A12 Ground slab A</b></span><span><i class="gb g" style="width:90px;margin-left:140px"></i> <i class="gb f" style="width:30px"></i></span><span>A13 Rebar slab A</span><span><i class="gb" style="width:135px;margin-left:140px"></i></span></div>`)}${nw(box('Inspector · Duration from rate', `${fld('Quantity', '1,200 m²')}${fld('Rate', '150 m² / crew day · Concrete, company copy')}${fld('Crews · efficiency', '1 · 100 %')}<div class="kv"><div><span>Proposed</span><b>8 wd</b></div><div><span>Today</span><b>6 wd</b></div><div><span>Change</span><b>+2</b></div></div><div class="acts">${b2('Propose for A12', true)}${b2('Open in grid')}</div>`))}</div>`
    : v === 'review'
      ? `${strip('Productivity duration model', 'cpa.productivity 0.1 · drawn')}${nw(gc('Review · 3 durations change', ['Activity', 'Today wd', 'Proposed wd', 'Finish moves', 'Check'], [
        ['A9 Bulk exc. — zone B', N('8'), C('7'), C('−1 wd'), pill('ok', 'ok')],
        ['A10 Formwork slab A', N('10'), C('8'), C('−2 wd'), pill('ok', 'ok')],
        ['A12 Ground slab A', N('6'), C('8'), C('+2 wd'), pill('warn', 'on the critical path')],
        ['A15 Blockwork', N('12'), C('—'), '—', pill('bad', 'unit mismatch, refused')],
        ['A2 Mobilise', N('5'), C('—'), '—', pill('neu', 'started, left alone')],
      ], { w: [220, 90, 100, 110, 260] }))}<div class="g2">${proposal('Durations from productivity: 3 activities', [['Finish', '21/11 → 21/11 (0 wd)'], ['Critical', 'A12 +2'], ['Stamp', 'cpa.productivity@0.1']], 'Apply writes the three durations as one undo step. The engine rule duration.model stamps every changed duration.', `${b2('Apply', true)}${b2('Discard')}`)}${applied('Durations from productivity', 3)}</div>`
      : `${strip('Productivity duration model', 'cpa.productivity 0.1 · drawn')}${nw(PROD)}<div class="g2">${nw(box('Preview', `<div class="kv"><div><span>Completion</span><b>21/11/2024</b></div><div><span>Change</span><b>0 wd</b></div><div><span>Durations change</span><b>3</b></div><div><span>Refused</span><b>1</b></div></div><span>A12 +2 wd sits on the critical path; A9 and A10 recover it. Started activities are never changed.</span>`))}${share('Rate libraries', 'pick a row in the library to fill Rate; Customize keeps your company rates.')}</div>`;
const PP = { extra: ['Community', 'Productivity'], on: 'Productivity' };
board('CP10-productivity', 'CP10', 'LATER', 'Productivity duration model: rates, crews, durations', 'Lives in: <b>its own top tab, "Productivity"</b>, plus an Inspector section on the Gantt. Durations from quantity ÷ (rate × crews × efficiency). Milestone 4; numbers illustrative.', [
  { id: 'before', label: 'Before', html: notYet('No pack, no tab; durations are typed by hand.') },
  { id: 'after', label: 'Durations', html: chrome(prod('grid'), { ...PP, notes: [flow(sn('<b>Edit Rate or Crews</b> (yellow cells): Proposed recomputes; with Live preview on, the finish follows 300 ms later.'), sn('<b>Click Rate source</b> to pick a row from a rate library; the unit must match or the row is refused.'), sn('<b>Export .xlsx</b> gives the sheet to Excel; Import shows the review first.'))] }) },
  { id: 'lib', label: 'Rate library', html: chrome(prod('lib'), { ...PP, notes: [flow(sn('<b>Customize</b> a community library: your copy is By your company, saved to the company store.'), sn('<b>Use for A12</b> fills the rate on the selected activity row.'))] }) },
  { id: 'insp', label: 'Inspector', html: chrome(prod('insp'), { ...PP, notes: [flow(sn('<b>Select an activity</b> on the Gantt: the Inspector shows its duration from rate beside today.'), sn('<b>Propose for A12</b> sends one proposal; nothing changes before Apply.'))] }) },
  { id: 'review', label: 'Review', html: chrome(prod('review'), { ...PP, notes: [flow(sn('<b>Read the Check pills</b>: refused and started rows are left alone, critical rows are flagged.'), sn('<b>Apply</b> = one undo step, then verified 3 of 3.'))] }) },
], {
  must: ['GridCraft grid: activity, quantity, unit, rate per crew day, crews, efficiency; Proposed wd = ceil(Q ÷ (rate × crews × eff)) computed', 'Today wd and the change beside it; critical rows flagged', 'Unit mismatch or a missing rate refuses the row with the reason; started activities left alone', 'Rate library sheet: trade, work, unit, rate, crew size, licence, source, country; Customize to a company copy', 'Inspector section "Duration from rate" for the selected activity', 'Review then Apply = one undo step, stamped cpa.productivity@version, verified after write'],
  motion: [['Cells', 'Proposed recomputes as a sliding number, 200 ms'], ['Bars', 'Changed bars stretch to the new length, spring 300 / 30'], ['Reduce Motion', 'Numbers and bars swap in place']],
  stories: [['CPA-050', 'new', 'Productivity tab: quantity, rate, crews, efficiency in a grid (milestone 4)'], ['CPA-053', 'new', 'Rate library sheets with licence; Customize to a company copy'], ['CPA-054', 'new', 'Inspector section: duration from rate'], ['CPA-055', 'new', 'Review and Apply; engine rule duration.model stamps the change']],
  where: '<span><b>zzTakeOff:</b> template-only plugins ship rates (Crew Production Rate, Number in Crew) as data with no code.</span><span><b>Solvarium:</b> top tab "Productivity", Inspector section, engine rule duration.model, solv.cpa.productivity (to build).</span>',
}, 'after');

// CP11 weather
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LOST = gc('Lost days per month · 12-month table (F182)', ['Work type', ...MO], [
  [{ v: 'Jacket lift', k: 'sel' }, E('19'), N('17'), N('13'), N('9'), N('5'), N('3'), N('4'), N('4'), N('9'), N('14'), N('18'), N('20')],
  ['Pile driving', N('14'), N('12'), N('9'), N('6'), N('3'), N('2'), N('2'), N('3'), N('6'), N('10'), N('13'), N('15')],
  ['Crew transfer', N('9'), N('8'), N('6'), N('4'), N('2'), N('1'), N('1'), N('1'), N('4'), N('6'), N('8'), N('10')],
  ['Cable lay', N('16'), { v: '—', k: 'bad' }, N('11'), N('7'), N('4'), N('2'), N('3'), N('3'), N('7'), N('12'), N('15'), N('17')],
], { w: [130, ...MO.map(() => 62)], right: `${b2('Download F182 template')}` });
const MONTHS = [['Jan', 38, 24], ['Feb', 45, 31], ['Mar', 58, 44], ['Apr', 71, 60], ['May', 84, 75], ['Jun', 90, 82], ['Jul', 88, 80], ['Aug', 86, 77], ['Sep', 70, 58], ['Oct', 55, 41], ['Nov', 42, 28], ['Dec', 35, 22]];
const weather = (v) => v === 'cal'
  ? `${strip('Weather window planner', 'cpa.weather 0.1 · drawn')}${nw(gc('Calendar proposal · Jacket lift (P80)', ['Month', 'Workable days P50', 'Workable days P80', 'Calendar days off (P80)'], MONTHS.slice(0, 6).map(([m, a, b]) => [m, C(String(Math.round(a * 0.3))), C(String(Math.round(b * 0.3))), C(String(30 - Math.round(b * 0.3)))]), { w: [100, 160, 160, 200] }))}<div class="g2">${proposal('Calendar "Jacket lift P80" for A20 Jacket installation', [['A20 start', '19/03 → 02/04/2027'], ['Finish', '+10 d'], ['Scope', 'calendars:write']], 'This add-in asks for calendars:write (T2) the first time you Apply; your OK is asked once, an admin can require approval.', `${b2('Apply', true)}${b2('Discard')}${b2('Risk P80 run')}`)}${share('Operation limits', 'by vessel class; one synthetic metocean year to try it.')}</div>`
  : v === 'kpi'
    ? `<div class="g3">${nw(box('Workable days this month', `<div class="kv"><div><span>Jan 2027, Jacket lift</span><b>11 of 31</b></div><div><span>Basis</span><b>P80</b></div></div><span class="dim">KPI card from cpa.weather; a click opens the Weather tab.</span>`))}${box('Critical path', '<span class="dim">Home card today</span>')}${box('Next milestone', '<span class="dim">Home card today</span>')}</div>`
    : `${strip('Weather window planner', 'cpa.weather 0.1 · drawn')}${nw(LOST)}<div class="g2" style="grid-template-columns:1fr 1fr">${nw(box('Workable % per month · Jacket lift', `${bars(MONTHS)}<span class="dim">Workable % = 1 − lost ÷ calendar days; teal this year, light the P80 history when given.</span>`))}<div style="display:flex;flex-direction:column;gap:12px">${nw(gc('Calendar exceptions · Marine ops 7d (preview)', ['Work type', 'Month', 'Lost days', 'Exceptions added'], [['Jacket lift', 'Jan', N('19'), C('19 non-work days')], ['Jacket lift', 'Feb', N('17'), C('17 non-work days')], ['Cable lay', 'Feb', { v: '—', k: 'bad' }, C('refused: no value', 'bad')]], { w: [130, 70, 90, 200] }))}${box('Preview', `<div class="kv"><div><span>Activities moved</span><b>2</b></div><div><span>A20 start</span><b>+10 d</b></div><div><span>Refused cells</span><b>1</b></div></div><span>A blank month is refused with the reason, never guessed. Hourly metocean input comes later.</span><div class="acts">${b2('Calendar proposal', true)}</div>`)}</div></div>`;
const WP = { extra: ['Community', 'Weather'], on: 'Weather' };
board('CP11-weather', 'CP11', 'LATER', 'Weather window planner: lost days, windows, calendar', 'Lives in: <b>its own top tab, "Weather"</b>, plus a Home KPI card. Calendar exceptions from a 12-month lost-days table per work type, for offshore and marine work. Milestone 4; synthetic data. Reuses XLG board project/WeatherWindows.dc.html (design only, no source yet).', [
  { id: 'before', label: 'Before', html: notYet('Offshore calendars pack exists (Store), but no weather windows.') },
  { id: 'after', label: 'Windows', html: chrome(weather('grid'), { ...WP, notes: [flow(sn('<b>Import the 12-month table</b> (F182 template): lost days per work type per month.'), sn('<b>Edit a month</b> (yellow cell): the exceptions and the preview follow, live or on Preview.'), sn('<b>A blank cell</b> is refused with its reason; nothing is guessed.'))] }) },
  { id: 'cal', label: 'Calendar', html: chrome(weather('cal'), { ...WP, notes: [flow(sn('<b>Apply</b> asks once for calendars:write; then the calendar and A20 move as one undo step.'), sn('<b>Risk P80 run</b> feeds the windows into the risk model; nothing is written.'))] }) },
  { id: 'kpi', label: 'Home card', html: chrome(weather('kpi'), { notes: [flow(sn('<b>Click the card</b> to open the Weather tab on that month.'), sn('The card reads only; it never changes the schedule.'))] }) },
], {
  must: ['12-month table in (F182): lost days per work type per month; a blank cell refused', 'Calendar exceptions out, previewed before Apply; hourly metocean input later', 'Workable % per month as P50 and P80 bars for the selected operation', 'Calendar proposal with the activities it moves; calendars:write (T2) asked on first Apply', 'Home KPI card "workable days this month"', 'Export .xlsx / Import with review, like every add-in'],
  motion: [['Bars', 'Month bars grow from the base, 200 ms, 20 ms stagger'], ['Cells', 'Workable cells recolour 150 ms on a limit change'], ['Reduce Motion', 'Bars at full height, no stagger']],
  stories: [['CPA-051', 'new', 'Weather tab: 12-month lost-days table in, calendar exceptions out (milestone 4)'], ['CPA-056', 'new', 'Calendar proposal P50 / P80 with calendars:write after Apply'], ['CPA-057', 'new', 'Home KPI card: workable days this month']],
  where: '<span><b>zzTakeOff:</b> a suite ships a top tab, a toolbar popover and data (libraries, custom properties) together.</span><span><b>Solvarium:</b> top tab "Weather", Home KPI card, calendar.pack + risk.model; XLG WeatherWindows reuses the core.</span>',
}, 'after');

// CP12 monthly report
const PL = [0, 4, 9, 18, 30, 44, 58, 70, 80, 88, 95, 100], EA = [0, 3, 8, 15];
const VAR = gc('Variance · August 2024', ['Activity', 'Baseline finish', 'Current finish', 'Variance (wd)', 'Reason'], [
  ['A4 Bulk exc. — zone A', N('09/08/2024'), N('23/08/2024'), C('+10', 'bad'), E('late permit, notice 18/07')],
  ['A7 Piling — zone A', N('16/08/2024'), N('21/08/2024'), C('+3', 'warn'), E('rain, week 31')],
  ['A10 Formwork slab A', N('30/08/2024'), N('28/08/2024'), C('−2', 'ok'), '—'],
], { w: [190, 110, 110, 100, 260] });
const run = `${strip('Monthly report', 'cpa.monthly 0.1 · drawn', true, `<span class="tabs2" style="height:28px;border:0;padding:0 0 0 10px"><span class="on">Run</span><span>Designer</span><span>Company</span></span>`)}<div class="g3">${fld('Report', 'Monthly progress (1 of 4 starter reports)')}${fld('Period', 'August 2024 · status date 30/08/2024')}${fld('Baseline', 'BL1 · 15/07/2024')}</div><div class="g2" style="grid-template-columns:1fr 1fr">${nw(box('Period', `<div class="kv"><div><span>Planned</span><b>18%</b></div><div><span>Earned</span><b>15%</b></div><div><span>Finish change</span><b>+5 wd</b></div><div><span>Critical joined</span><b>2</b></div></div>${svgS(PL, EA)}`))}${nw(box('Draft narrative · for review', `<p style="margin:0;font-size:12.5px;line-height:19px">Progress in August was <u>15%</u><sup>[1]</sup> against <u>18%</u><sup>[2]</sup> planned. Completion moved <u>+5 wd</u><sup>[3]</sup>, mainly from the late permit on A4 (<u>+10 wd</u><sup>[4]</sup>), partly recovered on A10 (<u>−2 wd</u><sup>[5]</sup>). Two activities joined the critical path.</p><span class="dim">Built from the numbers only; every number links to its cell. Edit before you send.</span>`))}</div>${nw(VAR)}<div class="acts">${b2('Print / PDF')}${b2('Export .docx', true)}${b2('Export .xlsx')}${b2('Copy table')}${b2('Refresh data')}<span class="sp"></span>${b2('Ask: summarise this month')}</div>`;
const designer = `${strip('Monthly report', 'cpa.monthly 0.1 · drawn', false, `<span class="tabs2" style="height:28px;border:0;padding:0 0 0 10px"><span>Run</span><span class="on">Designer</span><span>Company</span></span>`)}<div class="g2" style="grid-template-columns:1.3fr 1fr">${nw(gc('Columns · Variance section', ['Field', 'Format', 'Width', 'Σ in totals'], [['Activity', 'text', N('190'), '—'], ['Baseline finish', 'dd/mm/yyyy', N('110'), '—'], ['Current finish', 'dd/mm/yyyy', N('110'), '—'], ['Variance (wd)', 'signed integer', N('100'), E('yes')], ['Reason', 'text, typed', N('260'), '—']], { w: [180, 140, 70, 90], right: b2('Add field') }))}${nw(box('Layout', `${fld('Group by', 'WBS level 2 · then by contractor')}${fld('Sections', 'Summary · S-curve · Variance · Critical path · Look-ahead · Notes')}${fld('Standard notes', 'Scope, Exclusions, Basis of the report (library)')}<div class="acts">${b2('Save report', true)}${b2('Copy')}${b2('Export designs')}${b2('Import designs')}</div>`))}</div><div class="alert" role="status" style="background:#F6F6F6;border-color:#D4D4D4"><b style="color:#404040">Designer is for admins</b><span>Locked by the company Designer PIN; everyone else runs the saved reports.</span></div>`;
const company = `${strip('Monthly report', 'cpa.monthly 0.1 · drawn', false, `<span class="tabs2" style="height:28px;border:0;padding:0 0 0 10px"><span>Run</span><span>Designer</span><span class="on">Company</span></span>`)}<div class="g2">${nw(box('Company profile', `${fld('Company', 'Construction demo Ltd')}${fld('Address', '1 Demo Road')}${fld('Signed by', 'Planning lead')}${fld('Logo', 'logo.png · resized on save')}${fld('Letterhead', 'Bar, teal accent')}<div class="acts">${b2('Save profile', true)}${b2('Use as my profile')}${b2('New')}</div>`))}${nw(box('Where it is saved', `<div class="kv"><div><span>Profile</span><b>company</b></div><div><span>My choice</span><b>my login</b></div><div><span>Storage</span><b>12 % used</b></div></div><span>One profile serves every add-in that exports: the EOT notice (CP04) and this report.</span>`))}</div>`;
const nobase = `${strip('Monthly report', 'cpa.monthly 0.1 · drawn')}<div class="alert" role="alert"><b>This report needs a baseline</b><span>Set one in Plan · Baseline, then press Refresh data. Variance and the S-curve stay empty until then; nothing is guessed.</span></div>`;
const MP = { extra: ['Community', 'Monthly report'], on: 'Monthly report' };
board('CP12-monthly', 'CP12', 'LATER', 'Monthly report: run, design, company profile', 'Lives in: <b>its own top tab, "Monthly report"</b>, plus a dashboard tile. Read only (T0); export on a click. Milestone 5; numbers illustrative. Reuses XLG board project/ReportBuilder.dc.html (design only, no source yet).', [
  { id: 'before', label: 'Before', html: notYet('Reports export exists; no period report, no narrative.') },
  { id: 'after', label: 'Run', html: chrome(run, { ...MP, notes: [flow(sn('<b>Pick a period</b>: KPIs, S-curve, narrative and variance follow the status date.'), sn('<b>Hover a [n] mark</b> to light its cell in the variance grid.'), sn('<b>Type a Reason</b> (yellow cells); it is kept with this project, not in the report design.'))] }) },
  { id: 'designer', label: 'Designer', html: chrome(designer, { ...MP, notes: [flow(sn('<b>Drag a field</b> into Columns; set format, width and Σ.'), sn('<b>Export designs</b> moves reports to another company workspace.'))] }) },
  { id: 'company', label: 'Company', html: chrome(company, { ...MP, notes: [flow(sn('<b>Use as my profile</b>: the letterhead follows your login; coworkers pick their own.'), sn('Storage meter turns amber over 80 %.'))] }) },
  { id: 'nobase', label: 'No baseline', html: chrome(nobase, { ...MP, notes: [flow(sn('<b>Set a baseline</b>, then Refresh data: the report fills in.'), sn('Nothing is guessed when the baseline is missing.'))] }) },
], {
  must: ['Run: report, period, baseline; KPI tiles, S-curve planned vs earned, variance grid, draft narrative', 'Narrative from the numbers only, marked for review; every number links to its cell', 'Print / PDF, Export .docx, Export .xlsx, Copy table, all on a click; Refresh data', 'Designer for admins (PIN): columns with format and Σ, group by, sections, standard notes; export / import designs', 'Company profile: letterhead and logo shared by every exporting add-in; my choice follows my login', 'No baseline state says what to do'],
  motion: [['Chart', 'S-curve draws left to right, 400 ms'], ['Marks', '[n] hover lights the cell 150 ms'], ['Reduce Motion', 'Chart drawn at once']],
  stories: [['CPA-052', 'new', 'Monthly report Run tab with S-curve, variance, narrative (milestone 5)'], ['CPA-058', 'new', 'Report Designer for admins with 4 starter reports'], ['CPA-059', 'new', 'Company profile shared by every exporting add-in']],
  where: '<span><b>zzTakeOff:</b> Report Creator: admins design, everyone runs; company profiles; starter reports; designs move between workspaces.</span><span><b>Solvarium:</b> top tab "Monthly report", dashboard tile, report.export; XLG ReportBuilder reuses the core.</span>',
}, 'after');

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
  ['Open the Store', 'Click the Add-ins tab: the Store lists every add-in, the five community add-ins among them.', 'Add-ins tab · Store page', ['CP01'], 'new', 'the Store window (F171), opened from Add-ins'],
  ['Read the add-in page', 'What it may do, what it includes, where it shows up, its Discussion and Help.', 'Add-ins · add-in page', ['CP02'], 'new'],
  ['Install', 'Approve the scopes (read, propose). Remove later puts everything back.', 'Add-ins · consent', ['CP03'], 'built', 'Store window > Install'],
  ['Work in its tab', 'Fragnet & EOT: event, days, activity. Field progress: drop the field sheet.', 'Top tab after Community', ['CP04', 'CP05'], 'partial', 'Assist chat: "fragnet: late permit, 10 days before A4" or attach the sheet'],
  ['Preview, then Accept', 'The proposal shows the finish shift. Accept = one undo step; Ctrl+Z takes it back.', 'Add-in tab · Proposal', ['CP04', 'CP05'], 'partial', 'chat preview; "commit progress ..." in the chat'],
  ['Ask for help', 'An answer with sources, or a Community post you preview before Send.', 'Add-in tab · Help · Community tab', ['CP07', 'CP06'], 'partial', 'solv cpa help; Community windows (F173-F177)'],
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
<tr><td><b>Add-in tab</b></td><td>The planner, after install</td><td>Add-ins > Install, then its top tab</td><td><span class="stat new">New</span></td><td>—</td></tr>
<tr><td><b>In-app chat</b></td><td>The planner</td><td>Assist: type the sentence or attach the sheet</td><td><span class="stat partial">Partial</span></td><td>fragnet and progress answers; help tool not wired yet</td></tr>
<tr><td><b>CLI</b></td><td>Scripts, CI, an agent in a terminal</td><td><code>node server/bridge/solv.mjs</code> (REPL)</td><td><span class="stat built">Built</span></td><td>solv cpa fragnet / progress / help / registry</td></tr>
<tr><td><b>MCP</b></td><td>Claude Code, Cursor, Hermes</td><td><code>solv mcp</code> (stdio) or <code>solv serve</code> (HTTP)</td><td><span class="stat built">Built</span></td><td>tools solv.cpa.*; tab relay in the MCP window (F173)</td></tr>
<tr><td><b>WebMCP</b></td><td>A browser agent on the open tab</td><td>Settings > Agent access > WebMCP on</td><td><span class="stat partial">Partial</span></td><td>app/src/plugins/webmcp.js, no switch on screen yet</td></tr>
</tbody></table>`;
writeFileSync(R + '/CP00-workflow.dc.html', page('CP00 Workflow', `<div class="wf"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">WORKFLOW</span>CP00 · START HERE</span><h1>How to use the community add-ins and the agent doors</h1><p class="ext">Two ways in, one answer. The planner works in the app; an agent works through a door. Both end in a proposal the planner accepts in the app.</p></div>
${planner}${agentLane}
<div class="g2" style="grid-template-columns:1.5fr 1fr;gap:18px"><div style="display:flex;flex-direction:column;gap:10px"><span class="lbl">Which door when</span>${doors}</div><div style="display:flex;flex-direction:column;gap:10px"><span class="lbl">Try it now (terminal, from the repo)</span><pre class="term">$ node server/bridge/solv.mjs
solv> <b>tools cpa</b>
solv> <b>cpa fragnet --dataset construction --event "late permit" --days 10 --before A4</b>
solv> <b>cpa progress --dataset construction --csv @field-return.csv</b>
solv> <b>cpa help --question "why is the fragnet tied to A3?"</b>
solv> <b>exit</b></pre><div class="card"><span class="lbl">Rules on every door</span><ul class="must"><li>Read and propose only: no tool installs, deploys, commits or writes the schedule</li><li>The planner accepts in the app; Accept is one undo step</li><li>Same input, same answer on every door (test:cpa holds it)</li><li>Client schedules stay local; a Community post is anonymised and previewed first</li></ul></div></div></div></div>`, 'renderVals() { return {}; }', 1640, 1500));

// ---------------------------------------------------------------- cover, index
const nS = STORIES.length, cnt = (s) => STORIES.filter(x => x.st === s).length;
writeFileSync(R + '/Main.dc.html', page('CPA canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">MILESTONE 0</span>canvas version 4 · 4 Nov 2026</span><h1>Community add-ins and agent doors</h1></div><p class="lead">Five community add-ins on the Store, one loop (discover, install, propose, Accept, report, ask for help), and four doors on one schema: in-app agent, MCP, the solv CLI and WebMCP. PRD docs/plans/community-plugins-agent.prd.md.</p><div class="stl"><div><b>${boards.length}</b><span>boards</span></div><div><b>${nS}</b><span>stories</span></div><div><b>${cnt('built') + cnt('partial')}</b><span>built or partial today</span></div><div><b>${cnt('new')}</b><span>new in the MVP</span></div></div><div class="two"><div class="blk"><h2>Where things live (checked against zzTakeOff)</h2><ul><li>Store: the Add-ins tab gets its own page (zzTakeOff: Plugin Store page)</li><li>Community: its own top tab (zzTakeOff: Community tab)</li><li>An installed add-in window: inside the Add-ins tab, My add-ins (owner, 4 Nov 2026; was its own top tab)</li><li>Agent access: Settings (zzTakeOff: Settings > MCP / AI Agents)</li></ul></div><div class="blk"><h2>How to read a board</h2><ul><li>Left: the window, real Solvarium chrome captured on 3 Nov 2026; Before is the app today</li><li>Start with CP00 Workflow: the planner steps and the agent steps side by side</li><li>Yellow outline with a NEW pill: a tab or block that is new</li><li>Dark note in the window: how to use it (drop, hover, press)</li><li>Teal "Where today" line under a Built or Partial story: where to find it in the app or the terminal now</li><li>Right: What it must show, Motion (animate-ui), Stories, Where it lives</li><li>Body pieces are uiux A2 (tpl 2, neutral) with Solvarium teal; outlines 1 px #A3A3A3</li></ul></div><div class="blk"><h2>MVP (PRD 8)</h2><ul><li>Plugins 1 and 4: one core shared by every door</li><li>Help tool on every door; CLI REPL, SKILL.md, registry file</li><li>WebMCP read + propose behind a switch, default off</li></ul></div><div class="blk"><h2>Owner decisions open</h2><ul><li>Tabs: Community as a top tab; plugin windows as top tabs (new placement)</li><li>PLG-002 schema row for structural and progress proposals (add-in tabs)</li><li>Installer host; Hub card code</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 1180));
const IH = 220 + STORIES.length * 40 + STORIES.filter(x => x.today).length * 30;
writeFileSync(R + '/Index.dc.html', page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Story</th><th>What</th><th style="width:120px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<div class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</div>` : s.today ? `<div class="today">Where today: ${s.today}</div>` : ''}</td><td><span class="stat ${s.st}">${STAT[s.st]}</span></td><td><a href="${s.file}">${s.code}</a> ${boards.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const W = 1640, H = 1500, gx = 80, gy = 120;
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: 1180, title: 'Cover: Community add-ins and agent doors' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every story and its board' }, 'CP00-workflow.dc.html': { x: 2 * (W + gx), y: 300, w: W, h: 1500, title: 'CP00 · Workflow: how to use the community add-ins and the agent doors' } };
const tiers = [['Add-ins page: Store, add-in inside, add-in page, install (4 boards)', ['CP01', 'CP13', 'CP02', 'CP03']], ['Add-in tabs, Community tab and help (4 boards)', ['CP04', 'CP05', 'CP06', 'CP07']], ['Agent doors: Settings and CLI (2 boards)', ['CP08', 'CP09']], ['Later: milestones 4 and 5, drawn only (3 boards)', ['CP10', 'CP11', 'CP12']]];
const notes = { 'n-start': { x: 0, y: 0, text: 'CPA canvas: start here', kind: 'title1', maxW: 3 * W + 2 * gx } };
let y = 300 + Math.max(1500, IH) + 420;
tiers.forEach(([t, codes], k) => {
  notes['n-t' + k] = { x: 0, y: y - 300, text: t, kind: 'title1', maxW: 4 * W + 3 * gx };
  codes.forEach((c, i) => { const x = boards.find(q => q.code === c); b[x.file] = { x: i * (W + gx), y, w: W, h: H, title: x.title, is_interactive: true }; });
  y += H + gy + 300;
});
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-03T08:20:00Z' }, title: 'Solvarium Community add-ins and agent doors', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log(Object.keys(b).length + ' boards, ' + STORIES.length + ' stories');
