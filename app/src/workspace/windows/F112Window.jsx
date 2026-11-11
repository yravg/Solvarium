// F112 As-planned vs as-built (AUD2-D3): a baseline version of the open project against an update, per activity planned vs actual (or forecast)
// start, finish and duration, variances, the slipped activities and a bar chart of the largest finish slips. Logic: analysis/forensics/asBuilt.js.
import React from 'react';
import { asPlannedAsBuilt, asBuiltMd, MIP_ASBUILT } from '../../analysis/forensics/asBuilt.js';
import { loadRevisions } from '../../views/analysis/forensics/useRevisions.js';
import { download } from '../../analysis/forensics/xlsx.js';
import { useAppRev, Btn, Sec, Kpi, Chip, Check, signed, showInGantt } from './c04kit.jsx';
import { keyActivate } from '../../util/keyActivate.js';

/** the saved versions of the open project, oldest first (the open one stands in for its own version); TIA proposals left out */
export function useVersions(api) {
  const p = api.project(), [revs, set] = React.useState(null);
  React.useEffect(() => {
    if (!p) return undefined;
    let dead = false;
    set(null);
    loadRevisions(api.app.analysisCtx(api.app.renderVals())).then(r => { if (!dead) set(r.filter(x => !x.tia)); }, () => { if (!dead) set([]); });
    return () => { dead = true; };
  }, [p]);
  return revs;
}

export default function F112Window({ api }) {
  useAppRev(api);
  const t = api.t, revs = useVersions(api);
  const [pick, setPick] = React.useState({ a: 0, b: null }), [only, setOnly] = React.useState(false);
  const b = revs ? (pick.b == null ? revs.length - 1 : pick.b) : null;
  const res = React.useMemo(() => {
    if (!revs || revs.length < 2 || pick.a === b) return null;
    try { return asPlannedAsBuilt(revs[pick.a], revs[b]); } catch (e) { return { error: (e && e.message) || String(e) }; }
  }, [revs, pick.a, b]);
  if (!api.project()) return <div className="c4" data-testid="f112"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  if (!revs) return <div className="c4" data-testid="f112"><div className="c4-body"><div className="c4-note">{t('ws.fx2.loading')}</div></div></div>;
  const sel = (k, v) => (
    <label className="c4-field">{t(k === 'a' ? 'ws.fx2.ab_base' : 'ws.fx2.ab_cur')}
      <select value={v} onChange={(e) => setPick(x => ({ ...x, [k]: +e.target.value }))} data-testid={'f112-' + k}>
        {revs.map((r, i) => <option key={r.key + ':' + i} value={i}>{r.label}</option>)}</select></label>);
  const rows = res && !res.error ? (only ? res.slipped : res.rows) : [];
  const top = res && !res.error ? res.slipped.slice(0, 12) : [], max = top.length ? top[0].finishVar : 1;
  return (
    <div className="c4" data-testid="f112">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.ab_title')}</span>
        <Chip>{MIP_ASBUILT}</Chip>
        <span className="c4-grow" />
        <Btn disabled={!res || !!res.error} onClick={() => download('as-planned-as-built.md', asBuiltMd(res), 'text/markdown')} data-testid="f112-md">{t('ws.fx2.export_md')}</Btn>
      </div>
      <div className="c4-body">
        {revs.length < 2 ? <div className="c4-note" data-testid="f112-need">{t('ws.fx2.ab_need')}</div> : (<>
          <div className="c4-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>{sel('a', pick.a)}{sel('b', b)}</div>
          {res && res.error ? <div className="c4-note c4-bad" role="alert">{res.error}</div> : null}
          {res && !res.error ? (<>
            <div className="c4-kpis">
              <Kpi label={t('ws.fx2.ab_completion')} value={signed(res.completion.wd) + ' wd'} sub={res.completion.before + ' → ' + res.completion.after + ' · ' + signed(res.completion.cd) + ' cd'} testid="f112-completion" />
              <Kpi label={t('ws.fx2.ab_slipped')} value={res.slipped.length + ' / ' + res.rows.length} testid="f112-slipped" />
            </div>
            {top.length ? <Sec title={t('ws.fx2.ab_chart')} testid="f112-chart">
              {top.map(r => <div key={r.id} className="c4-row" style={{ gap: 8 }}><span className="c4-mono" style={{ width: 90 }}>{r.id}</span>
                <span style={{ flex: 1 }}><i style={{ display: 'block', height: 10, background: 'var(--bad)', width: Math.max(2, 100 * r.finishVar / max) + '%' }} /></span><span className="c4-mono">{signed(r.finishVar)}</span></div>)}
            </Sec> : null}
            <Check checked={only} onChange={setOnly} label={t('ws.fx2.ab_only_slipped')} testid="f112-only" />
            <table className="c4-tbl" data-testid="f112-rows">
              <thead><tr>{['id', 'name', 'state', 'ps', 'pf', 'bs', 'bf', 'pd', 'bd', 'sv', 'fv'].map(k => <th key={k}>{t('ws.fx2.col_' + k)}</th>)}</tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.id} className="c4-rowbtn" tabIndex={0} title={t('ws.fx2.show_gantt')} onClick={() => showInGantt(api, [r.id])} onKeyDown={(e) => { if (e.key === 'Enter') showInGantt(api, [r.id]); }}>
                  <td className="c4-mono">{r.id}</td><td>{r.name}</td><td>{t('ws.fx2.st_' + r.state)}</td>
                  <td className="c4-mono">{r.plannedStart}</td><td className="c4-mono">{r.plannedFinish}</td><td className="c4-mono">{r.builtStart}</td><td className="c4-mono">{r.builtFinish}</td>
                  <td className="c4-mono">{r.plannedDur}</td><td className="c4-mono">{r.builtDur}</td><td className="c4-mono">{signed(r.startVar)}</td><td className="c4-mono">{signed(r.finishVar)}</td>
                </tr>))}</tbody>
            </table>
          </>) : null}
        </>)}
      </div>
    </div>
  );
}
