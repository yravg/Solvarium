// F112 As-planned vs as-built (AUD2-D3): a baseline version of the open project against an update, per activity planned vs actual (or forecast)
// start, finish and duration, variances, the slipped activities and a bar chart of the largest finish slips. Logic: analysis/forensics/asBuilt.ts.
import React, { useEffect, useMemo, useState } from 'react';
import { asPlannedAsBuilt, asBuiltMd, MIP_ASBUILT } from '../../analysis/forensics/asBuilt.ts';
import { withBaselineRevision } from '../../analysis/forensics/baselineRevision.ts';
import { loadRevisions } from '../../views/analysis/forensics/useRevisions.js';
import { download } from '../../analysis/forensics/xlsx.ts';
import { useAppRev, Btn, Sec, Kpi, Chip, Check, signed, showInGantt } from './c04kit.tsx';

export interface RevisionEntry {
  key: string;
  label: string;
  tia?: boolean;
}

interface AsBuiltRow {
  id: string;
  name: string;
  state: string;
  plannedStart: string;
  plannedFinish: string;
  builtStart: string;
  builtFinish: string;
  plannedDur: number;
  builtDur: number;
  startVar: number;
  finishVar: number;
}

interface AsBuiltSuccess {
  error?: undefined;
  completion: { wd: number; cd: number; before: string; after: string };
  rows: AsBuiltRow[];
  slipped: AsBuiltRow[];
}

type AsBuiltResult = AsBuiltSuccess | { error: string; completion?: undefined; rows?: undefined; slipped?: undefined };

export interface F112Api {
  t: (key: string, params?: Record<string, unknown>) => string;
  project: () => unknown;
  app: {
    analysisCtx: (vals: unknown) => unknown;
    renderVals: () => unknown;
    [key: string]: unknown;
  };
  select?: (ids: string[]) => void;
  goTab?: (tab: string) => void;
}

/** the saved versions of the open project, oldest first (the open one stands in for its own version); TIA proposals left out */
export function useVersions(api: F112Api): RevisionEntry[] | null {
  const p = api.project();
  const [revs, set] = useState<RevisionEntry[] | null>(null);
  useEffect(() => {
    if (!p) return undefined;
    let dead = false;
    set(null);
    (loadRevisions as unknown as (ctx: unknown) => Promise<RevisionEntry[]>)(api.app.analysisCtx(api.app.renderVals())).then(
      (r) => { if (!dead) set(r.filter((x) => !x.tia)); },
      () => { if (!dead) set([]); }
    );
    return () => { dead = true; };
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  return revs;
}

export interface F112WindowProps {
  api: F112Api;
}

export default function F112Window({ api }: F112WindowProps) {
  useAppRev(api);
  const t = api.t;
  const rawRevs = useVersions(api);
  const revs = useMemo(() => {
    if (!rawRevs) return null;
    const p = api.project() as Record<string, any> | null;
    const startDate = (api.app as Record<string, any>)?.state?.startDate || '2024-07-15';
    return withBaselineRevision(rawRevs as any, p, startDate) as RevisionEntry[];
  }, [rawRevs, api]);
  const [pick, setPick] = useState<{ a: number; b: number | null }>({ a: 0, b: null });
  const [only, setOnly] = useState(false);
  const b = revs ? (pick.b == null ? revs.length - 1 : pick.b) : null;
  const res = useMemo<AsBuiltResult | null>(() => {
    if (!revs || revs.length < 2 || b == null || pick.a === b) return null;
    try {
      return asPlannedAsBuilt(revs[pick.a], revs[b]) as unknown as AsBuiltSuccess;
    } catch (e: unknown) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [revs, pick.a, b]);
  if (!api.project()) return <div className="c4" data-testid="f112"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  if (!revs) return <div className="c4" data-testid="f112"><div className="c4-body"><div className="c4-note">{t('ws.fx2.loading')}</div></div></div>;
  const sel = (k: 'a' | 'b', v: number) => (
    <label className="c4-field">{t(k === 'a' ? 'ws.fx2.ab_base' : 'ws.fx2.ab_cur')}
      <select value={v} onChange={(e) => setPick((x) => ({ ...x, [k]: +e.target.value }))} data-testid={'f112-' + k}>
        {revs.map((r, i) => <option key={r.key + ':' + i} value={i}>{r.label}</option>)}</select></label>);
  const okRes = res && res.error === undefined ? res : null;
  const rows = okRes ? (only ? okRes.slipped : okRes.rows) : [];
  const top = okRes ? okRes.slipped.slice(0, 12) : [];
  const max = top.length ? top[0].finishVar : 1;
  return (
    <div className="c4" data-testid="f112">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.ab_title')}</span>
        <Chip>{MIP_ASBUILT}</Chip>
        <span className="c4-grow" />
        <Btn disabled={!okRes} onClick={() => okRes && download('as-planned-as-built.md', asBuiltMd(okRes), 'text/markdown')} data-testid="f112-md">{t('ws.fx2.export_md')}</Btn>
      </div>
      <div className="c4-body">
        {revs.length < 2 ? <div className="c4-note" data-testid="f112-need">{t('ws.fx2.ab_need')}</div> : (<>
          <div className="c4-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>{sel('a', pick.a)}{sel('b', b ?? 0)}</div>
          {res && res.error ? <div className="c4-note c4-bad" role="alert">{res.error}</div> : null}
          {okRes ? (<>
            <div className="c4-kpis">
              <Kpi label={t('ws.fx2.ab_completion')} value={signed(okRes.completion.wd) + ' wd'} sub={okRes.completion.before + ' → ' + okRes.completion.after + ' · ' + signed(okRes.completion.cd) + ' cd'} testid="f112-completion" />
              <Kpi label={t('ws.fx2.ab_slipped')} value={okRes.slipped.length + ' / ' + okRes.rows.length} testid="f112-slipped" />
            </div>
            {top.length ? <Sec title={t('ws.fx2.ab_chart')} testid="f112-chart">
              {top.map((r) => <div key={r.id} className="c4-row" style={{ gap: 8 }}><span className="c4-mono" style={{ width: 90 }}>{r.id}</span>
                <span style={{ flex: 1 }}><i style={{ display: 'block', height: 10, background: 'var(--bad)', width: Math.max(2, 100 * r.finishVar / max) + '%' }} /></span><span className="c4-mono">{signed(r.finishVar)}</span></div>)}
            </Sec> : null}
            <Check checked={only} onChange={setOnly} label={t('ws.fx2.ab_only_slipped')} testid="f112-only" />
            <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
            <table className="c4-tbl" data-testid="f112-rows">
              <thead><tr>{['id', 'name', 'state', 'ps', 'pf', 'bs', 'bf', 'pd', 'bd', 'sv', 'fv'].map((k) => <th key={k}>{t('ws.fx2.col_' + k)}</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id} className="c4-rowbtn" tabIndex={0} title={t('ws.fx2.show_gantt')} onClick={() => showInGantt(api, [r.id])} onKeyDown={(e) => { if (e.key === 'Enter') showInGantt(api, [r.id]); }}>
                  <td className="c4-mono">{r.id}</td><td>{r.name}</td><td>{t('ws.fx2.st_' + r.state)}</td>
                  <td className="c4-mono">{r.plannedStart}</td><td className="c4-mono">{r.plannedFinish}</td><td className="c4-mono">{r.builtStart}</td><td className="c4-mono">{r.builtFinish}</td>
                  <td className="c4-mono">{r.plannedDur}</td><td className="c4-mono">{r.builtDur}</td><td className="c4-mono">{signed(r.startVar)}</td><td className="c4-mono">{signed(r.finishVar)}</td>
                </tr>))}</tbody>
            </table>
            </div>
          </>) : null}
        </>)}
      </div>
    </div>
  );
}
