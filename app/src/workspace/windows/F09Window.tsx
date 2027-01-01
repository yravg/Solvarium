// F09 Table: one windowed table for every object view (activities, links, resources, calendars, assignments) on the field catalogue of
// logic/tableEngine.js. Field chooser with groups, alternative names and modifiers; header menu; frozen ID / name; inline editors with the
// reason in the cell when a value is refused; a selection gutter with statistics; Spider keys (Enter / F2 edit, Esc cancel, Ins new row,
// Del delete rows, Ctrl+W autofit); multi-column sort (Then by), fill / propagate / series and change values / replace in a column on every view
// (activities, links, resources, calendars, assignments, materials, cost components, cost centres). Edits collect in a draft and "Apply & re-solve" commits them as ONE api.commit (one undo step).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { askFirst, spiderOpt } from '../../util/userPrefs.ts';
import { promptDialog } from '../../util/appDialog.ts';
import { tr } from '../../i18n/index.js';
import { useC01Css } from '../components/c01css.ts';
import { useBus, bus } from '../components/useBus.js';
import SelectorBarMod from '../components/SelectorBar.tsx';
const SelectorBar: any = SelectorBarMod;
import { CATALOGUE, CAT_VIEWS, OLD_VIEWS, PRO_VIEWS, RAW_EDIT, viewDef, rawDoc, rawEditable, catTag } from '../logic/tableViews.ts';
import { readEdition } from '../logic/editions.js';
import { subscribe as onSession, getSession } from '../logic/loginGate.ts';
import { GROUPS, canEditUsers, defaultCols, viewCount, EXP_MODS, CMP_MODS, RISK_MODS, catalog, buildRows, setSetContents, addSetRow, riskModifierValues, hasDiscountRate, RATE_FIELDS, valueOf, formatValue, editText, editCell, autofit, stats, colId, parseCol, modAvailability } from '../logic/tableEngine.ts';
import { normColor, linkOf } from '../logic/userFields.js';
import { computeTable } from '../logic/userFields.js';
import { freeFloats } from '../../analysis/gantt/layers.ts';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { insertRow, deleteRows, copyRows, cutRows, pasteRows, pasteText, rowsToTsv, fill, propagateDown, distribute, dragFill, columnMatches, replaceColumn } from '../logic/bulkEdit.ts';
import { rowWindow } from '../logic/scheduleView.ts';
import { moveCursor, cellName, ariaSort, headerName, rowLabel, isRowHeaderKey, rowIndex, colIndex, rowCount, colCount } from '../logic/gridA11y.ts';
import { computeWbsRollup } from '../../analysis/wbs/wbsRollups.ts';
import type { WinWindowProps } from './winApi.ts';

const ROW_H: any = 26, GUT_W: any = 46, OVER: any = 8, BAND_H: any = 22;
const LOAD_MIN: any = 500, LOAD_ROWS: any = 200; // a view with more rows than this shows the Loading card for a frame before its rows are built; the card names the first window of rows
// change values = the whole cell equals the value (exact); replace = part of a cell
const findOpts: any = (f: any) => ({ find: f.find, replace: f.replace, matchCase: f.mode === 'change' || f.matchCase, whole: f.mode === 'change' ? 'cell' : 'none' });
const DAY0: any = Date.UTC(2024, 6, 15);

export default function F09Window({ api, props }: WinWindowProps) {
  useC01Css();
  const T: any = (k: any, v?: any) => api.t('ws.f09.' + k, v);
  const [, setTick] = useState(0);
  useEffect(() => { const h = setInterval(() => setTick((n: any) => n + 1), 400); return () => clearInterval(h); }, []);
  const [view, setView] = useState((props && viewDef(props.view) ? props.view : (props && props.view)) || 'activities');
  const prefs: any = api.prefs('F09');
  const live: any = api.project();
  const [tblBus, setTblBus] = useBus('table.' + view, null);
  const dflt: any = { cols: defaultCols(view, live || {}, {}).map((id: any) => ({ id })), structure: view === 'activities' ? 'wbs' : 'none', level: null, collapsed: {}, altNames: false };
  const saved: any = tblBus || prefs.get('table.' + view, null);
  const tbl: any = saved && !(saved.cols && !saved.cols.length && dflt.cols.length) ? saved : dflt;
  const setTbl: any = (patch: any) => { const next = { ...tbl, ...patch }; prefs.set('table.' + view, next); setTblBus(next); };
  const [sort, setSort] = useBus('sort.' + view, null); // one { key, dir, col } or a list of them (Then by)
  const sorts: any = [].concat(sort || []);
  const [find, setFind] = useState<any>(null); // the replace / change-values bar: { mode: 'replace' | 'change', key, find, replace, matchCase }
  const [filter, setFilter] = useBus('filter', null);
  const [draft, setDraft] = useState<any>(null); // { project, base, n }
  const [pop, setPop] = useState<any>(null); // T-02 Edit contents popover: { id, code, items: [{ mat, qty }], err }
  const [sel, setSel] = useState<any>({ ids: [], anchor: null });
  const [cur, setCur] = useState<any>({ r: 0, c: 0 });
  const [editing, setEditing] = useState<any>(null); // { r, c, text }
  const [cellErr, setCellErr] = useState<any>(null); // { r, c, msg }
  const [cpick, setCpick] = useState<any>(null); // T-04 colour picker: { r, c, text, err }
  const [menu, setMenu] = useState<any>(null); // { c, x, y }
  const [fillMenu, setFillMenu] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [catOpen, setCatOpen] = useState<any>(() => { const g = (CAT_VIEWS.find((v: any) => v.id === ((props && props.view) || 'activities')) || {}).group; return g ? { [g]: true } : { act: true }; }); // T-01 catalogue pane: the open groups
  const counts: any = useMemo(() => Object.fromEntries(CAT_VIEWS.map((v: any) => [v.id, live ? (() => { try { return viewCount(v.id, live); } catch { return 0; } })() : 0])), [live]);
  const edition: any = (() => { try { return readEdition(window.localStorage).edition; } catch { return 'open'; } })();
  const locked: any = (id: any) => PRO_VIEWS.includes(id) && (edition === 'free' || edition === 'lite'); // ASSUMED: Free and Lite have no Archive (the mock names Archive only)
  const heavy: any = (counts[view] || 0) > LOAD_MIN;
  const [ready, setReady] = useState<any>(null); // the big view whose rows are built (the Loading card shows until then)
  const loading: any = heavy && ready !== view;
  useEffect(() => { if (!loading) return undefined; const h = setTimeout(() => setReady(view), 40); return () => clearTimeout(h); }, [loading, view]);
  const [scroll, setScroll] = useState({ top: 0, left: 0, h: 400, w: 800 });
  const [msg, setMsg] = useState('');
  const [dragTick, setDragTick] = useState(0); // bumps when the app's deferred Spider drag is ready
  const [drag, setDrag] = useState<any>(null); // drag-fill: { from, to }
  const wrap: any = useRef(null), root: any = useRef(null);
  const kbd: any = useRef(false), kbMenu: any = useRef(false), kbCtx: any = useRef(0);   // A-02: the keyboard is in the grid (focus follows the cursor cell); the column menu was opened from the keyboard
  const descId: any = (React as any).useId();
  const U: any = (k: any, v: any) => api.t('ws.uia.' + k, v);
  const sess: any = React.useSyncExternalStore(onSession, getSession, getSession); // T-02: the Users banner follows a sign-in made while this window is open (the gate sets F74 'by' just before it starts the session)
  const ro: any = api.role() === 'viewer';
  const day0: any = api.app && api.app.startUTC ? api.app.startUTC() : DAY0;
  const E: any = api.engine();
  const project: any = draft ? draft.project : live;
  const cpm: any = useMemo(() => { if (!draft) return api.cpm(); const r = E && E.solveCPM(draft.project); return r && r.ok ? r : api.cpm(); }, [draft, live, api.cpm()]);
  const riskRes: any = api.app && api.app.state && api.app.state.an && api.app.state.an.risk ? api.app.state.an.risk.result || null : null; // the live Monte Carlo result
  const ctx: any = useMemo(() => {
    if (!project) return {};
    const c: any = { E, cpm, day0, unit: api.unit(), spider: !!project.spiderSource, rawEdit: ((project.ext || {}).F09 || {}).rawEdit || 'ro', compared: api.app && api.app.changeBaseline ? api.app.changeBaseline : null };
    c.ff = cpm && cpm.ES && cpm.EF ? freeFloats(project, cpm) : null;
    c.uf = computeTable(project, { cpm, day0 });
    try { c.by = api.prefs('F74').get('by', '') || ''; } catch { c.by = ''; } // W-14: the users table acts as the user chosen in F74
    // lazy results of the open version for the Spider analysis / drag / Monte Carlo columns (computed by the first cell that reads them)
    // the drag is the app's deferred job (a CPM re-solve per activity: spiderDragState fills it after the render, as the Gantt and F01 do); blank while it is pending, the tick re-reads it
    const app: any = api.app; let an0: any; const an = () => (an0 === undefined ? (an0 = project.spiderSource ? spiderAnalysis(project) : null) : an0);
    c.sp = (id: any) => { const a = an(); return a && a.ok ? a.byCode.get(id) : null; };
    c.drag = (id: any) => { const a = an(), st = a && a.ok && app && app.spiderDragState && !draft ? app.spiderDragState() : null; if (st && st.pending) c.dragPending = true; return st && st.map ? st.map.get(id) : null; };
    c.risk = riskRes;
    return c;
  }, [project, cpm, day0, riskRes, dragTick, sess]);
  useEffect(() => { if (!ctx.dragPending) return; const h = setTimeout(() => setDragTick((t: any) => t + 1), 0); return () => clearTimeout(h); }, [ctx, dragTick]);
  const invest: any = view === 'activities' && !!tbl.invest; // T-03
  const fields: any = useMemo(() => (project ? catalog(view, project, invest ? { ...ctx, invest } : ctx) : []), [view, project, ctx, invest]);
  const cols0: any = tbl.cols.map((c: any) => { const m = parseCol(c.id), f = fields.find((x: any) => x.key === m.key); return f ? { ...m, id: c.id, f, w: c.w || f.w, title: c.title || '' } : null; }).filter(Boolean);
  const cols: any = !cols0.length && fields.length ? dflt.cols.map((c: any) => { const m = parseCol(c.id), f = fields.find((x: any) => x.key === m.key); return f ? { ...m, id: c.id, f, w: f.w, title: '' } : null; }).filter(Boolean) : cols0;
  const filterIds: any = view === 'activities' && filter && filter.ids ? new Set(filter.ids) : view === 'links' && filter && filter.links ? new Set(filter.links) : null;
  const rows: any = useMemo(() => (project && !loading ? buildRows(view, project, { filterIds, sort, structure: tbl.structure, collapsed: tbl.collapsed, level: tbl.level, fields }, ctx) : []), [project, view, filterIds && [...filterIds].join(), sort, tbl.structure, tbl.collapsed, tbl.level, fields, ctx, loading]);
  const found: any = useMemo(() => (project && find && find.find ? columnMatches(view, project, find.key, rows.filter((x: any) => x.kind === 'row').map((x: any) => x.row.id), findOpts(find), ctx) : []), [project, view, rows, find, ctx]);
  const fctx: any = { fmtDay: api.app && api.app.fmtDate ? (d: any) => api.app.fmtDate(d) : null, day0, currency: (project && project.currency) || '£' };
  useEffect(() => { setFind(null); }, [view]);
  useEffect(() => { bus.set('tableSel', { view, ids: sel.ids, key: cols[cur.c] ? cols[cur.c].key : null }); }, [view, sel.ids.join(), cur.c]);
  // A-02 roving tabindex: only the cursor cell is a tab stop; while the keyboard is in the grid, focus follows the cursor (also after a re-render or a scroll mounts it)
  useEffect(() => {
    if (menu && kbMenu.current) { kbMenu.current = false; const b = root.current && root.current.querySelector('[data-testid="f09-menu"] button:not(:disabled)'); if (b) (b as any).focus(); return; }
    if (!kbd.current || editing || menu || chooser || cpick || pop) return;
    const a: any = document.activeElement;
    if (a && a !== document.body && a !== root.current && !(wrap.current && wrap.current.contains(a))) return;   // focus is on a toolbar / catalogue control: leave it there
    const el: any = wrap.current && wrap.current.querySelector('[data-cur="1"]');
    if (el && a !== el) el.focus({ preventScroll: true });
  });
  useEffect(() => {
    const el: any = wrap.current; if (!el) return undefined;
    const on: any = () => setScroll({ top: el.scrollTop, left: el.scrollLeft, h: el.clientHeight, w: el.clientWidth });
    on(); el.addEventListener('scroll', on); window.addEventListener('resize', on);
    return () => { el.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, [view, chooser]);
  if (!live) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  const stale: any = draft && draft.base !== live;

  // ---- edits (into the draft)
  const put: any = (p: any, n: any = 1, note: any) => { setDraft({ project: p, base: draft ? draft.base : live, n: (draft ? draft.n : 0) + n }); if (note) setMsg(note); };
  const rowAt: any = (r: any) => (rows[r] && rows[r].kind === 'row' ? rows[r].row : null);
  const startEdit: any = (r: any, c: any) => {
    const row: any = rowAt(r), col: any = cols[c]; if (!row || !col) return;
    if (ro) { setCellErr({ r, c, msg: T('viewer') }); return; }
    if (!col.f.editable || (col.exp !== 'plan' || col.cmp !== 'current')) { setCellErr({ r, c, msg: col.f.why ? T(col.f.why) : T('computed', { f: col.f.name }) }); return; }
    setCellErr(null);
    if (col.f.type === 'color') setCpick({ r, c, text: editText(col.f, row, project, ctx), err: '' }); else setEditing({ r, c, text: editText(col.f, row, project, ctx) });
  };
  const commitColor: any = (text: any) => { // T-04: a swatch, a typed hex or "Use type colour" (empty) becomes one draft edit through editCell; a bad hex stays in the popover
    const { r, c } = cpick, row = rowAt(r), col = cols[c], t = String(text).trim();
    if (t !== '' && !normColor(t)) { setCpick({ ...cpick, text, err: T('hex_err') }); return; }
    if (t === (editText(col.f, row, project, ctx) || '')) { setCpick(null); return; }
    const res: any = editCell(view, project, row.id, col.f.key, t, ctx);
    if (res.error) { setCpick({ ...cpick, text, err: res.error }); return; }
    setCpick(null); put(res.project, 1); root.current && root.current.focus();
  };
  const commitEdit: any = (text: any, move: any) => {
    const { r, c } = editing, row = rowAt(r), col = cols[c];
    const before: any = editText(col.f, row, project, ctx);
    if (String(text) === String(before)) { setEditing(null); return; }
    const res: any = editCell(view, project, row.id, col.f.key, text, ctx);
    if (res.error) { setCellErr({ r, c, msg: T('refused', { msg: res.error, v: before === '' ? '—' : before }) }); setEditing(null); return; }
    setEditing(null); setCellErr(null); put(res.project, 1);
    if (move) setCur({ r: Math.min(rows.length - 1, r + (move === 'down' ? 1 : 0)), c: Math.min(cols.length - 1, c + (move === 'right' ? 1 : 0)) });
  };
  const applyDraft: any = () => {
    if (!draft || stale) return;
    const res: any = api.commit(draft.project, T('apply_label', { n: draft.n }));
    if (res && res.ok) { setDraft(null); setMsg(T('applied', { n: draft.n })); } else setMsg(T('apply_failed', { e: (res && res.error) || '' }));
  };
  const selIds: any = () => (sel.ids.length ? rows.filter((x: any) => x.kind === 'row' && sel.ids.includes(x.row.id)).map((x: any) => x.row.id) : rowAt(cur.r) ? [rowAt(cur.r).id] : []);
  const bulk: any = (r: any, label: any) => { if (r.errors && r.errors.length) setMsg(r.errors.slice(0, 2).join(' · ')); else if (r.project && r.project !== project) put(r.project, 1, label); };

  // ---- columns
  const autofitCol: any = (c: any) => { const col = cols[c]; if (!col) return; const texts = rows.filter((x: any) => x.kind === 'row').slice(0, 5000).map((x: any) => formatValue(col.f, valueOf(col.f, x.row, col), fctx)); setTbl({ cols: tbl.cols.map((x: any, i: any) => (i === c ? { ...x, w: autofit(col.f, texts, label(col)) } : x)) }); };
  const autofitAll: any = () => setTbl({ cols: tbl.cols.map((x: any, i: any) => { const col = cols[i]; if (!col) return x; const texts = rows.filter((r: any) => r.kind === 'row').slice(0, 5000).map((r: any) => formatValue(col.f, valueOf(col.f, r.row, col), fctx)); return { ...x, w: autofit(col.f, texts, label(col)) }; }) });
  const hideCol: any = (c: any) => setTbl({ cols: tbl.cols.filter((_: any, i: any) => i !== c) });
  const hideRight: any = (c: any) => setTbl({ cols: tbl.cols.slice(0, c + 1) });
  const label: any = (col: any) => { if (col.title) return col.title; const base = tbl.altNames ? col.f.alt : col.f.short || col.f.name; const m = [col.exp !== 'plan' ? T('exp_' + col.exp.toLowerCase()) : '', col.cmp !== 'current' ? T('cmp_' + col.cmp) : ''].filter(Boolean).join(', '); return m ? base + ' (' + m + ')' : base; };
  const resizeDown: any = (c: any, e: any) => {
    e.preventDefault(); e.stopPropagation();
    const x0: any = e.clientX, w0: any = cols[c].w;
    const move: any = (ev: any) => { const w = Math.max(28, Math.min(700, Math.round(w0 + ev.clientX - x0))); setTbl({ cols: tbl.cols.map((x: any, i: any) => (i === c ? { ...x, w } : x)) }); };
    const up: any = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const sortBy: any = (key: any, dir: any, col: any, then: any) => { const s = dir ? { key, dir, col: col ? { exp: col.exp, cmp: col.cmp } : {} } : null; setSort(s && then && sorts.length ? [...sorts.filter((x: any) => x.key !== key), s] : s); };

  // ---- selection
  const clickRow: any = (r: any, e: any) => {
    const row: any = rowAt(r); if (!row) return;
    if (e.shiftKey && sel.anchor != null) { const [a, b] = [Math.min(sel.anchor, r), Math.max(sel.anchor, r)]; setSel({ ids: rows.slice(a, b + 1).filter((x: any) => x.kind === 'row').map((x: any) => x.row.id), anchor: sel.anchor }); }
    else if (e.ctrlKey || e.metaKey) setSel({ ids: sel.ids.includes(row.id) ? sel.ids.filter((x: any) => x !== row.id) : [...sel.ids, row.id], anchor: r });
    else setSel({ ids: [row.id], anchor: r });
    if (view === 'activities') api.select([row.id]);
  };
  const clickCell: any = (r: any, c: any, e: any) => { kbd.current = true; setCur({ r, c }); setCellErr(null); setMenu(null); clickRow(r, e); root.current && root.current.focus(); };

  // ---- keys (Spider conventions); the replace bar's inputs keep their own keys and paste
  const inBar: any = (e: any) => !!(e.target.closest && e.target.closest('[data-testid="f09-find"]'));
  const inGrid: any = (e: any) => e.target === root.current || !!(e.target.closest && e.target.closest('[data-testid="f09-grid"]'));
  const menuKey: any = (e: any) => {
    const bs: any = [...e.currentTarget.querySelectorAll('button:not(:disabled)')], i: any = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const n = bs.length; if (n) bs[(i + (e.key === 'ArrowDown' ? 1 : n - 1) + n) % n].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(null); kbd.current = true; root.current.focus(); }
  };
  const onKey: any = (e: any) => {
    if (editing || chooser || cpick || pop || inBar(e)) return;
    const k: any = e.key, ctl: any = e.ctrlKey || e.metaKey;
    if (menu && (k === 'Insert' || k === 'Delete')) { e.preventDefault(); const c = menu.c; setMenu(null); if (k === 'Insert') setChooser(true); else hideCol(c); return; } // on a column: Ins shows columns, Del hides it
    if (e.target.closest && e.target.closest('[data-testid="f09-menu"]')) return;   // the menu's own keys (arrows, Esc, Enter on an item)
    if (inGrid(e)) kbd.current = true;
    const go: any = (r: any, c: any) => { e.preventDefault(); const rr = Math.max(0, Math.min(rows.length - 1, r)), cc = Math.max(0, Math.min(cols.length - 1, c)); setCur({ r: rr, c: cc }); if (!e.shiftKey) clickRow(rr, {}); else clickRow(rr, { shiftKey: true }); ensureVisible(rr); };
    // the cursor keys (arrows, Tab, Home / End, Page keys) act only inside the grid, never on a toolbar control: Tab and the arrows belong to it (A-02 audit)
    const mv: any = !inGrid(e) ? null : moveCursor(k, cur, { rows: rows.length, cols: cols.length, page: Math.floor(scroll.h / ROW_H) }, ctl, e.shiftKey);
    if (mv) go(mv.r, mv.c);
    else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) {   // the Menu key and Shift+F10 (QuickCore leaves Shift+F10 to the grid)
      if (!inGrid(e)) return; e.preventDefault(); kbMenu.current = true; kbCtx.current = Date.now(); setMenu({ c: cur.c, x: Math.min(Math.max(0, (xs[cur.c] || GUT_W) - scroll.left), root.current.clientWidth - 250), y: 64 }); }
    else if (k === 'Enter' || k === 'F2') { e.preventDefault(); const g = rows[cur.r]; if (g && g.kind === 'group') toggleGroup(g.path); else startEdit(cur.r, cur.c); }
    else if (k === 'Escape') { setCellErr(null); setMenu(null); setFillMenu(false); }
    else if (k === 'Insert' && view === 'activities' && !ro) { e.preventDefault(); const row = rowAt(cur.r); const r = insertRow(project, row ? row.id : null); put(r.project, 1, T('inserted', { id: r.id })); if (spiderOpt('openProps', false)) api.open('F01', { id: r.id }); }
    else if (k === 'Delete' && view === 'activities' && !ro) { e.preventDefault(); const ids = selIds(); if (!ids.length) return; const runDel = () => { const r = deleteRows(api.project(), ids); put(r.project, 1, T('deleted', { ids: ids.join(', ') })); setSel({ ids: [], anchor: null }); }; if (!spiderOpt('confirmDelete', false)) runDel(); else askFirst('confirmDelete', false, api.t('ws.e4.ask_delete', { n: ids.length }), { title: tr('ws.dlg.delete_title'), confirmLabel: tr('ws.dlg.delete'), tone: 'danger', testid: 'f09-delete-rows' }).then((yes: any) => { if (yes) runDel(); }); }
    else if (ctl && (k === 'w' || k === 'W')) { e.preventDefault(); if (e.shiftKey) autofitAll(); else autofitCol(cur.c); }
    else if (ctl && (k === 'a' || k === 'A')) { e.preventDefault(); setSel({ ids: rows.filter((x: any) => x.kind === 'row').map((x: any) => x.row.id), anchor: 0 }); }
    else if (ctl && e.shiftKey && (k === 'c' || k === 'C')) { e.preventDefault(); const st = statsNow(); if (st && st.sum != null) { copyText(String(st.sum)); setMsg(T('copied_total', { v: st.sum })); } }
    else if (ctl && (k === 'c' || k === 'C') && view === 'activities') { e.preventDefault(); const ids = selIds(); bus.set('clip', copyRows(project, ids)); const tsv = rowsToTsv(project, ids, cols.map((c: any) => c.key), ctx); bus.set('clipText', tsv); copyText(tsv); setMsg(T('copied_rows', { n: ids.length })); }
    else if (ctl && (k === 'x' || k === 'X') && view === 'activities' && !ro) { e.preventDefault(); const ids = selIds(); if (!ids.length) return; const r = cutRows(project, ids); bus.set('clip', r.payload); const tsv = rowsToTsv(project, ids, cols.map((c: any) => c.key), ctx); bus.set('clipText', tsv); copyText(tsv); put(r.project, 1, T('cut_rows', { ids: ids.join(', ') })); setSel({ ids: [], anchor: null }); }
    else if (ctl && (k === 'd' || k === 'D') && !ro) { e.preventDefault(); const clip = view === 'activities' ? bus.get('clip') : null; const row = rowAt(cur.r); if (clip && row) { const r = pasteRows(project, clip, row.id, { sameLevel: true }); put(r.project, 1, T('pasted', { ids: r.ids.join(', ') })); } else fillSel(); }
    else if (ctl && (k === 'f' || k === 'F')) { e.preventDefault(); openFind('replace'); }
  };
  const onPaste: any = (e: any) => {
    if (editing || ro || inBar(e) || view === 'activities' && !rowAt(cur.r)) return;
    const text: any = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    const clip: any = bus.get('clip');
    e.preventDefault();
    if (view === 'activities' && clip && text === bus.get('clipText')) { const r = pasteRows(project, clip, rowAt(cur.r).id); put(r.project, 1, T('pasted', { ids: r.ids.join(', ') })); return; }
    const rowIds: any = rows.slice(cur.r).filter((x: any) => x.kind === 'row').map((x: any) => x.row.id), keys: any = cols.slice(cur.c).map((c: any) => c.key);
    const r: any = pasteText(view, project, rowIds, keys, text, ctx);
    if (r.filled) put(r.project, 1);
    setMsg(T('pasted_text', { n: r.filled, s: r.skipped }) + (r.errors.length ? ' · ' + r.errors[0] : ''));
  };
  const openFind: any = (mode: any, bar: any) => {
    const col: any = cols[cur.c]; if (!col) return;
    if (mode === 'replace' && view === 'activities' && !bar) { api.open('F26', { tab: 'search', field: col.key }); return; } // activities: the full search window
    if (!col.f.editable) { setMsg(T('not_editable', { f: col.f.name })); return; }
    setFind({ mode, key: col.key, find: '', replace: '', matchCase: false });
  };
  const applyFind: any = () => {
    const ids: any = rows.filter((x: any) => x.kind === 'row').map((x: any) => x.row.id);
    bulk(replaceColumn(view, project, find.key, ids, findOpts(find), ctx), T('replaced', { n: found.length }));
  };
  const copyText: any = (s: any) => { try { const r = navigator.clipboard.writeText(s); if (r && r.catch) r.catch(() => {}); } catch { /* clipboard blocked: the text stays in the message */ } };
  const ensureVisible: any = (r: any) => { const el = wrap.current; if (!el) return; const y = r * ROW_H; if (y < el.scrollTop) el.scrollTop = y; else if (y + ROW_H * 2 > el.scrollTop + el.clientHeight) el.scrollTop = y - el.clientHeight + ROW_H * 2; };
  const toggleGroup: any = (path: any) => setTbl({ collapsed: { ...(tbl.collapsed || {}), [path]: !(tbl.collapsed || {})[path] } });
  const fillSel: any = () => { const col = cols[cur.c], row = rowAt(cur.r); if (!col || !row) return; bulk(fill(view, project, selIds().filter((id: any) => id !== row.id), col.key, editText(col.f, row, project, ctx), ctx), T('filled')); };
  const statsNow: any = () => { const col = cols[cur.c]; if (!col) return null; const ids = new Set(selIds()); return stats(rows.filter((x: any) => x.kind === 'row' && ids.has(x.row.id)).map((x: any) => { const v = valueOf(col.f, x.row, col); return v instanceof Error ? null : v; })); };

  // ---- windowing: rows by scrollTop, columns by scrollLeft (frozen ones always)
  const { from: first, to: last, padTop, padBottom } = rowWindow(rows.length, ROW_H, scroll.top, scroll.h, OVER);
  const frozen: any = cols.map((c: any, i: any) => (c.f.frozen && cols.slice(0, i).every((x: any) => x.f.frozen) ? i : -1)).filter((i: any) => i >= 0);
  const xs: any = []; let acc = GUT_W; for (const c of cols) { xs.push(acc); acc += c.w; }
  const totalW: any = acc, frozenW: any = frozen.reduce((s: any, i: any) => s + cols[i].w, 0);
  const visC: any = cols.map((c: any, i: any) => frozen.includes(i) || (xs[i] + c.w >= scroll.left + GUT_W + frozenW - 200 && xs[i] <= scroll.left + scroll.w + 200));
  const firstC: any = visC.findIndex((v: any, i: any) => v && !frozen.includes(i)), lastC: any = visC.length - 1 - [...visC].reverse().findIndex((v: any) => v);
  const leftPad: any = firstC > 0 ? xs[firstC] - xs[frozen.length ? frozen.length : 0] : 0;
  const rightPad: any = lastC >= 0 && lastC < cols.length - 1 ? totalW - (xs[lastC] + cols[lastC].w) : 0;
  const shownCols: any = cols.map((c: any, i: any) => [c, i]).filter(([, i]: any) => frozen.includes(i) || (i >= firstC && i <= lastC && firstC >= 0));
  // T-03 group band above the headers: one cell per run of columns of the same field group (the frozen columns are one sticky cell); only when two or more groups are on screen
  const band: any = (() => {
    if (view === 'materialSets' || view === 'users' || new Set(cols.map((c: any) => c.f.group)).size < 2) return null;
    const out: any = [];
    for (const [c, i] of shownCols) {
      const fz: any = frozen.includes(i), last: any = out[out.length - 1];
      if (last && (fz ? last.frozen : !last.frozen && last.group === c.f.group)) { last.n++; continue; }
      out.push({ key: (fz ? 'f' : 'g') + out.length + c.f.group, group: c.f.group, frozen: fz, first: i, n: 1, lp: !fz && leftPad > 0 && !out.some((b: any) => !b.frozen),
        label: c.f.group === 'primary' ? (view === 'activities' ? T('band_activities') : T('view_' + view)) : T('g_' + c.f.group) });
    }
    return out;
  })();
  const bandH: any = band ? BAND_H : 0;
  const anaCols: any = cols.some((c: any) => c.f.group === 'reserves' || c.f.group === 'mc'), mcCols: any = cols.some((c: any) => c.f.group === 'mc' || c.f.mc);
  const st: any = statsNow(), nSel: any = selIds().length;
  const curCol: any = cols[cur.c];
  const chips: any = filter && filter.chips ? filter.chips : [];
  const groupCount: any = Object.fromEntries(GROUPS.map((g: any) => [g, fields.filter((f: any) => f.group === g).length]));
  const modAv: any = project ? modAvailability(project, ctx) : {};

  const cell: any = (x: any, ri: any, c: any, i: any) => {
    const row: any = x.row, isCur: any = cur.r === ri && cur.c === i, v: any = valueOf(c.f, row, c);
    const noMc: any = c.f.mc && riskRes && (v == null || v === ''), txt: any = noMc ? '—' : formatValue(c.f, v, fctx), err: any = v instanceof Error;
    const cls: any = [c.f.num ? 'num' : '', c.f.editable && c.exp === 'plan' && c.cmp === 'current' ? '' : 'ro', isCur ? 'cur' : '', frozen.includes(i) ? 'frz' + (i === frozen[frozen.length - 1] ? ' frzlast' : '') : ''].join(' ');
    const style: any = frozen.includes(i) ? { left: xs[i] } : undefined;
    if (editing && editing.r === ri && editing.c === i) {
      const opts: any = c.f.options;
      return (
        <td key={c.id} className={cls} style={style} role={isRowHeaderKey(c.key) ? 'rowheader' : 'gridcell'} aria-colindex={colIndex(i)}>
          {opts ? <select className="cell" autoFocus data-testid="f09-editor" aria-label={U('a2_editing', { f: label(c) })} value={editing.text} onChange={(e: any) => commitEdit(e.target.value)} onBlur={() => setEditing(null)} onKeyDown={(e: any) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); root.current.focus(); } }}>{!opts.some((o: any) => String(o.value) === editing.text) ? <option value={editing.text}>{editing.text}</option> : null}{opts.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            : <input className="cell" autoFocus data-testid="f09-editor" type={c.f.type === 'isodate' ? 'date' : 'text'} aria-label={U('a2_editing', { f: label(c) })} value={editing.text}
              onChange={(e: any) => setEditing({ ...editing, text: e.target.value })} onBlur={() => commitEdit(editing.text)}
              onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); commitEdit(editing.text, 'down'); root.current.focus(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditing(null); root.current.focus(); } else if (e.key === 'Tab') { e.preventDefault(); commitEdit(editing.text, 'right'); root.current.focus(); } }} />}
        </td>
      );
    }
    const errHere: any = cellErr && cellErr.r === ri && cellErr.c === i;
    const inDrag: any = drag && ri > drag.from && ri <= drag.to && i === cur.c;
    const crit: any = view === 'activities' && !!(cpm && cpm.critical && (cpm.critical.has ? cpm.critical.has(row.id) : cpm.critical[row.id]));
    const edt: any = !!c.f.editable && c.exp === 'plan' && c.cmp === 'current';
    return (
      <td key={c.id} className={cls + (errHere ? ' edited' : '') + (inDrag ? ' edited' : '')}
        role={isRowHeaderKey(c.key) ? 'rowheader' : 'gridcell'} aria-colindex={colIndex(i)} tabIndex={isCur ? 0 : -1} data-cur={isCur ? '1' : undefined}
        aria-label={cellName(api.t, { field: label(c), text: err ? '#ERR' : noMc ? T('not_in_mc') : txt, unit: c.f.unit, row: rowLabel(row), r: ri, n: rows.length, editable: edt, ro, critical: crit })} style={{ ...style, ...(errHere ? { outline: '2px solid var(--bad)', outlineOffset: -2 } : {}), position: isCur && !frozen.includes(i) ? 'relative' : style ? 'sticky' : undefined }}
        data-testid={'f09-cell-' + row.id + '-' + c.id} title={err ? v.message : noMc ? T('not_in_mc') : undefined}
        onMouseDown={(e: any) => clickCell(ri, i, e)} onDoubleClick={() => startEdit(ri, i)}>
        {err ? <span className="c01-msg">#ERR</span> : c.f.type === 'color' ? <span className="c01-colcell"><button type="button" className={'c01-sw' + (v ? '' : ' none')} style={v ? { background: v } : undefined} tabIndex={-1} data-testid={'f09-swatch-' + row.id + '-' + c.id} aria-label={T('colour_of', { code: c.f.name }) + ' ' + (v || T('none'))} onClick={() => { if (c.f.editable) { setCur({ r: ri, c: i }); startEdit(ri, i); } }} />{v ? <span className="c01-mono">{String(v)}</span> : <span className="c01-muted">{T('none')}</span>}{c.f.from ? <span className="c01-muted" data-testid={'f09-from-' + row.id + '-' + c.id} title={T('type_colour_ro')}>{T('from_type', { t: c.f.from(row) })}</span> : null}</span> : c.f.type === 'link' ? <LinkText T={T} v={v} /> : c.key === 'id' && x.depth ? <span style={{ paddingLeft: 0 }}>{txt}</span> : c.key === 'name' && x.depth ? <span style={{ paddingLeft: (x.depth - 1) * 12 }}>{txt}</span> : txt}
        {isCur && !ro && c.f.editable ? <span data-testid="f09-fillhandle" aria-hidden="true" title={T('drag_fill')} onMouseDown={(e: any) => startDragFill(e, ri)} style={{ position: 'absolute', right: 0, bottom: 0, width: 7, height: 7, background: 'var(--accent)', cursor: 'crosshair' }} /> : null}
      </td>
    );
  };
  const startDragFill: any = (e: any, r0: any) => {
    e.preventDefault(); e.stopPropagation();
    const el: any = wrap.current, top: any = el.getBoundingClientRect().top + 28 + bandH;
    let to: any = r0;
    const move: any = (ev: any) => { to = Math.max(r0, Math.min(rows.length - 1, Math.floor((ev.clientY - top + el.scrollTop) / ROW_H))); setDrag({ from: r0, to }); };
    const up: any = (ev: any) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setDrag(null);
      const ids: any = rows.slice(r0, to + 1).filter((x: any) => x.kind === 'row').map((x: any) => x.row.id);
      if (ids.length > 1) bulk(dragFill(view, project, ids, cols[cur.c].key, 1, ev.ctrlKey ? 'repeat' : 'increment', ctx), T('drag_filled', { n: ids.length - 1 }));
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const menuItems: any = menu ? (() => {
    const c: any = menu.c, col: any = cols[c];
    return [
      [T('m_show'), 'Ins', () => setChooser(true)], [T('m_hide'), 'Del', () => hideCol(c)], [T('m_hide_right'), '', () => hideRight(c)], null,
      [T('m_autofit'), 'Ctrl+W', () => autofitCol(c)], [T('m_autofit_all'), 'Ctrl+Shift+W', autofitAll], null,
      [T('m_props'), 'Alt+Enter', () => { const row = rowAt(cur.r); api.open(view === 'activities' ? 'F01' : 'F09', row ? { id: row.id } : {}); }, view !== 'activities'],
      [T('m_search'), 'Ctrl+F', () => openFind('replace')], [T('m_repeat'), 'F3', () => api.open('F26', { tab: 'search', repeat: true, field: col.key }), view !== 'activities'],
      [T('m_replace_col'), '', () => openFind('replace', true)], [T('m_change'), '', () => openFind('change')], null,
      [T('m_fill'), 'Ctrl+D', fillSel, ro || !col.f.editable], [T('m_propagate'), '', () => bulk(propagateDown(view, project, selIds(), col.key, ctx), T('filled')), ro || !col.f.editable], null,
      [T('m_sort_asc'), 'Alt+O', () => sortBy(col.key, 'asc', col)], [T('m_sort_desc'), '', () => sortBy(col.key, 'desc', col)],
      [T('m_then_asc'), '', () => sortBy(col.key, 'asc', col, true)], [T('m_then_desc'), '', () => sortBy(col.key, 'desc', col, true)], [T('m_sort_initial'), 'Alt+Shift+O', () => sortBy(null)],
      [T('m_filter'), 'Alt+V', () => api.open('F24', { field: col.key, value: rowAt(cur.r) ? editText(col.f, rowAt(cur.r), project, ctx) : '' })],
    ];
  })() : [];

  return (
    <div className="c01" ref={root} tabIndex={-1} onKeyDown={onKey} onContextMenu={(e: any) => { if (Date.now() - kbCtx.current < 1500) e.preventDefault(); }} onPaste={onPaste} data-testid="f09" style={{ position: 'relative', outline: 'none' }}>
      {view === 'activities' || view === 'assignments' ? <SelectorBar api={api} compact tableView={view} onTableView={(v: any) => { setView(v); setSel({ ids: [], anchor: null }); setCur({ r: 0, c: 0 }); }} onMsg={setMsg} /> : null}
      <div className="c01-tb">
        <button type="button" className="btn sm ink" data-testid="f09-chooser-open" onClick={() => setChooser(true)}>{T('select_fields')}</button>
        <button type="button" className="btn sm" onClick={autofitAll} title="Ctrl+Shift+W">{T('autofit_all')}</button>
        <span style={{ position: 'relative' }}><button type="button" className="btn sm" disabled={ro} data-testid="f09-fill" onClick={() => setFillMenu(!fillMenu)}>{T('fill')} ▾</button>
          {fillMenu ? <div className="c01-menu" style={{ top: 30, left: 0 }} onMouseLeave={() => setFillMenu(false)}>
            <button type="button" onClick={() => { setFillMenu(false); fillSel(); }}>{T('m_fill')}<kbd>Ctrl+D</kbd></button>
            <button type="button" onClick={() => { setFillMenu(false); bulk(propagateDown(view, project, selIds(), curCol.key, ctx), T('filled')); }}>{T('m_propagate')}</button>
            <button type="button" data-testid="f09-distribute" onClick={async () => { setFillMenu(false); const tot = await promptDialog({ title: tr('ws.dlg.distribute_title'), message: T('distribute_prompt'), defaultValue: st && st.sum != null ? String(st.sum) : '', confirmLabel: tr('ws.dlg.confirm'), testid: 'f09-distribute' }); if (tot != null) bulk(distribute(view, project, selIds(), curCol.key, tot, ctx), T('filled')); }}>{T('m_distribute')}<kbd>Alt+D</kbd></button>
            <button type="button" onClick={() => { setFillMenu(false); bulk(dragFill(view, project, selIds(), curCol.key, 1, 'increment', ctx), T('filled')); }}>{T('m_series')}</button>
          </div> : null}</span>
        <button type="button" className="btn sm" onClick={() => openFind('replace')}>{T('search')}</button>
        <button type="button" className="btn sm" onClick={() => api.open('F24', {})}>{T('filter')}</button>
        <label className="c01-check" title={T('structure_tip')}><input type="checkbox" data-testid="f09-wbs" checked={tbl.structure === 'wbs'} onChange={(e: any) => setTbl({ structure: e.target.checked ? 'wbs' : 'none' })} />WBS</label>
        <span className="grow" />
        {anaCols ? <span className="c01-chip" style={{ borderStyle: 'dashed' }} data-testid="f09-ro-cols">{T('ro_cols')}</span> : null}
        {mcCols && riskRes && riskRes.iterations ? <span className="c01-chip ok" data-testid="f09-mc-run">{T('mc_run', { n: Number(riskRes.iterations).toLocaleString('en-GB') })}</span> : null}
        {draft ? <span className="c01-chip warn" role="status" data-testid="f09-pending">{T('pending', { n: draft.n })}</span> : null}
        <button type="button" className="btn sm" disabled={!draft} data-testid="f09-revert" onClick={() => { setDraft(null); setCellErr(null); setMsg(T('reverted')); }}>{T('revert')}</button>
        <button type="button" className="btn sm primary" disabled={ro || !draft || stale} aria-describedby={ro ? 'f09-apply-ro' : undefined} data-testid="f09-apply" onClick={applyDraft}>{T('apply')}</button>
        {ro ? <span id="f09-apply-ro" className="c01-muted" data-testid="f09-apply-ro">{T('viewer')}</span> : null}
      </div>
      <div className="c01-body">
        <div className="c01-cat" data-testid="f09-cat" role="navigation" aria-label={T('cat_label')}>
          {CATALOGUE.map((g: any) => { const open = !!(catOpen as any)[g.id]; return (
            <div key={g.id} className="c01-catg">
              <button type="button" className="c01-cath" aria-expanded={open} data-testid={'f09-cat-' + g.id} onClick={() => setCatOpen({ ...catOpen, [g.id]: !open } as any)}><span aria-hidden="true">{open ? '▾' : '▸'}</span><b>{T('grp_' + g.id)}</b><span className="n">{g.views.length}</span></button>
              {open ? g.views.map((v: any) => { const lk = locked(v.id), on = v.id === view; return (
                <button key={v.id} type="button" className={'c01-catv' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} aria-disabled={lk || undefined} data-testid={'f09-view-' + v.id} data-state={v.state}
                  aria-label={T('view_' + v.id) + ', ' + T('state_' + v.state)} onClick={() => { if (lk) { setMsg(T('pro_only')); return; } setView(v.id); setSel({ ids: [], anchor: null }); setCur({ r: 0, c: 0 }); setEditing(null); setPop(null); setCellErr(null); setCpick(null); }}>
                  <span className={'c01-dot ' + v.state} aria-hidden="true" />
                  <span className="c01-catn"><b>{T('view_' + v.id)}</b>{lk ? <span className="c01-mono">{T('pro_edition')}</span> : <span className="c01-mono">{catTag(v)}{v.state === 'none' ? '' : ' · ' + counts[v.id]}</span>}</span>
                  {lk ? <svg className="c01-lock" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" /></svg> : !OLD_VIEWS.includes(v.id) && v.id !== 'materialSets' && v.id !== 'users' && v.id !== 'project' ? <span className="c01-new">{T('new_chip')}</span> : null}
                </button>); }) : null}
            </div>); })}
          <div className="c01-legend" data-testid="f09-legend"><span><i className="c01-dot model" aria-hidden="true" />{T('state_model')}</span><span><i className="c01-dot raw" aria-hidden="true" />{T('state_raw')}</span><span><i className="c01-dot none" aria-hidden="true" />{T('state_none')}</span></div>
        </div>
        <div className="c01-main">
      {(() => { const d = viewDef(view); if (!d) return null; const rawish = d.state !== 'model';
        const mode: any = ctx.rawEdit || 'ro', can: any = d.state === 'raw' ? rawEditable(view, mode, project, d.key) : null, doc: any = rawish ? rawDoc(view) : null, rd: any = doc ? [doc.cols.join(', '), ...doc.cont.map((c: any) => c.table + ': ' + c.cols.join(', '))].join(' · ') : '';
        const setRawEdit: any = (v: any) => { const ext = { ...(api.ext('F09') || {}) }; if (v === 'ro') delete ext.rawEdit; else ext.rawEdit = v; const r = api.setExt('F09', Object.keys(ext).length ? ext : null, T('rawedit_label')); if (r && r.ok === false) setMsg(r.error || ''); };
        return (<>
        <div className="c01-vh" data-testid="f09-vhead">
          <b>{T('view_' + view)}</b>
          {!OLD_VIEWS.includes(view) && view !== 'materialSets' && view !== 'users' && view !== 'project' ? <span className="c01-chip ok">{T('new_chip')}</span> : null}
          {rawish ? <span className="c01-chip" style={{ borderStyle: 'dashed' }} data-testid="f09-state-chip">{T(d.state === 'raw' ? (can.ok ? 'chip_raw_edit' : 'chip_raw') : 'chip_none')}</span> : null}
          <span className="c01-muted">{T(view === 'teams' ? 'vnote_teams' : d.state === 'raw' ? 'vnote_raw' : d.state === 'none' ? 'vnote_none' : 'vnote_model', { t: d.table })}</span>
          {d.state === 'raw' ? <span className="c01-rawnote" data-testid="f09-raw-note">{T(can.ok ? 'raw_note_edit' : 'raw_note')}{can.ok ? null : <><button type="button" className="btn sm primary" disabled data-testid="f09-apply-off" style={{ alignSelf: 'flex-start' }}>{T('apply')}</button><span className="c01-muted" data-testid="f09-apply-why">{T('apply_why')}</span></>}</span> : null}
        </div>
        {rawish ? (
          <div className="c01-vh" data-testid="f09-rawbar">
            <span className="c01-muted" data-testid="f09-raw-doc">{T('raw_doc_' + doc.src, { cols: rd })}</span>
            {d.state === 'raw' ? (<>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><label className="c01-muted" htmlFor={descId + '-rawedit'}>{T('rawedit_label')}</label>
              <select id={descId + '-rawedit'} className="c01-in" style={{ width: 'auto' }} data-testid="f09-rawedit" value={mode} disabled={ro || !!draft} aria-describedby={descId + '-rawhelp'} onChange={(e: any) => setRawEdit(e.target.value)}>
                {RAW_EDIT.map((v: any) => <option key={v} value={v}>{T('rawedit_' + v)}</option>)}
              </select></span>
              <span className="c01-muted" id={descId + '-rawhelp'} data-testid="f09-rawedit-help">{T(draft ? 'rawedit_pending' : 'rawedit_help')}</span>
              {mode !== 'ro' && !can.ok ? <span className="c01-rawnote" role="status" data-testid="f09-raw-why">{T(can.why)}</span> : null}
            </>) : null}
          </div>) : null}
        </>); })()}
      {view === 'materialSets' || view === 'users' ? (() => {
        const mats: any = ((project && project.ext && project.ext.F59 && project.ext.F59.materials) || []), ids: any = selIds(), why: any = !mats.length ? T('sets_no_materials') : ids.length !== 1 ? T('sets_select_first') : '';
        const openPop: any = () => { const set = project.ext.F59.sets.find((x: any) => x.id === ids[0]); if (!set) return; setPop({ id: set.id, code: set.code, err: '', items: (set.members || []).map((m: any) => ({ mat: m, qty: set.qty && Number.isFinite(Number(set.qty[m])) ? set.qty[m] : 1 })) }); };
        const TABS: any = ['materialSets', 'users'], goTab: any = (v: any) => { setView(v); setSel({ ids: [], anchor: null }); setCur({ r: 0, c: 0 }); setEditing(null); setPop(null); setTimeout(() => { const b = document.querySelector('[data-testid="f09-tab-' + v + '"]'); if (b) (b as any).focus(); }, 0); };
        return (<><div className="c01-tb" data-testid="f09-sets-tabs">
          <span className="c01-seg" role="tablist" aria-label={tr('ws.a11y.sections')} onKeyDown={(e: any) => { const i = TABS.indexOf(view), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null; if (n == null) return; e.preventDefault(); goTab((TABS as any)[(n + TABS.length) % TABS.length]); }}>{TABS.map((v: any) => <button key={v} type="button" role="tab" aria-selected={v === view} tabIndex={v === view ? 0 : -1} className={v === view ? 'on' : ''} data-testid={'f09-tab-' + v} onClick={() => goTab(v)}>{T('view_' + v)}</button>)}</span>
          <span className="c01-chip ok">{T('new_chip')}</span>
          <span className="grow" />
          {view === 'materialSets' ? <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}><button type="button" className="btn sm" data-testid="f09-edit-contents" disabled={!!why || ro} title={why} aria-describedby={why ? descId + '-why' : undefined} onClick={openPop}>{T('edit_contents')}</button>{why ? <span className="c01-muted" id={descId + '-why'} data-testid="f09-edit-why" style={{ fontSize: 11 }}>{why}</span> : null}</span> : null}
        </div>{view === 'users' && (ro || !canEditUsers(project, ctx.by)) ? <div className="c01-state" role="status" data-testid="f09-users-ro" style={{ margin: '6px 8px', padding: '8px 12px', display: 'block' }}><b>{T('view_users')}</b> {T('users_ro')}</div> : null}</>);
      })() : null}
      {find ? (() => {
        const ff: any = fields.find((f: any) => f.key === find.key), change: any = find.mode === 'change', set: any = (patch: any) => setFind({ ...find, ...patch }), close: any = () => { setFind(null); root.current && root.current.focus(); };
        const keys: any = (e: any) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Enter' && found.length && !ro) { e.preventDefault(); applyFind(); } };
        return (
          <div className="c01-tb" data-testid="f09-find" role="search">
            <b>{T(change ? 'change_in' : 'find_in', { f: ff ? ff.name : find.key })}</b>
            <input className="c01-in" style={{ width: 150 }} autoFocus data-testid="f09-find-from" aria-label={T(change ? 'value_from' : 'find_text')} placeholder={T(change ? 'value_from' : 'find_text')} value={find.find} onChange={(e: any) => set({ find: e.target.value })} onKeyDown={keys} />
            <input className="c01-in" style={{ width: 150 }} data-testid="f09-find-to" aria-label={T(change ? 'value_to' : 'replace_with')} placeholder={T(change ? 'value_to' : 'replace_with')} value={find.replace} disabled={ro} onChange={(e: any) => set({ replace: e.target.value })} onKeyDown={keys} />
            {change ? null : <label className="c01-check"><input type="checkbox" data-testid="f09-find-case" checked={find.matchCase} onChange={(e: any) => set({ matchCase: e.target.checked })} />{T('match_case')}</label>}
            <span className="c01-chip" data-testid="f09-find-count">{T('n_cells', { n: found.length })}</span>
            <button type="button" className="btn sm primary" disabled={ro || !found.length} data-testid="f09-find-go" onClick={applyFind}>{T(change ? 'change_all' : 'replace_all')}</button>
            <button type="button" className="btn sm" aria-label={T('close')} data-testid="f09-find-close" onClick={close}>×</button>
          </div>);
      })() : null}
      {stale ? <div className="c01-banner bad" style={{ margin: 8 }}>{T('stale')}</div> : null}
      {loading ? <div className="c01-tw" ref={wrap} data-testid="f09-scroll"><div className="c01-state" role="status" aria-busy="true" data-testid="f09-loading" style={{ display: 'block', padding: 16 }}>
        <div>{T('loading', { v: T('view_' + view), a: 1, b: LOAD_ROWS, n: (counts[view] || 0).toLocaleString('en-GB') })}</div>
        <div className="c01-skel" aria-hidden="true"><i /><i style={{ width: '80%' }} /><i style={{ width: '94%' }} /><i className="p"><b style={{ width: Math.max(2, Math.round(100 * LOAD_ROWS / counts[view])) + '%' }} /></i></div>
      </div></div> : view !== 'materialSets' && !rows.length && (viewDef(view) || {}).state !== 'model' && !counts[view] ? <div className="c01-tw" ref={wrap} data-testid="f09-scroll"><div className="c01-state" role="status" data-testid="f09-empty" style={{ textAlign: 'center', padding: 24, display: 'block' }}>
        <b>{T((viewDef(view) || {}).state === 'none' ? 'empty_none' : 'empty_t', { v: T('view_' + view) })}</b>
        <div className="c01-muted" style={{ margin: '4px 0 0' }}>{T((viewDef(view) || {}).state === 'none' ? 'empty_none_sub' : 'empty_sub')}</div>
      </div></div> : <div className="c01-tw" ref={wrap} data-testid="f09-scroll">
        <span id={descId} hidden>{U('a2_grid_desc')}</span>
        <table className="c01-gt" style={{ width: totalW }} role="grid" aria-label={T('view_' + view)} aria-describedby={descId} aria-rowcount={rowCount(rows.length)} aria-colcount={colCount(cols.length)} aria-multiselectable="true" aria-busy={ctx.dragPending ? 'true' : undefined} data-testid="f09-grid">
          <colgroup><col style={{ width: GUT_W }} />{shownCols.map(([c, i]: any, k: any) => (k === frozen.length && leftPad > 0 ? [<col key="lp" style={{ width: leftPad }} />, <col key={c.id} style={{ width: c.w }} />] : <col key={c.id} style={{ width: c.w }} />))}{rightPad > 0 ? <col style={{ width: rightPad }} /> : null}</colgroup>
          <thead>{band ? <tr data-testid="f09-band" aria-hidden="true">
            <th className="gut" style={{ left: 0, height: BAND_H }} />
            {band.map((b: any, k: any) => [b.lp ? <th key={'lp' + k} style={{ height: BAND_H }} /> : null, <th key={b.key} colSpan={b.n} data-testid={'f09-band-' + b.group} className={b.frozen ? 'frz frzlast' : ''} style={{ height: BAND_H, textAlign: 'center', borderLeft: '1px solid var(--line-2)', ...(b.frozen ? { left: xs[b.first], position: 'sticky' } : {}) }}>{b.label}</th>])}
            {rightPad > 0 ? <th style={{ height: BAND_H }} /> : null}
          </tr> : null}<tr role="row" aria-rowindex={1}>
            <th className="gut" style={{ left: 0, top: bandH }} role="columnheader" aria-colindex={1} aria-label={U('a2_rownum_h')}>#</th>
            {shownCols.map(([c, i]: any, k: any) => [k === frozen.length && leftPad > 0 ? <th key="lp" aria-hidden="true" /> : null,
              <th key={c.id} role="columnheader" aria-colindex={colIndex(i)} aria-sort={ariaSort((sorts.find((x: any) => x.key === c.key) || {}).dir)} tabIndex={rows.length === 0 && i === 0 ? 0 : -1}
                aria-label={headerName(api.t, { name: label(c), c: i, cols: cols.length, dir: (sorts.find((x: any) => x.key === c.key) || {}).dir })} className={frozen.includes(i) ? 'frz' + (i === frozen[frozen.length - 1] ? ' frzlast' : '') : ''} style={frozen.includes(i) ? { left: xs[i], position: 'sticky', top: bandH } : { position: 'sticky', top: bandH }} data-testid={'f09-h-' + c.id}
                onContextMenu={(e: any) => { e.preventDefault(); setMenu({ c: i, x: Math.min(e.clientX - root.current.getBoundingClientRect().left, root.current.clientWidth - 250), y: 64 }); }}>
                <div className="h" onClick={(e: any) => { setCur({ r: cur.r, c: i }); setMenu(menu && menu.c === i ? null : { c: i, x: Math.min(e.clientX - root.current.getBoundingClientRect().left, root.current.clientWidth - 250), y: 64 }); }} title={c.f.name + ' · ' + c.f.alt}>
                  {label(c)}{c.f.unit ? <span style={{ textTransform: 'none' }}> {c.f.unit}</span> : null}{c.f.unitCost ? <span className="c01-chip" data-testid={'f09-uc-' + c.id} data-uc={c.f.unitCost} title={T('uc_' + c.f.unitCost)} aria-label={T('uc_' + c.f.unitCost)} style={{ marginLeft: 4, fontSize: 9, textTransform: 'none' }}>{T('uc_' + c.f.unitCost + '_mark')}</span> : null}{sorts.some((x: any) => x.key === c.key) ? (sorts.find((x: any) => x.key === c.key).dir === 'desc' ? ' ▼' : ' ▲') + (sorts.length > 1 ? sorts.findIndex((x: any) => x.key === c.key) + 1 : '') : ''}<span aria-hidden="true" style={{ marginLeft: 'auto' }}>▾</span></div>
                <span className="rz" onPointerDown={(e: any) => resizeDown(i, e)} onDoubleClick={() => autofitCol(i)} />
              </th>])}
            {rightPad > 0 ? <th aria-hidden="true" /> : null}
          </tr></thead>
          <tbody>
            {rows.length === 0 ? <tr role="row" aria-rowindex={2}><td role="gridcell" aria-colindex={1} colSpan={shownCols.length + 3} className="c01-muted" data-testid="f09-empty" style={{ padding: 12 }}>{U('a2_empty_view', { v: T('view_' + view).toLowerCase() })}</td></tr> : null}
            {padTop > 0 ? <tr aria-hidden="true" style={{ height: padTop }}><td colSpan={shownCols.length + 3} style={{ padding: 0, border: 0 }} /></tr> : null}
            {rows.slice(first, last).map((x: any, k: any) => {
              const ri: any = first + k;
              if (x.kind === 'group') {
                const actById: any = new Map((project.activities || []).map((a: any) => [a.id, a]));
                const grpActs: any = view === 'activities' && Array.isArray(x.activityIds) ? x.activityIds.map((id: any) => actById.get(id)).filter(Boolean) : [];
                const roll: any = grpActs.length ? computeWbsRollup(project, grpActs, cpm, { startISO: day0 }) : null;
                const grpCell: any = (c: any, i: any) => {
                  const key: any = c.f.key;
                  const frz: any = frozen.includes(i);
                  const sty: any = frz ? { left: xs[i], position: 'sticky' } : undefined;
                  const cls: any = (frz ? 'frz' + (i === frozen[frozen.length - 1] ? ' frzlast' : '') : '') + (c.f.num ? ' num' : '');
                  if (key === 'name' || (i === 0 && !cols.some((col: any) => col.f.key === 'name'))) {
                    return (
                      <td key={c.id} className={cls} role="gridcell" aria-colindex={colIndex(i)} tabIndex={cur.r === ri ? 0 : -1} data-cur={cur.r === ri ? '1' : undefined}
                        aria-label={U('a2_group', { name: x.name, n: x.count, state: x.closed ? U('a2_closed') : U('a2_open') })} style={{ ...sty, paddingLeft: 8 + x.depth * 14, cursor: 'pointer', fontWeight: 600 }} onMouseDown={() => { setCur({ r: ri, c: cur.c }); toggleGroup(x.path); }}>
                        <span style={{ display: 'flex', alignItems: 'baseline', gap: 4, minWidth: 0 }}>
                          <span title={x.name} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.closed ? '+ ' : '− '}{x.name}</span>
                          <span className="c01-muted" style={{ flexShrink: 0, fontWeight: 400 }}>· {T('n_rows', { n: x.count })}</span>
                        </span>
                      </td>
                    );
                  }
                  let txt: any = '';
                  if (roll) {
                    if (key === 'dur') txt = roll.duration != null ? `${roll.duration}` : '';
                    else if (key === 'start') txt = roll.startDay != null && fctx.fmtDay ? fctx.fmtDay(roll.startDay) : roll.startISO;
                    else if (key === 'finish') txt = roll.finishDay != null && fctx.fmtDay ? fctx.fmtDay(Math.max(roll.startDay || 0, roll.finishDay - 1)) : roll.finishISO;
                    else if (key === 'pct') txt = `${roll.pctComplete}%`;
                    else if (key === 'cost' || key === 'costTotal' || key === 'bac') txt = (fctx.currency || '$') + Math.round(roll.totalCost).toLocaleString('en-GB');
                    else if (key === 'tf' || key === 'tfD') txt = roll.minTotalFloat != null ? `${roll.minTotalFloat}` : '';
                  }
                  return <td key={c.id} className={cls} style={sty} role="gridcell" aria-colindex={colIndex(i)} data-rollup-col={key}>{txt}</td>;
                };
                return (
                  <tr key={'g' + x.path} className="grp" role="row" aria-rowindex={rowIndex(ri)} aria-expanded={!x.closed} data-testid={'f09-group-' + x.path}>
                    <td className="gut" role="gridcell" aria-colindex={1} aria-label={U('a2_rownum', { n: x.n })} onMouseDown={() => { setCur({ r: ri, c: cur.c }); toggleGroup(x.path); }}>{x.n}</td>
                    {shownCols.map(([c, i]: any, kk: any) => [kk === frozen.length && leftPad > 0 ? <td key="lp" aria-hidden="true" /> : null, grpCell(c, i)])}
                    {rightPad > 0 ? <td aria-hidden="true" /> : null}
                  </tr>
                );
              }
              return (
                <tr key={x.row.id} className={sel.ids.includes(x.row.id) ? 'sel' : ''} role="row" aria-rowindex={rowIndex(ri)} aria-selected={sel.ids.includes(x.row.id)} data-testid={'f09-row-' + x.row.id}>
                  <td className="gut" role="gridcell" aria-colindex={1} aria-label={U('a2_rownum', { n: x.n })} onMouseDown={(e: any) => { setCur({ r: ri, c: cur.c }); clickRow(ri, e); root.current.focus(); }}>{x.n}</td>
                  {shownCols.map(([c, i]: any, kk: any) => [kk === frozen.length && leftPad > 0 ? <td key="lp" aria-hidden="true" /> : null, cell(x, ri, c, i)])}
                  {rightPad > 0 ? <td aria-hidden="true" /> : null}
                </tr>);
            })}
            {padBottom > 0 ? <tr aria-hidden="true" style={{ height: padBottom }}><td colSpan={shownCols.length + 3} style={{ padding: 0, border: 0 }} /></tr> : null}
          </tbody>
        </table>
        {cpick ? <ColorPop T={T} pick={cpick} setPick={setCpick} typeBtn={!!cols[cpick.c] && cols[cpick.c].f.key === 'color'} code={String((rowAt(cpick.r) || {}).id || '')} onCommit={commitColor} style={{ top: 28 + bandH + (cpick.r + 1) * ROW_H + 4, left: Math.max(GUT_W, Math.min(xs[cpick.c] || GUT_W, totalW - 260, scroll.left + (scroll.w || totalW) - 262)) }} /> : null}
        {cellErr ? <div className="c01-cellerr" data-testid="f09-cellerr" role="alert" style={{ top: 28 + bandH + (cellErr.r + 1) * ROW_H + 2, left: Math.min(xs[cellErr.c] || GUT_W, totalW - 300, scroll.left + (scroll.w || totalW) - 302) }}>{cellErr.msg} <span className="c01-kbd" style={{ background: 'transparent', color: 'inherit' }}>Esc</span></div> : null}
      </div>}
      <div className="c01-sb" data-testid="f09-status">
        {view === 'materialSets' || view === 'users' ? <span data-testid="f09-viewline">{T('view_' + view)} · {T('n_rows', { n: rows.length })}{draft ? ' · ' + T('pending', { n: draft.n }) : ''}</span> : null}
        {view === 'materialSets' || view === 'users' ? null : <span data-testid="f09-sb-view"><b>{T('view_' + view)}</b> · {T('n_rows', { n: rows.length })} · {T('sb_shown', { n: Math.min(rows.length, Math.max(1, Math.floor(scroll.h / ROW_H) - 1)) })}</span>}
        {view === 'activities' ? <span data-testid="f09-actshown">{T('acts_shown', { a: rows.filter((x: any) => x.kind === 'row').length, n: (project.activities || []).length })}</span> : null}
        {rows.length ? <span data-testid="f09-rowof">{U('a2_status_row', { r: Math.min(cur.r, rows.length - 1) + 1, n: rows.length })}</span> : null}
        <span className="c01-chip ink" data-testid="f09-selcount">{nSel > 1 ? T('n_selected', { n: nSel }) : U('a2_sel_cell')}</span>
        {st && st.numeric ? <span data-testid="f09-stats">Σ {curCol ? label(curCol) : ''} {st.sum} · {T('min')} {st.min} · {T('max')} {st.max} · {T('avg')} {st.avg}</span> : <span>{T('non_numeric')}</span>}
        {st && st.sum != null ? <span>{T('copy_total_hint', { v: st.sum })}</span> : null}
        {cols.some((c: any) => c.f.type === 'color' || c.f.type === 'link') ? <span data-testid="f09-cl-note">{cols.some((c: any) => c.f.type === 'color') ? T('colour_note') : ''}{cols.some((c: any) => c.f.type === 'color') && cols.some((c: any) => c.f.type === 'link') ? ' · ' : ''}{cols.some((c: any) => c.f.type === 'link') ? T('link_note') : ''}</span> : null}
        {filterIds && view === 'activities' ? <span data-testid="f09-shown">{T('shown_of', { a: filterIds.size, n: project.activities.length })}</span> : null}
        {draft ? <span data-testid="f09-edited">{T('edited_cells', { n: draft.n })}</span> : null}
        {anaCols ? <span data-testid="f09-ana-note">{T('analysis_note')}{mcCols ? ' · ' + T('mc_note') : ''}</span> : null}
        {chips.map((ch: any) => <span key={ch.id} className="c01-chip ink" data-testid={'f09-chip-' + ch.id}>{ch.label}<button type="button" aria-label={T('clear')} onClick={() => setFilter(null)}>×</button></span>)}
        {sorts.length ? <span className="c01-chip">{T('sorted', { f: sorts.map((x: any) => (fields.find((f: any) => f.key === x.key) || {}).name || x.key).join(', ') })}<button type="button" aria-label={T('clear')} data-testid="f09-sort-clear" onClick={() => setSort(null)}>×</button></span> : null}
        <span style={{ marginLeft: 'auto' }} className="c01-muted" data-testid="f09-keyhint">{U('a2_hint')}</span>
        <span>{T('windowed', { a: rows.length ? first + 1 : 0, b: Math.min(last, rows.length), n: rows.length, c: cols.length })}</span>
        {frozen.length ? <span data-testid="f09-sb-frozen">{T('sb_frozen', { f: label(cols[frozen[0]]) })}</span> : null}
        <span data-testid="f09-sb-project">{T('sb_project', { p: project.name || '' })}</span>
        {msg ? <span className="c01-chip" role="status" data-testid="f09-msg">{msg}</span> : null}
      </div>
        </div>
      </div>
      {menu ? <div className="c01-menu" style={{ left: Math.max(4, menu.x), top: menu.y }} data-testid="f09-menu" onKeyDown={menuKey} onMouseLeave={() => setMenu(null)}>
        {menuItems.map((m: any, i: any) => (m ? <button key={i} type="button" disabled={!!m[3]} onClick={() => { setMenu(null); m[2](); }}>{m[0]}{m[1] ? <kbd>{m[1]}</kbd> : null}</button> : <hr key={i} />))}
      </div> : null}
      {view === 'materialSets' && project && !rows.length ? <div className="c01-state" data-testid="f09-sets-empty" style={{ position: 'absolute', left: 215, right: 0, top: 215, width: 280, margin: '0 auto', textAlign: 'center', padding: 16 }}>
        <b>{T('sets_empty')}</b><div className="c01-muted" style={{ margin: '4px 0 10px' }}>{T('sets_empty_sub', { p: project.name || '', n: ((project.ext && project.ext.F59 && project.ext.F59.materials) || []).length })}</div>
        <button type="button" className="btn sm primary" data-testid="f09-add-set" disabled={ro} onClick={() => { const r = addSetRow(project); if (r.error) setMsg(r.error); else put(r.project, 1, T('set_added', { code: r.id })); }}>{T('add_set')}</button>
      </div> : null}
      {pop ? <ContentsPop T={T} pop={pop} setPop={setPop} materials={project.ext.F59.materials} onDone={() => { const r = setSetContents(project, pop.id, pop.items); if (r.error) setPop({ ...pop, err: r.error }); else { put(r.project, 1, T('contents_set', { code: pop.code })); setPop(null); } }} /> : null}
      {chooser ? <Chooser T={T} view={view} viewName={T('view_' + view)} noRate={!hasDiscountRate(project)} mcRunning={!!(api.app && api.app.state && api.app.state.an && api.app.state.an.risk && api.app.state.an.risk.running)} openMc={() => api.open('F66', { tab: 'setup' })} fields={fields} tbl={tbl} setTbl={setTbl} groupCount={groupCount} modAv={modAv} hasRun={!!riskRes} riskVals={riskModifierValues(riskRes)} onClose={() => setChooser(false)} project={project} /> : null}
    </div>
  );
}

const PALETTE: any = ['#1E88E5', '#43A047', '#F4511E', '#8E24AA', '#FDD835', '#00ACC1', '#6D4C41', '#546E7A', '#E53935', '#7CB342', '#FB8C00', '#3949AB', '#D81B60', '#00897B', '#9E9E9E', '#212121']; // ASSUMED: the 16 colours of the T-04 mock; Spider's own palette is not documented
/** T-04 link cell: http, https and mailto open with Ctrl+Click in a new tab (a plain click only selects, so editing stays possible); any other scheme stays text with a "not a link" chip. */
function LinkText({ T, v }: any) {
  const l: any = linkOf(v);
  if (l.kind === 'none') return null;
  if (l.kind === 'path') return <span className="c01-mono" data-testid="f09-path">{l.text}</span>;
  if (l.kind === 'unsafe') return <span><span className="c01-mono">{l.text}</span> <span className="c01-chip bad" data-testid="f09-notlink">{T('not_a_link')}</span></span>;
  return <a href={l.href} target="_blank" rel="noopener noreferrer" tabIndex={-1} className="c01-link" data-testid="f09-link" title={T('link_hint')} onClick={(e: any) => { if (!(e.ctrlKey || e.metaKey)) e.preventDefault(); }}>{l.text}<span aria-hidden="true"> ↗</span></a>;
}
// T-04 colour picker: 16 swatches, a hex box (3 or 6 digits) and, on the activity Colour column, "Use type colour". A swatch or Enter commits one draft edit; Esc closes.
function ColorPop({ T, pick, setPick, typeBtn, code, onCommit, style }: any) {
  const cur: any = normColor(pick.text);
  return (
    <div className="c01-menu c01-colpop" style={style} role="dialog" aria-label={T('colour_of', { code })} data-testid="f09-colpop" onKeyDown={(e: any) => { if (e.key === 'Escape') { e.stopPropagation(); setPick(null); } }}>
      <div className="c01-lbl">{T('colour_of', { code })}</div>
      <div className="c01-pal">{PALETTE.map((h: any) => <button key={h} type="button" className={'c01-sw' + (cur === h ? ' on' : '')} style={{ background: h }} aria-label={h} aria-pressed={cur === h} data-testid={'f09-pal-' + h.slice(1)} onClick={() => onCommit(h)} />)}</div>
      <div className="c01-hexrow"><div className="c01-lbl">{T('hex')}</div>
      <input className={'c01-in c01-mono' + (pick.err ? ' bad' : '')} autoFocus aria-label={T('hex')} aria-invalid={!!pick.err} data-testid="f09-pal-hex" value={pick.text} onChange={(e: any) => setPick({ ...pick, text: e.target.value, err: '' })}
        onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); onCommit(pick.text); } }} /></div>
      {pick.err ? <div className="c01-cellerr" role="alert" data-testid="f09-pal-err" style={{ position: 'static', marginTop: 6, background: 'transparent', color: 'var(--bad-ink)', boxShadow: 'none', padding: 0 }}>{pick.err}</div> : null}
      {typeBtn ? <button type="button" className="btn sm" style={{ width: 'auto', marginTop: 8 }} data-testid="f09-pal-type" onClick={() => onCommit('')}>{T('use_type_colour')}</button> : null}
    </div>
  );
}

// T-02 Edit contents: material and quantity per unit of one set; edits stay in the popover until Done, then become one draft edit (Apply & re-solve commits it).
function ContentsPop({ T, pop, setPop, materials, onDone }: any) {
  const name: any = (id: any) => (materials.find((m: any) => m.id === id) || {}).name || id, free: any = materials.filter((m: any) => !pop.items.some((i: any) => i.mat === m.id));
  const set: any = (items: any) => setPop({ ...pop, items, err: '' });
  return (
    <div className="c01-menu" style={{ left: 265, top: 215, width: 300, padding: 10 }} role="dialog" aria-label={T('contents_of', { code: pop.code })} data-testid="f09-contents" onKeyDown={(e: any) => { if (e.key === 'Escape') { e.stopPropagation(); setPop(null); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); onDone(); } }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}><b style={{ flex: 1 }}>{T('contents_of', { code: pop.code })}</b><button type="button" aria-label={T('close')} style={{ width: 'auto' }} onClick={() => setPop(null)}>×</button></div>
      <table className="c01-tbl" style={{ width: '100%' }}><thead><tr><th>{T('col_material')}</th><th style={{ textAlign: 'right' }}>{T('per_unit')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{pop.items.map((it: any, i: any) => <tr key={it.mat}><td>{name(it.mat)}</td>
          <td><input className="c01-in num" type="number" min="0" step="any" aria-label={name(it.mat) + ' ' + T('per_unit')} data-testid={'f09-contents-qty-' + it.mat} value={it.qty} onChange={(e: any) => set(pop.items.map((x: any, j: any) => (j === i ? { ...x, qty: e.target.value } : x)))} /></td>
          <td><button type="button" aria-label={T('remove_row', { name: name(it.mat) })} data-testid={'f09-contents-del-' + it.mat} style={{ width: 'auto' }} onClick={() => set(pop.items.filter((_: any, j: any) => j !== i))}>×</button></td></tr>)}</tbody></table>
      {pop.err ? <div className="c01-cellerr" role="alert" data-testid="f09-contents-err" style={{ position: 'static', margin: '6px 0' }}>{pop.err}</div> : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <select className="c01-in" aria-label={T('add_material')} data-testid="f09-contents-add" value="" disabled={!free.length} onChange={(e: any) => { if (e.target.value) set([...pop.items, { mat: e.target.value, qty: 1 }]); }}>
          <option value="">{T('add_material')}</option>{free.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <button type="button" className="btn sm primary" data-testid="f09-contents-done" style={{ width: 'auto' }} onClick={onDone}>{T('done')}</button>
      </div>
    </div>
  );
}

// The Select fields dialog: groups (with counts; empty ones dimmed with the reason), the fields of the group (show / hide), the shown columns in
// order (up / down, width) and the modifier picker of the focused column (expenditure, comparison, risk; unavailable ones disabled with the reason).
const NEW_GROUPS: any = ['reserves', 'mc', 'investment']; // T-03: the groups the mock marks NEW
function Chooser({ T, view, viewName, fields, tbl, setTbl, groupCount, modAv, hasRun, riskVals, noRate, mcRunning, openMc, onClose: onOk }: any) {
  const snap: any = useRef({ cols: tbl.cols, altNames: tbl.altNames, invest: tbl.invest }); // Cancel puts back what the dialog opened with; OK keeps the live edits
  const onClose: any = () => { setTbl(snap.current); onOk(); };
  const [group, setGroup] = useState('primary');
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(tbl.cols.length ? 0 : -1);
  const shown: any = new Set(tbl.cols.map((c: any) => parseCol(c.id).key));
  const list: any = fields.filter((f: any) => (q ? (f.name + ' ' + f.alt).toLowerCase().includes(q.toLowerCase()) : f.group === group));
  const toggle: any = (f: any) => setTbl({ cols: shown.has(f.key) ? tbl.cols.filter((c: any) => parseCol(c.id).key !== f.key) : [...tbl.cols, { id: f.key }] });
  const move: any = (i: any, d: any) => { const c = tbl.cols.slice(), j = i + d; if (j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; setTbl({ cols: c }); setFocus(j); };
  const fc: any = focus >= 0 ? tbl.cols[focus] : null, fm: any = fc ? parseCol(fc.id) : null, ff: any = fm ? fields.find((f: any) => f.key === fm.key) : null;
  const setMod: any = (patch: any) => { const m = { ...fm, ...patch }; setTbl({ cols: tbl.cols.map((c: any, i: any) => (i === focus ? { ...c, id: colId(m) } : c)) }); };
  const riskWait: any = group === 'risk' && !q && !hasRun;
  const groupReason: any = { materials: T('g_materials_none'), risk: T('g_risk_none'), investment: '', eva: '' };
  return (
    <div className="c01-over" onMouseDown={(e: any) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="c01-dlg" style={{ width: 'min(980px, 96%)', height: 'min(560px, 92%)' }} role="dialog" aria-label={T('select_fields')} data-testid="f09-chooser"
        onKeyDown={(e: any) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="c01-head"><b>{T('select_fields')}</b><span className="sub">{viewName}</span><span className="sub">{T('chooser_sub', { n: tbl.cols.length, of: fields.length })}</span><span className="grow" /><button type="button" className="x" aria-label={T('close')} onClick={onClose}>×</button></div>
        <div className="c01-cols" style={{ gridTemplateColumns: '190px minmax(0,1fr) 300px' }}>
          <div className="c01-list">
            <input className="c01-in" placeholder={T('search_fields')} value={q} onChange={(e: any) => setQ(e.target.value)} style={{ marginBottom: 8 }} data-testid="f09-chooser-q" />
            {GROUPS.map((g: any) => <button key={g} type="button" className={g === group && !q ? 'on' : ''} data-testid={'f09-group-btn-' + g} disabled={!groupCount[g]} title={!groupCount[g] ? groupReason[g] || T('g_none') : g === 'risk' && !hasRun ? T('g_risk_none') : ''} onClick={() => { setGroup(g); setQ(''); }} aria-disabled={g === 'risk' && !hasRun ? 'true' : undefined} style={!groupCount[g] || (g === 'risk' && !hasRun) ? { opacity: .5 } : undefined}><span>{T('g_' + g)}</span>{NEW_GROUPS.includes(g) && groupCount[g] ? <span className="c01-chip ok" data-testid={'f09-group-new-' + g}>{T('new_chip')}</span> : g === 'risk' && !hasRun ? <span className="c01-chip" style={{ borderStyle: 'dashed' }} data-testid="f09-group-needs-run">{T('needs_mc_run')}</span> : <span>{groupCount[g]}</span>}</button>)}
            <label className="c01-check" style={{ marginTop: 10 }}><input type="checkbox" data-testid="f09-altnames" checked={!!tbl.altNames} onChange={(e: any) => setTbl({ altNames: e.target.checked })} />{T('alt_names')}</label>
            {view === 'activities' ? <div role="group" aria-label={T('invest_label')} style={{ marginTop: 10 }}><label className="c01-check"><input type="checkbox" data-testid="f09-invest" checked={!!tbl.invest} onChange={(e: any) => setTbl({ invest: e.target.checked })} />{T('invest_label')}</label>
              <div className="c01-muted" style={{ marginTop: 2 }}>{T('invest_help')}</div></div> : null}
          </div>
          <div>
            {riskWait ? (mcRunning ? <div className="c01-state" data-testid="f09-risk-loading" role="status" aria-busy="true" style={{ display: 'block', padding: 16 }}>{T('mc_loading')}<div className="c01-skel" /><div className="c01-skel" style={{ width: '70%' }} /></div>
              : <div className="c01-state" data-testid="f09-risk-empty" style={{ display: 'block', padding: 16, textAlign: 'center', maxWidth: 320, margin: '24px auto' }}><b>{T('g_risk_none')}</b><div className="c01-muted" style={{ margin: '4px 0 10px' }}>{T('risk_empty_body')}</div>
                <button type="button" className="btn sm" data-testid="f09-open-mc" onClick={() => { openMc(); onOk(); }}>{T('open_mc')}</button></div>) : <>
            {group === 'investment' && noRate && !q ? <div className="c01-muted" data-testid="f09-invest-norate" role="note" style={{ padding: '0 0 8px' }}>{T('no_rate')}</div> : null}
            <table className="c01-tbl"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{T('code')}</th><th>{T('name')}</th><th>{T('group')}</th></tr></thead>
              <tbody>{list.map((f: any) => <tr key={f.key}><td><input type="checkbox" data-testid={'f09-pick-' + f.key} checked={shown.has(f.key)} disabled={noRate && RATE_FIELDS.includes(f.key) && !shown.has(f.key)} title={noRate && RATE_FIELDS.includes(f.key) ? T('no_rate') : undefined} onChange={() => toggle(f)} aria-label={f.name} /></td><td className="c01-mono">{f.alt}</td><td>{f.name}{f.editable ? '' : <span className="c01-muted"> · {T('read_only')}</span>}</td><td className="c01-muted">{T('g_' + f.group)}</td></tr>)}</tbody></table></>}
          </div>
          <div>
            <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('shown_cols')}</div>
            <div className="c01-shown" style={{ maxHeight: 210, overflow: 'auto', marginBottom: 10 }}>
              {tbl.cols.map((c: any, i: any) => { const m = parseCol(c.id), f = fields.find((x: any) => x.key === m.key); return (
                <div key={c.id + i} className={'c01-shownrow' + (i === focus ? ' on' : '')}>
                  <button type="button" className="nm" onClick={() => setFocus(i)} data-testid={'f09-shown-' + c.id}>{f ? f.name : m.key}{m.exp !== 'plan' || m.cmp !== 'current' ? <small> · {[m.exp !== 'plan' ? T('exp_' + m.exp.toLowerCase()) : '', m.cmp !== 'current' ? T('cmp_' + m.cmp) : ''].filter(Boolean).join(', ')}</small> : null}</button>
                  <input className="c01-in num" aria-label={T('width')} value={c.w || (f ? f.w : '')} onChange={(e: any) => setTbl({ cols: tbl.cols.map((x: any, j: any) => (j === i ? { ...x, w: Math.max(28, Math.min(700, +e.target.value || 28)) } : x)) })} />
                  <button type="button" className="mv" aria-label={T('up')} onClick={() => move(i, -1)}>↑</button><button type="button" className="mv" aria-label={T('down')} onClick={() => move(i, 1)}>↓</button>
                </div>); })}
            </div>
            {ff ? <div className="c01-f" style={{ marginBottom: 8 }}><label>{T('col_title')}</label><input className="c01-in" data-testid="f09-col-title" placeholder={ff.name} value={fc.title || ''} onChange={(e: any) => setTbl({ cols: tbl.cols.map((c: any, i: any) => (i === focus ? { ...c, title: e.target.value || undefined } : c)) })} /></div> : null}
            {ff ? <div data-testid="f09-mods">
              <div className="c01-lbl">{T('expenditure')}</div>
              {EXP_MODS.map((m: any) => { const why = !ff.mods.exp ? T('mod_na') : modAv[m] || ''; return <label key={m} className="c01-check" style={{ display: 'flex', opacity: why ? .5 : 1 }} title={why}><input type="radio" name="exp" disabled={!!why} checked={fm.exp === m} onChange={() => setMod({ exp: m })} data-testid={'f09-mod-exp-' + m} />{T('exp_' + m.toLowerCase())}</label>; })}
              <div className="c01-lbl" style={{ marginTop: 8 }}>{T('comparison')}</div>
              {CMP_MODS.map((m: any) => { const why = !ff.mods.cmp ? T('mod_na') : m === 'current' ? '' : modAv[m] || ''; return <label key={m} className="c01-check" style={{ display: 'flex', opacity: why ? .5 : 1 }} title={why}><input type="radio" name="cmp" disabled={!!why} checked={fm.cmp === m} onChange={() => setMod({ cmp: m })} data-testid={'f09-mod-cmp-' + m} />{T('cmp_' + m)}</label>; })}
              <div className="c01-lbl" style={{ marginTop: 8 }}>{T('risk')}</div>
              <div className="c01-muted">{RISK_MODS.map((m: any) => T('risk_' + m)).join(' · ')} — {ff.mods.risk ? modAv.risk : T('mod_na')}</div>
              {riskVals.length ? <div data-testid="f09-risk-values" style={{ marginTop: 8 }}>
                <div className="c01-lbl">{T('risk_values')} <span className="c01-chip warn">{T('assumed_chip')}</span></div>
                <table className="c01-tbl" style={{ width: '100%' }}><thead><tr><th>{T('modifier')}</th><th>{T('shown_as')}</th></tr></thead>
                  <tbody>{riskVals.map((r: any) => <tr key={r.name}><td>{r.name}</td><td className="c01-mono">{r.shown}</td></tr>)}</tbody></table>
              </div> : null}
            </div> : null}
          </div>
        </div>
        <div className="c01-foot"><span className="note">{T('chooser_note')}</span><button type="button" className="btn sm" data-testid="f09-chooser-cancel" onClick={onClose}>{T('cancel')}</button><button type="button" className="btn sm primary" data-testid="f09-chooser-close" onClick={onOk}>{T('ok')}</button></div>
      </div>
    </div>
  );
}
