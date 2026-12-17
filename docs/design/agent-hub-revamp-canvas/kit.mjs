// Shared board kit & Solvarium B1 + Classic P6 tokens for docs/design/agent-hub-revamp-canvas/.
// All colors & sizes use semantic CSS variables in :root (0 raw hex in markup, 0 overflow at 1600px).

export const BOARD_CSS = String.raw`
:root{
  --ground:#E8EAEE;--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;
  --line:#E2E5EC;--line-2:#D3D7E1;--surface:#FFFFFF;
  --accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#075E5D;
  --text:#171717;--text-2:#383838;--muted:#475569;--dim:#525252;
  --navy:#1B2A4A;--navy-2:#283E6B;--yellow:#FFC91B;--amber:#9A5B00;
  --ok:#166534;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;
  --warn:#7A4900;--warn-soft:#FDF6E3;--warn-line:#E8C97A;
  --bad:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;
  --spot-bg:rgba(255,201,27,.18);
  --shadow-pill:0 1px 2px rgba(23,27,38,.14);
  --shadow-win:0 20px 44px -24px rgba(23,27,38,.32);
  --shadow-note:0 8px 20px -8px rgba(23,27,38,.45);
  --shadow-menu:2px 3px 8px rgba(23,32,51,.18);
  --shadow-dlg:0 12px 28px rgba(23,32,51,.28);
  --font-sans:'Inter','Segoe UI',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --radius-s:3px;--radius-m:6px;--radius-l:8px;--radius-xl:12px;
  --p6c-chrome-bg:#E4E8EE;--p6c-chrome-bar:#D8DFE9;--p6c-chrome-surface:#F0F3F7;
  --p6c-chrome-hi:#FFFFFF;--p6c-chrome-lo:#9AA5B4;--p6c-chrome-border:#AEB7C4;
  --p6c-chrome-ink:#172033;--p6c-chrome-muted:#334155;
  --p6c-chrome-hover-bg:#1D4E89;--p6c-chrome-hover-ink:#FFFFFF;
  --p6c-chrome-title-bg:#1B3B6F;--p6c-chrome-title-ink:#FFFFFF;
  --p6c-chrome-gutter:#EEF1F5;--p6c-grid-line:#C8CED8;
  --p6c-hdr-bg:#E2E7EF;--p6c-hdr-ink:#172033;
  --p6c-sel-bg:#D2E4F8;--p6c-sel-ink:#0F2342;--p6c-sel-ring:#1D5BB8;
  --p6c-bar-rem:#167A35;--p6c-bar-crit:#C81E1E;--p6c-bar-act:#1D4E89;
}
body{margin:0;background:var(--ground)}
*{box-sizing:border-box}
button,input,select{font-family:inherit;font-size:inherit;color:inherit}
button{cursor:default}

.board{width:1600px;max-width:100%;padding:36px 44px 44px;background:var(--ground);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:22px;overflow:hidden}
.hd{display:flex;flex-direction:column;gap:8px}
.hdt{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
.ey{display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.06em;color:var(--muted)}
.tier{font-family:var(--font-mono);font-size:11.5px;font-weight:700;letter-spacing:.06em;padding:3px 9px;border-radius:99px;background:var(--navy);color:var(--on-accent)}
.tier.w1{background:var(--navy);color:var(--on-accent)}
.tier.w2{background:var(--accent);color:var(--on-accent)}
.tier.w3{background:var(--navy-2);color:var(--on-accent)}
.ttl{margin:0;font-size:28px;line-height:34px;font-weight:600;letter-spacing:-.5px;color:var(--text)}
.ext{font-size:13px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none;flex-wrap:wrap}
.vw button{height:30px;padding:0 11px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12px;font-weight:500;color:var(--muted);white-space:nowrap}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:24px;align-items:flex-start}
.win{width:1100px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:388px;flex:none;display:flex;flex-direction:column;gap:14px}

/* Real Solvarium chrome framing */
.ch-top{width:100%;height:34px;object-fit:cover;object-position:left top;display:block;border-bottom:1px solid var(--line)}
.ch-mid{display:flex;min-height:610px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:610px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:32px;height:610px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--panel);overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* Status bar */
.st-bar{height:24px;background:var(--p6c-chrome-bar);border-top:1px solid var(--p6c-chrome-lo);display:flex;align-items:center;padding:0 10px;gap:12px;font-size:11.5px;color:var(--p6c-chrome-ink)}
.st-bar .sep{width:1px;height:13px;background:var(--p6c-chrome-lo)}
.st-bar .mono{font-family:var(--font-mono);color:var(--p6c-chrome-muted)}

/* Aside-style Settings / AI Hub Shell */
.hub{display:grid;grid-template-columns:208px minmax(0,1fr);flex:1;min-height:580px;background:var(--surface)}
.hub-nav{background:var(--panel);border-right:1px solid var(--line);padding:12px 10px;display:flex;flex-direction:column;gap:10px}
.hub-srch{height:28px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);padding:0 9px;font-size:12px;color:var(--muted);display:flex;align-items:center;justify-content:space-between}
.hub-grp{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);padding:4px 8px 2px}
.hub-ni{height:30px;padding:0 9px;border:0;border-radius:var(--radius-m);background:transparent;color:var(--text-2);font-size:12.5px;font-weight:500;display:flex;align-items:center;justify-content:space-between;text-align:left;width:100%}
.hub-ni.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.hub-main{padding:16px 20px;display:flex;flex-direction:column;gap:14px;background:var(--surface);min-width:0}
.hub-h{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding-bottom:10px}
.hub-h h2{margin:0;font-size:17px;font-weight:600;color:var(--text)}
.hub-h p{margin:2px 0 0;font-size:12px;color:var(--muted)}
.hcard{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);overflow:hidden}
.hcard-hd{padding:9px 13px;background:var(--panel);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:12.5px;color:var(--text)}
.hrow{padding:9px 13px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12.5px}
.hrow:last-child{border-bottom:0}
.hrow-t{display:flex;flex-direction:column;gap:2px;min-width:0}
.hrow-t b{color:var(--text);font-weight:600}
.hrow-t span{font-size:11.5px;color:var(--muted)}
.hrow-r{display:flex;align-items:center;gap:7px;flex:none}

/* Buttons, Pills, Selects */
.btn{height:26px;padding:0 10px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.btn.pri{background:var(--accent);border-color:var(--accent-2);color:var(--on-accent);font-weight:600}
.btn.bad{border-color:var(--bad-line);color:var(--bad);background:var(--bad-soft)}
.btn.gh{background:var(--panel)}
.pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--card-2);color:var(--text-2);border:1px solid var(--line-2)}
.pill.ok{background:var(--ok-soft);color:var(--ok);border-color:var(--ok-line)}
.pill.warn{background:var(--warn-soft);color:var(--warn);border-color:var(--warn-line)}
.pill.bad{background:var(--bad-soft);color:var(--bad);border-color:var(--bad-line)}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink);border-color:var(--accent)}
.sel{height:26px;padding:0 8px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px}
.tbl{width:100%;border-collapse:collapse;font-size:12px}
.tbl th{text-align:left;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line-2);font-weight:600;color:var(--muted);font-size:11.5px}
.tbl td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:middle}
.tbl tr:last-child td{border-bottom:0}
.mono{font-family:var(--font-mono);font-size:11.5px}

/* Classic P6 Menu + Gantt + OpenXER-parity Chat Panel */
.p6m-bar{display:flex;align-items:center;height:24px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo);padding:0 6px;gap:2px;font-size:12px;color:var(--p6c-chrome-ink)}
.p6m-i{height:20px;padding:0 8px;border-radius:var(--radius-s);display:inline-flex;align-items:center;color:var(--p6c-chrome-ink);background:transparent;border:0;font-size:12px}
.p6m-i.open{background:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink);font-weight:600}
.p6-split{display:grid;grid-template-columns:minmax(0,1fr) 396px;flex:1;min-height:560px;background:var(--surface)}
.p6-gantt{display:flex;flex-direction:column;border-right:1px solid var(--p6c-chrome-lo);background:var(--surface);min-width:0}
.p6-filt{height:24px;background:var(--p6c-chrome-surface);border-bottom:1px solid var(--p6c-grid-line);padding:0 10px;display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:var(--p6c-chrome-ink)}
.p6-gtbl{width:100%;border-collapse:collapse;font-size:11.5px}
.p6-gtbl th{background:var(--p6c-hdr-bg);color:var(--p6c-hdr-ink);padding:4px 7px;border-bottom:1px solid var(--p6c-chrome-lo);border-right:1px solid var(--p6c-grid-line);text-align:left;font-weight:600}
.p6-gtbl td{padding:4px 7px;border-bottom:1px solid var(--p6c-grid-line);border-right:1px solid var(--p6c-grid-line);white-space:nowrap}
.p6-gtbl tr.wbs td{background:var(--p6c-chrome-title-bg);color:var(--p6c-chrome-title-ink);font-weight:600}
.p6-gtbl tr.sel td{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);font-weight:600}
.bar-cell{position:relative;width:150px}
.gbar{height:10px;border-radius:2px;background:var(--p6c-bar-rem);display:inline-block}
.gbar.crit{background:var(--p6c-bar-crit)}

/* Chat Side Panel */
.chat-pane{display:flex;flex-direction:column;background:var(--surface);min-width:0}
.chat-hd{padding:7px 10px;background:var(--panel);border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:5px}
.chat-hd-r{display:flex;align-items:center;gap:6px}
.chat-msgs{flex:1;padding:10px;display:flex;flex-direction:column;gap:9px;background:var(--surface);font-size:12px}
.chat-usr{align-self:flex-end;background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);border:1px solid var(--p6c-sel-ring);border-radius:var(--radius-m);padding:6px 9px;max-width:88%;font-weight:500}
.tool-box{border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--panel);overflow:hidden;font-size:11.5px}
.tool-row{display:flex;align-items:center;justify-content:space-between;padding:4px 8px;border-bottom:1px solid var(--line);gap:8px}
.tool-row:last-child{border-bottom:0}
.tool-k{font-family:var(--font-mono);color:var(--muted);width:84px;flex:none}
.tool-t{flex:1;color:var(--text);font-weight:500}
.q-card{border:1px solid var(--accent);border-radius:var(--radius-m);background:var(--accent-soft);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.diff-card{border:1px solid var(--warn-line);border-radius:var(--radius-m);background:var(--warn-soft);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.act-link{color:var(--accent-ink);text-decoration:underline;font-family:var(--font-mono);font-weight:600;background:transparent;border:0;padding:0;font-size:11.5px}
.chat-comp{padding:8px 10px;border-top:1px solid var(--line-2);background:var(--panel);display:flex;flex-direction:column;gap:6px}
.chat-ctx{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)}
.chat-pill{flex:1;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-s);padding:2px 6px;color:var(--text-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chat-in{min-height:42px;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-m);padding:6px 8px;font-size:12px;color:var(--muted)}
.chat-ft{display:flex;align-items:center;justify-content:space-between;gap:6px}

/* Classic Dialog Overlay */
.dlg-stage{flex:1;background:var(--p6c-chrome-bg);padding:16px;display:flex;align-items:flex-start;justify-content:center;gap:14px;position:relative}
.dlg{width:760px;background:var(--surface);border:1px solid var(--p6c-chrome-lo);border-radius:var(--radius-m);box-shadow:var(--shadow-dlg);overflow:hidden}
.dlg-hd{height:28px;background:var(--p6c-chrome-title-bg);color:var(--p6c-chrome-title-ink);padding:0 10px;display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:600}
.dlg-bd{display:grid;grid-template-columns:minmax(0,1fr) 152px;gap:12px;padding:12px}
.dlg-rail{display:flex;flex-direction:column;gap:6px}
.p6-dd{width:248px;background:var(--surface);border:1px solid var(--p6c-chrome-lo);box-shadow:var(--shadow-menu);padding:3px 0;font-size:12px}
.p6-ddr{height:23px;padding:0 10px;display:flex;align-items:center;justify-content:space-between;color:var(--p6c-chrome-ink)}
.p6-ddr.hov{background:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink);font-weight:600}
.p6-ddsep{height:1px;background:var(--p6c-grid-line);margin:3px 6px}

/* Spec-to-Canvas Markers & Notes */
.new{outline:2px solid var(--yellow);outline-offset:2px;border-radius:var(--radius-m);position:relative}
.part{outline:2px dashed var(--amber);outline-offset:2px;border-radius:var(--radius-m);position:relative}
.newtag,.parttag{display:inline-flex;align-items:center;gap:4px;font-family:var(--font-mono);font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:4px;letter-spacing:.04em}
.newtag{background:var(--yellow);color:var(--text)}
.parttag{background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber)}
.notes-bar{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px;background:var(--card);border-top:1px solid var(--line)}
.note{background:var(--navy);color:var(--on-accent);padding:7px 10px;border-radius:var(--radius-m);font-size:11.5px;line-height:1.4;box-shadow:var(--shadow-note);max-width:340px}
.note b{color:var(--yellow)}

/* Aside Cards */
.card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.lbl{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.must{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--text-2)}
.motion{display:flex;flex-direction:column;gap:4px;font-size:12px}
.m{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--line);padding-bottom:3px}
.m:last-child{border-bottom:0;padding-bottom:0}
.m span:first-child{font-weight:600;color:var(--text)}
.m span:last-child{color:var(--muted);text-align:right}
.st{border-top:1px solid var(--line);padding-top:7px;display:flex;flex-direction:column;gap:3px}
.st:first-of-type{border-top:0;padding-top:0}
.sti{display:flex;align-items:center;gap:6px;font-family:var(--font-mono);font-size:12px}
.sid{font-weight:700;color:var(--navy)}
.src{color:var(--muted)}
.stat{margin-left:auto;padding:1px 6px;border-radius:99px;font-size:10.5px;font-weight:700}
.stat.built{background:var(--ok-soft);color:var(--ok)}
.stat.partial{background:var(--warn-soft);color:var(--warn)}
.stat.new{background:var(--spot-bg);color:var(--text)}
.stt{font-size:12px;color:var(--text)}
.gap{font-size:11.5px;color:var(--warn);background:var(--warn-soft);padding:4px 7px;border-radius:var(--radius-s)}
.tkt{display:flex;flex-direction:column;gap:2px;font-size:11.5px;color:var(--muted)}
.where{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--text-2)}
.states{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:var(--text-2)}

/* Cover & Index */
.cover-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.kpi,.tier-card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:14px 16px;display:flex;flex-direction:column;gap:4px}
.kpi span{font-family:var(--font-mono);font-size:12px;color:var(--muted);text-transform:uppercase}
.pad-sm{padding:6px}
.doc-bar{padding:8px 12px;background:var(--panel);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}
.sel-row{background:var(--p6c-sel-bg)}
.sk-prev{padding:8px 10px;font-size:12px}
.kpi b{font-size:22px;color:var(--text)}
.kpi small{font-size:12px;color:var(--muted)}
.tier-card h2{margin:4px 0 2px;font-size:15px}
.tier-card a{color:var(--navy);text-decoration:none}
.muted-desc{font-size:12px;color:var(--muted)}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.legend-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.legend-box{padding:6px 10px;background:var(--panel);display:inline-flex;align-items:center;gap:8px;font-size:12px}
.idx-tbl{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line-2);font-size:12px}
.idx-tbl th{background:var(--p6c-hdr-bg);color:var(--p6c-hdr-ink);text-align:left;padding:7px 10px;border-bottom:1px solid var(--p6c-chrome-lo);font-family:var(--font-mono);font-size:11.5px}
.idx-tbl td{padding:6px 10px;border-bottom:1px solid var(--line)}
.idx-tbl a{color:var(--navy);font-weight:600;text-decoration:none}
`;

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function storyHtml(st) {
  const gap = st.status === 'partial'
    ? `<div class="gap"><b>Exists:</b> ${esc(st.exists)} <b>Missing:</b> ${esc(st.missing)}</div>`
    : '';
  const tkt = (st.status === 'new' || st.status === 'partial')
    ? `<div class="tkt"><span><b>Location:</b> ${esc(st.location)}</span><span><b>Does:</b> ${esc(st.does)}</span><span><b>Blocked by:</b> ${esc(st.blockedBy || 'None')}</span><span><b>Accept:</b> ${esc(st.accept)}</span></div>`
    : '';
  return `<div class="st" data-feature="${esc(st.id)}"><div class="sti"><span class="sid">${esc(st.id)}</span><span class="src">${esc(st.prdId)}</span><span class="stat ${st.status}">${st.status === 'built' ? 'Built' : st.status === 'partial' ? 'Partial' : 'New'}</span></div><div class="stt">${esc(st.summary)}</div>${gap}${tkt}</div>`;
}

function chromeWrap(bodyHtml, notesHtml, statusHtml) {
  return `<img class="ch-top" src="./img/c-top.png" alt="Solvarium top header bar" />
<div class="ch-mid">
  <img class="ch-rail" src="./img/c-rail.png" alt="Solvarium left rail" />
  <div class="ch-body">${bodyHtml}</div>
  <img class="ch-rrail" src="./img/c-rrail.png" alt="Solvarium right inspector rail" />
</div>
${statusHtml}
<div class="notes-bar">${notesHtml}</div>`;
}

export function renderBoard(b, height = 1520) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (live Solvarium @ 1600×900, http://127.0.0.1:33036):</b> ${esc(b.beforeCaption)}</div></div>`;
    }
    return `<div style="display:{{disp_${s.id}}}">${chromeWrap(s.bodyHtml, b.notesHtml, s.statusHtml || b.defaultStatusHtml)}</div>`;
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
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1600,"height":${height}}}'>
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
