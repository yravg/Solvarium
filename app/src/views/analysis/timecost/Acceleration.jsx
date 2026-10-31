import React, { useEffect, useMemo, useRef, useState } from 'react';
import { accelPlan, planCuts, accelSummary, patchXER, ACCEL_PCT, ACCEL_STEPS, accelPlanRecord, saveAccelPlan, acceptAccelPlan, accelEdits, accelCandidates, candidateCaps, editorCuts, seedPicks, rulePicks, snapPicks, stepSizes, accelSequence, changeLog, withRowOptions, noteLine, leastCostCuts, priceCuts, accXerName, PLACEHOLDER_WD } from '../../../analysis/timecost/accel.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { k, baseOf, saveSetup, idxDate, dateIdx, isoDate } from '../../../analysis/timecost/model.js';
import { createStore } from '../../../projects/store.js';
import { createLessons } from '../../../agent/brain.js';
import { decodeXERBytes, projectToXER } from '../../../io/xer.js';
import { solveCPM } from '../../../engine/engine.js';
import { SetInSetup } from './SetupMoney.jsx';
import { tr } from '../../../i18n/index.js';
import { downloadFile } from '../../../util/download.js';

// Acceleration box under the step log (F44 · US-CX01): an acceleration plan over the activities whose duration drives the
// indirect end milestone (priced, no ALAP or hard constraint; the user can add any activity back), ≤ 20% of each remaining
// duration or the measure's limit, never completed work; days saved vs the contract variance, price vs LD avoided, and the
// write-back of the plan into a new <source>_ACC01.xer with one note per changed activity.
// full = the Candidates screen (AccelCandidates.dc.html): step selector, per-row measure / days / cost, sequence, step options,
// change-log preview and export. Row edits are what-ifs on the crash side-table until saved to Project setup.
const tagSm = { fontSize: 9, padding: '1px 6px' };
const G = '22px 46px minmax(0, 1fr) 62px 36px 54px 112px 76px 58px 46px 168px';
const sgn = (v) => (v > 0 ? '+' : '') + v;
const MEASURES = ['Add crew', 'Overtime', 'Shift work', 'Resequence', 'Other'];
const box = (hot, bad) => ({ height: 22, boxSizing: 'border-box', padding: '0 6px', borderRadius: 6, border: '1px solid ' + (bad ? 'var(--bad)' : hot ? '#D9482B' : '#D8CDB8'), background: hot ? '#FFF6F1' : 'var(--surface)', color: 'var(--text)', font: '600 11px var(--font-mono)' });
const num = (w, hot, bad) => ({ ...box(hot, bad), width: w, textAlign: 'right' });
const sec = { display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px 4px', background: 'var(--card)', borderBottom: '1px solid var(--line)' };
const NOTE = { flexGrow: 1, padding: '6px 10px', border: '1px solid var(--line-2)', borderLeft: '3px solid var(--ok)', borderRadius: 6, background: '#EEF4EC', fontSize: 11, lineHeight: 1.5, color: '#2F4A3E' };
const WARN = { ...NOTE, borderColor: 'var(--warn-line)', borderLeftColor: 'var(--warn)', background: 'var(--warn-soft)', color: '#5C4A1E' };
const NA = { background: 'var(--card-2)', color: 'var(--muted)' };
const ph = (extra) => ({ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0, ...extra });

const download = (name, text) => downloadFile(name, text, 'text/plain', { stamp: false }); // util/download.js (CODE-17)

// one-word verdict beside the days line: green recovered, amber still late, red no gain; no-contract shows the setup link instead
function AccelState({ s }) {
  if (s.state === 'recovered') return <span className="tag ok" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_recovered')}</span>;
  if (s.state === 'amber') return <span className="tag warn" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_still_late', { n: -s.net })}</span>;
  if (s.state === 'no-gain') return <span className="tag bad" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_no_gain')}</span>;
  return null;
}

function Tgl({ on, onClick, label, testid }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} data-testid={testid} onClick={onClick} style={{ position: 'relative', flex: 'none', width: 34, height: 20, borderRadius: 99, border: 0, padding: 0, cursor: 'pointer', background: on ? 'var(--ink)' : 'var(--line-2)' }}><span style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: '50%', background: 'var(--surface)' }} /></button>;
}

export default function Acceleration({ ctx, C, full }) {
  const { mo, cur } = C;
  const file = useRef(null);
  const [msg, setMsg] = useState('');
  // T-42-02 · cut editor: driving-path rows (priced, unconstrained) plus what the user added back; ticked and cut by hand.
  // Starts from the crash cuts, the 20% rule or the least-cost sequence, until edited.
  const [thr, setThr] = useState(String(PLACEHOLDER_WD));
  const [picks, setPicks] = useState(null);
  const [start, setStart] = useState(null);
  const [include, setInclude] = useState([]);
  const [addId, setAddId] = useState('');
  const [log, setLog] = useState(null);
  const [step, setStep] = useState('1');
  const [ovr, setOvr] = useState({}); // row edits of the crash side-table: { act: { measure, days, cost, mode, risk } } as typed
  const [sel, setSel] = useState(null);
  const [chk, setChk] = useState(null);
  const cutsKey = JSON.stringify(cur.cuts || {});
  useEffect(() => { setPicks(null); setStart(null); }, [cutsKey]);
  useEffect(() => { setInclude([]); setLog(null); setOvr({}); setChk(null); }, [mo.project]);
  const thrN = thr.trim() === '' ? NaN : Number(thr), thrOk = isFinite(thrN) && thrN >= 0;
  const cpm0 = useMemo(() => solveCPM(mo.project), [mo.project]);
  const inputs = useMemo(() => (Object.keys(ovr).length ? withRowOptions(mo.inputs, ovr) : mo.inputs), [mo.inputs, ovr]);
  const model = useMemo(() => (inputs === mo.inputs ? C.model : crashModel(mo.project, inputs, { normalDirect: mo.price ? mo.price.direct : null, coverage: mo.price ? mo.price.coverage.state : 'none' })), [inputs, mo, C.model]);
  const res = useMemo(() => accelCandidates(mo.project, cpm0, { endId: model.endId, priced: mo.price, inputs, include, placeholderWd: thrOk ? thrN : PLACEHOLDER_WD }), [mo.project, mo.price, inputs, cpm0, model, include, thrOk, thrN]);
  const cands = res.rows, caps = useMemo(() => candidateCaps(cands), [cands]);
  const so = { step, options: model.options };
  const eff = picks || snapPicks(cands, start ? (start.kind === 'rule' ? rulePicks(cands, so) : seedPicks(cands, start.cuts)) : seedPicks(cands, cur.cuts), so);
  const ed = editorCuts(cands, eff, so);
  const touched = picks != null || start != null;
  const setPick = (id, patch) => setPicks({ ...eff, [id]: { ...eff[id], ...patch } });
  const addBack = (id) => { setInclude(v => (v.includes(id) ? v : [...v, id])); setMsg(''); };
  const addTyped = () => {
    const id = addId.trim(), a = mo.project.activities.find(x => x.id === id);
    if (!a || a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') return setMsg(tr('timecost.accel_add_unknown', { id }));
    addBack(id); setAddId('');
  };
  const startLeast = () => {
    const r = leastCostCuts(model);
    if (!r) return setMsg(tr('timecost.accel_no_least'));
    const known = new Set(cands.map(c => c.id)), miss = Object.keys(r.cuts).filter(id => !known.has(id));
    if (miss.length) setInclude(v => [...new Set([...v, ...miss])]);
    setPicks(null); setStart({ kind: 'least', cuts: r.cuts }); setMsg('');
  };
  const resetStart = () => { setPicks(null); setStart(null); };
  useEffect(() => { if (full) startLeast(); }, [cutsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickStep = (s) => {
    setStep(s);
    if (picks) setPicks(snapPicks(cands, picks, { step: s, options: model.options }));
  };
  const rows = accelPlan(mo.project, touched ? ed.cuts : cur.cuts, caps);
  const cuts = planCuts(rows);
  const blocked = !Object.keys(cuts).length || (touched && Object.keys(ed.errors).length > 0) || !thrOk; // bad editor input: nothing to write or accept
  const clog = cur.log, normal = clog[0];
  // edited plan: finish from the crash model's measure; price from the setup crash options (null when one is missing)
  const now = useMemo(() => {
    if (!touched) return clog[clog.length - 1];
    const m = model && model.measure ? model.measure(cuts, false) : null;
    if (!m || !m.ok) return clog[clog.length - 1];
    return { end: m.end, wd: m.wd, added: priceCuts(model.options, cuts).total };
  }, [touched, JSON.stringify(cuts), clog, model]); // eslint-disable-line react-hooks/exhaustive-deps
  const main = C.main;
  const money = mo.inputs.money || {};
  const s = accelSummary({ cal: mo.project.calendars[mo.project.defaultCal], day0: mo.day0, main, money, normal, now });
  const placeholder = mo.inputs.demo;
  const PH = placeholder ? <span className="tag warn" style={tagSm} data-testid="tc-accel-placeholder"><span className="dot" />{tr('timecost.placeholder_rate')}</span> : null;
  // US-CX01: Write defaults to the ORIGINAL XER of this version (ctx.source.xer, kept by the Projects store / the import) so the
  // copy is a byte-for-byte patch of the file P6 exported; without one it falls back to the picked file or the schedule on screen.
  const storedXer = ctx.source && ctx.source.xer ? ctx.source.xer : null;
  const src = ((storedXer && ctx.source.name) || mo.name + '-' + mo.rev).replace(/[^\w.-]+/g, '_'), xn = accXerName(src);

  const write = (text, from, source) => {
    const { name, rev } = accXerName(source);
    const pr = priceCuts(model.options, cuts), byId = new Map(cands.map(c => [c.id, c]));
    const notes = Object.fromEntries(Object.keys(cuts).map(id => [id, { measure: ((pr.per[id] || {}).measures || []).join(' / ') || (byId.get(id) || {}).measure || tr('timecost.accel_measure_default'), cost: pr.per[id] ? pr.per[id].cost : null }]));
    const out = patchXER(text, cuts, { rev, notes });
    setChk({ ok: out.check.ok, n: out.patched });
    if (!out.check.ok) return setMsg(tr('timecost.self_check_failed', { problems: out.check.problems.join(' · ') }));
    download(name, out.text); setLog(out.log);
    setMsg(tr('timecost.wrote_acc', { name, from, patched: out.patched }));
  };
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { write(decodeXERBytes(new Uint8Array(await f.arrayBuffer())), 'the picked XER', f.name); } catch (err) { setMsg(tr('timecost.not_written', { message: err.message })); }
  };
  const fromSchedule = () => write(projectToXER(mo.project, solveCPM(mo.project), { start: mo.day0 }), 'the schedule on screen', src);
  const fromStored = () => write(storedXer, tr('timecost.src_stored_xer'), src);
  const writeDefault = () => (storedXer ? fromStored() : file.current && file.current.click()); // header Write: the stored original, else pick a file
  const exportDefault = () => (storedXer ? fromStored() : fromSchedule()); // the Export button
  // T-42-10 · Accept: save the plan on the open store version, then a new version with only the cut durations changed
  // ponytail: accepts against the saved version, not unsaved edits on screen; save a version first if they matter
  const accept = async () => {
    try {
      const st = createStore({ E: ctx.E, fetchText: async () => '' }), ss = st.session();
      if (!ss) return setMsg(tr('timecost.accept_needs_saved_version'));
      const pr = (await st.projects()).find(x => x.id === ss.project_id);
      const plan = saveAccelPlan(st, ss.cutoff_id, accelPlanRecord({ name: tr('timecost.accel_plan_name', { rev: mo.rev }), rows, summary: s, placeholder }));
      const c = await acceptAccelPlan(st, ss.cutoff_id, plan, { feed: ctx.pushUpdate, lessons: createLessons(localStorage), projectCode: pr ? pr.code : '' });
      setMsg(tr('timecost.accepted_as_version', { label: c.label }));
    } catch (err) { setMsg(tr('timecost.not_accepted', { message: err.message })); }
  };

  // T-51-11 · Choose: hand the plan to the agent as a pending proposal card (Accept / Reject there)
  const choose = () => {
    const edits = accelEdits(mo.project, rows);
    const summary = tr('timecost.accel_proposal', { n: edits.length, saved: s.saved });
    setMsg(ctx.proposeEdits && ctx.proposeEdits({ summary, edits, kind: 'set_duration', scenarioName: tr('timecost.accel_plan_name', { rev: mo.rev }) }) ? tr('timecost.accel_proposal_sent') : tr('timecost.accel_proposal_unavailable'));
  };

  // ---- Candidates screen: row inputs on the crash side-table, sequence, step options
  const optOf = (id) => (inputs.crashOptions || []).find(o => o.act === id) || null;
  const baseOfRow = (c) => {
    const o = optOf(c.id), sl = inputs.activities && inputs.activities[c.id] && inputs.activities[c.id].slope;
    if (o) return { measure: o.measure || '', days: o.daysSaved == null ? '' : String(o.daysSaved), cost: o.totalCost == null ? '' : String(o.totalCost), mode: o.mode === 'STEP' ? 'STEP' : 'LINEAR', risk: o.risk || '' };
    return { measure: '', days: String(c.cap), cost: sl > 0 ? String(Math.round(sl * c.cap * 1e6) / 1e6) : '', mode: 'LINEAR', risk: '' };
  };
  const val = (c, f) => (ovr[c.id] && f in ovr[c.id] ? ovr[c.id][f] : baseOfRow(c)[f]);
  const editRow = (c, patch) => setOvr(v => ({ ...v, [c.id]: { ...(v[c.id] || baseOfRow(c)), ...patch } }));
  const rowBad = (c) => {
    if (!ovr[c.id]) return {};
    const d = Number(ovr[c.id].days), n = ovr[c.id].cost === '' ? NaN : Number(ovr[c.id].cost);
    return { days: !(Number.isInteger(d) && d > 0 && d <= c.rem - 1), cost: !(n >= 0) };
  };
  const editedBad = cands.some(c => { const b = rowBad(c); return b.days || b.cost; });
  const saveRows = () => {
    if (editedBad) return ctx.toast && ctx.toast(tr('timecost.opt_invalid'));
    try { saveSetup(baseOf(ctx), { ...inputs, demo: false }, { role: 'Planner', note: 'Crash options edited on Candidates' }); } catch (e) { return ctx.toast && ctx.toast(e.code === 'library_required' ? tr('timecost.library_required') : e.message); }
    ctx.toast && ctx.toast(tr('timecost.opt_saved'));
  };
  const tgtDate = main && (main.ldDate || main.contractDate), target = tgtDate ? dateIdx(mo.day0, tgtDate) + 1 : null;
  const cal = mo.project.calendars[mo.project.defaultCal];
  const tick = cands.filter(c => eff[c.id] && eff[c.id].on && c.cap > 0), tickKey = tick.map(c => c.id + ':' + c.cap).join();
  // ponytail: a step re-runs the crash model per ticked row, so the panel stays off above 30 ticked rows
  const seq = useMemo(() => (full && tick.length && tick.length <= 30 ? accelSequence(model, tick, { step, target, cal }) : null), [full, model, tickKey, step, target]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockedIds = new Set(seq ? seq.locked.map(x => x.id) : []), usedIds = new Set(seq ? seq.steps.map(x => x.id) : []);
  const selId = cands.some(c => c.id === sel) ? sel : (seq && seq.steps[0] ? seq.steps[0].id : (tick[0] || cands[0] || {}).id);
  const selRow = cands.find(c => c.id === selId);
  const sizes = selRow ? stepSizes(model.options[selId], selRow.cap, step) : [];
  const optRows = sizes.map(n => { const pr = priceCuts(model.options, { [selId]: n }).per[selId] || {}, m = model.measure({ ...cuts, [selId]: n }, false); return { n, measure: (pr.measures || []).join(' / '), cost: pr.cost ?? null, wd: m.ok ? m.wd : null }; });
  const byId = new Map(cands.map(c => [c.id, c]));
  const clRows = changeLog(rows, model.options, byId), locks = res.excluded.filter(x => x.why === 'constraint');
  const fin = (r) => idxDate(mo.day0, r.end, { finish: true, time: false });
  const flagged = cands.filter(c => c.flag);

  const header = (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('timecost.acceleration_crash', { ACCEL_PCT })}</span><div style={{ flexGrow: 1 }} />
        <button className="btn cream sm" type="button" style={{ height: 22 }} disabled={blocked} onClick={writeDefault} title={storedXer ? tr('timecost.write_stored_title') : tr('timecost.write_pick_title')} data-testid="tc-accel-write">{tr('timecost.accel_write')}</button></div>
  );
  const lines = <>
    <div className="mono" data-testid="tc-accel-rows">{rows.map(r => <span key={r.id} style={{ marginRight: 10, color: r.why ? 'var(--bad-ink)' : undefined }}>{r.id} −{r.take}/{r.cap} wd{r.why ? ' (' + r.why + ')' : ''}</span>)}</div>
    <div className="mono" data-testid="tc-accel-days">{tr('timecost.saves')}{' '}<b>{s.saved} wd</b>{' '}{tr('timecost.variance_to_contract')}{' '}{s.variance == null ? <SetInSetup ctx={ctx} field="contract" label={tr('timecost.contract_date')} /> : sgn(s.variance) + ' wd'}{s.net != null && <>{' '}{tr('timecost.net')}{' '}<b style={{ color: s.net >= 0 ? 'var(--ok-ink)' : '#B45309' }}>{sgn(s.net)} wd</b></>}{' '}<AccelState s={s} /></div>
    <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="tc-accel-money">{tr('timecost.price')}{' '}<b>{k(s.price)}</b>{' '}{tr('timecost.vs_ld_avoided')}{' '}<b>{money.ldRate == null ? <SetInSetup ctx={ctx} field="ldRate" label={tr('timecost.ld_rate')} /> : k(s.ldAvoided)}</b>
      {s.ldAvoided != null && s.price != null && <span style={{ color: s.ldAvoided >= s.price ? 'var(--ok-ink)' : '#B23A20' }}>{s.ldAvoided >= s.price ? tr('timecost.pays_for_itself') : tr('timecost.costs_more_than_it_avoids')}</span>}{PH}
    </div>
    {rows.some(r => r.why) && <div className="cap" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.capped_cuts_are_written_at_the_cap_days')}</div>}
  </>;
  const actions = (extra) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
      {extra}
      <button className="btn ghost sm" type="button" disabled={blocked} onClick={fromSchedule}>{tr('timecost.from_schedule_on_screen')}</button>
      <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo} onClick={accept} data-testid="tc-accel-accept">{tr('timecost.accept_plan')}</button>
      <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo || !ctx.proposeEdits} onClick={choose} data-testid="tc-accel-choose" title={ctx.proposeEdits ? undefined : tr('timecost.accel_proposal_unavailable')}>{tr('timecost.accel_choose')}</button>
    </div>);
  const tail = <>
    <input ref={file} type="file" accept=".xer" style={{ display: 'none' }} onChange={pick} />
    {msg && <div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{msg}</div>}
  </>;
  const summary = (
    <>
      {!rows.length ? <div className="cap">{tr('timecost.apply_crash_steps_or_manual_cuts_to')}</div> : <>{lines}{actions()}</>}
      {tail}
      {log && log.length > 0 && <div data-testid="tc-accel-log" style={{ marginTop: 3 }}>
        <span className="lbl">{tr('timecost.accel_log_title')}</span>
        {log.map(r => <div key={r.id} className="mono" style={{ fontSize: 9.5 }}>{r.id} {r.oldRem} → {r.newRem} wd · {r.measure || tr('timecost.accel_measure_default')} · {r.cost == null ? tr('timecost.accel_not_priced') : k(r.cost)}</div>)}
      </div>}
    </>
  );
  if (!full) return (
    <div style={{ margin: '6px 14px 10px', padding: '6px 10px', borderRadius: 8, background: 'var(--card)', fontSize: 10.5, lineHeight: 1.45, color: 'var(--text-2)' }} data-testid="tc-accel">
      {header}
      {summary}
      <button className="btn ghost sm" type="button" onClick={() => ctx.go('timecost', 'candidates')} data-testid="tc-accel-open">{tr('timecost.accel_open_candidates')}</button>
    </div>);

  const included = cands, noCost = res.excluded.filter(x => x.why === 'no_cost');
  const leastOn = !!start && start.kind === 'least' && !picks;
  const reason = (c) => {
    const pk = eff[c.id];
    return <span style={{ display: 'flex', gap: 4, overflow: 'hidden' }}>
      {c.flag && <span className="res warn" data-testid="tc-cut-flag" title={tr('timecost.accel_flag_tip', { n: thr })}>{tr('timecost.cand_over', { n: thr })}</span>}
      {c.added && <span className="res pass" data-testid="tc-cut-added">{tr('timecost.accel_added_' + c.addedWhy)}</span>}
      {lockedIds.has(c.id) && <span className="res" style={NA}>{tr('timecost.cand_lock')}</span>}
      {seq && seq.stop === 'target' && pk && pk.on && !usedIds.has(c.id) && !lockedIds.has(c.id) && <span className="res" style={NA}>{tr('timecost.cand_not_needed')}</span>}
      {!c.flag && !c.added && !lockedIds.has(c.id) && !(seq && seq.stop === 'target' && pk && pk.on && !usedIds.has(c.id)) && <span className="cap" style={{ fontSize: 10.5 }}>{tr('timecost.cand_ok')}</span>}
    </span>;
  };
  const dash = <span className="n">—</span>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 0 12px' }} data-testid="tc-accel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, margin: '10px 14px 0', padding: '8px 14px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)', flexWrap: 'wrap' }} data-testid="tc-cut-editor">
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Tgl on={leastOn} testid="tc-cut-least" label={tr('timecost.accel_start_least')} onClick={() => (leastOn ? resetStart() : startLeast())} />
          <span style={{ fontSize: 12, fontWeight: 600 }}>{tr('timecost.accel_start_least')}</span>
        </span>
        <span className="cap" style={{ maxWidth: 260, lineHeight: 1.35, fontSize: 10.5 }}>{tr('timecost.cand_least_cap')}</span>
        <div style={{ width: 1, height: 26, background: 'var(--track)' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('timecost.accel_flag_above')}</span>
          <input type="number" min="0" step="1" value={thr} onChange={e => setThr(e.target.value)} aria-label={tr('timecost.accel_flag_above')} data-testid="tc-cut-threshold" style={num(58, false, !thrOk)} />
          <span className="cap">{tr('timecost.cand_flag_unit')}</span></span>
        <div style={{ width: 1, height: 26, background: 'var(--track)' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('timecost.cand_step')}</span>
          <div className="seg" data-testid="tc-cut-step">{ACCEL_STEPS.map(x => <button key={x} type="button" className={'pill' + (step === x ? ' on' : '')} data-testid={'tc-step-' + x} onClick={() => pickStep(x)}>{tr('timecost.cand_step_' + x)}</button>)}</div></span>
        <button className="btn ghost sm" type="button" onClick={() => { setPicks(null); setStart({ kind: 'rule' }); }} data-testid="tc-cut-rule">{tr('timecost.accel_start_rule', { pct: ACCEL_PCT })}</button>
        {touched && <button className="btn ghost sm" type="button" onClick={resetStart} data-testid="tc-cut-reset">{tr('timecost.use_crash_cuts')}</button>}
        <div style={{ flexGrow: 1 }} />
        <span className="tag"><span className="dot" style={{ background: 'var(--dim)' }} />{tr('timecost.cand_driving_only')}</span>
      </div>
      {!thrOk && <div style={{ margin: '0 14px', color: 'var(--bad-ink)' }}>{tr('timecost.threshold_invalid')}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 470px', gap: 10, padding: '0 14px', alignItems: 'start' }}>
        <div className="panel" style={ph({ overflowX: 'auto' })} data-testid="tc-cut-panel">
         <div style={{ minWidth: 800 }}>
          <div className="ph"><span className="lbl">{tr('timecost.cand_title')}</span><span className="cap">{tr('timecost.cand_sub', { end: model.endId })}</span><div style={{ flexGrow: 1 }} />
            <span className="tag ok" style={tagSm} data-testid="tc-cut-count"><span className="dot" />{tr('timecost.cand_n_selected', { n: tick.length })}</span>
            <span className="tag" style={tagSm}>{tr('timecost.cand_n_rule', { n: locks.length })}</span>
            <span className="tag" style={tagSm}>{tr('timecost.cand_n_nocost', { n: noCost.length })}</span>
            {placeholder && <span className="cite">{tr('timecost.demo_value')}</span>}</div>
          <div className="tr h" style={{ gridTemplateColumns: G }}><span /><span>{tr('timecost.cand_col_id')}</span><span>{tr('timecost.activity')}</span><span className="n">{tr('timecost.cand_col_onpath')}</span><span className="n">{tr('timecost.rem')}</span><span className="n">{tr('timecost.cand_col_cut')}</span><span>{tr('timecost.cand_col_measure')}</span><span className="n">{tr('timecost.cand_col_days')}</span><span className="n">{tr('timecost.cand_col_cost')}</span><span className="n">{tr('timecost.slope')}</span><span>{tr('timecost.cand_col_reason')}</span></div>
          <div style={sec}><span className="lbl" style={{ color: 'var(--muted)' }}>{tr('timecost.cand_sec_included')}</span><span className="cap" style={{ fontSize: 10.5 }}>{tr('timecost.cand_sec_included_cap')}</span></div>
          {!included.length && <div className="cap" data-testid="tc-cut-none" style={{ padding: '8px 14px' }}>{tr('timecost.accel_no_rows')}</div>}
          {included.map(c => {
            const pk = eff[c.id] || { on: false, cut: '' }, err = ed.errors[c.id], bad = rowBad(c), e = ovr[c.id] || {}, cost = Number(val(c, 'cost')), days = Number(val(c, 'days'));
            const measures = [...new Set([...MEASURES, ...(inputs.crashOptions || []).map(o => o.measure).filter(Boolean)])], mv = val(c, 'measure');
            return (
              <div key={c.id} className="tr" data-testid="tc-cut-row" onClick={() => setSel(c.id)} style={{ gridTemplateColumns: G, height: 28, cursor: 'pointer', background: c.id === selId ? '#FFF6F1' : undefined }}>
                <span><input type="checkbox" checked={!!pk.on} disabled={!c.cap} onClick={ev => ev.stopPropagation()} onChange={ev => setPick(c.id, { on: ev.target.checked, cut: ev.target.checked && pk.cut === '' ? String(c.cap) : pk.cut })} aria-label={c.id} /></span>
                <span className="m">{c.id}</span><b style={{ fontSize: 11.5 }} title={c.measure ? c.name + ' · ' + c.measure : c.name}>{c.name}</b>
                <span className="n">{c.added && c.addedWhy === 'off_path' ? '—' : c.rem}</span><span className="n">{c.rem}</span>
                <span><input type="text" inputMode="numeric" value={pk.cut} disabled={!pk.on || !c.cap} placeholder={c.cap ? '≤ ' + c.cap : '—'} onClick={ev => ev.stopPropagation()} onChange={ev => setPick(c.id, { cut: ev.target.value })} style={num(48, false, !!err)} aria-label={tr('timecost.cut_max', { pct: ACCEL_PCT }) + ' ' + c.id} /></span>
                <span><select value={mv} onClick={ev => ev.stopPropagation()} onChange={ev => editRow(c, { measure: ev.target.value })} aria-label={tr('timecost.cand_col_measure') + ' ' + c.id} data-testid={'tc-row-measure-' + c.id} style={{ ...box(!!e.measure), width: 104, font: '600 11px inherit' }}>
                  <option value="">—</option>{mv && !measures.includes(mv) && <option value={mv}>{mv}</option>}{measures.map(m => <option key={m} value={m}>{m}</option>)}</select></span>
                <span><input type="text" inputMode="numeric" value={val(c, 'days')} onClick={ev => ev.stopPropagation()} onChange={ev => editRow(c, { days: ev.target.value })} aria-label={tr('timecost.cand_col_days') + ' ' + c.id} data-testid={'tc-row-days-' + c.id} style={num(50, 'days' in e, !!bad.days)} /></span>
                <span><input type="text" inputMode="decimal" value={val(c, 'cost')} onClick={ev => ev.stopPropagation()} onChange={ev => editRow(c, { cost: ev.target.value })} aria-label={tr('timecost.cand_col_cost') + ' ' + c.id} data-testid={'tc-row-cost-' + c.id} style={num(50, 'cost' in e, !!bad.cost)} /></span>
                <span className="n">{cost >= 0 && days > 0 && val(c, 'cost') !== '' ? (cost / days).toFixed(1) : '—'}</span>
                {reason(c)}
              </div>);
          })}
          {locks.length > 0 && <div style={sec}><span className="lbl" style={{ color: 'var(--muted)' }}>{tr('timecost.cand_sec_rule')}</span><span className="cap" style={{ fontSize: 10.5 }}>{tr('timecost.cand_sec_rule_cap')}</span></div>}
          <div data-testid="tc-cut-excluded">
            {locks.map(x => (
              <div key={x.id} className="tr" data-testid="tc-cut-excluded-row" style={{ gridTemplateColumns: G, height: 26, color: 'var(--muted)', background: 'var(--card)' }}>
                <span><input type="checkbox" disabled aria-label={x.id} /></span><span className="m">{x.id}</span><span title={x.name}>{x.name}</span>{dash}<span className="n">{x.rem}</span>{dash}<span>{tr('timecost.cand_not_costed')}</span>{dash}{dash}{dash}
                <span><span className="res" style={NA}>{tr('timecost.accel_why_constraint')}</span></span>
              </div>))}
            {noCost.length > 0 && <div style={sec}><span className="lbl" style={{ color: 'var(--muted)' }}>{tr('timecost.cand_sec_nocost')}</span><span className="cap" style={{ fontSize: 10.5 }}>{tr('timecost.cand_sec_nocost_cap')}</span></div>}
            {noCost.map(x => (
              <div key={x.id} className="tr" data-testid="tc-cut-excluded-row" style={{ gridTemplateColumns: G, height: 26, color: 'var(--muted)', background: 'var(--card)' }}>
                <span><input type="checkbox" disabled aria-label={x.id} /></span><span className="m">{x.id}</span><span title={x.name}>{x.name}</span>{dash}<span className="n">{x.rem}</span>{dash}<span>{tr('timecost.accel_why_no_cost')}</span>{dash}{dash}{dash}
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="res" style={NA}>{tr('timecost.cand_no_cost')}</span>
                  <button className="btn sm" type="button" style={{ height: 20, padding: '0 8px', fontSize: 10.5 }} onClick={() => addBack(x.id)}>{tr('timecost.accel_add_back')}</button></span>
              </div>))}
          </div>
          {Object.entries(ed.errors).map(([id, er]) => { const c = cands.find(x => x.id === id); return <div key={id} data-testid="tc-cut-error" style={{ color: '#B3261E', padding: '2px 14px' }}>{tr('timecost.cut_err_' + er, { id, cap: c.cap, rem: c.rem, pct: ACCEL_PCT, sizes: stepSizes(model.options[id], c.cap, step).join(', ') || '—' })}</div>; })}
          <div style={{ padding: '8px 14px 10px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {locks.length > 0 && <span style={NOTE}>{tr('timecost.cand_note_lock', { ids: locks.map(x => x.id).join(', ') })}</span>}
            {flagged.length > 0 && <span style={WARN}>{tr('timecost.cand_note_flag', { id: flagged.map(x => x.id).join(', '), rem: flagged[0].rem, n: thr })}</span>}
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="text" value={addId} onChange={e => setAddId(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addTyped(); }} placeholder={tr('timecost.accel_add_id')} aria-label={tr('timecost.accel_add_id')} data-testid="tc-cut-add-id" style={{ ...box(false, false), width: 150, font: '11px var(--font-mono)' }} />
              <button className="btn sm" type="button" onClick={addTyped} data-testid="tc-cut-add">{tr('timecost.accel_add')}</button></span>
          </div>
         </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div className="panel" style={ph()} data-testid="tc-seq">
            <div className="ph"><span className="lbl">{tr('timecost.seq_title')}</span><span className="cap">{tr('timecost.seq_cap')}</span><div style={{ flexGrow: 1 }} />
              {seq && seq.steps.length > 0 && <button className="btn ghost sm" type="button" style={{ height: 22 }} data-testid="tc-seq-use" onClick={() => setPicks(Object.fromEntries(cands.map(c => [c.id, seq.cuts[c.id] ? { on: true, cut: String(seq.cuts[c.id]) } : { on: false, cut: '' }])))}>{tr('timecost.seq_use')}</button>}</div>
            <div style={{ padding: '8px 14px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {!seq && <span className="cap" data-testid="tc-seq-empty">{tr('timecost.seq_empty')}</span>}
              {seq && seq.steps.map(x => (
                <div key={x.n} className="card" data-testid="tc-seq-step" style={{ display: 'grid', gridTemplateColumns: '18px 52px 1fr 44px 48px', alignItems: 'center', gap: 8 }}>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{x.n}</span><span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>{x.id}</span><span style={{ fontSize: 11 }}>−{x.cut} wd</span>
                  <span className="mono" style={{ fontSize: 10.5, textAlign: 'right' }}>{k(x.cost)}</span><span className="mono" style={{ fontSize: 10.5, textAlign: 'right', color: 'var(--ok-ink)' }}>{x.wd} wd</span>
                </div>))}
              {seq && <div className="card" data-testid="tc-seq-stop" style={{ display: 'flex', alignItems: 'center', gap: 8, borderColor: seq.stop === 'target' ? '#B7CFC0' : '#E0D6C2', background: seq.stop === 'target' ? '#EEF4EC' : undefined }}>
                <span className={'res ' + (seq.stop === 'target' ? 'pass' : 'warn')}>{tr('timecost.seq_stop')}</span>
                <span style={{ fontSize: 11 }}>{seq.stop === 'target' ? tr('timecost.seq_target_met', { date: isoDate(tgtDate), wd: (seq.steps[seq.steps.length - 1] || { wd: normal.wd }).wd }) : seq.stop === 'lock' ? tr('timecost.seq_lock') : target == null ? tr('timecost.seq_no_target') : tr('timecost.seq_exhausted')}</span></div>}
              {seq && seq.locked.map(x => (
                <div key={x.id} className="card" data-testid="tc-seq-lock" style={{ display: 'grid', gridTemplateColumns: '52px 1fr 108px', alignItems: 'center', gap: 8, opacity: 0.75 }}>
                  <span className="mono" style={{ fontSize: 11 }}>{x.id}</span><span style={{ fontSize: 11 }}>{tr('timecost.seq_range', { a: x.from, b: x.to })}</span><span className="res" style={{ ...NA, justifySelf: 'end' }}>{tr('timecost.seq_gain0')}</span>
                </div>))}
              {seq && seq.steps.length > 0 && <span className="cap" style={{ fontSize: 10.5, lineHeight: 1.4 }}>{tr('timecost.seq_finish', { a: idxDate(mo.day0, seq.from, { finish: true, time: false }), b: idxDate(mo.day0, seq.to, { finish: true, time: false }) })}</span>}
            </div>
          </div>
          <div className="panel" style={ph()} data-testid="tc-step-options">
            <div className="ph"><span className="lbl">{tr('timecost.opt_title')}</span><span className="cap">{selRow ? tr('timecost.opt_selected', { id: selId }) : ''}</span><div style={{ flexGrow: 1 }} /></div>
            {selRow && <>
              <div className="tr h" style={{ gridTemplateColumns: '62px minmax(0, 1fr) 56px 60px' }}><span>{tr('timecost.opt_col_cut')}</span><span>{tr('timecost.opt_col_measure')}</span><span className="n">{tr('timecost.opt_col_cost')}</span><span className="n">{tr('timecost.opt_col_finish')}</span></div>
              {optRows.map(o => (
                <div key={o.n} className="tr" data-testid="tc-opt-row" onClick={() => setPick(selId, { on: true, cut: String(o.n) })} style={{ gridTemplateColumns: '62px minmax(0, 1fr) 56px 60px', height: 24, cursor: 'pointer', background: (eff[selId] || {}).on && Number((eff[selId] || {}).cut) === o.n ? '#FFF6F1' : undefined }}>
                  <b style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>−{o.n} wd</b><b style={{ fontSize: 11.5 }}>{o.measure || '—'}</b><span className="n" style={{ fontWeight: 700 }}>{o.cost == null ? '—' : o.cost.toFixed(1)}</span><span className="n" style={{ fontWeight: 700 }}>{o.wd == null ? '—' : o.wd + ' wd'}</span>
                </div>))}
              {!optRows.length && <div className="cap" style={{ padding: '6px 14px 0' }}>{tr('timecost.opt_no_size')}</div>}
              <div className="cap" style={{ padding: '6px 14px 4px' }}>{selRow.own ? tr('timecost.opt_limit_own', { cap: selRow.cap, rem: selRow.rem }) : tr('timecost.opt_limit', { pct: ACCEL_PCT, rem: selRow.rem, cap: selRow.cap })}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 14px 8px', flexWrap: 'wrap' }}>
                <span className="lbl">{tr('timecost.opt_mode')}</span>
                <div className="seg">{['LINEAR', 'STEP'].map(m => <button key={m} type="button" className={'pill' + (val(selRow, 'mode') === m ? ' on' : '')} data-testid={'tc-mode-' + m} onClick={() => editRow(selRow, { mode: m })}>{tr(m === 'STEP' ? 'timecost.opt_mode_step' : 'timecost.opt_mode_day')}</button>)}</div>
                <input type="text" value={val(selRow, 'risk')} placeholder={tr('timecost.opt_risk')} aria-label={tr('timecost.opt_risk')} data-testid="tc-row-risk" onChange={e => editRow(selRow, { risk: e.target.value })} style={{ ...box(!!(ovr[selId] || {}).risk, false), flexGrow: 1, minWidth: 90, font: '11px inherit' }} />
              </div>
            </>}
            {Object.keys(ovr).length > 0 && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px 9px', flexWrap: 'wrap' }} data-testid="tc-opt-edited">
              <span className="cap" style={{ fontSize: 10.5 }}>{tr('timecost.opt_edited')}</span><div style={{ flexGrow: 1 }} />
              <button className="btn sm" type="button" disabled={editedBad} data-testid="tc-opt-save" onClick={saveRows}>{tr('timecost.opt_save')}</button>
              <button className="btn ghost sm" type="button" data-testid="tc-opt-discard" onClick={() => setOvr({})}>{tr('timecost.opt_discard')}</button>
            </div>}
          </div>
          <div className="panel" style={ph()} data-testid="tc-changelog">
            <div className="ph"><span className="lbl">{tr('timecost.clog_title')}</span><span className="cap">{tr('timecost.clog_cap')}</span><div style={{ flexGrow: 1 }} /></div>
            <div className="tr h" style={{ gridTemplateColumns: '46px minmax(0, 1fr) 62px 52px' }}><span>{tr('timecost.cand_col_id')}</span><span>{tr('timecost.clog_col_rem')}</span><span>{tr('timecost.clog_col_measure')}</span><span className="n">{tr('timecost.cand_col_cost')}</span></div>
            {clRows.map(r => (
              <div key={r.id} className="tr" data-testid="tc-clog-row" style={{ gridTemplateColumns: '46px minmax(0, 1fr) 62px 52px', height: 24 }}>
                <span className="m">{r.id}</span><span className="m">{r.oldRem} wd → {r.newRem} wd</span><span title={r.measure || ''}>{r.measure || tr('timecost.accel_measure_default')}</span><span className="n">{r.cost == null ? '—' : r.cost.toFixed(1)}</span>
              </div>))}
            {locks.slice(0, 2).map(x => (
              <div key={x.id} className="tr" style={{ gridTemplateColumns: '46px minmax(0, 1fr) 62px 52px', height: 24, color: 'var(--muted)', background: 'var(--card)' }}>
                <span className="m">{x.id}</span><span>{tr('timecost.clog_kept')}</span><span>{tr('timecost.clog_lock')}</span><span className="n">—</span>
              </div>))}
            {!clRows.length && <div className="cap" style={{ padding: '6px 14px' }}>{tr('timecost.clog_empty')}</div>}
            {clRows.length > 0 && <div style={{ padding: '7px 14px 4px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="lbl">{tr('timecost.clog_note')}</span>
              <div className="mono" data-testid="tc-clog-note" style={{ fontSize: 10, lineHeight: 1.5, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)' }}>{noteLine(xn.rev, clRows[0])}</div>
            </div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px 6px', flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.clog_finish')}</span><b className="mono" style={{ fontSize: 11.5 }}>{fin(normal)}</b>
              <span className="mono" style={{ color: 'var(--muted)' }}>{tr('timecost.clog_to')}</span><b className="mono" style={{ fontSize: 11.5, color: s.saved > 0 ? 'var(--ok-ink)' : undefined }}>{fin(now)}</b>
              <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10.5 }}>{s.price == null ? '' : '+' + k(s.price) + ' · '}−{s.saved} wd</span>{placeholder && <span className="cite">{tr('timecost.demo_value')}</span>}
            </div>
            {rows.length > 0 && <div style={{ padding: '0 14px 8px', fontSize: 10.5, lineHeight: 1.45 }}>{lines}</div>}
          </div>
          <div className="panel" style={ph()} data-testid="tc-export">
            <div className="ph"><span className="lbl">{tr('timecost.exp_title')}</span><span className="cap">{tr('timecost.exp_cap')}</span><div style={{ flexGrow: 1 }} /></div>
            <div style={{ padding: '10px 14px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><button className="btn primary" type="button" disabled={blocked} onClick={exportDefault} title={storedXer ? tr('timecost.write_stored_title') : undefined} data-testid="tc-accel-export" style={{ height: 34 }}>{tr('timecost.exp_btn', { name: xn.name })}</button></div>
              <div className="mono" style={{ fontSize: 10, lineHeight: 1.55, color: 'var(--muted)' }}>{tr('timecost.exp_help')}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-testid="tc-export-chips">
                <span className={'res ' + (chk ? (chk.ok ? 'pass' : 'fail') : '')} style={chk ? undefined : NA}>{chk ? (chk.ok ? tr('timecost.exp_passed', { n: chk.n }) : tr('timecost.exp_failed')) : tr('timecost.exp_pending')}</span>
                <span className="res pass">{tr('timecost.exp_source')}</span>
              </div>
              {actions(<button className="btn ghost sm" type="button" disabled={blocked} onClick={() => file.current && file.current.click()} data-testid="tc-accel-write">{tr('timecost.exp_from_file')}</button>)}
              {tail}
            </div>
          </div>
        </div>
      </div>
    </div>);
}
