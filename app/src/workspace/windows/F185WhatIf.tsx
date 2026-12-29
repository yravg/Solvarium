// F185 What if tab (ALICE parity G25 What If card, G12 solutions scatter; docs/roadmap/alice-parity.md). The card: Describe What's Different,
// Saturate all resources, LABOR / EQUIPMENT counts, MATERIALS stock, RATES values; Run adds the scenario to the list with its working days, cost
// and deltas against the schedule (analysis/alice/whatIf.js). Generate solutions runs the strategy generator (logic/generate.js) and every
// solution is re-scored with the same cost as the scenarios, so all points share one time-vs-cost scatter. Click a point: its card, then Apply.
import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { Sec, Btn, Chip, Check } from './c04kit.tsx';
import { evaluate, whatIf, compare } from '../../analysis/alice/whatIf.js';
import { cashCheck } from '../../analysis/alice/materials.js';
import { histogramGeometry } from '../logic/histogram.js';
import { lockedNames } from '../../analysis/saturateLock.js';
import { generateStrategies } from '../logic/generate.js';

const money = (v: number): string => Math.round(v).toLocaleString('en-GB');
const signed = (v: number, f: (n: number) => string = String): string => (v > 0 ? '+' : v < 0 ? '-' : '') + f(Math.abs(v));

interface ScenarioPoint {
  key: string;
  name: string;
  kind: 'base' | 'scenario' | 'solution';
  ok: boolean;
  finish: number;
  cost: number;
  res?: unknown;
  project: unknown;
  except?: string;
  noop?: boolean;
  caveats?: string[];
  warnings?: string[];
}

interface AliceResource {
  id: string;
  name: string;
  kind?: string;
  cap?: number;
}

interface AliceProject {
  resources: AliceResource[];
  alice?: {
    materials?: { name: string; type?: string; qty?: number }[];
    model?: { pool: { rateList?: { name: string; value?: number }[] } };
  };
  [k: string]: unknown;
}

function Scatter({ points, pick, onPick }: { points: ScenarioPoint[]; pick: string | null; onPick: (k: string) => void }) {
  if (points.length < 2) return null;
  const W = 520, H = 260, P = 40, xs = points.map(p => p.finish), ys = points.map(p => p.cost);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = (v: number) => P + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (W - 2 * P), sy = (v: number) => H - P - (y1 === y0 ? 0.5 : (v - y0) / (y1 - y0)) * (H - 2 * P);
  return (
    <svg width={W} height={H} role="img" aria-label={tr('ws.alice.scatter')} data-testid="f185-scatter" style={{ maxWidth: '100%' }}>
      <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="currentColor" opacity=".4" /><line x1={P} y1={P} x2={P} y2={H - P} stroke="currentColor" opacity=".4" />
      <text x={W / 2} y={H - 8} fontSize="11" textAnchor="middle">{tr('ws.alice.axis_days')}</text>
      <text x={12} y={H / 2} fontSize="11" textAnchor="middle" transform={`rotate(-90 12 ${H / 2})`}>{tr('ws.alice.axis_cost')}</text>
      {points.map((p, i) => (
        <circle key={p.key} cx={sx(p.finish)} cy={sy(p.cost)} r={p.key === pick ? 8 : 6} tabIndex={0} role="button" data-testid={'f185-pt-' + i}
          aria-label={`${p.name}: ${p.finish} ${tr('ws.alice.wd')}, ${money(p.cost)}`} onClick={() => onPick(p.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onPick(p.key); }}
          fill={p.key === 'base' ? 'none' : 'currentColor'} stroke="currentColor" opacity={p.kind === 'solution' ? 0.55 : 0.9} style={{ cursor: 'pointer' }} />))}
    </svg>
  );
}

interface CashCheckResult {
  warnings: { name: string }[];
  limited: { name: string; short: (string | number)[]; weeks: { week: string | number; end: number }[] }[];
}

function CashPanel({ project, res }: { project: AliceProject; res: unknown }) {
  const consumables = ((project.alice && project.alice.materials) || []).filter(m => /^consumable$/i.test(m.type || ''));
  if (!consumables.length) return <Sec title={tr('ws.alice.cash_title')} testid="f185-cash"><p data-testid="f185-cash-none">{tr('ws.alice.cash_none')}</p></Sec>;
  if (!res) return null;
  const chk = cashCheck(project, res) as CashCheckResult;
  return <Sec title={tr('ws.alice.cash_title')} testid="f185-cash">
    {chk.warnings.map(w => <p key={w.name} role="status" data-testid={'f185-cash-warn-' + w.name}>{tr('ws.alice.cash_no_provider', { name: w.name })}</p>)}
    {chk.limited.map(x => {
      const series = x.weeks.map(w => w.end);
      const draw = series.length > 1 && series.every(v => v >= 0) && Math.max(...series) > 0;
      const g = draw ? (histogramGeometry(series, 0, 220, 36) as { bars: { x: number; y: number; w: number; h: number }[] }) : null;
      return <div key={x.name} data-testid={'f185-cash-' + x.name}>
        <h4>{x.name}</h4>
        {x.short.length ? <p data-testid={'f185-cash-short-' + x.name}>{tr('ws.alice.cash_short', { days: x.short.join(', ') })}</p> : <p data-testid={'f185-cash-enough-' + x.name}>{tr('ws.alice.cash_enough')}</p>}
        <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.cash_week')}</th><th>{tr('ws.alice.cash_balance')}</th></tr></thead>
          <tbody>{x.weeks.map(w => <tr key={w.week}><td>{w.week}</td><td>{w.end}</td></tr>)}</tbody></table>
        {g ? <svg width="220" height="36" role="img" aria-label={tr('ws.alice.cash_chart', { name: x.name })} data-testid={'f185-cash-chart-' + x.name}>{g.bars.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="currentColor" />)}</svg> : null}
      </div>;
    })}
  </Sec>;
}

type LeverGroup = 'caps' | 'materials' | 'rates';

interface WhatIfForm {
  name: string;
  saturate: boolean;
  locked: string[];
  caps: Record<string, string>;
  materials: Record<string, string>;
  rates: Record<string, string>;
}

export interface F185WhatIfProps {
  project: AliceProject;
  commit: (project: unknown, label: string) => void;
}

export default function F185WhatIf({ project, commit }: F185WhatIfProps) {
  const base = useMemo<ScenarioPoint>(() => ({ ...(evaluate(project) as Omit<ScenarioPoint, 'key' | 'name' | 'kind' | 'project'>), key: 'base', name: tr('ws.alice.as_scheduled'), kind: 'base', project }), [project]);
  const [form, setForm] = useState<WhatIfForm>({ name: '', saturate: false, locked: [], caps: {}, materials: {}, rates: {} });
  const [list, setList] = useState<ScenarioPoint[]>([]), [pick, setPick] = useState<string | null>(null), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const set = (group: LeverGroup, k: string, v: string) => setForm(f => ({ ...f, [group]: { ...f[group], [k]: v } }));
  const levers = (group: LeverGroup) => Object.fromEntries(Object.entries(form[group]).filter(([, v]) => v !== '' && v != null));
  const run = () => {
    const kept = form.saturate ? (lockedNames(project.resources, form.locked) as string[]) : [];
    const except = kept.length ? tr('ws.alice.sat_except', { names: kept.join(', ') }) : '';
    const s = whatIf(project, { saturate: form.saturate, locked: form.saturate ? form.locked : [], caps: levers('caps'), materials: levers('materials'), rates: levers('rates') }) as unknown as ScenarioPoint & { warnings: string[] };
    if (!s.ok) { setNote(tr('ws.alice.no_plan')); return; }
    const key = 'w' + Date.now();
    const noop = form.saturate && project.resources.length > 0 && project.resources.every(r => form.locked.includes(r.id));
    setList(xs => [...xs, { ...s, key, kind: 'scenario', except, noop, name: form.name.trim() || except || tr('ws.alice.scenario_n', { n: xs.length + 1 }) }]);
    setPick(key); setNote(s.warnings.join('; '));
  };
  const generate = () => {
    setBusy(true);
    setTimeout(() => { // let the busy state paint before the synchronous search
      const g = generateStrategies(project, { budgetMs: 4000, maxStrategies: 8, objective: 'balanced' }) as { strategies: { id: string; project: unknown; caveats?: string[] }[] };
      const sols: ScenarioPoint[] = g.strategies.filter(s => s.id !== 'baseline').map((s, i) => ({ ...(evaluate(s.project) as Omit<ScenarioPoint, 'key' | 'name' | 'kind' | 'project'>), key: 'g' + i, kind: 'solution', name: tr('ws.alice.solution_n', { n: i + 1 }), project: s.project, caveats: s.caveats }));
      setList(xs => [...xs.filter(x => x.kind !== 'solution'), ...sols.filter(s => s.ok)]);
      setNote(sols.length ? '' : tr('ws.alice.no_solutions')); setBusy(false);
    }, 30);
  };
  const points = [base, ...list].filter(p => p.ok);
  const cur = points.find(p => p.key === pick);
  const res = project.resources, rates = (project.alice && project.alice.model && project.alice.model.pool.rateList) || [], mats = ((project.alice && project.alice.materials) || []).filter(m => /^reusable$/i.test(m.type || ''));
  const num = (group: LeverGroup, k: string, label: string, ph?: number) => <label key={k} className="c4-field">{label} <input type="number" min={group === 'caps' ? 1 : 0} step={group === 'rates' ? 'any' : 1} placeholder={String(ph ?? '')} value={form[group][k] ?? ''} onChange={e => set(group, k, e.target.value)} style={{ width: 70 }} data-testid={`f185-wi-${group}-${k}`} /></label>;
  const kinds: [string, (r: AliceResource) => boolean][] = [['labor', r => !r.kind || r.kind === 'crew'], ['equipment', r => r.kind === 'equipment' || r.kind === 'crane']];
  const kept = lockedNames(res, form.locked) as string[];
  return <>
    <CashPanel project={project} res={base.ok ? base.res : null} />
    <Sec title={tr('ws.alice.whatif')} testid="f185-whatif">
      <label className="c4-field">{tr('ws.alice.describe')} <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={tr('ws.alice.describe_ph')} size={36} data-testid="f185-wi-name" /></label>
      <Check checked={form.saturate} onChange={v => setForm(f => ({ ...f, saturate: v }))} label={tr('ws.alice.saturate')} sub={tr('ws.alice.saturate_sub')} testid="f185-wi-saturate" />
      {res.length ? <div role="group" aria-label={tr('ws.alice.keep')} data-testid="f185-locks">{res.map(r => <Check key={r.id} checked={form.locked.includes(r.id)} off={!form.saturate} onChange={v => setForm(f => ({ ...f, locked: v ? [...f.locked, r.id] : f.locked.filter(id => id !== r.id) }))} label={r.name} sub={tr('ws.alice.keep')} testid={'f185-lock-' + r.id} />)}</div> : null}
      {form.saturate && kept.length ? <p data-testid="f185-sat-except">{tr('ws.alice.sat_except', { names: kept.join(', ') })}</p> : null}
      {form.saturate && res.length > 0 && res.every(r => form.locked.includes(r.id)) ? <p role="status" data-testid="f185-sat-noop">{tr('ws.alice.sat_noop')}</p> : null}
      {kinds.map(([k, f]) => { const rs = res.filter(f); return rs.length ? <div key={k}><h4>{tr('ws.alice.lv_' + k)}</h4><div className="c4-row">{rs.map(r => num('caps', r.id, r.name, r.cap))}</div></div> : null; })}
      {mats.length ? <div><h4>{tr('ws.alice.lv_materials')}</h4><div className="c4-row">{mats.map(m => num('materials', m.name, m.name, m.qty))}</div></div> : null}
      {rates.length ? <div><h4>{tr('ws.alice.lv_rates')}</h4><div className="c4-row">{rates.map(r => num('rates', r.name, r.name, r.value))}</div></div> : null}
      <div className="c4-row">
        <Btn kind="primary" data-testid="f185-wi-run" onClick={run}>{tr('ws.alice.run')}</Btn>
        <Btn data-testid="f185-generate" disabled={busy} onClick={generate}>{busy ? tr('ws.alice.generating') : tr('ws.alice.generate')}</Btn>
      </div>
      {note ? <p role="status" data-testid="f185-wi-note">{note}</p> : null}
    </Sec>
    <Sec title={tr('ws.alice.scenarios')} testid="f185-scenarios">
      <Scatter points={points} pick={pick} onPick={setPick} />
      <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.c_scenario')}</th><th>{tr('ws.alice.c_days')}</th><th>{tr('ws.alice.c_cost')}</th><th>{tr('ws.alice.c_delta')}</th><th /></tr></thead>
        <tbody>{points.map(p => { const d = compare(base, p) as { days: number; cost: number }; return (
          <tr key={p.key} aria-selected={p.key === pick} data-testid={'f185-sc-' + p.key}>
            <td><button type="button" className="c4-link" onClick={() => setPick(p.key)}>{p.name}</button>{p.except && p.name !== p.except ? <div>{p.except}</div> : null}{p.kind === 'solution' ? <> <Chip>{tr('ws.alice.solution')}</Chip></> : null}</td>
            <td>{p.finish}</td><td>{money(p.cost)}</td><td>{p.key === 'base' ? '' : `${signed(d.days)} ${tr('ws.alice.wd')}, ${signed(d.cost, money)}`}</td>
            <td>{p.key === 'base' ? null : <Btn onClick={() => setList(xs => xs.filter(x => x.key !== p.key))}>{tr('ws.alice.delete')}</Btn>}</td>
          </tr>); })}</tbody></table>
    </Sec>
    {cur && cur.key !== 'base' ? <Sec title={cur.name} testid="f185-card">
      <p><b>{cur.finish}</b> {tr('ws.alice.wd')} · <b>{money(cur.cost)}</b> · {signed((compare(base, cur) as { days: number; cost: number }).days)} {tr('ws.alice.wd')}, {signed((compare(base, cur) as { days: number; cost: number }).cost, money)}</p>
      {cur.noop ? <p role="status">{tr('ws.alice.sat_noop')}</p> : null}
      {(cur.caveats || []).length ? <ul>{(cur.caveats || []).map(c => <li key={c}>{c}</li>)}</ul> : null}
      <Btn kind="primary" data-testid="f185-card-apply" onClick={() => commit(cur.project, tr('ws.alice.applied_scenario', { name: cur.name }))}>{tr('ws.alice.apply_solution')}</Btn>
    </Sec> : null}
  </>;
}
