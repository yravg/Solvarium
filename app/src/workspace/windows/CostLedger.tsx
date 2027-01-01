import React, { useState, useEffect, useMemo } from 'react';
import {
  collectProjectExpenses,
  readDictionaries,
  upsertCostAccount,
  upsertProjectExpense,
  deleteProjectExpense,
  type DictionaryProject,
} from '../../io/slvDictionaries.ts';
import { engineApi } from '../../engine/engineApi.js';
import { actDays, bucketOf, dayToIso, phaseOf, isoToDay } from '../logic/ctx.js';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { downloadFile } from '../../util/download.ts';
import { csvOf } from './c06kit.tsx';
import { moneyText, r2 } from '../../util/money.ts';
import './costLedger.css';

export const costTab = { v: 'ledger', label: 'Cost accounts & cashflow' };
type Expense = {
  id: string;
  item: string;
  acct: string;
  accrual: string;
  budgeted: number;
  actual: number;
  remaining: number;
};
type Item = { exp?: Expense[]; id: string; name: string; rate?: number; wbs?: string };
type Context = {
  startIso: string;
  project: DictionaryProject & { activities: Item[]; resources: Item[]; currency?: string; name: string };
  byId: Map<string, Item>;
};
type Line = { comp: string; phase: string; plan: number; actual: number; planned: number; daily: [number, number][] };
type Calc = { lines: Line[]; model: { components: { id: string; funding?: boolean }[] } };
type Charge = {
  account: string;
  act: string;
  kind: string;
  resource: string;
  rate: number;
  qty: number;
  actual: number;
  curve: string;
};
type Values = Record<string, number>;
type Ledger = { meta: Record<string, Charge>; caps: Values; baseline?: Values };
type Detail = Charge & { id: string; remaining: number; budget: number; parents: string[]; legacy?: boolean };
type Source = Ledger & { accounts: string[]; charges: Detail[] };
function source(ctx: Context, ledger: Ledger): Source {
  const { costAccounts } = readDictionaries(ctx.project);
  const byId = new Map(costAccounts.map((x) => [x.id, x]));
  const charges: Detail[] = collectProjectExpenses(ctx.project).map((e) => {
    const meta = ledger.meta[e.id];
    const parents: string[] = [];
    const seen = new Set([e.costAccountId]);
    let parent = byId.get(e.costAccountId)?.parentId;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      parents.push(byId.get(parent)?.code || parent);
      parent = byId.get(parent)?.parentId;
    }
    return {
      id: e.id,
      parents,
      account: byId.get(e.costAccountId)?.code || e.costAccountId || 'Unassigned',
      act: e.activityId,
      kind: meta?.kind || e.name,
      resource: meta?.resource || '',
      qty: meta?.qty ?? 1,
      rate: meta?.rate ?? e.budgetedCost,
      actual: e.actualCost,
      budget: e.budgetedCost,
      remaining: e.remainingCost,
      curve: e.accrualType.startsWith('Start')
        ? 'Start'
        : e.accrualType.startsWith('End')
          ? 'End'
          : meta?.curve || 'Linear',
    };
  });
  const ids = new Set(charges.map((x) => x.id));
  for (const a of ctx.project.activities)
    for (const e of a.exp || []) {
      if (ids.has(e.id)) continue;
      charges.push({
        id: e.id,
        legacy: true,
        parents: [],
        account: e.acct || 'Unassigned',
        act: a.id,
        kind: e.item,
        resource: '',
        rate: e.budgeted,
        qty: 1,
        actual: e.actual,
        budget: e.budgeted,
        remaining: e.remaining,
        curve: e.accrual === 'CL_Start' ? 'Start' : e.accrual === 'CL_End' ? 'End' : 'Linear',
      });
    }
  return { ...ledger, accounts: costAccounts.map((c) => c.code), charges };
}
function nextId(prefix: string, rows: { id: string }[]) {
  const used = new Set(rows.map((x) => x.id));
  let n = 1;
  while (used.has(prefix + n)) n++;
  return prefix + n;
}
type Fund = { ledger?: Ledger };
type Props = {
  api: { commit: (next: DictionaryProject, label: string) => { ok: boolean; error?: string } | undefined };
  ctx: Context;
  calc: Calc | null;
  fund: Fund;
  save: (next: Fund, label: string) => void;
  ro: boolean;
  example: boolean;
};
type Totals = { budget: number; actual: number; remaining: number; eac: number };
type Period = { cost: number; cumulative: number; baseline: number; cap: number | null; gap: number };
type Report = {
  project: Totals;
  wbs: Record<string, Totals>;
  accounts: Record<string, Totals>;
  daily: Values;
  periods: Record<string, Period>;
  error?: string;
};
const empty: Ledger = { meta: {}, caps: {} };
function calculate(ctx: Context, calc: Calc, data: Source, kind: string): Report | undefined {
  const periods: Record<string, string> = {};
  const register = (date: string) => {
    periods[date] ??= bucketOf(date, 0, kind).key;
    return date;
  };
  const date = (day: number) => register(dayToIso(ctx.startIso, day));
  const exclude = new Set(calc.model.components.filter((c) => c.funding).map((c) => c.id));
  const scheduled = calc.lines
    .filter((l) => !exclude.has(l.comp))
    .map((l) => ({
      wbs: l.phase || '(project)',
      budget: l.plan,
      actual: l.actual,
      remaining: l.planned,
      daily: l.daily.map(([t, v]) => [date(t), v]),
    }));
  const charges = data.charges.map((c) => {
    const a = ctx.byId.get(c.act);
    return { ...c, rate: c.budget, qty: 1, wbs: phaseOf(a), days: a ? actDays(ctx, a).map(date) : [] };
  });
  Object.keys(data.baseline || {}).forEach(register);
  const dates = Object.keys(periods).sort();
  if (dates.length) {
    const start = dates[0],
      end = isoToDay(start, dates[dates.length - 1]);
    for (let i = 0; i <= end; i += 7) register(dayToIso(start, i));
  }
  const rows = engineApi.fieldsVia(
    'cost_cashflow',
    { periods, scheduled, charges, caps: data.caps, baseline: data.baseline || {} },
    () => [],
  );
  return rows?.[0];
}
function useRust() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void engineApi.load().then(() => setReady(true));
  }, []);
  return ready;
}
type Flows = { expense: { date: string; amount: number }[]; funding: unknown[] };
export function useExpenseFlows(base: Flows, ctx: Context | null, fund: Fund) {
  const ready = useRust();
  return useMemo(() => {
    if (!ready || !ctx) return base;
    const data = source(ctx, fund.ledger || empty);
    if (!data.charges.length) return base;
    const report = calculate(ctx, { lines: [], model: { components: [] } }, { ...data, baseline: undefined }, 'weekly');
    if (!report?.daily) return base;
    const additional = Object.entries(report.daily).map(([date, amount]) => ({ date, amount }));
    return { ...base, expense: base.expense.concat(additional) };
  }, [base, ctx, fund, ready]);
}
function Choice({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {items.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function CostLedger({ api, ctx, calc, fund, save, ro, example }: Props) {
  const ledger = fund.ledger || empty;
  const data = useMemo(() => source(ctx, ledger), [ctx, ledger]);
  const dictionaries = useMemo(() => readDictionaries(ctx.project), [ctx]);
  const ready = useRust();
  const reportRef = React.useRef<HTMLDivElement>(null);
  const [kind, period] = useState('weekly');
  const [account, select] = useState('');
  const [type, setType] = useState('Lump sum');
  const [curve, setCurve] = useState('Linear');
  const [paper, size] = useState('A4');
  const [message, notify] = useState('');
  const [resource, setResource] = useState('');
  const { activities, resources = [], currency = '£', name } = ctx.project;
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money = (v: number) => moneyText(v, currency);
  const selected = resources.find((r) => r.id === resource) || resources[0];
  const result = useMemo(
    () => (ready && calc ? calculate(ctx, calc, data, kind) : undefined),
    [ready, calc, ctx, data, kind],
  );
  if (example) return <p>Choose the project to manage cost accounts.</p>;
  if (!ready) return <p>Loading costs…</p>;
  if (!result) return <p role="alert">Cost accounts require the Rust engine. Enable WebAssembly and reload.</p>;
  const update = (patch: Partial<Ledger>, label: string) => {
    save({ ...fund, ledger: { ...ledger, ...patch } }, label);
    notify('');
  };
  const commit = (next: DictionaryProject, label: string, meta = ledger.meta) => {
    const activities = ctx.project.activities.map((a, i) => ({ ...a, expenses: next.activities?.[i]?.expenses }));
    const outcome = api.commit(
      {
        ...ctx.project,
        activities,
        dictionaries: next.dictionaries,
        costAccounts: next.costAccounts,
        expenses: next.expenses,
        ext: { ...(ctx.project.ext as object), F64: { ...fund, ledger: { ...ledger, meta } } },
      },
      label,
    );
    notify(outcome?.ok === false ? outcome.error || 'Unable to save changes' : '');
  };
  const remove = (id: string) => {
    const meta = { ...ledger.meta };
    delete meta[id];
    commit(deleteProjectExpense(ctx.project, id), 'Remove charge', meta);
  };
  const resourceCost = type === 'Resource';
  const charges = (
    <>
      {data.charges.map((c, i) => (
        <div className="cl-row" key={i}>
          <span>
            {[c.account, c.act, c.kind, c.resource, c.curve, c.qty + ' × ' + c.rate, 'Actual ' + c.actual]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {!c.legacy && (
            <button disabled={ro} onClick={() => remove(c.id)}>
              Remove charge
            </button>
          )}
        </div>
      ))}
    </>
  );
  if (result.error)
    return (
      <>
        <p role="alert">{result.error}</p>
        {charges}
      </>
    );
  const entries = Object.entries(result.periods);
  const min = entries.reduce((m, [, r]) => Math.min(m, r.cumulative, r.baseline), 0);
  const max = entries.reduce((m, [, r]) => Math.max(m, r.cumulative, r.baseline), 1);
  const y = (amount: number) => 150 - (145 * (amount - min)) / (max - min);
  const points = (key: 'cumulative' | 'baseline') =>
    ['0,' + y(0), ...entries.map(([, v], i) => [((i + 1) * 700) / entries.length, y(v[key])].join(','))].join(' ');
  const headings = ['Period', 'Cost', 'Cumulative', 'Baseline', 'Cap', 'Gap'];
  const values = (key: string, r: Period) => [
    key,
    r.cost,
    r.cumulative,
    data.baseline ? r.baseline : null,
    r.cap,
    r.gap,
  ];
  const rows = [
    headings,
    ...entries.map(([key, r]) => values(key, r).map((v) => (typeof v === 'number' ? r2(v) : v))),
  ];
  const totals = (title: string, v: Totals) => (
    <div className="cl-totals" key={title}>
      <strong>{title}</strong>
      {[v.budget, v.actual, v.remaining, v.eac].map((x, i) => (
        <span key={i}>
          {['Budget', 'Actual', 'Remaining', 'At completion'][i]} <b>{money(x)}</b>
        </span>
      ))}
    </div>
  );
  const preview = () => {
    const win = window.open('', '_blank');
    const node = reportRef.current;
    if (!win || !node) {
      notify('Allow pop-ups to preview the report.');
      return;
    }
    const d = win.document;
    d.title = name + ' · Cashflow · ' + paper;
    const style = d.createElement('style');
    style.textContent =
      '@page{size:' +
      paper +
      ' landscape;margin:12mm}body{font:14px system-ui;margin:auto;max-width:95%}svg{width:100%;max-height:35vh}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid;padding:5px;text-align:right}tr{break-inside:avoid}tr[data-over=true]{font-weight:bold}@media print{button{display:none}}';
    d.head.append(style);
    const btn = d.createElement('button');
    btn.textContent = 'Print ' + paper;
    btn.onclick = () => win.print();
    d.body.append(btn, node.cloneNode(true));
  };
  return (
    <section className="cost-ledger">
      <h3>Cost accounts · {currency}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const code = String(new FormData(f).get('code')).trim();
          if (!code || data.accounts.some((x) => x.toLowerCase() === code.toLowerCase())) {
            notify('Enter a unique account code.');
            return;
          }
          commit(
            upsertCostAccount(ctx.project, { id: nextId('CBS-', dictionaries.costAccounts), code, name: code }).project,
            'Add cost account',
          );
          select(code);
          f.reset();
        }}
      >
        <label>
          Account code
          <input name="code" required maxLength={64} disabled={ro} />
        </label>
        <button disabled={ro}>Add account</button>
      </form>
      {message && <p role="alert">{message}</p>}
      {!!data.accounts.length && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const charge = {
              account: String(f.get('account')),
              act: String(f.get('activity')),
              kind: type,
              resource: resourceCost ? selected.id : '',
              rate: Number(f.get('rate')),
              qty: Number(f.get('qty') ?? 1),
              actual: Number(f.get('actual')),
              curve,
            };
            const id = nextId('COST-', data.charges);
            const budgetedCost = engineApi.fieldsVia('expense_amount', [charge.qty, charge.rate], () => [])?.[0];
            if (!Number.isFinite(budgetedCost)) {
              notify('Invalid amount');
              return;
            }
            const costAccountId = dictionaries.costAccounts.find((c) => c.code === charge.account)?.id;
            const next = upsertProjectExpense(ctx.project, {
              id,
              name: [charge.kind, charge.resource].filter(Boolean).join(' '),
              activityId: charge.act,
              costAccountId,
              budgetedCost,
              actualCost: charge.actual,
            }).project;
            commit(next, 'Add activity charge', { ...ledger.meta, [id]: charge });
          }}
        >
          <label>
            Account
            <select
              name="account"
              value={data.accounts.includes(account) ? account : data.accounts[0]}
              onChange={(e) => select(e.target.value)}
            >
              {data.accounts.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Activity
            <select name="activity" required>
              {activities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} · {a.name}
                </option>
              ))}
            </select>
          </label>
          <Choice label="Expense" value={type} items={['Lump sum', 'Per unit', 'Resource']} onChange={setType} />
          {resourceCost && (
            <label>
              Resource
              <select required value={selected?.id || ''} onChange={(e) => setResource(e.target.value)}>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || r.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type !== 'Lump sum' && (
            <label>
              Quantity
              <input name="qty" required type="number" min=".0001" step=".0001" max="1000000000" defaultValue="1" />
            </label>
          )}
          <label>
            {type === 'Lump sum' ? 'Amount' : 'Unit rate'}
            <input
              key={type + selected?.id}
              name="rate"
              required
              type="number"
              min="0"
              step=".01"
              max="1000000000"
              defaultValue={resourceCost ? selected?.rate : undefined}
            />
          </label>
          <label>
            Actual
            <input name="actual" required type="number" min="0" step=".01" max="1000000000000" defaultValue="0" />
          </label>
          <Choice label="Spread" items={['Linear', 'Front', 'Back']} value={curve} onChange={setCurve} />
          <button disabled={ro || (resourceCost && !selected)}>Add charge</button>
        </form>
      )}
      {charges}
      <h3>Project and WBS · F32 plus additional charges</h3>
      {totals('Project', result.project)}
      {Object.entries(result.accounts).map(([k, v]) => totals('CBS ' + k, v))}
      <details>
        <summary>WBS totals</summary>
        {Object.entries(result.wbs).map(([k, v]) => totals(k, v))}
      </details>
      <div className="cl-row">
        <Choice label="Period" value={kind} items={['weekly', 'monthly']} onChange={period} />
        <button
          disabled={ro || !entries.length}
          onClick={() => update({ baseline: result.daily }, 'Capture cost baseline')}
        >
          {data.baseline ? 'Replace baseline' : 'Capture baseline'}
        </button>
        <button onClick={() => downloadFile('cashflow.csv', csvOf(rows), 'text/csv', { stamp: false })}>CSV</button>
        <button onClick={() => downloadFile('cashflow.xlsx', writeXlsx([{ name: 'Cashflow', rows }]), XLSX_MIME)}>
          Excel
        </button>
        <Choice label="Paper" value={paper} items={['A4', 'A3', 'A2', 'A1']} onChange={size} />
        <button onClick={preview}>Preview</button>
      </div>
      <form
        key={kind}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const k = String(f.get('bucket'));
          const caps = { ...data.caps };
          if (f.get('cap') === '') delete caps[k];
          else caps[k] = Number(f.get('cap'));
          update({ caps }, 'Set funding cap');
        }}
      >
        <label>
          Funding period
          <select required name="bucket">
            {entries.map(([k]) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Cap (blank clears)
          <input name="cap" type="number" step=".01" min="0" max="1000000000000" />
        </label>
        <button disabled={ro || !entries.length}>Set cap</button>
      </form>
      <div className="cl-report" ref={reportRef}>
        <h3>
          {name} · {kind} cashflow · {currency}
        </h3>
        <p>Solid line · cumulative cost {data.baseline && ' / Dashed line · saved baseline'}</p>
        <svg
          viewBox="0 0 700 154"
          width="100%"
          aria-label="Cumulative cost"
          role="img"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <line x1="0" x2="700" y1={y(0)} y2={y(0)} strokeOpacity=".3" />
          <polyline points={points('cumulative')} />
          {data.baseline && <polyline strokeDasharray="5 4" points={points('baseline')} />}
        </svg>
        {entries.length > 0 && (
          <p>
            {entries[0][0]} → {entries[entries.length - 1][0]} · Cumulative{' '}
            {money(entries[entries.length - 1][1].cumulative)}{' '}
            {data.baseline && ' / Baseline ' + money(entries[entries.length - 1][1].baseline)}
          </p>
        )}
        <table>
          <thead>
            <tr>
              {headings.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map(([key, r]) => (
              <tr key={key} data-over={r.gap >= 0.005}>
                {values(key, r).map((x, i) => (
                  <td key={i} data-label={headings[i]}>
                    {typeof x === 'number' ? money(x) : (x ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
