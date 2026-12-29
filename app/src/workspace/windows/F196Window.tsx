// F196 Period map (Intelligent Scheduling S6, docs/roadmap/intelligent-scheduling.md; board IS18): zone items x periods coloured by the status of
// their work at the end of each period (a 4D stand-in), Play through the periods, a comparison with the stored calculation baseline (F19Base) when
// there is one, and the task report per period (cost, labour, quantity) for the Gantt selection. Read-only. Logic: analysis/gen/period.js.
import React, { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react';
import './genBoard.css';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/genw.json' with { type: 'json' };
import { Sec as RawSec, Btn as RawBtn, Kpi as RawKpi, Radio as RawRadio, Check as RawCheck, useAppRev } from './c04kit.tsx';
import { libraryOf } from '../../analysis/gen/template.ts';
import { periods, periodMap, taskReport } from '../../analysis/gen/period.ts';
import { baselineOf } from '../logic/calcBaseline.js';

addStrings(strings);

const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Kpi = RawKpi as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Radio = RawRadio as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Check = RawCheck as unknown as (props: Record<string, unknown>) => ReactElement | null;

const COL: Record<string, string> = { done: '#2F6B4F', progress: '#E0A02D', not: '#C4C4C4' };
const n0 = (v: unknown) => (+(v as number) || 0).toLocaleString('en-GB', { maximumFractionDigits: 0 });
const reduced = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface ZoneSet {
  id: string;
  name: string;
  items: Array<{ id: string }>;
}

interface PeriodCol {
  key: string;
  label: string;
}

interface PeriodMapResult {
  counts: { done: number; progress: number; not: number; late: number };
  rows: Array<{ id: string; name: string; cells: string[] }>;
}

interface TaskReportCol {
  key: string;
  cost: number;
  labour: number;
  qty: number;
}

export interface F196WindowProps {
  api: {
    project: () => { dataDate?: number; activities: Array<{ gen?: { path?: string[] } }> } | null;
    cpm: () => { ok?: boolean; F?: Record<string, number>; EF?: Record<string, number> } | null;
    ext: (id: string) => unknown;
    selection: () => string[];
    app?: { state?: { startDate?: string } };
  };
}

export default function F196Window({ api }: F196WindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project();
  const cpm = api.cpm();
  const lib = useMemo<{ zoneSets: ZoneSet[] }>(() => libraryOf(p && api.ext('F194'), p && api.ext('F186')), [p, api]);
  const sets = lib.zoneSets.filter((z) => p && p.activities.some((a) => a.gen && (a.gen.path || []).some((x) => z.items.some((i) => i.id === x))));
  const [sid, setSid] = useState<string>('');
  const [by, setBy] = useState<string>('month');
  const [at, setAt] = useState<number>(0);
  const [play, setPlay] = useState<boolean>(false);
  const [cmp, setCmp] = useState<boolean>(false);
  const start = (api.app && api.app.state && api.app.state.startDate) || '2024-07-15';
  const zs = sets.find((z) => z.id === sid) || sets[sets.length - 1];
  const cols = useMemo<PeriodCol[]>(() => (p && cpm && cpm.ok ? periods((p.dataDate ?? 0) | 0, Math.max(1, ...Object.values(cpm.F || cpm.EF || {})), { by, startISO: start }) : []), [cpm, p, by, start]);
  useEffect(() => { if (!play) return undefined; const h = setInterval(() => setAt((i) => { if (i + 1 >= cols.length) { setPlay(false); return i; } return i + 1; }), 600); return () => clearInterval(h); }, [play, cols.length]);
  if (!p || !cpm || !cpm.ok) return <div className="c4-win gen-board" data-testid="f196"><p>{tr('ws.genw.v_nocpm')}</p></div>;
  if (!zs) return <div className="c4-win gen-board" data-testid="f196"><p data-testid="f196-none">{tr('ws.genw.v_none')}</p></div>;
  const base = baselineOf(p);
  const map = periodMap(p, cpm, zs, cols, { base: cmp && base ? base : null }) as PeriodMapResult;
  const sel = api.selection();
  const rep = taskReport(p, cpm, sel, { by, startISO: start }) as TaskReportCol[];
  const cur = Math.min(at, cols.length - 1);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => { if (e.key === 'ArrowRight') { setAt(Math.min(cols.length - 1, cur + 1)); e.preventDefault(); } if (e.key === 'ArrowLeft') { setAt(Math.max(0, cur - 1)); e.preventDefault(); } };
  return (
    <div className="c4-win gen-board" data-testid="f196">
      <div className="c4-row">
        <label>{tr('ws.genw.pm_rows')} <select aria-label={tr('ws.genw.pm_rows')} value={zs.id} onChange={(e: ChangeEvent<HTMLSelectElement>) => setSid(e.target.value)} data-testid="f196-set">{sets.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
        <Radio value={by} onChange={(v: string) => { setBy(v); setAt(0); }} options={[{ v: 'week', label: tr('ws.genw.pm_week') }, { v: 'month', label: tr('ws.genw.pm_month') }]} testid="f196-by" />
        {!reduced() ? <Btn onClick={() => { if (cur >= cols.length - 1) setAt(0); setPlay((x) => !x); }} data-testid="f196-play">{play ? tr('ws.genw.pm_pause') : tr('ws.genw.pm_play')}</Btn> : null}
        <Btn aria-label={tr('ws.genw.pm_prev')} title={tr('ws.genw.pm_prev')} onClick={() => setAt(Math.max(0, cur - 1))} data-testid="f196-prev">‹</Btn>
        <span data-testid="f196-at" aria-live="polite">{cols[cur] ? cols[cur].label : ''}</span>
        <Btn aria-label={tr('ws.genw.pm_next')} title={tr('ws.genw.pm_next')} onClick={() => setAt(Math.min(cols.length - 1, cur + 1))} data-testid="f196-next">›</Btn>
        <Check checked={cmp} off={!base} label={tr('ws.genw.pm_cmp')} sub={base ? '' : tr('ws.genw.pm_nobase')} onChange={setCmp} testid="f196-cmp" />
      </div>
      <div className="c4-row"><Kpi label={tr('ws.genw.pm_done')} value={map.counts.done} testid="f196-k-done" /><Kpi label={tr('ws.genw.pm_progress')} value={map.counts.progress} /><Kpi label={tr('ws.genw.pm_not')} value={map.counts.not} />{cmp ? <Kpi label={tr('ws.genw.pm_late')} value={map.counts.late} testid="f196-k-late" /> : null}</div>
      <div style={{ overflowX: 'auto' }} tabIndex={0} onKeyDown={onKey} aria-label={tr('ws.genw.pm_grid')} data-testid="f196-grid-wrap">
        <table className="c4-tbl" data-testid="f196-grid"><thead><tr><th>{zs.name}</th>{cols.map((c, i) => <th key={c.key} aria-current={i === cur ? 'true' : undefined} style={i === cur ? { outline: '2px solid currentColor' } : undefined}>{c.key}</th>)}</tr></thead>
          <tbody>{[...map.rows].reverse().map((r) => <tr key={r.id}><td>{r.name}</td>{r.cells.map((st, i) => { const k = st.split(' ')[0]; return <td key={i} title={st ? tr('ws.genw.pm_' + k) + (st.includes('late') ? ' · ' + tr('ws.genw.pm_late') : '') : ''} data-st={st}
            style={{ background: k ? COL[k] : 'transparent', opacity: i <= cur ? 1 : 0.35, outline: st.includes('late') ? '2px dashed #C2410C' : undefined, minWidth: 28 }}><span className="sr-only">{st ? tr('ws.genw.pm_' + k) : ''}</span></td>; })}</tr>)}</tbody></table>
      </div>
      <div className="c4-row" aria-hidden="true">{['done', 'progress', 'not'].map((k) => <span key={k}><i style={{ display: 'inline-block', width: 12, height: 12, background: COL[k], marginRight: 4 }} />{tr('ws.genw.pm_' + k)}</span>)}</div>
      <Sec title={tr('ws.genw.pm_report')} testid="f196-report">
        {!rep.length ? <p>{tr('ws.genw.f_nosel')}</p> : <table className="c4-tbl" data-testid="f196-rep"><thead><tr><th />{rep.map((r) => <th key={r.key}>{r.key}</th>)}</tr></thead><tbody>
          <tr><td>{tr('ws.genw.pm_cost')}</td>{rep.map((r) => <td key={r.key}>{n0(r.cost)}</td>)}</tr>
          <tr><td>{tr('ws.genw.pm_labour')}</td>{rep.map((r) => <td key={r.key}>{n0(r.labour)}</td>)}</tr>
          <tr><td>{tr('ws.genw.pm_qty')}</td>{rep.map((r) => <td key={r.key}>{n0(r.qty)}</td>)}</tr></tbody></table>}
      </Sec>
      <p>{tr('ws.genw.pm_note')}</p>
    </div>
  );
}
