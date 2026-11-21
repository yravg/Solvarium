// Styles of the c01 windows (F01 F09 F20 F24 F26 F49 and the shared PropertyDialog). Injected once as a <style> element when a window
// mounts, so the lazy window chunks carry their own CSS (no separate .css asset, works in every build) and styles.css stays untouched.
// Colours are the app tokens of styles.css (:root --ink, --panel, --accent ...). Class prefix: c01-.
import { useEffect } from 'react';

const CSS = `
.c01 { font-family: var(--font-sans); color: var(--text); font-size: 12.5px; height: 100%; display: flex; flex-direction: column; background: var(--panel); min-height: 0; }
.c01 *:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.c01-head { flex: none; display: flex; align-items: center; gap: 10px; padding: 9px 12px; background: var(--ink); color: var(--on-ink-2); }
.c01-head b { font-size: 13.5px; }
.c01-head .sub { color: var(--ink-muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.c01-head .grow { flex: 1; }
.c01-head .x { background: transparent; border: 0; color: var(--on-ink-2); font-size: 16px; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
.c01-head .x:hover { background: var(--ink-line); }
.c01-pin { border: 1px solid var(--ink-line-2); background: transparent; color: var(--on-ink); border-radius: 99px; padding: 3px 10px; font: 600 11.5px var(--font-sans); cursor: pointer; }
.c01-pin.on { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.c01-body { flex: 1; display: flex; min-height: 0; }
.c01-tree { flex: none; width: 204px; border-right: 1px solid var(--line); background: var(--card); padding: 8px 6px; overflow: auto; }
.c01-tree .cap { font: 600 9.5px var(--font-mono); letter-spacing: .1em; color: var(--muted); text-transform: uppercase; padding: 2px 8px 6px; }
.c01-tree button { display: flex; width: 100%; align-items: center; gap: 6px; text-align: left; border: 0; background: transparent; border-radius: 7px; padding: 6px 8px; font: 600 12px var(--font-sans); color: var(--text); cursor: pointer; }
.c01-tree button:hover { background: var(--card-2); }
.c01-tree button.on { background: var(--ink); color: var(--on-ink-2); }
.c01-tree button.off { color: var(--dim); font-style: italic; }
.c01-tree button .tag { margin-left: auto; font: 500 9.5px var(--font-mono); color: var(--muted); }
.c01-tree button.on .tag { color: var(--ink-muted); }
.c01-tree button .dirty { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
.c01-page { flex: 1; overflow: auto; padding: 12px 16px 16px; min-width: 0; }
.c01-page h3 { margin: 0 0 10px; font-size: 14px; display: flex; gap: 8px; align-items: baseline; }
.c01-page h3 small { font-weight: 500; color: var(--muted); font-size: 11.5px; }
.c01-foot { flex: none; display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-top: 1px solid var(--line); background: var(--card); }
.c01-foot .note { color: var(--muted); font-size: 11.5px; flex: 1; min-width: 0; }
.c01-foot .err { color: var(--bad-ink); font: 600 11px var(--font-mono); }
.c01-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; }
.c01-grid .span2 { grid-column: span 2; } .c01-grid .span3 { grid-column: span 3; }
.c01-f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.c01-f > label, .c01-lbl { font: 600 9.5px var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.c01-in { width: 100%; border: 1px solid var(--line-2); background: #fff; border-radius: 8px; padding: 6px 8px; font: 12.5px var(--font-sans); color: var(--text); min-width: 0; }
.c01-in.num { text-align: right; font-family: var(--font-mono); }
.c01-in:disabled, .c01-in[readonly] { background: var(--card); color: var(--muted); }
.c01-in.bad { border-color: var(--accent); background: #FFF4EF; }
.c01-in.edited { border-color: var(--warn-ink); background: #FFF7E0; }
.c01 input[type=range] { accent-color: var(--accent); }
.c01-rng { margin-top: 10px; padding: 8px 10px; border: 1px dashed var(--line-2); border-radius: 8px; display: grid; gap: 6px; }
.c01-msg { color: var(--bad-ink); font-size: 11px; font-weight: 600; }
.c01-ok { color: var(--ok-ink); font-size: 11px; font-weight: 600; }
.c01-ro { border: 1px solid var(--line); background: var(--card); border-radius: 8px; padding: 6px 8px; font: 12px var(--font-mono); color: var(--text); min-height: 30px; }
.c01-chip { display: inline-flex; align-items: center; gap: 5px; border-radius: 99px; padding: 2px 9px; font: 600 10.5px var(--font-mono); border: 1px solid var(--line-2); background: var(--card); color: var(--text); white-space: nowrap; }
.c01-chip.ink { background: var(--ink); color: var(--on-ink-2); border-color: var(--ink); }
.c01-chip.ok { background: #E4F0E8; color: var(--ok-ink); border-color: #BBD6C4; }
.c01-chip.warn { background: #FBF1DF; color: #7A5314; border-color: #E6CD9C; }
.c01-tbl tr.c01-sel-row td { background: var(--card-2); }
.c01-chip.dash { border-style: dashed; background: transparent; color: var(--muted); }
.c01-chip.bad { background: #FBE6DF; color: var(--bad-ink); border-color: #EDBBA9; }
.c01-chip button { border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 0 0 2px; font: inherit; }
.fs-btn-icon { width: 24px; height: 24px; min-width: 24px; padding: 0 !important; display: inline-flex !important; align-items: center; justify-content: center; border-radius: var(--radius-m, 6px); }
.c01-seg { display: inline-flex; background: var(--card-2); border-radius: 8px; padding: 3px; gap: 3px; }
.c01-seg button { border: 0; background: transparent; border-radius: 6px; padding: 4px 10px; font: 600 11.5px var(--font-sans); color: var(--muted); cursor: pointer; }
.c01-seg button.on { background: var(--ink); color: var(--on-ink-2); }
.c01-seg button:disabled { opacity: .5; cursor: default; }
.c01-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
.c01-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.c01-tbl th { text-align: left; font: 600 9.5px var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding: 5px 6px; border-bottom: 1px solid var(--line-2); background: var(--card); position: sticky; top: 0; z-index: 1; }
.c01-tbl td { padding: 4px 6px; border-bottom: 1px solid var(--line); }
.c01-tbl td.num, .c01-tbl th.num { text-align: right; font-family: var(--font-mono); }
.c01-box { border: 1px solid var(--line); border-radius: 10px; background: var(--card); padding: 10px 12px; }
.c01-banner { border: 1px solid #E6CD9C; background: #FBF1DF; color: #5E4110; border-radius: 10px; padding: 10px 12px; margin: 0 0 10px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.c01-banner.bad { border-color: #EDBBA9; background: #FBE6DF; color: #6E2A12; }
.c01-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.c01-row > input[type=color] { min-width: 48px; }
.c01-muted { color: var(--muted); font-size: 11.5px; }
.c01-skel { display: inline-block; min-width: 54px; border-radius: 4px; color: transparent; background: linear-gradient(90deg, var(--line-2) 25%, var(--card) 50%, var(--line-2) 75%); background-size: 200% 100%; animation: c01skel 1.2s linear infinite; user-select: none; }
@keyframes c01skel { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .c01-skel { animation: none; } }
.c01-mono { font-family: var(--font-mono); }
.c01-arrow { color: var(--muted); }
.c01-state { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.c01-skel { height: 10px; border-radius: 5px; background: var(--line, #e6dfd2); margin-top: 8px; }
.c01-state .c01-chip.cur { background: var(--ink); color: var(--on-ink-2); border-color: var(--ink); }
/* table engine (F09) */
.c01-tb { flex: none; display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--line); background: var(--card); flex-wrap: wrap; }
.c01-tb .grow { flex: 1; }
.c01-tw { flex: 1; overflow: auto; position: relative; min-height: 0; background: #fff; }
.c01-gt { border-collapse: separate; border-spacing: 0; font-size: 12px; table-layout: fixed; }
.c01-gt th { position: sticky; top: 0; z-index: 3; background: var(--card); border-bottom: 1px solid var(--line-2); border-right: 1px solid var(--line); font: 600 10px var(--font-mono); letter-spacing: .05em; text-transform: uppercase; color: var(--muted); text-align: left; padding: 0; height: 28px; user-select: none; }
.c01-gt th .h { display: flex; align-items: center; gap: 4px; padding: 0 6px; height: 28px; cursor: pointer; overflow: hidden; white-space: nowrap; }
.c01-gt th .rz { position: absolute; right: -3px; top: 0; width: 7px; height: 100%; cursor: col-resize; z-index: 4; }
.c01-gt td { border-bottom: 1px solid var(--line); border-right: 1px solid #F0E9DA; padding: 0 6px; height: 26px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: #fff; }
.c01-gt td.num { text-align: right; font-family: var(--font-mono); }
.c01-gt td.ro { color: #6F6850; }
.c01-gt tr.grp td { background: var(--card-2); font-weight: 700; }
.c01-gt tr.sel td { background: #FBEEE6; }
.c01-gt td.cur { box-shadow: inset 0 0 0 2px var(--accent); }
.c01-gt td:focus, .c01-gt th:focus { outline: none; }
.c01-gt td:focus-visible, .c01-gt th:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.c01-gt td.edited { background: #FFF7E0; }
.c01-gt td.gut { position: sticky; left: 0; z-index: 2; background: var(--card); text-align: right; font: 600 10.5px var(--font-mono); color: var(--muted); cursor: pointer; border-right: 1px solid var(--line-2); }
.c01-gt tr.sel td.gut { background: var(--ink); color: var(--on-ink-2); }
.c01-gt th.gut { position: sticky; left: 0; z-index: 5; }
.c01-gt .frz { position: sticky; z-index: 2; }
.c01-gt th.frz { z-index: 5; }
.c01-gt td.frz { background: #FDFBF6; }
.c01-gt td.frzlast, .c01-gt th.frzlast { border-right: 2px solid var(--line-2); }
.c01-gt input.cell, .c01-gt select.cell { width: 100%; height: 22px; border: 1px solid var(--accent); border-radius: 4px; font: 12px var(--font-mono); padding: 0 4px; background: #fff; }
.c01-cellerr { position: absolute; z-index: 20; background: var(--panel); color: var(--bad-ink); border: 1px solid var(--bad); font: 700 11.5px var(--font-sans); border-radius: 8px; padding: 6px 9px; max-width: 320px; box-shadow: var(--shadow-pop); }
.c01-sb { flex: none; display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-top: 1px solid var(--line); background: var(--card); font: 11px var(--font-mono); color: var(--muted); flex-wrap: wrap; }
.c01-menu { position: absolute; z-index: 30; font: 400 12px/1.35 var(--font-sans); min-width: 220px; background: var(--panel); border: 1px solid var(--line-2); border-radius: 10px; box-shadow: 0 14px 40px rgba(20,40,32,.28); padding: 6px; }
.c01-menu button { display: flex; width: 100%; justify-content: space-between; gap: 8px; border: 0; background: transparent; padding: 6px 8px; border-radius: 7px; font: 400 12px/1.35 var(--font-sans); color: var(--text); cursor: pointer; text-align: left; }
.c01-menu button:hover:not(:disabled) { background: var(--card-2); }
.c01-menu button:disabled { color: var(--dim); cursor: default; }
.c01-menu button kbd { font: 10px var(--font-mono); color: var(--muted); margin-left: auto; }
.c01-kbd { font: 500 10px var(--font-mono); color: var(--muted); border: 1px solid var(--line-2); border-radius: 4px; padding: 0 4px; background: var(--card); }
.c01-sw { display: inline-block; width: 14px; height: 14px; padding: 0; border-radius: 4px; border: 1px solid var(--line-2); vertical-align: -3px; cursor: pointer; flex: none; }
.c01-sw.none { border-style: dashed; background: transparent; }
.c01-sw.on { outline: 2px solid var(--accent); outline-offset: 1px; }
.c01-colcell { display: inline-flex; align-items: center; gap: 6px; }
.c01-colpop { width: 250px; padding: 10px; }
.c01-pal { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 6px; }
.c01-pal .c01-sw { width: 22px; height: 22px; border-radius: 5px; }
.c01-link { color: var(--accent); text-decoration: underline; }
.c01-body { flex: 1; display: flex; min-height: 0; }
.c01-main { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.c01-cat { flex: none; width: 214px; overflow: auto; padding: 8px; border-right: 1px solid var(--line); background: var(--card-2); }
.c01-catg { margin-bottom: 6px; }
.c01-cath { width: 100%; display: flex; align-items: center; gap: 7px; border: 1px solid var(--line-2); background: var(--card); color: var(--text); border-radius: 8px; padding: 6px 9px; font: 12.5px var(--font-sans); cursor: pointer; text-align: left; }
.c01-cath b { flex: 1; font-weight: 600; }
.c01-cath .n, .c01-catn .c01-mono { font: 10.5px var(--font-mono); color: var(--muted); }
.c01-catv { width: 100%; display: flex; align-items: center; gap: 8px; border: 1px solid transparent; background: transparent; color: var(--text); border-radius: 8px; padding: 5px 9px 5px 14px; margin-top: 2px; cursor: pointer; text-align: left; font: 12.5px var(--font-sans); }
.c01-catv:hover { background: var(--card); }
.c01-catv.on { background: var(--card); border-color: var(--accent); }
.c01-catv[aria-disabled] { opacity: .65; }
.c01-catn { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.c01-catn b { font-weight: 600; }
.c01-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; flex: none; box-sizing: border-box; }
.c01-dot.model { background: var(--ok-ink, #2f7d4f); }
.c01-dot.raw { border: 1.5px solid var(--muted); }
.c01-dot.none { border: 1.5px dotted var(--muted); }
.c01-new { font: 700 9px var(--font-mono); color: var(--accent); letter-spacing: .06em; }
.c01-skel { height: 10px; border-radius: 5px; margin-top: 8px; background: linear-gradient(90deg, var(--line) 25%, var(--card) 50%, var(--line) 75%); background-size: 200% 100%; animation: c01-shim 1.2s linear infinite; }
.c01-skel.short { width: 55%; }
@keyframes c01-shim { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .c01-skel { animation: none; } }
.c01-lock { color: var(--muted); flex: none; }
.c01-legend { position: sticky; bottom: -8px; background: var(--card-2); display: flex; flex-direction: column; gap: 3px; padding: 8px 4px 8px; border-top: 1px solid var(--line); font: 10.5px var(--font-mono); color: var(--muted); }
.c01-legend span { display: flex; align-items: center; gap: 7px; }
.c01-skel { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.c01-skel i { display: block; height: 10px; width: 100%; border-radius: 5px; background: var(--line); }
.c01-skel i.p { height: 6px; overflow: hidden; }
.c01-skel i.p b { display: block; height: 100%; background: var(--accent); }
.c01-vh { flex: none; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 7px 10px; border-bottom: 1px solid var(--line); background: var(--panel); }
.c01-rawnote { flex-basis: 100%; display: flex; flex-direction: column; gap: 2px; border: 1px solid var(--accent); background: var(--card-2); border-radius: 8px; padding: 7px 10px; font-size: 12px; }
.c01-menu hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
.c01-over { position: absolute; inset: 0; z-index: 40; background: rgba(20,51,44,.28); display: flex; align-items: flex-start; justify-content: center; padding-top: 40px; }
.c01-dlg { width: min(760px, 94%); max-height: calc(100% - 60px); display: flex; flex-direction: column; background: var(--panel); border-radius: 12px; box-shadow: var(--shadow-pop); overflow: hidden; }
.c01-dlg .c01-page { padding: 12px 14px; }
.c01-cols { display: grid; grid-template-columns: 170px minmax(0, 1fr) 210px; min-height: 0; flex: 1; }
.c01-cols > div { overflow: auto; padding: 10px; border-right: 1px solid var(--line); }
.c01-cols > div:last-child { border-right: 0; }
.c01-list button { display: flex; width: 100%; justify-content: space-between; border: 0; background: transparent; padding: 5px 8px; border-radius: 6px; font: 600 12px var(--font-sans); color: var(--text); cursor: pointer; text-align: left; }
.c01-list button.on { background: var(--ink); color: var(--on-ink-2); }
.c01-list button:hover:not(.on) { background: var(--card-2); }
.c01-shownrow { display: flex; align-items: center; gap: 4px; padding: 2px 4px; border-radius: 6px; }
.c01-shownrow.on { background: var(--card-2); }
.c01-shownrow .nm { flex: 1; min-width: 0; text-align: left; border: 0; background: transparent; font: 600 12px var(--font-sans); color: var(--text); cursor: pointer; padding: 4px 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.c01-shownrow.on .nm { color: var(--accent-ink); }
.c01-shownrow .nm small { font-weight: 500; color: var(--muted); }
.c01-shownrow .c01-in { width: 54px; padding: 3px 5px; flex: none; }
.c01-shownrow .mv { flex: none; border: 1px solid var(--line-2); background: transparent; border-radius: 5px; width: 22px; height: 22px; cursor: pointer; color: var(--muted); padding: 0; }
.c01-shownrow .mv:hover { background: var(--card); color: var(--text); }
.c01-selbar { display: flex; gap: 8px; align-items: stretch; flex-wrap: wrap; padding: 10px 12px; background: var(--card); border-bottom: 1px solid var(--line); }
.c01-selbar.compact { padding: 6px 10px; gap: 6px; }
.c01-sel { display: flex; flex-direction: column; gap: 3px; border: 1px solid var(--line-2); background: var(--panel); border-radius: 9px; padding: 5px 8px; min-width: 0; }
.c01-selbar.compact .c01-sel { flex-direction: row; align-items: center; gap: 6px; padding: 3px 6px; }
.c01-sel .c01-in { border: 0; background: transparent; padding: 2px 0; font-weight: 700; max-width: 260px; }
.c01-sel .c01-in:focus { outline: 2px solid var(--accent); }
.c01-lvl { min-width: 26px; height: 24px; border: 1px solid var(--line-2); background: transparent; border-radius: 99px; font: 600 11px var(--font-mono); cursor: pointer; color: var(--text); }
.c01-lvl.on { background: var(--ink); color: var(--on-ink-2); border-color: var(--ink); }
.c01-phase { display: inline-block; max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-top: 2px; }
.c01-code { font: 13px/1.5 var(--font-mono); width: 100%; min-height: 84px; border: 1px solid var(--line-2); border-radius: 8px; padding: 8px 10px; background: #fff; resize: vertical; color: var(--text); }
.c01-code.bad { border-color: var(--accent); }
.c01-caret { background: var(--accent); color: #fff; }
.c01-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
/* mock-t: dialog shell per design boards T-06..T-08 */
.c01 .btn:disabled { opacity: .5; cursor: default; }
.c01-tree button .tag { border: 0; background: none; padding: 0; }
.c01-grid2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .c01-grid2 .span3 { grid-column: 1 / -1; }
[data-testid="f01-succs"] td { white-space: nowrap; }
.c01-colpop .c01-hexrow { display: flex; align-items: center; gap: 10px; margin-top: 8px; } .c01-colpop .c01-hexrow .c01-in { width: 96px; }
.c01-colpop button.btn { border: 1px solid var(--line-2); background: var(--card); border-radius: 8px; padding: 5px 10px; color: var(--text); }
.c01-tiles tbody { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 12px; }
.c01-tiles tr { display: flex; flex-direction: column; gap: 3px; }
.c01-tiles td { border: 0; padding: 0; }
.c01-tiles td:first-child { font: 600 9.5px var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.c01-tiles td:last-child { border: 1px solid var(--line); background: var(--card); border-radius: 8px; padding: 6px 8px; min-height: 30px; font: 12px var(--font-mono); text-align: left; }
.c01-tree button.on.off { color: var(--on-ink-2); }
.c01-tree button.on::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); flex: none; }
/* mock-l (L-11): Resources page variable-load pieces as drawn in the design board */
.c01-rng { border-style: solid; background: #fff; }
.c01-rng .c01-lbl { font: 700 13px var(--font-sans); letter-spacing: 0; text-transform: none; color: var(--text); }
.c01-rng .c01-tbl th { font: 700 11.5px var(--font-sans); letter-spacing: 0; text-transform: none; color: var(--text); background: var(--card); }
.c01-tbl.vl th { font: 700 11px var(--font-sans); letter-spacing: 0; text-transform: none; color: var(--text); white-space: nowrap; }
.c01-tbl.vl .c01-in.bad { border-color: var(--bad-ink); background: #fff; }
.c01-chip.sym::before { margin-right: 1px; }
.c01-chip.ok.sym::before { content: '\\2713'; } .c01-chip.warn.sym::before { content: '!'; } .c01-chip.dash.sym::before { content: '\\2013'; }
.c01-msg.err::before { content: '\\2717\\a0'; }
@media (max-width: 720px) { .c01-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .c01-tree { width: 140px; } .c01-split { grid-template-columns: 1fr; } .c01-cols { grid-template-columns: 1fr; } }
/* Home work pane or a narrow float: the page list goes on top as wrapping chips, the field grid drops to two columns */
@container wspane (max-width: 700px) {
  .c01-body { flex-direction: column; }
  .c01-tree { width: auto; max-height: 40%; border-right: 0; border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 2px; }
  .c01-tree .cap { flex-basis: 100%; }
  .c01-tree button { width: auto; }
  .c01-tree button .tag { margin-left: 4px; }
}
@container wspane (max-width: 600px) { .c01-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .c01-grid .span3 { grid-column: 1 / -1; } }
`;

let injected = false;
export function injectC01Css() {
  if (injected || typeof document === 'undefined') return;
  if (document.getElementById('ws-c01-css')) { injected = true; return; }
  const el = document.createElement('style'); el.id = 'ws-c01-css'; el.textContent = CSS; document.head.appendChild(el); injected = true;
}
export function useC01Css() { useEffect(() => { injectC01Css(); }, []); injectC01Css(); }
