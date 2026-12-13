import React from 'react'; // Now <-> Levelled: the schedule in force and Skedy's levelled copy side by side; Apply commits through agentLevelCommit, Reject drops it
import { tr, addStrings } from '../../i18n/index.js';
import simpleStrings from '../../i18n/ws/simple.js';
import { compareRows } from '../../workspace/logic/simpleMode.js';

addStrings(simpleStrings);
const LIMIT = 40;

function Plan({ title, rows, which, span, testid }) {
  return (
    <section className="sm-plan" data-testid={testid} aria-label={title}>
      <h3>{title}</h3>
      <ol className="sm-bars">
        {rows.map(r => {
          const s = which ? r.s1 : r.s0, f = which ? r.f1 : r.f0;
          return (
            <li key={r.id} className={'sm-bar-row' + (r.moved ? ' moved' : '')} data-testid={testid + '-row'}>
              <span className="sm-bar-name" title={r.id + ' ' + r.name}>{r.name}</span>
              <span className="sm-bar-track"><span className="sm-bar" title={tr('ws.simple.day', { n: s }) + ' – ' + tr('ws.simple.day', { n: f })} style={{ left: (100 * s / span) + '%', width: Math.max(0.6, 100 * (f - s) / span) + '%' }} /></span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function SimpleCompare({ app, onDone = null }) {
  const L = app.simpleLevel ? app.simpleLevel() : null, c = app.state.simple && app.state.simple.compare;
  if (!L || !c) return <div className="sm-empty" data-testid="simple-compare-none">{tr('ws.simple.none')}</div>;
  const stale = app.simpleLevelStale();
  const all = compareRows(app.project, L.now, L.res, Infinity), rows = all.slice(0, LIMIT);
  const span = Math.max(1, ...all.map(r => Math.max(r.f0, r.f1)));
  const kpi = (label, a, b, tid) => <div className="sm-kpi" data-testid={tid}><span className="sm-kpi-l">{label}</span><span className="sm-kpi-v">{a}</span><span className="sm-kpi-arrow">→</span><span className="sm-kpi-v strong">{b}</span></div>;
  return (
    <div className="sm-compare" data-testid="simple-compare">
      <div className="sm-compare-head">
        {kpi(tr('ws.simple.finish'), c.before + c.unit, c.after + c.unit, 'simple-compare-span')}
        {kpi(tr('ws.simple.over'), c.overNow, c.overLev, 'simple-compare-over')}
        <div className="sm-kpi" data-testid="simple-compare-moved"><span className="sm-kpi-l">{tr('ws.simple.moved')}</span><span className="sm-kpi-v strong">{c.moved}</span></div>
        <span className="sm-spacer" />
        <button type="button" className="sm-btn" data-testid="simple-reject" onClick={() => { app.simpleLevelReject(); if (onDone) onDone(); }}>{tr('ws.simple.reject')}</button>
        <button type="button" className="sm-btn primary" data-testid="simple-apply" disabled={stale} onClick={() => { if (app.simpleLevelApply() && onDone) onDone(); }}>{tr('ws.simple.apply')}</button>
      </div>
      {stale ? <p className="sm-warn" role="alert" data-testid="simple-compare-stale">{tr('ws.simple.stale')}</p> : null}
      <div className="sm-plans">
        <Plan title={tr('ws.simple.now')} rows={rows} which={0} span={span} testid="simple-plan-now" />
        <Plan title={tr('ws.simple.levelled')} rows={rows} which={1} span={span} testid="simple-plan-lev" />
      </div>
      {all.length > rows.length ? <p className="sm-muted">{tr('ws.simple.more_rows', { n: all.length - rows.length })}</p> : null}
    </div>
  );
}
