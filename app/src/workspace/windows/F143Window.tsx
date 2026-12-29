// F143 Rate forecast and benchmark (XLG-224..230; boards 75 and 76). Forecast: earned vs planned from the L3-14 DPRs, the rate alarm strip,
// the finish by rolling 7 / profile P50 / P10-P90 band and the HO-PC33 margin (cdRules timeToCd), the weekly rate report and the actuals sent
// to an R15 draft only (api.setExt('F143')). Benchmark: weather-adjusted rate by month, pairs on one basis (a factor or blocked), the tender
// estimate from the frozen profile with its range, lessons tagged to rates and questions on the profile with basis and source.
import React, { useMemo, useState } from 'react';
import { ROOT, PANE, GRID2, Tabs, Kpis, Kpi, Sec, Table, Btn, Basis, BASIS, Err, Note, muted, useAppRev } from './F140Kit.tsx';
import { earnedVsPlanned, rateAlarm, forecastFinish, weeklyReport, actualsToDraft } from '../../analysis/xlg/rateForecast.js';
import { monthRate, benchmark, tenderEstimate, lessonsForTender, askProfile } from '../../analysis/xlg/rateBench.js';
import { L314_DAYS, L314, HERON, R14, PROD_H_BY_MONTH, FACTORS, BENCH_PAIRS, TENDER_T07, LESSONS, KESTREL_LINE_TABLE, WEEK37_DSV, RISK_MODEL_ROW13, demoLibrary } from '../../analysis/xlg/rateDemo.js';
import { useHostView } from '../logic/hostView.js';

const TABS = ['forecast', 'benchmark'];
const DATA_DATE = '2026-09-14';
const WEEK = { from: '2026-09-07', to: '2026-09-13' };

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface ForecastMethodRow {
  id: string;
  rate: number;
  basis: string | null;
  days: number;
  finish: string;
  milestone: string;
  margin: number;
  source: string;
}

interface ForecastBundle {
  ev: { rows: { avg3: number; [k: string]: unknown }[]; rolling7: number; earned: number; planned: number; earnedPct: number; completePct: number };
  al: { states: string[]; events: Record<string, unknown>[] };
  ff: { rows: ForecastMethodRow[]; band: { from: string; to: string } };
}

function forecastOf(): ForecastBundle {
  const ev = earnedVsPlanned(L314_DAYS, { planRate: R14.rate, planStart: R14.planStart, total: L314.joints }) as ForecastBundle['ev'];
  const al = rateAlarm(ev.rows, HERON.p10) as ForecastBundle['al'];
  const ff = forecastFinish({ remaining: L314.joints - ev.earned, dataDate: DATA_DATE, plan: 'r14', milestone: R14.milestone, methods: [
    { id: 'r14', rate: R14.rate, basis: null, source: 'R14 held rate' }, { id: 'rolling7', rate: ev.rolling7, basis: 'calendar day', source: 'DPR-151..157' },
    { id: 'p50', rate: HERON.p50, basis: 'calendar day', source: HERON.profile + ' R-H04' }, { id: 'p90', rate: HERON.p90, basis: 'calendar day', source: HERON.profile + ' R-H04' },
    { id: 'p10', rate: HERON.p10, basis: 'calendar day', source: HERON.profile + ' R-H04' }] }) as ForecastBundle['ff'];
  return { ev, al, ff };
}

export interface F143Api {
  t: TranslateFn;
  setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: string } | undefined;
}

function Forecast({ api, t }: { api: F143Api; t: TranslateFn }) {
  const { ev, al, ff } = useMemo(forecastOf, []);
  const wk = weeklyReport(L314_DAYS, WEEK) as { joints: number; perDay: number; perProdH: number; u: number }, rem = L314.joints - ev.earned;
  const [err, setErr] = useState(''), [msg, setMsg] = useState('');
  const p50 = ff.rows.find(r => r.id === 'p50')!, last = ev.rows[ev.rows.length - 1], on = al.states[al.states.length - 1] === 'on' || al.states[al.states.length - 1] === 'raised';
  const draft = actualsToDraft(L314_DAYS, { total: L314.joints, remainingDays: p50.days, target: 'R15 draft' }) as { actualStart: string; firstDpr: string; pct: number; remainingDays: number };
  const send = () => {
    setErr(''); setMsg('');
    const r = api.setExt('F143', { actuals: { ...draft, activity: 'F2-PL14-20', base: 'R14' }, at: DATA_DATE }, t('ws.xlgrates.actuals_label'));
    if (r && r.ok === false) setErr(r.error || t('ws.xlgrates.refused')); else setMsg(t('ws.xlgrates.actuals_sent', { s: draft.actualStart, p: draft.pct, d: draft.remainingDays }));
  };
  const fmtRow = (r: ForecastMethodRow) => ({ ...r, method: t('ws.xlgrates.m_' + r.id), basisChip: <Basis t={t} basis={r.basis || ''} />, margin: (r.margin > 0 ? '+' : '') + r.margin + ' d' });
  return (
    <div style={PANE} data-testid="f143-forecast">
      <Kpis testid="f143-strip">
        <Kpi label={t('ws.xlgrates.k_avg3')} value={last.avg3} sub={on ? t('ws.xlgrates.alarm_on', { p: HERON.p10 }) : t('ws.xlgrates.alarm_off', { p: HERON.p10 })} testid="f143-k-avg3" />
        <Kpi label={t('ws.xlgrates.k_rolling')} value={ev.rolling7} sub={t('ws.xlgrates.jts_day')} testid="f143-k-rolling" />
        <Kpi label={t('ws.xlgrates.k_earned')} value={ev.earnedPct + ' %'} sub={t('ws.xlgrates.k_earned_sub', { e: ev.earned, p: ev.planned })} testid="f143-k-earned" />
        <Kpi label={R14.milestone.id} value={p50.margin + ' d'} sub={t('ws.xlgrates.k_ms_sub', { d: p50.milestone, r: R14.milestone.required })} testid="f143-k-ms" />
      </Kpis>
      <Table testid="f143-alarms" caption={t('ws.xlgrates.alarm_events')} cols={[['date', t('ws.xlgrates.date')], ['kind', t('ws.xlgrates.state')], ['avg3', t('ws.xlgrates.k_avg3')]]} rows={al.events} empty={t('ws.xlgrates.no_alarm')} />
      <Sec title={t('ws.xlgrates.earned', { line: L314.line })} right={<Basis t={t} basis={BASIS.cal} />} testid="f143-earned">
        <Table testid="f143-days" cols={[['date', t('ws.xlgrates.date')], ['dpr', 'DPR'], ['qty', t('ws.xlgrates.joints')], ['cum', t('ws.xlgrates.cum')], ['planCum', t('ws.xlgrates.plan_cum')], ['earnedPct', '%'], ['prodMin', t('ws.xlgrates.prod_min')], ['avg3', t('ws.xlgrates.k_avg3')], ['flag', t('ws.xlgrates.flag')], ['alarm', t('ws.xlgrates.alarm')]]}
          rows={ev.rows.map((r, i) => ({ ...r, alarm: al.states[i] }))} empty="" />
        <div data-testid="f143-earned-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.earned_sum', { e: ev.earned, p: ev.planned, pct: ev.earnedPct, c: ev.completePct, j: L314.joints.toLocaleString('en-GB') })}</div>
      </Sec>
      <Sec title={t('ws.xlgrates.forecast', { n: rem })} testid="f143-finish">
        <Table testid="f143-methods" cols={[['method', t('ws.xlgrates.method')], ['rate', t('ws.xlgrates.jts_day')], ['basisChip', t('ws.xlgrates.basis')], ['days', t('ws.xlgrates.days')], ['finish', t('ws.xlgrates.finish')], ['milestone', R14.milestone.id], ['margin', t('ws.xlgrates.margin')], ['source', t('ws.xlgrates.source')]]}
          rows={ff.rows.map(fmtRow)} empty="" />
        <div data-testid="f143-band" style={{ fontSize: 12 }}>{t('ws.xlgrates.band', { a: ff.band.from, b: ff.band.to, r: R14.milestone.required })}</div>
        <div style={muted}>{t('ws.xlgrates.risk_row13', { s: RISK_MODEL_ROW13 })}</div>
      </Sec>
      <div style={GRID2}>
        <Sec title={t('ws.xlgrates.weekly', { w: 37 })} testid="f143-week">
          <div data-testid="f143-week-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.week_sum', { j: wk.joints, d: wk.perDay.toFixed(1), h: wk.perProdH, u: wk.u })}</div>
          <div style={muted}>{t('ws.xlgrates.week_dsv', { v: WEEK37_DSV.vessel, r: WEEK37_DSV.rate, p: WEEK37_DSV.p50, b: WEEK37_DSV.basis, n: WEEK37_DSV.note })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.actuals')} testid="f143-actuals">
          <div data-testid="f143-draft" style={{ fontSize: 12 }}>{t('ws.xlgrates.actuals_sum', { s: draft.actualStart, dpr: draft.firstDpr, p: draft.pct, d: draft.remainingDays })}</div>
          <span><Btn kind="primary" onClick={send} data-testid="f143-send" title={t('ws.xlgrates.actuals_tip')}>{t('ws.xlgrates.actuals_send')}</Btn></span>
          <Err msg={err} testid="f143-error" /><Note msg={msg} testid="f143-msg" />
        </Sec>
      </div>
    </div>
  );
}

interface BenchPair {
  a: { name: string; activity: string; value: number; unit: string; basis: string };
  b: { name: string; activity: string; value: number; unit: string; basis: string };
  state: string;
  factor?: number;
  status?: string;
  ratio: string | number;
}

function Benchmark({ t }: { t: TranslateFn }) {
  const months = Object.entries(PROD_H_BY_MONTH as Record<string, number>).map(([m, h]) => ({ month: m, h, rate: monthRate(TENDER_T07.perProdH, h) }));
  const pairs = benchmark(BENCH_PAIRS, FACTORS) as BenchPair[];
  const kestrelLines = KESTREL_LINE_TABLE as { joints: number; layDays: number }[];
  const te = tenderEstimate({ ...TENDER_T07, lineAverages: kestrelLines.map(l => l.joints / l.layDays) }, PROD_H_BY_MONTH) as { rows: Record<string, unknown>[]; joints: number; totalD: number; usdM: number; range: { lo: number; hi: number } };
  const ll = lessonsForTender(LESSONS) as { rows: { changesTender?: boolean; [k: string]: unknown }[] };
  const [q, setQ] = useState(''), [ans, setAns] = useState<{ answer: string; basis: string | null; source: string } | null>(null);
  const kb = useMemo(() => {
    const lib = demoLibrary() as { vessels: { id: string; name: string; versions: { v: number; curves: unknown }[] }[] };
    const petrel = lib.vessels.find(v => v.id === 'VSL-DSV-01')!, lastV = petrel.versions[petrel.versions.length - 1], { ff } = forecastOf();
    return { profile: petrel.name + ' v' + lastV.v, curves: lastV.curves, factors: FACTORS, heronProfile: HERON.profile, pairs, forecast: { line: L314.line, milestone: R14.milestone.id, required: R14.milestone.required, rows: ff.rows } };
  }, []);
  const ask = (text: string) => { setQ(text); setAns((askProfile(text, kb) as { answer: string; basis: string | null; source: string } | null) || { answer: t('ws.xlgrates.ask_none'), basis: null, source: '' }); };
  const stateTxt = (p: BenchPair) => (p.state === 'blocked' ? t('ws.xlgrates.blocked') : p.state === 'factor' ? '×' + p.factor + ' ' + p.status : t('ws.xlgrates.same_basis'));
  return (
    <div style={PANE} data-testid="f143-bench">
      <div style={GRID2}>
        <Sec title={t('ws.xlgrates.by_month', { r: TENDER_T07.perProdH.toFixed(2) })} right={<Basis t={t} basis={BASIS.cal} />} testid="f143-months">
          <Table testid="f143-month-tbl" cols={[['month', t('ws.xlgrates.month')], ['h', t('ws.xlgrates.prod_h_day')], ['rate', t('ws.xlgrates.jts_day')]]} rows={months} empty="" />
        </Sec>
        <Sec title={t('ws.xlgrates.pairs')} testid="f143-pairs">
          <Table testid="f143-pair-tbl" cols={[['a', t('ws.xlgrates.a')], ['b', t('ws.xlgrates.b')], ['st', t('ws.xlgrates.state')], ['ratio', t('ws.xlgrates.ratio')]]} empty=""
            rows={pairs.map(p => ({ a: `${p.a.name} · ${p.a.activity} ${p.a.value} ${p.a.unit} (${p.a.basis})`, b: `${p.b.name} · ${p.b.activity} ${p.b.value} ${p.b.unit} (${p.b.basis})`, st: stateTxt(p), ratio: p.ratio }))} />
        </Sec>
      </div>
      <Sec title={t('ws.xlgrates.tender', { id: TENDER_T07.id, p: TENDER_T07.profile, f: TENDER_T07.frozen })} testid="f143-tender">
        <Table testid="f143-tender-tbl" cols={[['id', t('ws.xlgrates.line')], ['km', 'km'], ['joints', t('ws.xlgrates.joints')], ['month', t('ws.xlgrates.month')], ['rate', t('ws.xlgrates.jts_day')], ['layD', t('ws.xlgrates.lay_d')], ['learnD', t('ws.xlgrates.learn_d')], ['startEnd', t('ws.xlgrates.start_end')], ['totalD', t('ws.xlgrates.days')], ['usdK', t('ws.xlgrates.usd_k')]]} rows={te.rows} empty="" />
        <div data-testid="f143-tender-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.tender_sum', { j: te.joints.toLocaleString('en-GB'), d: te.totalD, m: te.usdM, k: TENDER_T07.dayRateK, lo: te.range.lo, hi: te.range.hi })}</div>
      </Sec>
      <Sec title={t('ws.xlgrates.lessons')} testid="f143-lessons">
        <Table testid="f143-lesson-tbl" cols={[['id', t('ws.xlgrates.id')], ['text', t('ws.xlgrates.lesson')], ['rate', t('ws.xlgrates.rate_touched')], ['evidence', t('ws.xlgrates.evidence')], ['state', t('ws.xlgrates.state')], ['ch', TENDER_T07.id]]}
          rows={ll.rows.map(l => ({ ...l, ch: l.changesTender ? t('ws.xlgrates.changes') : '' }))} empty="" />
      </Sec>
      <Sec title={t('ws.xlgrates.ask')} testid="f143-ask">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['ask_q1', 'ask_q2', 'ask_q3'].map(k => <Btn key={k} onClick={() => ask(t('ws.xlgrates.' + k))} data-testid={'f143-' + k} title={t('ws.xlgrates.ask_tip')}>{t('ws.xlgrates.' + k)}</Btn>)}
        </div>
        <form onSubmit={e => { e.preventDefault(); if (q.trim()) ask(q); }} style={{ display: 'flex', gap: 6 }}>
          <input value={q} onChange={e => setQ(e.target.value)} aria-label={t('ws.xlgrates.ask')} placeholder={t('ws.xlgrates.ask_ph')} data-testid="f143-ask-box" style={{ flex: 1, fontSize: 12, padding: '3px 6px' }} />
          <Btn kind="primary" type="submit" data-testid="f143-ask-go">{t('ws.xlgrates.ask_go')}</Btn>
        </form>
        {ans ? <div role="status" data-testid="f143-answer" style={{ fontSize: 12 }}>{ans.answer}{ans.source ? <div style={muted}>{t('ws.xlgrates.answer_src', { b: ans.basis || '-', s: ans.source })}</div> : null}</div> : null}
      </Sec>
    </div>
  );
}

export interface F143WindowProps {
  api: F143Api;
  props?: { tab?: string; [k: string]: unknown };
}

export default function F143Window({ api, props }: F143WindowProps) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, props && props.tab === 'benchmark' ? 'benchmark' : 'forecast') as [string, (v: string) => void];
  return (
    <div className="c4" data-testid="f143" data-help="F143" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f143" />
      {tab === 'forecast' ? <Forecast api={api} t={t} /> : <Benchmark t={t} />}
    </div>
  );
}
