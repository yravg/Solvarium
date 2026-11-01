import React, { useState } from 'react';
import { riskState, saveInputs } from './analysis/risk/common.jsx';
import { checkRange, coverage, withFallback } from '../analysis/risk/uncertainty.js';
import { tr } from '../i18n/index.js';
import { StatusPill, Th } from '../design/ui';

// Three-point ranges on the Data tab (F25): O / ML / P cells, a Ranged / Deterministic badge, the coverage counter
// and the "Show deterministic only" filter. Ranges are the Risk inputs (riskState / saveInputs): stored per
// Projects-store version, else in localStorage per project. They never touch the activity's planned duration.

export function useUncertainty(ctx) {
  const [detOnly, setDetOnly] = useState(false);
  const [rev, setRev] = useState(0);
  if (!ctx) return null;
  const inputs = riskState(ctx).inputs || {};
  const acts = ctx.project ? ctx.project.activities : [];
  const byId = Object.fromEntries(acts.map(a => [a.id, a]));
  const put = next => { if (!saveInputs(ctx, next)) ctx.toast(tr('risk.inputs_not_saved')); setRev(n => n + 1); };
  // Blur on O, ML or P: blank all three clears the range; a missing side falls back to ML; a bad range is refused.
  const edit = (id, k, text) => {
    const cur = inputs[id] || { dist: 'tri', basis: 'analyst' };
    const r = { ...cur, [k]: text.trim() === '' ? undefined : +text };
    if (r.o == null && r.ml == null && r.p == null) { if (inputs[id]) clear(id); return; }
    const full = withFallback(r, byId[id] || {});
    const err = checkRange(id, full);
    if (err) { ctx.toast(err); setRev(n => n + 1); return; }
    put({ ...inputs, [id]: full });
  };
  const clear = id => { const next = { ...inputs }; delete next[id]; put(next); };
  const cov = coverage(ctx.project, inputs);
  return { inputs, edit, clear, detOnly, setDetOnly, rev, empty: !acts.length, cov, show: id => !detOnly || !inputs[id] };
}

export function UncHead({ u }) {
  if (!u) return null;
  return <>
    <Th num title={tr('data.unc_o_tip')}>O</Th>
    <Th num title={tr('data.unc_ml_tip')}>ML</Th>
    <Th num title={tr('data.unc_p_tip')}>P</Th>
    <Th style={{ textTransform: 'capitalize' }}>{tr('data.unc_status').toLowerCase()}</Th>
  </>;
}

export function UncCols({ u }) {
  return u ? <><col style={{ width: 40 }} /><col style={{ width: 40 }} /><col style={{ width: 40 }} /><col style={{ width: 96 }} /></> : null;
}

export function UncCells({ u, id }) {
  if (!u) return null;
  const r = u.inputs[id];
  const val = k => (r && r[k] != null ? r[k] : '');
  return <>
    {['o', 'ml', 'p'].map(k => <td key={k}><input key={`${id}:${k}:${val(k)}:${u.rev}`} className="dta-ci r" aria-label={`${id} ${k.toUpperCase()}`} data-testid={`unc-${k}-${id}`} defaultValue={val(k)} placeholder="—" onBlur={e => { if (String(e.target.value) !== String(val(k))) u.edit(id, k, e.target.value); }} /></td>)}
    <td><span className="dta-unc">
      <StatusPill testid={`unc-badge-${id}`} tone={r ? 'ok' : 'warn'} dot={false}>{r ? tr('data.unc_ranged') : tr('data.unc_deterministic')}</StatusPill>
      {r ? <button type="button" className="dta-x" onClick={() => u.clear(id)} title={tr('data.unc_clear')} aria-label={tr('data.unc_clear') + ' ' + id}>×</button> : null}
    </span></td>
  </>;
}

// Counter + filter above the table.
export function UncBar({ u }) {
  if (!u || u.empty) return null;
  return <span className="dta-ub">
    <span data-testid="unc-counter">{tr('data.unc_counter', { n: u.cov.ranged, m: u.cov.total, k: u.cov.det })}</span>
    <label><input type="checkbox" data-testid="unc-det-only" checked={u.detOnly} onChange={e => u.setDetOnly(e.target.checked)} />{tr('data.unc_det_only')}</label>
  </span>;
}
