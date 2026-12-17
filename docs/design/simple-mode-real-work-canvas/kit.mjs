// Shared board kit, Solvarium B1 + Simple Workbench (--sm-*) + Classic P6 (--p6c-*) semantic tokens,
// real captured Simple Mode chrome wrapper, and interactive Before/After DCLogic board renderer.

export const BOARD_CSS = String.raw`
/* Solvarium B1 + Simple Workbench + Classic P6 semantic tokens (WCAG AA/AAA verified, 0 raw hex outside :root) */
:root{
  --ground:#E8EAEE;--panel:#F8F9FA;--card:#F4F5F7;--card-2:#E9ECEF;--track:#E5E7EB;
  --line:#DDE1E8;--line-2:#C8CED8;--surface:#FFFFFF;
  --accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#075E5D;
  --text:#171717;--text-2:#374151;--muted:#4B5563;--dim:#595959;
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

  /* Classic Primavera P6 semantic tokens reused inside Simple Gantt */
  --p6c-cell-bg:#FFFFFF;--p6c-cell-ink:#171717;--p6c-grid-line:#C8CED8;
  --p6c-hdr-bg:#E2E7EF;--p6c-hdr-ink:#172033;--p6c-hdr-hi:#FFFFFF;--p6c-hdr-lo:#9AA5B4;
  --p6c-sel-bg:#D2E4F8;--p6c-sel-ink:#0F2342;--p6c-sel-ring:#1D5BB8;
  --p6c-wbs-l0-bg:#1B3B6F;--p6c-wbs-l0-ink:#FFFFFF;
  --p6c-wbs-l1-bg:#2E5B88;--p6c-wbs-l1-ink:#FFFFFF;
  --p6c-wbs-l2-bg:#D6EEF8;--p6c-wbs-l2-ink:#0F2942;
  --p6c-bar-rem:#167A35;--p6c-bar-crit:#C81E1E;--p6c-bar-act:#1D4E89;
  --p6c-bar-bl-fill:#EAB308;--p6c-bar-bl-edge:#8A6500;
  --p6c-bar-wbs:#171717;--p6c-milestone:#171717;
  --p6c-weekend:#EEF1F5;--p6c-dd-line:#1D5BB8;
  --p6c-row-h:24px;
}
body{margin:0;background:var(--ground)}
*{box-sizing:border-box}
button,input,select{font-family:inherit;font-size:inherit;color:inherit}
button{cursor:default}

.board{width:1600px;max-width:100%;padding:40px 44px 48px;background:var(--ground);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.hd{display:flex;flex-direction:column;gap:8px}
.hdt{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}
.ey{display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--muted)}
.tier{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;padding:4px 9px;border-radius:99px;background:var(--navy);color:var(--on-accent)}
.tier.w1{background:var(--navy);color:var(--on-accent)}
.tier.w2{background:var(--accent);color:var(--on-accent)}
.tier.w3{background:var(--navy-2);color:var(--on-accent)}
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px;color:var(--text)}
.ext{font-size:13.5px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none}
.vw button{height:30px;padding:0 12px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12.5px;font-weight:500;color:var(--muted)}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:28px;align-items:flex-start}
.win{flex:1;min-width:0;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:388px;flex:none;display:flex;flex-direction:column;gap:14px}

/* Real captured Simple Mode chrome */
.ch-top{width:100%;height:34px;object-fit:cover;object-position:left top;display:block;border-bottom:1px solid var(--line)}
.ch-status{width:100%;height:22px;object-fit:cover;object-position:left bottom;display:block;border-top:1px solid var(--line)}
.ch-body{display:flex;flex-direction:column;background:var(--panel);min-height:660px;overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* Simple Workbench Top Bar + Health Strip + Split Shell */
.smw-top{display:flex;align-items:center;gap:8px;padding:6px 12px;background:var(--surface);border-bottom:1px solid var(--line);flex-wrap:wrap}
.smw-logo{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px;color:var(--text)}
.smw-logo-tile{width:22px;height:22px;border-radius:var(--radius-s);background:var(--accent);color:var(--on-accent);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px}
.smw-health{display:flex;align-items:center;gap:10px;padding:5px 12px;background:var(--card);border-bottom:1px solid var(--line);font-size:12px;color:var(--text-2);flex-wrap:wrap}
.smw-health b{color:var(--text);font-family:var(--font-mono)}
.smw-shell{display:flex;flex:1;min-height:560px;background:var(--surface);overflow:hidden}
.smw-chat{width:292px;flex:none;background:var(--panel);border-right:1px solid var(--line-2);display:flex;flex-direction:column;overflow:hidden}
.smw-chat.wide{width:348px}
.smw-chat.collapsed{width:36px;align-items:center;padding:8px 0}
.smw-chat-hd{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-bottom:1px solid var(--line);font-weight:600;font-size:12.5px;background:var(--surface)}
.smw-chat-body{flex:1;padding:10px;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.smw-chat-foot{padding:8px 10px;border-top:1px solid var(--line);background:var(--surface);display:flex;flex-direction:column;gap:6px}
.smw-main{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--surface);overflow:hidden}
.smw-tabs{display:flex;align-items:center;gap:2px;padding:6px 10px 0;background:var(--card);border-bottom:1px solid var(--line-2);overflow:hidden}
.smw-tab{height:28px;padding:0 11px;border:1px solid transparent;border-bottom:0;border-radius:var(--radius-m) var(--radius-m) 0 0;background:transparent;color:var(--muted);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.smw-tab.on{background:var(--surface);border-color:var(--line-2);color:var(--text);font-weight:600}
.smw-tab-r{margin-left:auto;display:inline-flex;align-items:center;gap:6px;padding-bottom:4px}

.gt-tb{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line);flex-wrap:wrap}
.btn{height:26px;padding:0 9px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.btn.pri{background:var(--accent);border-color:var(--accent-2);color:var(--on-accent);font-weight:600}
.btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-ink);font-weight:600}
.btn.warn{background:var(--warn-soft);border-color:var(--warn-line);color:var(--warn);font-weight:600}
.btn.bad{background:var(--bad-soft);border-color:var(--bad-line);color:var(--bad);font-weight:600}
.seg{display:inline-flex;padding:2px;background:var(--card-2);border:1px solid var(--line-2);border-radius:var(--radius-m);gap:2px}
.seg .sb{height:22px;padding:0 8px;border:0;border-radius:var(--radius-s);background:transparent;color:var(--muted);font-size:12px;font-weight:500}
.seg .sb.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}
.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;font-family:var(--font-mono);font-size:12px;font-weight:600;white-space:nowrap}
.pill.ok{background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}
.pill.warn{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.pill.bad{background:var(--bad-soft);color:var(--bad);border:1px solid var(--bad-line)}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink);border:1px solid var(--line-2)}
.pill.navy{background:var(--navy);color:var(--on-accent)}

/* Popover / Card / Grid surfaces */
.pop-panel{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:10px 12px;box-shadow:var(--shadow-pill);display:flex;flex-direction:column;gap:8px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.kpi-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.kpi-box span{font-size:12px;color:var(--muted);font-weight:500}
.kpi-box b{font-size:20px;line-height:24px;font-family:var(--font-mono);color:var(--text)}
.kpi-box small{font-size:12px;color:var(--muted)}
.drop-zone{border:2px dashed var(--accent);background:var(--accent-soft);border-radius:var(--radius-l);padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--accent-ink);font-weight:500}

/* Classic P6 Table + Gantt mini-grid inside Simple Gantt */
.p6c-split{display:flex;flex:1;min-height:330px;background:var(--p6c-cell-bg);border-bottom:1px solid var(--line-2);overflow:hidden}
.p6c-tbl{width:460px;flex:none;display:flex;flex-direction:column;border-right:1px solid var(--line-2);overflow:hidden}
.p6c-gantt{flex:1;min-width:0;display:flex;flex-direction:column;position:relative;overflow:hidden}
.p6c-thead{display:flex;height:32px;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);color:var(--p6c-hdr-ink);font-size:12px;font-weight:600;flex:none}
.p6c-th{display:flex;align-items:center;padding:0 6px;border-right:1px solid var(--p6c-hdr-lo);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.p6c-th.grow{flex:1;min-width:0}
.p6c-row{display:flex;height:var(--p6c-row-h);border-bottom:1px solid var(--p6c-grid-line);background:var(--p6c-cell-bg);color:var(--p6c-cell-ink);font-size:12px;align-items:stretch;flex:none}
.p6c-td{display:flex;align-items:center;padding:0 6px;border-right:1px solid var(--p6c-grid-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;flex:none}
.p6c-td.mono{font-family:var(--font-mono)}
.p6c-td.num{justify-content:flex-end;font-family:var(--font-mono)}
.p6c-td.grow{flex:1;min-width:0}
.p6c-row.wbs-0{background:var(--p6c-wbs-l0-bg);color:var(--p6c-wbs-l0-ink);font-weight:700}
.p6c-row.wbs-1{background:var(--p6c-wbs-l1-bg);color:var(--p6c-wbs-l1-ink);font-weight:700}
.p6c-row.sel{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);font-weight:600}
.p6c-row.sel .editing{background:var(--surface);outline:2px solid var(--p6c-sel-ring);outline-offset:-2px;color:var(--text)}
.g-track{position:relative;flex:1;height:var(--p6c-row-h);border-bottom:1px solid var(--p6c-grid-line);background:var(--surface)}
.g-bar{position:absolute;top:5px;height:10px;border-radius:2px;background:var(--p6c-bar-rem)}
.g-bar.crit{background:var(--p6c-bar-crit)}
.g-bar-act{position:absolute;top:0;left:0;height:10px;background:var(--p6c-bar-act);border-radius:2px 0 0 2px}
.g-bar-bl{position:absolute;top:16px;height:4px;background:var(--p6c-bar-bl-fill);border:1px solid var(--p6c-bar-bl-edge);border-radius:1px}
.g-wbs{position:absolute;top:8px;height:5px;background:var(--p6c-bar-wbs)}
.g-mile{position:absolute;top:7px;width:10px;height:10px;background:var(--p6c-milestone);transform:rotate(45deg)}
.g-dd{position:absolute;top:0;bottom:0;left:24%;width:2px;background:var(--p6c-dd-line);pointer-events:none}

/* Histogram & Proposal Cards */
.hist{display:flex;align-items:flex-end;gap:8px;height:130px;padding:12px 10px 8px;background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-m);position:relative}
.hist-limit{position:absolute;left:0;right:0;bottom:74px;border-top:2px dashed var(--bad);font-size:12px;color:var(--bad);text-align:right;padding-right:6px;font-family:var(--font-mono);font-weight:600}
.hist-col{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end}
.hist-bar{width:100%;max-width:34px;border-radius:3px 3px 0 0;background:var(--accent)}
.hist-bar.over{background:var(--bad)}
.hist-lbl{font-size:12px;font-family:var(--font-mono);color:var(--muted)}
.chat-msg{padding:8px 10px;border-radius:var(--radius-m);font-size:12px;line-height:1.4;border:1px solid var(--line);background:var(--surface);color:var(--text)}
.chat-msg.user{background:var(--accent-soft);border-color:var(--line-2);color:var(--text);align-self:flex-end}
.prop-card{background:var(--surface);border:1px solid var(--accent);border-radius:var(--radius-m);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.pb-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.pb-chip{padding:6px 8px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);text-align:left;font-size:12px;font-weight:600;color:var(--text);display:flex;flex-direction:column;gap:2px}
.pb-chip small{font-weight:400;color:var(--muted);font-size:12px}

/* Spec-to-Canvas Markers, Notes & 5 Aside Cards */
.new{position:relative;outline:2px solid var(--yellow);outline-offset:1px;border-radius:var(--radius-m)}
.part{position:relative;outline:2px dashed var(--amber);outline-offset:1px;border-radius:var(--radius-m)}
.newtag,.parttag{display:inline-flex;align-items:center;padding:1px 6px;border-radius:4px;font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.03em;vertical-align:middle;margin-right:6px;white-space:nowrap}
.newtag{background:var(--yellow);color:var(--text)}
.parttag{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.notes-bar{display:flex;gap:10px;padding:10px 14px;background:var(--card);border-top:1px solid var(--line);flex-wrap:wrap}
.note{background:var(--navy);color:var(--on-accent);padding:8px 11px;border-radius:var(--radius-m);font-size:12px;line-height:1.4;box-shadow:var(--shadow-note);flex:1;min-width:260px}
.note b{color:var(--yellow);font-weight:700}

.card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.lbl{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.must,.states{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--text-2)}
.motion{display:flex;flex-direction:column;gap:6px;font-size:12px}
.m{display:flex;justify-content:space-between;gap:10px;padding-bottom:5px;border-bottom:1px solid var(--line)}
.m span:first-child{font-weight:600;color:var(--text);white-space:nowrap}
.m span:last-child{color:var(--muted);text-align:right}
.st{display:flex;flex-direction:column;gap:4px;padding:8px 0;border-bottom:1px solid var(--line)}
.st:last-child{border-bottom:0;padding-bottom:0}
.sti{display:flex;align-items:center;gap:6px}
.sid{font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--navy);background:var(--card-2);padding:1px 6px;border-radius:4px}
.src{font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.stat{margin-left:auto;font-family:var(--font-mono);font-size:12px;font-weight:700;padding:1px 7px;border-radius:99px}
.stat.built{background:var(--ok-soft);color:var(--ok)}
.stat.partial{background:var(--warn-soft);color:var(--warn)}
.stat.new{background:var(--yellow);color:var(--text)}
.stt{font-size:12.5px;color:var(--text);font-weight:500}
.gap,.tkt{font-size:12px;color:var(--text-2);background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-s);padding:6px 8px;display:flex;flex-direction:column;gap:3px}
.gap b,.tkt b{color:var(--text)}
.where{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-2)}
.where b{color:var(--text)}

/* Cover & Index boards */
.cover-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.cover-grid-3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.kpi{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:16px 18px;display:flex;flex-direction:column;gap:4px}
.kpi span{font-family:var(--font-mono);font-size:12px;font-weight:600;color:var(--muted);text-transform:uppercase}
.kpi b{font-size:26px;line-height:30px;color:var(--text);font-weight:700}
.kpi small{font-size:12px;color:var(--muted)}
.tier-card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.tier-card h2{margin:0;font-size:16px;font-weight:600}
.tier-card h2 a{color:var(--accent-ink);text-decoration:none}
.muted-desc{font-size:12.5px;color:var(--muted)}
.legend-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding-top:6px}
.legend-box{padding:10px 12px;background:var(--panel)}
.idx-tbl{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line-2);font-size:12px}
.idx-tbl th{background:var(--card);color:var(--text);text-align:left;padding:8px 10px;border-bottom:1px solid var(--line-2);font-family:var(--font-mono);font-size:12px}
.idx-tbl td{padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.idx-tbl a{color:var(--accent-ink);font-weight:600;text-decoration:none}
.sec-pad{padding:12px;display:flex;flex-direction:column;gap:10px}
.box-p{padding:10px 12px;background:var(--panel);display:flex;flex-direction:column;gap:8px}
.box-s{padding:10px 12px;background:var(--surface);display:flex;flex-direction:column;gap:8px}
.box-w{padding:10px 12px;background:var(--warn-soft);display:flex;align-items:center;justify-content:space-between;gap:10px}
.box-b{padding:10px 12px;background:var(--bad-soft);display:flex;align-items:center;justify-content:space-between;gap:10px}
.row-sb{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.row-g{display:inline-flex;align-items:center;gap:6px}
.txt-m{font-size:12px;color:var(--muted)}
.txt-2{font-size:12px;color:var(--text-2)}
.w-440{max-width:440px}
.w-52{width:52px}
.ml-auto{margin-left:auto}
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
  return `<div class="st"><div class="sti"><span class="sid">${esc(st.id)}</span><span class="src">${esc(st.prdId)}</span><span class="stat ${st.status}">${st.status === 'built' ? 'Built' : st.status === 'partial' ? 'Partial' : 'New'}</span></div><div class="stt">${esc(st.summary)}</div>${gap}${tkt}</div>`;
}

export function chromeWrap(bodyHtml, notesHtml) {
  return `<img class="ch-top" src="./img/chrome-top.png" alt="Solvarium Simple Mode top bar" />
<div class="ch-body">${bodyHtml}</div>
<div class="notes-bar">${notesHtml}</div>
<img class="ch-status" src="./img/chrome-status.png" alt="Solvarium live status bar" />`;
}

export function renderBoard(b, height = 1660) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (today's Solvarium Simple Mode @ 1600x900, commit ${esc(b.beforeCommit || '3f2209ee1')}):</b> ${esc(b.beforeCaption)}</div></div>`;
    }
    return `<div style="display:{{disp_${s.id}}}">${chromeWrap(s.bodyHtml, b.notesHtml)}</div>`;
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
