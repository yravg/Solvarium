// Wave D / print: the Print setup options beyond margins and fit (Spider help: Print setup, Print Templates Table). Logic and defaults: logic/printSetup.js `more`.
// PrintMore is a section of the F47 print tab; PrintTemplatesTable is the editable table of the stored print templates (one column per column of the help table).
import React from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Sec, Chip, Check } from './c10kit.tsx';
import * as PS from '../logic/printSetup.js';
import * as RT from '../logic/reportTemplates.ts';

interface OptProps {
  value: string;
  onChange: (v: string) => void;
  list: string[];
  h: (k: string, v?: Record<string, unknown>) => string;
  prefix: string;
  testid?: string;
  disabled?: boolean;
}

const Opt = ({ value, onChange, list, h, prefix, testid, disabled }: OptProps) => (
  <select className="c10-input" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} data-testid={testid}>
    {list.map(v => <option key={v} value={v}>{h(prefix + v)}</option>)}
  </select>
);
const Lab = ({ label, children }: { label: ReactNode; children?: ReactNode }) => <label className="c4-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{label} {children}</label>;
interface HfLine { left: string; center: string; right: string; [k: string]: string; }
const blank: HfLine = { left: '', center: '', right: '' };
const extraKey = (which: string): string => which + 'More';

interface PrintMoreApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
}

interface PrintSetupRaw {
  more?: Record<string, unknown> & {
    scalePct?: string | number;
    fitV?: string | number;
    title?: string;
    subtitle?: string;
    note?: string;
    legendItems?: { text: string; color: string }[];
  };
  [k: string]: unknown;
}

interface PrintMoreModel {
  titleFirstOnly: boolean;
  headerPages: string;
  footerPages: string;
  pagination: { throughout: boolean; matrix: boolean; total: boolean };
  print: { left: boolean; graphic: boolean; leftFirstOnly: boolean; right: boolean; lastColumn: boolean };
  rightCols?: string[];
  logoCorner: string;
  logoPages: string;
  legendPages: string;
  legendMode: string;
  legendItems: { text: string; color: string }[];
  diagrams: { print: boolean; visibleOnly: boolean; pages: string };
  [k: string]: unknown;
}

export interface PrintMoreProps {
  api: PrintMoreApi;
  setup: PrintSetupRaw;
  setSetup: Dispatch<SetStateAction<PrintSetupRaw>>;
  norm: { fit: { mode: string }; [k: string]: unknown };
  reset: () => void;
}

/** setup: the raw state; norm: normalised; setSetup(fn); reset(): back to page 1 */
export function PrintMore({ api, setup, setSetup, norm, reset }: PrintMoreProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const mo = PS.moreOf(norm) as PrintMoreModel, raw = setup.more || {};
  const put = (patch: Record<string, unknown>) => { setSetup(s => ({ ...s, more: { ...(s.more || {}), ...patch } })); reset(); };
  const nested = (k: 'pagination' | 'print' | 'diagrams', patch: Record<string, unknown>) => put({ [k]: { ...mo[k], ...patch } });
  const lineCount = (which: string): number => PS.hfCount(norm, which) as number;
  const setCount = (which: string, n: number) => { const k = extraKey(which), cur = ((raw[k] as HfLine[] | undefined) || []).slice(0, n - 1); while (cur.length < n - 1) cur.push({ ...blank }); put({ [k]: cur }); };
  const setLine = (which: string, i: number, side: string, v: string) => { const k = extraKey(which), cur = ((raw[k] as HfLine[] | undefined) || []).map(x => ({ ...x })); cur[i] = { ...(cur[i] || blank), [side]: v }; put({ [k]: cur }); };
  const legendText = (raw.legendItems || mo.legendItems).map(i => i.text + '=' + i.color).join('\n');
  const parseLegend = (tx: string) => tx.split('\n').map(l => { const i = l.lastIndexOf('='); return { text: l.slice(0, i > 0 ? i : l.length).trim(), color: i > 0 ? l.slice(i + 1).trim() : '' }; });
  return (
    <Sec title={h('pm_sec')} right={<span className="c4-muted">{h('pm_sub')}</span>} testid="hwd-print-more">
      <div className="c10-filters">
        <Lab label={h('pm_scale')}><input type="number" min="50" max="1000" className="c10-input" style={{ width: 66 }} value={raw.scalePct ?? 100} onChange={(e) => put({ scalePct: e.target.value })} disabled={norm.fit.mode === 'pages'} data-testid="hwd-pm-scale" /></Lab>
        <span className="c4-muted">%</span>
        {norm.fit.mode === 'pages' ? <Lab label={h('pm_fitv')}><input type="number" min="0" max="50" className="c10-input" style={{ width: 54 }} value={raw.fitV ?? 0} onChange={(e) => put({ fitV: e.target.value })} data-testid="hwd-pm-fitv" /></Lab> : <span className="c4-muted">{h('pm_scale_note')}</span>}
      </div>
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <Lab label={h('pm_title')}><input className="c10-input" style={{ width: 200 }} value={raw.title || ''} onChange={(e) => put({ title: e.target.value })} data-testid="hwd-pm-title" /></Lab>
        <Lab label={h('pm_subtitle')}><input className="c10-input" style={{ width: 200 }} value={raw.subtitle || ''} onChange={(e) => put({ subtitle: e.target.value })} data-testid="hwd-pm-subtitle" /></Lab>
        <Check checked={mo.titleFirstOnly} onChange={(v) => put({ titleFirstOnly: v })} label={h('pm_titlefirst')} testid="hwd-pm-titlefirst" />
      </div>
      {['header', 'footer'].map(which => (
        <div key={which} style={{ marginTop: 8 }}>
          <div className="c10-filters">
            <Lab label={h('pm_lines_' + which)}><select className="c10-input" value={lineCount(which)} onChange={(e) => setCount(which, Number(e.target.value))} data-testid={'hwd-pm-n-' + which}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></Lab>
            <Lab label={h('pm_show')}><Opt value={String(mo[which + 'Pages'] || 'all')} onChange={(v) => put({ [which + 'Pages']: v })} list={['all', 'first', 'firstlast']} h={h} prefix="pm_pages_" testid={'hwd-pm-show-' + which} /></Lab>
          </div>
          {((raw[extraKey(which)] as HfLine[] | undefined) || []).slice(0, lineCount(which) - 1).map((ln, i) => (
            <div key={i} className="c10-filters" style={{ marginTop: 4 }}>
              <span className="c4-muted" style={{ minWidth: 52 }}>{h('pm_line', { n: i + 2 })}</span>
              {['left', 'center', 'right'].map(side => <input key={side} className="c10-input" style={{ width: 150 }} value={ln[side] || ''} onChange={(e) => setLine(which, i, side, e.target.value)} aria-label={which + ' ' + (i + 2) + ' ' + side} data-testid={'hwd-pm-' + which + '-' + i + '-' + side} />)}
            </div>))}
        </div>))}
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <span className="c4-muted">{h('pm_pagination')}</span>
        <Check checked={mo.pagination.throughout} onChange={(v) => nested('pagination', { throughout: v })} label={h('pm_pag_throughout')} testid="hwd-pm-pag-throughout" />
        <Check checked={mo.pagination.matrix} onChange={(v) => nested('pagination', { matrix: v })} label={h('pm_pag_matrix')} testid="hwd-pm-pag-matrix" />
        <Check checked={mo.pagination.total} onChange={(v) => nested('pagination', { total: v })} label={h('pm_pag_total')} testid="hwd-pm-pag-total" />
      </div>
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <span className="c4-muted">{h('pm_parts')}</span>
        <Check checked={mo.print.left} onChange={(v) => nested('print', { left: v })} label={h('pm_part_left')} testid="hwd-pm-part-left" />
        <Check checked={mo.print.graphic} onChange={(v) => nested('print', { graphic: v })} label={h('pm_part_graphic')} testid="hwd-pm-part-graphic" />
        <Check checked={mo.print.leftFirstOnly} onChange={(v) => nested('print', { leftFirstOnly: v })} label={h('pm_part_lfo')} testid="hwd-pm-part-lfo" />
        <Check checked={mo.print.right} onChange={(v) => nested('print', { right: v })} label={h('pm_part_right')} testid="hwd-pm-part-right" />
        {(PS.RIGHT_COLS as string[]).map(k => <Check key={k} checked={(mo.rightCols || []).includes(k)} onChange={(v) => put({ rightCols: (PS.RIGHT_COLS as string[]).filter(c => (c === k ? v : (mo.rightCols || []).includes(c))) })} label={api.t('ws.e4.pm_rc_' + k)} testid={'hwd-pm-rc-' + k} />)}
        <Check checked={mo.print.lastColumn} onChange={(v) => nested('print', { lastColumn: v })} label={h('pm_part_lastcol')} testid="hwd-pm-part-lastcol" />
      </div>
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <Lab label={h('pm_logo_corner')}><Opt value={mo.logoCorner} onChange={(v) => put({ logoCorner: v })} list={['tl', 'tr', 'bl', 'br']} h={h} prefix="pm_corner_" testid="hwd-pm-logo-corner" /></Lab>
        <Lab label={h('pm_logo_pages')}><Opt value={mo.logoPages} onChange={(v) => put({ logoPages: v })} list={['all', 'first', 'last']} h={h} prefix="pm_pg_" testid="hwd-pm-logo-pages" /></Lab>
        <Lab label={h('pm_legend_pages')}><Opt value={mo.legendPages} onChange={(v) => put({ legendPages: v })} list={['last', 'first', 'all']} h={h} prefix="pm_pg_" testid="hwd-pm-legend-pages" /></Lab>
        <Lab label={h('pm_legend_mode')}><Opt value={mo.legendMode === 'picture' ? 'auto' : mo.legendMode} onChange={(v) => put({ legendMode: v })} list={['auto', 'manual']} h={h} prefix="pm_mode_" testid="hwd-pm-legend-mode" /></Lab>
      </div>
      {mo.legendMode === 'manual' ? <div style={{ marginTop: 6 }}><Lab label={h('pm_legend_items')}><textarea className="c10-input" rows={3} style={{ width: 280 }} value={legendText} onChange={(e) => put({ legendItems: parseLegend(e.target.value) })} data-testid="hwd-pm-legend-items" /></Lab></div> : null}
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <Lab label={h('pm_note')}><input className="c10-input" style={{ width: 360 }} maxLength={200} value={raw.note || ''} onChange={(e) => put({ note: e.target.value })} data-testid="hwd-pm-note" /></Lab>
      </div>
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <span className="c4-muted">{h('pm_diagrams')}</span>
        <Check checked={mo.diagrams.print} onChange={(v) => nested('diagrams', { print: v })} label={h('pm_diag_print')} testid="hwd-pm-diag-print" />
        <Check checked={mo.diagrams.visibleOnly} onChange={(v) => nested('diagrams', { visibleOnly: v })} label={h('pm_diag_visible')} testid="hwd-pm-diag-visible" />
        <Opt value={mo.diagrams.pages} onChange={(v) => nested('diagrams', { pages: v })} list={['every', 'first', 'last', 'new']} h={h} prefix="pm_dp_" testid="hwd-pm-diag-pages" /><Chip kind="warn" testid="hwd-pm-diag-note">{api.t('ws.e4.pm_diag_note')}</Chip>
      </div>
      <div className="c4-muted" style={{ marginTop: 6 }} data-testid="hwd-pm-raster-note">{h('pm_raster_note')}</div>
    </Sec>
  );
}

const SELECTS: Record<string, string[]> = { hfPages: ['all', 'first', 'firstlast'], logoCorner: ['tl', 'tr', 'bl', 'br'], logoPage: ['all', 'first', 'last'], legendPage: ['last', 'first', 'all'], legendType: ['auto', 'manual', 'picture'] };
const NUMBERS = ['scale', 'pagesH', 'pagesV'], READONLY = ['logoFile', 'legendFile'];

interface PrintTemplate {
  id: string;
  name: string;
  scope?: string;
  recipient?: string;
  default?: boolean;
  builtin?: boolean;
  setup: unknown;
}

export interface PrintTemplatesTableProps {
  api: PrintMoreApi;
  store: unknown;
  can: boolean;
  persist: (store: unknown, label: string) => void;
  onUse: (tpl: PrintTemplate) => void;
}

/** the print templates stored with the project, one row each; a stored template's cells are editable, the built-in ones are not */
export function PrintTemplatesTable({ api, store, can, persist, onUse }: PrintTemplatesTableProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const rows = RT.listTemplates(store, 'print') as PrintTemplate[];
  const edit = (tpl: PrintTemplate, col: string, value: string | boolean) => {
    if (!can || tpl.builtin) return;
    const r = RT.saveTemplate(store, { kind: 'print', name: tpl.name, scope: tpl.scope, recipient: tpl.recipient, default: tpl.default, setup: PS.applyTemplateRow(tpl.setup, { [col]: value }) }, { by: api.role() }) as { error?: string; store: unknown };
    if (!r.error) persist(r.store, 'Print template: ' + tpl.name);
  };
  const cell = (tpl: PrintTemplate, col: string, v: string | number | boolean) => {
    const off = !can || tpl.builtin, id = 'hwd-tt-' + tpl.id + '-' + col;
    if (SELECTS[col]) return <select className="c10-input" value={String(v)} disabled={off} onChange={(e) => edit(tpl, col, e.target.value)} aria-label={tpl.name + ' ' + h('tt_col_' + col)} data-testid={id}>{SELECTS[col].map(o => <option key={o} value={o}>{o}</option>)}</select>;
    if (typeof v === 'boolean') return <input type="checkbox" checked={v} disabled={off} onChange={(e) => edit(tpl, col, e.target.checked)} aria-label={tpl.name + ' ' + h('tt_col_' + col)} data-testid={id} />;
    if (NUMBERS.includes(col)) return <input type="number" className="c10-input" style={{ width: 60 }} value={String(v)} disabled={off} onChange={(e) => edit(tpl, col, e.target.value)} aria-label={tpl.name + ' ' + h('tt_col_' + col)} data-testid={id} />;
    return <input className="c10-input" style={{ width: col === 'legend' ? 160 : 110 }} value={String(v)} disabled={off || READONLY.includes(col)} onChange={(e) => edit(tpl, col, e.target.value)} aria-label={tpl.name + ' ' + h('tt_col_' + col)} data-testid={id} />;
  };
  return (
    <Sec title={h('tt_sec')} right={<span className="c4-muted">{h('tt_count', { n: rows.length })}</span>} testid="hwd-tt">
      <div className="c10-note">{h('tt_note')}</div>
      <div className="c10-tbl-wrap">
        <table className="c4-tbl" data-testid="hwd-tt-table">
          <thead><tr><th>{h('tt_name')}</th>{(PS.TEMPLATE_COLUMNS as string[]).map(c => <th key={c}>{h('tt_col_' + c)}</th>)}</tr></thead>
          <tbody>{rows.map(tpl => { const row = PS.templateRow(tpl.setup) as Record<string, string | number | boolean>; return (
            <tr key={tpl.id} data-testid={'hwd-tt-row-' + tpl.id}>
              <td><button type="button" className="c4-btn" onClick={() => onUse(tpl)} data-testid={'hwd-tt-use-' + tpl.id}>{tpl.name}</button>{tpl.builtin ? <> <Chip kind="muted">{h('tt_builtin')}</Chip></> : null}</td>
              {(PS.TEMPLATE_COLUMNS as string[]).map(c => <td key={c}>{cell(tpl, c, row[c])}</td>)}
            </tr>); })}</tbody>
        </table>
      </div>
    </Sec>
  );
}
