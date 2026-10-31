import React, { useState } from 'react';
import { riskState, saveInputs } from './analysis/risk/common.jsx';
import { checkRange, coverage, withFallback } from '../analysis/risk/uncertainty.js';
import { tr } from '../i18n/index.js';

// Three-point ranges on the Data tab (F25): O / ML / P cells, a Ranged / Deterministic badge, the coverage counter
// and the "Show deterministic only" filter. Ranges are the Risk inputs (riskState / saveInputs): stored per
// Projects-store version, else in localStorage per project. They never touch the activity's planned duration.
const mono = "var(--font-mono)";
const cell = { fontFamily: mono, fontSize: 11, padding: '4px 5px', borderRadius: 5, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)', textAlign: 'right', width: '100%', boxSizing: 'border-box' };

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
  const h = { fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' };
  return <>
    <span style={{ ...h, textAlign: 'right' }} title={tr('data.unc_o_tip')}>O</span>
    <span style={{ ...h, textAlign: 'right' }} title={tr('data.unc_ml_tip')}>ML</span>
    <span style={{ ...h, textAlign: 'right' }} title={tr('data.unc_p_tip')}>P</span>
    <span style={h}>{tr('data.unc_status')}</span>
  </>;
}

export function UncCells({ u, id }) {
  if (!u) return null;
  const r = u.inputs[id];
  const val = k => (r && r[k] != null ? r[k] : '');
  return <>
    {['o', 'ml', 'p'].map(k => <input key={`${id}:${k}:${val(k)}:${u.rev}`} aria-label={`${id} ${k.toUpperCase()}`} data-testid={`unc-${k}-${id}`} defaultValue={val(k)} placeholder="—" onBlur={e => { if (String(e.target.value) !== String(val(k))) u.edit(id, k, e.target.value); }} style={cell} />)}
    <span style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}>
      <span data-testid={`unc-badge-${id}`} style={{ fontFamily: mono, fontSize: 9, padding: '2px 5px', borderRadius: 4, whiteSpace: 'nowrap', background: r ? '#E3EEDF' : 'var(--card-2)', color: r ? 'var(--ok-ink)' : '#9A6A12' }}>{r ? tr('data.unc_ranged') : tr('data.unc_deterministic')}</span>
      {r ? <button onClick={() => u.clear(id)} title={tr('data.unc_clear')} aria-label={tr('data.unc_clear') + ' ' + id} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 11, padding: 0 }}>×</button> : null}
    </span>
  </>;
}

// Counter + filter above the table.
export function UncBar({ u }) {
  if (!u || u.empty) return null;
  return <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--text-2)' }}>
    <span data-testid="unc-counter" style={{ fontFamily: mono, fontSize: 10.5 }}>{tr('data.unc_counter', { n: u.cov.ranged, m: u.cov.total, k: u.cov.det })}</span>
    <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}><input type="checkbox" data-testid="unc-det-only" checked={u.detOnly} onChange={e => u.setDetOnly(e.target.checked)} />{tr('data.unc_det_only')}</label>
  </span>;
}
