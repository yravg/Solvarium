import React, { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Select } from '../../design/ui/index.jsx';
import { addDays, daysBetween } from '../../io/xlsxGantt.js';
import { trialSeries } from '../../workspace/logic/whatIfFile.ts';
import { labels, signed, pretty } from './labels.ts';

export interface WhatIfPred {
  id: string;
  type?: string;
  lag?: number;
}

export interface WhatIfActivity {
  name: string;
  dur: number;
  wbs?: string;
  cal?: string;
  preds: WhatIfPred[];
  req?: Record<string, number>;
  asg?: unknown[];
}

export interface WhatIfRow {
  id: string;
  a: WhatIfActivity;
  start: string;
  end: string;
  locked?: boolean;
  moved?: boolean;
  critical?: boolean;
  delta?: number;
}

export interface WhatIfEdit {
  kind: string;
  id?: string;
  days?: number;
  from?: string;
  type?: string;
  lag?: number;
  resource?: string;
  replace?: string;
  name?: string;
  compact?: boolean;
  ids?: string[];
  [k: string]: unknown;
}

export interface WhatIfCalendar {
  week?: boolean[];
  exceptions?: unknown[];
  workExceptions?: unknown[];
}

export interface WhatIfRun {
  rows: WhatIfRow[];
  index: Map<string, WhatIfRow>;
  finish: string;
  delta: number;
  changed: number;
  engine?: string;
  blockers: string[];
  warnings: string[];
  audit: { checkedLinks: number; checkedResDays: number };
  res: { makespan: number; S: Record<string, number>; F: Record<string, number> };
  project: {
    horizon: number;
    defaultCal: string;
    calendars: Record<string, WhatIfCalendar | undefined>;
    resources: Array<{ id: string; name: string }>;
    activities?: unknown[];
  };
}

export interface WhatIfSource {
  day0: string;
  layout?: string;
  base: WhatIfRun;
  matched: number;
  mismatches: string[];
  unchecked: string[];
  notes: string[];
  meta: {
    sheetName: string;
    asPlanned: Record<string, { row?: number; vessel?: string } | undefined>;
  };
}

interface TrialEntry {
  value: number;
  target: string;
  finish: string;
  shift: number;
  blockers: string[];
}

const number = (value: string | number): number => (value === '' ? NaN : Number(value));

interface TrialsProps {
  src: WhatIfSource;
  edits: WhatIfEdit[];
  edit: WhatIfEdit;
  target: string;
  apply: (edit: WhatIfEdit) => void;
  currentValue?: number;
}

function Trials({ src, edits, edit, target, apply, currentValue }: TrialsProps) {
  const L = labels(), field = edit.kind === 'duration' ? 'days' : 'lag', now = currentValue ?? (edit[field] as number | undefined);
  const [lo, low] = useState<number | string>(Math.max(field === 'days' ? 1 : 0, (now || 0) - 10)), [hi, high] = useState<number | string>((now || 0) + 3);
  const [result, set] = useState<TrialEntry[]>([]), [error, fail] = useState('');
  const test = () => {
    try { set(trialSeries(src, edits, edit, number(lo), number(hi), target) as TrialEntry[]); fail(''); }
    catch (e) { fail(e instanceof Error ? e.message : String(e)); set([]); }
  };
  const best = result.filter(v => !v.blockers.length).sort((a, b) => a.target.localeCompare(b.target) || a.finish.localeCompare(b.finish) || Math.abs(a.value - (now || 0)) - Math.abs(b.value - (now || 0)))[0];
  return <details className="wi-trials"><summary>{L.test}</summary><p>{L.trialHint}</p>
    <div className="wi-line"><label>{L.min}<input data-testid="wi-low" type="number" value={lo} onChange={e => { low(e.target.value); set([]); }} /></label><label>{L.max}<input data-testid="wi-high" type="number" value={hi} onChange={e => { high(e.target.value); set([]); }} /></label><button type="button" data-testid="wi-test" onClick={test}>{L.test}</button></div>
    {error && <p role="alert">{error}</p>}
    {result.length > 0 && <><p role="status">{best ? `${L.best}: ${best.value} d · ${pretty(best.target, true)}` : L.nothing}</p>
      <table><thead><tr><th>{L.currentValue}</th><th>{target ? L.watch : L.finish}</th><th>{L.delta}</th><th /></tr></thead><tbody>
        {result.map(r => <tr key={r.value} data-best={r === best} data-testid={'wi-trial-' + r.value}><td>{r.value}</td><td>{pretty(r.target)}</td><td>{r.blockers.length ? <span title={r.blockers.join('\n')}>{L.blocked}</span> : signed(r.shift)}</td>
          <td><button type="button" disabled={!!r.blockers.length || r.value === currentValue} onClick={() => apply({ ...edit, [field]: r.value })}>{L.use}</button></td></tr>)}
      </tbody></table></>}
  </details>;
}

interface SplitRowProps {
  src: WhatIfSource;
  r: WhatIfRow;
  apply: (edit: WhatIfEdit) => void;
}

function SplitRow({ src, r, apply }: SplitRowProps) {
  const L = labels(), [name, set] = useState(''), [compact, pack] = useState(false), [ids, pick] = useState<string[]>([r.id]);
  const lane = src.meta.asPlanned[r.id]?.vessel;
  const rows = src.base.rows.filter(b => src.meta.asPlanned[b.id]?.vessel === lane);
  return <><p>{L.splitHelp}</p><label>{L.newName}<input data-testid="wi-team" value={name} maxLength={80} onChange={e => set(e.target.value)} /></label>
    <div className="wi-split">{rows.map(b => <label className="wi-check" key={b.id}><input type="checkbox" checked={ids.includes(b.id)} onChange={e => pick(e.target.checked ? [...ids, b.id] : ids.filter(i => i !== b.id))} /><span>{pretty(b.start)} · {b.a.name}</span></label>)}</div>
    <label className="wi-check"><input type="checkbox" checked={compact} onChange={e => pack(e.target.checked)} />{L.compact}</label>
    <button type="button" data-testid="wi-split-apply" className="wi-primary" disabled={!ids.length || !name.trim() || ids.length === rows.length} onClick={() => apply({ kind: 'split', name, compact, ids })}>{L.apply} · {ids.length}</button></>;
}

export interface InspectorProps {
  src: WhatIfSource;
  run: WhatIfRun;
  r: WhatIfRow;
  edits: WhatIfEdit[];
  apply: (edit: WhatIfEdit) => void;
  target: string;
  watch: (id: string) => void;
}

export default function Inspector({ src, run, r, edits, apply, target, watch }: InspectorProps) {
  const L = labels(), a = r.a, pred = a.preds[0];
  const [mode, set] = useState<string>(a.dur ? 'duration' : 'logic'), [days, duration] = useState<number | string>(a.dur), [from, choose] = useState<string>(pred?.id || ''), [type, relation] = useState<string>(pred?.type || 'FS'), [lag, gap] = useState<number | string>(pred?.lag || 0);
  const [resource, assign] = useState(''), [replace, swap] = useState('');
  const current = a.preds.find(p => p.id === from && (p.type || 'FS') === type);
  const active = target === r.id;
  const source = src.meta.asPlanned?.[r.id];
  const change: WhatIfEdit = mode === 'duration' ? { kind: 'duration', id: r.id, days: number(days) } : mode === 'assign' ? { kind: 'assign', id: r.id, resource, replace } : { kind: 'link', id: r.id, from, type, lag: number(lag) };
  const disabled = mode === 'duration' ? a.dur === number(days) : mode === 'assign' ? !resource || (a.asg?.length || 0) > 0 : !from || (current && (current.lag || 0) === number(lag));
  const options: Array<'duration' | 'logic' | 'assign' | 'split'> = [...(a.dur ? ['duration' as const] : []), 'logic', ...(a.dur ? ['assign' as const] : []), ...(src.layout === 'gantt' && source?.vessel ? ['split' as const] : [])];
  const prior = run.index.get(from);
  const cal = prior && run.project.calendars[prior.a.cal || run.project.defaultCal];
  const anchor = prior && type === 'FS' && cal?.week?.every(Boolean) && !cal.exceptions?.length && !cal.workExceptions?.length ? addDays(src.day0, run.res.F[from]) : null;
  const choosePred = (id: string, k: string) => { choose(id); relation(k); gap(a.preds.find(p => p.id === id && (p.type || 'FS') === k)?.lag || 0); };
  const use = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (!disabled) apply(change); };
  return <div className="wi-inspector" data-testid="wi-inspector">
    <div className="wi-kicker">{r.id}{source?.row ? `   /   ${src.meta.sheetName} · ${source.row}` : ''}</div><h2>{a.name}</h2>
    <div className="wi-dates">{pretty(r.start, true)} → {pretty(r.end, true)}</div>
    <button className="wi-watch" data-testid="wi-watch" aria-pressed={active} onClick={() => watch(active ? '' : r.id)}>{active ? L.unwatch : L.watchPick}</button>
    {r.locked ? <p>{L.actual}</p> : !a.dur && !a.preds.length ? <p>{L.origin}</p> : <>
      <div className="wi-switch">{options.map(k => <button key={k} aria-pressed={mode === k} data-testid={'wi-mode-' + k} onClick={() => set(k)}>{L[k]}</button>)}</div>
      {mode === 'split' ? <SplitRow {...{ src, r, apply }} /> : <form onSubmit={use}>
        {mode === 'duration' && <label>{L.working}<div className="wi-line"><button type="button" aria-label={L.earlier} onClick={() => duration(Math.max(1, Number(days) - 1))}>−</button><input type="number" required min="1" step="1" value={days} data-testid="wi-days" onChange={e => duration(e.target.value)} /><button type="button" aria-label={L.later} onClick={() => duration(Number(days) + 1)}>+</button></div></label>}
        {mode === 'logic' && <>{a.preds.length ? <div className="wi-preds">{a.preds.map(p => <button type="button" key={p.id + ':' + p.type} aria-pressed={p === current} onClick={() => choosePred(p.id, p.type || 'FS')}>{p.id} · {p.type || 'FS'} {signed(p.lag || 0)}</button>)}</div> : <p>{L.noLinks}</p>}
          <label>{L.dependency}<Select value={from} data-testid="wi-from" onChange={(e: ChangeEvent<HTMLSelectElement>) => choosePred(e.target.value, type)}><option value="">{L.add}</option>{run.rows.filter(b => b !== r).map(b => <option key={b.id} value={b.id}>{b.id} · {b.a.name}</option>)}</Select></label>
          <div className="wi-line"><label>{L.link}<Select options={['FS', 'SS', 'FF', 'SF']} value={type} onChange={(e: ChangeEvent<HTMLSelectElement>) => choosePred(from, e.target.value)} /></label><label>{L.lag}<input required type="number" data-testid="wi-lag" value={lag} onChange={e => gap(e.target.value)} /></label></div>
          {anchor && <label>{L.release}<input data-testid="wi-release" type="date" min={src.day0} value={Number.isInteger(number(lag)) && Math.abs(number(lag)) < run.project.horizon ? addDays(anchor, number(lag)) : ''} onChange={e => gap(e.target.value ? daysBetween(anchor, e.target.value) : '')} /><small>{L.relative}</small></label>}
          {current && a.preds.length > 1 && <button type="button" onClick={() => apply({ kind: 'unlink', id: r.id, from, type })}>{L.remove}</button>}
        </>}
        {mode === 'assign' && (a.asg?.length ? <p>{L.blockedAssignment}</p> : <><p>{L.resourceInfo}</p>
          <label>{L.replace}<Select value={replace} onChange={(e: ChangeEvent<HTMLSelectElement>) => swap(e.target.value)}><option value="">{L.additional}</option>{Object.keys(a.req || {}).map(k => <option key={k} value={k}>{k}</option>)}</Select></label>
          <label>{L.destination}<Select data-testid="wi-assign" value={resource} onChange={(e: ChangeEvent<HTMLSelectElement>) => assign(e.target.value)}><option value="">{L.chooseResource}</option>{run.project.resources.filter(t => !a.req?.[t.id]).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></label></>)}
        <button type="submit" className="wi-primary" data-testid="wi-apply" disabled={!!disabled}>{L.apply}</button>
      </form>}
      {(mode === 'duration' || (mode === 'logic' && from)) && <Trials key={JSON.stringify([mode, target, from, type, change.lag, change.days])} src={src} edits={edits} edit={change} currentValue={mode === 'duration' ? a.dur : current && (current.lag || 0)} target={target} apply={apply} />}
    </>}
  </div>;
}
