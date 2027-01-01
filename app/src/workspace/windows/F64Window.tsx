// F64 Funding, financing, cost of money and currencies (SP-08-08/09/12/13, SP-18-19/21, SP-20-20/21/44/45).
// Funding activities (negative-cost milestones on NET dates) against expense per period, red where expense exceeds funding; cost-constrained
// scheduling that delays work to stay within funding (only components flagged use-in-scheduling count); the cost of money at a monthly rate;
// first-class currencies with dated rates. Data: project.ext.F64. Logic: logic/finance.js, fundingActs.js, constrain.js, over the F32 cost calculation.
import { CostLedger, costTab, useExpenseFlows } from './CostLedger.tsx';
import React from 'react';
import { tr as i18nTr } from '../../i18n/index.js';
import * as C from '../logic/costModel.js';
import * as M from '../logic/materials.js';
import * as FN from '../logic/finance.ts';
import * as FA from '../logic/fundingActs.ts';
import * as X from '../logic/constrain.ts';
import * as G from '../logic/costCentres.ts';
import * as FS from '../logic/fundingSchedule.ts';
import * as CR from '../logic/cashFlowReport.ts';
import * as CT from '../logic/currencyTable.ts';
import { dayToIso, fmtDate, isoToDay } from '../logic/ctx.js';
import { useViewer } from './c03ui.tsx';
import { useSchedule, useExt, Kpi, Chip, Btn, Del, Sec, Tabs, Seg, Check, Num, Txt, Sel, DateCell, Err, ticks, kfmt, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import { finishDayOf } from '../../util/finishDay.js';
import type { WinWindowProps } from './winApi.ts';

const EX_START: any = '2009-05-11';

export default function F64Window({ api, props }: WinWindowProps) {
  const t: any = api.t;
  const S: any = useSchedule(api);
  const [fund, save] = useExt(api, 'F64', FN.normalizeFunding);
  const [cost, saveCost] = useExt(api, 'F32', C.normalizeModel);
  const [cents] = useExt(api, 'F58', G.normalizeCentres);
  const [mats] = useExt(api, 'F59', M.normalizeMaterials);
  const [tab, setTab] = React.useState(props && props.tab === 'cash' ? 'cash' : 'funding'), [per, setPer] = React.useState('week'), [by, setBy] = React.useState('source'), [source, setSource] = React.useState('project');
  const [msg, setMsg] = React.useState<any>(null), [note, setNote] = React.useState<any>(null);
  const [nt, setNt] = React.useState({ date: '', amount: '', name: '' }), [gen, setGen] = React.useState({ count: '6', every: 'week', total: '' });
  const [com, setCom] = React.useState({ src: 'typed', text: '10912, 31336, 44448, 46536' });
  const [nc, setNc] = React.useState({ code: '', symbol: '' }), [nr, setNr] = React.useState({ cur: '', date: '', rate: '' });
  const [cview, setCview] = React.useState('table'), [xd, setXd] = React.useState(''), [nrow, setNrow] = React.useState({ date: '', vals: {} });
  const example: any = source === 'example', viewer: any = useViewer(api), ro: any = example || viewer, [rowErr, setRowErr] = React.useState<any>(null);
  const ctx: any = S.ctx, project: any = S.project, E: any = api.engine();
  const exFund: any = React.useMemo(() => FN.houseAFunding(), []);
  const exCur: any = React.useMemo(() => ({ ...FN.normalizeFunding(null), ...FN.houseACurrencies(), tranches: exFund.funding.map((f: any) => ({ ...f, act: null })), rate: 10 }), [exFund]);
  const F: any = example ? exCur : fund;
  const startIso: any = example ? EX_START : S.startIso;
  const calc: any = React.useMemo(() => (ctx && !example ? C.calcModel(cost, ctx, { materials: mats }) : null), [cost, ctx, mats, example]);
  const baseFlows: any = React.useMemo(() => {
    if (example) return { funding: exFund.funding.map((f: any) => ({ date: f.date, amount: f.amount })), expense: exFund.expense };
    return calc ? FA.fundingExpense(calc, cost, fund, dayToIso, S.startIso, !!(project && project.spiderSource)) : { funding: [], expense: [] }; // a Spider file: a negative cost is money in, as in the F18 funding limit
  }, [example, calc, cost, fund, S.startIso, exFund, project]);
  const fe: any = useExpenseFlows(baseFlows, example ? null : ctx, fund);
  const kind: any = 'week';
  const rows: any = React.useMemo(() => FN.fundingVsExpense(fe.funding, fe.expense, kind), [fe, kind]);
  const edit: any = (fn: any, label: any) => {
    if (example) return t('ws.cost.example_ro');
    const r: any = fn(fund);
    if (r && r.ok === false) { setMsg(r.error); return r.error; }
    setMsg(null); save(r && r.model ? r.model : r, label || t('ws.fin.title')); return null;
  };
  if (!ctx) return <div className="c6" data-testid="f64"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const cur: any = (project && project.currency) || '£';
  const base: any = example ? 'BRL' : FN.baseCodeOf(fund, project && project.currency);
  const symbol: any = example ? 'R$' : cur;
  // MONEY-01: every amount on this screen carries the currency code - the one canonical notation shared by all cost screens.
  const money = (v: any) => moneyText(v, cur);
  const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));

  // ---------------- funding vs expense
  const runs: any = FN.shortfallRuns(rows);
  const renderCharts: any = () => {
    const W: any = 1000, H: any = 250, L: any = 56, R: any = 36, T: any = 18, B: any = 30, iw: any = W - L - R, ih: any = H - T - B, n: any = rows.length;
    const max: any = Math.max(1, ...rows.map((r: any) => Math.max(r.fundCum, r.expCum))), tk: any = ticks(0, max, 4), top: any = tk.list[tk.list.length - 1] || max;
    const x: any = (i: any) => L + (n > 1 ? i * iw / (n - 1) : iw / 2), y: any = (v: any) => T + ih - (v / top) * ih;
    const fl: any = rows.map((r: any, i: any) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(r.fundCum).toFixed(1)).join(' '), el: any = rows.map((r: any, i: any) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(r.expCum).toFixed(1)).join(' ');
    const fills: any = runs.map((rn: any) => { const a = rows.slice(rn.from, rn.to + 1); if (a.length === 1) { const r0 = a[0], xx = x(rn.from); return 'M' + (xx - 5) + ',' + y(r0.expCum) + ' L' + (xx + 5) + ',' + y(r0.expCum) + ' L' + (xx + 5) + ',' + y(r0.fundCum) + ' L' + (xx - 5) + ',' + y(r0.fundCum) + ' Z'; } return a.map((r: any, k: any) => (k ? 'L' : 'M') + x(rn.from + k).toFixed(1) + ',' + y(r.expCum).toFixed(1)).join(' ') + ' ' + a.map((r: any, k: any) => 'L' + x(rn.to - k).toFixed(1) + ',' + y(a[a.length - 1 - k].fundCum).toFixed(1)).join(' ') + ' Z'; });
    const shorts: any = rows.filter((r: any) => r.short), first: any = shorts[0], worst: any = shorts.slice().sort((a: any, b: any) => a.flowCum - b.flowCum)[0];
    const W2: any = 1000, H2: any = 170, T2: any = 14, B2: any = 24, ih2: any = H2 - T2 - B2;
    const maxP: any = Math.max(1, ...rows.map((r: any) => Math.abs(r.flowPeriod)), ...rows.map((r: any) => Math.abs(r.flowCum))), y2: any = (v: any) => T2 + ih2 / 2 - (v / maxP) * (ih2 / 2), bw: any = n ? iw / n : iw;
    return (
      <Sec title={t('ws.fin.chart')} sub={t('ws.fin.chart_sub', { cur: symbol })} testid="f64-chart-sec">
        {!rows.length ? <div className="c6-note" data-testid="f64-empty">{t('ws.fin.no_data')}</div> : (<>
          <svg className="c6-chart" viewBox={'0 0 ' + W + ' ' + H} data-testid="f64-chart" role="img" aria-label={t('ws.fin.chart')}>
            {tk.list.map((v: any) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--track)" /><text x={L - 5} y={y(v) + 3} textAnchor="end">{kfmt(v)}</text></g>)}
            {fills.map((d: any, i: any) => <path key={i} d={d} fill="var(--bad)" opacity=".28" data-testid="f64-red-fill" />)}
            <path d={fl} fill="none" stroke="var(--ink)" strokeWidth="2" /><path d={el} fill="none" stroke="var(--bad)" strokeWidth="2" />
            {rows.map((r: any, i: any) => <g key={r.key}><circle cx={x(i)} cy={y(r.fundCum)} r="3" fill="var(--ink)" /><circle cx={x(i)} cy={y(r.expCum)} r="3" fill="#fff" stroke="var(--bad)" strokeWidth="1.6" /><text x={x(i)} y={H - 10} textAnchor="middle">{r.label}</text></g>)}
            {first ? <text x={x(rows.indexOf(first)) + 8} y={y(first.expCum) - 8} className="red">{first.label}: {t('ws.fin.expense')} {money0(first.expCum)} &gt; {t('ws.fin.funding_l')} {money0(first.fundCum)}</text> : null}
            {worst && worst !== first ? <text x={x(rows.indexOf(worst)) - 8} y={y(worst.expCum) - 10} textAnchor="end" className="red">{worst.label}: {t('ws.fin.expense')} {money0(worst.expCum)} &gt; {t('ws.fin.funding_l')} {money0(worst.fundCum)}</text> : null}
          </svg>
          <div className="c6-legend"><span><i style={{ background: 'var(--ink)' }} />{t('ws.fin.funding_cum')}</span><span><i style={{ background: 'var(--bad)' }} />{t('ws.fin.expense_cum')}</span><span><i style={{ background: 'var(--bad)', opacity: .35 }} />{t('ws.fin.above')}</span></div>
          <svg className="c6-chart" viewBox={'0 0 ' + W2 + ' ' + H2} data-testid="f64-cash-chart" role="img" aria-label={t('ws.fin.cash_flow')} style={{ marginTop: 6 }}>
            <line x1={L} x2={W2 - R} y1={y2(0)} y2={y2(0)} stroke="var(--line-2)" />
            {rows.map((r: any, i: any) => <g key={r.key}><rect x={L + bw * i + bw * .2} width={bw * .6} y={r.flowPeriod >= 0 ? y2(r.flowPeriod) : y2(0)} height={Math.abs(y2(r.flowPeriod) - y2(0))} fill={r.flowPeriod >= 0 ? 'var(--ok)' : 'var(--bad)'} /><text x={L + bw * i + bw / 2} y={r.flowPeriod >= 0 ? y2(r.flowPeriod) - 3 : y2(r.flowPeriod) + 10} textAnchor="middle" className={r.flowPeriod < 0 ? 'red' : ''}>{r.flowPeriod > 0 ? '+' : ''}{Math.round(r.flowPeriod)}</text></g>)}
            <path d={rows.map((r: any, i: any) => (i ? 'L' : 'M') + (L + bw * i + bw / 2) + ',' + y2(r.flowCum)).join(' ')} fill="none" stroke="var(--ink)" strokeDasharray="5 3" strokeWidth="1.6" />
          </svg>
          <div className="c6-legend"><span><i style={{ background: 'var(--bad)' }} />{t('ws.fin.cash_period')}</span><span><i style={{ background: 'var(--ink)' }} />{t('ws.fin.cash_cum')}</span></div>
          <table className="c6-tbl" style={{ marginTop: 8 }} data-testid="f64-table"><thead><tr><th>{t('ws.fin.week_ending')}</th><th className="n">{t('ws.fin.funding_cum')}</th><th className="n">{t('ws.fin.expense_cum')}</th><th className="n">{t('ws.fin.cash_cum')}</th><th className="n">{t('ws.fin.cash_period')}</th><th>{t('ws.fin.status')}</th></tr></thead>
            <tbody>{rows.map((r: any) => <tr key={r.key} data-testid={'f64-row-' + r.end}><td className="c6-mono">{r.label}</td><td className="n">{money0(r.fundCum)}</td><td className="n">{money0(r.expCum)}</td><td className={'n' + (r.flowCum < 0 ? ' c6-bad' : '')}><b>{money0(r.flowCum)}</b></td><td className={'n' + (r.flowPeriod < 0 ? ' c6-bad' : '')}>{money0(r.flowPeriod)}</td><td><Chip kind={r.short ? 'bad' : 'good'}>{r.short ? t('ws.fin.short') : t('ws.fin.funded')}</Chip></td></tr>)}</tbody></table>
          <div className="c6-note" style={{ marginTop: 6 }} data-testid="f64-summary">{t('ws.fin.summary', { n: rows.filter((r: any) => r.short).length, of: rows.length })}</div>
        </>)}
      </Sec>
    );
  };

  const setFund: any = (fn: any, label: any) => edit(fn, label);
  const linkAll: any = () => {
    if (example) return;
    const r: any = FA.linkTranches(project, cost, fund, S.startIso);
    if (!r.added.length) { setNote(t('ws.fin.nothing_to_link')); return; }
    const next: any = { ...r.project, ext: { ...(project.ext || {}), F32: r.cost, F64: r.fund } };
    const res: any = api.commit(next, t('ws.fin.link'));
    if (!res.ok) setMsg(res.error); else { setMsg(null); setNote(t('ws.fin.linked', { n: r.added.length })); }
  };
  const dropTranche: any = (tr: any) => {
    if (tr.act) { const r = FA.unlinkTranche(project, cost, fund, tr.id); const res = api.commit({ ...r.project, ext: { ...(project.ext || {}), F32: r.cost, F64: r.fund } }, t('ws.fin.remove_tranche')); if (!res.ok) setMsg(res.error); } else edit((m: any) => ({ ok: true, model: FN.removeTranche(m, tr.id) }), t('ws.fin.remove_tranche'));
  };
  const renderTranches: any = () => (
    <Sec title={t('ws.fin.activities')} sub={t('ws.fin.activities_sub')} testid="f64-activities"
      right={<>{example ? null : <Btn onClick={linkAll} disabled={!fund.tranches.some((x: any) => !x.act)} testid="f64-link">{t('ws.fin.link')}</Btn>}</>}>
      <table className="c6-tbl" data-testid="f64-tranches"><thead><tr><th>{t('ws.fin.id')}</th><th>{t('ws.fin.activity')}</th><th>NET</th><th className="n">{t('ws.fin.cost_neg')}</th><th>{t('ws.fin.in_schedule')}</th><th aria-label={i18nTr('ws.au.col_actions')} /></tr></thead><tbody>
        {F.tranches.map((tr: any) => (
          <tr key={tr.id} data-testid={'f64-tranche-' + tr.id}><td className="c6-mono"><b>{tr.id}</b></td>
            <td style={{ minWidth: 200 }}><Txt value={tr.name} disabled={example} onCommit={(v: any) => setFund((m: any) => FN.updateTranche(m, tr.id, { name: v }), t('ws.fin.edit'))} /></td>
            <td><DateCell value={tr.date} disabled={example} testid={'f64-date-' + tr.id} onCommit={(d: any) => setFund((m: any) => FN.updateTranche(m, tr.id, { date: d }), t('ws.fin.edit'))} /></td>
            <td className="n"><Num value={-tr.amount} dec={2} grouped width={110} disabled={example} testid={'f64-amount-' + tr.id} onCommit={(v: any) => setFund((m: any) => FN.updateTranche(m, tr.id, { amount: v == null ? 0 : Math.abs(v) }), t('ws.fin.edit'))} /></td>
            <td className="c6-mono">{tr.act ? <Chip kind="good">{tr.act}</Chip> : <span className="c6-muted">–</span>}</td>
            <td>{example ? null : <Del title={t('ws.cost.remove')} testid={'f64-del-' + tr.id} onClick={() => dropTranche(tr)} />}</td></tr>
        ))}
        {!F.tranches.length ? <tr><td colSpan={6} className="c6-note">{t('ws.fin.none')}</td></tr> : null}
      </tbody></table>
      <Err text={msg} testid="f64-msg" />{note ? <div className="c6-ok" style={{ marginTop: 6 }} data-testid="f64-note">{note}</div> : null}
      {!example ? (<>
        <div className="c6-row" style={{ marginTop: 8 }}>
          <input className="c6-in text" style={{ width: 150, border: '1px solid var(--line-2)' }} placeholder={t('ws.fin.activity')} value={nt.name} onChange={(e: any) => setNt((x: any) => ({ ...x, name: e.target.value }))} data-testid="f64-new-name" />
          <input type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={nt.date} onChange={(e: any) => setNt((x: any) => ({ ...x, date: e.target.value }))} data-testid="f64-new-date" title={t('ws.tipfix.new_date')} />
          <input className="c6-in n" style={{ width: 110, border: '1px solid var(--line-2)' }} placeholder={t('ws.fin.amount')} value={nt.amount} onChange={(e: any) => setNt((x: any) => ({ ...x, amount: e.target.value }))} data-testid="f64-new-amount" />
          <Btn onClick={() => { const r = setFund((m: any) => FN.addTranche(m, { date: nt.date, amount: nt.amount, ...(nt.name ? { name: nt.name } : {}) }), t('ws.fin.add')); if (!r) setNt({ date: '', amount: '', name: '' }); }} testid="f64-add">+ {t('ws.fin.tranche')}</Btn>
        </div>
        <div className="c6-row" style={{ marginTop: 8 }}>
          <span className="c6-lbl">{t('ws.fin.generate')}</span>
          <input className="c6-in n" style={{ width: 54, border: '1px solid var(--line-2)' }} aria-label={t('ws.fin.generate')} value={gen.count} onChange={(e: any) => setGen((g: any) => ({ ...g, count: e.target.value }))} data-testid="f64-gen-count" />
          <Seg value={gen.every} onChange={(v: any) => setGen((g: any) => ({ ...g, every: v }))} options={[{ v: 'week', label: t('ws.fin.weekly') }, { v: 'month', label: t('ws.fin.monthly') }]} testid="f64-gen-every" />
          <input className="c6-in n" style={{ width: 120, border: '1px solid var(--line-2)' }} placeholder={t('ws.fin.total_expense', { n: money0(fe.expense.reduce((s: any, e: any) => s + e.amount, 0)) })} value={gen.total} onChange={(e: any) => setGen((g: any) => ({ ...g, total: e.target.value }))} data-testid="f64-gen-total" />
          <Btn onClick={() => { const total = gen.total === '' ? fe.expense.reduce((s: any, e: any) => s + e.amount, 0) : +gen.total; const tr = FN.generateTranches({ startIso: S.startIso, count: +gen.count, every: gen.every, total }); if (!tr.length) { setMsg(t('ws.fin.gen_bad')); return; } edit((m: any) => ({ ok: true, model: tr.reduce((mm: any, x: any) => (FN.addTranche(mm, x).model || mm), m) }), t('ws.fin.generate')); }} testid="f64-gen">{t('ws.fin.generate_btn')}</Btn>
        </div>
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.fin.link_note')}</div>
      </>) : null}
    </Sec>
  );

  // ---------------- cash flow (PRD 8.2, CST-004): funding against expense per period, the balance, the shortfall, the derived Cash Flow centre
  const renderCash: any = () => {
    const r: any = CR.cashFlowReport(fe.funding, fe.expense, per), warn: any = CR.cashFlowWarnings(r, { limited: !example && !!fund.constrained })[0];
    const items: any = example ? fe.funding.map((f: any) => ({ ...f, source: FS.TRANCHE_SOURCE, centre: '' })) : FS.tagFunding(fe.funding, cost, cents), grp: any = FS.fundingByPeriod(items, per, by);
    const exportCsv: any = () => download(api, 'cash_flow_' + per + '.csv', csvOf(CR.cashFlowRows(r, [t('ws.fin.period_end'), t('ws.fin.funding_l'), t('ws.fin.expense'), t('ws.fin.net'), t('ws.fin.funding_cum'), t('ws.fin.expense_cum'), t('ws.fin.cash_cum'), t('ws.fin.shortfall')], t('ws.cost.total'))));
    const label: any = (g: any) => g || t('ws.fin.no_centre');
    return (
      <Sec title={t('ws.fin.cash_title')} sub={t('ws.fin.cash_sub', { cur: symbol })} testid="f64-cash"
        right={<><Seg value={per} onChange={setPer} options={[{ v: 'week', label: t('ws.fin.weekly') }, { v: 'month', label: t('ws.fin.monthly') }]} testid="f64-cash-per" /><Btn onClick={exportCsv} disabled={!r.rows.length} testid="f64-cash-csv">{t('ws.fin.export_csv')}</Btn></>}>
        {!r.rows.length ? <div className="c6-note" data-testid="f64-cash-empty">{t('ws.fin.no_data')}</div> : (<>
          <div className="c6-kpis">
            <Kpi label={t('ws.fin.k_min')} value={money0(r.minBalance.value) + ' · ' + r.minBalance.label} testid="f64-cash-min" />
            <Kpi label={t('ws.fin.k_first')} value={r.firstNegative ? r.firstNegative.label : '–'} testid="f64-cash-first" />
            <Kpi label={t('ws.fin.k_peak')} value={money0(r.shortfall.peak) + ' · ' + t('ws.fin.k_periods', { n: r.shortfall.periods })} testid="f64-cash-peak" />
            <Kpi label={t('ws.fin.k_final')} value={money0(r.totals.balance)} testid="f64-cash-final" />
            <Kpi label={t('ws.fin.k_centre')} value={money0(r.centre.cashFlow) + ' (' + t('ws.fin.k_spider', { v: money0(r.centre.spider) }) + ')'} testid="f64-cash-centre" />
          </div>
          {warn ? <div className="c6-err" style={{ marginTop: 8 }} role="alert" data-testid="f64-cash-warn">{t('ws.fin.cash_warn', { end: fmtDate(warn.end), n: warn.periods, peak: money0(warn.peak) })}{warn.limited ? ' ' + t('ws.fin.cash_limited') : ''}</div> : <div className="c6-ok" style={{ marginTop: 8 }} data-testid="f64-cash-ok">{t('ws.fin.cash_ok')}</div>}
          <table className="c6-tbl" style={{ marginTop: 8 }} data-testid="f64-cash-table"><thead><tr><th>{t('ws.fin.period_end')}</th><th className="n">{t('ws.fin.funding_l')}</th><th className="n">{t('ws.fin.expense')}</th><th className="n">{t('ws.fin.net')}</th><th className="n">{t('ws.fin.cash_cum')}</th><th className="n">{t('ws.fin.shortfall')}</th></tr></thead>
            <tbody>{r.rows.map((x: any) => <tr key={x.key} data-testid={'f64-cash-row-' + x.end}><td className="c6-mono">{x.label}</td><td className="n">{money0(x.funding)}</td><td className="n">{money0(x.expense)}</td><td className={'n' + (x.net < 0 ? ' c6-bad' : '')}>{money0(x.net)}</td><td className={'n' + (x.balance < 0 ? ' c6-bad' : '')}><b>{money0(x.balance)}</b></td><td className={'n' + (x.shortfall > 0 ? ' c6-bad' : '')}>{money0(x.shortfall)}</td></tr>)}
              <tr className="tot"><td>{t('ws.cost.total')}</td><td className="n">{money0(r.totals.funding)}</td><td className="n">{money0(r.totals.expense)}</td><td className="n">{money0(r.totals.balance)}</td><td className="n">{money0(r.totals.balance)}</td><td className="n">{money0(r.shortfall.peak)}</td></tr></tbody></table>
          <div className="c6-row" style={{ marginTop: 12 }}><span className="c6-lbl">{t('ws.fin.funding_by')}</span><Seg value={by} onChange={setBy} options={[{ v: 'source', label: t('ws.fin.by_source') }, { v: 'centre', label: t('ws.fin.by_centre') }]} testid="f64-cash-by" /></div>
          {grp.rows.length ? <table className="c6-tbl" style={{ marginTop: 6 }} data-testid="f64-cash-by-table"><thead><tr><th>{t('ws.fin.period_end')}</th>{grp.groups.map((g: any) => <th key={g} className="n">{label(g)}</th>)}<th className="n">{t('ws.cost.total')}</th><th className="n">{t('ws.fin.funding_cum')}</th></tr></thead>
            <tbody>{grp.rows.map((x: any) => <tr key={x.key}><td className="c6-mono">{x.label}</td>{grp.groups.map((g: any) => <td key={g} className="n">{money0(x.by[g])}</td>)}<td className="n">{money0(x.total)}</td><td className="n">{money0(x.cum)}</td></tr>)}
              <tr className="tot"><td>{t('ws.cost.total')}</td>{grp.groups.map((g: any) => <td key={g} className="n">{money0(grp.totalBy[g])}</td>)}<td className="n">{money0(grp.total)}</td><td /></tr></tbody></table> : null}
          <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.fin.cash_note')}</div>
        </>)}
      </Sec>
    );
  };

  // ---------------- cost of money
  const monthly: any = (() => {
    if (example || com.src === 'typed') return com.text.split(/[\s,;]+/).map((x: any) => +x.replace(/,/g, '')).filter((x: any) => isFinite(x) && x > 0);
    const map: any = new Map(); for (const e of fe.expense) { const d = isoToDay(S.startIso, e.date); map.set(d, (map.get(d) || 0) + e.amount); }
    return FN.monthlyCumulative(map, S.startIso).map((r: any) => r.cum);
  })();
  const rate: any = example ? 10 : fund.rate;
  const com1: any = FN.costOfMoney(monthly, rate);
  const renderMoney: any = () => {
    const last: any = com1.length ? com1[com1.length - 1].cumFin : 0;
    const tr: any = example || (com.src === 'typed' && monthly.join() === '10912,31336,44448,46536') ? FN.digitTransposition(14768.92, last) : { transposed: false };
    return (
      <Sec title={t('ws.fin.cost_of_money')} sub={t('ws.fin.cost_of_money_sub')} testid="f64-money">
        <div className="c6-row" style={{ marginBottom: 8 }}>
          <span className="c6-lbl">{t('ws.fin.rate')}</span><Num value={rate} dec={4} width={70} disabled={example} testid="f64-rate" onCommit={(v: any) => setFund((m: any) => ({ ok: true, model: { ...m, rate: v == null ? 0 : v } }), t('ws.fin.rate'))} /><span>% {t('ws.fin.per_month')}</span>
          {example ? null : <Seg value={com.src} onChange={(v: any) => setCom((c: any) => ({ ...c, src: v }))} options={[{ v: 'project', label: t('ws.fin.src_plan') }, { v: 'typed', label: t('ws.fin.src_typed') }]} testid="f64-money-src" />}
        </div>
        {!example && com.src === 'typed' ? <div className="c6-row" style={{ marginBottom: 8 }}><span className="c6-lbl">{t('ws.fin.cum_costs')}</span><input className="c6-in text" style={{ flex: 1, border: '1px solid var(--line-2)', fontFamily: 'var(--font-mono)' }} value={com.text} onChange={(e: any) => setCom((c: any) => ({ ...c, text: e.target.value }))} data-testid="f64-money-text" /></div> : null}
        <div className="c6-eq">{t('ws.fin.formula_money')}</div>
        <table className="c6-tbl" style={{ marginTop: 8 }} data-testid="f64-money-table"><thead><tr><th>{t('ws.fin.month')}</th><th className="n">{t('ws.fin.cum_cost')}</th><th className="n">{t('ws.fin.instalment')}</th><th className="n">{t('ws.fin.cum_fin')}</th></tr></thead>
          <tbody>{com1.map((r: any) => <tr key={r.n} data-testid={'f64-money-' + r.n}><td className="c6-mono">{r.n}</td><td className="n">{money0(r.cum)}</td><td className="n">{money(r.instalment)}</td><td className="n"><b>{money(r.cumFin)}</b></td></tr>)}
            {!com1.length ? <tr><td colSpan={4} className="c6-note">{t('ws.fin.no_data')}</td></tr> : null}</tbody></table>
        {tr.transposed ? <div className="c6-row" style={{ marginTop: 8 }} data-testid="f64-book"><Chip kind="warn">{t('ws.fin.book_prints', { v: '14,768.92' })}</Chip><span className="c6-note">{t('ws.fin.transposition', { v: money(last) })}</span></div> : null}
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.fin.money_note')}</div>
      </Sec>
    );
  };

  // ---------------- currencies
  const reporting: any = example ? 'BRL' : (F.reporting || base), reportDate: any = example ? '2009-06-22' : (F.reportDate || S.startIso);
  const currencies: any = F.currencies;
  const dxd: any = (React as any).useDeferredValue(xd || reportDate); // the preview follows the export date one render behind, so a slow recalculation shows the skeleton instead of freezing the field
  const addRate: any = (c: any) => { if (!nr.date || !(+nr.rate > 0)) { setMsg(t('ws.fin.rate_bad')); return; } const r = setFund((m: any) => FN.updateCurrency(m, c.id, { rates: [...c.rates, { date: nr.date, rate: +nr.rate }] }), t('ws.fin.edit_rates')); if (!r) setNr({ cur: '', date: '', rate: '' }); };
  // a new base re-expresses every rate; a component with no currency meant the old base, so it is tagged with it and keeps its meaning
  const rebase: any = (code: any) => {
    const r: any = FN.setBase(fund, code, base);
    if (!r.ok) { setMsg(r.error); return; }
    setMsg(null);
    saveCost({ ...cost, components: cost.components.map((c: any) => (c.currency ? c : { ...c, currency: base })) }, t('ws.fin.base'));
    save({ ...r.model, reporting: fund.reporting || base }, t('ws.fin.base'));
  };
  // F-01: the dated rate table writes the same currencies[].rates the pills do (logic/currencyTable.js refuses a bad row with `errors` keys)
  // the refusal sits next to the New row fields, which it outlines red (CT.badFields), not in the window-wide message line
  const tableEdit: any = (r: any, label: any, vals: any) => { if (ro) return false; if (r.ok) { setRowErr(null); setFund(() => r, label); return true; } setRowErr({ text: r.errors.map((k: any) => t('ws.fin.err_' + k, { date: nrow.date })).join(' '), bad: vals ? CT.badFields(r.errors, vals) : { date: false, codes: [] } }); return false; };
  const addRow: any = () => { if (ro) return; if (tableEdit(CT.addRateRow(fund, nrow.date, nrow.vals), t('ws.fin.edit_rates'), nrow.vals)) setNrow({ date: '', vals: {} }); };
  const exportWarn: any = () => example ? [{ comp: 'C6', multiplier: -3.234, text: t('ws.fin.export_warning', { name: 'FUN', mult: '-3.234' }) }] : FN.exportMultiplierWarnings(cost, base).map((w: any) => ({ ...w, text: t('ws.fin.export_warning', { name: (cost.components.find((c: any) => c.id === w.comp) || {}).code, mult: w.multiplier }) }));
  const warnBox: any = (warn: any) => warn.length ? <div className="c6-row c6-callout" style={{ marginTop: 8, alignItems: 'flex-start' }} data-testid="f64-export-warning"><Chip kind="warn">{t('ws.fin.warning')}</Chip><span>{warn.map((w: any) => w.text).join(' ')}</span></div> : null;
  const fld: any = (bad: any) => (bad ? { border: '1px solid var(--bad)', background: 'var(--bad-soft)' } : { border: '1px solid var(--line-2)' }); // inline, because the field's own border style would hide the .bad class
  const renderRateTable: any = () => {
    const xo: any = FN.exportOptsOf(fund), setXo: any = (patch: any) => setFund((m: any) => ({ ok: true, model: { ...m, exportOpts: { ...FN.exportOptsOf(m), ...patch } } }), t('ws.fin.xo_label'));
    const T: any = CT.rateTable(currencies, base, reportDate), exportDate: any = xd || reportDate, pending: any = dxd !== exportDate, P: any = example ? null : CT.multiplierPreview(cost, base, currencies, dxd, { onError: xo.onError });
    const stChip: any = { base: undefined, sign: undefined, kept: 'warn', error: 'bad' };
    const csvNow: any = () => { const csv = viewer ? null : CT.multipliersCsv(P, exportDate); if (csv) download(api, 'multipliers-' + exportDate + '.csv', csv); };
    const bad: any = P ? P.rows.filter((r: any) => r.status === 'error') : [];
    return (
      <div className="c6-cols f01" data-testid="f64-rate-grid">
        <Sec title={t('ws.fin.dated_title')} sub={t('ws.fin.per_unit', { base })} testid="f64-dated" right={T.noRate.map((code: any) => <Chip key={code} kind="bad" testid={'f64-norate-' + code}>{t('ws.fin.no_rates_chip', { code })}</Chip>)}>
          {!currencies.length ? <><div className="c6-note" data-testid="f64-dated-empty">{t('ws.fin.no_foreign')}</div><div className="c6-row" style={{ marginTop: 6 }}><Btn kind="sm" disabled={ro} onClick={() => { const el = document.querySelector('[data-testid="f64-cur-new-code"]'); if (el) (el as any).focus(); }} testid="f64-dated-add">+ {t('ws.fin.currency')}</Btn></div><div className="c6-note">{t('ws.fin.base_locked')}</div></> : (<>
            <table className="c6-tbl" aria-describedby="f64-legend" data-testid="f64-dated-table"><thead><tr><th><span className="sr-only">{t('ws.fin.in_force')}</span></th><th>{t('ws.fin.col_date')}</th>{T.codes.map((c: any) => <th key={c} className="n">{c}</th>)}</tr></thead><tbody>
              {T.rows.map((r: any) => (
                <tr key={r.date} className={r.inForce ? 'sel' : ''} data-testid={'f64-row-' + r.date}>
                  <td className="mk">{r.inForce ? <><span aria-hidden="true">{'▶'}</span><span className="sr-only">{t('ws.fin.in_force')}</span></> : null}</td><td className="c6-mono">{fmtDate(r.date)}</td>
                  {T.codes.map((code: any) => {
                    const x: any = r.cells[code], label: any = t('ws.fin.rate_cell', { code, date: fmtDate(r.date) });
                    const hint: any = x.kind === 'carried' ? '↳ ' + x.value : x.kind === 'first' ? '↰ ' + x.value : t('ws.fin.no_rate');
                    return <td key={code} className="n"><input key={code + r.date + x.kind + x.value} className={'c6-in n' + (x.kind === 'own' ? '' : ' carry')} defaultValue={x.kind === 'own' ? x.value : ''} placeholder={hint} disabled={ro}
                      aria-label={label + (x.kind === 'carried' ? ', ' + t('ws.fin.carried_sr') : x.kind === 'first' ? ', ' + t('ws.fin.first_sr') : '')}
                      title={x.kind === 'carried' ? t('ws.fin.carried_tip', { date: x.from }) : x.kind === 'first' ? t('ws.fin.first_tip') : undefined} data-testid={'f64-cell-' + code + '-' + r.date}
                      onBlur={(e: any) => { if (e.target.value.trim() !== (x.kind === 'own' ? String(x.value) : '')) tableEdit(CT.setRateCell(fund, code, r.date, e.target.value), t('ws.fin.edit_rates'), { [code]: e.target.value }); }}
                      onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }} /></td>;
                  })}
                </tr>))}
            </tbody></table>
            {example ? null : <>
              <div className="c6-row" style={{ marginTop: 8 }}><label className="c6-lbl" htmlFor="f64-nd">{t('ws.fin.new_row')}</label><input id="f64-nd" type="date" className={'c6-in' + (rowErr && rowErr.bad.date ? ' bad' : '')} style={{ width: 140, ...fld(rowErr && rowErr.bad.date) }} aria-label={t('ws.fin.new_row_date')} aria-invalid={rowErr && rowErr.bad.date ? 'true' : undefined} aria-describedby={rowErr ? 'f64-row-err' : undefined} disabled={viewer} value={nrow.date} onChange={(e: any) => setNrow((x: any) => ({ ...x, date: e.target.value }))} data-testid="f64-nd" /></div>
              <div className="c6-row" style={{ marginTop: 8 }}>{T.codes.map((code: any) => <input key={code} className={'c6-in n' + (rowErr && rowErr.bad.codes.includes(code) ? ' bad' : '')} aria-invalid={rowErr && rowErr.bad.codes.includes(code) ? 'true' : undefined} aria-describedby={rowErr ? 'f64-row-err' : undefined} disabled={viewer} style={{ width: 70, ...fld(rowErr && rowErr.bad.codes.includes(code)) }} placeholder={code} aria-label={t('ws.fin.rate_cell', { code, date: nrow.date || t('ws.fin.new_row') })} value={(nrow.vals as any)[code] || ''} onChange={(e: any) => setNrow((x: any) => ({ ...x, vals: { ...x.vals, [code]: e.target.value } }))} data-testid={'f64-nv-' + code} />)}
                <Btn kind="sm" onClick={addRow} disabled={viewer} testid="f64-addrow">{t('ws.fin.add_row')}</Btn></div>
              {rowErr ? <div className="c6-err" id="f64-row-err" role="alert" data-testid="f64-row-err">{rowErr.text}</div> : null}</>}
            <p className="c6-note" id="f64-legend"><span aria-hidden="true">{'▶'}</span> {t('ws.fin.legend')}</p></>)}
        </Sec>
        {P ? (
          <Sec title={t('ws.fin.mult_title')} sub={t('ws.fin.mult_sub')} testid="f64-mult">
            <div className="c6-row" style={{ marginBottom: 6 }}><label className="c6-lbl" htmlFor="f64-xd">{t('ws.fin.export_date')}</label><input id="f64-xd" type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={exportDate} onChange={(e: any) => { if (e.target.value) setXd(e.target.value); }} data-testid="f64-xd" />
              <Chip testid="f64-mult-n">{t('ws.fin.n_components', { n: P.counts.components })}</Chip>{P.counts.kept ? <Chip kind="warn" testid="f64-mult-kept">{t('ws.fin.n_kept', { n: P.counts.kept })}</Chip> : null}{P.counts.errors ? <Chip kind="bad" testid="f64-mult-err">{t('ws.fin.n_errors', { n: P.counts.errors })}</Chip> : null}</div>
            {pending ? <div aria-busy="true" data-testid="f64-mult-loading"><div className="c6-skel" /><div className="c6-skel short" /><div className="c6-note" role="status">{t('ws.fin.mult_loading', { date: fmtDate(exportDate) })}</div></div> : <table className="c6-tbl" data-testid="f64-mult-table"><thead><tr><th>{t('ws.fin.m_comp')}</th><th>{t('ws.fin.m_cur')}</th><th className="n">{t('ws.fin.m_unit')}</th><th className="n">{t('ws.fin.m_rate')}</th><th className="n">{t('ws.fin.m_mult')}</th><th>{t('ws.fin.m_status')}</th></tr></thead><tbody>
              {P.rows.map((r: any) => <tr key={r.comp} className={r.status === 'error' ? 'err' : ''} data-testid={'f64-mult-' + r.code}><td><b className="c6-mono">{r.code}</b> {r.name}</td><td className="c6-mono">{r.currency}</td><td className="n">{r.unitCost.toFixed(3)}</td><td className="n">{r.rate == null ? '–' : r.rate.toFixed(4)}</td><td className="n"><b>{r.multiplier == null ? '–' : r.multiplier.toFixed(4)}</b></td><td><Chip kind={stChip[r.status]}>{t('ws.fin.st_' + r.status)}</Chip></td></tr>)}
            </tbody></table>}
            <div className="c6-row" style={{ marginTop: 8 }}><Btn onClick={csvNow} disabled={P.blocked || viewer || pending} aria-describedby={P.blocked ? 'f64-why' : undefined} testid="f64-mult-csv">{t('ws.fin.mult_csv')}</Btn>
              {P.blocked ? <span className="c6-note" id="f64-why" data-testid="f64-mult-why">{t('ws.fin.mult_blocked', { list: bad.map((r: any) => r.code + ' (' + r.currency + ')').join(', '), n: bad.length })}</span> : null}
              {viewer ? <span className="c6-note" data-testid="f64-mult-viewer">{t('ws.fin.mult_viewer')}</span> : null}
              {bad.length && !P.blocked ? <span className="c6-note" data-testid="f64-mult-listed">{t('ws.fin.xo_listed', { list: bad.map((r: any) => r.code + ' (' + r.currency + ')').join(', '), n: bad.length })}</span> : null}</div>
            <div className="c6-row" style={{ marginTop: 10, alignItems: 'flex-start', flexWrap: 'wrap' }} role="group" aria-label={t('ws.fin.xo_label')} data-testid="f64-xo">
              <div><Check checked={xo.apply} onChange={(v: any) => setXo({ apply: v })} label={t('ws.fin.xo_apply')} testid="f64-xo-apply" /><div className="c6-note" id="f64-xo-apply-help">{t('ws.fin.xo_apply_help')}</div></div>
              <div role="group" aria-label={t('ws.fin.xo_err')} aria-describedby="f64-xo-err-help"><span className="c6-lbl">{t('ws.fin.xo_err')}</span>
                <Seg value={xo.onError} onChange={(v: any) => setXo({ onError: v })} options={[{ v: 'block', label: t('ws.fin.xo_err_block') }, { v: 'list', label: t('ws.fin.xo_err_list') }]} testid="f64-xo-err" /><div className="c6-note" id="f64-xo-err-help">{t('ws.fin.xo_err_help')}</div></div>
            </div>
            {warnBox(exportWarn())}
          </Sec>) : null}
      </div>
    );
  };
  const renderCurrencies: any = () => {
    const warn: any = exportWarn();
    const codes: any = [...new Set([base, ...currencies.map((c: any) => c.code)])];
    const totals: any = !example && calc ? Object.values(calc.components).map((r: any) => { const comp = cost.components.find((c: any) => c.id === r.id); const cc = comp && comp.currency || base; const cv = FN.convert(r.total, cc, reporting, reportDate, currencies, base); return { r, comp, cc, cv }; }).filter((x: any) => Math.abs(x.r.total) > 0.004) : [];
    const rep: any = totals.reduce((s: any, x: any) => s + (x.cv.amount || 0), 0);
    return (
      <div data-testid="f64-currencies">
        <div className="c6-row" style={{ marginBottom: 8 }}>
          <span className="c6-lbl">{t('ws.fin.base')}</span><Sel value={base} options={codes.map((c: any) => ({ v: c, label: c }))} disabled={ro || !currencies.length} onChange={rebase} width={90} testid="f64-base" describedby={!example && !currencies.length ? 'f64-base-why' : undefined} />
          <span className="c6-lbl">{t('ws.fin.reporting')}</span><Sel value={reporting} options={codes.map((c: any) => ({ v: c, label: c }))} disabled={ro} onChange={(v: any) => setFund((m: any) => ({ ok: true, model: { ...m, reporting: v } }), t('ws.fin.reporting'))} width={90} testid="f64-reporting" />
          <span className="c6-lbl">{t('ws.fin.rate_date')}</span><DateCell width={150} value={reportDate} disabled={ro} testid="f64-report-date" onCommit={(d: any) => setFund((m: any) => ({ ok: true, model: { ...m, reportDate: d } }), t('ws.fin.rate_date'))} />
          <Chip testid="f64-report-chip">{t('ws.fin.rates_of', { date: fmtDate(reportDate) })}</Chip>
          <span className="c6-grow" /><span className="c6-lbl">{t('ws.fin.view')}</span><Seg value={cview} options={[{ v: 'table', label: t('ws.fin.view_table') }, { v: 'pills', label: t('ws.fin.view_pills') }]} onChange={setCview} testid="f64-view" />
        </div>
        {!example && !currencies.length ? <div className="c6-note" id="f64-base-why" data-testid="f64-base-why" style={{ marginBottom: 8 }}>{t('ws.fin.base_why')}</div> : null}
        {viewer ? <div className="c6-note" style={{ marginBottom: 8 }} data-testid="f64-viewer">{t('ws.fin.viewer_note')}</div> : null}
        {cview === 'table' ? <div style={{ marginBottom: 10 }}>{renderRateTable()}</div> : null}
        <Sec title={t('ws.fin.currencies')} sub={t('ws.fin.currencies_sub')}>
        <table className="c6-tbl" data-testid="f64-cur-table"><thead><tr><th>{t('ws.fin.code')}</th><th>{t('ws.fin.symbol')}</th><th>{t('ws.fin.used_for')}</th><th>{t('ws.fin.rate_table', { base })}</th><th aria-label={i18nTr('ws.au.col_actions')} /></tr></thead><tbody>
          <tr data-testid={'f64-cur-' + base}><td className="c6-mono"><b>{base}</b></td><td>{symbol}</td><td className="c6-muted">{t('ws.fin.base_cur')}</td><td className="c6-muted">1</td><td /></tr>
          {currencies.map((c: any) => (
            <tr key={c.id} data-testid={'f64-cur-' + c.code}><td className="c6-mono"><b>{c.code}</b></td><td><Txt value={c.symbol} width={50} disabled={ro} onCommit={(v: any) => setFund((m: any) => FN.updateCurrency(m, c.id, { symbol: v }), t('ws.fin.edit'))} /></td>
              <td><Txt value={c.usedFor} disabled={ro} onCommit={(v: any) => setFund((m: any) => FN.updateCurrency(m, c.id, { usedFor: v }), t('ws.fin.edit'))} /></td>
              <td>{cview === 'table' ? <Chip>{c.rates.length === 1 ? t('ws.fin.rates_count_one') : t('ws.fin.rates_count', { n: c.rates.length })}</Chip> : c.rates.map((r: any, i: any) => <span key={i} className="c6-pill" data-testid={'f64-rate-' + c.code + '-' + r.date}>{fmtDate(r.date)} · {r.rate}{ro ? null : <button type="button" aria-label={t('ws.cost.remove')} onClick={() => setFund((m: any) => FN.updateCurrency(m, c.id, { rates: c.rates.filter((_: any, j: any) => j !== i) }), t('ws.fin.edit_rates'))}>×</button>}</span>)}
                {ro || cview === 'table' ? null : (nr.cur === c.id ? <span className="c6-row" style={{ gap: 4, display: 'inline-flex' }}><input type="date" className="c6-in" style={{ width: 130, border: '1px solid var(--line-2)' }} value={nr.date} onChange={(e: any) => setNr((x: any) => ({ ...x, date: e.target.value }))} data-testid="f64-newrate-date" /><input className="c6-in n" style={{ width: 70, border: '1px solid var(--line-2)' }} value={nr.rate} placeholder="2.81" onChange={(e: any) => setNr((x: any) => ({ ...x, rate: e.target.value }))} data-testid="f64-newrate-value" /><Btn kind="sm" onClick={() => addRate(c)} testid="f64-newrate-add">+</Btn></span> : <Btn kind="sm" onClick={() => setNr({ cur: c.id, date: '', rate: '' })} testid={'f64-addrate-' + c.code}>+ {t('ws.fin.rate_btn')}</Btn>)}</td>
              <td>{ro ? null : <Del title={t('ws.cost.remove')} onClick={() => setFund((m: any) => ({ ok: true, model: FN.removeCurrency(m, c.id) }), t('ws.fin.remove_cur'))} />}</td></tr>
          ))}
        </tbody></table>
        {!ro ? <div className="c6-row" style={{ marginTop: 8 }}><input className="c6-in" style={{ width: 80, border: '1px solid var(--line-2)' }} placeholder="EUR" value={nc.code} onChange={(e: any) => setNc((x: any) => ({ ...x, code: e.target.value }))} data-testid="f64-cur-new-code" /><input className="c6-in" style={{ width: 60, border: '1px solid var(--line-2)' }} placeholder="€" value={nc.symbol} onChange={(e: any) => setNc((x: any) => ({ ...x, symbol: e.target.value }))} />
          <Btn onClick={() => { const r = setFund((m: any) => FN.addCurrency(m, { code: nc.code.trim(), symbol: nc.symbol }, base), t('ws.fin.add_cur')); if (!r) setNc({ code: '', symbol: '' }); }} testid="f64-cur-add">+ {t('ws.fin.currency')}</Btn></div> : null}
        <Err text={msg} testid="f64-msg" />
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.fin.currency_note')}</div>
        {example ? (
          <div className="c6-row" style={{ marginTop: 10, alignItems: 'stretch', gap: 12 }} data-testid="f64-eur-box">
            <div className="c6-kpi" style={{ flex: 1 }}><span>{t('ws.fin.formula_total_eur')}</span><b data-testid="f64-eur-formula">27,368.58</b></div><div style={{ alignSelf: 'center', fontSize: 18 }}>≠</div>
            <div className="c6-kpi" style={{ flex: 1 }}><span>{t('ws.fin.centre_total_brl')}</span><b data-testid="f64-eur-centre">-55,000.00</b></div>
          </div>) : null}
        {example ? <div className="c6-note" style={{ marginTop: 6 }} data-testid="f64-noconv">{t('ws.fin.not_converted')}</div> : null}
        {cview !== 'table' || example ? warnBox(warn) : null}
        {totals.length ? (
          <table className="c6-tbl" style={{ marginTop: 8 }} data-testid="f64-report-table"><thead><tr><th>{t('ws.cost.component')}</th><th>{t('ws.cost.currency')}</th><th className="n">{t('ws.cost.total')}</th><th className="n">{reporting}</th></tr></thead><tbody>
            {totals.map((x: any) => <tr key={x.r.id}><td>{x.comp.code} {x.comp.name}</td><td className="c6-mono">{x.cc}</td><td className="n">{money(x.r.total)}</td><td className="n">{x.cv.error ? <span className="c6-bad">{x.cv.error}</span> : money(x.cv.amount)}</td></tr>)}
            <tr className="tot"><td colSpan={3}>{t('ws.cost.total')} · {t('ws.fin.rates_of', { date: fmtDate(reportDate) })}</td><td className="n" data-testid="f64-report-total">{money(rep)}</td></tr></tbody></table>) : null}
        </Sec>
      </div>
    );
  };

  // ---------------- cost-constrained scheduling
  const flagged: any = cost.components.filter((c: any) => c.sched && !c.funding);
  const fundingDays: any = React.useMemo(() => FN.fundingSchedule(fund, S.startIso, Math.ceil((ctx.cpm.makespan || 100) * 2 + 60)), [fund, S.startIso, ctx]);
  const prev: any = React.useMemo(() => {
    if (example || !E || !fundingDays.length || (project.activities.length > 800)) return null;
    try { return X.delayToFit({ E, project, startIso: S.startIso, violation: X.fundingViolation({ costModel: cost, materials: mats, funding: fundingDays }) }); } catch (e: any) { return { ok: false, error: String(e && e.message || e) }; }
  }, [fundingDays, cost, mats, project, example]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyC: any = () => {
    if (!prev || !prev.ok) return;
    const res: any = api.commit({ ...prev.project, ext: { ...(project.ext || {}), F64: { ...fund, constrained: true, applied: X.appliedOf(prev) } } }, t('ws.fin.constrained'));
    if (!res.ok) setMsg(res.error); else { setMsg(null); setNote(t('ws.fin.switched_on', { n: prev.delays.length })); }
  };
  const offC: any = () => {
    const back: any = X.undoDelays(project, fund.applied);
    const res: any = api.commit({ ...back, ext: { ...(project.ext || {}), F64: { ...fund, constrained: false, applied: [] } } }, t('ws.fin.constrained_off'));
    if (!res.ok) setMsg(res.error); else { setMsg(null); setNote(t('ws.fin.switched_off')); }
  };
  const renderConstrained: any = () => {
    if (example) {
      const d: any = FN.deferExpense(rows), lastRow: any = rows[rows.length - 1];
      return (
        <Sec title={t('ws.fin.constrained_title')} sub={t('ws.fin.example_defer')} testid="f64-constrained">
          <table className="c6-tbl" data-testid="f64-defer-table"><thead><tr><th>{t('ws.fin.week_ending')}</th><th className="n">{t('ws.fin.expense')}</th><th className="n">{t('ws.fin.spent')}</th><th className="n">{t('ws.fin.carried')}</th></tr></thead><tbody>
            {d.rows.map((r: any, i: any) => <tr key={r.key}><td className="c6-mono">{r.label}</td><td className="n">{money0(rows[i].expense)}</td><td className="n">{money0(r.spent)}</td><td className={'n' + (r.backlog > 0 ? ' c6-bad' : '')}>{money0(r.backlog)}</td></tr>)}</tbody></table>
          <div className={d.closed ? 'c6-ok' : 'c6-err'} style={{ marginTop: 8 }} data-testid="f64-defer-result">{d.closed ? t('ws.fin.defer_closed', { weeks: d.periodsDeferred, last: lastRow.label }) : t('ws.fin.gap_open', { gap: money0(d.gap), last: lastRow.label })}</div>
          <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.fin.example_defer_note')}</div>
        </Sec>
      );
    }
    const on: any = !!fund.constrained, p: any = prev, base0: any = ctx.cpm, aft: any = p && p.ok ? p.cpm : null;
    return (
      <Sec title={t('ws.fin.constrained_title')} sub={on ? t('ws.bal.applied') : t('ws.bal.not_applied')} testid="f64-constrained"
        right={on ? <Btn kind="primary" onClick={offC} testid="f64-switch-off">{t('ws.bal.switch_off')}</Btn> : null}>
        <div className="c6-row" style={{ marginBottom: 8 }}><span className="c6-lbl">{t('ws.fin.counted')}</span>{flagged.map((c: any) => <Chip key={c.id} kind="good">{c.code}</Chip>)}{!flagged.length ? <span className="c6-note">{t('ws.fin.none_flagged')}</span> : null}<span className="c6-note">{t('ws.fin.counted_note')}</span></div>
        {!fundingDays.length ? <div className="c6-note" data-testid="f64-no-funding">{t('ws.fin.no_funding')}</div> : p && !p.ok ? <Err text={p.error} /> : p ? (
          <>
            <table className="c6-tbl" data-testid="f64-prev-table"><thead><tr><th aria-label={i18nTr('ws.au.col_actions')} /><th className="n">{t('ws.bal.off_today')}</th><th className="n">{t('ws.bal.on_preview')}</th></tr></thead><tbody>
              <tr><td>{t('ws.bal.duration')}</td><td className="n">{base0.makespanWd != null ? base0.makespanWd + ' ' + t('ws.cost.wd') : '–'}</td><td className="n" data-testid="f64-prev-dur">{aft.makespanWd != null ? aft.makespanWd + ' ' + t('ws.cost.wd') : '–'}</td></tr>
              <tr><td>{t('ws.bal.finish_date')}</td><td className="n">{fmtDate(dayToIso(S.startIso, finishDayOf(base0.makespan)))}</td><td className="n">{fmtDate(dayToIso(S.startIso, finishDayOf(aft.makespan)))}</td></tr>
              <tr><td>{t('ws.fin.delays')}</td><td className="n">0</td><td className="n" data-testid="f64-prev-delays">{p.delays.length}</td></tr></tbody></table>
            {p.delays.map((d: any) => <div key={d.act} className="c6-note" style={{ marginTop: 4 }} data-testid={'f64-prev-text-' + d.act}>{t('ws.fin.waits', { act: d.act, date: fmtDate(dayToIso(S.startIso, Math.floor(aft.S[d.act]))) })}</div>)}
            {p.unresolved.map((u: any, i: any) => <div key={i} className="c6-err" style={{ marginTop: 6 }} data-testid="f64-gap">{t('ws.fin.gap_report', { reason: u.reason, gap: u.gap != null ? money0(u.gap) : '–', day: dayToIso(S.startIso, u.day) })}</div>)}
            {!p.unresolved.length && !p.delays.length ? <div className="c6-ok" style={{ marginTop: 6 }} data-testid="f64-within">{t('ws.fin.within')}</div> : null}
            <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.constrained_note')}</div>
            {!on ? <div className="c6-row" style={{ marginTop: 8 }}><Btn kind="primary" onClick={applyC} disabled={!p.delays.length} testid="f64-switch-on">{t('ws.bal.switch_on')}</Btn><span className="c6-note">{t('ws.bal.keep_off')}</span></div> : null}
          </>
        ) : null}
        {on && fund.applied.length ? <div className="c6-note" style={{ marginTop: 8 }} data-testid="f64-applied">{t('ws.bal.applied_list')}: {fund.applied.map((d: any) => d.act + ' ' + fmtDate(dayToIso(S.startIso, d.from)) + ' → ' + fmtDate(dayToIso(S.startIso, d.to))).join(' · ')}</div> : null}
      </Sec>
    );
  };

  const tabs: any = [costTab, { v: 'funding', label: t('ws.fin.tab_funding') }, { v: 'cash', label: t('ws.fin.tab_cash') }, { v: 'money', label: t('ws.fin.tab_money') }, { v: 'currencies', label: t('ws.fin.tab_currencies') }, { v: 'constrained', label: t('ws.fin.tab_constrained') }];
  return (
    <div className="c6" data-testid="f64">
      <div className="c6-head"><span className="c6-title">{t('ws.fin.title')}</span><span className="c6-sub">{example ? 'House A · R$ · ' + t('ws.fin.weekly_periods') : (project && project.name) + ' · ' + cur}</span><span className="c6-grow" />
        <Chip kind={fund.constrained && !example ? 'good' : ''} testid="f64-state">{t('ws.fin.constrained')}: {fund.constrained && !example ? t('ws.bal.on') : t('ws.bal.off_default')}</Chip>
        <Seg testid="f64-source" value={source} onChange={setSource} options={[{ v: 'project', label: t('ws.cost.src_project') }, { v: 'example', label: t('ws.cost.src_example') }]} /></div>
      {example ? <div className="c6-banner"><div className="c6-ro" data-testid="f64-example-note">{t('ws.fin.example_note')}</div></div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} prefix="f64-tab" />
      <div className="c6-body">
        {tab === costTab.v ? <CostLedger {...{api, ctx, calc, fund, save, ro, example}} /> : tab === 'funding' ? <>{renderCharts()}{renderTranches()}</> : tab === 'cash' ? renderCash() : tab === 'money' ? renderMoney() : tab === 'currencies' ? renderCurrencies() : renderConstrained()}
      </div>
    </div>
  );
}
