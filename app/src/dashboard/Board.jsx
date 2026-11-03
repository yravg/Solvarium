import React from 'react';
import { tr } from '../i18n/index.js';
import { Select } from '../design/ui';
import { PageBar } from '../views/DashCompose.jsx';
import DashCompose from '../views/DashCompose.jsx';
import * as DC from '../workspace/logic/dashboardCompose.js';
import * as B from './board.js';
import { CATALOGUE } from './catalogue.js';
import { toDescription } from './convert.js';
import { writeXlsx, XLSX_MIME } from '../analysis/quality/xlsx.js';
import { downloadFile } from '../util/download.js';
import { bestEffort } from '../util/safe.js';
import Chart, { ValuesTable } from './Chart.jsx';
import './board.css';

// DSH step 2, Board v2 (PRD 7.1; canvas D01 + D13): page tabs, title band (project, data date, baseline, scenario), filter rail, 12-column grid,
// Edit (grip drag, corner resize, keyboard), drill-down, viewer lock with a personal copy, Empty page templates, Export, Present.
// b = v.dash.board (state/dashboard.js): the stored boards, save (api.setExt('DASH'): undo + version save), evaluate, drill.
// The fixed overview (`overview` element) and the custom pages of ext.DASH (DashCompose) open unchanged (DSH-001, DSH-013).

// Templates of the templates agent (DSH step 4) when they are in the tree; the stub below has the same shape until then.
const MODS = import.meta.glob(['./suggest.js', './templates.js'], { eager: true });
const suggestFn = MODS['./suggest.js'] && MODS['./suggest.js'].suggestTemplates, applyFn = MODS['./templates.js'] && MODS['./templates.js'].applyTemplate;
// shortcut: three fixed templates (canvas D01 Empty) from catalogue rows; replaced by suggest.js / templates.js (step 4) once they are on main
const STUB = [['exec', 'Executive project summary', 'KPI strip, banana curve, milestones, DCMA, notes', ['C36', 'C08', 'C38', 'C25', 'C37']],
  ['cost', 'Cost: budget vs actual', 'cost histogram 035, banana 059, variance table', ['C01', 'C08', 'C26']],
  ['look', 'Look-ahead and actions', '3-week look-ahead, action table, status chips', ['C40', 'C43', 'C38']]]
  .map(([id, name, description, rows]) => ({ template: { id, name, description, source: 'By Solvarium', widgets: rows.map(r => CATALOGUE.find(c => c.id === r).description) }, why: '', missing: [] }));
const ROW_H = 60; // px per grid row (52 + 8 gap)

const fileBase = (...parts) => parts.filter(Boolean).join('-').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'dashboard';
function svgText(svg) { const c = svg.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); return new XMLSerializer().serializeToString(c); }
function savePng(svg, name) {
  const w = +svg.getAttribute('width'), h = +svg.getAttribute('height'), img = new Image();
  img.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0); cv.toBlob(bl => bl && downloadFile(name + '.png', bl, 'image/png')); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText(svg));
}
// a text cell that starts like a formula gets a leading ' so a spreadsheet opening the CSV does not run it (activity names come from imports)
const csvOf = (t) => [t.head, ...t.rows].map(r => r.map(c => { let s = c == null ? '' : String(c); if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');

// ---------------------------------------------------------------- one tile
function Tile({ w, res, b, edit, onKey, onGrip, onCorner, onRemove, onMark, preview }) {
  const [menu, setMenu] = React.useState(false), [values, setValues] = React.useState(false), ref = React.useRef(null);
  const L = preview || w.layout, title = w.title || w.id, svg = () => ref.current && ref.current.querySelector('svg.dshb-ch');
  const act = (f) => () => { setMenu(false); f(); };
  return (
    <section ref={ref} className={'dshb-tile' + (edit ? ' edit' : '') + (preview ? ' moving' : '')} data-testid={'dash-el-' + w.id} aria-label={title}
      style={{ '--x': L.x + 1, '--y': L.y + 1, '--w': L.w, '--h': L.h, '--hpx': L.h * ROW_H - 8 + 'px' }}>
      {edit ? <button type="button" className="dshb-grip" data-testid={'dash-grip-' + w.id} aria-label={tr('ws.wc.db_grip', { t: title })} onKeyDown={onKey} onPointerDown={onGrip}>⠿ {preview ? tr('ws.wc.db_drop', { w: L.w }) : tr('ws.wc.db_drag')}</button> : null}
      <div className="th"><strong>{title}</strong>{w.catalogue ? <span className="dshb-id">{tr('ws.wc.db_id', { id: w.catalogue })}</span> : null}
        <button type="button" className="tm" aria-haspopup="menu" aria-expanded={menu} aria-label={tr('ws.wc.db_menu')} data-testid={'dash-menu-' + w.id} onClick={() => setMenu(!menu)}>⋯</button>
        {menu ? <div className="dshb-menu" role="menu">
          <button type="button" role="menuitem" data-testid={'dash-values-' + w.id} onClick={act(() => setValues(!values))}>{values ? tr('ws.wc.db_hide_values') : tr('ws.wc.db_values')}</button>
          <button type="button" role="menuitem" onClick={act(() => { const s = svg(); if (s) savePng(s, fileBase(b.title, title)); })}>{tr('ws.wc.db_png')}</button>
          <button type="button" role="menuitem" onClick={act(() => { const s = svg(); if (s) downloadFile(fileBase(b.title, title) + '.svg', svgText(s), 'image/svg+xml', { stamp: false }); })}>{tr('ws.wc.db_svg')}</button>
          {onRemove ? <button type="button" role="menuitem" data-testid={'dash-remove-' + w.id} onClick={act(onRemove)}>{tr('ws.wc.db_remove')}</button> : null}
        </div> : null}
      </div>
      <div className="tb">{values
        ? <ValuesTable res={res} fmtT={b.fmtT} decimals={w.options.decimals} testid={'dash-table-' + w.id} onRow={onMark} />
        : <Chart desc={w} res={res} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={b.dataDay} onMark={onMark} />}</div>
      {edit ? <span className="dshb-corner" aria-label={tr('ws.wc.db_resize', { t: title })} role="separator" onPointerDown={onCorner} /> : null}
    </section>);
}

// ---------------------------------------------------------------- the 12-column grid of one page
function Grid({ page, b, edit, onPage, testid = 'dash-grid' }) {
  const ref = React.useRef(null), [drag, setDrag] = React.useState(null);
  const res = React.useMemo(() => Object.fromEntries(page.widgets.map(w => [w.id, b.evaluate(w, page.filters)])), [page, b.evaluate]);
  const order = [...page.widgets].sort((x, y) => x.layout.y - y.layout.y || x.layout.x - y.layout.x); // DOM order = reading order (tab order, 375 px stacking)
  const label = tr('ws.wc.db_move_label');
  const key = (w) => (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); const L = w.layout;
    onPage(e.shiftKey ? B.resizeWidget(page, w.id, L.w + d[0], L.h + d[1]) : B.moveWidget(page, w.id, L.x + d[0], L.y + d[1]), label);
    requestAnimationFrame(() => { const g = ref.current && ref.current.querySelector('[data-testid="dash-grip-' + w.id + '"]'); if (g && document.activeElement !== g) g.focus(); }); // a move down re-orders the tiles in the DOM
  };
  const pointer = (w, mode) => (e) => {
    if (e.button !== 0 || !ref.current) return;
    e.preventDefault(); const g = ref.current.getBoundingClientRect(), colW = g.width / 12, L0 = w.layout, x0 = e.clientX, y0 = e.clientY;
    const at = (ev) => (mode === 'move' ? { ...L0, x: Math.max(0, Math.min(12 - L0.w, L0.x + Math.round((ev.clientX - x0) / colW))), y: Math.max(0, L0.y + Math.round((ev.clientY - y0) / ROW_H)) }
      : { ...L0, w: Math.max(1, Math.min(12 - L0.x, L0.w + Math.round((ev.clientX - x0) / colW))), h: Math.max(1, L0.h + Math.round((ev.clientY - y0) / ROW_H)) });
    const mv = (ev) => setDrag({ id: w.id, L: at(ev) });
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setDrag(null);
      const L = at(ev); if (L.x !== L0.x || L.y !== L0.y || L.w !== L0.w || L.h !== L0.h) onPage(mode === 'move' ? B.moveWidget(page, w.id, L.x, L.y) : B.resizeWidget(page, w.id, L.w, L.h), label);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const markOf = (w) => (m) => b.drill(w, page.filters, m);
  return (
    <div ref={ref} className="dshb-grid" data-testid={testid}>
      {order.map(w => <Tile key={w.id} w={w} res={res[w.id]} b={b} edit={edit} preview={drag && drag.id === w.id ? drag.L : null} onMark={markOf(w)}
        onKey={key(w)} onGrip={pointer(w, 'move')} onCorner={pointer(w, 'size')} onRemove={edit ? () => onPage(B.removeWidget(page, w.id), tr('ws.wc.db_remove')) : null} />)}
    </div>);
}

// ---------------------------------------------------------------- bands
function TitleBand({ b, page, chips }) {
  const f = page.filters;
  return (
    <div className="dshb-band">
      <h2>{b.title} · {page.title || tr('ws.wc.db_new_page')}</h2>
      <span className="dd" data-testid="dash-data-date">{tr('ws.wc.db_data_date', { d: b.dataDate })}</span>
      <span className="tag">{b.baseline ? tr('ws.wc.db_baseline', { b: b.baseline }) : tr('ws.wc.db_baseline_none')}</span>
      <span className="tag">{tr('ws.wc.db_scenario', { s: b.scenario || tr('ws.wc.db_scen_current') })}</span>
      {chips ? <><span className="fchip">{tr('ws.wc.db_f_wbs')} <b>{f.wbs === 'All' ? tr('ws.wc.db_all') : f.wbs}</b></span><span className="fchip">{tr('ws.wc.db_f_period')} <b>{tr('ws.wc.db_' + f.period)}</b></span></> : null}
    </div>);
}

function Rail({ b, page, onFilters }) {
  const o = b.options, f = page.filters;
  const group = (key, label, items) => (
    <div className="fl" role="group" aria-label={label} key={key}>
      <span>{label}</span>
      {items.map(it => <button type="button" key={it.value} className={'opt' + (f[key] === it.value ? ' on' : '')} aria-pressed={f[key] === it.value} data-testid={'dash-f-' + key + '-' + it.value} onClick={() => onFilters({ [key]: it.value })}>{it.label}</button>)}
    </div>);
  const all = { value: 'All', label: tr('ws.wc.db_all') }, plain = (xs) => xs.map(x => ({ value: x, label: x }));
  return (
    <nav className="dshb-rail" aria-label={tr('ws.wc.db_filters')} data-testid="dash-rail">
      {group('wbs', tr('ws.wc.db_f_wbs'), [all, ...plain(o.wbs)])}
      {group('phase', tr('ws.wc.db_f_phase'), [all, ...plain(o.phase)])}
      {group('responsible', tr('ws.wc.db_f_resp'), [all, ...o.responsible])}
      {group('period', tr('ws.wc.db_f_period'), ['week', 'month'].map(p => ({ value: p, label: tr('ws.wc.db_' + p) })))}
    </nav>);
}

function Templates({ b, ro, onUse, onBlank }) {
  const [all, setAll] = React.useState(false);
  const suggested = React.useMemo(() => { try { return (suggestFn && suggestFn(b.project, b.schedule, b.ctx)) || STUB; } catch { return STUB; } }, [b.project, b.schedule, b.ctx.priced]); // a suggester that fails on odd data leaves the stub list
  let list = suggested;
  if (all && MODS['./templates.js'] && Array.isArray(MODS['./templates.js'].TEMPLATES)) list = MODS['./templates.js'].TEMPLATES.map(template => ({ template, why: '', missing: [] }));
  const facts = [b.ctx.priced ? tr('ws.wc.db_fact_cost') : tr('ws.wc.db_fact_nocost'), b.baseline ? tr('ws.wc.db_fact_bl') : tr('ws.wc.db_fact_nobl'), b.riskRun ? tr('ws.wc.db_fact_risk') : tr('ws.wc.db_fact_norisk')].join(', ');
  return (
    <section className="dshb-empty" data-testid="dash-page-empty">
      <h3>{tr('ws.wc.db_tpl_title')}</h3>
      <p className="m">{tr('ws.wc.db_tpl_picked', { facts })}</p>
      <div className="tpls">{list.map(({ template: t, why }) => (
        <div className="tpl" key={t.id} title={why || undefined} data-testid={'dash-tpl-' + t.id}>
          <div className="mini" aria-hidden="true">{(t.widgets || []).slice(0, 6).map((w, i) => <i key={i} className={'mk ' + (w.form === 'kpi' ? 'k' : ['line', 'scurve', 'banana'].includes(w.form) ? 'l' : w.form === 'histogram' ? 'c' : w.form === 'table' ? 't' : w.form === 'stepper' ? 's' : '')} style={{ gridColumn: 'span ' + ((w.layout && w.layout.w) || (w.form === 'kpi' || w.form === 'stepper' ? 12 : 6)) }} />)}</div>
          <b>{t.name}</b><span className="d">{t.description}</span>
          <span className="ft">{t.source ? <span className="srcb">{t.source}</span> : null}<button type="button" className="btn sm primary" disabled={ro} data-testid={'dash-tpl-use-' + t.id} onClick={() => onUse(t)}>{tr('ws.wc.db_use')}</button></span>
        </div>))}
      </div>
      <div className="dshb-row">
        <button type="button" className="btn" disabled={ro} onClick={onBlank} data-testid="dash-tpl-blank">{tr('ws.wc.db_blank')}</button>
        <button type="button" className="btn" aria-pressed={all} disabled={!MODS['./templates.js']} onClick={() => setAll(!all)}>{tr('ws.wc.db_browse')}</button>
        <button type="button" className="btn" onClick={() => b.askAgent(tr('ws.wc.db_ask_prompt'))}>{tr('ws.wc.db_ask')}</button>
      </div>
    </section>);
}

function ExportBox({ b, page, pages, gridRef, onClose }) {
  const [fmt, setFmt] = React.useState('pdf'), [scope, setScope] = React.useState('page'), [msg, setMsg] = React.useState('');
  const list = scope === 'all' ? pages : [page], head = (pg) => [b.title, pg.title, tr('ws.wc.db_data_date', { d: b.dataDate }), b.baseline ? tr('ws.wc.db_baseline', { b: b.baseline }) : tr('ws.wc.db_baseline_none'), tr('ws.wc.db_scenario', { s: b.scenario || tr('ws.wc.db_scen_current') })].join(' · ');
  const go = () => {
    setMsg('');
    if (fmt === 'pdf') return b.print(scope);
    if (fmt === 'xlsx' || fmt === 'csv') {
      const sheets = list.flatMap(pg => pg.widgets.map(w => { const t = B.tableOf(b.evaluate(w, pg.filters), b.fmtT); return { name: (list.length > 1 ? pg.title + ' ' : '') + (w.title || w.id), t, pg, rows: [[head(pg)], [w.title || w.id], [], t.head, ...t.rows] }; }));
      if (fmt === 'xlsx') downloadFile(fileBase(b.title, scope === 'all' ? 'dashboard' : page.title) + '.xlsx', writeXlsx(sheets.map(({ name, rows }) => ({ name, rows }))), XLSX_MIME, { stamp: false });
      else sheets.forEach(s => downloadFile(fileBase(b.title, s.name) + '.csv', csvOf({ head: [head(s.pg)], rows: [] }) + '\n' + csvOf(s.t), 'text/csv', { stamp: false }));
      return undefined;
    }
    const svgs = gridRef.current ? [...gridRef.current.querySelectorAll('section.dshb-tile')].map(s => [s.getAttribute('aria-label'), s.querySelector('svg.dshb-ch')]).filter(x => x[1]) : [];
    if (!svgs.length) return setMsg(tr('ws.wc.db_no_svg'));
    svgs.forEach(([t, s]) => (fmt === 'png' ? savePng(s, fileBase(b.title, t)) : downloadFile(fileBase(b.title, t) + '.svg', svgText(s), 'image/svg+xml', { stamp: false })));
    return undefined;
  };
  const opt = (k) => <label key={k} className="dshb-radio"><input type="radio" name="dshb-x" value={k} checked={fmt === k} onChange={() => setFmt(k)} data-testid={'dash-x-' + k} />{tr('ws.wc.db_x_' + k)}</label>;
  return (
    <section className="dshb-export" data-testid="dash-export" aria-label={tr('ws.wc.db_export_title')}>
      <div className="th"><strong>{tr('ws.wc.db_export_title')}</strong><button type="button" className="tm" aria-label={tr('ws.wc.db_close')} onClick={onClose}>×</button></div>
      <div className="tb">
        <fieldset><legend className="sr-only">{tr('ws.wc.db_export_title')}</legend>{['pdf', 'png', 'svg', 'xlsx', 'csv'].map(opt)}</fieldset>
        <label className="dshb-field">{tr('ws.wc.db_pages')}<Select value={scope} onChange={e => setScope(e.target.value)} data-testid="dash-x-scope" options={[{ value: 'page', label: tr('ws.wc.db_this_page') }, { value: 'all', label: tr('ws.wc.db_all_pages') }]} /></label>
        <p className="sbox">{tr('ws.wc.db_header', { d: b.dataDate })}</p>
        {msg ? <p className="dshb-note" role="status">{msg}</p> : null}
        <span><button type="button" className="btn primary" onClick={go} data-testid="dash-x-go">{tr('ws.wc.db_export')}</button></span>
      </div>
    </section>);
}

function Present({ b, pages, start, onLeave }) {
  const [{ i, left }, setT] = React.useState({ i: Math.max(0, start), left: 30 }), ref = React.useRef(null), n = pages.length;
  const go = (k) => setT({ i: (k + n) % n, left: 30 });
  React.useEffect(() => { const h = setInterval(() => setT(t => (t.left > 1 ? { ...t, left: t.left - 1 } : { i: (t.i + 1) % n, left: 30 })), 1000); return () => clearInterval(h); }, [n]);
  React.useEffect(() => {
    const el = ref.current; if (el) { el.focus(); if (el.requestFullscreen) el.requestFullscreen().catch(bestEffort('present: full screen refused, the overlay still fills the window')); }
    return () => { if (document.fullscreenElement) document.exitFullscreen().catch(bestEffort('present: leave full screen')); };
  }, []);
  const key = (e) => { if (e.key === 'Escape') onLeave(); else if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); };
  const pg = pages[i % n];
  return (
    <div ref={ref} className="dshb-present" role="dialog" aria-modal="true" aria-label={tr('ws.wc.db_present')} tabIndex={-1} onKeyDown={key} data-testid="dash-present">
      <div className="dshb-pband"><h2>{b.title} · {pg.title}</h2><span className="dd">{tr('ws.wc.db_data_date', { d: b.dataDate })}</span><span className="sp" />
        <span>{tr('ws.wc.db_present_band', { i: (i % n) + 1, n, s: left })}</span><button type="button" className="btn sm" onClick={onLeave}>{tr('ws.wc.db_leave')}</button></div>
      <Grid page={pg} b={b} edit={false} onPage={() => {}} testid="dash-present-grid" />
    </div>);
}

// ---------------------------------------------------------------- the Dashboard tab body
export default function Board({ b, c, page, setPage, overview }) {
  const [edit, setEdit] = React.useState(false), [panel, setPanel] = React.useState(null), [present, setPresent] = React.useState(false), [printing, setPrinting] = React.useState(null);
  const [mine, setMine] = React.useState(() => (typeof localStorage === 'undefined' ? null : B.readPersonal(localStorage, b.code)));
  const [viewMine, setViewMine] = React.useState(!!mine && b.ro);
  const gridRef = React.useRef(null), [local, setLocal] = React.useState({}); // a viewer's filters: on screen only, the shared board is read-only
  const personal = b.ro && viewMine && !!mine, boards = personal ? mine : b.boards, ro = b.ro && !personal;
  const save = (next, label, legacy) => {
    if (personal) { const n = B.boardsOf({ boards: next }); B.writePersonal(localStorage, b.code, n); setMine(n); } else b.save(next, label, legacy);
  };
  const putPage = (pg, label) => save({ pages: boards.pages.map(x => (x.id === pg.id ? pg : x)) }, label);
  const cur = boards.pages.find(p => p.id === page) || null, legacy = !cur && c.state.pages.find(p => p.id === page);
  const view = cur && ro && local[cur.id] ? { ...cur, filters: local[cur.id] } : cur;
  const onOverview = page === 'overview' || (!cur && !legacy);
  React.useEffect(() => { if (!printing) return undefined; const t = setTimeout(() => { document.body.classList.add('dshb-printing'); window.print(); document.body.classList.remove('dshb-printing'); setPrinting(null); }, 50); return () => clearTimeout(t); }, [printing]);
  const bb = { ...b, print: setPrinting };
  const addPage = () => { const p = B.newPage(boards.pages, ''); save({ pages: [...boards.pages, p] }, tr('ws.wc.dc_add_page')); setPage(p.id); setPanel(null); };
  const addWidget = (v) => {
    if (!cur || !v) return;
    const row = CATALOGUE.find(x => x.id === v), n = (k => { while (cur.widgets.some(w => w.id === 'E' + k)) k++; return k; })(1);
    const desc = row ? row.description : DC.TYPES.includes(v) ? toDescription(DC.normalizeElement({ id: 'E' + n, type: v })) : null;
    if (desc) putPage(B.addWidget(cur, desc), tr('ws.wc.db_add_widget'));
  };
  const useTemplate = (t) => {
    const r = applyFn ? applyFn(t, b.project, b.schedule, b.ctx) : { page: t.widgets.reduce((pg, w) => B.addWidget(pg, w), { ...B.newPage([], t.name), widgets: [] }) };
    if (cur) putPage({ ...r.page, id: cur.id, title: cur.title || t.name }, t.name);
    else { const p = { ...r.page, id: B.newPage(boards.pages, '').id }; save({ pages: [...boards.pages, p] }, t.name); setPage(p.id); }
    setPanel(null);
  };
  const editOverview = () => { save({ pages: [B.overviewPage(), ...boards.pages.filter(p => p.id !== B.OVERVIEW_ID)] }, tr('ws.wc.db_edit')); setEdit(true); };
  const presentPages = boards.pages.filter(p => p.widgets.length);
  const lockTip = ro ? tr('ws.wc.db_ro_reason') : undefined;
  const fams = [...new Set(CATALOGUE.map(r => r.family))];
  const actions = (
    <>
      {onOverview && !cur ? <button type="button" className="btn" disabled={ro} title={lockTip} onClick={editOverview} data-testid="dash-edit">{tr('ws.wc.db_edit')}</button> : null}
      {legacy ? <button type="button" className="btn" disabled={ro} title={lockTip} data-testid="dash-convert" onClick={() => { const p = B.pageFromLegacy(legacy); b.save({ pages: [...b.boards.pages, p] }, tr('ws.wc.db_convert'), c.state.pages.filter(x => x.id !== legacy.id)); }}>{tr('ws.wc.db_convert')}</button> : null}
      {cur ? <>
        <button type="button" className={'btn' + (panel === 'tpl' ? ' primary' : '')} disabled={ro} title={lockTip} onClick={() => setPanel(panel === 'tpl' ? null : 'tpl')} data-testid="dash-templates">{tr('ws.wc.db_templates')}</button>
        <Select aria-label={tr('ws.wc.db_add_widget')} value="" disabled={ro} title={lockTip} style={{ width: 130 }} data-testid="dash-add-element" onChange={e => addWidget(e.target.value)}>
          <option value="">+ {tr('ws.wc.db_widget')}</option>
          <optgroup label={tr('ws.wc.db_elements')}>{DC.TYPES.map(ty => <option key={ty} value={ty}>{tr('ws.wc.dc_t_' + ty)}</option>)}</optgroup>
          {fams.map(f => <optgroup key={f} label={f}>{CATALOGUE.filter(r => r.family === f).map(r => <option key={r.id} value={r.id}>{r.id} · {r.title}</option>)}</optgroup>)}
        </Select>
        <button type="button" className={'btn' + (edit ? ' primary' : '')} disabled={ro} title={lockTip} aria-pressed={edit} onClick={() => setEdit(!edit)} data-testid="dash-edit">{edit ? tr('ws.wc.db_done') : tr('ws.wc.db_edit')}</button>
        {cur.id === B.OVERVIEW_ID ? <button type="button" className="btn" disabled={ro} title={tr('ws.wc.db_reset_tip')} onClick={() => { save({ pages: boards.pages.filter(p => p.id !== B.OVERVIEW_ID) }, tr('ws.wc.db_reset')); setEdit(false); }} data-testid="dash-reset">{tr('ws.wc.db_reset')}</button> : null}
        <button type="button" className={'btn' + (panel === 'export' ? ' primary' : '')} onClick={() => setPanel(panel === 'export' ? null : 'export')} data-testid="dash-export-btn">{tr('ws.wc.db_export')}</button>
      </> : null}
      <button type="button" className="btn" disabled={!presentPages.length} onClick={() => setPresent(true)} data-testid="dash-present-btn">{tr('ws.wc.db_present')}</button>
    </>);
  return (
    <>
      {b.ro ? (
        <div className="dshb-lock" role="status" data-testid="dash-lock">
          {personal ? <><span>{tr('ws.wc.db_mine')}</span><button type="button" className="btn sm" onClick={() => setViewMine(false)}>{tr('ws.wc.db_shared')}</button>
            <button type="button" className="btn sm" onClick={() => { B.writePersonal(localStorage, b.code, null); setMine(null); setViewMine(false); }}>{tr('ws.wc.db_drop_copy')}</button></>
            : <><b>{tr('ws.wc.db_ro')}</b><span>— {tr('ws.wc.db_ro_text')}</span>
              <button type="button" className="btn sm" data-testid="dash-copy" onClick={() => { const m = mine || { pages: b.boards.pages }; B.writePersonal(localStorage, b.code, m); setMine(m); setViewMine(true); }}>{tr('ws.wc.db_copy')}</button></>}
        </div>) : null}
      <PageBar c={c} page={cur ? cur.id : legacy ? legacy.id : 'overview'} setPage={(p) => { setPage(p); setPanel(null); setEdit(false); }} boards={boards.pages} onAddPage={ro ? null : addPage}>{actions}</PageBar>
      {cur ? (
        <div className="dshb" data-testid="dash-board" style={{ zoom: c.state.zoom / 100 }}>
          <TitleBand b={b} page={view} chips={!!cur.widgets.length} />
          {panel === 'export' ? <ExportBox b={bb} page={view} pages={presentPages} gridRef={gridRef} onClose={() => setPanel(null)} /> : null}
          {panel === 'tpl' || !cur.widgets.length ? <Templates b={b} ro={ro} onUse={useTemplate} onBlank={() => { setPanel(null); setEdit(true); }} /> : null}
          {cur.widgets.length ? (
            <div className="dshb-body">
              <Rail b={b} page={view} onFilters={(f) => (ro ? setLocal({ ...local, [cur.id]: B.setFilters(view, f).filters }) : putPage(B.setFilters(cur, f), tr('ws.wc.db_filters')))} />
              <div ref={gridRef} className="dshb-main"><Grid page={view} b={b} edit={edit && !ro} onPage={putPage} /></div>
            </div>) : null}
        </div>
      ) : legacy ? <div style={{ zoom: c.state.zoom / 100 }}><DashCompose c={c} page={legacy.id} /></div> : overview}
      {present ? <Present b={b} pages={presentPages} start={Math.max(0, presentPages.findIndex(p => p.id === page))} onLeave={() => setPresent(false)} /> : null}
      {printing ? (
        <div className="dshb-print" aria-hidden="true">
          {(printing === 'all' ? presentPages : [cur]).filter(Boolean).map(pg => <div key={pg.id} className="dshb-ppage"><TitleBand b={b} page={pg} chips /><Grid page={pg} b={b} edit={false} onPage={() => {}} testid={'dash-print-' + pg.id} /></div>)}
        </div>) : null}
    </>);
}
