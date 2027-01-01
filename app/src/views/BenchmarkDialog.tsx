// @ts-nocheck
// Audit v2 F5: the Benchmark table. Opened by the Benchmark button (projects/demo.ts openBenchmark, app.state.benchOpen): per activity the value the
// file stored (Spider export, P6 dates) against this app's value for start, finish, total float and cost, the difference and pass / fail.
// The numbers come from analysis/parity/benchmarkTable.js; this view only formats them.
import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { benchmarkTable } from '../analysis/parity/benchmarkTable.ts';
import { fmtP6 } from '../analysis/p6dates/p6dates.ts';

const MIN = 60000;
const f2 = (v) => (v == null ? '—' : (Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }));
const sign = (v, s) => (v > 0 ? '+' : v < 0 ? '−' : '') + s;
const dDiff = (c) => (c.unit === 'd' ? sign(c.diff, Math.abs(c.diff) + 'd') : sign(c.diff, Math.round(Math.abs(c.diff) / MIN) + ' min'));

function Cell({ c, date }) {
  if (!c || c.why) return <td colSpan={3} className="muted">{tr('ws.bm.why_' + (c ? c.why : 'not_stored'))}</td>;
  const v = (x) => (date ? fmtP6(x) : f2(x));
  return <><td>{v(c.stored)}</td><td>{v(c.app)}</td><td className={c.ok ? 'ok' : 'bad'}>{c.diff == null ? '—' : date ? dDiff(c) : sign(c.diff, f2(Math.abs(c.diff)))}</td></>;
}

function BridgeCostDifference({ cost }) {
  const items = Object.entries({ ...cost.difference, unreconciled: cost.unreconciled })
    .filter(([kind, value]) => Math.abs(value) >= (kind === 'unreconciled' ? 0.01 : 0.005));
  return <>
    <td data-testid="bench-cost-net">{cost.net == null ? '—' : sign(cost.net, f2(Math.abs(cost.net)))}</td>
    <td>{items.length > 0 && <details>
      <summary>{tr('ws.bm.cost_breakdown')}</summary>
      {items.map(([kind, value]) => <div key={kind}>{tr('ws.bm.cost_' + kind)} {sign(value, f2(Math.abs(value)))}</div>)}
    </details>}</td>
  </>;
}

export default function BenchmarkDialog({ app }: Record<string, any>) {
  const open = !!app.state.benchOpen, close = useRef(null), project = app.project;
  const t = useMemo(() => {
    if (!open) return null;
    let dd = null, mv = null;
    try { dd = app.displayData(); mv = dd && dd.kind === 'cpm' && !dd.crashed && !(app.spiderOn && app.spiderOn()) ? app.minuteView() : null; } catch { dd = null; } // as p6DatesRow
    return benchmarkTable(project, { engineOf: (id) => app.p6EngineOf(id, dd, mv), run: app.spiderRunOf ? app.spiderRunOf(app.leveled) : null }); // the levelled plan on screen is judged, not levelled again
  }, [open, project]);
  useEffect(() => {
    if (!open) return undefined;
    if (close.current) close.current.focus();
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); app.setState({ benchOpen: false }); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [open]);
  if (!open) return null;
  const shut = () => app.setState({ benchOpen: false });
  const tol = t ? t.tol : null;
  return createPortal(
    <div className="ws-modal-scrim" data-testid="bench-dialog" onClick={(e) => { if (e.target === e.currentTarget) shut(); }}>
      <div className="ws-modal bench-modal" role="dialog" aria-modal="true" aria-labelledby="bench-title">
        <h3 id="bench-title">{tr('ws.bm.title')}</h3>
        {!t ? <p data-testid="bench-none">{tr('ws.bm.none')}</p> : <>
          <p data-testid="bench-summary">{tr(t.source === 'spider' ? 'ws.bm.src_spider' : 'ws.bm.src_p6')} · {tr('ws.bm.summary', { pass: t.pass, n: t.rows.length })}
            {t.state === 'edited' || t.state === 'stale' ? ' · ' + tr('ws.bm.edited') : ''}</p>
          <p className="note">{tr('ws.bm.tol', { min: tol.dateMs / MIN, h: tol.floatH, c: tol.cost })}{t.source === 'p6' ? ' · ' + tr('ws.bm.p6_dates') + ' (' + tr('ws.bm.p6_note') + ')' : t.mode === 'rsc' ? ' · ' + tr('ws.bm.rsc') : ''}</p>
          <div className="bench-wrap">
            <table className="bench-table" data-testid="bench-table">
              <thead>
                <tr><th rowSpan={2}>{tr('ws.bm.act')}</th>{['start', 'finish', 'tf', t.bridgeCostBasis ? 'cost_budget' : 'cost'].map(k => <th key={k} colSpan={3}>{tr('ws.bm.' + k)}</th>)}
                  {t.bridgeCostBasis && <><th colSpan={3}>{tr('ws.bm.cost_full')}</th><th colSpan={2}>{tr('ws.bm.cost_net')}</th></>}
                  <th rowSpan={2}>{tr('ws.bm.result')}</th></tr>
                <tr>{[0, 1, 2, 3].map(i => <React.Fragment key={i}><th>{tr('ws.bm.stored')}</th><th>{tr(i === 3 && t.bridgeCostBasis ? 'ws.bm.cost_rebuilt' : 'ws.bm.app')}</th><th>{tr('ws.bm.diff')}</th></React.Fragment>)}
                  {t.bridgeCostBasis && <><th>{tr('ws.bm.cost_expected')}</th><th>{tr('ws.bm.app')}</th><th>{tr('ws.bm.diff')}</th><th>{tr('ws.bm.diff')}</th><th>{tr('ws.bm.cost_breakdown')}</th></>}</tr>
              </thead>
              <tbody>
                {t.rows.map(r => (
                  <tr key={r.code} data-testid="bench-row" data-ok={r.ok == null ? '' : r.ok ? '1' : '0'}
                    data-budget-ok={r.bridgeCost ? Number(r.cells.cost.ok) : undefined}
                    data-full-cost-ok={r.bridgeCost ? Number(r.bridgeCost.full.ok) : undefined}>
                    <th scope="row" title={r.name}>{r.code} {r.name !== r.code ? r.name : ''}</th>
                    <Cell c={r.cells.start} date /><Cell c={r.cells.finish} date /><Cell c={r.cells.tf} /><Cell c={r.cells.cost} />
                    {r.bridgeCost && <><Cell c={r.bridgeCost.full} /><BridgeCostDifference cost={r.bridgeCost} /></>}
                    <td className={r.ok == null ? 'muted' : r.ok ? 'ok' : 'bad'}>{r.ok == null ? '—' : r.ok ? tr('ws.bm.pass') : tr('ws.bm.fail')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}
        <div className="acts">
          <button type="button" className="btn ghost" data-testid="bench-valid" onClick={() => app.setState({ benchOpen: false, tab: 'valid' })}>{tr('ws.bm.valid')}</button>
          <button type="button" ref={close} className="btn primary" data-testid="bench-close" onClick={shut}>{tr('ws.bm.close')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
