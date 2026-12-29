import { useState } from 'react';
import { riskState, saveInputs } from './analysis/risk/common.tsx';
import { checkRange, coverage, withFallback } from '../analysis/risk/uncertainty.ts';
import { tr } from '../i18n/index.js';
import { StatusPill, Th } from '../design/ui';

export type RangeField = 'o' | 'ml' | 'p';

export interface UncertaintyRange {
  dist?: string;
  basis?: string;
  o?: number;
  ml?: number;
  p?: number;
  [key: string]: any;
}

export interface UncertaintyCoverage {
  ranged: number;
  total: number;
  det: number;
}

export interface UncertaintyHook {
  inputs: Record<string, UncertaintyRange>;
  edit: (id: string, k: RangeField, text: string) => void;
  clear: (id: string) => void;
  detOnly: boolean;
  setDetOnly: (v: boolean) => void;
  rev: number;
  empty: boolean;
  cov: UncertaintyCoverage;
  show: (id: string) => boolean;
}

export function useUncertainty(ctx: any): UncertaintyHook | null {
  const [detOnly, setDetOnly] = useState(false);
  const [rev, setRev] = useState(0);
  if (!ctx) return null;
  const inputs: Record<string, UncertaintyRange> = riskState(ctx).inputs || {};
  const acts: any[] = ctx.project ? ctx.project.activities : [];
  const byId: Record<string, any> = Object.fromEntries(acts.map((a) => [a.id, a]));
  const put = (next: Record<string, UncertaintyRange>) => { if (!saveInputs(ctx, next)) ctx.toast(tr('risk.inputs_not_saved')); setRev((n) => n + 1); };
  const clear = (id: string) => { const next = { ...inputs }; delete next[id]; put(next); };
  const edit = (id: string, k: RangeField, text: string) => {
    const cur = inputs[id] || { dist: 'tri', basis: 'analyst' };
    const r: UncertaintyRange = { ...cur, [k]: text.trim() === '' ? undefined : +text };
    if (r.o == null && r.ml == null && r.p == null) { if (inputs[id]) clear(id); return; }
    const full = withFallback(r, byId[id] || {});
    const err = checkRange(id, full);
    if (err) { ctx.toast(err); setRev((n) => n + 1); return; }
    put({ ...inputs, [id]: full });
  };
  const cov: UncertaintyCoverage = coverage(ctx.project, inputs);
  return { inputs, edit, clear, detOnly, setDetOnly, rev, empty: !acts.length, cov, show: (id: string) => !detOnly || !inputs[id] };
}

export function UncHead({ u }: { u: UncertaintyHook | null }) {
  if (!u) return null;
  return <>
    <Th num title={tr('data.unc_o_tip')}>O</Th>
    <Th num title={tr('data.unc_ml_tip')}>ML</Th>
    <Th num title={tr('data.unc_p_tip')}>P</Th>
    <Th style={{ textTransform: 'capitalize' }}>{tr('data.unc_status').toLowerCase()}</Th>
  </>;
}

export function UncCols({ u }: { u: UncertaintyHook | null }) {
  return u ? <><col style={{ width: 40 }} /><col style={{ width: 40 }} /><col style={{ width: 40 }} /><col style={{ width: 96 }} /></> : null;
}

const RANGE_FIELDS: readonly RangeField[] = ['o', 'ml', 'p'];

export function UncCells({ u, id }: { u: UncertaintyHook | null; id: string }) {
  if (!u) return null;
  const r = u.inputs[id];
  const val = (k: RangeField): string | number => (r && r[k] != null ? r[k]! : '');
  return <>
    {RANGE_FIELDS.map((k) => <td key={k}><input key={`${id}:${k}:${val(k)}:${u.rev}`} className="dta-ci r" aria-label={`${id} ${k.toUpperCase()}`} data-testid={`unc-${k}-${id}`} defaultValue={val(k)} placeholder="—" onBlur={(e) => { if (String(e.target.value) !== String(val(k))) u.edit(id, k, e.target.value); }} /></td>)}
    <td><span className="dta-unc">
      <StatusPill testid={`unc-badge-${id}`} tone={r ? 'ok' : 'warn'} dot={false}>{r ? tr('data.unc_ranged') : tr('data.unc_deterministic')}</StatusPill>
      {r ? <button type="button" className="dta-x" onClick={() => u.clear(id)} title={tr('data.unc_clear')} aria-label={tr('data.unc_clear') + ' ' + id}>×</button> : null}
    </span></td>
  </>;
}

export function UncBar({ u }: { u: UncertaintyHook | null }) {
  if (!u || u.empty) return null;
  return <span className="dta-ub">
    <span data-testid="unc-counter">{tr('data.unc_counter', { n: u.cov.ranged, m: u.cov.total, k: u.cov.det })}</span>
    <label><input type="checkbox" data-testid="unc-det-only" checked={u.detOnly} onChange={(e) => u.setDetOnly(e.target.checked)} />{tr('data.unc_det_only')}</label>
  </span>;
}
