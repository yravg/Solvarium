import React from 'react';
import { RiskStyle, RunBar, RunStamp, riskState, currentResult, fmtFinish, dayIndex, dayDate, pctS, fmt1, generatedCost, saveScenario } from './common.jsx';
import { riskCaption, riskTags } from './Results.jsx';
import { detCost, costSummary, jcl, scatterSample, lateBuckets } from '../../../analysis/risk/jcl.js';
import { percentiles, probBy } from '../../../analysis/risk/sensitivity.js';
import { DEMO_COST, DEMO_SCATTER } from '../../../analysis/risk/demo.js';

// Risk · cost risk and joint confidence (F45). Port of CostRisk.dc.html. Cost index, budget = 100
// on the demo; LD is shown in its own panel and never netted into contingency.
const PHC = ({ children }) => <span className="phc">{children}</span>;
const CM = { gridTemplateColumns: '46px minmax(0, 1fr) 44px 70px 52px 60px', gap: 8 };
const EV = { gridTemplateColumns: '40px minmax(0, 1fr) 40px 56px 58px', gap: 8 };
const LG = { gridTemplateColumns: '62px 50px 44px minmax(0, 1fr)', gap: 8 };

function CostModel({ ctx, st, res }) {
  const demo = !res && ctx.isDemo;
  const P = ctx.project;
  let rows, tot, events, done;
  const evOf = id => st.register.filter(r => r.status === 'accepted' && !r.weather && (r.acts || []).includes(id)).map(r => r.id).join(' ');
  if (demo || (!P && ctx.isDemo)) {
    rows = DEMO_COST.rows.map(([id, n, rem, td, fx, ev]) => [id, n, rem, td, fx, ev]);
    tot = ['Deterministic · 06/12/2024 17:00', '47.6', '52.4', '= 100.0'];
    events = DEMO_COST.events; done = 'Complete at rev 07, so no cost risk: Site clearance, Piling, Pile caps, Ground beams, Steel erection.';
  } else if (st.cost && P) {
    const by = new Map(P.activities.map(a => [a.id, a]));
    rows = Object.entries(st.cost.items).map(([id, c]) => { const a = by.get(id) || { name: id, dur: 0 }; return [id, a.name, a.status === 'Active' ? a.remain ?? a.dur : a.dur, c.timeDep, c.fixed, evOf(id) || null]; });
    const td = rows.reduce((s, r) => s + (+r[3] || 0), 0), fx = rows.reduce((s, r) => s + (+r[4] || 0), 0);
    const det = ctx.cpm && res ? fmtFinish(ctx.startDate, res.det.EF[res.tracked[0]], 'h:mm', true) : '';
    tot = [`Deterministic${det ? ' · ' + det : ''}`, fmt1(td), fmt1(fx), '= ' + fmt1(td + fx)];
    events = st.register.filter(r => r.status === 'accepted' && !r.weather && r.ml != null).map(r => [r.id, `${r.title} · ${r.acts.join(', ')}`, r.prob + '%', r.cost ? '+' + fmt1(r.cost) : '—', `+${r.o}–${r.p} wd`]);
    const c = P.activities.filter(a => a.status === 'Complete');
    done = c.length ? `Complete at ${ctx.meta.rev}, so no cost risk: ${c.slice(0, 8).map(a => a.name).join(', ')}${c.length > 8 ? '…' : ''}.` : 'No completed activities at the data date.';
  }
  const demoTag = (st.cost && st.cost.demoValue) || ctx.isDemo;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-cost-model">
      <div className="hd"><span className="lbl">Cost model</span><span className="cap">remaining work at {ctx.meta.rev} · cost index{demoTag ? ', budget = 100' : ''}</span><div style={{ flexGrow: 1 }} />{demoTag ? <span className="tag warn sm"><span className="dot" />demo value</span> : null}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', padding: '7px 14px', borderBottom: '1px solid #EAE0CC' }}>
        <span className="lbl">Indirect rate</span><PHC>‹indirect rate›</PHC><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>placeholder rate</span>
        <span className="mono" style={{ flexBasis: '100%', fontSize: 9.5, color: '#8A8264' }}>set in Project setup by the planner / contract engineer · demo value on demo projects</span>
      </div>
      {!rows ? <div style={{ padding: 14, fontSize: 11.5, lineHeight: 1.5 }} data-testid="risk-no-cost"><b>No cost model.</b> Split each activity's cost into time-dependent and fixed parts in Project setup, or start from a duration-proportional split (marked demo value).
        <div style={{ marginTop: 8 }}><button type="button" className="btn cream sm" disabled={!P} onClick={() => ctx.setAn('risk', { cost: generatedCost(P) })}>Use duration-proportional split</button></div></div> : <>
        <div className="th" style={CM}><span className="lbl">ID</span><span className="lbl">Activity</span><span className="lbl">Rem</span><span className="lbl">Time-dep.</span><span className="lbl">Fixed</span><span className="lbl">Events</span></div>
        <div style={{ overflow: 'auto', minHeight: 0, maxHeight: 240 }}>
          {rows.map(r => <div key={r[0]} className="tr mono" style={{ ...CM, height: 19 }}><b>{r[0]}</b><span style={{ fontFamily: "'Space Grotesk', sans-serif", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[1]}</span><span>{r[2]} wd</span>
            {r[3] == null ? <span style={{ color: '#B3A88C' }}>—</span> : <span>{(+r[3]).toFixed(1)}</span>}<span>{(+r[4]).toFixed(1)}</span>{r[5] ? <span style={{ color: '#9A6E12' }}>{r[5]}</span> : <span style={{ color: '#B3A88C' }}>—</span>}</div>)}
        </div>
        <div className="tr mono" style={{ ...CM, height: 21, fontWeight: 700, background: '#F3EAD8', borderBottom: '1px solid #E0D6C2' }}><span /><span style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{tot[0]}</span><span /><span>{tot[1]}</span><span>{tot[2]}</span><span>{tot[3]}</span></div>
        <div style={{ padding: '7px 14px 8px 14px', display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', gap: '3px 8px', fontSize: 11, color: '#3E4B41', lineHeight: 1.4, borderBottom: '1px solid #EAE0CC' }}>
          <span className="lbl">Time-dep.</span><span><PHC>‹indirect rate›</PHC> × sampled duration · moves with every slip</span>
          <span className="lbl">Fixed</span><span>lump sum · triangular −5% / +12% · ignores duration</span>
          <span className="lbl">Risk events</span><span>cost added only in the iterations where the event fires</span>
        </div>
        <div className="hd" style={{ paddingTop: 7 }}><span className="lbl">Risk events</span><span className="cap">sampled per iteration · from the Register</span></div>
        <div className="th" style={{ ...EV, height: 20 }}><span className="lbl">ID</span><span className="lbl">Event</span><span className="lbl">p</span><span className="lbl">Cost</span><span className="lbl">Time</span></div>
        {events.map((e, i) => <div key={e[0]} className="tr mono" style={{ ...EV, height: 19, ...(i === events.length - 1 ? { borderBottom: 0 } : {}) }}><b>{e[0]}</b><span style={{ fontFamily: "'Space Grotesk', sans-serif", whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e[1]}</span><span>{e[2]}</span><span>{e[3]}</span><span>{e[4]}</span></div>)}
        <div style={{ flexGrow: 1 }} />
        <div className="mono" style={{ padding: '6px 14px 10px 14px', fontSize: 9.5, color: '#8A8264', borderTop: '1px solid #EAE0CC' }}>{done}</div>
      </>}
    </div>
  );
}

function CostResults({ ctx, st, res, S }) {
  const d = !res ? DEMO_COST.p : S ? { budget: S.budget, p50: S.p50, p80: S.p80, p90: S.p90, pBudget: S.pBudget } : null;
  const r = x => (x == null ? '—' : Math.round(x));
  const over = x => { const v = Math.round(x - d.budget); return `${v >= 0 ? '+' : '−'}${Math.abs(v)} ${v >= 0 ? 'over' : 'under'} budget`; };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="risk-cost-results">
      <div className="hd"><span className="lbl">Cost results</span><span className="cap">cost index at completion · {(res ? res.iterations : 5000).toLocaleString('en-GB')} iterations</span><div style={{ flexGrow: 1 }} />{res ? <RunStamp ctx={ctx} res={res} /> : null}{(!res && ctx.isDemo) || (st.cost && st.cost.demoValue) ? <span className="tag warn sm"><span className="dot" />demo value</span> : null}</div>
      {!d ? <div className="cap" style={{ padding: 14 }}>{res ? 'This run sampled no cost: add a cost model, then run again.' : 'Run the simulation to sample cost with the schedule.'}</div> : <>
        <div style={{ padding: '8px 12px 6px 12px', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          <div className="kpi" style={{ minWidth: 0, height: 56, padding: '0 10px' }}><span className="lbl">Budget</span><span className="v" style={{ fontSize: 20 }}>{r(d.budget)}</span><span className="d">deterministic cost</span></div>
          {[['P50', d.p50], ['P80', d.p80], ['P90', d.p90]].map(([l, v]) => <div key={l} className="kpi" style={{ minWidth: 0, height: 56, padding: '0 10px', ...(l === 'P80' ? { borderColor: '#14332C', boxShadow: 'inset 0 -3px 0 #D9482B' } : {}) }} data-testid={'cost-' + l}><span className="lbl" style={l === 'P80' ? { color: '#14332C' } : {}}>{l}</span><span className="v" style={{ fontSize: 20 }}>{r(v)}</span><span className="d">{over(v)}</span></div>)}
        </div>
        <div style={{ padding: '2px 12px 10px 12px', display: 'flex', alignItems: 'center', gap: 10 }} data-testid="risk-contingency">
          <span className="lbl">Contingency at P80</span><b style={{ fontSize: 15 }}>{d.p80 - d.budget >= 0 ? '+' : '−'}{Math.abs(Math.round(d.p80 - d.budget))}</b><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>index points · cost risk only</span>
          <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: '#3E4B41' }}>P(within budget {r(d.budget)}) <b>{pctS(d.pBudget)}</b></span>
        </div>
      </>}
    </div>
  );
}

function Joint({ ctx, st, res, S }) {
  const set = patch => ctx.setAn('risk', { jcl: { ...(st.jclSel || {}), ...patch } });
  const x0 = 40, x1 = 520, y0 = 210, y1 = 12;
  if (!res) {
    const J = DEMO_COST.jcl;
    return <JointFrame ctx={ctx} dateLabel={J.date} budget={J.budget} value={J.value} onDate={null} onBudget={null}
      svg={<>
        <rect x="40" y="96" width="327.7" height="114" fill="#2F6B4F" fillOpacity=".06" />
        <Axes />
        <g fontSize="8.5" fill="#8A8264" textAnchor="end"><text x="36" y="197.8">96</text><text x="36" y="167.4">100</text><text x="36" y="137">104</text><text x="36" y="68.6">113</text><text x="36" y="30.6">118</text></g>
        <g fontSize="8.5" fill="#8A8264" textAnchor="middle"><text x="40" y="222">27/11</text><text x="144.4" y="222">02/12</text><text x="227.8" y="222">06/12</text><text x="436.5" y="222">16/12</text><text x="512" y="222">20/12</text></g>
        <line x1="221.6" y1="12" x2="221.6" y2="210" stroke="#D9482B" strokeDasharray="2 3" strokeOpacity=".6" /><text x="218" y="20" fontSize="8" fill="#B23A20" textAnchor="end">LD 05/12 · shown apart</text>
        {DEMO_SCATTER.map(([x, y, ok], i) => <circle key={i} cx={x} cy={y} r="2.3" fill={ok ? '#2F6B4F' : '#D9482B'} fillOpacity=".55" />)}
        <line x1="367.7" y1="12" x2="367.7" y2="210" stroke="#14332C" strokeWidth="1.4" /><line x1="40" y1="96" x2="520" y2="96" stroke="#14332C" strokeWidth="1.4" />
        <text x="371" y="206" fontSize="8.5" fill="#14332C" fontWeight="700">12/12 17:00</text><text x="516" y="92" fontSize="8.5" fill="#14332C" fontWeight="700" textAnchor="end">budget 109</text>
        <text x="48" y="106" fontSize="9" fill="#2F6B4F" fontWeight="700">71% · on time and within budget</text>
        <path d="M242.4 160.4 L246.4 164.4 L242.4 168.4 L238.4 164.4 Z" fill="#FBF7EE" stroke="#14332C" strokeWidth="1.4" /><text x="249" y="175" fontSize="8">deterministic 06/12 · 100</text>
      </>}
      drawn={`150 of ${(5000).toLocaleString('en-GB')} iterations drawn`}
      table={{ budgets: J.budgets, rows: J.table, hi: [1, 1] }}
      foot="P80 finish (12/12) and P80 cost (109) hold together in 71% of iterations, not 80%: late finishes carry the time-dependent cost with them." />;
  }
  if (!S) return <div className="panel" style={{ padding: 14 }} data-testid="risk-jcl"><span className="lbl">Joint confidence</span><div className="cap" style={{ marginTop: 6 }}>Needs a run with cost sampled.</div></div>;
  const Pf = percentiles(res, 0);
  const sel = st.jclSel || {};
  const day = sel.date ? dayIndex(ctx.startDate, sel.date) - 0 : Pf[80] - 1; // finish day (inclusive)
  const budget = sel.budget != null ? sel.budget : Math.round(S.p80);
  const value = jcl(res, 0, day, budget);
  const pts = scatterSample(res, 0, 150);
  const fs = res.finish[0], cs = res.cost;
  let fMin = Math.min(...fs), fMax = Math.max(...fs) + 1, cMin = Math.min(...cs), cMax = Math.max(...cs);
  fMin = Math.min(fMin, day); fMax = Math.max(fMax, day + 2);
  const pad = (cMax - cMin) * 0.08 || 1; cMin -= pad; cMax += pad;
  const X = t => x0 + (t - fMin) / Math.max(1, fMax - fMin) * (x1 - x0), Y = c => y0 - (c - cMin) / Math.max(1e-9, cMax - cMin) * (y0 - y1);
  const ld = st.contract && st.contract.ldDate ? dayIndex(ctx.startDate, st.contract.ldDate) : null;
  const det = res.det.EF[res.tracked[0]];
  const dl = t => fmtFinish(ctx.startDate, t, 'd');
  const yt = [cMin + pad, S.budget, (cMin + cMax) / 2, cMax - pad].filter(v => v >= cMin && v <= cMax);
  const xt = [0, 0.25, 0.5, 0.75, 1].map(q => Math.round(fMin + q * (fMax - fMin)));
  const days = [Pf[50] - 1, Pf[80] - 1, Pf[90] - 1], budgets = [S.p50, S.p80, S.p90].map(Math.round);
  const iso = dayDate(ctx.startDate, day).toISOString().slice(0, 10);
  return <JointFrame ctx={ctx} dateLabel={iso} budget={budget} value={value} onDate={v => set({ date: v })} onBudget={v => set({ budget: v })}
    svg={<>
      <rect x={x0} y={Math.max(y1, Y(budget))} width={Math.max(0, X(day + 1) - x0)} height={Math.max(0, y0 - Math.max(y1, Y(budget)))} fill="#2F6B4F" fillOpacity=".06" />
      <Axes />
      <g fontSize="8.5" fill="#8A8264" textAnchor="end">{yt.map(v => <text key={v} x="36" y={Y(v) + 3}>{Math.round(v)}</text>)}</g>
      <g fontSize="8.5" fill="#8A8264" textAnchor="middle">{xt.map(t => <text key={t} x={X(t)} y="222">{dl(t)}</text>)}</g>
      {ld != null ? <><line x1={X(ld + 1)} y1="12" x2={X(ld + 1)} y2="210" stroke="#D9482B" strokeDasharray="2 3" strokeOpacity=".6" /><text x={X(ld + 1) - 3} y="20" fontSize="8" fill="#B23A20" textAnchor="end">LD {dl(ld + 1)} · shown apart</text></> : null}
      {pts.map(([f, c], i) => <circle key={i} cx={X(f).toFixed(1)} cy={Y(c).toFixed(1)} r="2.3" fill={f <= day + 1 && c <= budget ? '#2F6B4F' : '#D9482B'} fillOpacity=".55" />)}
      <line x1={X(day + 1)} y1="12" x2={X(day + 1)} y2="210" stroke="#14332C" strokeWidth="1.4" /><line x1="40" y1={Y(budget)} x2="520" y2={Y(budget)} stroke="#14332C" strokeWidth="1.4" />
      <text x={X(day + 1) + 3} y="206" fontSize="8.5" fill="#14332C" fontWeight="700">{fmtFinish(ctx.startDate, day + 1)}</text><text x="516" y={Y(budget) - 4} fontSize="8.5" fill="#14332C" fontWeight="700" textAnchor="end">budget {budget}</text>
      <text x="48" y={Math.min(200, Y(budget) + 10)} fontSize="9" fill="#2F6B4F" fontWeight="700">{pctS(value)} · on time and within budget</text>
      <path d={`M${X(det)} ${Y(S.budget) - 4} L${X(det) + 4} ${Y(S.budget)} L${X(det)} ${Y(S.budget) + 4} L${X(det) - 4} ${Y(S.budget)} Z`} fill="#FBF7EE" stroke="#14332C" strokeWidth="1.4" /><text x={X(det) + 7} y={Y(S.budget) + 11} fontSize="8">deterministic {dl(det)} · {Math.round(S.budget)}</text>
    </>}
    drawn={`${pts.length} of ${res.iterations.toLocaleString('en-GB')} iterations drawn`}
    table={{ budgets, rows: days.map(dd => [fmtFinish(ctx.startDate, dd + 1), ...budgets.map(b => pctS(jcl(res, 0, dd, b)))]), hi: [1, 1] }}
    foot={`P80 finish (${dl(Pf[80])}) and P80 cost (${Math.round(S.p80)}) hold together in ${pctS(jcl(res, 0, Pf[80] - 1, S.p80))} of iterations, not 80%: late finishes carry the time-dependent cost with them.`} />;
}
const Axes = () => <>
  <line x1="40" y1="210" x2="520" y2="210" stroke="#C9BDA3" /><line x1="40" y1="12" x2="40" y2="210" stroke="#C9BDA3" />
  <line x1="40" y1="164.4" x2="520" y2="164.4" stroke="#EFE6D4" /><line x1="40" y1="134" x2="520" y2="134" stroke="#EFE6D4" /><line x1="40" y1="65.6" x2="520" y2="65.6" stroke="#EFE6D4" /><line x1="40" y1="27.6" x2="520" y2="27.6" stroke="#EFE6D4" />
</>;
function JointFrame({ dateLabel, budget, value, onDate, onBudget, svg, drawn, table, foot }) {
  const box = { display: 'inline-flex', alignItems: 'center', height: 26, padding: '0 8px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', fontSize: 12, fontWeight: 600 };
  const TG = { gridTemplateColumns: '96px repeat(3, minmax(0, 1fr))', gap: 8, padding: 0 };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden' }} data-testid="risk-jcl">
      <div className="hd"><span className="lbl">Joint confidence</span><span className="cap">share of iterations finishing by the date and within the budget</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px 4px 14px' }}>
        <span className="lbl">Finish by</span>{onDate ? <input type="date" aria-label="JCL finish by" style={{ ...box, font: 'inherit', fontSize: 12 }} value={dateLabel} onChange={e => e.target.value && onDate(e.target.value)} /> : <span style={box}>{dateLabel}</span>}
        <span className="lbl">Budget</span>{onBudget ? <input aria-label="JCL budget" style={{ ...box, width: 64, font: 'inherit', fontSize: 12 }} value={budget} onChange={e => onBudget(+e.target.value || 0)} /> : <span style={box}>{budget}</span>}
        <div style={{ flexGrow: 1 }} /><span className="lbl">JCL</span><b style={{ fontSize: 24, letterSpacing: '-.4px', color: '#2F6B4F' }} data-testid="risk-jcl-value">{pctS(value)}</b>
      </div>
      <div style={{ padding: '0px 10px 0px 6px' }}><svg viewBox="0 0 540 232" width="100%" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }}>{svg}</svg></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '2px 14px 6px 14px', fontSize: 10, color: '#5C6B60' }} className="mono">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: '#2F6B4F', opacity: 0.7, display: 'inline-block' }} />meets both</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: '#D9482B', opacity: 0.7, display: 'inline-block' }} />misses date or budget</span><span>{drawn}</span>
      </div>
      <div style={{ padding: '0px 14px 10px 14px' }}>
        <div className="th" style={{ ...TG, height: 20 }}><span className="lbl">JCL · finish by</span>{table.budgets.map(b => <span key={b} className="lbl">budget {b}</span>)}</div>
        {table.rows.map((r, i) => <div key={r[0]} className="tr mono" style={{ ...TG, height: 19, ...(i === table.rows.length - 1 ? { borderBottom: 0 } : {}) }}><span>{r[0]}</span>{r.slice(1).map((x, j) => (i === table.hi[0] && j === table.hi[1] ? <b key={j} style={{ color: '#2F6B4F' }}>{x}</b> : <span key={j}>{x}</span>))}</div>)}
      </div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ padding: '0px 14px 12px 14px', fontSize: 11, color: '#3E4B41', lineHeight: 1.45 }}>{foot}</div>
    </div>
  );
}

function LdApart({ ctx, st, res, S }) {
  const c = st.contract;
  let rows, pMeet, late, contingency, head;
  if (!res && ctx.isDemo) {
    rows = DEMO_COST.ld.map(([p, f, n]) => [p, f, n]); pMeet = 0.24; late = DEMO_COST.late.map(x => x[1] / 100); contingency = '+9';
    head = [['Contract', 'M060 · 29/11/2024 17:00'], ['EoT awarded', '+4 wd'], ['LD date', '05/12/2024 17:00']];
  } else if (res && c && c.ldDate) {
    const ld = dayIndex(ctx.startDate, c.ldDate), Pf = percentiles(res, 0), wd = t => res.wdIdx[Math.max(0, Math.min(t, res.wdIdx.length - 1))];
    const lateWd = t => Math.max(0, wd(t) - wd(ld + 1));
    const det = res.det.EF[res.tracked[0]];
    rows = [['Determ.', det], ['P50', Pf[50]], ['P80', Pf[80]], ['P90', Pf[90]]].map(([p, t]) => [p, fmtFinish(ctx.startDate, t, 'd'), lateWd(t)]);
    pMeet = probBy(res, 0, ld); late = lateBuckets(res, 0, ld);
    contingency = S ? `${S.p80 - S.budget >= 0 ? '+' : '−'}${Math.abs(Math.round(S.p80 - S.budget))}` : '—';
    head = [['Contract', `${res.tracked[0]} · ${c.contractDate ? fmtFinish(ctx.startDate, dayIndex(ctx.startDate, c.contractDate) + 1, 'h:mm', true) : '—'}`], ['EoT awarded', `+${c.eotWd || 0} wd`], ['LD date', fmtFinish(ctx.startDate, ld + 1, 'h:mm', true)]];
  }
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ld-apart">
      <div className="hd"><span className="lbl">LD exposure</span><span className="cap">shown separately</span><div style={{ flexGrow: 1 }} /><span className="tag sm">Contract/EoT register</span></div>
      {!rows ? <div className="cap" style={{ padding: 14 }}>{!c || !c.ldDate ? 'No LD date in the Contract/EoT register: enter it on Exposure. A date computed from the schedule is never used.' : 'Run the simulation to see LD exposure.'}</div> : <>
        <div style={{ padding: '8px 14px 6px 14px', display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '4px 8px', fontSize: 11, alignItems: 'baseline' }}>
          {head.map(([l, v]) => <React.Fragment key={l}><span className="lbl">{l}</span>{l === 'LD date' ? <b className="mono" style={{ fontSize: 12, color: '#B23A20' }}>{v}</b> : <span className="mono">{v}</span>}</React.Fragment>)}
          {ctx.isDemo ? <><span className="lbl">Not counted</span><span style={{ color: '#3E4B41' }}>EV-03 claim · time-barred, does not move the LD date</span></> : null}
        </div>
        <div style={{ margin: '2px 14px 8px 14px', border: '1px solid #E0D6C2', borderRadius: 8, background: '#F6F0E2', padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="lbl">P(meet LD date)</span><div className="trk" style={{ flexGrow: 1 }}><i style={{ width: pMeet * 100 + '%', background: '#D9482B' }} /></div><b className="mono" style={{ fontSize: 12, color: '#B23A20' }}>{pctS(pMeet)}</b></div>
        <div className="th" style={LG}><span className="lbl">Point</span><span className="lbl">Finish</span><span className="lbl">Late</span><span className="lbl">Exposure</span></div>
        {rows.map(([p, f, n]) => <div key={p} className="tr mono" style={{ ...LG, height: 20, ...(p === 'P80' ? { fontWeight: 700, background: '#F3EAD8', boxShadow: 'inset 3px 0 0 #D9482B' } : {}) }}><span style={p === 'Determ.' ? { color: '#8A8264' } : {}}>{p}</span><span>{f}</span><span>{n} wd</span><span>{n ? <>{n} × <PHC>‹LD rate›</PHC></> : 'none'}</span></div>)}
        <div style={{ padding: '6px 14px 0px 14px', display: 'flex', alignItems: 'center', gap: 6 }}><span className="lbl">Cap</span><PHC>‹LD cap›</PHC><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>whole-works LD · placeholder rate</span></div>
        <div style={{ padding: '10px 14px 0px 14px' }}>
          <div className="lbl" style={{ marginBottom: 5 }}>Working days past the LD date</div>
          <div style={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 34px', gap: '4px 8px', alignItems: 'center', fontSize: 10.5 }} className="mono">
            {['on time', '1–2', '3–5', '6–8', '9+'].map((l, i) => <React.Fragment key={l}><span>{l}</span><div className="trk"><i style={{ width: late[i] * 100 + '%', background: i === 0 ? '#2F6B4F' : i < 3 ? '#C08A1E' : '#D9482B' }} /></div><span style={{ textAlign: 'right' }}>{pctS(late[i])}</span></React.Fragment>)}
          </div>
        </div>
        <div style={{ margin: '12px 14px 0px 14px', border: '1.5px solid #14332C', borderRadius: 8, padding: '8px 10px', background: '#FFFDF6', display: 'flex', flexDirection: 'column', gap: 4 }} data-testid="risk-ld-not-netted">
          <b style={{ fontSize: 12 }}>LD is never netted into contingency</b>
          <span style={{ fontSize: 11, color: '#3E4B41', lineHeight: 1.45 }}>Contingency ({contingency} at P80) covers cost risk only. LD exposure stays in its own line, in working days × <PHC>‹LD rate›</PHC>, and is never added to or taken from the cost index.</span>
        </div>
      </>}
      <div style={{ flexGrow: 1 }} />
      <div className="mono" style={{ padding: '8px 14px 12px 14px', fontSize: 9.5, color: '#8A8264', lineHeight: 1.45 }}>LD rate and cap are set in Project setup by the planner / contract engineer · demo value on demo projects</div>
    </div>
  );
}

export default function CostRisk({ ctx }) {
  const st = { ...riskState(ctx), jclSel: ctx.an.risk && ctx.an.risk.jcl };
  const res = currentResult(ctx, st);
  const S = res && res.hasCost ? costSummary(res, detCost(st.cost) ?? 100) : null;
  const demoTag = (!res && ctx.isDemo) || (st.cost && st.cost.demoValue);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-costrisk">
      <RiskStyle />
      <RunBar ctx={ctx} note="same run as Results · schedule and cost sampled together" showConv={false} runLabel="Run ▸">
        {demoTag ? <span className="tag warn sm"><span className="dot" />demo value</span> : null}
        <button className="btn primary sm" type="button" onClick={() => saveScenario(ctx)}>Save scenario</button>
      </RunBar>
      <div style={{ display: 'grid', gridTemplateColumns: '492px minmax(0, 1fr) 356px', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <CostModel ctx={ctx} st={st} res={res} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <CostResults ctx={ctx} st={st} res={res} S={S} />
          <Joint ctx={ctx} st={st} res={res} S={S} />
        </div>
        <LdApart ctx={ctx} st={st} res={res} S={S} />
      </div>
    </div>
  );
}
CostRisk.caption = riskCaption;
CostRisk.tags = riskTags;
