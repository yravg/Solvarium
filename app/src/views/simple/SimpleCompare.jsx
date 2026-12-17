import React from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import simpleStrings from '../../i18n/ws/simple.json' with { type: 'json' };
import { compareRows } from '../../workspace/logic/simpleMode.js';
import { isoAddDays } from '../../util/dates.js';
import { L } from './simpleLabels.js';

addStrings(simpleStrings);
const LIMIT = 40;

const fmtDay = (startISO, d) => {
  if (d == null || !Number.isFinite(d)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(d)); } catch { return 'D' + d; }
};

export default function SimpleCompare({ app, onDone = null }) {
  const level = app.simpleLevel ? app.simpleLevel() : null;
  const c = app.state.simple && app.state.simple.compare;
  if (!level || !c) return <div className="smw-card" data-testid="simple-compare-none">{tr('ws.simple.none')}</div>;
  const stale = app.simpleLevelStale();
  const startISO = (app.state && app.state.startDate) || '2026-06-15';
  const all = compareRows(app.project, level.now, level.res, Infinity);
  const rows = all.slice(0, LIMIT);
  const span = Math.max(1, ...all.map(r => Math.max(r.f0, r.f1)));

  return (
    <div className="smw-cmp" data-testid="simple-compare">
      <div className="smw-cmp-head">
        <div className="smw-cmp-kpis">
          <div className="smw-cmp-kpi" data-testid="simple-compare-span">
            <span className="smw-kpi-l">{tr('ws.simple.finish')}</span>
            <div className="smw-cmp-kpi-val">
              <span>{`${c.before} ${c.unit}`}</span>
              <span>→</span>
              <span>{`${c.after} ${c.unit}`}</span>
            </div>
          </div>
          <div className="smw-cmp-kpi" data-testid="simple-compare-over">
            <span className="smw-kpi-l">{tr('ws.simple.over')}</span>
            <div className="smw-cmp-kpi-val">
              <span className="smw-pill bad">{c.overNow}</span>
              <span>→</span>
              <span className={'smw-pill ' + (c.overLev > 0 ? 'warn' : 'ok')}>{c.overLev}</span>
            </div>
          </div>
          <div className="smw-cmp-kpi" data-testid="simple-compare-moved">
            <span className="smw-kpi-l">{tr('ws.simple.moved')}</span>
            <div className="smw-cmp-kpi-val">
              <span>{c.moved}</span>
              <span className="smw-pill acc">{`${all.length} total`}</span>
            </div>
          </div>
        </div>
        <div className="smw-cmp-actions">
          <button
            type="button"
            className="smw-btn"
            data-testid="simple-reject"
            onClick={() => { app.simpleLevelReject(); if (onDone) onDone(); }}
          >
            {tr('ws.simple.reject')}
          </button>
          <button
            type="button"
            className="smw-btn pri"
            data-testid="simple-apply"
            disabled={stale}
            onClick={() => { if (app.simpleLevelApply() && onDone) onDone(); }}
          >
            {tr('ws.simple.apply')}
          </button>
        </div>
      </div>

      {stale ? <p className="smw-cmp-warn" role="alert" data-testid="simple-compare-stale">{tr('ws.simple.stale')}</p> : null}

      <div className="smw-card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="smw-tbl" data-testid="smw-compare-table">
          <thead>
            <tr>
              <th style={{ width: 72 }}>{L.cmpColId}</th>
              <th>{L.cmpColName}</th>
              <th style={{ width: 172 }} data-testid="simple-plan-now">{L.cmpColNow}</th>
              <th style={{ width: 172 }} data-testid="simple-plan-lev">{L.cmpColLev}</th>
              <th style={{ width: 84 }}>{L.cmpColShift}</th>
              <th style={{ width: 140 }}>{L.cmpColBars}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.moved ? 'focus' : ''} data-testid="simple-plan-lev-row">
                <td>{r.id}</td>
                <td title={r.name}>{r.name}</td>
                <td>{`${fmtDay(startISO, r.s0)} → ${fmtDay(startISO, r.f0)}`}</td>
                <td>{`${fmtDay(startISO, r.s1)} → ${fmtDay(startISO, r.f1)}`}</td>
                <td>
                  <span className={'smw-pill ' + (r.moved > 0 ? 'warn' : r.moved < 0 ? 'ok' : 'acc')}>
                    {r.moved > 0 ? `+${r.moved}d` : `${r.moved}d`}
                  </span>
                </td>
                <td>
                  <div className="smw-cmp-bar-wrap">
                    <div className="smw-cmp-bar-now" style={{ left: `${(100 * r.s0) / span}%`, width: `${Math.max(2, (100 * (r.f0 - r.s0 + 1)) / span)}%` }} />
                    <div className={'smw-cmp-bar-lev' + (r.moved ? ' moved' : '')} style={{ left: `${(100 * r.s1) / span}%`, width: `${Math.max(2, (100 * (r.f1 - r.s1 + 1)) / span)}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {all.length > rows.length ? <p className="smw-cmp-muted">{tr('ws.simple.more_rows', { n: all.length - rows.length })}</p> : null}
    </div>
  );
}
