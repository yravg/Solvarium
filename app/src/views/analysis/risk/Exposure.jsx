import React, { useState } from 'react';
import { RiskStyle, riskState, currentResult, fmtFinish, dayIndex, dayDate, pctS, download, setupMoney, setupInputs, Rate, num } from './common.jsx';
import { addWd, contractCalendar } from '../../../analysis/forensics/eot.js';
import { ldExposure, ldRefOf, ldMissingParts, LD_REF_FIELDS, wholeKey } from '../../../analysis/timecost/costs.js';
import { riskCaption } from './Results.jsx';
import { RegisterPanel, Heatmap } from './Register.jsx';
import { ldDays, ldSummary, ldHistogram, LD_BINS, weatherSummary, parseHindcast, exposureExport, ldBasis, ratesStore, rateDraft, checkRate, rateRows, ratesTotalStatus, accelCompare } from '../../../analysis/risk/exposure.js';
import { baseOf, records } from '../../../analysis/timecost/model.js';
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
  const ld = ldDayOf(ctx, c.ldDate, 'whole');
  const x = exposureExport(res, ld, capDays, m, { project: ctx.meta.name, rev: ctx.meta.rev, seed: res.seed, iterations: res.iterations, ldDate: fmtFinish(ctx.startDate, ld + 1, 'd', true), ldRef: ldRefOf(setupInputs(ctx), 'whole'), ldDrafts: draftsOf(ctx), fmt: t => fmtFinish(ctx.startDate, t, 'd', true) });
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
    const x = res && c && c.ldDate ? exposureFile(ctx, res, c) : null;
    if (!x) { ctx.toast(tr('risk.run_the_simulation_and_enter_the_ld')); return; }
    download(`ld-exposure-seed${res.seed}.${kind}`, x[kind], kind === 'md' ? 'text/markdown' : 'text/csv');
  };
  return (
    <div style={{ padding: '10px 14px 0px 14px' }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, height: 44, padding: '0px 10px 0px 14px' }} data-testid="risk-ld-basis">
        <span className="lbl">{tr('risk.ld_basis')}</span>
        <span className="mono" style={{ fontSize: 11, color: '#3E4B41' }}>{tr('risk.register', { rev: ctx.meta.rev })}</span>
        <div style={{ width: 1, height: 22, background: '#E0D6C2' }} />
        {c ? <>
          <span className="mono" style={{ fontSize: 11, color: '#3E4B41' }}>{tr('risk.whole_works', { v0: res ? res.tracked[0] : 'M060' })}{' '}<b style={{ color: '#16261F' }}>{d(c.contractDate)} + EoT {c.eotWd || 0} wd = {d(c.ldDate)}</b></span>
          {(c.sections || []).map(s => <span key={s.name} className="mono" style={{ fontSize: 11, color: '#3E4B41' }}>{s.name} · {s.act || (res && res.tracked[1]) || 'M040'} <b style={{ color: '#16261F' }}>{d(s.ldDate)}</b></span>)}
          {ctx.isDemo ? <span className="tag sm" style={{ color: '#5C6B60' }}>{tr('risk.claim_ev_03_time_barred_no_ld_move')}</span> : null}
        </> : <span className="tag warn sm"><span className="dot" />{tr('risk.no_contract_eot_register_ld_exposure')}</span>}
        <button type="button" className="btn cream ghost sm" onClick={onEdit}>{tr('risk.edit')}</button>
        <div style={{ flexGrow: 1 }} />
        <span className="mono" style={{ fontSize: 10.5, color: '#8A8264' }}>{res ? tr('risk.it_seed', { v0: res.iterations.toLocaleString('en-GB'), seed: res.seed }) : ctx.isDemo ? tr('risk.it_seed', { v0: DEMO_RUN.iterations.toLocaleString('en-GB'), seed: DEMO_RUN.seed }) : tr('risk.no_run_yet')}</span>
        <div className="seg cream"><button type="button" className={st.mode === 'pre' ? 'on' : ''} onClick={() => set({ mode: 'pre' })}>{tr('risk.pre_mitigation')}</button><button type="button" className={st.mode === 'post' ? 'on' : ''} onClick={() => set({ mode: 'post' })}>{tr('risk.post')}</button></div>
        <button className="btn cream ghost sm" type="button" onClick={() => exportAs('csv')}>{tr('risk.export')}</button>
        <button className="btn cream ghost sm" type="button" onClick={() => exportAs('md')}>{tr('risk.export_md')}</button>
      </div>
    </div>
  );
}

function ContractEditor({ ctx, st, onClose }) {
  const [c, setC] = useState(st.contract || { contractDate: '', eotWd: 0, ldDate: '', sections: [], capDays: null });
  const iso = s => { const t = dayIndex(ctx.startDate, s); if (t == null) return ''; const x = dayDate(ctx.startDate, t); return x.toISOString().slice(0, 10); };
  const ok = !!c.ldDate;
  return (
    <div style={{ padding: '8px 14px 0 14px' }}>
      <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', padding: '8px 14px' }} data-testid="risk-contract-editor">
        <span className="lbl" style={{ width: '100%' }}>{tr('risk.contract_eot_register_entered_never')}</span>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.contract_completion')}<br /><input type="date" className="cell" value={iso(c.contractDate)} onChange={e => setC({ ...c, contractDate: e.target.value })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.eot_granted_wd')}<br /><input className="cell mono" style={{ width: 60 }} value={c.eotWd} onChange={e => setC({ ...c, eotWd: +e.target.value || 0 })} /></label>
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_date_whole_works')}<br /><input type="date" className={'cell' + (ok ? '' : ' err')} value={iso(c.ldDate)} onChange={e => setC({ ...c, ldDate: e.target.value })} /></label>
        {(c.sections || []).map((s, i) => <label key={i} className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_date', { name: s.name })}<br /><input type="date" className="cell" value={iso(s.ldDate)} onChange={e => setC({ ...c, sections: c.sections.map((x, k) => (k === i ? { ...x, ldDate: e.target.value } : x)) })} /></label>)}
        <label className="mono" style={{ fontSize: 11 }}>{tr('risk.ld_cap_ld_days')}<br /><input className="cell mono" style={{ width: 60 }} value={c.capDays ?? ''} placeholder="20" onChange={e => setC({ ...c, capDays: e.target.value === '' ? null : +e.target.value })} /></label>
        <div style={{ flexGrow: 1 }} />
        <button type="button" className="btn cream sm" onClick={onClose}>{tr('risk.cancel')}</button>
        <button type="button" className="btn ink sm" disabled={!ok} onClick={() => { ctx.setAn('risk', { contract: c }); onClose(); }}>{tr('risk.save')}</button>
      </div>
    </div>
  );
}

function LdPanel({ ctx, st, res }) {
  const [whole, setWhole] = useState(true);
  const c = st.contract;
  let hist, bins = LD_BINS, rows, pLd, capLine, capBar, capHits, note, markers = {};
  const m = moneyOf(ctx, res), basis = ldBasis(setupInputs(ctx));
  const capDays = c && c.capDays != null ? c.capDays : m.ldRate > 0 && m.ldCap != null ? Math.floor(m.ldCap / m.ldRate) : ctx.isDemo ? 20 : null;
  const secAct = ((c && c.sections) || [])[0]?.act || 'M040', secRate = m.sectional && m.sectional[secAct];
  if (!res && ctx.isDemo) {
    hist = DEMO_LD.hist.map(h => h[0]); markers = Object.fromEntries(DEMO_LD.hist.map((h, i) => [i, h[3]]).filter(x => x[1]));
    rows = [['LD date', '25/10', '05/12'], ['P50', '0 d · none', 2], ['P80', 2, 5], ['P90', 4, 8]]; pLd = DEMO_LD.pLd;
    capLine = '8 of 20 LD-days · 40%'; capBar = 0.4; capHits = 0; note = 'LD-days past 05/12 · 24% of iterations owe none';
  } else if (res && c && c.ldDate) {
    const sec = (c.sections || [])[0];
    const secK = sec ? Math.max(0, res.tracked.indexOf(sec.act || res.tracked[1])) : null;
    const W = ldSummary(ldDays(res, 0, ldDayOf(ctx, c.ldDate, 'whole')), capDays);
    const S = sec && sec.ldDate && secK != null ? ldSummary(ldDays(res, secK, ldDayOf(ctx, sec.ldDate, sec.act)), null) : null;
    const days = ldDays(res, whole || !S ? 0 : secK, whole || !S ? ldDayOf(ctx, c.ldDate, 'whole') : ldDayOf(ctx, sec.ldDate, sec.act));
    hist = ldHistogram(days);
    const Q = whole || !S ? W : S;
    const binOf = d => (d === 0 ? 0 : Math.min(7, Math.ceil(d / 2)));
    markers = { [binOf(Q.p50)]: 'P50', [binOf(Q.p80)]: 'P80', [binOf(Q.p90)]: 'P90' };
    const f = x => (S ? x : '—');
    rows = [['LD date', S ? fmtFinish(ctx.startDate, ldDayOf(ctx, sec.ldDate, sec.act) + 1, 'd') : '—', fmtFinish(ctx.startDate, ldDayOf(ctx, c.ldDate, 'whole') + 1, 'd')],
      ['P50', f(S && (S.p50 ? S.p50 : '0 d · none')), W.p50 || '0 d · none'], ['P80', f(S && (S.p80 || '0 d · none')), W.p80 || '0 d · none'], ['P90', f(S && (S.p90 || '0 d · none')), W.p90 || '0 d · none']];
    pLd = [S ? pctS(S.pLd) : '—', pctS(W.pLd)];
    capLine = W.cap ? `${W.p90} of ${W.cap} LD-days · ${pctS(W.capUse)}` : tr('risk.no_cap_entered'); capBar = W.capUse || 0; capHits = W.capHits;
    note = `LD-days past ${fmtFinish(ctx.startDate, (whole || !S ? ldDayOf(ctx, c.ldDate, 'whole') : ldDayOf(ctx, sec.ldDate, sec.act)) + 1, 'd')} · ${pctS(Q.none)} of iterations owe none`;
  }
  const max = hist ? Math.max(1, ...hist) : 1;
  const n = res ? res.iterations : DEMO_RUN.iterations;
  const money = (v, sec) => {
    if (typeof v !== 'number') return v;
    const r = sec ? secRate : m.ldRate;
    if (r != null) return `${v} × ${num(r)} = ${num(ldExposure(sec ? { ldRate: r, ldCap: (m.sectionalCap || {})[secAct] } : m, v))}`;
    return <>{v} × <Rate ctx={ctx} v={null} field={sec ? 'sec:' + secAct : 'ldRate'} label={sec ? tr('risk.ld_rate_a') : tr('risk.ld_rate')} /></>;
  };
  const rated = m.ldRate != null && m.ldCap != null && m.confirmed.ldRate && m.confirmed.ldCap; // placeholder until both are confirmed
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-ld">
      <div className="hd"><span className="lbl">{tr('risk.ld_exposure')}</span><span className="cap">{tr('risk.ld_days_per_iteration')}</span><div style={{ flexGrow: 1 }} /><div className="seg cream"><button type="button" className={whole ? '' : 'on'} onClick={() => setWhole(false)}>{tr('risk.sectional_a')}</button><button type="button" className={whole ? 'on' : ''} onClick={() => setWhole(true)}>{tr('risk.whole_works_2')}</button></div></div>
      {!hist ? <div className="cap" style={{ padding: 14 }} data-testid="risk-ld-refused">{!c || !c.ldDate ? tr('risk.ld_exposure_refused_no_ld_date_in_the') : tr('risk.run_the_simulation_to_see_ld_exposure')}</div> : <>
        <div style={{ display: 'grid', gridTemplateColumns: '236px minmax(0, 1fr)', gap: 12, padding: '8px 14px 0px 14px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 142, borderBottom: '1px solid #C9BDA3' }}>
              {hist.map((v, i) => <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                {markers[i] ? <span className="mono" style={{ fontSize: 8.5, color: '#14332C', fontWeight: markers[i] === 'P50' ? 600 : 700 }}>{markers[i]}</span> : null}
                <span className="mono" style={{ fontSize: 8.5, color: '#5C6B60' }}>{v.toLocaleString('en-GB')}</span>
                <div style={{ width: '100%', height: Math.round(v / max * 108), background: i === 0 ? '#B7CFC0' : '#EDB8A9', borderRadius: '2px 2px 0 0', ...(markers[i] && markers[i] !== 'P50' ? { boxShadow: 'inset 0 0 0 2px #14332C' } : {}) }} /></div>)}
            </div>
            <div className="mono" style={{ display: 'flex', gap: 4, paddingTop: 3, fontSize: 8.5, color: '#8A8264' }}>{bins.map(b => <span key={b} style={{ flex: 1, textAlign: 'center' }}>{b}</span>)}</div>
            <span className="mono" style={{ fontSize: 9, color: '#8A8264', textAlign: 'center', paddingTop: 2 }}>{note}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 22, alignItems: 'center', borderBottom: '1px solid #E0D6C2' }}><span /><span className="lbl">{tr('risk.section_a')}</span><span className="lbl">{tr('risk.whole_works_2')}</span></div>
            {rows.map(r => <div key={r[0]} className="mono" style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 20, fontSize: 10.5, alignItems: 'center', borderBottom: '1px solid #EFE6D4', ...(r[0] === 'P80' ? { fontWeight: 700 } : {}), ...(r[0] === 'LD date' ? { color: '#8A8264' } : {}) }}>
              <span style={r[0] === 'P80' ? {} : { color: '#8A8264' }}>{r[0]}</span><span>{r[0] === 'LD date' ? r[1] : money(r[1], true)}</span><span>{r[0] === 'LD date' ? r[2] : money(r[2])}</span></div>)}
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) minmax(0, 1fr)', gap: 6, height: 20, fontSize: 10.5, alignItems: 'center', borderBottom: '1px solid #EFE6D4' }}><span style={{ color: '#8A8264' }}>P(LD)</span><span>{pLd[0]}</span><span>{pLd[1]}</span></div>
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span className="lbl">{tr('risk.cap_use_at_p90')}</span><span className="mono" style={{ fontSize: 10 }}>{capLine}</span></div>
              <div className="trk"><i style={{ width: capBar * 100 + '%', background: '#D9482B' }} /><i style={{ left: '100%', width: 2, marginLeft: -2, background: '#14332C' }} /></div>
              <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{tr('risk.cap_2')}{' '}<Rate ctx={ctx} v={m.ldCap} field="ldCap" label={tr('risk.ld_cap')} /> ÷ <Rate ctx={ctx} v={m.ldRate} field="ldRate" label={tr('risk.ld_rate')} />{' '}{tr('risk.of_hit_the_cap', { capHits, v1: n.toLocaleString('en-GB') })}</span>
            </div>
          </div>
        </div>
        <div style={{ flexGrow: 1 }} />
        {draftsOf(ctx).length > 0 && <div className="mono" data-testid="risk-ld-drafts" style={{ padding: '4px 14px 0', fontSize: 9.5, color: '#B4451F' }}>{tr('risk.ld_drafts_left_out', { ids: draftsOf(ctx).map(x => x.id).join(', ') })}</div>}
        {basis.length > 0 && <div className="mono" data-testid="risk-ld-refs" style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 14px', padding: '4px 14px 0', fontSize: 9.5, color: '#5C6B60' }}><span className="lbl">{tr('risk.ld_basis_label')}</span>
          {basis.map(b => <span key={b.id} data-testid={'risk-ld-ref-' + b.id}>{b.id} · {b.ref || <span style={{ color: '#B23A20' }}>{tr('risk.ld_no_ref')}</span>}</span>)}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 10px 14px' }}>{rated ? null : <span className="tag warn sm"><span className="dot" />{tr('risk.placeholder_rate')}</span>}<span style={{ fontSize: 10, color: '#5C6B60', lineHeight: 1.35 }}>{tr('risk.ld_dates_come_from_the_register_rates')}</span></div>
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
      : <span className="tag sm" data-status="none" style={{ color: '#8A8264' }}>{tr('risk.rate_none')}</span>);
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
              <span data-testid={'rate-status-' + r.id}>{badge(r)}{err ? <span style={{ color: '#B23A20', marginLeft: 6 }} data-testid="rate-error">{err}</span> : null}</span>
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
  const money = v => (v == null ? <span style={{ color: '#8A8264' }}>{tr('risk.rate_none')}</span> : num(v));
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

function Standby({ ctx, st, res }) {
  const W = weatherSummary(res);
  const demo = !res && ctx.isDemo;
  const p = demo ? DEMO_STANDBY.p : W ? [W.claim.p50, W.claim.p80, W.claim.p90] : null;
  const ld80 = demo ? 5 : null;
  const mo = moneyOf(ctx, res), vr = mo.vesselDayRate;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-standby">
      <div className="hd"><span className="lbl">{tr('risk.vessel_standby')}</span><span className="cap">{demo ? tr('risk.work_barge_a1240_external_works') : W ? tr('risk.weather_exposed', { v0: W.acts.join(', ') }) : tr('risk.weather_exposed_spread')}</span><div style={{ flexGrow: 1 }} />{mo.confirmed.dayRate ? <span className="tag ok sm"><span className="dot" />{tr('risk.rate_confirmed_short')}</span> : <span className="tag warn sm"><span className="dot" />{tr('risk.placeholder_rate')}</span>}</div>
      <div style={{ padding: '8px 14px 0px 14px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span className="lbl">{tr('risk.vessel_days_on_hire_by_revision')}</span>
        {demo ? <>
          {DEMO_STANDBY.revs.map(([rev, w, d, col], i) => <div key={rev} style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) 40px', gap: 8, alignItems: 'center' }}><span className="mono" style={{ fontSize: 10.5, color: i === 2 ? undefined : '#8A8264', fontWeight: i === 2 ? 600 : 400 }}>{rev}</span><div className="trk" style={{ height: 12 }}><i style={{ width: w + '%', background: col }} /></div>{i === 2 ? <b className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{d} d</b> : <span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{d} d</span>}</div>)}
          <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{tr('risk.from_the_vessel_gantt_import_hire_25_10')}</span>
        </> : <span className="cap">{tr('risk.needs_the_excel_vessel_gantt_import_for')}</span>}
      </div>
      {p ? <div style={{ margin: '10px 14px 0px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
        {['P50', 'P80', 'P90'].map((l, i) => <div key={l} style={{ border: '1px solid ' + (i === 1 ? '#14332C' : '#E0D6C2'), borderRadius: 8, padding: '6px 9px', background: '#F6F0E2' }}><span className="lbl">{tr('risk.standby', { l })}</span><br /><b style={{ fontSize: 16 }}>{p[i]}<small style={{ fontSize: 10, color: '#8A8264', fontWeight: 500 }}> d</small></b><br /><span className="mono" style={{ fontSize: 9, color: '#9A6E12' }}>{vr != null && typeof p[i] === 'number' ? `× ${num(vr)} = ${num(p[i] * vr)}` : tr('risk.vessel_day_rate')}</span></div>)}
      </div> : <div className="cap" style={{ padding: '10px 14px' }}>{tr('risk.standby_comes_from_weather_downtime')}</div>}
      <div style={{ flexGrow: 1 }} />
      {p ? <div style={{ margin: '0px 14px 10px 14px', padding: '7px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 10.5, lineHeight: 1.45, color: '#3E4B41' }}>{tr('risk.sits_beside_ld_at_p80_standby_days', { v0: p[1] })}{' '}<span className="mono" style={{ color: '#9A6E12' }}>{tr('risk.vessel_day_rate_2')}</span>{ld80 != null ? <>{' '}{tr('risk.vs_ld_days', { ld80 })}{' '}<span className="mono" style={{ color: '#9A6E12' }}>{tr('risk.ld_rate')}</span></> : null}{tr('risk.in_marine_work_standby_is_often_the')}</div> : null}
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
          <div style={{ border: '1px solid #E0D6C2', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.limits')}</span><br />{w.limits ? tr('risk.hs_m_wind_m_s', { v0: w.limits.hs.toFixed(1), wind: w.limits.wind }) : tr('risk.from_the_dataset')}</div>
          <div style={{ border: '1px solid #E0D6C2', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.factor')}</span><br />{tr('risk.ops_12_h', { v0: (w.alpha ?? 1).toFixed(2) })}</div>
          <div style={{ border: '1px solid #E0D6C2', borderRadius: 7, padding: '5px 8px' }}><span className="lbl">{tr('risk.dataset')}</span><br />{w.name}{w.years ? ` · ${w.years} yr` : ''}</div>
        </div>
        <div style={{ padding: '10px 14px 0px 14px' }}>
          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 2, fontSize: 9, color: '#8A8264', textAlign: 'center' }}>{cols.map(m => <span key={m}>{MONTHS[m]}</span>)}</div>
          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 2, fontSize: 10, textAlign: 'center', marginTop: 2 }}>{cols.map(m => <span key={m} style={{ background: wCol(w.monthly[m]), borderRadius: 3, lineHeight: '20px' }}>{Math.round(w.monthly[m] * 100)}%</span>)}</div>
          <div style={{ position: 'relative', height: 40, marginTop: 4, borderBottom: '1px dashed #E0D6C2' }}>
            {demo ? <>
              <div style={{ position: 'absolute', left: '28.8%', width: '5.8%', top: 4, height: 14, borderRadius: 3, background: '#14332C' }} /><span className="mono" style={{ position: 'absolute', left: '36%', top: 4, fontSize: 9.5, color: '#3E4B41', lineHeight: '14px' }}>{tr('risk.a1200_cladding_15_10_24_10')}</span>
              <div style={{ position: 'absolute', left: '35.3%', width: '13.1%', top: 22, height: 14, borderRadius: 3, background: '#D9482B' }} /><span className="mono" style={{ position: 'absolute', left: '50%', top: 22, fontSize: 9.5, color: '#3E4B41', lineHeight: '14px' }}>{tr('risk.a1240_external_works_barge')}</span>
            </> : cpm ? acts.slice(0, 2).map((id, i) => {
              const l = Math.max(0, (cpm.ES[id] - off) / spanDays * 100), wd = Math.max(1, (cpm.EF[id] - cpm.ES[id]) / spanDays * 100);
              const a = ctx.project && ctx.project.activities.find(x => x.id === id);
              return <React.Fragment key={id}><div style={{ position: 'absolute', left: l + '%', width: wd + '%', top: 4 + i * 18, height: 14, borderRadius: 3, background: i ? '#D9482B' : '#14332C' }} /><span className="mono" style={{ position: 'absolute', left: Math.min(70, l + wd + 1) + '%', top: 4 + i * 18, fontSize: 9.5, color: '#3E4B41', lineHeight: '14px', whiteSpace: 'nowrap' }}>{id} {a ? a.name : ''} · {fmtFinish(ctx.startDate, cpm.ES[id] + 1, 'd')}–{fmtFinish(ctx.startDate, cpm.EF[id], 'd')}</span></React.Fragment>;
            }) : null}
          </div>
          <span className="mono" style={{ fontSize: 9, color: '#8A8264' }}>{tr('risk.workable_share_of_records_within_limits', { v0: w.resolution || 'recorded' })}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px 0 14px', fontSize: 10.5 }} className="mono">
          <span>{tr('risk.acts')}{' '}<input className="cell mono" style={{ width: 90 }} aria-label={tr('risk.weather_activities')} value={acts.join(' ')} onChange={e => set({ acts: e.target.value.split(/[\s,]+/).filter(Boolean) })} /></span>
          <span>{tr('risk.allowance')}{' '}<input className="cell mono" style={{ width: 36 }} aria-label={tr('risk.weather_allowance')} value={w.allowanceWd} onChange={e => set({ allowanceWd: +e.target.value || 0 })} /> wd</span>
          <div className="seg cream" style={{ padding: 2 }}><button type="button" style={{ height: 20 }} className={w.treatment !== 'claimable' ? 'on' : ''} onClick={() => set({ treatment: 'included' })}>{tr('risk.included')}</button><button type="button" style={{ height: 20 }} className={w.treatment === 'claimable' ? 'on' : ''} onClick={() => set({ treatment: 'claimable' })}>{tr('risk.claimable')}</button></div>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div className="mono" style={{ margin: '6px 14px 6px 14px', display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '2px 14px', fontSize: 10.5 }}>
          <span style={{ color: '#8A8264' }}>{tr('risk.weather_downtime')}</span><span>P50 {demo ? DEMO_WEATHER.down[0] : W ? W.down.p50 : '—'} wd</span><span>P80 {demo ? DEMO_WEATHER.down[1] : W ? W.down.p80 : '—'} wd</span>
          <span style={{ color: '#8A8264' }}>{tr('risk.less_allowance_wd', { v0: demo ? DEMO_WEATHER.allowance : w.allowanceWd, v1: ctx.isDemo ? tr('risk.demo_value_2') : '' })}</span><b>P50 {demo ? DEMO_WEATHER.net[0] : W ? W.claim.p50 : '—'} wd</b><b>P80 {demo ? DEMO_WEATHER.net[1] : W ? W.claim.p80 : '—'} wd</b>
        </div>
        <div style={{ padding: '0px 14px 10px 14px' }}><span className="tag sm" style={{ color: '#14332C' }} data-testid="risk-allowance-treatment">{tr('risk.allowance_treatment', { v0: (W ? W.treatment : w.treatment) === 'claimable' ? tr('risk.measured_and_claimable') : tr('risk.included_in_programme') })}</span></div>
      </>}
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
      <div style={{ display: 'grid', gridTemplateColumns: '540px minmax(0, 1fr) minmax(0, 1fr)', gridTemplateRows: '356px minmax(330px, auto) auto', gap: 10, padding: '10px 14px 12px 14px', flex: 'none' }}>
        <div style={{ gridColumn: '1 / 4', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 10, minHeight: 0 }}>
          <RegisterPanel ctx={ctx} st={st} />
          <Heatmap ctx={ctx} st={st} />
        </div>
        <LdPanel ctx={ctx} st={st} res={res} />
        <Standby ctx={ctx} st={st} res={res} />
        <Weather ctx={ctx} st={st} res={res} />
        <AccelCompare ctx={ctx} st={st} res={res} />
      </div>
    </div>
  );
}
Exposure.caption = riskCaption;
Exposure.tags = ctx => { const m = moneyOf(ctx, currentResult(ctx, riskState(ctx))); return m.confirmed.ldRate && m.confirmed.ldCap ? null : <span className="tag warn"><span className="dot" />{tr('risk.rates_are_placeholders')}</span>; };
