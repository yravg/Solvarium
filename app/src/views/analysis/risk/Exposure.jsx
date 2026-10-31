import React, { useState, useEffect } from 'react';
import { RiskStyle, riskState, currentResult, fmtFinish, dayIndex, dayDate, pctS, download, setupMoney, setupInputs, Rate, num } from './common.jsx';
import { addWd, contractCalendar } from '../../../analysis/forensics/eot.js';
import { ldRefOf, ldMissingParts, LD_REF_FIELDS, wholeKey } from '../../../analysis/timecost/costs.js';
import { riskCaption } from './Results.jsx';
import { RegisterPanel, Heatmap } from './Register.jsx';
import { ldDays, ldSummary, ldHistogram, LD_BINS, weatherSummary, parseHindcast, exposureExport, ldBasis, ratesStore, rateDraft, checkRate, rateRows, ratesTotalStatus, accelCompare, ldBasisOf, ldMoneyHistogram, ldDelayCurve, exposureMoney, ldTradeoff, tradeoffExport } from '../../../analysis/risk/exposure.js';
import { baseOf, records, inputsFor, saveSetup, crashContract } from '../../../analysis/timecost/model.js';
import { createStore } from '../../../projects/store.js';
import { spreadDaysByRevision } from '../../../analysis/forensics/spread.js';
import { useCrash } from '../timecost/useCrash.js';
import { loadAccelPlans } from '../../../analysis/timecost/accel.js';
import { DEMO_LD, DEMO_STANDBY, DEMO_WEATHER, DEMO_RUN, DEMO_ACCEL } from '../../../analysis/risk/demo.js';
import { tr } from '../../../i18n/index.js';

// Risk · exposure (F29 weather windows, F30 LD and standby exposure). Port of Exposure.dc.html.
// Every money figure is "N × ‹rate›" until a confirmed rate exists; the LD date is an input only.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wCol = w => (w >= 0.65 ? '#F3E5C3' : w >= 0.5 ? '#F2CBBE' : '#E7A08C');

// Markdown and CSV of the whole-works LD exposure, with the placeholder header while rates are unset.
export function exposureFile(ctx, res, c) {
  const m = moneyOf(ctx, res);
  const capDays = c.capDays != null ? c.capDays : m.ldRate > 0 && m.ldCap != null ? Math.floor(m.ldCap / m.ldRate) : null;
  const ld = ldDayOf(ctx, c.ldDate, 'whole'), wb = ldBasisOf(res, c, { demo: ctx.isDemo }).whole;
  if (wb.refused) return null; // the whole-works milestone is not among the finishes this run tracked: nothing is exported on another finish
  const x = exposureExport(res, ld, capDays, m, { k: wb.k, project: ctx.meta.name, rev: ctx.meta.rev, seed: res.seed, iterations: res.iterations, ldDate: fmtFinish(ctx.startDate, ld + 1, 'd', true), ldRef: ldRefOf(setupInputs(ctx), 'whole'), ldDrafts: draftsOf(ctx), fmt: t => fmtFinish(ctx.startDate, t, 'd', true) });
  return x && { md: x.md, csv: x.csv };
}

// Day index of the day LD starts: the LD date plus the start-day offset of Project setup (working days; 0 = the next working day). key 'whole' = the whole-works row.
const ldDayOf = (ctx, iso, key) => { const inp = setupInputs(ctx), n = ((inp.ldStart || {})[key === 'whole' ? wholeKey(inp) : key]) | 0; return dayIndex(ctx.startDate, n > 0 && iso ? addWd(iso, n, contractCalendar(ctx.project, ctx.startDate)) : iso); };
// LD rates left out as drafts: those in Project setup and those in the Rates table.
export const draftsOf = ctx => [...(setupInputs(ctx).ldDrafts || []), ...rateStoreFor(ctx).rates().filter(rateDraft).map(r => ({ id: r.id, missing: ldMissingParts(r.ref) }))];

function Basis({ ctx, st, res, onEdit }) {
  const c = st.contract;
  const d = s => (s ? fmtFinish(ctx.startDate, dayIndex(ctx.startDate, s) + 1, 'd') : '—');
  const set = patch => ctx.setAn('risk', patch);
  const exportAs = kind => {
    const wb = res && c && c.ldDate ? ldBasisOf(res, c, { demo: ctx.isDemo }).whole : null;
    const x = res && c && c.ldDate ? exposureFile(ctx, res, c) : null;
    if (wb && wb.refused) { ctx.toast(refusedText('whole', wb.refused)); return; }
    if (!x) { ctx.toast(tr('risk.run_the_simulation_and_enter_the_ld')); return; }
    download(`ld-exposure-seed${res.seed}.${kind}`, x[kind], kind === 'md' ? 'text/markdown' : 'text/csv');
  };
  return (
    <div style={{ padding: '10px 14px 0px 14px' }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, height: 44, padding: '0px 10px 0px 14px' }} data-testid="risk-ld-basis">
        <span className="lbl">{tr('risk.ld_basis')}</span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{tr('risk.register', { rev: ctx.meta.rev })}</span>
        <div style={{ width: 1, height: 22, background: 'var(--track)' }} />
        {c ? <>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{tr('risk.whole_works', { v0: c.act || (res ? res.tracked[0] : 'M060') })}{' '}<b style={{ color: 'var(--text)' }}>{d(c.contractDate)} + EoT {c.eotWd || 0} wd = {d(c.ldDate)}</b></span>
          {(c.sections || []).map(s => <span key={s.name} className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{s.name} · {s.act || (ctx.isDemo && res && res.tracked[1]) || '—'} <b style={{ color: 'var(--text)' }}>{d(s.ldDate)}</b></span>)}
          {ctx.isDemo ? <span className="tag sm" style={{ color: 'var(--muted)' }}>{tr('risk.claim_ev_03_time_barred_no_ld_move')}</span> : null}
        </> : <span className="tag warn sm"><span className="dot" />{tr('risk.no_contract_eot_register_ld_exposure')}</span>}
        <button type="button" className="btn cream ghost sm" onClick={onEdit}>{tr('risk.edit')}</button>
        <div style={{ flexGrow: 1 }} />
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{res ? tr('risk.it_seed', { v0: res.iterations.toLocaleString('en-GB'), seed: res.seed }) : ctx.isDemo ? tr('risk.it_seed', { v0: DEMO_RUN.iterations.toLocaleString('en-GB'), seed: DEMO_RUN.seed }) : tr('risk.no_run_yet')}</span>
        <div className="seg cream"><button type="button" className={st.mode === 'pre' ? 'on' : ''} onClick={() => set({ mode: 'pre' })}>{tr('risk.pre_mitigation')}</button><button type="button" className={st.mode === 'post' ? 'on' : ''} onClick={() => set({ mode: 'post' })}>{tr('risk.post')}</button></div>
        <button className="btn cream ghost sm" type="button" onClick={() => exportAs('csv')}>{tr('risk.export')}</button>
        <button className="btn cream ghost sm" type="button" onClick={() => exportAs('md')}>{tr('risk.export_md')}</button>
      </div>
    </div>
  );
}

function ContractEditor({ ctx, st, onClose }) {
  const [c, setC] = useState(st.contract || { contractDate: '', eotWd: 0, ldDate: '', sections: [], capDays: null });
  const sm = setupMoney(ctx);
  const [cv, setCv] = useState({ value: sm.contractValue ?? '', pct: sm.ldCapPct ?? '' }); // contract value and LD cap % live in Project setup (US-LD01)
  const iso = s => { const t = dayIndex(ctx.startDate, s); if (t == null) return ''; const x = dayDate(ctx.startDate, t); return x.toISOString().slice(0, 10); };
  const ok = !!c.ldDate;
  const derived = cv.value > 0 && cv.pct > 0 ? Math.round(cv.value * cv.pct) / 100 : null;
  const save = () => {
    if ((cv.value === '' ? null : +cv.value) !== (sm.contractValue ?? null) || (cv.pct === '' ? null : +cv.pct) !== (sm.ldCapPct ?? null)) {
      try { const base = baseOf(ctx), inp = inputsFor(base); saveSetup(base, { ...inp, money: { ...inp.money, contractValue: cv.value === '' ? null : +cv.value, ldCapPct: cv.pct === '' ? null : +cv.pct } }); } catch (e) { ctx.toast(tr('risk.ld_cap_not_saved')); }
    }
    ctx.setAn('risk', { contract: c }); onClose();
  };
  return (
    <div style={{ padding: '8px 14px 0 14px' }}>
      <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', padding: '8px 14px' }} data-testid="risk-contract-editor">
        <span className="lbl" style={{ width: '100%' }}>{tr('risk.contract_eot_register_entered_never')}</span>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.contract_completion')}<br /><input type="date" className="cell" value={iso(c.contractDate)} onChange={e => setC({ ...c, contractDate: e.target.value })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.eot_granted_wd')}<br /><input className="cell mono" style={{ width: 60 }} value={c.eotWd} onChange={e => setC({ ...c, eotWd: +e.target.value || 0 })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_date_whole_works')}<br /><input type="date" className={'cell' + (ok ? '' : ' err')} value={iso(c.ldDate)} onChange={e => setC({ ...c, ldDate: e.target.value })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_whole_act')}<br /><input className="cell mono" style={{ width: 70 }} aria-label={tr('risk.ld_whole_act')} value={c.act || ''} onChange={e => setC({ ...c, act: e.target.value.trim() || null })} /></label>
        {(c.sections || []).map((s, i) => <React.Fragment key={i}>
          <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_date', { name: s.name })}<br /><input type="date" className="cell" value={iso(s.ldDate)} onChange={e => setC({ ...c, sections: c.sections.map((x, k) => (k === i ? { ...x, ldDate: e.target.value } : x)) })} /></label>
          <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_section_act', { name: s.name })}<br /><input className={'cell mono' + (s.act || ctx.isDemo ? '' : ' err')} style={{ width: 70 }} aria-label={tr('risk.ld_section_act', { name: s.name })} value={s.act || ''} onChange={e => setC({ ...c, sections: c.sections.map((x, k) => (k === i ? { ...x, act: e.target.value.trim() || null } : x)) })} /></label>
        </React.Fragment>)}
        <button type="button" className="btn cream ghost sm" data-testid="risk-ld-add-section" onClick={() => setC({ ...c, sections: [...(c.sections || []), { name: 'Section ' + String.fromCharCode(65 + (c.sections || []).length), act: null, ldDate: '' }] })}>{tr('risk.ld_add_section')}</button>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_cap_ld_days')}<br /><input className="cell mono" style={{ width: 60 }} value={c.capDays ?? ''} placeholder="20" onChange={e => setC({ ...c, capDays: e.target.value === '' ? null : +e.target.value })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_contract_value')}<br /><input className="cell mono" style={{ width: 90 }} aria-label={tr('risk.ld_contract_value')} value={cv.value} onChange={e => setCv({ ...cv, value: e.target.value })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_cap_pct')}<br /><input className="cell mono" style={{ width: 54 }} aria-label={tr('risk.ld_cap_pct')} value={cv.pct} onChange={e => setCv({ ...cv, pct: e.target.value })} /></label>
        {derived != null ? <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }} data-testid="risk-ld-cap-preview">{tr('risk.ld_cap_derived', { cap: num(derived), value: num(+cv.value), pct: cv.pct })}</span> : null}
        <div style={{ flexGrow: 1 }} />
        <button type="button" className="btn cream sm" onClick={onClose}>{tr('risk.cancel')}</button>
        <button type="button" className="btn ink sm" disabled={!ok} onClick={save}>{tr('risk.save')}</button>
      </div>
    </div>
  );
}

// The REFUSE messages of an LD basis that cannot be read (US-LD01): the screen says what is missing, it never counts the LD on another finish.
const REFUSE = { 'act-not-tracked': 'risk.ld_refused_act_not_tracked', 'no-act': 'risk.ld_refused_no_act', 'no-date': 'risk.ld_refused_no_date' };
export const refusedText = (name, r) => tr(REFUSE[r.code] || REFUSE['act-not-tracked'], { name: name === 'whole' ? tr('risk.whole_works_2') : name, act: r.act || '' });

// Everything the LD panels read for one run (US-LD01): each LD date counted on the finish of its own contract milestone, the money from
// exposureMoney (rate x days, capped in days and in money). A basis that cannot be read comes back as { refused } and is never replaced by index 0.
export function ldFigures(ctx, c, res, m) {
  const basis = ldBasisOf(res, c, { demo: ctx.isDemo });
  const capDays = c && c.capDays != null ? c.capDays : m.ldRate > 0 && m.ldCap != null ? Math.floor(m.ldCap / m.ldRate) : null;
  const mk = (k, ldDay, rate, cap, cd, confirmed) => {
    const days = ldDays(res, k, ldDay);
    return { k, ldDay, days, S: ldSummary(days, cd), rate, cap, money: exposureMoney(res, { ldDay, k, capDays: cd, ldRate: rate, ldCap: cap, confirmed }) };
  };
  const sec = m.sectional || {}, secCap = m.sectionalCap || {}, conf = (m.confirmed && m.confirmed.sec) || {};
  const whole = basis.whole.refused ? basis.whole : { ...basis.whole, ...mk(basis.whole.k, ldDayOf(ctx, c.ldDate, 'whole'), m.ldRate, m.ldCap, capDays, { ldRate: m.confirmed.ldRate, ldCap: m.confirmed.ldCap }) };
  const sections = basis.sections.map(s => {
    if (s.refused) return s;
    const key = s.id || s.act, rate = sec[key] ?? sec[s.act] ?? null, cap = secCap[key] ?? secCap[s.act] ?? null, ok = !!(conf[key] ?? conf[s.act]);
    return { ...s, ...mk(s.k, ldDayOf(ctx, s.ldDate, key), rate, cap, null, { ldRate: ok, ldCap: ok }) };
  });
  return { basis, capDays, whole, sections };
}

// LD in money bins: none, equal-width money bins, and the bar at the cap.
const moneyBins = H => (H ? [tr('risk.ld_bin_none'), ...H.edges.slice(1).map(e => '≤' + num(e)), ...(H.cap != null ? [tr('risk.ld_bin_cap', { cap: num(H.cap) })] : [])] : []);

function LdPanel({ ctx, st, res }) {
  const [whole, setWhole] = useState(true);
  const [unit, setUnit] = useState('days'); // 'days' | 'money'
  const [si, setSi] = useState(0);
  const c = st.contract;
  let hist, bins = LD_BINS, rows, pLd, capLine, capBar, capHits, note, markers = {}, refused = null, unlinked = null, Q = null, curMoney = null, curCap = null;
  const m = moneyOf(ctx, res), basis = ldBasis(setupInputs(ctx));
  const capDays = c && c.capDays != null ? c.capDays : m.ldRate > 0 && m.ldCap != null ? Math.floor(m.ldCap / m.ldRate) : ctx.isDemo ? 20 : null;
  const secAct = ((c && c.sections) || [])[0]?.act || 'M040', secRate = m.sectional && m.sectional[secAct];
  const F = res && c && c.ldDate ? ldFigures(ctx, c, res, m) : null;
  const sIdx = F ? Math.min(si, Math.max(0, F.sections.length - 1)) : 0, sec = F ? F.sections[sIdx] : null;
  if (!res && ctx.isDemo) {
    hist = DEMO_LD.hist.map(h => h[0]); markers = Object.fromEntries(DEMO_LD.hist.map((h, i) => [i, h[3]]).filter(x => x[1]));
    rows = [['LD date', '25/10', '05/12'], ['P50', '0 d · none', 2], ['P80', 2, 5], ['P90', 4, 8]]; pLd = DEMO_LD.pLd;
    capLine = '8 of 20 LD-days · 40%'; capBar = 0.4; capHits = 0; note = 'LD-days past 05/12 · 24% of iterations owe none';
  } else if (F) {
    const useSec = !whole && !!sec;
    const cur = useSec ? sec : F.whole;
    if (cur.refused) refused = refusedText(useSec ? sec.name : 'whole', cur.refused);
    else {
      const W = F.whole.refused ? null : F.whole, S = sec && !sec.refused ? sec : null;
      Q = cur.S; curMoney = cur.money; curCap = cur.cap;
      hist = ldHistogram(cur.days);
      const binOf = d => (d === 0 ? 0 : Math.min(7, Math.ceil(d / 2)));
      markers = { [binOf(Q.p50)]: 'P50', [binOf(Q.p80)]: 'P80', [binOf(Q.p90)]: 'P90' };
      const f = (x, d = x) => (S ? d : '—');
      const days = (X, k) => (X ? X[k] || '0 d · none' : '—');
      rows = [['LD date', S ? fmtFinish(ctx.startDate, S.ldDay + 1, 'd') : '—', W ? fmtFinish(ctx.startDate, W.ldDay + 1, 'd') : '—'],
        ['P50', f(S, days(S && S.S, 'p50')), days(W && W.S, 'p50')], ['P80', f(S, days(S && S.S, 'p80')), days(W && W.S, 'p80')], ['P90', f(S, days(S && S.S, 'p90')), days(W && W.S, 'p90')]];
      pLd = [S ? pctS(S.S.pLd) : '—', W ? pctS(W.S.pLd) : '—'];
      const WS = W ? W.S : Q;
      capLine = WS.cap ? `${WS.p90} of ${WS.cap} LD-days · ${pctS(WS.capUse)}` : tr('risk.no_cap_entered'); capBar = WS.capUse || 0; capHits = WS.capHits;
      note = `LD-days past ${fmtFinish(ctx.startDate, cur.ldDay + 1, 'd')} · ${pctS(Q.none)} of iterations owe none`;
      if (!useSec && !F.whole.linked) unlinked = tr('risk.ld_whole_unlinked', { act: F.whole.act || '—' });
    }
  }
  const H$ = curMoney && curMoney.ld ? ldMoneyHistogram(curMoney.ld, { cap: curCap }) : null;
  const showMoney = unit === 'money' && !!H$;
  const histShown = showMoney ? H$.counts : hist, binsShown = showMoney ? moneyBins(H$) : bins;
  const max = histShown ? Math.max(1, ...histShown) : 1;
  const n = res ? res.iterations : DEMO_RUN.iterations;
  // a money cell: "days × rate = money", the money from exposureMoney (the cap applied), the rate link while none is set
  const money = (v, secCol, key) => {
    if (typeof v !== 'number') return v;
    const X = F ? (secCol ? (sec && !sec.refused ? sec : null) : (F.whole.refused ? null : F.whole)) : null, r = secCol ? (X ? X.rate : secRate) : m.ldRate;
    if (r != null) return `${v} × ${num(r)} = ${num(X && X.money.ldP ? X.money.ldP[key] : Math.min(v * r, (secCol ? null : m.ldCap) ?? Infinity))}`;
    return <>{v} × <Rate ctx={ctx} v={null} field={secCol ? 'sec:' + secAct : 'ldRate'} label={secCol ? tr('risk.ld_rate_a') : tr('risk.ld_rate')} /></>;
  };
  const rated = m.ldRate != null && m.ldCap != null && m.confirmed.ldRate && m.confirmed.ldCap; // placeholder until both are confirmed
  const secCount = F ? F.sections.length : 0;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ld">
      <div className="hd"><span className="lbl">{tr('risk.ld_exposure')}</span><span className="cap">{showMoney ? tr('risk.ld_money_per_iteration') : tr('risk.ld_days_per_iteration')}</span><div style={{ flexGrow: 1 }} />
        {secCount > 1 ? <select className="cell" aria-label={tr('risk.sectional_a')} value={sIdx} onChange={e => setSi(+e.target.value)}>{F.sections.map((x, i) => <option key={i} value={i}>{x.name}</option>)}</select> : null}
        <div className="seg cream" data-testid="risk-ld-unit"><button type="button" className={unit === 'days' ? 'on' : ''} onClick={() => setUnit('days')}>{tr('risk.ld_unit_days')}</button><button type="button" className={unit === 'money' ? 'on' : ''} onClick={() => setUnit('money')}>{tr('risk.ld_unit_money')}</button></div>
        <div className="seg cream"><button type="button" className={whole ? '' : 'on'} onClick={() => setWhole(false)}>{tr('risk.sectional_a')}</button><button type="button" className={whole ? 'on' : ''} onClick={() => setWhole(true)}>{tr('risk.whole_works_2')}</button></div></div>
      {refused ? <div className="cap" style={{ padding: 14, color: 'var(--bad-ink)' }} data-testid="risk-ld-refused-basis">{refused}</div>
        : !histShown ? <div className="cap" style={{ padding: 14 }} data-testid="risk-ld-refused">{!c || !c.ldDate ? tr('risk.ld_exposure_refused_no_ld_date_in_the') : tr('risk.run_the_simulation_to_see_ld_exposure')}</div> : <>
        <div style={{ display: 'grid', gridTemplateColumns: '236px minmax(0, 1fr)', gap: 12, padding: '8px 14px 0px 14px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 142, borderBottom: '1px solid var(--line-2)' }} data-testid={showMoney ? 'risk-ld-hist-money' : 'risk-ld-hist-days'}>
              {histShown.map((v, i) => { const mk = showMoney ? null : markers[i], last = showMoney && H$.cap != null && i === histShown.length - 1; return <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                {mk ? <span className="mono" style={{ fontSize: 8.5, color: '#14332C', fontWeight: mk === 'P50' ? 600 : 700 }}>{mk}</span> : null}
                <span className="mono" style={{ fontSize: 8.5, color: 'var(--muted)' }}>{v.toLocaleString('en-GB')}</span>
                <div style={{ width: '100%', height: Math.round(v / max * 108), background: i === 0 ? '#B7CFC0' : last ? '#B23A20' : '#EDB8A9', borderRadius: '2px 2px 0 0', ...(mk && mk !== 'P50' ? { boxShadow: 'inset 0 0 0 2px #14332C' } : {}) }} /></div>; })}
            </div>
            <div className="mono" style={{ display: 'flex', gap: 4, paddingTop: 3, fontSize: 8.5, color: 'var(--muted)' }}>{binsShown.map((b, i) => <span key={i} style={{ flex: 1, textAlign: 'center' }}>{b}</span>)}</div>
            <span className="mono" style={{ fontSize: 9, color: 'var(--muted)', textAlign: 'center', paddingTop: 2 }}>{showMoney ? tr('risk.ld_money_note', { atCap: H$.atCap, n: H$.n.toLocaleString('en-GB') }) : note}</span>
            {unit === 'money' && !H$ ? <span className="mono" style={{ fontSize: 9, color: '#9A6E12', textAlign: 'center' }} data-testid="risk-ld-money-norate">{tr('risk.ld_money_no_rate')}</span> : null}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 22, alignItems: 'center', borderBottom: '1px solid var(--line)' }}><span /><span className="lbl">{tr('risk.section_a')}</span><span className="lbl">{tr('risk.whole_works_2')}</span></div>
            {rows.map(r => <div key={r[0]} className="mono" style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 20, fontSize: 10.5, alignItems: 'center', borderBottom: '1px solid #EFE6D4', ...(r[0] === 'P80' ? { fontWeight: 700 } : {}), ...(r[0] === 'LD date' ? { color: '#8A8264' } : {}) }}>
              <span style={r[0] === 'P80' ? {} : { color: '#8A8264' }}>{r[0]}</span><span>{r[0] === 'LD date' ? r[1] : money(r[1], true, r[0].toLowerCase())}</span><span>{r[0] === 'LD date' ? r[2] : money(r[2], false, r[0].toLowerCase())}</span></div>)}
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 20, fontSize: 10.5, alignItems: 'center', borderBottom: '1px solid var(--line)' }}><span style={{ color: 'var(--muted)' }}>P(LD)</span><span>{pLd[0]}</span><span>{pLd[1]}</span></div>
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span className="lbl">{tr('risk.cap_use_at_p90')}</span><span className="mono" style={{ fontSize: 10 }}>{capLine}</span></div>
              <div className="trk"><i style={{ width: capBar * 100 + '%', background: 'var(--bad)' }} /><i style={{ left: '100%', width: 2, marginLeft: -2, background: 'var(--ink)' }} /></div>
              <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{tr('risk.cap_2')}{' '}<Rate ctx={ctx} v={m.ldCap} field="ldCap" label={tr('risk.ld_cap')} /> ÷ <Rate ctx={ctx} v={m.ldRate} field="ldRate" label={tr('risk.ld_rate')} />{' '}{tr('risk.of_hit_the_cap', { capHits, v1: n.toLocaleString('en-GB') })}</span>
              {setupInputs(ctx).ldCapDerived ? <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }} data-testid="risk-ld-cap-derived">{tr('risk.ld_cap_derived', { cap: num(m.ldCap), value: num(setupInputs(ctx).money.contractValue), pct: setupInputs(ctx).money.ldCapPct })}</span> : null}
            </div>
          </div>
        </div>
        <div style={{ flexGrow: 1 }} />
        {unlinked ? <div className="mono" data-testid="risk-ld-whole-unlinked" style={{ padding: '4px 14px 0', fontSize: 9.5, color: 'var(--warn-ink)' }}>{unlinked}</div> : null}
        {draftsOf(ctx).length > 0 && <div className="mono" data-testid="risk-ld-drafts" style={{ padding: '4px 14px 0', fontSize: 9.5, color: 'var(--bad-ink)' }}>{tr('risk.ld_drafts_left_out', { ids: draftsOf(ctx).map(x => x.id).join(', ') })}</div>}
        {basis.length > 0 && <div className="mono" data-testid="risk-ld-refs" style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 14px', padding: '4px 14px 0', fontSize: 9.5, color: 'var(--muted)' }}><span className="lbl">{tr('risk.ld_basis_label')}</span>
          {basis.map(b => <span key={b.id} data-testid={'risk-ld-ref-' + b.id}>{b.id} · {b.ref || <span style={{ color: 'var(--bad-ink)' }}>{tr('risk.ld_no_ref')}</span>}</span>)}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 10px 14px' }}>{rated ? null : <span className="tag warn sm"><span className="dot" />{tr('risk.placeholder_rate')}</span>}<span style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.35 }}>{tr('risk.ld_dates_come_from_the_register_rates')}</span></div>
      </>}
    </div>
  );
}

// Dual-axis chart (US-LD01): delay days past the LD date on x; share of iterations (frequency bars or the cumulative line) on the left;
// LD money of that many days on the right, bending flat where the cap bites. Inline SVG, no library.
const AX = { fontSize: 8.5, fill: 'var(--dim)', fontFamily: "var(--font-mono)" };
function LdChart({ ctx, st, res }) {
  const [mode, setMode] = useState('cum'); // 'cum' | 'freq'
  const c = st.contract, m = moneyOf(ctx, res), F = res && c && c.ldDate ? ldFigures(ctx, c, res, m) : null;
  const X = F && !F.whole.refused ? F.whole : null, curve = X ? ldDelayCurve(X.days, { ldRate: X.rate, capDays: F.capDays, ldCap: X.cap }) : null;
  const W = 520, H = 218, L = 44, R = 56, T = 14, B = 34, pw = W - L - R, ph = H - T - B;
  let body = null;
  if (curve) {
    const nx = curve.maxDays + 1, bw = pw / nx, fmax = Math.max(1e-9, ...curve.freq);
    const xp = x => L + (x + 0.5) * bw, yL = v => T + ph - ph * (mode === 'cum' ? v : v / fmax), yR = v => T + ph - ph * (curve.maxMoney > 0 ? v / curve.maxMoney : 0);
    const ticks = [0, 0.25, 0.5, 0.75, 1], step = Math.max(1, Math.ceil(curve.maxDays / 8));
    const p80 = X.S.p80;
    body = <>
      {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={T + ph - ph * t} y2={T + ph - ph * t} stroke={t ? 'var(--card-2)' : 'var(--line-2)'} />
        <text x={L - 4} y={T + ph - ph * t + 3} textAnchor="end" {...AX}>{mode === 'cum' ? Math.round(t * 100) + '%' : Math.round(t * fmax * 1000) / 10 + '%'}</text>
        {curve.maxMoney != null ? <text x={W - R + 4} y={T + ph - ph * t + 3} {...AX}>{num(t * curve.maxMoney)}</text> : null}</g>)}
      {mode === 'freq' ? curve.freq.map((f, x) => <rect key={x} x={L + x * bw + 0.5} y={yL(f)} width={Math.max(1, bw - 1)} height={T + ph - yL(f)} fill={x === 0 ? '#B7CFC0' : '#EDB8A9'} />) : <polyline points={curve.cum.map((v, x) => `${xp(x).toFixed(1)},${yL(v).toFixed(1)}`).join(' ')} fill="none" stroke="#14332C" strokeWidth="1.6" />}
      {curve.money[0] != null ? <polyline data-testid="risk-ld-chart-money" points={curve.money.map((v, x) => `${xp(x).toFixed(1)},${yR(v).toFixed(1)}`).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="1.8" /> : null}
      {curve.capKink ? <g data-testid="risk-ld-chart-kink"><circle cx={L + (curve.capKink.x + 0.5) * bw} cy={yR(curve.capKink.money)} r="3.4" fill="var(--panel)" stroke="var(--bad)" strokeWidth="1.5" /><text x={L + (curve.capKink.x + 0.5) * bw - 5} y={yR(curve.capKink.money) - 7} textAnchor="end" fontSize="8.5" fill="var(--bad)" fontFamily="var(--font-mono)">{tr('risk.ld_chart_kink', { x: Math.round(curve.capKink.x * 10) / 10, money: num(curve.capKink.money) })}</text></g> : null}
      {p80 <= curve.maxDays ? <><line x1={xp(p80)} x2={xp(p80)} y1={T} y2={T + ph} stroke="var(--ink)" strokeDasharray="2 3" /><text x={xp(p80) + 3} y={T + 9} fontSize="8.5" fill="var(--ink)" fontFamily="var(--font-mono)">P80</text></> : null}
      {curve.xs.filter(x => x % step === 0).map(x => <text key={x} x={xp(x)} y={T + ph + 12} textAnchor="middle" {...AX}>{x}</text>)}
      <text x={L + pw / 2} y={H - 6} textAnchor="middle" {...AX}>{tr('risk.ld_chart_x')}</text>
    </>;
  }
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ld-chart">
      <div className="hd"><span className="lbl">{tr('risk.ld_chart_title')}</span><span className="cap">{tr('risk.ld_chart_cap')}</span><div style={{ flexGrow: 1 }} />
        <div className="seg cream" data-testid="risk-ld-chart-mode"><button type="button" className={mode === 'cum' ? 'on' : ''} onClick={() => setMode('cum')}>{tr('risk.ld_chart_cum')}</button><button type="button" className={mode === 'freq' ? 'on' : ''} onClick={() => setMode('freq')}>{tr('risk.ld_chart_freq')}</button></div></div>
      {!curve ? <div className="cap" style={{ padding: 14 }} data-testid="risk-ld-chart-note">{F && F.whole.refused ? refusedText('whole', F.whole.refused) : !c || !c.ldDate ? tr('risk.ld_exposure_refused_no_ld_date_in_the') : tr('risk.run_the_simulation_to_see_ld_exposure')}</div> : <>
        <div style={{ padding: '4px 10px 0 6px' }}><svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }} role="img" aria-label={tr('risk.ld_chart_title')}>{body}</svg></div>
        <div className="mono" style={{ display: 'flex', gap: 14, padding: '2px 14px 8px', fontSize: 10, color: 'var(--muted)', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{mode === 'cum' ? tr('risk.ld_chart_cum') : tr('risk.ld_chart_freq')} · {tr('risk.ld_chart_left')}</span><span style={{ color: '#B23A20' }}>{tr('risk.ld_chart_money')} · {tr('risk.ld_chart_right')}</span>
          {X.rate == null ? <span style={{ color: 'var(--warn-ink)' }} data-testid="risk-ld-chart-norate">{tr('risk.ld_chart_norate')}</span> : null}
        </div>
      </>}
    </div>
  );
}

// Rates table (T-51-02): the open Projects-store version's rate records; a project not opened from the store,
// and the demo, keep them in memory (the demo seeded from its Project setup money, one rate confirmed).
// ponytail: in-memory rates for unsaved projects are lost on reload; save the project as a version to keep them.
const MEM_RATES = new Map();
const memStore = () => { const b = new Map(); return { loadRecords: () => [...b.values()].map(r => ({ ...r })), saveRecord: (c, k, r) => (b.set(r.id, { ...r }), { ...r }), deleteRecord: (c, k, id) => b.delete(id) }; };
function rateStoreFor(ctx) {
  const base = baseOf(ctx);
  if (base.cid) return ratesStore(records(), base.cid);
  let s = MEM_RATES.get(base.projectId);
  if (!s) {
    s = ratesStore(memStore(), null); MEM_RATES.set(base.projectId, s);
    if (base.demo) {
      const m = setupMoney(ctx), refs = setupInputs(ctx).ldRefs || {}, put = (type, target, value) => value != null && s.saveRate({ type, target, value, currency: 'k', ref: type === 'dayRate' ? null : refs[target] });
      put('ldRate', 'M060', m.ldRate); put('ldCap', 'M060', m.ldCap); put('dayRate', 'vessel', m.vesselDayRate);
      Object.entries(m.sectional || {}).forEach(([k, v]) => put('ldRate', k, v));
      s.confirm('ldRate:M060', 'Demo planner', '2026-09-01');
    }
  }
  return s;
}
// Money for the exposure panels (T-51-10): each rate from the Rates table (the open version's rate records),
// else Project setup money; a rate counts as confirmed only when its rate record is confirmed.
function moneyOf(ctx, res) {
  const m = setupMoney(ctx), whole = ctx.isDemo ? 'M060' : res ? res.tracked[0] : null;
  const rows = rateStoreFor(ctx).rates().filter(r => !rateDraft(r)), get = id => rows.find(r => r.id === id) || null;
  const pick = (id, fb) => { const r = id && get(id); return r ? [r.value, !!r.confirmed] : [fb ?? null, false]; };
  const [ldRate, cR] = pick(whole && 'ldRate:' + whole, m.ldRate), [ldCap, cC] = pick(whole && 'ldCap:' + whole, m.ldCap);
  const [vesselDayRate, cD] = pick('dayRate:vessel', m.vesselDayRate);
  const sectional = { ...(m.sectional || {}) }, sec = {};
  rows.filter(r => r.type === 'ldRate' && r.target !== whole).forEach(r => { sectional[r.target] = r.value; sec[r.target] = !!r.confirmed; });
  return { ...m, ldRate, ldCap, vesselDayRate, sectional, confirmed: { ldRate: cR, ldCap: cC, dayRate: cD, sec } };
}
const rateLabel = { ldRate: 'risk.rate_type_ld', ldCap: 'risk.rate_type_cap', dayRate: 'risk.rate_type_day' };
const rateErr = e => (e ? (/currency/.test(e) ? tr('risk.rate_err_currency') : tr('risk.rate_err_value')) : null);

function RatesTable({ ctx, st, res }) {
  const [, bump] = useState(0);
  const [draft, setDraft] = useState({});
  const [by, setBy] = useState('');
  const store = rateStoreFor(ctx), rates = store.rates();
  const targets = [...new Set([...(ctx.isDemo ? ['M060'] : res ? res.tracked : []), ...((st.contract && st.contract.sections) || []).map(s => s.act),
    ...rates.filter(r => r.type !== 'dayRate').map(r => r.target)].filter(Boolean))];
  const rows = rateRows(rates, targets), total = ratesTotalStatus(rows);
  const edit = (id, patch) => setDraft({ ...draft, [id]: { ...draft[id], ...patch } });
  const save = r => {
    const d = draft[r.id], out = store.saveRate({ type: r.type, target: r.target, value: d.value ?? r.rate?.value, currency: d.currency ?? r.rate?.currency ?? '', ref: { ...(r.rate && r.rate.ref), ...d.ref } });
    if (out.error) { ctx.toast(rateErr(out.error)); return; }
    const { [r.id]: _, ...rest } = draft; setDraft(rest); bump(x => x + 1);
  };
  const badge = r => (r.status === 'confirmed' ? <span className="tag ok sm" data-status="confirmed"><span className="dot" />{tr('risk.rate_confirmed', { at: r.rate.confirmed.at, by: r.rate.confirmed.by })}</span>
    : r.status === 'draft' ? <span className="tag fl sm" data-status="draft"><span className="dot" />{tr('risk.rate_draft', { parts: ldMissingParts(r.rate.ref).map(f => tr('timecost.ld_col_' + f)).join(', ') })}</span>
    : r.status === 'placeholder' ? <span className="tag warn sm" data-status="placeholder"><span className="dot" />{tr('risk.rate_placeholder')}</span>
      : <span className="tag sm" data-status="none" style={{ color: 'var(--muted)' }}>{tr('risk.rate_none')}</span>);
  const cols = '120px 70px 110px 70px minmax(0, 1fr) minmax(0, 1.3fr) auto';
    const refCell = r => {
    if (r.type === 'dayRate') return '—';
    if (!r.rate) return '—';
    const d = draft[r.id], ref = { ...r.rate.ref, ...(d && d.ref) };
    return <span style={{ display: 'flex', gap: 3 }} data-testid={'rate-ref-' + r.id}>{LD_REF_FIELDS.map(f => <input key={f} className={'cell mono' + (r.status === 'draft' && !(ref[f] || '').trim() ? ' err' : '')} style={{ width: 0, flex: '1 1 0' }} aria-label={tr('timecost.ld_col_' + f) + ' ' + r.target} placeholder={tr('timecost.ld_col_' + f)} value={ref[f] || ''} onChange={e => edit(r.id, { ref: { ...ref, [f]: e.target.value } })} data-testid={'rate-ref-' + f + '-' + r.id} />)}</span>;
  };
  return (
    <div style={{ padding: '8px 14px 0 14px' }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} data-testid="risk-rates">
        <div className="hd"><span className="lbl">{tr('risk.rates_title')}</span><span className="cap">{tr('risk.rates_cap')}</span><div style={{ flexGrow: 1 }} />
          <label className="mono" style={{ fontSize: 10.5 }}>{tr('risk.rate_confirm_as')}{' '}<input className="cell" style={{ width: 120 }} value={by} placeholder={tr('risk.rate_your_name')} onChange={e => setBy(e.target.value)} data-testid="rate-by" /></label>
          <span data-testid="rate-total">{tr('risk.rate_totals')}{' '}{total === 'confirmed' ? <span className="tag ok sm"><span className="dot" />{tr('risk.rate_confirmed_short')}</span> : <span className="tag warn sm"><span className="dot" />{tr('risk.rate_placeholder')}</span>}</span></div>
        <div className="mono" style={{ display: 'grid', gridTemplateColumns: cols, gap: '3px 8px', alignItems: 'center', padding: '6px 14px 8px 14px', fontSize: 10.5 }}>
          <span className="lbl">{tr('risk.rate_col_rate')}</span><span className="lbl">{tr('risk.rate_col_target')}</span><span className="lbl">{tr('risk.rate_col_value')}</span><span className="lbl">{tr('risk.rate_col_currency')}</span><span className="lbl">{tr('risk.rate_col_status')}</span><span className="lbl">{tr('risk.rate_col_ref')}</span><span />
          {rows.map(r => {
            const d = draft[r.id], value = d && d.value !== undefined ? d.value : r.rate ? r.rate.value : '', currency = d && d.currency !== undefined ? d.currency : r.rate ? r.rate.currency : '';
            const err = d ? rateErr(checkRate({ type: r.type, target: r.target, value, currency })) : null;
            return <React.Fragment key={r.id}>
              <span>{tr(rateLabel[r.type])}</span><span>{r.type === 'dayRate' ? tr('risk.rate_vessel') : r.target}</span>
              <input className={'cell mono' + (err ? ' err' : '')} aria-label={tr(rateLabel[r.type]) + ' ' + r.target} aria-invalid={!!err} value={value} placeholder={tr('risk.rate_none')} onChange={e => edit(r.id, { value: e.target.value })} data-testid={'rate-value-' + r.id} />
              <input className={'cell mono' + (err && /currency/i.test(err) ? ' err' : '')} aria-label={tr('risk.rate_col_currency') + ' ' + r.target} value={currency} placeholder="USD" onChange={e => edit(r.id, { currency: e.target.value })} />
              <span data-testid={'rate-status-' + r.id}>{badge(r)}{err ? <span style={{ color: 'var(--bad-ink)', marginLeft: 6 }} data-testid="rate-error">{err}</span> : null}</span>
              <span style={{ fontSize: 10 }}>{refCell(r)}</span>
              <span style={{ display: 'flex', gap: 4 }}>
                {d ? <button type="button" className="btn ink sm" disabled={!!err} onClick={() => save(r)}>{tr('risk.save')}</button> : null}
                {r.status === 'placeholder' && !d ? <button type="button" className="btn cream sm" disabled={!by.trim()} title={by.trim() ? '' : tr('risk.rate_name_needed')} onClick={() => { const o = store.confirm(r.id, by.trim()); if (o.error) ctx.toast(o.error); bump(x => x + 1); }} data-testid={'rate-confirm-' + r.id}>{tr('risk.rate_confirm')}</button> : null}
              </span>
            </React.Fragment>;
          })}
        </div>
      </div>
    </div>
  );
}

// Acceleration vs LD (T-51-03): is paying to finish sooner cheaper than the damages it avoids at P80?
// Demo: DEMO_ACCEL options. Real project: the acceleration plans saved on this version (Time–Cost · Acceleration).
function AccelCompare({ ctx, st, res }) {
  const c = st.contract, demo = !res && ctx.isDemo, base = baseOf(ctx);
  const mo = moneyOf(ctx, res), ldRate = mo.ldRate;
  let options = null, p80Days = null, why = null;
  if (demo) ({ options, p80Days } = DEMO_ACCEL);
  else if (!res) why = tr('risk.accel_run_first');
  else if (!c || !c.ldDate) why = tr('risk.ld_exposure_refused_no_ld_date_in_the');
  else {
    const m = mo, capDays = c.capDays != null ? c.capDays : m.ldRate > 0 && m.ldCap != null ? Math.floor(m.ldCap / m.ldRate) : null;
    p80Days = ldSummary(ldDays(res, 0, ldDayOf(ctx, c.ldDate, 'whole')), capDays).p80;
    let plans = []; try { plans = base.cid ? loadAccelPlans(records(), base.cid) : []; } catch { /* no store */ }
    options = plans.map(p => ({ name: p.name, saved: p.saved || 0, price: p.price }));
    if (!options.length) why = tr('risk.accel_no_plans');
  }
  const cmp = options && options.length ? accelCompare(options, { ldRate, p80Days }) : null;
  const money = v => (v == null ? <span style={{ color: 'var(--muted)' }}>{tr('risk.rate_none')}</span> : num(v));
  const cols = 'minmax(0, 1.6fr) 70px 90px 110px 90px minmax(0, 1.2fr)';
  return (
    <div className="panel" style={{ gridColumn: '1 / 4', display: 'flex', flexDirection: 'column' }} data-testid="risk-accel">
      <div className="hd"><span className="lbl">{tr('risk.accel_title')}</span><span className="cap">{tr('risk.accel_cap', { v0: p80Days ?? '—' })}</span><div style={{ flexGrow: 1 }} />
        {mo.confirmed.ldRate ? <span className="tag ok sm"><span className="dot" />{tr('risk.rate_confirmed_short')}</span> : <span className="tag warn sm" data-testid="risk-accel-placeholder"><span className="dot" />{tr('risk.rate_placeholder')}</span>}</div>
      {!cmp ? <div className="cap" style={{ padding: '10px 14px' }} data-testid="risk-accel-note">{why}</div> :
        <div className="mono" style={{ display: 'grid', gridTemplateColumns: cols, gap: '3px 10px', alignItems: 'center', padding: '6px 14px 10px 14px', fontSize: 10.5 }}>
          {['accel_col_option', 'accel_col_saved', 'accel_col_price', 'accel_col_avoided', 'accel_col_net', 'accel_col_verdict'].map(k => <span key={k} className="lbl">{tr('risk.' + k)}</span>)}
          {cmp.rows.map(r => <React.Fragment key={r.name}>
            <span style={{ fontWeight: cmp.best === r.name ? 700 : 400 }}>{r.name}</span><span>{r.saved} wd</span><span>{money(r.price)}</span>
            <span>{r.days != null && ldRate != null ? `${r.days} × ${num(ldRate)} = ` : ''}{money(r.avoided)}</span><span>{money(r.net)}</span>
            <span data-testid="risk-accel-verdict" data-verdict={r.verdict || 'none'}>{r.verdict === 'cheaper' ? <span className="tag ok sm">{tr(cmp.best === r.name ? 'risk.accel_best' : 'risk.accel_cheaper')}</span> : r.verdict === 'dearer' ? <span className="tag warn sm">{tr('risk.accel_dearer')}</span> : '—'}</span>
          </React.Fragment>)}
        </div>}
    </div>
  );
}

// Vessel-days on hire by revision (US-MS01, WP7): the spread days kept with each version of the open project, read through
// spreadDaysByRevision. null until read, or when the project is not in the Projects store (the demo keeps its own demo values).
export async function loadSpread(ctx) {
  const cid = ctx.isDemo || !ctx.project ? null : baseOf(ctx).cid;
  if (!cid) return null;
  try {
    const store = createStore({ E: null, fetchText: async () => '' }), ss = store.session();
    const p = ss && (await store.projects()).find(x => x.id === ss.project_id);
    return p ? spreadDaysByRevision(store, p.cutoffs) : null;
  } catch { return null; /* no store: no spread days */ }
}
function useSpread(ctx) {
  const [out, setOut] = useState(null);
  const cid = ctx.isDemo || !ctx.project ? null : baseOf(ctx).cid;
  useEffect(() => {
    let live = true; setOut(null);
    if (cid) loadSpread(ctx).then(r => { if (live) setOut(r); });
    return () => { live = false; };
  }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

function Standby({ ctx, st, res }) {
  const W = weatherSummary(res), demo = !res && ctx.isDemo, c = st.contract;
  const mo = moneyOf(ctx, res), vr = mo.vesselDayRate, spread = useSpread(ctx);
  const F = res && c && c.ldDate ? ldFigures(ctx, c, res, mo) : null, X = F && !F.whole.refused ? F.whole : null;
  // US-LD01: standby money = weather downtime on hire (all of it, wd) x the vessel day rate, and with the LD in one total, through exposureMoney
  const em = res && W ? exposureMoney(res, { ldDay: X ? X.ldDay : null, k: X ? X.k : 0, capDays: F ? F.capDays : null, ldRate: X ? X.rate : null, ldCap: X ? X.cap : null, dayRate: vr, confirmed: { ldRate: mo.confirmed.ldRate, ldCap: mo.confirmed.ldCap, dayRate: mo.confirmed.dayRate } }) : null;
  const p = demo ? DEMO_STANDBY.p : W ? [W.down.p50, W.down.p80, W.down.p90] : null;
  const ld80 = demo ? 5 : X ? X.S.p80 : null;
  const revs = spread ? spread.revisions.filter(r => r.has) : [], maxDays = Math.max(1, ...revs.map(r => r.totalVesselDays));
  const last = revs[revs.length - 1];
  const sp = em && em.standbyP ? [em.standbyP.p50, em.standbyP.p80, em.standbyP.p90] : null, tp = em && em.totalP ? [em.totalP.p50, em.totalP.p80, em.totalP.p90] : null;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-standby">
      <div className="hd"><span className="lbl">{tr('risk.vessel_standby')}</span><span className="cap">{demo ? tr('risk.work_barge_a1240_external_works') : W ? tr('risk.weather_exposed', { v0: W.acts.join(', ') }) : tr('risk.weather_exposed_spread')}</span><div style={{ flexGrow: 1 }} />{mo.confirmed.dayRate ? <span className="tag ok sm"><span className="dot" />{tr('risk.rate_confirmed_short')}</span> : <span className="tag warn sm"><span className="dot" />{tr('risk.placeholder_rate')}</span>}</div>
      <div style={{ padding: '8px 14px 0px 14px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span className="lbl">{tr('risk.vessel_days_on_hire_by_revision')}</span>
        {demo ? <>
          {DEMO_STANDBY.revs.map(([rev, w, d, col], i) => <div key={rev} style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) 40px', gap: 8, alignItems: 'center' }}><span className="mono" style={{ fontSize: 10.5, color: i === 2 ? undefined : '#8A8264', fontWeight: i === 2 ? 600 : 400 }}>{rev}</span><div className="trk" style={{ height: 12 }}><i style={{ width: w + '%', background: col }} /></div>{i === 2 ? <b className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{d} d</b> : <span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{d} d</span>}</div>)}
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{tr('risk.from_the_vessel_gantt_import_hire_25_10')}</span>
        </> : revs.length ? <div data-testid="risk-standby-spread" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {revs.slice(-4).map((r, i, a) => <div key={r.cid} style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 52px', gap: 8, alignItems: 'center' }}><span className="mono" style={{ fontSize: 10.5, color: i === a.length - 1 ? undefined : '#8A8264', fontWeight: i === a.length - 1 ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span><div className="trk" style={{ height: 12 }}><i style={{ width: (r.totalVesselDays / maxDays * 100) + '%', background: i === a.length - 1 ? '#14332C' : '#9DB4A8' }} /></div><span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{r.totalVesselDays} d</span></div>)}
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }} data-testid="risk-standby-hire">{vr != null ? tr('risk.standby_hire', { days: last.totalVesselDays, rate: num(vr), money: num(last.totalVesselDays * vr) }) : <>{tr('risk.standby_hire_norate', { days: last.totalVesselDays })} <Rate ctx={ctx} v={null} field="vesselDayRate" label={tr('risk.vessel_day_rate')} /></>}</span>
        </div> : <span className="cap">{tr('risk.needs_the_excel_vessel_gantt_import_for')}</span>}
      </div>
      {p ? <div style={{ margin: '10px 14px 0px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
        {['P50', 'P80', 'P90'].map((l, i) => <div key={l} style={{ border: '1px solid ' + (i === 1 ? '#14332C' : '#E0D6C2'), borderRadius: 8, padding: '6px 9px', background: '#F6F0E2' }}><span className="lbl">{tr('risk.standby', { l })}</span><br /><b style={{ fontSize: 16 }}>{p[i]}<small style={{ fontSize: 10, color: '#8A8264', fontWeight: 500 }}> d</small></b><br /><span className="mono" data-testid={'risk-standby-money-' + l} style={{ fontSize: 9, color: '#9A6E12' }}>{vr != null && typeof p[i] === 'number' ? `× ${num(vr)} = ${num(sp ? sp[i] : p[i] * vr)}` : tr('risk.vessel_day_rate')}</span></div>)}
      </div> : <div className="cap" style={{ padding: '10px 14px' }}>{tr('risk.standby_comes_from_weather_downtime')}</div>}
      {tp ? <div style={{ margin: '8px 14px 0px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }} data-testid="risk-standby-total">
        {['P50', 'P80', 'P90'].map((l, i) => <div key={l} style={{ border: '1px dashed ' + (i === 1 ? '#14332C' : '#C9BDA3'), borderRadius: 8, padding: '5px 9px' }}><span className="lbl">{tr('risk.standby_total', { l })}</span><br /><b className="mono" data-testid={'risk-standby-total-' + l} style={{ fontSize: 13 }}>{num(tp[i])}</b>{em.placeholder ? <span className="mono" style={{ fontSize: 9, color: '#9A6E12' }}> {tr('risk.placeholder_rate')}</span> : null}</div>)}
        <span className="mono" style={{ gridColumn: '1 / 4', fontSize: 9.5, color: 'var(--muted)' }}>{tr('risk.standby_total_note')}{W ? ' ' + tr('risk.standby_claimable', { n: W.claim.p80 }) : ''}</span>
      </div> : em && em.noLdRate && sp ? <div className="mono" style={{ margin: '6px 14px 0', fontSize: 9.5, color: 'var(--warn-ink)' }}>{tr('risk.standby_total_needs_ld')}</div> : null}
      <div style={{ flexGrow: 1 }} />
      {p ? <div style={{ margin: '8px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: 'var(--card)', fontSize: 10.5, lineHeight: 1.45, color: 'var(--text-2)' }}>{tr('risk.sits_beside_ld_at_p80_standby_days', { v0: p[1] })}{' '}<span className="mono" style={{ color: 'var(--warn-ink)' }}>{tr('risk.vessel_day_rate_2')}</span>{ld80 != null ? <>{' '}{tr('risk.vs_ld_days', { ld80 })}{' '}<span className="mono" style={{ color: 'var(--warn-ink)' }}>{tr('risk.ld_rate')}</span></> : null}{tr('risk.in_marine_work_standby_is_often_the')}</div> : null}
    </div>
  );
}

function Weather({ ctx, st, res }) {
  const w = st.weather;
  const set = patch => ctx.setAn('risk', { weather: { ...(w || { name: 'imported', acts: [], allowanceWd: 0, treatment: 'included', alpha: 0.8 }), ...patch } });
  const W = weatherSummary(res);
  const demo = !res && ctx.isDemo;
  const importCsv = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = parseHindcast(await f.text());
    if (r.error) ctx.toast(tr('risk.hindcast_refused', { error: r.error })); else { set({ monthly: r.monthly, name: f.name.replace(/\.[^.]+$/, ''), source: 'import', years: null, resolution: null }); ctx.toast(tr('risk.hindcast_imported_re_run_to_apply')); }
    e.target.value = '';
  };
  // months covered by the weather-exposed activities (deterministic dates), five columns as drawn
  const m0 = dayDate(ctx.startDate, 0).getUTCMonth();
  const acts = (w && w.acts) || [];
  const cpm = ctx.cpm;
  const first = cpm && acts.length ? Math.min(...acts.map(id => cpm.ES[id] ?? Infinity)) : null;
  const startM = demo ? 8 : first != null && isFinite(first) ? (m0 + Math.floor(first / 30.44) + 11) % 12 : m0;
  const cols = [0, 1, 2, 3, 4].map(i => (startM + i) % 12);
  const spanDays = 5 * 30.44, off = first != null && isFinite(first) ? (Math.floor(first / 30.44) - 1) * 30.44 : 0;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-weather">
      <div className="hd"><span className="lbl">{tr('risk.weather_window')}</span><span className="cap">{demo ? tr('risk.barge_and_envelope_work_oct_dec') : acts.length ? tr('risk.weather_exposed', { v0: acts.join(', ') }) : tr('risk.no_weather_exposed_activities')}</span><div style={{ flexGrow: 1 }} />
        <label className="btn cream ghost sm" style={{ cursor: 'pointer', height: 20 }}>{tr('risk.hindcast')}<input type="file" accept=".csv,text/csv" onChange={importCsv} style={{ display: 'none' }} /></label>
        {w && w.monthly ? <span className="tag ok sm"><span className="dot" />{w.name}</span> : <span className="tag warn sm"><span className="dot" />{tr('risk.no_hindcast')}</span>}</div>
      {!w || !w.monthly ? <div style={{ padding: 14, fontSize: 11.5, lineHeight: 1.5 }} data-testid="risk-weather-refused"><b>{tr('risk.weather_not_modelled')}</b>{' '}{tr('risk.missing_input')}{' '}<b>{tr('risk.hindcast_dataset')}</b>{' '}{tr('risk.month_workable_share_within_limits')}</div> : <>
        <div className="mono" style={{ padding: '8px 14px 0px 14px', display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 6, fontSize: 10 }}>
          <div style={{ border: '1px solid var(--line)', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.limits')}</span><br />{w.limits ? tr('risk.hs_m_wind_m_s', { v0: w.limits.hs.toFixed(1), wind: w.limits.wind }) : tr('risk.from_the_dataset')}</div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.factor')}</span><br />{tr('risk.ops_12_h', { v0: (w.alpha ?? 1).toFixed(2) })}</div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.dataset')}</span><br />{w.name}{w.years ? ` · ${w.years} yr` : ''}</div>
        </div>
        <div style={{ padding: '10px 14px 0px 14px' }}>
          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 2, fontSize: 9, color: 'var(--muted)', textAlign: 'center' }}>{cols.map(m => <span key={m}>{MONTHS[m]}</span>)}</div>
          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 2, fontSize: 10, textAlign: 'center', marginTop: 2 }}>{cols.map(m => <span key={m} style={{ background: wCol(w.monthly[m]), borderRadius: 3, lineHeight: '20px' }}>{Math.round(w.monthly[m] * 100)}%</span>)}</div>
          <div style={{ position: 'relative', height: 40, marginTop: 4, borderBottom: '1px dashed var(--line)' }}>
            {demo ? <>
              <div style={{ position: 'absolute', left: '28.8%', width: '5.8%', top: 4, height: 14, borderRadius: 3, background: 'var(--ink)' }} /><span className="mono" style={{ position: 'absolute', left: '36%', top: 4, fontSize: 9.5, color: 'var(--text-2)', lineHeight: '14px' }}>{tr('risk.a1200_cladding_15_10_24_10')}</span>
              <div style={{ position: 'absolute', left: '35.3%', width: '13.1%', top: 22, height: 14, borderRadius: 3, background: 'var(--bad)' }} /><span className="mono" style={{ position: 'absolute', left: '50%', top: 22, fontSize: 9.5, color: 'var(--text-2)', lineHeight: '14px' }}>{tr('risk.a1240_external_works_barge')}</span>
            </> : cpm ? acts.slice(0, 2).map((id, i) => {
              const l = Math.max(0, (cpm.ES[id] - off) / spanDays * 100), wd = Math.max(1, (cpm.EF[id] - cpm.ES[id]) / spanDays * 100);
              const a = ctx.project && ctx.project.activities.find(x => x.id === id);
              return <React.Fragment key={id}><div style={{ position: 'absolute', left: l + '%', width: wd + '%', top: 4 + i * 18, height: 14, borderRadius: 3, background: i ? 'var(--bad)' : 'var(--ink)' }} /><span className="mono" style={{ position: 'absolute', left: Math.min(70, l + wd + 1) + '%', top: 4 + i * 18, fontSize: 9.5, color: 'var(--text-2)', lineHeight: '14px', whiteSpace: 'nowrap' }}>{id} {a ? a.name : ''} · {fmtFinish(ctx.startDate, cpm.ES[id] + 1, 'd')}–{fmtFinish(ctx.startDate, cpm.EF[id], 'd')}</span></React.Fragment>;
            }) : null}
          </div>
          <span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{tr('risk.workable_share_of_records_within_limits', { v0: w.resolution || 'recorded' })}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px 0 14px', fontSize: 10.5 }} className="mono">
          <span>{tr('risk.acts')}{' '}<input className="cell mono" style={{ width: 90 }} aria-label={tr('risk.weather_activities')} value={acts.join(' ')} onChange={e => set({ acts: e.target.value.split(/[\s,]+/).filter(Boolean) })} /></span>
          <span>{tr('risk.allowance')}{' '}<input className="cell mono" style={{ width: 36 }} aria-label={tr('risk.weather_allowance')} value={w.allowanceWd} onChange={e => set({ allowanceWd: +e.target.value || 0 })} /> wd</span>
          <div className="seg cream" style={{ padding: 2 }}><button type="button" style={{ height: 20 }} className={w.treatment !== 'claimable' ? 'on' : ''} onClick={() => set({ treatment: 'included' })}>{tr('risk.included')}</button><button type="button" style={{ height: 20 }} className={w.treatment === 'claimable' ? 'on' : ''} onClick={() => set({ treatment: 'claimable' })}>{tr('risk.claimable')}</button></div>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div className="mono" style={{ margin: '6px 14px 6px 14px', display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '2px 14px', fontSize: 10.5 }}>
          <span style={{ color: 'var(--muted)' }}>{tr('risk.weather_downtime')}</span><span>P50 {demo ? DEMO_WEATHER.down[0] : W ? W.down.p50 : '—'} wd</span><span>P80 {demo ? DEMO_WEATHER.down[1] : W ? W.down.p80 : '—'} wd</span>
          <span style={{ color: 'var(--muted)' }}>{tr('risk.less_allowance_wd', { v0: demo ? DEMO_WEATHER.allowance : w.allowanceWd, v1: ctx.isDemo ? tr('risk.demo_value_2') : '' })}</span><b>P50 {demo ? DEMO_WEATHER.net[0] : W ? W.claim.p50 : '—'} wd</b><b>P80 {demo ? DEMO_WEATHER.net[1] : W ? W.claim.p80 : '—'} wd</b>
        </div>
        <div style={{ padding: '0px 14px 10px 14px' }}><span className="tag sm" style={{ color: '#14332C' }} data-testid="risk-allowance-treatment">{tr('risk.allowance_treatment', { v0: (W ? W.treatment : w.treatment) === 'claimable' ? tr('risk.measured_and_claimable') : tr('risk.included_in_programme') })}</span></div>
      </>}
    </div>
  );
}

// LD02 · expected LD against crash cost: the run's finish distribution moved earlier by the days each crash step gains (the
// crash is taken as certain), E[LD] and P80 LD per step, the least crash cost + E[LD] marked, a recommended-recovery summary with export.
// The crash sequence is the time-cost track's (useCrash: the projected steps, never edited here); the body mounts only on request because it
// recalculates that sequence. Money from the same rates as the LD panel; a missing rate is "No rate set", never 0.
function EldChart({ T }) {
  const W = 460, H = 190, L = 40, R = 10, Tp = 12, B = 28, pw = W - L - R, ph = H - Tp - B;
  const rows = T.rows.filter(r => r.crashCost != null && r.eld != null);
  if (rows.length < 2) return null;
  const xmax = Math.max(1, ...rows.map(r => r.gain)), ymax = Math.max(1e-9, ...rows.flatMap(r => [r.crashCost, r.eld, r.total]));
  const xp = g => L + pw * g / xmax, yp = v => Tp + ph - ph * Math.max(0, v) / ymax;
  const line = (f, col, id) => <polyline data-testid={id} points={rows.map(r => `${xp(r.gain).toFixed(1)},${yp(f(r)).toFixed(1)}`).join(' ')} fill="none" stroke={col} strokeWidth="1.6" />;
  const b = T.bestRow;
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }} role="img" aria-label={tr('risk.eld_title')}>
    {[0, 0.5, 1].map(t => <g key={t}><line x1={L} x2={W - R} y1={Tp + ph - ph * t} y2={Tp + ph - ph * t} stroke={t ? 'var(--card-2)' : 'var(--line-2)'} /><text x={L - 4} y={Tp + ph - ph * t + 3} textAnchor="end" {...AX}>{num(t * ymax)}</text></g>)}
    {line(r => r.crashCost, '#8A8264', 'eld-line-cost')}{line(r => r.eld, '#D9482B', 'eld-line-ld')}{line(r => r.total, '#14332C', 'eld-line-total')}
    {rows.map(r => <circle key={r.step} cx={xp(r.gain)} cy={yp(r.total)} r={b && r.step === b.step ? 4.2 : 2} fill={b && r.step === b.step ? '#2F6B4F' : '#14332C'} />)}
    {b ? <text x={xp(b.gain)} y={yp(b.total) - 8} textAnchor="middle" fontSize="8.5" fill="var(--ok)" fontWeight="700" fontFamily="var(--font-mono)" data-testid="eld-best-mark">{tr('risk.eld_best_mark', { step: b.step })}</text> : null}
    <text x={L + pw / 2} y={H - 6} textAnchor="middle" {...AX}>{tr('risk.eld_x')}</text>
    <g fontSize="8.5" fontFamily="var(--font-mono)"><text x={W - R} y={Tp + 8} textAnchor="end" fill="var(--dim)">{tr('risk.eld_crash_cost')}</text><text x={W - R} y={Tp + 18} textAnchor="end" fill="var(--bad)">E[LD]</text><text x={W - R} y={Tp + 28} textAnchor="end" fill="var(--ink)">{tr('risk.eld_sum')}</text></g>
  </svg>;
}

function EldBody({ ctx, st, res }) {
  const T0 = useCrash(ctx), c = st.contract, mo = moneyOf(ctx, res), F = ldFigures(ctx, c, res, mo), X = F.whole;
  if (X.refused) return <div className="cap" style={{ padding: 14, color: 'var(--bad-ink)' }} data-testid="risk-eld-refused">{refusedText('whole', X.refused)}</div>;
  const rows = crashContract(T0.full[T0.full.length - 1]);
  const T = ldTradeoff(rows, res, { k: X.k, ldDay: X.ldDay, ldRate: mo.ldRate, ldCap: mo.ldCap, capDays: F.capDays });
  const placeholder = !(mo.confirmed.ldRate && mo.confirmed.ldCap);
  if (T.refused === 'no-crash' || rows.length < 2) return <div className="cap" style={{ padding: 14 }} data-testid="risk-eld-nocrash">{tr('risk.eld_no_crash')}</div>;
  const money = v => (v == null ? <span style={{ color: 'var(--muted)' }}>{tr('risk.rate_none')}</span> : num(v));
  const meta = { project: ctx.meta.name, rev: ctx.meta.rev, seed: res.seed, iterations: res.iterations, ldDate: c.ldDate };
  const exp = kind => { const x = tradeoffExport(T, meta, { placeholder }); download('ld-vs-crash-seed' + res.seed + '.' + kind, x[kind], kind === 'md' ? 'text/markdown' : 'text/csv'); };
  const b = T.bestRow, cols = '34px minmax(0, 1.4fr) 54px 74px 74px 62px 74px 74px 74px';
  // the P80 view of the same steps through accelCompare (Acceleration vs LD): days saved against the P80 LD-days, priced at the LD rate
  const p80 = accelCompare(T.rows.slice(1).map(r => ({ name: tr('risk.eld_step', { step: r.step }), saved: r.gain, price: r.crashCost })), { ldRate: mo.ldRate, p80Days: T.rows[0].p80Days });
  return <>
    <div style={{ display: 'grid', gridTemplateColumns: '460px minmax(0, 1fr)', gap: 12, padding: '6px 14px 0' }}>
      <div><EldChart T={T} /></div>
      <div data-testid="risk-eld-summary" style={{ border: '1.5px solid var(--ink)', borderRadius: 8, padding: '8px 10px', background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, lineHeight: 1.45 }}>
        <b style={{ fontSize: 12 }}>{tr('risk.eld_recommended')}</b>
        {b ? <>
          <span data-testid="risk-eld-best">{tr('risk.eld_best_line', { step: b.step, acts: b.acts.join(' + ') || '—', gain: b.gain })}</span>
          <span className="mono">{tr('risk.eld_cost_line', { cost: num(b.crashCost), from: num(T.rows[0].eld), to: num(b.eld), net: num(b.net) })}</span>
          <span className="mono">{tr('risk.eld_p80_line', { from: num(T.rows[0].p80Ld), to: num(b.p80Ld) })}</span>
        </> : <span data-testid="risk-eld-nobest">{T.refused === 'no-rate' ? <>{tr('risk.eld_needs_rate')} <Rate ctx={ctx} v={null} field="ldRate" label={tr('risk.ld_rate')} /></> : tr('risk.eld_unpriced')}</span>}
        {mo.ldRate != null ? <span className="mono" style={{ fontSize: 10 }} data-testid="risk-eld-p80-view">{p80.best ? tr('risk.eld_p80_view', { name: p80.best }) : tr('risk.eld_p80_view_none')}</span> : null}
        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{tr('risk.eld_assumption')}</span>
        <div style={{ display: 'flex', gap: 6 }}><button type="button" className="btn cream sm" data-testid="risk-eld-csv" onClick={() => exp('csv')}>{tr('risk.export')}</button><button type="button" className="btn cream sm" data-testid="risk-eld-md" onClick={() => exp('md')}>{tr('risk.export_md')}</button></div>
      </div>
    </div>
    <div className="mono" style={{ display: 'grid', gridTemplateColumns: cols, gap: '3px 8px', alignItems: 'center', padding: '6px 14px 10px', fontSize: 10.5 }}>
      {['eld_col_step', 'eld_col_crashed', 'eld_col_gain', 'eld_col_cost', 'eld_col_eld', 'eld_col_p80d', 'eld_col_p80ld', 'eld_col_saved', 'eld_col_total'].map(k => <span key={k} className="lbl">{tr('risk.' + k)}</span>)}
      {T.rows.map(r => <React.Fragment key={r.step}>
        <span style={{ fontWeight: b && r.step === b.step ? 700 : 400 }} data-testid={b && r.step === b.step ? 'risk-eld-best-row' : undefined}>{r.step}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.acts.join(' + ') || '—'}</span><span>{r.gain} d</span>
        <span>{r.crashCost == null ? <span style={{ color: '#8A8264' }}>{tr('risk.eld_unpriced_short')}</span> : num(r.crashCost)}</span><span>{money(r.eld)}</span><span>{r.p80Days} d</span><span>{money(r.p80Ld)}</span><span>{money(r.eldSaved)}</span><span style={{ fontWeight: b && r.step === b.step ? 700 : 400 }}>{money(r.total)}</span>
      </React.Fragment>)}
    </div>
  </>;
}

function ExpectedLd({ ctx, st, res }) {
  const [open, setOpen] = useState(false);
  const c = st.contract, mo = moneyOf(ctx, res);
  const why = !res ? tr('risk.accel_run_first') : !c || !c.ldDate ? tr('risk.ld_exposure_refused_no_ld_date_in_the') : null;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-expected-ld">
      <div className="hd"><span className="lbl">{tr('risk.eld_title')}</span><span className="cap">{tr('risk.eld_cap')}</span><div style={{ flexGrow: 1 }} />
        {mo.confirmed.ldRate && mo.confirmed.ldCap ? <span className="tag ok sm"><span className="dot" />{tr('risk.rate_confirmed_short')}</span> : <span className="tag warn sm" data-testid="risk-eld-placeholder"><span className="dot" />{tr('risk.rate_placeholder')}</span>}</div>
      {why ? <div className="cap" style={{ padding: '10px 14px' }} data-testid="risk-eld-note">{why}</div>
        : !open ? <div style={{ padding: '10px 14px' }}><button type="button" className="btn cream sm" data-testid="risk-eld-compute" onClick={() => setOpen(true)}>{tr('risk.eld_compute')}</button><span className="cap" style={{ marginLeft: 10 }}>{tr('risk.eld_compute_hint')}</span></div>
          : <EldBody ctx={ctx} st={st} res={res} />}
    </div>
  );
}

export default function Exposure({ ctx }) {
  const st = riskState(ctx), res = currentResult(ctx, st);
  const [edit, setEdit] = useState(false);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'auto' }} data-testid="risk-exposure">
      <RiskStyle />
      <Basis ctx={ctx} st={st} res={res} onEdit={() => setEdit(!edit)} />
      {edit ? <ContractEditor ctx={ctx} st={st} onClose={() => setEdit(false)} /> : null}
      <RatesTable ctx={ctx} st={st} res={res} />
      <div style={{ display: 'grid', gridTemplateColumns: '540px minmax(0, 1fr) minmax(0, 1fr)', gridTemplateRows: '356px minmax(330px, auto) auto auto', gap: 10, padding: '10px 14px 12px 14px', flex: 'none' }}>
        <div style={{ gridColumn: '1 / 4', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 10, minHeight: 0 }}>
          <RegisterPanel ctx={ctx} st={st} />
          <Heatmap ctx={ctx} st={st} />
        </div>
        <LdPanel ctx={ctx} st={st} res={res} />
        <Standby ctx={ctx} st={st} res={res} />
        <Weather ctx={ctx} st={st} res={res} />
        <AccelCompare ctx={ctx} st={st} res={res} />
        <LdChart ctx={ctx} st={st} res={res} />
        <div style={{ gridColumn: '2 / 4', minWidth: 0, display: 'flex', flexDirection: 'column' }}><ExpectedLd ctx={ctx} st={st} res={res} /></div>
      </div>
    </div>
  );
}
Exposure.caption = riskCaption;
Exposure.tags = ctx => { const m = moneyOf(ctx, currentResult(ctx, riskState(ctx))); return m.confirmed.ldRate && m.confirmed.ldCap ? null : <span className="tag warn"><span className="dot" />{tr('risk.rates_are_placeholders')}</span>; };
