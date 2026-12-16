// Shared board kit, Solvarium B1 + Classic P6 (--p6c-*) + Classic P6 Chrome (--p6c-chrome-*)
// semantic tokens, and Classic P6/OpenXER chrome components for docs/design/p6-classic-chrome-canvas/.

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
  --spot-bg:rgba(255,201,27,.22);
  --shadow-pill:0 1px 2px rgba(23,27,38,.14);
  --shadow-win:0 20px 44px -24px rgba(23,27,38,.32);
  --shadow-note:0 8px 20px -8px rgba(23,27,38,.45);
  --shadow-menu:2px 3px 8px rgba(23,32,51,.18);
  --shadow-inset:inset 1px 1px 1px rgba(23,32,51,.08);
  --shadow-dlg:0 12px 28px rgba(23,32,51,.32);
  --scrim:rgba(23,32,51,.22);
  --font-sans:'Inter','Segoe UI',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --radius-s:2px;--radius-m:6px;--radius-l:8px;--radius-xl:12px;

  /* Existing Classic Primavera P6 Table & Gantt tokens (PR #56) */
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
  --p6c-weekend:#EEF1F5;--p6c-dd-line:#1D5BB8;--p6c-splitter:#8B95A5;

  /* New Classic Primavera P6 / OpenXER Chrome tokens (WCAG AAA verified) */
  --p6c-chrome-bg:#E4E8EE;--p6c-chrome-bar:#D8DFE9;--p6c-chrome-surface:#F0F3F7;
  --p6c-chrome-hi:#FFFFFF;--p6c-chrome-lo:#9AA5B4;--p6c-chrome-border:#AEB7C4;
  --p6c-chrome-ink:#172033;--p6c-chrome-muted:#334155;
  --p6c-chrome-hover-bg:#1D4E89;--p6c-chrome-hover-ink:#FFFFFF;
  --p6c-chrome-title-bg:#1B3B6F;--p6c-chrome-title-ink:#FFFFFF;
  --p6c-chrome-input-bg:#FFFFFF;--p6c-chrome-gutter:#EEF1F5;--p6c-chrome-tab-active:#FFFFFF;
  --p6c-dark-bg:#1E293B;--p6c-dark-bar:#263348;--p6c-dark-border:#3B4B66;
  --p6c-dark-ink:#E2E8F0;--p6c-dark-muted:#CBD5E1;--p6c-dark-hover:#2563EB;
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
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px;color:var(--text)}
.ext{font-size:13.5px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none}
.vw button{height:30px;padding:0 12px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12px;font-weight:500;color:var(--muted);white-space:nowrap}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:32px;align-items:flex-start}
.win{width:1108px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:388px;flex:none;display:flex;flex-direction:column;gap:14px}

/* Real Solvarium chrome framing */
.ch-top{width:100%;height:34px;object-fit:cover;object-position:left top;display:block;border-bottom:1px solid var(--line)}
.ch-mid{display:flex;min-height:640px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:640px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:34px;height:640px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--p6c-chrome-bg);overflow:hidden}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* Classic P6 Menu Bar (24px) */
.p6c-menubar{display:flex;align-items:center;height:24px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo);box-shadow:inset 0 1px 0 var(--p6c-chrome-hi);padding:0 6px;gap:2px;font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-mi{height:20px;padding:0 8px;border:1px solid transparent;border-radius:var(--radius-s);background:transparent;color:var(--p6c-chrome-ink);font-size:12px;display:inline-flex;align-items:center}
.p6c-mi.open{background:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink);border-color:var(--p6c-chrome-hover-bg)}
.p6c-mi u{text-decoration:underline;text-underline-offset:2px}
.p6c-menubar .r{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--p6c-chrome-muted)}

/* Classic P6 Compact Ribbon (66px total, 33% shorter than 98px modern) */
.p6c-tabs{display:flex;align-items:flex-end;height:24px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo);padding:0 8px;gap:2px;font-size:12px}
.p6c-tab{height:21px;padding:0 10px;border:1px solid transparent;border-bottom:0;border-radius:2px 2px 0 0;background:transparent;color:var(--p6c-chrome-muted);font-weight:500;display:inline-flex;align-items:center}
.p6c-tab.on{background:var(--p6c-chrome-bg);color:var(--p6c-chrome-ink);font-weight:600;border-color:var(--p6c-chrome-lo);margin-bottom:-1px;height:22px}
.p6c-ribbon{display:flex;align-items:stretch;height:66px;background:var(--p6c-chrome-bg);border-bottom:1px solid var(--p6c-chrome-lo);box-shadow:inset 0 1px 0 var(--p6c-chrome-hi);padding:3px 6px;gap:4px;overflow:hidden}
.p6c-rgrp{display:flex;flex-direction:column;justify-content:space-between;padding:2px 6px 2px;border:1px solid var(--p6c-chrome-border);border-radius:var(--radius-s);background:var(--p6c-chrome-surface);box-shadow:inset 1px 1px 0 var(--p6c-chrome-hi)}
.p6c-rcmds{display:flex;align-items:center;gap:3px;flex:1}
.p6c-rbtn{height:40px;padding:2px 6px;border:1px solid transparent;border-radius:var(--radius-s);background:transparent;color:var(--p6c-chrome-ink);display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:12px;font-weight:500;white-space:nowrap}
.p6c-rbtn.on,.p6c-rbtn.bev{background:var(--p6c-chrome-bg);border-color:var(--p6c-chrome-border);box-shadow:inset 1px 1px 0 var(--p6c-chrome-hi),inset -1px -1px 0 var(--p6c-chrome-lo)}
.p6c-rbtn.act{background:var(--p6c-sel-bg);border-color:var(--p6c-sel-ring);color:var(--p6c-sel-ink);font-weight:600}
.p6c-rstack{display:flex;flex-direction:column;gap:2px}
.p6c-rmini{height:19px;padding:0 6px;border:1px solid transparent;border-radius:var(--radius-s);background:transparent;color:var(--p6c-chrome-ink);font-size:12px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.p6c-rmini.bev{background:var(--p6c-chrome-bg);border-color:var(--p6c-chrome-border)}
.p6c-rglbl{font-size:12px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--p6c-chrome-muted);text-align:center;border-top:1px solid var(--p6c-chrome-border);padding-top:1px}
.ico-sq{width:14px;height:14px;border-radius:2px;display:inline-flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--on-accent);background:var(--p6c-chrome-hover-bg);flex:none}
.ico-sq.g{background:var(--p6c-bar-rem)}.ico-sq.r{background:var(--p6c-bar-crit)}.ico-sq.n{background:var(--p6c-chrome-title-bg)}.ico-sq.a{background:var(--amber)}

/* Classic Desktop Dropdown Menu (22px rows, 26px left icon gutter, right shortcuts, solid steel-blue hover) */
.p6c-menu{width:270px;background:var(--p6c-cell-bg);border:1px solid var(--p6c-chrome-lo);border-radius:var(--radius-s);box-shadow:var(--shadow-menu);padding:2px 0;font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-mrow{display:flex;align-items:center;height:22px;padding-right:10px;gap:8px;white-space:nowrap}
.p6c-mrow .gut{width:26px;height:22px;background:var(--p6c-chrome-gutter);border-right:1px solid var(--p6c-grid-line);display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--p6c-chrome-title-bg);flex:none}
.p6c-mrow .lbl{flex:1}
.p6c-mrow .kb{font-family:var(--font-mono);font-size:12px;color:var(--p6c-chrome-muted)}
.p6c-mrow.hov{background:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink)}
.p6c-mrow.hov .gut{background:var(--p6c-chrome-hover-bg);border-right-color:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink)}
.p6c-mrow.hov .kb{color:var(--p6c-chrome-hover-ink)}
.p6c-msep{height:1px;background:var(--p6c-grid-line);margin:2px 2px 2px 28px}

/* Classic Quick Toolbar */
.p6c-qbar{display:flex;align-items:center;gap:4px;height:28px;padding:0 6px;background:var(--p6c-chrome-surface);border-bottom:1px solid var(--p6c-chrome-lo);font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-qbtn{height:22px;padding:0 7px;border:1px solid var(--p6c-chrome-border);border-radius:var(--radius-s);background:var(--p6c-chrome-bg);color:var(--p6c-chrome-ink);box-shadow:inset 1px 1px 0 var(--p6c-chrome-hi);font-size:12px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.p6c-qbtn.on{background:var(--p6c-sel-bg);border-color:var(--p6c-sel-ring);color:var(--p6c-sel-ink);font-weight:600}
.p6c-qsep{width:1px;height:16px;background:var(--p6c-chrome-lo);margin:0 2px}

/* Classic Table + Gantt Mini Viewport */
.p6c-split{display:flex;background:var(--p6c-cell-bg);border-bottom:1px solid var(--p6c-splitter)}
.p6c-tbl{width:460px;flex:none;border-right:1px solid var(--p6c-splitter);font-size:12px}
.p6c-th{display:grid;grid-template-columns:64px 1fr 48px 72px 72px;height:24px;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);box-shadow:inset 0 1px 0 var(--p6c-hdr-hi);font-weight:600;color:var(--p6c-hdr-ink)}
.p6c-th span,.p6c-tr span{padding:0 6px;border-right:1px solid var(--p6c-grid-line);display:flex;align-items:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.p6c-tr{display:grid;grid-template-columns:64px 1fr 48px 72px 72px;height:24px;border-bottom:1px solid var(--p6c-grid-line);color:var(--p6c-cell-ink);font-variant-numeric:tabular-nums}
.p6c-tr.l0{background:var(--p6c-wbs-l0-bg);color:var(--p6c-wbs-l0-ink);font-weight:700}
.p6c-tr.l1{background:var(--p6c-wbs-l1-bg);color:var(--p6c-wbs-l1-ink);font-weight:600}
.p6c-tr.l2{background:var(--p6c-wbs-l2-bg);color:var(--p6c-wbs-l2-ink);font-weight:600}
.p6c-tr.sel{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);font-weight:600}
.p6c-tr .mono{font-family:var(--font-mono);font-size:12px}
.p6c-gantt{flex:1;min-width:0;position:relative;background:var(--p6c-cell-bg)}
.p6c-scale{display:grid;grid-template-columns:repeat(5,1fr);height:24px;background:var(--p6c-hdr-bg);border-bottom:1px solid var(--p6c-hdr-lo);font-family:var(--font-mono);font-size:12px;font-weight:600;color:var(--p6c-hdr-ink)}
.p6c-scale span{display:flex;align-items:center;justify-content:center;border-right:1px solid var(--p6c-grid-line)}
.p6c-grow{height:24px;border-bottom:1px solid var(--p6c-grid-line);position:relative;display:flex;align-items:center}
.p6c-bar{height:10px;border-radius:1px;position:absolute}
.p6c-bar.wbs{height:5px;background:var(--p6c-bar-wbs)}
.p6c-bar.act{background:var(--p6c-bar-act)}
.p6c-bar.crit{background:var(--p6c-bar-crit)}
.p6c-bar.rem{background:var(--p6c-bar-rem)}
.p6c-ms{position:absolute;left:78%;width:9px;height:9px;background:var(--p6c-milestone);transform:rotate(45deg)}
.p6c-dd{position:absolute;top:24px;bottom:0;left:42%;width:2px;background:var(--p6c-dd-line)}

/* Classic Bottom Activity Details (P6BP) */
.p6c-bp{display:flex;flex-direction:column;background:var(--p6c-chrome-bg);border-top:2px solid var(--p6c-splitter)}
.p6c-bp-bar{display:flex;align-items:center;gap:6px;height:26px;padding:0 8px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo);font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-bp-sw{display:inline-flex;gap:2px}
.p6c-bp-sw button{height:20px;padding:0 8px;border:1px solid var(--p6c-chrome-border);border-radius:var(--radius-s);background:var(--p6c-chrome-surface);color:var(--p6c-chrome-ink);font-size:12px;font-weight:500}
.p6c-bp-sw button.on{background:var(--p6c-chrome-hover-bg);border-color:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink);font-weight:600}
.p6c-ftabs{display:flex;align-items:flex-end;height:24px;padding:0 8px;gap:2px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo)}
.p6c-ftab{height:21px;padding:0 10px;border:1px solid var(--p6c-chrome-border);border-bottom:0;border-radius:2px 2px 0 0;background:var(--p6c-chrome-bg);color:var(--p6c-chrome-muted);font-size:12px;font-weight:500;display:inline-flex;align-items:center}
.p6c-ftab.on{height:22px;margin-bottom:-1px;background:var(--p6c-chrome-tab-active);color:var(--p6c-chrome-ink);font-weight:600;border-color:var(--p6c-chrome-lo)}
.p6c-bp-body{background:var(--p6c-chrome-tab-active);padding:8px 10px;display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-form-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 12px}
.p6c-fpair{display:grid;grid-template-columns:108px 1fr;align-items:center;gap:6px}
.p6c-fpair label{color:var(--p6c-chrome-muted);font-size:12px;font-weight:500;text-align:right}
.p6c-in{height:22px;padding:0 6px;border:1px solid var(--p6c-chrome-border);border-radius:var(--radius-s);background:var(--p6c-chrome-input-bg);color:var(--p6c-chrome-ink);box-shadow:var(--shadow-inset);font-size:12px;display:flex;align-items:center;font-variant-numeric:tabular-nums}
.p6c-in.ro{background:var(--p6c-chrome-surface);color:var(--p6c-chrome-muted)}
.p6c-in.crit{color:var(--p6c-bar-crit);font-weight:700}
.p6c-mini-tbl{width:100%;border-collapse:collapse;font-size:12px;background:var(--p6c-cell-bg);border:1px solid var(--p6c-chrome-border)}
.p6c-mini-tbl th{height:22px;padding:0 8px;background:var(--p6c-hdr-bg);border:1px solid var(--p6c-grid-line);text-align:left;font-weight:600;color:var(--p6c-hdr-ink)}
.p6c-mini-tbl td{height:22px;padding:0 8px;border:1px solid var(--p6c-grid-line);color:var(--p6c-cell-ink);font-variant-numeric:tabular-nums}
.p6c-mini-tbl tr.sel td{background:var(--p6c-sel-bg);color:var(--p6c-sel-ink);font-weight:600}

/* Classic Etched-Cell Status Bar (22px) */
.p6c-status{display:flex;align-items:center;height:22px;background:var(--p6c-chrome-bg);border-top:1px solid var(--p6c-chrome-lo);box-shadow:inset 0 1px 0 var(--p6c-chrome-hi);padding:0 4px;font-size:12px;color:var(--p6c-chrome-ink);font-variant-numeric:tabular-nums}
.p6c-scell{height:18px;padding:0 8px;display:inline-flex;align-items:center;gap:4px;border-right:1px solid var(--p6c-chrome-lo);box-shadow:1px 0 0 var(--p6c-chrome-hi);white-space:nowrap}
.p6c-scell:last-child{border-right:0;box-shadow:none;margin-left:auto}
.p6c-scell b{font-weight:600}.p6c-scell .k{color:var(--p6c-chrome-muted)}
.p6c-wasm{padding:0 5px;border:1px solid var(--p6c-chrome-title-bg);border-radius:var(--radius-s);background:var(--p6c-chrome-title-bg);color:var(--p6c-chrome-title-ink);font-family:var(--font-mono);font-size:12px;font-weight:700}

/* Classic Left Navigator, Right Property Grid & Modal Dialog */
.p6c-panehd{display:flex;align-items:center;justify-content:space-between;height:24px;padding:0 8px;background:var(--p6c-chrome-bar);border-bottom:1px solid var(--p6c-chrome-lo);box-shadow:inset 0 1px 0 var(--p6c-chrome-hi);font-size:12px;font-weight:600;color:var(--p6c-chrome-ink)}
.p6c-nav{width:236px;flex:none;background:var(--p6c-cell-bg);border-right:1px solid var(--p6c-chrome-lo);display:flex;flex-direction:column}
.p6c-nrow{display:flex;align-items:center;gap:6px;height:22px;padding:0 8px;font-size:12px;color:var(--p6c-chrome-ink);white-space:nowrap;overflow:hidden}
.p6c-nrow.sel{background:var(--p6c-chrome-hover-bg);color:var(--p6c-chrome-hover-ink);font-weight:600}
.p6c-tbox{width:12px;height:12px;border:1px solid var(--p6c-chrome-lo);background:var(--p6c-cell-bg);color:var(--p6c-chrome-ink);font-family:var(--font-mono);font-size:12px;line-height:10px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.p6c-prop{width:268px;flex:none;background:var(--p6c-cell-bg);border-left:1px solid var(--p6c-chrome-lo);display:flex;flex-direction:column}
.p6c-pcat{height:22px;padding:0 8px;background:var(--p6c-chrome-bar);border-top:1px solid var(--p6c-chrome-lo);border-bottom:1px solid var(--p6c-chrome-lo);display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--p6c-chrome-ink)}
.p6c-prow{display:grid;grid-template-columns:112px 1fr;min-height:22px;border-bottom:1px solid var(--p6c-grid-line);font-size:12px}
.p6c-prow .pk{padding:3px 6px;background:var(--p6c-chrome-surface);border-right:1px solid var(--p6c-grid-line);color:var(--p6c-chrome-muted);font-weight:500}
.p6c-prow .pv{padding:3px 6px;background:var(--p6c-cell-bg);color:var(--p6c-chrome-ink);font-variant-numeric:tabular-nums}
.p6c-dlg{width:460px;background:var(--p6c-chrome-bg);border:2px solid var(--p6c-chrome-title-bg);border-radius:var(--radius-s);box-shadow:var(--shadow-dlg);overflow:hidden}
.p6c-dlg-hd{height:28px;padding:0 10px;background:var(--p6c-chrome-title-bg);color:var(--p6c-chrome-title-ink);display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:600}
.p6c-dlg-bd{padding:10px 12px;display:flex;flex-direction:column;gap:8px;font-size:12px;color:var(--p6c-chrome-ink)}
.p6c-dlg-ft{padding:6px 12px;background:var(--p6c-chrome-bar);border-top:1px solid var(--p6c-chrome-lo);display:flex;justify-content:flex-end;gap:6px}
.p6c-bevbtn{height:24px;padding:0 12px;border:1px solid var(--p6c-chrome-lo);border-radius:var(--radius-s);background:var(--p6c-chrome-surface);color:var(--p6c-chrome-ink);box-shadow:inset 1px 1px 0 var(--p6c-chrome-hi);font-size:12px;font-weight:600}
.p6c-bevbtn.pri{background:var(--p6c-chrome-title-bg);border-color:var(--p6c-chrome-title-bg);color:var(--p6c-chrome-title-ink);box-shadow:none}

/* Board layout helper classes (zero inline style literals) */
.p6c-rib-note{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--p6c-chrome-muted);padding-bottom:3px}
.p6c-dark .p6c-rib-note{color:var(--p6c-dark-muted)}
.p6c-ml-auto{margin-left:auto}.p6c-qright{margin-left:auto;display:inline-flex;gap:3px}
.p6c-rel{position:relative;flex:1}.p6c-dd-pos{position:absolute;top:0;left:226px;z-index:12}
.p6c-ctx-pos{position:absolute;top:96px;left:220px;z-index:10}
.p6c-scrim{position:absolute;inset:0;background:var(--scrim);display:flex;align-items:center;justify-content:center}
.p6c-badge-float{position:absolute;top:12px;left:14px;background:var(--p6c-chrome-surface);border:1px solid var(--p6c-chrome-border);padding:4px 8px;font-size:12px}
.p6c-badge-bot{position:absolute;bottom:14px;left:14px;background:var(--p6c-chrome-bg);border:1px solid var(--p6c-chrome-lo);padding:4px 8px;font-size:12px}
.p6c-panes-wrap{display:flex;flex:1;min-height:480px}.p6c-mid-col{flex:1;min-width:0;display:flex;flex-direction:column}
.p6c-nav-flt{padding:4px 6px;border-bottom:1px solid var(--p6c-chrome-border);background:var(--p6c-chrome-surface)}
.p6c-nav-list{padding:2px 0;flex:1}.p6c-ind1{padding-left:18px}.p6c-ind2{padding-left:32px}
.p6c-grids2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.p6c-gtit{font-weight:600;margin-bottom:4px;color:var(--p6c-chrome-ink)}
.p6c-trace-box{display:flex;gap:12px;align-items:center;padding:6px;background:var(--p6c-chrome-surface);border:1px solid var(--p6c-chrome-border)}
.p6c-tnode{padding:6px 10px;background:var(--p6c-cell-bg);border:1px solid var(--p6c-chrome-border)}
.p6c-tnode.sel{background:var(--p6c-sel-bg);border:2px solid var(--p6c-sel-ring)}
.p6c-tnode.crit{border-color:var(--p6c-bar-crit)}
.p6c-tarr{font-family:var(--font-mono);font-weight:700;color:var(--p6c-bar-crit)}
.p6c-bp-meta{margin-left:auto;font-family:var(--font-mono);font-size:12px;color:var(--p6c-chrome-muted)}
.p6c-pop{position:absolute;top:8px;right:12px;width:348px;background:var(--surface);border:1px solid var(--p6c-chrome-lo);border-radius:4px;box-shadow:var(--shadow-win);padding:12px;display:flex;flex-direction:column;gap:10px;z-index:12}
.p6c-pop-hd{font-weight:700;font-size:12.5px;color:var(--p6c-chrome-ink)}
.p6c-pop-sec{padding:8px;background:var(--p6c-chrome-surface);border:1px solid var(--p6c-chrome-border);display:flex;flex-direction:column;gap:6px}
.p6c-pop-row{display:flex;justify-content:space-between;align-items:center}
.p6c-pop-th{display:flex;flex-direction:column;gap:5px;padding:6px;border:1px solid var(--line)}
.p6c-pop-sw{display:flex;gap:4px;flex-wrap:wrap}
.p6c-pop-ok{font-size:12px;color:var(--ok);background:var(--ok-soft);border:1px solid var(--ok-line);padding:5px 8px}
.p6c-mod-bar{height:40px;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;padding:0 12px;gap:8px;font-size:12px}
.p6c-mod-pill{padding:2px 8px;border-radius:99px;background:var(--accent);color:var(--on-accent);font-size:12px}
.p6c-h20{height:20px}.p6c-h18{height:18px;padding:0 5px}

/* Dark-slate harmonization preview */
.p6c-dark{background:var(--p6c-dark-bg);color:var(--p6c-dark-ink)}
.p6c-dark .p6c-menubar,.p6c-dark .p6c-tabs,.p6c-dark .p6c-panehd{background:var(--p6c-dark-bar);border-color:var(--p6c-dark-border);color:var(--p6c-dark-ink);box-shadow:none}
.p6c-dark .p6c-ribbon,.p6c-dark .p6c-status{background:var(--p6c-dark-bg);border-color:var(--p6c-dark-border);color:var(--p6c-dark-ink);box-shadow:none}
.p6c-dark .p6c-rgrp{background:var(--p6c-dark-bar);border-color:var(--p6c-dark-border);box-shadow:none}
.p6c-dark .p6c-rbtn,.p6c-dark .p6c-rmini,.p6c-dark .p6c-mi{color:var(--p6c-dark-ink)}
.p6c-dark .p6c-rglbl,.p6c-dark .p6c-scell .k{color:var(--p6c-dark-muted)}
.p6c-dark .p6c-mi.open,.p6c-dark .p6c-rbtn.act{background:var(--p6c-dark-hover);color:var(--on-accent);border-color:var(--p6c-dark-hover)}

/* Spec-to-canvas markers, callout notes, aside cards & cover layout */
.new{position:relative;outline:2px solid var(--yellow);outline-offset:-1px}
.part{position:relative;outline:2px dashed var(--amber);outline-offset:-1px}
.newtag,.parttag{position:absolute;top:-9px;right:6px;z-index:8;font-family:var(--font-mono);font-size:9.5px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:3px;line-height:14px;white-space:nowrap}
.newtag{background:var(--yellow);color:var(--text)}
.parttag{background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber)}
.notes-bar{display:flex;gap:10px;padding:10px 12px;background:var(--panel);border-top:1px solid var(--line);flex-wrap:wrap}
.note{flex:1 1 240px;background:var(--navy);color:var(--on-accent);padding:8px 11px;border-radius:var(--radius-m);font-size:11.5px;line-height:1.4;box-shadow:var(--shadow-note)}
.note b{color:var(--yellow)}

.card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.lbl{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.must,.states{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text-2)}
.motion{display:flex;flex-direction:column;gap:6px;font-size:12px}
.motion .m{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--line);padding-bottom:4px}
.motion .m span:first-child{font-weight:600;color:var(--text)}
.motion .m span:last-child{color:var(--muted);text-align:right}
.where{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text-2)}
.where b{color:var(--text)}

.st{border-top:1px solid var(--line);padding-top:8px;display:flex;flex-direction:column;gap:4px}
.st:first-of-type{border-top:0;padding-top:0}
.sti{display:flex;align-items:center;gap:6px;font-family:var(--font-mono);font-size:12px}
.sid{font-weight:700;color:var(--navy)}.src{color:var(--muted)}
.stat{margin-left:auto;padding:1px 7px;border-radius:99px;font-size:12px;font-weight:700;text-transform:uppercase}
.stat.built{background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}
.stat.partial{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.stat.new{background:var(--spot-bg);color:var(--text);border:1px solid var(--amber)}
.stt{font-size:12px;color:var(--text);font-weight:500}
.gap{font-size:12px;color:var(--warn);background:var(--warn-soft);padding:4px 7px;border-radius:4px}
.tkt{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--text-2);background:var(--card);border-left:2px solid var(--navy);padding:5px 8px;border-radius:0 4px 4px 0}
.tkt b{color:var(--text)}

/* Cover & Index */
.cover-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.kpi{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:16px;display:flex;flex-direction:column;gap:4px}
.kpi span{font-family:var(--font-mono);font-size:12px;font-weight:600;text-transform:uppercase;color:var(--muted)}
.kpi b{font-size:26px;line-height:30px;color:var(--navy)}
.kpi small{font-size:12px;color:var(--muted)}
.tier-card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:16px;display:flex;flex-direction:column;gap:8px}
.tier-card h2{margin:0;font-size:16px}.tier-card a{color:var(--navy);text-decoration:none}
.muted-desc{font-size:12px;color:var(--muted)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.legend-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center}
.legend-box{padding:10px 12px 6px;border-radius:4px;background:var(--surface);font-size:12px}
.idx-tbl{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line-2);font-size:12px}
.idx-tbl th{background:var(--p6c-hdr-bg);color:var(--p6c-hdr-ink);text-align:left;padding:7px 10px;border-bottom:1px solid var(--p6c-hdr-lo);font-family:var(--font-mono);font-size:12px}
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
  return `<div class="st"><div class="sti"><span class="sid">${esc(st.id)}</span><span class="src">${esc(st.prdId)}</span><span class="stat ${st.status}">${st.status === 'built' ? 'Built' : st.status === 'partial' ? 'Partial' : 'New'}</span></div><div class="stt">${esc(st.summary)}</div>${gap}${tkt}</div>`;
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

export function renderBoard(b, height = 1660) {
  const stateButtons = b.states.map((s) =>
    `<button type="button" data-state="${s.id}" aria-pressed="{{is_${s.id}}}" onClick="{{go_${s.id}}}">${esc(s.label)}</button>`
  ).join('');

  const statePanels = b.states.map((s) => {
    if (s.id === 'before') {
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (current Solvarium P6 Mode @ 1600×900, commit 3f2209ee1):</b> ${esc(b.beforeCaption)}</div></div>`;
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
