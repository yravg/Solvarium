import React from 'react';
import { riskState, storedRun, isStale, pctS } from './analysis/risk/common.jsx';
import { pathThresholds } from './analysis/risk/Results.jsx';
import { criticalityResults, ciColor, CI_GRADIENT, NEAR_CRITICAL_TOP } from '../analysis/risk/sensitivity.js';
import { tr } from '../i18n/index.js';
import { keyActivate } from '../util/keyActivate.js';

// Gantt "Criticality" colour mode (F28, T-49-02/10): bars shaded green (0 %) to red (100 %) by the criticality
// index of the last Monte Carlo run, from the session run or else the version's results store.

// The run behind the colours: { crit (criticality.v1), iterations, rc, stale } or null ('No simulation yet').
export function critSource(ctx) {
  const st = riskState(ctx), res = st.result;
  if (res && res.crit) return { crit: criticalityResults(res), iterations: res.iterations, rc: !!res.rc, stale: isStale(ctx, res) };
  const row = ctx.isDemo ? null : storedRun(ctx, 'pre');
  if (!row || !row.criticality) return null;
  return { crit: row.criticality, iterations: row.criticality.iterations, rc: !!(row.stamp && row.stamp.rc), stale: isStale(ctx, row) };
}

export const critColor = ciColor; // shared 0 % green → 100 % red scale (sensitivity.js), same as Risk · Paths

// Marks on top of the colours (T-49-04): merge-bias points over the gap threshold and the driving path picked in the panel.
export function critMarks(ctx, src) {
  const thr = pathThresholds(ctx), path = src.crit.paths[(ctx.an.risk || {}).ganttPath];
  return { merge: Object.fromEntries((src.crit.merges || []).filter(m => m.gap >= Math.max(1, thr.gap)).map(m => [m.id, m.gap])), path: new Set(path ? path.acts : []) };
}

// One Gantt row in colour mode: same geometry, only the fill, outline and tooltip change.
export function critBar(r, src, marks = { merge: {}, path: new Set() }) {
  const ci = src.crit.index[r.aid] || 0, gap = marks.merge[r.aid];
  const paint = 'background:' + critColor(ci) + ';' + (src.stale ? 'opacity:.45;' : '') + (marks.path.has(r.aid) ? 'outline:2px solid var(--ink); outline-offset:1px;' : '')
    + (gap ? 'border-right:4px solid var(--ink);' : '');
  const tip = r.tip + ' · ' + tr('gantt.crit_tip', { pct: pctS(ci), n: (src.iterations || 0).toLocaleString('en-GB') }) + (gap ? ' · ' + tr('gantt.crit_merge_tip', { gap }) : '');
  return { barStyle: r.barStyle + paint, msStyle: r.msStyle + paint, tip };
}

export const critLegend = [{ key: 'mb', label: tr('gantt.crit_merge_legend'), swatch: 'width:10px; height:10px; border-radius:2px; background:var(--track); border-right:4px solid var(--ink); display:inline-block;' },{ key: 'ci', label: tr('gantt.crit_legend'), swatch: 'width:46px; height:10px; border-radius:2px; background:' + CI_GRADIENT + '; display:inline-block;' }];

const pick = (ctx, ids, label) => { ctx.select(ids[0]); if (ctx.showInGantt) ctx.showInGantt(ids, label); };
const row = { display: 'flex', gap: 8, alignItems: 'center', padding: '4px 12px', fontSize: 11, cursor: 'pointer', borderBottom: '1px solid var(--line)' };
const head = { fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: '.1em', color: 'var(--muted)', padding: '8px 12px 4px' };

// Criticality panel beside the Gantt: near-critical activities, driving paths (hidden critical flagged), merge-bias points.
export function CritPanel({ ctx, src }) {
  const box = { width: 300, flex: 'none', borderLeft: '1px solid var(--line)', background: 'var(--panel)', overflow: 'auto' };
  if (!src) return (
    <div style={box} data-testid="gantt-crit-panel">
      <div style={head}>{tr('gantt.crit_title')}</div>
      <div style={{ padding: '8px 12px', fontSize: 11.5, color: 'var(--text-2)' }}>{tr('gantt.crit_no_sim')}</div>
      <button type="button" data-testid="gantt-crit-run" onClick={() => ctx.go('risk', 'results')} style={{ margin: '0 12px', fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid var(--ink)', background: 'var(--ink)', color: 'var(--on-ink)', cursor: 'pointer' }}>{tr('projects.run_simulation')}</button>
    </div>
  );
  const thr = pathThresholds(ctx), P = ctx.project, name = id => ((P && P.activities.find(a => a.id === id)) || {}).name || '';
  const tf = (ctx.cpm && ctx.cpm.TF) || {};
  const nc = Object.entries(src.crit.index).filter(([id, ci]) => ci >= thr.nc / 100 && (tf[id] || 0) > 0).sort((a, b) => b[1] - a[1]).slice(0, NEAR_CRITICAL_TOP);
  const merges = (src.crit.merges || []).filter(m => m.gap >= Math.max(1, thr.gap)).slice(0, 6);
  return (
    <div style={box} data-testid="gantt-crit-panel">
      <div style={head}>{tr('gantt.crit_title')} · {src.rc ? tr('gantt.crit_rc') : tr('gantt.crit_cpm')}</div>
      {src.stale ? <div data-testid="gantt-crit-stale" style={{ margin: '4px 12px', padding: '6px 8px', fontSize: 11, border: '1px solid var(--bad-line)', background: 'var(--bad-soft)', borderRadius: 6, color: 'var(--bad-ink)' }}>{tr('gantt.crit_stale')}</div> : null}
      <div style={head}>{tr('risk.near_critical_activities')}</div>
      {nc.length ? nc.map(([id, ci]) => <div key={id} style={row} data-testid={'crit-nc-' + id} onClick={() => pick(ctx, [id], id)} role="button" tabIndex={0} onKeyDown={keyActivate(() => pick(ctx, [id], id))}>
        <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{id} {name(id)}</span><b className="mono">{pctS(ci)}</b></div>)
        : <div style={{ ...row, cursor: 'default', color: 'var(--muted)' }}>—</div>}
      <div style={head}>{tr('risk.driving_paths')}</div>
      {src.crit.paths.map((p, i) => { const hid = p.tf > 0 && p.share >= thr.hidden / 100; return (
        <div key={i} style={row} data-testid={'crit-path-' + i} onClick={() => { ctx.setAn('risk', { ganttPath: i }); pick(ctx, p.acts, tr('gantt.crit_path', { n: i + 1 })); }} role="button" tabIndex={0} onKeyDown={keyActivate(() => { ctx.setAn('risk', { ganttPath: i }); pick(ctx, p.acts, tr('gantt.crit_path', { n: i + 1 })); })}>
          <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tr('gantt.crit_path', { n: i + 1 })} · {p.acts[0]} … {p.acts[p.acts.length - 1]}</span>
          {hid ? <span className="tag fl sm" data-testid="crit-hidden">{tr('gantt.crit_hidden', { tf: p.tf })}</span> : null}<b className="mono">{pctS(p.share)}</b></div>); })}
      <div style={head}>{tr('risk.merge_bias')}</div>
      {merges.length ? merges.map(m => <div key={m.id} style={row} data-testid={'crit-merge-' + m.id} onClick={() => pick(ctx, [m.id], m.id)} role="button" tabIndex={0} onKeyDown={keyActivate(() => pick(ctx, [m.id], m.id))}>
        <span style={{ flex: 1 }}>{m.id} {m.name || name(m.id)}</span><b className="mono" style={{ color: 'var(--bad-ink)' }}>+{m.gap} working days</b></div>)
        : <div style={{ ...row, cursor: 'default', color: 'var(--muted)' }}>—</div>}
    </div>
  );
}
