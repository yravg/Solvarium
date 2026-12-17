// Shared board kit & Solvarium B1 + Clausarium switcher/multi-tab strip tokens
// for docs/design/clausarium-project-strip-canvas/.

export const BOARD_CSS = String.raw`
:root{
  --ground:#E8EAEE;--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;
  --line:#E2E5EC;--line-2:#CBD2DF;--surface:#FFFFFF;
  --accent:#0A7473;--accent-2:#085F5E;--accent-soft:#E6F4F3;--accent-line:#99CECD;--on-accent:#FFFFFF;--accent-ink:#075E5D;
  --text:#171717;--text-2:#334155;--muted:#475569;--dim:#525252;
  --navy:#1B2A4A;--navy-2:#283E6B;--hdr-bg:#162238;--hdr-surface:#223352;--hdr-line:#33486E;--hdr-ink:#F8FAFC;--hdr-muted:#CBD5E1;
  --yellow:#FFC91B;--amber:#9A5B00;
  --ok:#166534;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;
  --warn:#7A4900;--warn-soft:#FDF6E3;--warn-line:#D8B454;
  --bad:#B91C1C;--bad-soft:#FDECEC;--bad-line:#F5C2C2;
  --ai:#4C1D95;--ai-soft:#F3EEFF;--ai-line:#C4B5FD;
  --cost:#1E40AF;--cost-soft:#EFF6FF;--cost-line:#BFDBFE;
  --spot-bg:#FFF5D1;
  --p6-bar:#D8DFE9;--p6-bg:#E4E8EE;--p6-lo:#9AA5B4;--p6-ink:#172033;
  --shadow-pill:0 1px 2px rgba(23,27,38,.14);
  --shadow-win:0 20px 44px -24px rgba(23,27,38,.32);
  --shadow-note:0 8px 20px -8px rgba(23,27,38,.45);
  --shadow-menu:0 10px 28px rgba(15,23,42,.18);
  --font-sans:'Inter','Segoe UI',system-ui,sans-serif;
  --font-mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --radius-s:4px;--radius-m:6px;--radius-l:8px;--radius-xl:12px;
}
body{margin:0;background:var(--ground)}
*{box-sizing:border-box}
button,input,select{font-family:inherit;font-size:inherit;color:inherit}
button{cursor:default}

.board{width:1600px;padding:40px 44px 48px;background:var(--ground);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.hd{display:flex;flex-direction:column;gap:8px}
.hdt{display:flex;align-items:flex-start;justify-content:space-between;gap:24px}
.ey{display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.06em;color:var(--muted)}
.tier{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.06em;padding:4px 9px;border-radius:99px;background:var(--navy);color:var(--on-accent)}
.tier.w1{background:var(--navy);color:var(--on-accent)}
.tier.w2{background:var(--accent);color:var(--on-accent)}
.tier.w3{background:var(--navy-2);color:var(--on-accent)}
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.5px;color:var(--text)}
.ext{font-size:13.5px;color:var(--muted)}.ext b{color:var(--text);font-weight:600}

.vw{display:inline-flex;padding:3px;border-radius:var(--radius-l);background:var(--card-2);border:1px solid var(--line-2);gap:3px;flex:none}
.vw button{height:30px;padding:0 12px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12px;font-weight:500;color:var(--muted);white-space:nowrap}
.vw button[aria-pressed="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:var(--shadow-pill)}

.rw{display:flex;gap:32px;align-items:flex-start}
.win{width:1096px;flex:none;background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);overflow:hidden;position:relative;display:flex;flex-direction:column}
.aside{width:384px;flex:none;display:flex;flex-direction:column;gap:14px}

/* Real Solvarium shell framing */
.ch-mid{display:flex;min-height:600px;background:var(--surface);position:relative}
.ch-rail{width:24px;height:600px;object-fit:cover;object-position:left top;display:block;flex:none;border-right:1px solid var(--line)}
.ch-rrail{width:34px;height:600px;object-fit:cover;object-position:right top;display:block;flex:none;border-left:1px solid var(--line)}
.ch-body{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--panel);overflow:hidden;position:relative}
.before-wrap{width:100%;background:var(--surface);display:flex;flex-direction:column}
.before-shot{width:100%;height:auto;display:block}
.before-cap{padding:10px 14px;background:var(--card);border-top:1px solid var(--line);font-size:12px;color:var(--muted)}

/* Solvarium Top Header (Modern Dark + Classic P6) */
.sv-hdr{display:flex;align-items:center;gap:8px;height:42px;padding:0 12px;background:var(--hdr-bg);color:var(--hdr-ink);border-bottom:1px solid var(--hdr-line);font-size:12.5px}
.sv-hdr.classic{background:var(--p6-bar);color:var(--p6-ink);border-bottom:1px solid var(--p6-lo);height:36px}
.sv-brand{font-weight:700;letter-spacing:-.2px;font-size:13.5px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.sv-brand-dot{width:8px;height:8px;border-radius:2px;background:var(--yellow);display:inline-block}
.sv-vrule{width:1px;height:18px;background:var(--hdr-line);flex:none}
.sv-hdr.classic .sv-vrule{background:var(--p6-lo)}

/* Top-Left Project Switcher Pill + Version Dropdown */
.cps-sw-grp{display:inline-flex;align-items:center;gap:6px;position:relative}
.cps-proj-btn{height:28px;padding:0 10px;border-radius:var(--radius-m);border:1px solid var(--hdr-line);background:var(--hdr-surface);color:var(--hdr-ink);display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;white-space:nowrap}
.cps-proj-btn.demo{background:var(--warn-soft);color:var(--warn);border-color:var(--warn-line)}
.sv-hdr.classic .cps-proj-btn{height:24px;background:var(--surface);color:var(--p6-ink);border-color:var(--p6-lo)}
.sv-hdr.classic .cps-proj-btn.demo{background:var(--warn-soft);color:var(--warn);border-color:var(--warn-line)}
.cps-kind-pill{font-family:var(--font-mono);font-size:10.5px;font-weight:700;letter-spacing:.04em;padding:1px 5px;border-radius:var(--radius-s);line-height:1.25}
.cps-kind-pill.real{background:var(--accent-soft);color:var(--accent-ink);border:1px solid var(--accent-line)}
.cps-kind-pill.demo{background:var(--warn-soft);color:var(--warn);border:1px solid var(--warn-line)}
.cps-ver-btn{height:28px;padding:0 9px;border-radius:var(--radius-m);border:1px solid var(--hdr-line);background:var(--hdr-bg);color:var(--hdr-ink);display:inline-flex;align-items:center;gap:5px;font-family:var(--font-mono);font-size:11.5px;font-weight:600;white-space:nowrap}
.sv-hdr.classic .cps-ver-btn{height:24px;background:var(--p6-bg);color:var(--p6-ink);border-color:var(--p6-lo)}
.sv-hdr-sp{flex:1}
.sv-hdr-chip{height:24px;padding:0 8px;border-radius:var(--radius-s);border:1px solid var(--hdr-line);background:var(--hdr-surface);color:var(--hdr-muted);font-size:11.5px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.sv-hdr.classic .sv-hdr-chip{background:var(--surface);color:var(--p6-ink);border-color:var(--p6-lo)}
.sv-hdr-cta{height:26px;padding:0 10px;border-radius:var(--radius-m);border:0;background:var(--accent);color:var(--on-accent);font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}

/* Menu Bar Row (Modern / Classic) */
.sv-mbar{display:flex;align-items:center;gap:4px;height:30px;padding:0 12px;background:var(--surface);border-bottom:1px solid var(--line);font-size:12px;color:var(--text-2)}
.sv-mbar.classic{background:var(--p6-bg);border-bottom:1px solid var(--p6-lo);height:26px;color:var(--p6-ink)}
.sv-mi{padding:3px 8px;border-radius:var(--radius-s);font-weight:500;white-space:nowrap}
.sv-mi.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.sv-mbar-meta{margin-left:auto;font-family:var(--font-mono);font-size:11.5px;color:var(--muted)}

/* Sub-Menubar 1-Project Multi-Tab View Strip (.wq-toprow) */
.cps-toprow{display:flex;align-items:flex-end;gap:4px;height:36px;padding:4px 10px 0;background:var(--card);border-bottom:1px solid var(--line-2);overflow:hidden}
.cps-toprow.classic{background:var(--p6-bar);border-bottom:1px solid var(--p6-lo);height:32px}
.cps-tabs-list{display:flex;align-items:flex-end;gap:3px;min-width:0;flex:1;overflow:hidden}
.cps-vtab{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 8px 0 9px;border:1px solid var(--line-2);border-bottom:0;border-radius:7px 7px 0 0;background:var(--card-2);color:var(--text-2);font-size:12px;white-space:nowrap;flex:none}
.cps-toprow.classic .cps-vtab{height:26px;border-radius:3px 3px 0 0;background:var(--p6-bg);border-color:var(--p6-lo)}
.cps-vtab.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:inset 0 2px 0 var(--accent)}
.cps-vtab-btn{border:0;background:transparent;padding:0;display:inline-flex;align-items:center;gap:6px;color:inherit;font-weight:inherit}
.cps-vtab-code{font-family:var(--font-mono);font-size:10.5px;font-weight:700;padding:1px 5px;border-radius:3px;line-height:1.25}
.cps-vtab-code.plan{background:var(--accent-soft);color:var(--accent-ink)}
.cps-vtab-code.cost{background:var(--cost-soft);color:var(--cost)}
.cps-vtab-code.crit{background:var(--bad-soft);color:var(--bad)}
.cps-vtab-code.warn{background:var(--warn-soft);color:var(--warn)}
.cps-vtab-code.ai{background:var(--ai-soft);color:var(--ai)}
.cps-vtab-code.tool{background:var(--card-2);color:var(--text-2);border:1px solid var(--line-2)}
.cps-dirty{width:7px;height:7px;border-radius:99px;background:var(--accent);display:inline-block;flex:none}
.cps-vtab-x{border:0;background:transparent;color:var(--muted);width:18px;height:18px;border-radius:3px;display:inline-flex;align-items:center;justify-content:center;font-size:13px;line-height:1}
.cps-add-btn{height:28px;width:28px;border:1px solid var(--line-2);border-bottom:0;border-radius:7px 7px 0 0;background:var(--surface);color:var(--text);font-size:15px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;flex:none}
.cps-ovf-btn{height:26px;padding:0 7px;margin-bottom:2px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--surface);color:var(--text-2);font-family:var(--font-mono);font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:4px;flex:none}
.cps-ctx-trail{display:inline-flex;align-items:center;gap:6px;margin-left:6px;margin-bottom:4px;padding-left:8px;border-left:1px solid var(--line-2);font-size:11.5px;color:var(--muted);white-space:nowrap;flex:none}
.cps-sum-chip{padding:2px 7px;border-radius:99px;background:var(--surface);border:1px solid var(--line-2);color:var(--text);font-family:var(--font-mono);font-size:12px;font-weight:600}

/* Dropdowns, Context Menus & Pickers */
.cps-drop{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);box-shadow:var(--shadow-menu);padding:6px;display:flex;flex-direction:column;gap:4px;color:var(--text)}
.cps-drop-proj{width:372px}
.cps-drop-ver{width:292px}
.cps-drop-ctx{width:264px}
.cps-drop-pick{width:320px}
.cps-dg{display:flex;flex-direction:column;gap:2px;padding:2px 0}
.cps-dg + .cps-dg{border-top:1px solid var(--line);padding-top:6px;margin-top:2px}
.cps-dgn{display:flex;align-items:center;gap:6px;padding:3px 8px;font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.cps-dot{width:7px;height:7px;border-radius:99px;display:inline-block;flex:none}
.cps-dot.real{background:var(--accent)}.cps-dot.demo{background:var(--warn)}
.cps-di-row{display:flex;align-items:center;gap:4px;border-radius:var(--radius-m);padding:2px 4px}
.cps-di-row.on{background:var(--accent-soft)}
.cps-di-row.demo-on{background:var(--warn-soft)}
.cps-di-main{flex:1;min-width:0;border:0;background:transparent;padding:5px 6px;display:flex;align-items:center;gap:7px;text-align:left;font-size:12.5px;color:var(--text);border-radius:var(--radius-s)}
.cps-di-chk{width:14px;font-weight:700;color:var(--accent-ink);text-align:center;flex:none}
.cps-di-lbl{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.cps-di-row.on .cps-di-lbl{font-weight:600;color:var(--accent-ink)}
.cps-di-meta{font-family:var(--font-mono);font-size:12px;color:var(--muted);flex:none}
.cps-newtab-btn{height:24px;padding:0 6px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--card);color:var(--text-2);font-family:var(--font-mono);font-size:10.5px;font-weight:600;display:inline-flex;align-items:center;gap:3px;white-space:nowrap;flex:none}
.cps-drop-foot{border-top:1px solid var(--line);padding-top:6px;margin-top:2px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.cps-foot-btn{width:100%;height:28px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--card);color:var(--text);font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.cps-ctx-item{width:100%;height:28px;padding:0 9px;border:0;border-radius:var(--radius-s);background:transparent;color:var(--text);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;text-align:left}
.cps-ctx-item.hi{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.cps-ctx-kb{font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.cps-ctx-sep{height:1px;background:var(--line);margin:3px 4px}
.cps-srch{width:100%;height:28px;padding:0 9px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--panel);color:var(--text);font-size:12px}
.cps-pills{display:flex;gap:4px;padding:2px 0}
.cps-pill{height:24px;padding:0 9px;border:1px solid var(--line-2);border-radius:99px;background:var(--card);color:var(--text-2);font-size:11.5px;font-weight:500}
.cps-pill.on{background:var(--navy);border-color:var(--navy);color:var(--on-accent);font-weight:600}
.cps-open-tag{font-family:var(--font-mono);font-size:10.5px;font-weight:600;padding:1px 5px;border-radius:3px;background:var(--ok-soft);color:var(--ok);border:1px solid var(--ok-line)}

/* Workspace Body & Split Layouts inside Boards */
.cps-canvas{padding:14px;display:flex;flex-direction:column;gap:12px;flex:1;background:var(--panel)}
.cps-grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
.cps-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:stretch}
.cps-panel{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:12px;display:flex;flex-direction:column;gap:8px}
.cps-panel-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:600;color:var(--text);border-bottom:1px solid var(--line);padding-bottom:6px}
.cps-mono{font-family:var(--font-mono);font-size:11.5px}

/* Mini Gantt preview */
.cps-gantt{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-m);overflow:hidden;font-size:12px}
.cps-gth{display:grid;grid-template-columns:64px 210px 46px 1fr;height:26px;background:var(--card);border-bottom:1px solid var(--line-2);font-weight:600;color:var(--text-2)}
.cps-gtr{display:grid;grid-template-columns:64px 210px 46px 1fr;height:26px;border-bottom:1px solid var(--line);color:var(--text);font-variant-numeric:tabular-nums}
.cps-gtr.wbs{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.cps-gth span,.cps-gtr span{padding:0 8px;display:flex;align-items:center;border-right:1px solid var(--line);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.cps-bar-track{position:relative;width:100%;height:100%;display:flex;align-items:center}
.cps-bar{height:10px;border-radius:2px;position:absolute;background:var(--accent)}
.cps-bar.crit{background:var(--bad)}
.cps-bar.wbs{height:6px;background:var(--navy)}

/* Browser-Tab Isolation Cards & Projects Window Cards */
.cps-btab{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);overflow:hidden;display:flex;flex-direction:column}
.cps-btab-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;background:var(--hdr-bg);color:var(--hdr-ink);font-size:12px;font-weight:600}
.cps-btab-bar.demo{background:var(--warn-soft);color:var(--warn);border-bottom:1px solid var(--warn-line)}
.cps-btab-url{padding:5px 10px;background:var(--card);border-bottom:1px solid var(--line);font-family:var(--font-mono);font-size:12px;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cps-btab-bd{padding:10px;display:flex;flex-direction:column;gap:7px;font-size:12px}
.cps-kv{display:flex;justify-content:space-between;gap:8px;font-size:12px}
.cps-kv .k{color:var(--muted)}.cps-kv .v{font-weight:600;color:var(--text);font-family:var(--font-mono);font-size:11.5px}
.cps-chip-row{display:flex;flex-wrap:wrap;gap:4px}
.cps-mini-tab{padding:2px 6px;border-radius:var(--radius-s);background:var(--card);border:1px solid var(--line-2);font-size:12px;color:var(--text-2)}
.cps-mini-tab.on{background:var(--accent-soft);border-color:var(--accent-line);color:var(--accent-ink);font-weight:600}
.cps-store-box{padding:6px 8px;border-radius:var(--radius-s);background:var(--panel);border:1px solid var(--line);font-family:var(--font-mono);font-size:12px;color:var(--text-2)}
.cps-ok-banner{padding:8px 12px;border-radius:var(--radius-m);background:var(--ok-soft);border:1px solid var(--ok-line);color:var(--ok);font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:10px}
.cps-warn-modal{background:var(--surface);border:2px solid var(--navy);border-radius:var(--radius-l);padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:var(--shadow-menu);max-width:440px}
.cps-btn-row{display:flex;gap:8px;justify-content:flex-end}
.cps-btn{height:28px;padding:0 12px;border:1px solid var(--line-2);border-radius:var(--radius-m);background:var(--card);color:var(--text);font-size:12px;font-weight:600}
.cps-btn.pri{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}

/* Projects Shelf Cards */
.cps-pcard{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-m);padding:10px;display:flex;flex-direction:column;gap:7px}
.cps-pcard-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.cps-pcard-acts{display:flex;gap:6px;flex-wrap:wrap}

/* Status bar */
.sv-status{display:flex;align-items:center;gap:12px;height:24px;padding:0 12px;background:var(--card);border-top:1px solid var(--line-2);font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.sv-status b{color:var(--text)}
.sv-status .r{margin-left:auto}

/* Spec-to-canvas markers, callout notes, aside cards & cover layout */
.new{position:relative;outline:2px solid var(--yellow);outline-offset:-1px}
.part{position:relative;outline:2px dashed var(--amber);outline-offset:-1px}
.newtag,.parttag{position:absolute;top:-10px;right:6px;z-index:8;font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.04em;padding:1px 6px;border-radius:3px;line-height:14px;white-space:nowrap}
.newtag{background:var(--yellow);color:var(--text)}
.parttag{background:var(--warn-soft);color:var(--warn);border:1px solid var(--amber)}
.notes-bar{display:flex;gap:10px;padding:10px 12px;background:var(--panel);border-top:1px solid var(--line);flex-wrap:wrap}
.note{flex:1 1 240px;background:var(--navy);color:var(--on-accent);padding:8px 11px;border-radius:var(--radius-m);font-size:11.5px;line-height:1.4;box-shadow:var(--shadow-note)}
.note b{color:var(--yellow)}
.note.pn{border-left:4px solid var(--yellow)}

.card{background:var(--surface);border:1px solid var(--line-2);border-radius:var(--radius-l);padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.lbl{font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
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
.cover-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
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
.idx-tbl th{background:var(--card);color:var(--text);text-align:left;padding:7px 10px;border-bottom:1px solid var(--line-2);font-family:var(--font-mono);font-size:12px}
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
    ? `<div class="tkt"><span><b>Location:</b> ${esc(st.location)}</span><span><b>Does:</b> ${esc(st.does)}</span><span><b>Accept:</b> ${esc(st.accept)}</span></div>`
    : '';
  return `<div class="st"><div class="sti"><span class="sid">${esc(st.id)}</span><span class="src">${esc(st.prdId)}</span><span class="stat ${st.status}">${st.status === 'built' ? 'Built' : st.status === 'partial' ? 'Partial' : 'New'}</span></div><div class="stt">${esc(st.summary)}</div>${gap}${tkt}</div>`;
}

function chromeWrap(bodyHtml, notesHtml, statusHtml) {
  return `<div class="ch-mid">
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
      return `<div style="display:{{disp_before}}" class="before-wrap"><img class="before-shot" src="./img/${b.beforeImg}" alt="Before screenshot of ${esc(b.screen)}" /><div class="before-cap"><b>Before (live Solvarium @ 1600x900, http://127.0.0.1:33035/app, commit ce4d25cad):</b> ${esc(b.beforeCaption)}</div></div>`;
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
