// WF-T15 CONTROL-18: the Home warning line. When the open project has warning rules (stored by the chat's "warn me when CPI < 0.95" and the
// planner's Accept, agent/controlChat.js), they are checked once on open and after each edit (no background job); a crossed rule shows one
// line under the context line, with a button that asks the chat for the KPI set. Nothing renders without rules or without a crossing.
import React from 'react';
import { tr, addStrings } from '../i18n/index.js';
import { bestEffort } from '../util/safe.js';
import strings from '../i18n/ws/kpiWarn.json' with { type: 'json' };

addStrings(strings);
const NAME = { cpi: 'CPI', spi: 'SPI', spit: 'SPI(t)', bei: 'BEI' };
const f2 = (v) => (Number.isFinite(+v) ? (+v).toFixed(2) : String(v));
const part = (b) => (b.measure === 'floatLoss' ? tr('ws.kpiwarn.float', { v: f2(b.actual), t: b.value })
  : tr(b.op === '<' ? 'ws.kpiwarn.below' : 'ws.kpiwarn.above', { m: NAME[b.measure] || b.measure, v: f2(b.actual), t: b.value }));

export default function HomeKpiWarn({ app, ask }) {
  const [w, setW] = React.useState(null);
  const p = app.project, rev = app.state.editRev;
  React.useEffect(() => {
    let live = true;
    import('../agent/controlChat.js').then(m => m.warningsFor(app)).then(r => { if (live) setW(r); }, bestEffort('Home warning line: the rules could not be checked; the KPI answer still shows them'));
    return () => { live = false; };
  }, [p, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!w || !w.breaches.length) return null;
  return (
    <p className="home-cmp-down" role="status" data-testid="home-kpi-warn">
      {tr('ws.kpiwarn.line', { list: w.breaches.map(part).join('; ') })}{' '}
      <button type="button" className="home-link" data-testid="home-kpi-warn-ask" onClick={() => ask(tr('ws.kpiwarn.ask_q'))}>{tr('ws.kpiwarn.ask')}</button>
    </p>
  );
}
