import React, { useMemo, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import './quality.css';
import { RIBBON } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { PRESETS } from '../../../analysis/quality/metrics.js';
import { buildRibbon, axisBlock, cellActs, ribbonOrder, ribbonCsv, ribbonMarkdown, wbsDepth, PERIODS } from '../../../analysis/quality/ribbon.js';
import { writeXlsx, download, XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import { Stepper, schemeOf } from './Metrics.tsx';
import { assureReadError, assureDemoBand } from './Quality.jsx';
import { useRevisions } from '../forensics/useRevisions.js';
import { tr } from '../../../i18n/index.js';
import { Select } from '../../../design/ui';
import { keyActivate } from '../../../util/keyActivate.js';
import { fileStem } from '../../../util/fileStem.js';

type RibbonAxis = 'wbs' | 'period' | 'revision';
type RibbonLayout = 'side' | 'below';
type RibbonSort = null | 'code' | 'total' | number;

interface RibbonCellData {
  result: string;
  text: string;
  why?: string;
  ids?: string[];
  num?: number;
  den?: number;
}

interface RibbonRowData {
  def: { code: string; name: string; scope?: string; [key: string]: unknown };
  cells: RibbonCellData[];
  total: RibbonCellData;
}

interface RibbonScoreSummary {
  pass: number;
  warn: number;
  fail: number;
  score: number | null;
  scored?: number;
  nc?: number;
  note?: string;
}

interface RibbonCol {
  key: string;
  lbl: string;
  sub?: string;
  s?: unknown;
  ids?: string[];
}

interface RibbonActRow {
  id: string;
  name: string;
  wbs: string;
  value: string;
  start: string;
  finish: string;
  tf: number | null;
  tag?: string;
}

interface RibbonCellPanel {
  title: string;
  chip: string;
  result?: string;
  note: string;
  acts: RibbonActRow[];
  other: string[];
}

interface RibbonPick {
  row: number;
  col: number | 'total';
}

interface RibbonCtx {
  isDemo?: boolean;
  project?: Record<string, unknown> | null;
  cpm?: Record<string, unknown> | null;
  startDate: string;
  meta: { rev: string; name: string; dataDate: string };
  E: { solveCPM: (p: unknown) => unknown };
  showInGantt?: (ids: string[], label: string) => void;
  go?: (tab: string, sub?: string) => void;
  toast: (msg: string) => void;
  [key: string]: unknown;
}

// Assurance · Ribbon (Ribbon.dc.html, F11): the scheme's metrics down, one axis across, a cell opens its activities.
const CHIP: Record<string, string> = { pass: 'p', warn: 'w', fail: 'f', 'n/c': 'n', info: 'n' };
const EMPTY: CSSProperties = { border: '1px dashed var(--line)', color: 'var(--dim)' };
const AXES: Array<[RibbonAxis, string]> = [['wbs', 'WBS'], ['period', 'Period'], ['revision', 'Revision']];
const AXIS_HEAD: Record<RibbonAxis, string> = { wbs: 'Metric · WBS level 1 →', period: 'Metric · period →', revision: 'Metric · revision →' };
const LAYOUT_KEY = 'airl.ribbon.layout.v1';
const readLayout = (): RibbonLayout => { try { return localStorage.getItem(LAYOUT_KEY) === 'below' ? 'below' : 'side'; } catch { return 'side'; } };
const ACOLS = '58px minmax(0, 1fr) 190px 150px 100px 100px 44px';

function Cell({ c, on, onClick }: { c: RibbonCellData; on: boolean; onClick?: () => void }): ReactElement {
  const k = CHIP[c.result];
  const cls = 'chip' + (k ? ' ' + k : '');
  const style: CSSProperties = { width: '100%', boxSizing: 'border-box', height: 18, ...(k ? {} : EMPTY), ...(on ? { outline: '2px solid var(--text)', outlineOffset: -1 } : {}) };
  if (!onClick) return <span className={cls} title={c.why || undefined} style={style}>{c.text}</span>;
  return <button type="button" className={cls} onClick={onClick} title={c.why || undefined} style={style}>{c.text}</button>;
}
function Score({ x }: { x: RibbonScoreSummary }): ReactElement {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
        <span className="chip p" style={{ minWidth: 0, padding: '0 5px' }}>{x.pass}</span><span className="chip w" style={{ minWidth: 0, padding: '0 5px' }}>{x.warn}</span><span className="chip f" style={{ minWidth: 0, padding: '0 5px' }}>{x.fail}</span>
        <b className="mono" style={{ fontSize: 13, marginLeft: 2 }}>{x.score == null ? '—' : x.score}</b>
      </div>
      <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{x.note}</span>
    </div>
  );
}
const noteOf = (x: RibbonScoreSummary, n: number): string => (x.scored === n ? x.scored + ' scored' : x.scored + ' scored' + (x.nc ? ' · ' + x.nc + ' n/c' : ' · rest —'));

export default function Ribbon({ ctx }: { ctx: RibbonCtx }): ReactElement {
  const [axis, setAxis] = useState<RibbonAxis>('wbs');
  const [pick, setPick] = useState<RibbonPick | null>(null);
  const [wbsLevel, setWbsLevel] = useState(1);
  const [period, setPeriod] = useState('auto');
  const [layout, setLayoutState] = useState<RibbonLayout>(readLayout); // side = RibbonAxes board (failing activities right of the grid), below = the earlier layout
  const setLayout = (k: RibbonLayout): void => { setLayoutState(k); try { localStorage.setItem(LAYOUT_KEY, k); } catch { /* blocked store: the choice lasts for this visit */ } };
  const [closed, setClosed] = useState(false);
  const [sortBy, setSortBy] = useState<RibbonSort>(null); // null scheme order · 'code' · column index · 'total' (worst first)
  const scheme = schemeOf(ctx);
  const { revs: saved } = useRevisions(ctx) as { revs: Array<{ key: string; label: string; project: Record<string, unknown> }> | null };
  // Revision axis: every saved version of the project (Projects store), the open one solved as shown.
  const revCols = useMemo(() => {
    if (axis !== 'revision' || !saved || saved.length < 2) return null;
    return saved.map(r => {
      const open = r.project === ctx.project;
      try { return { key: r.key, lbl: r.label, s: scheduleOf(r.project, open ? ctx.cpm : ctx.E.solveCPM(r.project)) }; } catch { return null; }
    }).filter(Boolean);
  }, [axis, saved, ctx.project, ctx.cpm]); // eslint-disable-line react-hooks/exhaustive-deps
  const model = useMemo<Record<string, any>>(() => {
    if (ctx.isDemo) return { ...RIBBON, demo: true };
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const s = scheduleOf(ctx.project, ctx.cpm);
    if (!s) return { blocked: { ids: [] } };
    const r = buildRibbon(s, scheme, { axis, startDate: ctx.startDate, rev: ctx.meta.rev, revs: revCols, wbsLevel, period } as any) as Record<string, any>;
    r.depth = wbsDepth(s);
    r.block = axisBlock(s, axis, { startDate: ctx.startDate, revs: saved });
    const n = r.rows.length;
    r.scores = (r.scores as RibbonScoreSummary[]).map(x => ({ ...x, note: noteOf(x, n) }));
    r.total = { ...r.total, note: noteOf(r.total, n) };
    const scored = r.total.scored, nc = r.total.nc;
    const presetMap = PRESETS as Record<string, { label: string }>;
    const preset = presetMap[scheme.preset] ? presetMap[scheme.preset].label + ' preset' : 'custom';
    r.caption = `scheme ${preset} · ${ctx.meta.rev} · data date ${ctx.meta.dataDate} · ${scored} scored, ${nc} not computable`;
    r.totalSub = tr('quality.acts_open', { length: s.acts.length, length_: s.acts.filter((a: { incomplete?: boolean }) => a.incomplete).length });
    r.s = s;
    // Open the first failing cell so the lower panel has something to say.
    let open: RibbonPick | null = null;
    (r.rows as RibbonRowData[]).some((row, i) => row.cells.some((c, j) => (c.result === 'fail' ? ((open = { row: i, col: j }), true) : false)));
    r.open = r.block ? null : open;
    return r;
  }, [ctx.isDemo, ctx.project, ctx.cpm, axis, revCols, saved, wbsLevel, period, JSON.stringify(scheme)]);

  const readErr = assureReadError(ctx, 'ribbon-read-error');
  if (readErr) return readErr;
  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="ribbon-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_scored_circular_logic')}</b>{' '}{tr('quality.break_the_loop_then_the_ribbon_runs', { v0: model.blocked.ids.join(' → '), v1: model.blocked.ids[0] })}</div></div>;
  }
  const side = layout === 'side';
  const open: RibbonPick | null = closed && side ? null : (pick || model.open);
  const cols = model.cols as RibbonCol[];
  const rows = model.rows as RibbonRowData[];
  const nCols = cols.length;
  const COLS = `196px repeat(${nCols}, minmax(0, 1fr)) 128px`;
  const chooseAxis = (k: RibbonAxis): void => {
    if (k === axis) return;
    if (model.demo) { ctx.toast(tr('quality.demo_project_period_and_revision_axes')); return; }
    setAxis(k); setPick(null);
  };

  // The open cell: literal on the demo, computed on a real project.
  let cell: RibbonCellPanel | null = null;
  if (open && model.demo) cell = model.cell as RibbonCellPanel;
  else if (open) {
    const row = rows[open.row], col: RibbonCol = open.col === 'total' ? { key: 'total', lbl: tr('quality.project'), ids: model.s.acts.map((a: { id: string }) => a.id) } : cols[open.col];
    const c = open.col === 'total' ? row.total : row.cells[open.col];
    const acts = cellActs(col.s || model.s, row.def, c.ids || [], ctx.startDate) as RibbonActRow[];
    const note = c.den ? `${c.num} of ${c.den} ${row.def.scope === 'links' ? 'links' : 'activities'}` : `${acts.length} activit${acts.length === 1 ? 'y' : 'ies'}`;
    cell = {
      title: `${row.def.code} ${row.def.name} × ${col.lbl}`, chip: c.result === 'empty' ? '—' : c.result + ' · ' + c.text, result: c.result,
      note: note + (row.def.scope === 'links' ? tr('quality.list_shows_successors') : tr('quality.list_count_cell_count')), acts,
      other: [`Project · ${row.total.den ? row.total.num + ' of ' + row.total.den : row.total.text}`, `Revision ${ctx.meta.rev} · ${row.total.text}`],
    };
  }
  const floatChip = (tf: number | null): string => (tf == null ? 'n' : tf < 0 ? 'f' : tf === 0 ? 'w' : 'p');
  const cellChip = cell ? (cell.result ? CHIP[cell.result] : 'f') : null;
  const gantt = (): void => { const ids = cell ? cell.acts.map(a => a.id).filter(Boolean) : []; if (ids.length && ctx.showInGantt && cell) ctx.showInGantt(ids, cell.title); else ctx.toast(tr('quality.no_activity_in_this_cell')); };
  const xname = (t: string): string => fileStem(ctx.meta.name) + '-' + t + '.xlsx';
  const excelRibbon = (): void => download(xname('ribbon-' + axis), writeXlsx([{ name: 'Ribbon ' + axis, rows: [
    ['Metric', 'Name', ...cols.map(c => c.lbl), 'Project'],
    ...rows.map(r => [r.def.code, r.def.name, ...r.cells.map(c => c.text), r.total.text]),
    ['Score', 'pass share', ...(model.scores as RibbonScoreSummary[]).map(x => x.score), model.total.score],
  ] }]), XLSX_MIME);
  const order = ribbonOrder(rows, sortBy) as number[];
  const sortOn = (k: RibbonSort): void => setSortBy(sortBy === k ? null : k);
  const base = (ctx.meta.name || 'project').replace(/[^A-Za-z0-9]+/g, '-') + '-ribbon-' + axis;
  const csvRibbon = (): void => download(base + '.csv', ribbonCsv(model, order), 'text/csv');
  const mdRibbon = (): void => download(base + '.md', ribbonMarkdown(model, { name: ctx.meta.name, rev: ctx.meta.rev, axis }, order), 'text/markdown');
  const excelCell = (): void => { if (cell) download(xname('ribbon-cell'), writeXlsx([{ name: 'Cell', rows: [[cell.title], ['ID', 'Name', 'WBS', 'Failing value', 'Start', 'Finish', 'TF'], ...cell.acts.map(a => [a.id, a.name, a.wbs, a.value, a.start, a.finish, a.tf])] }]), XLSX_MIME); };
  const layoutOpts: Array<[RibbonLayout, string]> = [['side', 'quality.rb_layout_side'], ['below', 'quality.rb_layout_below']];

  return (
    <div className="anq" data-testid="ribbon-screen" data-layout={layout} style={side ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 430px', alignItems: 'start' } : { display: 'flex', flexDirection: 'column' }}>
      {assureDemoBand(ctx)}
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('quality.ribbon_analyzer')}</span><span style={{ fontSize: 12, color: 'var(--muted)', minWidth: 0, flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={model.caption}>{model.caption}</span><div style={{ flexGrow: 1 }} />
          <span className="lbl">{tr('quality.axis')}</span>
          <div className="seg">{AXES.map(([k, t]) => <button key={k} type="button" className={'pill' + (axis === k ? ' on' : '')} onClick={() => chooseAxis(k)}>{side && k === 'period' ? tr('quality.rb_time_period') : t}</button>)}</div>
          {!model.demo && axis === 'wbs' ? (
            <Select aria-label={tr('quality.ribbon_wbs_level')} data-testid="ribbon-wbs-level" value={wbsLevel} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setWbsLevel(+e.target.value); setPick(null); }}>
              {Array.from({ length: model.depth || 1 }, (_, i) => <option key={i} value={i + 1}>{tr('quality.ribbon_wbs_level_n', { n: i + 1 })}</option>)}
            </Select>
          ) : null}
          {!model.demo && axis === 'period' ? (
            <Select aria-label={tr('quality.ribbon_period_size')} data-testid="ribbon-period" value={period} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setPeriod(e.target.value); setPick(null); }}>
              {(PERIODS as string[]).map(k => <option key={k} value={k}>{tr('quality.ribbon_period_' + k)}</option>)}
            </Select>
          ) : null}
          <div className="seg" data-testid="ribbon-layout" title={tr('quality.rb_layout_title')}>{layoutOpts.map(([k, key]) => <button key={k} type="button" className={'pill' + (layout === k ? ' on' : '')} aria-pressed={layout === k} data-testid={'ribbon-layout-' + k} onClick={() => setLayout(k)}>{tr(key)}</button>)}</div>
          <button className="btn ghost sm" type="button" onClick={excelRibbon}>{tr('quality.excel')}</button>
          <button className="btn ghost sm" type="button" data-testid="ribbon-csv" onClick={csvRibbon}>{tr('quality.csv_export')}</button>
          <button className="btn ghost sm" type="button" data-testid="ribbon-md" onClick={mdRibbon}>{tr('quality.md_export')}</button></div>
        {model.block ? (
          <div data-testid="ribbon-blocked-axis" style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '22px 14px' }}>
            <b style={{ fontSize: 13 }}>{tr('quality.ribbon_block_' + model.block + '_title')}</b>
            <span data-testid="ribbon-one-version" style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.ribbon_block_' + model.block)}</span>
          </div>
        ) : <>
        <div className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 40, background: 'var(--card)' }}>
          <span className="th" role="button" tabIndex={0} style={{ cursor: 'pointer' }} data-testid="ribbon-sort-code" aria-sort={sortBy === 'code' ? 'ascending' : 'none'} onClick={() => sortOn('code')}>{axis === 'wbs' ? AXIS_HEAD.wbs.replace('level 1', 'level ' + wbsLevel) : AXIS_HEAD[axis]}{sortBy === 'code' ? ' ▾' : ''}</span>
          {cols.map((c, j) => (
            <div key={c.key} role="button" tabIndex={0} data-testid={'ribbon-sort-' + j} aria-sort={sortBy === j ? 'descending' : 'none'} title={tr('quality.sort_worst_first')} onClick={() => sortOn(j)} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, cursor: 'pointer' }}>
              <b style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={c.lbl}>{c.lbl}{sortBy === j ? ' ▾' : ''}</b>
              <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{c.sub}</span></div>
          ))}
          <div role="button" tabIndex={0} data-testid="ribbon-sort-total" aria-sort={sortBy === 'total' ? 'descending' : 'none'} title={tr('quality.sort_worst_first')} onClick={() => sortOn('total')} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, cursor: 'pointer' }}><b style={{ fontSize: 12 }}>{tr('quality.project')}{sortBy === 'total' ? ' ▾' : ''}</b><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{model.totalSub}</span></div>
        </div>
        {order.map(i => [rows[i], i] as [RibbonRowData, number]).map(([r, i]) => (
          <div key={r.def.code} className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 25 }} data-testid={'ribbon-' + r.def.code}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', whiteSpace: 'nowrap', overflow: 'hidden' }}><span className="code" style={{ width: 28 }}>{r.def.code}</span><b style={{ fontWeight: 600 }}>{r.def.name}</b></span>
            {r.cells.map((c, j) => <Cell key={j} c={c} on={!!(open && open.row === i && open.col === j)} onClick={c.result === 'empty' ? undefined : () => { setClosed(false); setPick({ row: i, col: j }); }} />)}
            <span><Cell c={r.total} on={!!(open && open.row === i && open.col === 'total')} onClick={model.demo || r.total.result === 'n/c' ? undefined : () => { setClosed(false); setPick({ row: i, col: 'total' }); }} /></span>
          </div>
        ))}
        {side ? null : <div className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 46, borderBottom: 0, background: 'var(--card)' }}>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="lbl">{tr('quality.ribbon_score')}</span><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.pass_warn_fail_pass_share')}</span></span>
          {(model.scores as RibbonScoreSummary[]).map((x, j) => <Score key={j} x={x} />)}
          <span><Score x={model.total} /></span>
        </div>}
        </>}
      </div>

      {side ? (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="ribbon-cell">
          <div className="ph"><span className="lbl">{tr('quality.rb_failing')}</span>{cell ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{cell.title}</span> : null}<div style={{ flexGrow: 1 }} />
            {cell ? <button className="btn ghost sm" type="button" aria-label={tr('quality.rb_close')} data-testid="ribbon-cell-close" onClick={() => { setClosed(true); setPick(null); }}>×</button> : null}</div>
          {cell ? <>
            <div style={{ padding: '9px 14px', fontSize: 12, lineHeight: 1.45, color: 'var(--text-2)' }}><span className={'chip' + (cellChip ? ' ' + cellChip : '')} style={{ marginRight: 6, ...(cellChip ? {} : EMPTY) }}>{cell.chip}</span>{cell.note} · {tr('quality.rb_click_hint')}</div>
            <div className="tr" style={{ gridTemplateColumns: '54px minmax(0, 1fr) 118px 62px 96px', height: 26, padding: '0 14px', background: 'var(--card)' }}><span className="th">ID</span><span className="th">{tr('quality.rb_activity')}</span><span className="th">{tr('quality.rb_value')}</span><span className="th">{tr('quality.rb_float')}</span><span /></div>
            {cell.acts.map(a => (
              <div key={a.id} className="tr mono" style={{ gridTemplateColumns: '54px minmax(0, 1fr) 118px 62px 96px', minHeight: 28, padding: '0 14px', fontSize: 11 }} data-testid="ribbon-cell-row">
                <span style={{ fontWeight: 600 }}>{a.id}</span>
                <span style={{ fontFamily: 'var(--font-sans)', fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.name}>{a.name}</span>
                <span style={{ color: 'var(--bad-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.value}>{a.value}</span>
                <span><span className={'chip ' + floatChip(a.tf)} style={{ minWidth: 0, padding: '0 7px' }}>{a.tf == null ? '—' : 'FL ' + (a.tf < 0 ? '−' + Math.abs(a.tf) : a.tf)}</span></span>
                <button className="btn ghost sm" type="button" style={{ padding: 0, justifySelf: 'end', textDecoration: 'underline' }} onClick={() => ctx.showInGantt && ctx.showInGantt([a.id], a.id)}>{tr('quality.rb_select_gantt')}</button>
              </div>
            ))}
            {!cell.acts.length ? <div style={{ padding: '10px 14px', fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_activity_sits_in_this_cell')}</div> : null}
            <div style={{ padding: '10px 14px', fontSize: 11, lineHeight: 1.45, color: 'var(--muted)' }} data-testid="ribbon-reading">{tr('quality.rb_legend')}</div>
          </> : <div style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_cell_fails_click_any_cell_to_list')}</div>}
        </div>
      ) : (
      <div className="anq-split">
        <div className="panel anq-main" data-testid="ribbon-cell">
          {cell ? <>
            <div className="ph"><span className="lbl">{tr('quality.cell')}</span><b style={{ fontSize: 12 }}>{cell.title}</b><span className={'chip' + (cellChip ? ' ' + cellChip : '')} style={cellChip ? undefined : EMPTY}>{cell.chip}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{cell.note}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={gantt}>{tr('quality.gantt_2')}</button><button className="btn ghost sm" type="button" onClick={excelCell}>{tr('quality.excel')}</button></div>
            <div className="tr" style={{ gridTemplateColumns: ACOLS, height: 24, padding: '0 14px' }}><span className="th">ID</span><span className="th">{tr('quality.name')}</span><span className="th">WBS</span><span className="th">{tr('quality.failing_value')}</span><span className="th">{tr('quality.start')}</span><span className="th">{tr('quality.finish')}</span><span className="th" style={{ textAlign: 'right' }}>TF</span></div>
            {cell.acts.map(a => (
              <div key={a.id} className="tr mono click" style={{ gridTemplateColumns: ACOLS, height: 28, padding: '0 14px', fontSize: 11 }} onClick={() => ctx.showInGantt && ctx.showInGantt([a.id], a.id)} role="button" tabIndex={0} onKeyDown={keyActivate(() => ctx.showInGantt && ctx.showInGantt([a.id], a.id))}>
                <span style={{ fontWeight: 600 }}>{a.id}</span>
                <span style={{ fontFamily: 'var(--font-sans)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}{a.tag ? <span className="tag" style={{ height: 17, padding: '0 7px', fontSize: 11, marginLeft: 4 }}>{a.tag}</span> : null}</span>
                <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.wbs}</span>
                <span style={{ color: 'var(--bad-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.value}</span>
                <span>{a.start}</span><span>{a.finish}</span>
                <span style={{ textAlign: 'right', ...(a.tf != null && a.tf <= 0 ? { color: 'var(--bad-ink)' } : {}) }}>{a.tf == null ? '—' : a.tf}</span>
              </div>
            ))}
            {!cell.acts.length ? <div style={{ padding: '10px 14px', fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_activity_sits_in_this_cell')}</div> : null}
            <div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--muted)' }}>
              <span>{tr('quality.same_cell_on_the_other_axes')}</span>
              {cell.other.map((t, i) => <React.Fragment key={i}>{i ? <span>·</span> : null}<span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{t}</span></React.Fragment>)}
              <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 11 }}>{tr('quality.tf_in_working_days_own_calendar')}</span></div>
          </> : <div style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>{tr('quality.no_cell_fails_click_any_cell_to_list')}</div>}
        </div>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('quality.reading_the_ribbon')}</span><div style={{ flexGrow: 1 }} /><span className="chip p">{tr('quality.pass')}</span><span className="chip w">{tr('quality.warn')}</span><span className="chip f">{tr('quality.fail_3')}</span><span className="chip n">n/c</span><span className="chip" style={EMPTY}>—</span></div>
          <div style={{ padding: '9px 14px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12, lineHeight: 1.45, color: 'var(--text-2)' }} data-testid="ribbon-reading">
            <span><b>{tr('quality.across')}</b> {model.reading.across}</span>
            <span><b>{tr('quality.down')}</b> {model.reading.down}</span>
            <span><b>{tr('quality.axes')}</b> {model.demo ? tr('quality.period_months_oct_2024_rev_07_vs_rev_06') : tr('quality.period_month_of_forecast_or_actual')}</span>
            <span style={{ color: 'var(--muted)' }}>{tr('quality.no_denominator_in_the_column_all')}</span>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
Ribbon.stripRow = (ctx: RibbonCtx): ReactElement => <Stepper on={3} ctx={ctx} />;
Ribbon.caption = (): null => null;
