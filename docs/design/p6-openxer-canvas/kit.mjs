// Shared board kit, Solvarium design tokens, real chrome wrapper, and cover/index builders
// for docs/design/p6-openxer-canvas/.

export const BOARD_CSS = String.raw`
/* Solvarium tokens from app/src/design/b1.css & app/src/styles.css */
:root{
  --ground:#E8EAEE;--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;
  --line:#E2E5EC;--line-2:#D3D7E1;--surface:#FFFFFF;
  --accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#075E5D;
  --text:#171717;--text-2:#383838;--muted:#525252;--dim:#595959;
  --navy:#1B2A4A;--navy-2:#283E6B;--yellow:#FFC91B;--amber:#9A5B00;
  --ok:#166534;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;
  --warn:#7A4900;--warn-soft:#FDF6E3;--warn-line:#E8C97A;
  --bad:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;
  --spot-bg:rgba(255,201,27,.22);
  --shadow-pill:0 1px 2px rgba(23,27,38,.14);
  --shadow-win:0 24px 56px -28px rgba(23,27,38,.36);
  --shadow-note:0 8px 20px -8px rgba(23,27,38,.45);
  --font-sans:'Inter','Segoe UI',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --radius-s:4px;--radius-m:6px;--radius-l:8px;--radius-xl:12px;
}
body{margin:0;background:var(--ground)}
*{box-sizing:border-box}
button,input,select{font-family:inherit;font-size:inherit;color:inherit}
button{cursor:default}

.board{width:1640px;padding:44px 56px 52px;background:var(--ground);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.hd{display:flex;flex-direction:column;gap:8px}
.hdt{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}
.ey{display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--muted)}
.tier{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;padding:4px 9px;border-radius:99px;background:var(--navy);color:var(--on-accent)}
.tier.w1{background:var(--navy);color:var(--on-accent)}
.tier.w2{background:var(--accent);color:var(--on-accent)}
.tier.w3{background:var(--navy-2);color:var(--on-accent)}
.tier.w4{background:var(--text-2);color:var(--on-accent)}
.ttl{margin:0;font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.7px;color:var(--text)}
.ext{font-size:13.5px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none}
.vw button{height:30px;padding:0 13px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12.5px;font-weight:500;color:var(--muted)}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:32px;align-items:flex-start}
.win{width:1108px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:388px;flex:none;display:flex;flex-direction:column;gap:14px}

/* Real Solvarium chrome framing */
.ch-top{width:100%;height:34px;object-fit:cover;object-position:left top;display:block;border-bottom:1px solid var(--line)}
.ch-mid{display:flex;min-height:680px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:680px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:34px;height:680px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-status{width:100%;height:22px;object-fit:cover;object-position:left bottom;display:block;border-top:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--panel);overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* P6 Menu bar & window header inside app body */
.p6-bar{display:flex;align-items:center;gap:12px;padding:0 12px;height:28px;background:var(--surface);border-bottom:1px solid var(--line);font-size:12px;color:var(--text-2)}
.p6-bar .act{color:var(--accent-ink);font-weight:600;border-bottom:2px solid var(--accent);padding:5px 2px}
.p6-bar .r{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.w-hdr{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--surface);border-bottom:1px solid var(--line);gap:10px}
.w-ttl{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--text)}
.w-code{font-family:var(--font-mono);font-size:12px;font-weight:700;padding:2px 6px;border-radius:var(--radius-s);background:var(--accent-soft);color:var(--accent-ink)}
.w-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}

/* Controls */
.btn{height:28px;padding:0 10px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.btn.pri{background:var(--accent);border-color:var(--accent-2);color:var(--on-accent);font-weight:600}
.btn.warn{background:var(--warn-soft);border-color:var(--warn-line);color:var(--warn);font-weight:600}
.btn:disabled{opacity:.6;background:var(--card-2);color:var(--muted)}
.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;font-family:var(--font-mono);font-size:12px;font-weight:600}
.pill.ok{background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}
.pill.warn{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.pill.bad{background:var(--bad-soft);color:var(--bad);border:1px solid var(--bad-line)}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink)}

/* Body layout utilities */
.pad{padding:12px 14px;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:11px 12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.ptitle{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:flex;align-items:center;justify-content:space-between}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:9px 11px;display:flex;flex-direction:column;gap:2px}
.kpi span{font-size:12px;color:var(--muted)}
.kpi b{font-size:17px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text)}
.kpi small{font-size:12px;color:var(--accent-ink)}

/* Dense enterprise table */
.tbl{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}
.tbl th{text-align:left;padding:6px 8px;background:var(--card);border-bottom:1px solid var(--line-2);font-size:12px;font-weight:600;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tbl td{padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.tbl tr.hi td{background:var(--accent-soft)}
.tbl tr.crit td:first-child{border-left:3px solid var(--bad)}
.mono{font-family:var(--font-mono);font-size:12px}
.num{text-align:right;font-variant-numeric:tabular-nums}

/* Form rows */
.frow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid var(--line);font-size:12.5px}
.frow:last-child{border-bottom:0}
.chk{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text)}
.box{width:14px;height:14px;border-radius:3px;border:1.5px solid var(--accent);background:var(--accent);color:var(--on-accent);display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex:none}
.box.off{background:var(--surface);border-color:var(--line-2);color:transparent}
.fld{display:inline-flex;align-items:center;height:26px;padding:0 8px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--surface);font-size:12px;color:var(--text)}

/* Gantt mini-bars & charts */
.gantt-row{display:grid;grid-template-columns:72px 200px 52px 54px minmax(0,1fr);align-items:center;gap:6px;padding:4px 6px;border-bottom:1px solid var(--line);font-size:12px}
.gtrack{position:relative;height:18px;background:var(--panel);border-radius:3px;overflow:hidden}
.gbar{position:absolute;top:2px;height:8px;border-radius:2px;background:var(--accent)}
.gbar.crit{background:var(--bad)}
.gbar.bl{top:11px;height:4px;background:var(--navy-2);opacity:.75}
.spot{position:absolute;top:0;bottom:0;background:var(--spot-bg);border-left:2px solid var(--accent);border-right:1px dashed var(--amber)}

/* Aside cards */
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.lbl{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.must{margin:0;padding-left:17px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;line-height:17px}
.motion{display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:16px}
.motion .m{display:flex;gap:8px}.motion .m span:first-child{font-family:var(--font-mono);font-size:12px;font-weight:600;color:var(--navy-2);white-space:nowrap}
.st{display:flex;flex-direction:column;gap:3px;border-top:1px solid var(--line);padding-top:7px}
.sti{display:flex;align-items:center;gap:6px}
.sid{font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--text)}
.src{font-family:var(--font-mono);font-size:12px;font-weight:600;padding:2px 6px;border-radius:4px;background:var(--card-2);color:var(--muted)}
.stat{margin-left:auto;font-family:var(--font-mono);font-size:12px;font-weight:700;padding:2px 7px;border-radius:99px}
.stat.built{background:var(--ok-soft);color:var(--ok)}
.stat.partial{background:var(--warn-soft);color:var(--warn)}
.stat.new{background:var(--navy);color:var(--on-accent)}
.stt{font-size:12px;line-height:16px;color:var(--text)}
.tkt{font-size:12px;line-height:16px;color:var(--muted);display:flex;flex-direction:column;gap:2px;margin-top:2px}
.tkt b{color:var(--text);font-weight:600}
.gap{font-size:12px;line-height:16px;color:var(--warn)}.gap b{color:var(--warn);font-weight:700}
.where{display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:16px}
.states{margin:0;padding-left:17px;display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:16px}

/* Spec-to-canvas markers & callouts */
.new{outline:2px solid var(--yellow);outline-offset:2px;border-radius:var(--radius-l);position:relative}
.newtag{position:absolute;top:-11px;left:8px;background:var(--yellow);color:var(--navy);font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:2;white-space:nowrap}
.part{outline:2px dashed var(--amber);outline-offset:2px;border-radius:var(--radius-l);position:relative}
.parttag{position:absolute;top:-11px;left:8px;background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber);font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:2;white-space:nowrap}
.note{position:relative;max-width:290px;background:var(--navy);color:var(--on-accent);font-size:12px;line-height:16px;padding:7px 10px;border-radius:var(--radius-l);box-shadow:var(--shadow-note);z-index:3}
.note b{color:var(--yellow);font-weight:600}
.note.pn{border-left:4px solid var(--yellow)}
.notes-bar{display:flex;flex-wrap:wrap;gap:10px;padding:10px 14px;background:var(--card);border-top:1px solid var(--line)}
.latertag{margin-left:5px;background:var(--card-2);color:var(--muted);border:1px solid var(--line-2);font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 5px;border-radius:99px}

/* Reference strip (OpenXER original UI) */
.ref-strip{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.ref-head{display:flex;align-items:baseline;justify-content:space-between;gap:16px}
.ref-head h2{margin:0;font-size:14px;font-weight:600;color:var(--text)}
.ref-head span{font-size:12px;color:var(--muted)}
.ref-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.ref-item{margin:0;display:flex;flex-direction:column;gap:6px;background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-l);padding:8px}
.ref-item img{width:100%;height:210px;object-fit:contain;background:var(--surface);border-radius:var(--radius-s);display:block}
.ref-item figcaption{font-size:12px;color:var(--muted);line-height:16px}
.m0{margin:0}.pad-row{padding:6px 8px}.muted-desc{font-size:12.5px;color:var(--muted)}.legend-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding-top:6px}.legend-box{padding:10px 12px;background:var(--panel)}

/* Cover & Index styling */
.cover-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.tier-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.tier-card h2{margin:0;font-size:16px;font-weight:600;color:var(--text)}
.tier-card a{color:var(--accent-ink);text-decoration:none;font-weight:500}
.tier-card a:hover{text-decoration:underline}
.board-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px}
`;

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function storyHtml(st) {
  const gap = st.status === 'partial'
    ? `<div class="gap"><b>Exists:</b> ${esc(st.exists)} <b>Missing:</b> ${esc(st.missing)}</div>`
    : '';
  const tkt = (st.status === 'new' || st.status === 'partial')
    ? `<div class="tkt"><span><b>Location:</b> ${esc(st.location)}</span><span><b>Does:</b> ${esc(st.does)}</span><span><b>Blocked by:</b> ${esc(st.blockedBy || 'None')}</span><span><b>Accept:</b> ${esc(st.accept)}</span></div>`
    : '';
  return `<div class="st"><div class="sti"><span class="sid">${esc(st.id)}</span><span class="src">${esc(st.src)}</span><span class="stat ${st.status}">${st.status === 'built' ? 'Built' : st.status === 'partial' ? 'Partial' : 'New'}</span></div><div class="stt">${esc(st.summary)}</div>${gap}${tkt}</div>`;
}

export function renderBoard(b, height = 1620) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (today's Solvarium @ 1600x900):</b> ${esc(b.beforeCaption)}</div></div>`;
    }
    return `<div style="display:{{disp_${s.id}}}">${chromeWrap(b.menuActive, s.bodyHtml, b.notesHtml)}</div>`;
  }).join('\n');

  const refCards = b.refs.map((r) =>
    `<figure class="ref-item"><img src="./img/${r.img}" alt="${esc(r.cap)}" /><figcaption>${esc(r.cap)}</figcaption></figure>`
  ).join('');

  const statesList = b.states.map((s) =>
    `<li class="state" data-state="${s.id}"><b>${esc(s.label)}</b> · <b>Entry:</b> ${esc(s.entry)} · <b>Data:</b> ${esc(s.data)}</li>`
  ).join('');

  const defaultState = b.states.find((s) => s.id === 'after') ? 'after' : b.states[0].id;
  const renderValsLines = b.states.map((s) =>
    `is_${s.id}: v === '${s.id}', go_${s.id}: () => this.setState({ v: '${s.id}' }), disp_${s.id}: v === '${s.id}' ? 'block' : 'none'`
  ).join(',\n      ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(b.code)} ${esc(b.title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=JetBrains+Mono:wght@500;600;700&amp;display=swap" rel="stylesheet">
<style>${BOARD_CSS}</style>
</helmet>
<div class="board" data-screen="${esc(b.screen)}">
  <div class="hd">
    <div class="hdt">
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="ey"><span class="tier ${b.waveClass}">${esc(b.waveLabel)}</span><span>${esc(b.code)} · ${esc(b.screen)} · ${esc(b.eyebrow)}</span></div>
        <h1 class="ttl">${esc(b.title)}</h1>
        <div class="ext"><b>Extends:</b> ${esc(b.extendsText)} &#160;·&#160; <b>Lives in:</b> ${esc(b.livesIn)}</div>
      </div>
      <div class="vw" role="group" aria-label="View state">${stateButtons}</div>
    </div>
  </div>
  <div class="rw">
    <div class="win">
      ${statePanels}
    </div>
    <div class="aside">
      <div class="card"><div class="lbl">What it must show</div><ul class="must">${b.mustShow.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>
      <div class="card"><div class="lbl">Motion</div><div class="motion">${b.motion.map(([k, v]) => `<div class="m"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}<div class="m"><span>Reduce Motion</span><span>Cross-fade only (120ms); no slide or spring.</span></div></div></div>
      <div class="card"><div class="lbl">Stories</div>${b.stories.map(storyHtml).join('')}</div>
      <div class="card"><div class="lbl">Where it lives</div><div class="where">${b.where.map(([k, v]) => `<span><b>${esc(k)}:</b> ${esc(v)}</span>`).join('')}</div></div>
      <div class="card"><div class="lbl">States</div><ul class="states">${statesList}</ul></div>
    </div>
  </div>
  <div class="ref-strip">
    <div class="ref-head"><h2>Reference: the original UI</h2><span>OpenXER v0.1.2 (MIT / Apache-2.0) — cropped desktop screenshots for behavioral parity only; Solvarium keeps its own tokens and chrome.</span></div>
    <div class="ref-grid">${refCards}</div>
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1640,"height":${height}}}'>
class Component extends DCLogic {
  state = { v: '${defaultState}' };
  renderVals() {
    const v = this.state.v;
    return {
      ${renderValsLines}
    };
  }
}
</script>
</body>
</html>`;
}

function chromeWrap(menuActive, bodyHtml, notesHtml) {
  const menus = ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'Admin', 'Help', 'Solvarium'];
  const bar = menus.map((m) => `<span class="${m === menuActive ? 'act' : ''}">${m}</span>`).join('');
  return `<img class="ch-top" src="./img/c-top.png" alt="Solvarium top bar" />
<div class="p6-bar">${bar}<span class="r">P6 Mode · MRTI-U14 · DD 16-Nov-26 · Rust CPM</span></div>
<div class="ch-mid">
  <img class="ch-rail" src="./img/c-rail.png" alt="Solvarium left rail" />
  <div class="ch-body">${bodyHtml}</div>
  <img class="ch-rrail" src="./img/c-rrail.png" alt="Solvarium right inspector rail" />
</div>
<div class="notes-bar">${notesHtml}</div>
<img class="ch-status" src="./img/c-status.png" alt="Solvarium status bar" />`;
}
