// Shared board kit, Solvarium B1 + Classic P6 (--p6c-*) semantic tokens, real chrome wrapper,
// and Classic P6 Table/Gantt/WBS rendering helpers for docs/design/p6-classic-gantt-canvas/.

export const BOARD_CSS = String.raw`
/* Solvarium B1 tokens (app/src/styles.css & app/src/design/b1.css) + Classic P6 semantic tokens (--p6c-*) */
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

  /* Classic Primavera P6 semantic tokens (WCAG AA/AAA verified) */
  --p6c-cell-bg:#FFFFFF;--p6c-cell-ink:#171717;--p6c-grid-line:#C8CED8;
  --p6c-hdr-bg:#E2E7EF;--p6c-hdr-ink:#172033;--p6c-hdr-hi:#FFFFFF;--p6c-hdr-lo:#9AA5B4;
  --p6c-sel-bg:#D2E4F8;--p6c-sel-ink:#0F2342;--p6c-sel-ring:#1D5BB8;
  --p6c-wbs-l0-bg:#1B3B6F;--p6c-wbs-l0-ink:#FFFFFF;
  --p6c-wbs-l1-bg:#2E5B88;--p6c-wbs-l1-ink:#FFFFFF;
  --p6c-wbs-l2-bg:#D6EEF8;--p6c-wbs-l2-ink:#0F2942;
  --p6c-wbs-l3-bg:#D9F2E1;--p6c-wbs-l3-ink:#10331D;
  --p6c-wbs-l4-bg:#FCF3C6;--p6c-wbs-l4-ink:#3B2E00;
  --p6c-bar-rem:#167A35;--p6c-bar-crit:#C81E1E;--p6c-bar-act:#1D4E89;
  --p6c-bar-bl-fill:#EAB308;--p6c-bar-bl-edge:#8A6500;
  --p6c-bar-wbs:#171717;--p6c-milestone:#171717;
  --p6c-link:#1E3A5F;--p6c-link-crit:#C81E1E;
  --p6c-weekend:#EEF1F5;--p6c-dd-line:#1D5BB8;
  --p6c-splitter:#8B95A5;--p6c-row-h:24px;
  --p6c-tint-0:rgba(27,59,111,.10);--p6c-tint-1:rgba(46,91,136,.10);--p6c-tint-2:rgba(214,238,248,.45);--p6c-tint-3:rgba(217,242,225,.45);--p6c-tint-4:rgba(252,243,198,.45);--p6c-sel-tint:rgba(210,228,248,.35);
  --p6c-wbs-dark-border:rgba(255,255,255,.28);
  --mod-bar:#3F76A6;--mod-bar-crit:#C2410C;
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
.ch-mid{display:flex;min-height:660px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:660px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:34px;height:660px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-status{width:100%;height:22px;object-fit:cover;object-position:left bottom;display:block;border-top:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--panel);overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* P6 Menu bar & Gantt toolbar inside app body */
.p6-bar{display:flex;align-items:center;gap:12px;padding:0 12px;height:28px;background:var(--surface);border-bottom:1px solid var(--line);font-size:12px;color:var(--text-2)}
.p6-bar .act{color:var(--accent-ink);font-weight:600;border-bottom:2px solid var(--accent);padding:5px 2px}
.p6-bar .r{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.gt-tb{display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--panel);border-bottom:1px solid var(--line-2);flex-wrap:wrap}
.btn{height:26px;padding:0 9px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--surface);color:var(--text);font-size:12px;font-weight:500;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.btn.pri{background:var(--accent);border-color:var(--accent-2);color:var(--on-accent);font-weight:600}
.btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent-ink);font-weight:600}
.seg{display:inline-flex;padding:2px;background:var(--card-2);border:1px solid var(--line-2);border-radius:var(--radius-m);gap:2px}
.seg .sb{height:22px;padding:0 8px;border:0;border-radius:var(--radius-s);background:transparent;color:var(--muted);font-size:12px;font-weight:500}
.seg .sb.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}
.pill{display:inline-flex;align-items:center;padding:2px 7px;border-radius:99px;font-family:var(--font-mono);font-size:12px;font-weight:600}
.pill.ok{background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink)}

/* Classic P6 Split Activity Table + Gantt Shell */
.p6c-split{display:flex;flex:1;min-height:0;background:var(--p6c-cell-bg);border-bottom:1px solid var(--p6c-splitter);overflow:hidden}
.p6c-tbl-pane{flex:none;display:flex;flex-direction:column;background:var(--p6c-cell-bg);overflow:hidden}
.p6c-splitter{width:1px;flex:none;background:var(--p6c-splitter);position:relative}
.p6c-gantt-pane{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--p6c-cell-bg);position:relative;overflow:hidden}

/* Classic P6 Bevelled Table Header (exact 36px to match 2-tier timescale) */
.p6c-thead{display:flex;height:36px;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);color:var(--p6c-hdr-ink);font-size:12px;font-weight:600;flex:none}
.p6c-th{display:flex;align-items:center;padding:0 6px;border-right:1px solid var(--p6c-hdr-lo);box-shadow:inset 1px 1px 0 var(--p6c-hdr-hi);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.p6c-th.num{justify-content:flex-end}
.p6c-th.grow{flex:1;min-width:0}

/* Classic P6 24px Spreadsheet Rows */
.p6c-row{display:flex;height:var(--p6c-row-h);border-bottom:1px solid var(--p6c-grid-line);background:var(--p6c-cell-bg);color:var(--p6c-cell-ink);font-size:12px;align-items:stretch;flex:none}
.p6c-td{display:flex;align-items:center;padding:0 6px;border-right:1px solid var(--p6c-grid-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;flex:none}
.p6c-td.mono{font-family:var(--font-mono);font-size:12px}
.p6c-td.num{justify-content:flex-end;font-family:var(--font-mono);font-size:12px}
.p6c-td.grow{flex:1;min-width:0;gap:5px}
.p6c-row.sel{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);font-weight:600}
.p6c-row.sel .p6c-td.editing{background:var(--surface);outline:2px solid var(--p6c-sel-ring);outline-offset:-2px;color:var(--text);font-weight:500}
.p6c-row.multi{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink)}

/* Hierarchical WBS Color Bands (L0..L4 WCAG AAA) */
.p6c-row.wbs-0{background:var(--p6c-wbs-l0-bg);color:var(--p6c-wbs-l0-ink);font-weight:700}
.p6c-row.wbs-1{background:var(--p6c-wbs-l1-bg);color:var(--p6c-wbs-l1-ink);font-weight:700}
.p6c-row.wbs-2{background:var(--p6c-wbs-l2-bg);color:var(--p6c-wbs-l2-ink);font-weight:700}
.p6c-row.wbs-3{background:var(--p6c-wbs-l3-bg);color:var(--p6c-wbs-l3-ink);font-weight:700}
.p6c-row.wbs-4{background:var(--p6c-wbs-l4-bg);color:var(--p6c-wbs-l4-ink);font-weight:700}
.p6c-row.wbs-0 .p6c-td,.p6c-row.wbs-1 .p6c-td{border-right-color:var(--p6c-wbs-dark-border)}
.p6c-tree{width:12px;height:12px;flex:none;display:inline-flex;align-items:center;justify-content:center;background:var(--surface);color:var(--p6c-hdr-ink);border:1px solid var(--p6c-hdr-lo);font-family:var(--font-mono);font-size:12px;line-height:1;font-weight:700}

/* Classic P6 Two-Tier Timescale Header (exact 36px = 18px + 18px) */
.p6c-ts{height:36px;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);color:var(--p6c-hdr-ink);display:flex;flex-direction:column;flex:none;font-size:12px;font-weight:600}
.p6c-ts-maj{display:flex;height:18px;border-bottom:1px solid var(--p6c-hdr-lo)}
.p6c-ts-maj span{display:flex;align-items:center;justify-content:center;border-right:1px solid var(--p6c-hdr-lo);box-shadow:inset 1px 1px 0 var(--p6c-hdr-hi);line-height:1}
.p6c-ts-min{display:flex;height:18px}
.p6c-ts-min span{flex:1;display:flex;align-items:center;justify-content:center;border-right:1px solid var(--p6c-grid-line);font-family:var(--font-mono);font-size:12px;font-weight:500;line-height:1}

/* Classic P6 Gantt Track & Bars */
.p6c-gbody{position:relative;flex:1;display:flex;flex-direction:column}
.p6c-wknd{position:absolute;top:0;bottom:0;width:3.2%;background:var(--p6c-weekend);pointer-events:none;z-index:0}
.p6c-dd{position:absolute;top:0;bottom:0;width:2px;background:var(--p6c-dd-line);pointer-events:none;z-index:4}
.p6c-spot{position:absolute;top:0;bottom:0;background:var(--spot-bg);border-right:1px dashed var(--amber);pointer-events:none;z-index:1}
.p6c-grow{position:relative;height:var(--p6c-row-h);border-bottom:1px solid var(--p6c-grid-line);flex:none;z-index:2}
.p6c-grow.tint-0{background:var(--p6c-tint-0)}
.p6c-grow.tint-1{background:var(--p6c-tint-1)}
.p6c-grow.tint-2{background:var(--p6c-tint-2)}
.p6c-grow.tint-3{background:var(--p6c-tint-3)}
.p6c-grow.tint-4{background:var(--p6c-tint-4)}
.p6c-grow.sel{background:var(--p6c-sel-tint)}

.p6c-bar{position:absolute;top:3px;height:11px;border-radius:0;z-index:3}
.p6c-bar.rem{background:var(--p6c-bar-rem)}
.p6c-bar.crit{background:var(--p6c-bar-crit)}
.p6c-bar.act{background:var(--p6c-bar-act)}
.p6c-bl{position:absolute;top:16px;height:4px;background:var(--p6c-bar-bl-fill);border:1px solid var(--p6c-bar-bl-edge);z-index:3}
.p6c-wbs-bar{position:absolute;top:5px;height:5px;background:var(--p6c-bar-wbs);z-index:3}
.p6c-wbs-bar::before,.p6c-wbs-bar::after{content:'';position:absolute;top:5px;width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid var(--p6c-bar-wbs)}
.p6c-wbs-bar::before{left:0}
.p6c-wbs-bar::after{right:0}
.p6c-mile{position:absolute;top:6px;width:10px;height:10px;background:var(--p6c-milestone);transform:translateX(-5px) rotate(45deg);z-index:3}
.p6c-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}

/* Classic P6BP Docked Bottom Pane Harmony */
.p6c-bp{background:var(--panel);border-top:1px solid var(--p6c-splitter);display:flex;flex-direction:column;flex:none}
.p6c-bp-tabs{display:flex;align-items:center;gap:2px;padding:4px 8px 0;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);font-size:12px}
.p6c-bp-tab{height:24px;padding:0 10px;border:1px solid var(--p6c-hdr-lo);border-bottom:0;background:var(--card-2);color:var(--p6c-hdr-ink);font-size:12px;font-weight:500}
.p6c-bp-tab.on{background:var(--surface);font-weight:700;position:relative;top:1px;border-bottom:1px solid var(--surface)}
.p6c-bp-body{padding:8px 12px;background:var(--surface);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;font-size:12px}
.p6c-kv{display:flex;flex-direction:column;gap:2px}.p6c-kv span{color:var(--muted);font-size:12px}.p6c-kv b{color:var(--text);font-family:var(--font-mono);font-size:12px}

/* Modern Solvarium preview styling (for Board P6C-04 Modern toggle state) */
.mod-row{display:flex;height:28px;border-bottom:1px solid var(--line);background:var(--surface);color:var(--text);font-size:12px;align-items:center}
.mod-row.wbs{background:var(--card);font-weight:600}
.mod-td{padding:0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.mod-td.grow{flex:1;min-width:0}
.mod-bar{position:absolute;top:7px;height:12px;border-radius:4px;background:var(--mod-bar)}
.mod-bar.crit{background:var(--mod-bar-crit)}

/* Layout panels & KPIs */
.pad{padding:10px 12px;display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:11px 12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-l);padding:9px 11px;display:flex;flex-direction:column;gap:2px}
.kpi span{font-size:12px;color:var(--muted)}
.kpi b{font-size:17px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--text)}
.kpi small{font-size:12px;color:var(--accent-ink)}
.tbl{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}
.tbl th{text-align:left;padding:6px 8px;background:var(--card);border-bottom:1px solid var(--line-2);font-size:12px;font-weight:600;color:var(--muted)}
.tbl td{padding:6px 8px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mono{font-family:var(--font-mono);font-size:12px}
.swatch{display:inline-flex;align-items:center;padding:2px 8px;border-radius:4px;font-family:var(--font-mono);font-size:12px;font-weight:700}
.swatch.wbs-0{background:var(--p6c-wbs-l0-bg);color:var(--p6c-wbs-l0-ink)}
.swatch.wbs-1{background:var(--p6c-wbs-l1-bg);color:var(--p6c-wbs-l1-ink)}
.swatch.wbs-2{background:var(--p6c-wbs-l2-bg);color:var(--p6c-wbs-l2-ink)}
.swatch.wbs-3{background:var(--p6c-wbs-l3-bg);color:var(--p6c-wbs-l3-ink)}
.swatch.wbs-4{background:var(--p6c-wbs-l4-bg);color:var(--p6c-wbs-l4-ink)}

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
.new{outline:2px solid var(--yellow);outline-offset:2px;border-radius:var(--radius-s);position:relative}
.newtag{position:absolute;top:-11px;left:8px;background:var(--yellow);color:var(--navy);font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:5;white-space:nowrap}
.part{outline:2px dashed var(--amber);outline-offset:2px;border-radius:var(--radius-s);position:relative}
.parttag{position:absolute;top:-11px;left:8px;background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber);font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:99px;z-index:5;white-space:nowrap}
.note{position:relative;max-width:300px;background:var(--navy);color:var(--on-accent);font-size:12px;line-height:16px;padding:7px 10px;border-radius:var(--radius-l);box-shadow:var(--shadow-note);z-index:4}
.note b{color:var(--yellow);font-weight:600}
.note.pn{border-left:4px solid var(--yellow)}
.notes-bar{display:flex;flex-wrap:wrap;gap:10px;padding:10px 14px;background:var(--card);border-top:1px solid var(--line)}

/* Reference strip */
.ref-strip{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.ref-head{display:flex;align-items:baseline;justify-content:space-between;gap:16px}
.ref-head h2{margin:0;font-size:14px;font-weight:600;color:var(--text)}
.ref-head span{font-size:12px;color:var(--muted)}
.ref-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.ref-item{margin:0;display:flex;flex-direction:column;gap:6px;background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-l);padding:8px}
.ref-item img{width:100%;height:200px;object-fit:contain;background:var(--surface);border-radius:var(--radius-s);display:block}
.ref-item figcaption{font-size:12px;color:var(--muted);line-height:16px}

/* Cover & Index */
.cover-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.tier-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.tier-card h2{margin:0;font-size:16px;font-weight:600;color:var(--text)}
.tier-card a{color:var(--accent-ink);text-decoration:none;font-weight:500}
.tier-card a:hover{text-decoration:underline}
.board-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px}
.muted-desc{font-size:12.5px;color:var(--muted)}
.legend-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding-top:6px}
.legend-box{padding:10px 12px;background:var(--panel)}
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

export function renderBoard(b, height = 1660) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (today's Solvarium P6 Mode @ 1600x900):</b> ${esc(b.beforeCaption)}</div></div>`;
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
    <div class="ref-head"><h2>Reference: the original UI</h2><span>Classic Primavera P6 desktop table/Gantt conventions &amp; OpenXER v0.1.2 (MIT / Apache-2.0) — cropped screenshots for visual parity only.</span></div>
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
<div class="p6-bar">${bar}<span class="r">P6 Mode · Classic P6 Skin · MRTI-U14 · DD 16-Nov-26</span></div>
<div class="ch-mid">
  <img class="ch-rail" src="./img/c-rail.png" alt="Solvarium left rail" />
  <div class="ch-body">${bodyHtml}</div>
  <img class="ch-rrail" src="./img/c-rrail.png" alt="Solvarium right inspector rail" />
</div>
<div class="notes-bar">${notesHtml}</div>
<img class="ch-status" src="./img/c-status.png" alt="Solvarium status bar" />`;
}
