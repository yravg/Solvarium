import React from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { RiskStyle, RunBar, RunStamp, isStale, riskState, currentResult, fmtFinish, dayIndex, dayDate, pctS, fmt1, generatedCost, saveScenario, setupMoney, setupInputs, Rate, num } from './common.tsx';
import type { RiskContext, RiskStateData } from './common.tsx';
import { ldExposure, ldRefOf } from '../../../analysis/timecost/costs.js';
import { ldBasisOf } from '../../../analysis/risk/exposure.ts';
import { refusedText } from './Exposure.tsx';
import { detCost, costSummary, costHistogram, jcl, scatterSample, lateBuckets } from '../../../analysis/risk/jcl.ts';
import { percentiles, probBy } from '../../../analysis/risk/sensitivity.js';
import { DEMO_COST, DEMO_SCATTER } from '../../../analysis/risk/demo.ts';
import { tr } from '../../../i18n/index.js';
import { KpiBand, KpiTile } from '../../../design/ui';

// Risk · cost risk and joint confidence (F45). Port of CostRisk.dc.html. Cost index, budget = 100
// on the demo; LD is shown in its own panel and never netted into contingency.
const CM: CSSProperties = { gridTemplateColumns: '46px minmax(0, 1fr) 44px 70px 52px 60px', gap: 8 };
const EV: CSSProperties = { gridTemplateColumns: '40px minmax(0, 1fr) 40px 56px 58px', gap: 8 };
const LG: CSSProperties = { gridTemplateColumns: '62px 50px 44px minmax(0, 1fr)', gap: 8 };

interface CostRiskState extends RiskStateData {
  jclSel?: { date?: string; budget?: number };
}

// Where the cost came from (US-CRA01): the cost source order of Project setup, how many remaining activities it priced, the coverage of the
// driving path and what was left unpriced. Unpriced is missing, never 0; below 100 % of the driving path the figures are partial.
function CostCoverage({ cost }: { ctx: RiskContext; cost: Record<string, any> }) {
  const cv = cost.coverage || {}, src = Object.entries(cost.sources || {}).map(([k, n]) => `${k} ${n}`).join(' · ');
  const none = !cost.priced;
  return (
    <div style={{ padding: '6px 14px 7px', borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--text-2)' }} data-testid="risk-cost-coverage">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="lbl">{tr('risk.cost_source')}</span>
        <span className="mono">{tr('risk.cost_priced', { priced: cost.priced, of: cost.of })}</span>
        {cv.pct != null ? <span className={'tag sm ' + (cv.state === 'full' ? 'ok' : 'warn')} data-testid="risk-cost-coverage-pct"><span className="dot" />{tr(cv.state === 'full' ? 'risk.cost_coverage_full' : 'risk.cost_coverage_partial', { pct: cv.pct })}</span> : null}
        {cost.xer ? <span className="tag ok sm">{tr('risk.cost_from_xer')}</span> : null}
      </div>
      {src ? <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.cost_by_source', { src })}</span> : null}
      {none ? <span style={{ color: 'var(--warn-ink)' }} data-testid="risk-cost-none-priced">{tr('risk.cost_none_priced')}</span> : null}
      {cost.missing.length ? <span className="mono" style={{ fontSize: 11, color: 'var(--warn-ink)' }} data-testid="risk-cost-missing">{tr('risk.cost_unpriced', { n: cost.missing.length, ids: cost.missing.slice(0, 6).join(', ') + (cost.missing.length > 6 ? ' …' : '') })}</span> : null}
      {cost.partial && cost.partial.length ? <span className="mono" style={{ fontSize: 11, color: 'var(--warn-ink)' }}>{tr('risk.cost_unrated', { n: cost.partial.length })}</span> : null}
      {cost.indirectMissing ? <span className="mono" style={{ fontSize: 11, color: 'var(--warn-ink)' }} data-testid="risk-cost-no-indirect">{tr('risk.cost_no_indirect')}</span> : <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.cost_indirect_line', { rate: num(cost.indirect.ratePerWeek), weeks: Math.round(cost.indirect.detWeeks * 10) / 10 })}</span>}
    </div>
  );
}

function CostModel({ ctx, st, res }: { ctx: RiskContext; st: CostRiskState; res: Record<string, any> | null }) {
  const demo = !res && ctx.isDemo;
  const P = ctx.project;
  let rows: Array<[string, string, number, number | null, number | null, string | null]> | undefined;
  let tot: [string, string, string, string] | undefined;
  let events: Array<[string, string, string, string, string]> = [];
  let done = '';
  const evOf = (id: string): string => st.register.filter(r => r.status === 'accepted' && !r.weather && (r.acts || []).includes(id)).map(r => r.id).join(' ');
  if (demo || (!P && ctx.isDemo)) {
    rows = DEMO_COST.rows.map(([id, n, rem, td, fx, ev]) => [id, n, rem, td, fx, ev ?? null]);
    tot = [tr('risk.deterministic_06_12_2024_17_00'), '47.6', '52.4', '= 100.0'];
    events = DEMO_COST.events as Array<[string, string, string, string, string]>;
    done = 'Complete at rev 07, so no cost risk: Site clearance, Piling, Pile caps, Ground beams, Steel erection.';
  } else if (st.cost && P && (Object.keys(st.cost.items).length || st.cost.basis !== 'priceProject')) { // a priced cost with nothing priced is "no cost model" (the coverage card says why)
    const by = new Map<string, Record<string, any>>((P.activities as Array<Record<string, any>>).map(a => [a.id, a]));
    const rem = (a: Record<string, any>): number => (a.status === 'Active' ? a.remain ?? a.dur : a.dur);
    rows = Object.entries(st.cost.items as Record<string, { timeDep: number; fixed: number }>).map(([id, c]) => { const a = by.get(id) || { name: id, dur: 0 }; return [id, a.name, rem(a), c.timeDep, c.fixed, evOf(id) || null]; });
    // activities the cost source order could not price are listed with no figure: missing, never 0 (US-CRA01)
    for (const id of (st.cost.missing || []) as string[]) { const a = by.get(id); if (a) rows.push([id, a.name, rem(a), null, null, evOf(id) || null]); }
    const td = rows.reduce((s, r) => s + (+(r[3] ?? 0) || 0), 0), fx = rows.reduce((s, r) => s + (+(r[4] ?? 0) || 0), 0);
    const ind = st.cost.indirect ? st.cost.indirect.ratePerWeek * st.cost.indirect.detWeeks : 0;
    const det = ctx.cpm && res ? fmtFinish(ctx.startDate, res.det.EF[res.tracked[0]], 'h:mm', true) : '';
    tot = [`Deterministic${det ? ' · ' + det : ''}`, fmt1(td), fmt1(fx), '= ' + fmt1(td + fx + ind)];
    events = st.register.filter(r => r.status === 'accepted' && !r.weather && r.ml != null).map(r => [r.id, `${r.title} · ${r.acts.join(', ')}`, r.prob + '%', r.cost ? '+' + fmt1(r.cost) : '—', `+${r.o}–${r.p} wd`]);
    const c = (P.activities as Array<Record<string, any>>).filter(a => a.status === 'Complete');
    done = c.length ? `Complete at ${ctx.meta.rev}, so no cost risk: ${c.slice(0, 8).map(a => a.name).join(', ')}${c.length > 8 ? '…' : ''}.` : tr('risk.no_completed_activities_at_the_data_date');
  }
  const demoTag = (st.cost && st.cost.demoValue) || ctx.isDemo;
  const m = setupMoney(ctx);
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-cost-model">
      <div className="hd"><span className="lbl">{tr('risk.cost_model')}</span><span className="cap">{tr('risk.remaining_work_at_cost_index', { rev: ctx.meta.rev, v1: demoTag ? tr('risk.budget_100') : '' })}</span><div style={{ flexGrow: 1 }} />{demoTag ? <span className="tag warn sm"><span className="dot" />{tr('risk.demo_value')}</span> : null}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', padding: '7px 14px', borderBottom: '1px solid var(--line)' }}>
        <span className="lbl">{tr('risk.indirect_rate')}</span><Rate ctx={ctx} v={m.indirectRateWeek} field="indirectRateWeek" label={tr('risk.indirect_rate_2')} />{m.indirectRateWeek == null ? <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.placeholder_rate')}</span> : null}
        <span className="mono" style={{ flexBasis: '100%', fontSize: 11, color: 'var(--muted)' }}>{tr('risk.set_in_project_setup_by_the_planner')}</span>
      </div>
      {st.cost && st.cost.basis === 'priceProject' ? <CostCoverage ctx={ctx} cost={st.cost} /> : null}
      {!rows || !tot ? <div style={{ padding: 14, fontSize: 12, lineHeight: 1.5 }} data-testid="risk-no-cost"><b>{tr('risk.no_cost_model')}</b>{' '}{tr('risk.split_each_activity_s_cost_into_time')}<div style={{ marginTop: 8 }}><button type="button" className="btn cream sm" disabled={!P} onClick={() => ctx.setAn('risk', { cost: generatedCost(P) })}>{tr('risk.use_duration_proportional_split')}</button></div></div> : <>
        <div className="th" style={CM}><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">{tr('risk.rem')}</span><span className="lbl">{tr('risk.time_dep')}</span><span className="lbl">{tr('risk.fixed')}</span><span className="lbl">{tr('risk.events')}</span></div>
        <div style={{ overflow: 'auto', minHeight: 0, maxHeight: 240 }}>
          {rows.map(r => <div key={r[0]} className="tr mono" style={{ ...CM, height: 19 }}><b>{r[0]}</b><span style={{ fontFamily: "var(--font-sans)", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[1]}</span><span>{r[2]} wd</span>
            {r[3] == null ? <span style={{ color: 'var(--dim)' }}>—</span> : <span>{(+r[3]).toFixed(1)}</span>}{r[4] == null ? <span style={{ color: 'var(--dim)' }}>—</span> : <span>{(+r[4]).toFixed(1)}</span>}{r[5] ? <span style={{ color: 'var(--warn-ink)' }}>{r[5]}</span> : <span style={{ color: 'var(--dim)' }}>—</span>}</div>)}
        </div>
        <div className="tr mono" style={{ ...CM, height: 21, fontWeight: 700, background: 'var(--card)', borderBottom: '1px solid var(--line)' }}><span /><span style={{ fontFamily: "var(--font-sans)" }}>{tot[0]}</span><span /><span>{tot[1]}</span><span>{tot[2]}</span><span>{tot[3]}</span></div>
        <div style={{ padding: '7px 14px 8px 14px', display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', gap: '3px 8px', fontSize: 11, color: 'var(--text-2)', lineHeight: 1.4, borderBottom: '1px solid var(--line)' }}>
          <span className="lbl">{tr('risk.time_dep')}</span><span><Rate ctx={ctx} v={m.indirectRateWeek} field="indirectRateWeek" label={tr('risk.indirect_rate_2')} />{' '}{tr('risk.sampled_duration_moves_with_every_slip')}</span>
          <span className="lbl">{tr('risk.fixed')}</span><span>{tr('risk.lump_sum_triangular_5_12_ignores')}</span>
          <span className="lbl">{tr('risk.risk_events')}</span><span>{tr('risk.cost_added_only_in_the_iterations_where')}</span>
        </div>
        <div className="hd" style={{ paddingTop: 7 }}><span className="lbl">{tr('risk.risk_events')}</span><span className="cap">{tr('risk.sampled_per_iteration_from_the_register')}</span></div>
        <div className="th" style={{ ...EV, height: 20 }}><span className="lbl">ID</span><span className="lbl">{tr('risk.event')}</span><span className="lbl">p</span><span className="lbl">{tr('risk.cost')}</span><span className="lbl">{tr('risk.time')}</span></div>
        {events.map((e, i) => <div key={e[0]} className="tr mono" style={{ ...EV, height: 19, ...(i === events.length - 1 ? { borderBottom: 0 } : {}) }}><b>{e[0]}</b><span style={{ fontFamily: "var(--font-sans)", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e[1]}</span><span>{e[2]}</span><span>{e[3]}</span><span>{e[4]}</span></div>)}
        <div style={{ flexGrow: 1 }} />
        <div className="mono" style={{ padding: '6px 14px 10px 14px', fontSize: 11, color: 'var(--muted)', borderTop: '1px solid var(--line)' }}>{done}</div>
      </>}
    </div>
  );
}

function CostResults({ ctx, st, res, S }: { ctx: RiskContext; st: CostRiskState; res: Record<string, any> | null; S: Record<string, any> | null }) {
  const d = !res ? DEMO_COST.p : S ? { budget: S.budget, p50: S.p50, p80: S.p80, p90: S.p90, pBudget: S.pBudget } : null;
  const r = (x: number | null | undefined): string | number => (x == null ? '—' : Math.round(x));
  const over = (x: number): string => { const v = Math.round(x - d!.budget); return `${v >= 0 ? '+' : '−'}${Math.abs(v)} ${v >= 0 ? 'over' : 'under'} budget`; };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="risk-cost-results">
      <div className="hd"><span className="lbl">{tr('risk.cost_results')}</span><span className="cap">{tr('risk.cost_index_at_completion_iterations', { v0: (res ? res.iterations : 5000).toLocaleString('en-GB') })}</span><div style={{ flexGrow: 1 }} />{res ? <RunStamp ctx={ctx} res={res} /> : null}{(!res && ctx.isDemo) || (st.cost && st.cost.demoValue) ? <span className="tag warn sm"><span className="dot" />{tr('risk.demo_value')}</span> : null}</div>
      {!d ? <div className="cap" style={{ padding: 14 }}>{res ? tr('risk.this_run_sampled_no_cost_add_a_cost') : tr('risk.run_the_simulation_to_sample_cost_with')}</div> : <>
        <div className="rk-kpis"><KpiBand cols={4} label={tr('risk.cost_results')}>
          <KpiTile label={tr('risk.budget')} value={r(d.budget)} note={tr('risk.deterministic_cost')} />
          {([['P50', d.p50], ['P80', d.p80], ['P90', d.p90]] as Array<[string, number]>).map(([l, v]) => <KpiTile key={l} testid={'cost-' + l} hero={l === 'P80'} label={l} value={r(v)} note={over(v)} />)}
        </KpiBand></div>
        <div style={{ padding: '8px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, columnGap: 10 }} data-testid="risk-contingency">
          <span className="lbl">{tr('risk.contingency_at_p80')}</span><b style={{ fontSize: 15 }}>{d.p80 - d.budget >= 0 ? '+' : '−'}{Math.abs(Math.round(d.p80 - d.budget))}</b><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.index_points_cost_risk_only')}</span>
          <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{tr('risk.p_within_budget', { v0: r(d.budget) })}{' '}<b>{pctS(d.pBudget)}</b></span>
        </div>
        {res && S ? <CostHist res={res} S={S} /> : null}
      </>}
    </div>
  );
}

// Cost histogram under the P-values: bars per cost bin, budget (deterministic) and P80 marked.
function CostHist({ res, S }: { res: Record<string, any>; S: Record<string, any> }) {
  const h = costHistogram(res as any);
  if (!h) return null;
  const W = 520, H = 70, max = Math.max(...h.counts), span = h.hi - h.lo || 1;
  const X = (c: number): number => 8 + (W - 16) * (c - h.lo) / span, bw = (W - 16) / h.counts.length;
  const mark = (c: number, col: string, label: string) => (c >= h.lo && c <= h.hi ? <><line x1={X(c)} y1="4" x2={X(c)} y2={H - 12} stroke={col} strokeDasharray="2 3" /><text x={X(c) + 3} y="12" fontSize="8" fill={col}>{label}</text></> : null);
  return (
    <div style={{ padding: '0 12px 10px 12px' }} data-testid="risk-cost-hist">
      <div className="lbl" style={{ marginBottom: 3 }}>{tr('risk.distribution', { v0: tr('risk.cost') })}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={tr('risk.distribution', { v0: tr('risk.cost') })}>
        {h.counts.map((n, i) => <rect key={i} x={8 + i * bw + 0.5} y={H - 12 - (H - 18) * n / max} width={Math.max(1, bw - 1)} height={(H - 18) * n / max} fill={h.lo + (i + 0.5) * h.w <= S.p80 ? 'var(--ok-ink)' : 'var(--bad)'} fillOpacity=".55" />)}
        <line x1="8" y1={H - 12} x2={W - 8} y2={H - 12} stroke="var(--dim)" strokeWidth=".6" />
        {mark(S.budget, 'var(--text)', String(Math.round(S.budget)))}{mark(S.p80, 'var(--bad-ink)', 'P80 ' + Math.round(S.p80))}
        <text x="8" y={H - 2} fontSize="8" fill="var(--dim)">{Math.round(h.lo)}</text><text x={W - 8} y={H - 2} fontSize="8" fill="var(--dim)" textAnchor="end">{Math.round(h.hi)}</text>
      </svg>
    </div>
  );
}

function Joint({ ctx, st, res, S }: { ctx: RiskContext; st: CostRiskState; res: Record<string, any> | null; S: Record<string, any> | null }) {
  if (isStale(ctx, res)) return <div className="panel" style={{ padding: 14 }} data-testid="risk-jcl"><span className="lbl">{tr('risk.joint_confidence')}</span><div className="cap" style={{ marginTop: 6 }}>{tr('risk.results_stale_rerun')}. {tr('risk.jcl_hidden_stale')}</div></div>;
  const set = (patch: Record<string, unknown>): void => ctx.setAn('risk', { jcl: { ...(st.jclSel || {}), ...patch } });
  const x0 = 40, x1 = 520, y0 = 210, y1 = 12;
  if (!res) {
    const J = DEMO_COST.jcl;
    return <JointFrame dateLabel={J.date} budget={J.budget} value={J.value} onDate={null} onBudget={null}
      svg={<>
        <rect x="40" y="96" width="327.7" height="114" fill="var(--ok)" fillOpacity=".06" />
        <Axes />
        <g fontSize="8.5" fill="var(--dim)" textAnchor="end"><text x="36" y="197.8">96</text><text x="36" y="167.4">100</text><text x="36" y="137">104</text><text x="36" y="68.6">113</text><text x="36" y="30.6">118</text></g>
        <g fontSize="8.5" fill="var(--dim)" textAnchor="middle"><text x="40" y="222">27/11</text><text x="144.4" y="222">02/12</text><text x="227.8" y="222">06/12</text><text x="436.5" y="222">16/12</text><text x="512" y="222">20/12</text></g>
        <line x1="221.6" y1="12" x2="221.6" y2="210" stroke="var(--bad)" strokeDasharray="2 3" strokeOpacity=".6" /><text x="218" y="20" fontSize="8" fill="var(--bad)" textAnchor="end">{tr('risk.ld_05_12_shown_apart')}</text>
        {DEMO_SCATTER.map(([x, y, ok], i) => <circle key={i} cx={x} cy={y} r="2.3" fill={ok ? 'var(--ok)' : 'var(--bad)'} fillOpacity=".55" />)}
        <line x1="367.7" y1="12" x2="367.7" y2="210" stroke="var(--ink)" strokeWidth="1.4" /><line x1="40" y1="96" x2="520" y2="96" stroke="var(--ink)" strokeWidth="1.4" />
        <text x="371" y="206" fontSize="8.5" fill="var(--ink)" fontWeight="700">12/12 17:00</text><text x="516" y="92" fontSize="8.5" fill="var(--ink)" fontWeight="700" textAnchor="end">{tr('risk.budget_109')}</text>
        <text x="48" y="106" fontSize="9" fill="var(--ok)" fontWeight="700">{tr('risk.71_on_time_and_within_budget')}</text>
        <path d="M242.4 160.4 L246.4 164.4 L242.4 168.4 L238.4 164.4 Z" fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.4" /><text x="249" y="175" fontSize="8">{tr('risk.deterministic_06_12_100')}</text>
      </>}
      drawn={tr('risk.150_of_iterations_drawn', { v0: (5000).toLocaleString('en-GB') })}
      table={{ budgets: J.budgets, rows: J.table as string[][], hi: [1, 1] }}
      foot={tr('risk.p80_finish_12_12_and_p80_cost_109_hold')} />;
  }
  if (!S) return <div className="panel" style={{ padding: 14 }} data-testid="risk-jcl"><span className="lbl">{tr('risk.joint_confidence')}</span><div className="cap" style={{ marginTop: 6 }}>{tr('risk.needs_a_run_with_cost_sampled')}</div></div>;
  const Pf = percentiles(res, 0) as Record<number, number>;
  const sel = st.jclSel || {};
  const day = sel.date ? (dayIndex(ctx.startDate, sel.date) ?? Pf[80] - 1) - 0 : Pf[80] - 1; // finish day (inclusive)
  const budget = sel.budget != null ? sel.budget : Math.round(S.p80);
  const value = jcl(res as any, 0, day, budget);
  const pts = scatterSample(res as any, 0, 150);
  const fs: number[] = Array.from(res.finish[0]), cs: number[] = Array.from(res.cost);
  let fMin = Math.min(...fs), fMax = Math.max(...fs) + 1, cMin = Math.min(...cs), cMax = Math.max(...cs);
  fMin = Math.min(fMin, day); fMax = Math.max(fMax, day + 2);
  const pad = (cMax - cMin) * 0.08 || 1; cMin -= pad; cMax += pad;
  const X = (t: number): number => x0 + (t - fMin) / Math.max(1, fMax - fMin) * (x1 - x0), Y = (c: number): number => y0 - (c - cMin) / Math.max(1e-9, cMax - cMin) * (y0 - y1);
  const ld = st.contract && st.contract.ldDate ? dayIndex(ctx.startDate, st.contract.ldDate) : null;
  const det: number = res.det.EF[res.tracked[0]];
  const dl = (t: number): string => fmtFinish(ctx.startDate, t, 'd');
  const yt = [cMin + pad, S.budget, (cMin + cMax) / 2, cMax - pad].filter((v: number) => v >= cMin && v <= cMax);
  const xt = [0, 0.25, 0.5, 0.75, 1].map(q => Math.round(fMin + q * (fMax - fMin)));
  const days = [Pf[50] - 1, Pf[80] - 1, Pf[90] - 1], budgets = [S.p50, S.p80, S.p90].map(Math.round);
  const iso = dayDate(ctx.startDate, day).toISOString().slice(0, 10);
  return <JointFrame dateLabel={iso} budget={budget} value={value} onDate={v => set({ date: v })} onBudget={v => set({ budget: v })}
    svg={<>
      <rect x={x0} y={Math.max(y1, Y(budget))} width={Math.max(0, X(day + 1) - x0)} height={Math.max(0, y0 - Math.max(y1, Y(budget)))} fill="var(--ok)" fillOpacity=".06" />
      <Axes />
      <g fontSize="8.5" fill="var(--dim)" textAnchor="end">{yt.map((v: number) => <text key={v} x="36" y={Y(v) + 3}>{Math.round(v)}</text>)}</g>
      <g fontSize="8.5" fill="var(--dim)" textAnchor="middle">{xt.map(t => <text key={t} x={X(t)} y="222">{dl(t)}</text>)}</g>
      {ld != null ? <><line x1={X(ld + 1)} y1="12" x2={X(ld + 1)} y2="210" stroke="var(--bad)" strokeDasharray="2 3" strokeOpacity=".6" /><text x={X(ld + 1) - 3} y="20" fontSize="8" fill="var(--bad)" textAnchor="end">{tr('risk.ld_shown_apart', { v0: dl(ld + 1) })}</text></> : null}
      {pts.map(([f, c], i) => <circle key={i} cx={X(f).toFixed(1)} cy={Y(c).toFixed(1)} r="2.3" fill={f <= day + 1 && c <= budget ? 'var(--ok)' : 'var(--bad)'} fillOpacity=".55" />)}
      <line x1={X(day + 1)} y1="12" x2={X(day + 1)} y2="210" stroke="var(--ink)" strokeWidth="1.4" /><line x1="40" y1={Y(budget)} x2="520" y2={Y(budget)} stroke="var(--ink)" strokeWidth="1.4" />
      <text x={X(day + 1) + 3} y="206" fontSize="8.5" fill="var(--ink)" fontWeight="700">{fmtFinish(ctx.startDate, day + 1)}</text><text x="516" y={Y(budget) - 4} fontSize="8.5" fill="var(--ink)" fontWeight="700" textAnchor="end">{tr('risk.budget_2', { budget })}</text>
      <text x="48" y={Math.min(200, Y(budget) + 10)} fontSize="9" fill="var(--ok)" fontWeight="700">{tr('risk.on_time_and_within_budget', { v0: pctS(value) })}</text>
      <path d={`M${X(det)} ${Y(S.budget) - 4} L${X(det) + 4} ${Y(S.budget)} L${X(det)} ${Y(S.budget) + 4} L${X(det) - 4} ${Y(S.budget)} Z`} fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.4" /><text x={X(det) + 7} y={Y(S.budget) + 11} fontSize="8">{tr('risk.deterministic', { v0: dl(det), v1: Math.round(S.budget) })}</text>
    </>}
    drawn={tr('risk.of_iterations_drawn', { length: pts.length, v1: res.iterations.toLocaleString('en-GB') })}
    table={{ budgets, rows: days.map(dd => [fmtFinish(ctx.startDate, dd + 1), ...budgets.map(b => pctS(jcl(res as any, 0, dd, b)))]), hi: [1, 1] }}
    foot={tr('risk.p80_finish_and_p80_cost_hold_together', { v0: dl(Pf[80]), v1: Math.round(S.p80), v2: pctS(jcl(res as any, 0, Pf[80] - 1, S.p80)) })} />;
}
const Axes = () => <>
  <line x1="40" y1="210" x2="520" y2="210" stroke="var(--line-2)" /><line x1="40" y1="12" x2="40" y2="210" stroke="var(--line-2)" />
  <line x1="40" y1="164.4" x2="520" y2="164.4" stroke="var(--card-2)" /><line x1="40" y1="134" x2="520" y2="134" stroke="var(--card-2)" /><line x1="40" y1="65.6" x2="520" y2="65.6" stroke="var(--card-2)" /><line x1="40" y1="27.6" x2="520" y2="27.6" stroke="var(--card-2)" />
</>;
function JointFrame({ dateLabel, budget, value, onDate, onBudget, svg, drawn, table, foot }: { dateLabel: string; budget: number; value: number | null; onDate: ((v: string) => void) | null; onBudget: ((v: number) => void) | null; svg: ReactNode; drawn: string; table: { budgets: number[]; rows: string[][]; hi: [number, number] }; foot: string }) {
  const box: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 26, padding: '0 8px', borderRadius: 4, border: '1px solid var(--line-2)', background: 'var(--surface)', fontSize: 12, fontWeight: 600 };
  const TG: CSSProperties = { gridTemplateColumns: '96px repeat(3, minmax(0, 1fr))', gap: 8, padding: 0 };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }} data-testid="risk-jcl">
      <div className="hd"><span className="lbl">{tr('risk.joint_confidence')}</span><span className="cap">{tr('risk.share_of_iterations_finishing_by_the')}</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px 4px 14px' }}>
        <span className="lbl">{tr('risk.finish_by')}</span>{onDate ? <input type="date" aria-label={tr('risk.jcl_finish_by')} style={{ ...box, fontFamily: 'inherit', fontSize: 12 }} value={dateLabel} onChange={e => e.target.value && onDate(e.target.value)} /> : <span style={box}>{dateLabel}</span>}
        <span className="lbl">{tr('risk.budget')}</span>{onBudget ? <input aria-label={tr('risk.jcl_budget')} style={{ ...box, width: 64, fontFamily: 'inherit', fontSize: 12 }} value={budget} onChange={e => onBudget(+e.target.value || 0)} /> : <span style={box}>{budget}</span>}
        <div style={{ flexGrow: 1 }} /><span className="lbl">JCL</span><b style={{ fontSize: 24, letterSpacing: '-.4px', color: 'var(--ok-ink)' }} data-testid="risk-jcl-value">{pctS(value)}</b>
      </div>
      <div style={{ padding: '0px 10px 0px 6px' }}><svg viewBox="0 0 540 232" width="100%" style={{ display: 'block', fontFamily: "var(--font-mono)" }}>{svg}</svg></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '2px 14px 6px 14px', fontSize: 11, color: 'var(--muted)' }} className="mono">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--ok)', opacity: 0.7, display: 'inline-block' }} />{tr('risk.meets_both')}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--bad)', opacity: 0.7, display: 'inline-block' }} />{tr('risk.misses_date_or_budget')}</span><span>{drawn}</span>
      </div>
      <div style={{ padding: '0px 14px 10px 14px' }}>
        <div className="th" style={{ ...TG, height: 20 }}><span className="lbl">{tr('risk.jcl_finish_by_2')}</span>{table.budgets.map(b => <span key={b} className="lbl">{tr('risk.budget_3', { b })}</span>)}</div>
        {table.rows.map((r, i) => <div key={r[0]} className="tr mono" style={{ ...TG, height: 19, ...(i === table.rows.length - 1 ? { borderBottom: 0 } : {}) }}><span>{r[0]}</span>{r.slice(1).map((x, j) => (i === table.hi[0] && j === table.hi[1] ? <b key={j} style={{ color: 'var(--ok-ink)' }}>{x}</b> : <span key={j}>{x}</span>))}</div>)}
      </div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ padding: '0px 14px 12px 14px', fontSize: 11, color: 'var(--text-2)', lineHeight: 1.45 }}>{foot}</div>
    </div>
  );
}

function LdApart({ ctx, st, res, S }: { ctx: RiskContext; st: CostRiskState; res: Record<string, any> | null; S: Record<string, any> | null }) {
  const c = st.contract;
  const m = setupMoney(ctx);
  let rows: Array<[string, string, number]> | undefined, pMeet = 0, late: number[] = [], contingency = '—', head: Array<[string, string]> = [], refused: string | null = null;
  if (!res && ctx.isDemo) {
    rows = DEMO_COST.ld.map(([p, f, n]) => [p, f, n]); pMeet = 0.24; late = DEMO_COST.late.map(x => x[1] / 100); contingency = '+9';
    head = [[tr('risk.contract'), 'M060 · 29/11/2024 17:00'], [tr('risk.eot_awarded'), '+4 wd'], ['LD date', '05/12/2024 17:00']];
  } else if (res && c && c.ldDate && ldBasisOf(res as any, c as any, { demo: !!ctx.isDemo }).whole.refused) {
    refused = refusedText('whole', ldBasisOf(res as any, c as any, { demo: !!ctx.isDemo }).whole.refused); // the contract milestone is not among the finishes this run tracked
  } else if (res && c && c.ldDate) {
    const k = ldBasisOf(res as any, c as any, { demo: !!ctx.isDemo }).whole.k ?? 0;
    const ld = dayIndex(ctx.startDate, c.ldDate) ?? 0, Pf = percentiles(res, k) as Record<number, number>, wd = (t: number): number => res.wdIdx[Math.max(0, Math.min(t, res.wdIdx.length - 1))];
    const lateWd = (t: number): number => Math.max(0, wd(t) - wd(ld + 1));
    const det: number = res.det.EF[res.tracked[k]];
    rows = ([['Determ.', det], ['P50', Pf[50]], ['P80', Pf[80]], ['P90', Pf[90]]] as Array<[string, number]>).map(([p, t]) => [p, fmtFinish(ctx.startDate, t, 'd'), lateWd(t)]);
    pMeet = probBy(res, k, ld) ?? 0; late = lateBuckets(res as any, k, ld);
    contingency = S ? `${S.p80 - S.budget >= 0 ? '+' : '−'}${Math.abs(Math.round(S.p80 - S.budget))}` : '—';
    head = [[tr('risk.contract'), `${res.tracked[k]} · ${c.contractDate ? fmtFinish(ctx.startDate, (dayIndex(ctx.startDate, c.contractDate) ?? 0) + 1, 'h:mm', true) : '—'}`], [tr('risk.eot_awarded'), `+${c.eotWd || 0} wd`], ['LD date', fmtFinish(ctx.startDate, ld + 1, 'h:mm', true)]];
  }
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ld-apart">
      <div className="hd"><span className="lbl">{tr('risk.ld_exposure')}</span><span className="cap">{tr('risk.shown_separately')}</span><div style={{ flexGrow: 1 }} /><span className="tag sm">{tr('risk.contract_eot_register')}</span></div>
      {refused ? <div className="cap" style={{ padding: 14, color: 'var(--bad-ink)' }} data-testid="cost-ld-refused-basis">{refused}</div> : !rows ? <div className="cap" style={{ padding: 14 }}>{!c || !c.ldDate ? tr('risk.no_ld_date_in_the_contract_eot_register') : tr('risk.run_the_simulation_to_see_ld_exposure')}</div> : <>
        <div style={{ padding: '8px 14px 6px 14px', display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '4px 8px', fontSize: 11, alignItems: 'baseline' }}>
          {head.map(([l, v]) => <React.Fragment key={l}><span className="lbl">{l}</span>{l === 'LD date' ? <b className="mono" style={{ fontSize: 12, color: 'var(--bad-ink)' }}>{v}</b> : <span className="mono">{v}</span>}</React.Fragment>)}
          {ctx.isDemo ? <><span className="lbl">{tr('risk.not_counted')}</span><span style={{ color: 'var(--text-2)' }}>{tr('risk.ev_03_claim_time_barred_does_not_move')}</span></> : null}
        </div>
        <div style={{ margin: '2px 14px 8px 14px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--card)', padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="lbl">{tr('risk.p_meet_ld_date')}</span><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: pMeet * 100 + '%', background: 'var(--bad)' }} /></div><b className="mono" style={{ fontSize: 12, color: 'var(--bad-ink)' }}>{pctS(pMeet)}</b></div>
        <div className="th" style={LG}><span className="lbl">{tr('risk.point')}</span><span className="lbl">{tr('risk.finish')}</span><span className="lbl">{tr('risk.late')}</span><span className="lbl">{tr('risk.exposure')}</span></div>
        {rows.map(([p, f, n]) => <div key={p} className="tr mono" style={{ ...LG, height: 20, ...(p === 'P80' ? { fontWeight: 700, background: 'var(--accent-soft)', boxShadow: 'inset 3px 0 0 #C2410C' } : {}) }}><span style={p === 'Determ.' ? { color: 'var(--muted)' } : {}}>{p}</span><span>{f}</span><span>{n} wd</span><span>{!n ? 'none' : m.ldRate != null ? `${n} × ${num(m.ldRate)} = ${num(ldExposure(m, n))}` : <>{n} × <Rate ctx={ctx} v={null} field="ldRate" label={tr('risk.ld_rate')} /></>}</span></div>)}
        <div style={{ padding: '6px 14px 0px 14px', display: 'flex', alignItems: 'center', gap: 6 }}><span className="lbl">{tr('risk.cap')}</span><Rate ctx={ctx} v={m.ldCap} field="ldCap" label={tr('risk.ld_cap')} />{m.ldCap == null ? <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.whole_works_ld_placeholder_rate')}</span> : null}</div>
        <div style={{ padding: '10px 14px 0px 14px' }}>
          <div className="lbl" style={{ marginBottom: 5 }}>{tr('risk.working_days_past_the_ld_date')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 34px', gap: '4px 8px', alignItems: 'center', fontSize: 11 }} className="mono">
            {[tr('risk.on_time'), '1–2', '3–5', '6–8', '9+'].map((l, i) => <React.Fragment key={l}><span>{l}</span><div className="trk"><i style={{ width: late[i] * 100 + '%', background: i === 0 ? 'var(--ok-ink)' : i < 3 ? 'var(--warn)' : 'var(--bad)' }} /></div><span style={{ textAlign: 'right' }}>{pctS(late[i])}</span></React.Fragment>)}
          </div>
        </div>
        <div style={{ margin: '12px 14px 0px 14px', padding: '2px 10px', boxShadow: 'inset 2px 0 0 var(--accent)', display: 'flex', flexDirection: 'column', gap: 4 }} data-testid="risk-ld-not-netted">
          <b style={{ fontSize: 12 }}>{tr('risk.ld_is_never_netted_into_contingency')}</b>
          <span style={{ fontSize: 11, color: 'var(--text-2)', lineHeight: 1.45 }}>{tr('risk.contingency_at_p80_covers_cost_risk', { contingency })}{' '}<Rate ctx={ctx} v={m.ldRate} field="ldRate" label={tr('risk.ld_rate')} />{tr('risk.and_is_never_added_to_or_taken_from_the')}</span>
        </div>
      </>}
      <div style={{ flexGrow: 1 }} />
      {(setupInputs(ctx).ldDrafts || []).length > 0 && <div className="mono" data-testid="cost-ld-drafts" style={{ padding: '8px 14px 0', fontSize: 11, color: 'var(--bad-ink)' }}>{tr('risk.ld_drafts_left_out', { ids: (setupInputs(ctx).ldDrafts as Array<{ id: string }>).map(x => x.id).join(', ') })}</div>}
      <div className="mono" data-testid="cost-ld-ref" style={{ padding: '8px 14px 0', fontSize: 11, color: 'var(--muted)' }}>{tr('risk.ld_basis_label')}: {ldRefOf(setupInputs(ctx), 'whole') || tr('risk.ld_no_ref')}</div>
      <div className="mono" style={{ padding: '4px 14px 12px 14px', fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>{tr('risk.ld_rate_and_cap_are_set_in_project')}</div>
    </div>
  );
}

export default function CostRisk({ ctx }: { ctx: RiskContext }) {
  const st: CostRiskState = { ...riskState(ctx), jclSel: ctx.an.risk && ctx.an.risk.jcl };
  const res = currentResult(ctx, st);
  const S = res && res.hasCost ? costSummary(res as any, detCost(st.cost) ?? 100) : null;
  const demoTag = (!res && ctx.isDemo) || (st.cost && st.cost.demoValue);
  return (
    <div className="rk rk-page" data-testid="risk-costrisk">
      <RiskStyle />
      <RunBar ctx={ctx} note={tr('risk.same_run_as_results_schedule_and_cost')} showConv={false} convTag runLabel={tr('risk.run_2')}
        right={<span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('risk.cpm_to_the_minute_seconds_optional')}</span>}>
        {demoTag ? <span className="tag warn sm"><span className="dot" />{tr('risk.demo_value')}</span> : null}
        <button className="btn primary sm" type="button" onClick={() => saveScenario(ctx)}>{tr('risk.save_scenario')}</button>
      </RunBar>
      <div className="rk-band rk-cost">
        <CostModel ctx={ctx} st={st} res={res} />
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <CostResults ctx={ctx} st={st} res={res} S={S} />
          <Joint ctx={ctx} st={st} res={res} S={S} />
        </div>
        <LdApart ctx={ctx} st={st} res={res} S={S} />
      </div>
    </div>
  );
}
CostRisk.caption = () => null;
CostRisk.tags = () => null;
