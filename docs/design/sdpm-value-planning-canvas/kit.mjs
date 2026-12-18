export const BOARD_CSS = String.raw`
:root{
  --ground:#E8EAEE;--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;
  --line:#E2E5EC;--line-2:#D3D7E1;--surface:#FFFFFF;
  --accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#075E5D;
  --text:#171717;--text-2:#383838;--muted:#525252;--dim:#595959;
  --navy:#1B2A4A;--navy-2:#283E6B;--yellow:#FFC91B;--amber:#8A5000;
  --ok:#166534;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;
  --warn:#734400;--warn-soft:#FDF6E3;--warn-line:#E8C97A;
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
button{cursor:pointer}

.board{width:1640px;padding:44px 56px 52px;background:var(--ground);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.hd{display:flex;flex-direction:column;gap:8px}
.hdt{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}
.ey{display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--muted)}
.tier{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;padding:4px 9px;border-radius:99px;background:var(--navy);color:var(--on-accent)}
.tier.wa{background:var(--navy);color:var(--on-accent)}
.tier.wb{background:var(--accent-ink);color:var(--on-accent)}
.tier.wc{background:var(--navy-2);color:var(--on-accent)}
.tier.wd{background:var(--text-2);color:var(--on-accent)}
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px;color:var(--text)}
.ext{font-size:13.5px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none;flex-wrap:wrap}
.vw button{height:30px;padding:0 11px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12px;font-weight:500;color:var(--muted)}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:32px;align-items:flex-start}
.win{width:1108px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:388px;flex:none;display:flex;flex-direction:column;gap:14px}

.ch-top{width:100%;height:34px;object-fit:cover;object-position:left top;display:block;border-bottom:1px solid var(--line)}
.ch-mid{display:flex;min-height:690px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:690px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:34px;height:690px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-status{width:100%;height:22px;object-fit:cover;object-position:left bottom;display:block;border-top:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--panel);overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

.p6-bar{display:flex;align-items:center;gap:12px;padding:0 12px;height:28px;background:var(--surface);border-bottom:1px solid var(--line);font-size:12px;color:var(--text-2)}
.p6-bar .act{color:var(--accent-ink);font-weight:600;border-bottom:2px solid var(--accent);padding:5px 2px}
.p6-bar .r{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.w-hdr{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--surface);border-bottom:1px solid var(--line);gap:10px;flex-wrap:wrap}
.w-ttl{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--text)}
.w-code{font-family:var(--font-mono);font-size:12px;font-weight:700;padding:2px 6px;border-radius:var(--radius-s);background:var(--accent-soft);color:var(--accent-ink)}
.w-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}

.rail6{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;padding:8px 14px;background:var(--card);border-bottom:1px solid var(--line)}
.stg{display:flex;flex-direction:column;gap:2px;padding:6px 8px;border-radius:var(--radius-m);border:1px solid var(--line-2);background:var(--surface);font-size:11.5px}
.stg.on{border-color:var(--accent);background:var(--accent-soft)}
.stg b{font-size:12px;color:var(--text)}
.stg small{font-family:var(--font-mono);font-size:11px;color:var(--muted)}

.btn{height:28px;padding:0 10px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.btn.pri{background:var(--accent-ink);border-color:var(--accent-2);color:var(--on-accent);font-weight:600}
.btn.warn{background:var(--warn-soft);border-color:var(--warn-line);color:var(--warn);font-weight:600}
.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;font-family:var(--font-mono);font-size:11.5px;font-weight:600}
.pill.ok{background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}
.pill.warn{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.pill.bad{background:var(--bad-soft);color:var(--bad);border:1px solid var(--bad-line)}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink)}

.pad{padding:14px;display:flex;flex-direction:column;gap:14px;flex:1;min-height:0}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.ptitle{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:flex;align-items:center;justify-content:space-between}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:9px 11px;display:flex;flex-direction:column;gap:2px}
.kpi span{font-size:12px;color:var(--muted)}
.kpi b{font-size:17px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text)}
.kpi small{font-size:12px;color:var(--accent-ink)}

.formula-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 12px;border-radius:var(--radius-l);background:var(--navy);color:var(--on-accent);font-family:var(--font-mono);font-size:12px}
.formula-bar b{color:var(--yellow)}

.tbl{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}
.tbl th{text-align:left;padding:6px 8px;background:var(--card);border-bottom:1px solid var(--line-2);font-size:11.5px;font-weight:600;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tbl td{padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.tbl tr.hi td{background:var(--accent-soft)}
.mono{font-family:var(--font-mono);font-size:12px}
.num{text-align:right;font-variant-numeric:tabular-nums}

.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);padding:0 14px;background:var(--card)}
.tab{padding:7px 12px;font-size:12px;font-weight:500;color:var(--muted);border-bottom:2px solid transparent}
.tab.act{color:var(--accent-ink);font-weight:600;border-bottom-color:var(--accent);background:var(--surface)}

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

.new{outline:2px solid var(--yellow);outline-offset:2px;border-radius:var(--radius-l);position:relative;margin-top:6px}
.newtag{position:absolute;top:-11px;left:8px;background:var(--yellow);color:var(--navy);font-family:var(--font-mono);font-size:11.5px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:2;white-space:nowrap}
.part{outline:2px dashed var(--amber);outline-offset:2px;border-radius:var(--radius-l);position:relative;margin-top:6px}
.parttag{position:absolute;top:-11px;left:8px;background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber);font-family:var(--font-mono);font-size:11.5px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:2;white-space:nowrap}
.note{position:relative;max-width:335px;background:var(--navy);color:var(--on-accent);font-size:12px;line-height:16px;padding:7px 10px;border-radius:var(--radius-l);box-shadow:var(--shadow-note);z-index:3}
.note b{color:var(--yellow);font-weight:600}
.note.pn{border-left:4px solid var(--yellow)}
.notes-bar{display:flex;flex-wrap:wrap;gap:10px;padding:10px 14px;background:var(--card);border-top:1px solid var(--line)}

.cover-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.tier-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.tier-card h2{margin:0;font-size:16px;font-weight:600;color:var(--text)}
.tier-card a{color:var(--accent-ink);text-decoration:none;font-weight:500}
.tier-card a:hover{text-decoration:underline}
.board-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px}
.muted-desc{font-size:12.5px;color:var(--muted)}
.legend-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding-top:6px}
.legend-box{padding:10px 12px;background:var(--panel)}
svg.viz{width:100%;height:auto;display:block}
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

export function chromeWrap(menuActive, bodyHtml, notesHtml, offlineMode = false) {
  const menus = ['File', 'Edit', 'View', 'Project', 'Enterprise', 'Tools', 'Admin', 'Help', 'Solvarium'];
  const bar = menus.map((m) => `<span class="${m === menuActive ? 'act' : ''}">${m}</span>`).join('');
  const topChrome = offlineMode
    ? `<div style="height:32px;background:var(--navy);color:var(--on-accent);display:flex;align-items:center;justify-content:space-between;padding:0 14px;font-size:12px;font-weight:600"><span>Solvarium · Value-Based Planning &amp; SDPM Workbench</span><span class="mono" style="color:var(--yellow)">F222 · V(π) = f(time, cost, risk, benefits)</span></div>`
    : `<img class="ch-top" src="./img/c-top.png" alt="Solvarium top bar" />`;
  const leftRail = offlineMode
    ? `<div style="width:26px;background:var(--card);border-right:1px solid var(--line);display:flex;flex-direction:column;align-items:center;padding-top:10px;gap:12px;font-family:var(--font-mono);font-size:10px;color:var(--muted)"><span>G</span><span>R</span><span>V</span><span>S</span></div>`
    : `<img class="ch-rail" src="./img/c-rail.png" alt="Solvarium left rail" />`;
  const rightRail = offlineMode
    ? `<div style="width:28px;background:var(--card);border-left:1px solid var(--line);display:flex;flex-direction:column;align-items:center;padding-top:10px;gap:12px;font-family:var(--font-mono);font-size:10px;color:var(--muted)"><span>U4</span><span>AI</span></div>`
    : `<img class="ch-rrail" src="./img/c-rrail.png" alt="Solvarium right inspector rail" />`;
  const statusChrome = offlineMode
    ? `<div style="height:22px;background:var(--card);border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 12px;font-family:var(--font-mono);font-size:11px;color:var(--muted)"><span>Engine: Rust WASM (solvarium-p6-cpm + rcpsp-rl option-gated) · AIRL Reference Intact</span><span>Vd = $250,000/d · P75 Target Locked</span></div>`
    : `<img class="ch-status" src="./img/c-status.png" alt="Solvarium status bar" />`;
  return `${topChrome}
<div class="p6-bar">${bar}<span class="r">Riverside &amp; Solar VBP Golden · DD 18-Dec-26 · Vd $250k/d</span></div>
<div class="ch-mid">
  ${leftRail}
  <div class="ch-body">${bodyHtml}</div>
  ${rightRail}
</div>
<div class="notes-bar">${notesHtml}</div>
${statusChrome}`;
}

export function renderBoard(b, height = 1980) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.surfaceLabel)}" /><div class="before-cap"><b>Before (current Solvarium @ 1600x900):</b> ${esc(b.beforeCaption)}</div></div>`;
    }
    return `<div style="display:{{disp_${s.id}}}">${chromeWrap(b.menuActive, s.bodyHtml, b.notesHtml, false)}</div>`;
  }).join('\n');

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
<div class="board" data-screen="${esc(b.screenId)}">
  <div class="hd">
    <div class="hdt">
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="ey"><span class="tier ${b.waveClass}">${esc(b.waveLabel)}</span><span>${esc(b.code)} · ${esc(b.surfaceLabel)} · ${esc(b.eyebrow)}</span></div>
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
      <div class="card"><div class="lbl">Motion</div><div class="motion">${b.motion.map(([k, v]) => `<div class="m"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}<div class="m"><span>Reduce Motion</span><span>Cross-fade only (120ms); zero spring or slide.</span></div></div></div>
      <div class="card"><div class="lbl">Stories</div>${b.stories.map(storyHtml).join('')}</div>
      <div class="card"><div class="lbl">Where it lives</div><div class="where">${b.where.map(([k, v]) => `<span><b>${esc(k)}:</b> ${esc(v)}</span>`).join('')}</div></div>
      <div class="card"><div class="lbl">States</div><ul class="states">${statesList}</ul></div>
    </div>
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
