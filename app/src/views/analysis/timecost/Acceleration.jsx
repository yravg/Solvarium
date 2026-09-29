import React, { useEffect, useMemo, useRef, useState } from 'react';
import { accelPlan, planCuts, accelSummary, patchXER, ACCEL_PCT, accelPlanRecord, saveAccelPlan, acceptAccelPlan, accelEdits, accelCandidates, editorCuts, seedPicks, NEAR_CRITICAL_WD } from '../../../analysis/timecost/accel.js';
import { createStore } from '../../../projects/store.js';
import { createLessons } from '../../../agent/brain.js';
import { k } from '../../../analysis/timecost/model.js';
import { decodeXERBytes, projectToXER } from '../../../io/xer.js';
import { solveCPM } from '../../../engine/engine.js';
import { SetInSetup } from './SetupMoney.jsx';
import { tr } from '../../../i18n/index.js';

// Acceleration box under the step log (F44): the applied crash cuts as an acceleration plan (≤ 20% of each
// remaining duration, never completed work), days saved vs the contract variance, price vs LD avoided, and the
// write-back of the plan into a new XER revision.
const tagSm = { fontSize: 9, padding: '1px 6px' };
const CUTROW = '14px 52px minmax(0, 1fr) 28px 30px 52px 44px';
const sgn = (v) => (v > 0 ? '+' : '') + v;

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// one-word verdict beside the days line: green recovered, amber still late, red no gain; no-contract shows the setup link instead
function AccelState({ s }) {
  if (s.state === 'recovered') return <span className="tag ok" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_recovered')}</span>;
  if (s.state === 'amber') return <span className="tag warn" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_still_late', { n: -s.net })}</span>;
  if (s.state === 'no-gain') return <span className="tag bad" style={tagSm} data-testid="tc-accel-state"><span className="dot" />{tr('timecost.accel_no_gain')}</span>;
  return null;
}

export default function Acceleration({ ctx, C }) {
  const { mo, cur } = C;
  const file = useRef(null);
  const [msg, setMsg] = useState('');
  // T-42-02 · cut editor: near-critical rows (TF <= threshold), ticked and cut by hand; follows the crash cuts until edited
  const [thr, setThr] = useState(String(NEAR_CRITICAL_WD));
  const [picks, setPicks] = useState(null);
  const cutsKey = JSON.stringify(cur.cuts || {});
  useEffect(() => setPicks(null), [cutsKey]);
  const thrN = thr.trim() === '' ? NaN : Number(thr), thrOk = isFinite(thrN) && thrN >= 0;
  const cpm0 = useMemo(() => solveCPM(mo.project), [mo.project]);
  const cands = useMemo(() => accelCandidates(mo.project, cpm0, thrOk ? thrN : NEAR_CRITICAL_WD), [mo.project, cpm0, thrOk, thrN]);
  const eff = picks || seedPicks(cands, cur.cuts);
  const ed = editorCuts(cands, eff);
  const touched = picks != null;
  const setPick = (id, patch) => setPicks({ ...eff, [id]: { ...eff[id], ...patch } });
  const rows = accelPlan(mo.project, touched ? ed.cuts : cur.cuts);
  const cuts = planCuts(rows);
  const blocked = !Object.keys(cuts).length || (touched && Object.keys(ed.errors).length > 0) || !thrOk; // bad editor input: nothing to write or accept
  const log = cur.log, normal = log[0];
  // edited plan: finish from the crash model's measure; price from the setup cost slopes (null when one is missing)
  // ponytail: flat slope per day, crash-option segments ignored for hand edits; the crash steps keep the exact price
  const now = useMemo(() => {
    if (!touched) return log[log.length - 1];
    const m = C.model && C.model.measure ? C.model.measure(cuts, false) : null;
    if (!m || !m.ok) return log[log.length - 1];
    let price = 0;
    for (const [id, d] of Object.entries(cuts)) { const sl = mo.inputs.activities && mo.inputs.activities[id] && mo.inputs.activities[id].slope; price = price == null || sl == null ? null : price + sl * d; }
    return { end: m.end, wd: m.wd, added: price };
  }, [touched, JSON.stringify(cuts), log]); // eslint-disable-line react-hooks/exhaustive-deps
  const main = C.main;
  const money = mo.inputs.money || {};
  const s = accelSummary({ cal: mo.project.calendars[mo.project.defaultCal], day0: mo.day0, main, money, normal, now });
  const placeholder = mo.inputs.demo;
  const PH = placeholder ? <span className="tag warn" style={tagSm} data-testid="tc-accel-placeholder"><span className="dot" />{tr('timecost.placeholder_rate')}</span> : null;
  const name = (mo.projectId + '-' + mo.rev + '-accelerated').replace(/[^\w.-]+/g, '_') + '.xer';

  const write = (text, from) => {
    const out = patchXER(text, cuts);
    if (!out.check.ok) return setMsg(tr('timecost.self_check_failed', { problems: out.check.problems.join(' · ') }));
    download(name, out.text);
    setMsg(tr('timecost.wrote_from_task_durations_changed_logic', { name, from, patched: out.patched }));
  };
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { write(decodeXERBytes(new Uint8Array(await f.arrayBuffer())), 'the picked XER'); } catch (err) { setMsg(tr('timecost.not_written', { message: err.message })); }
  };
  const fromSchedule = () => write(projectToXER(mo.project, solveCPM(mo.project), { start: mo.day0 }), 'the schedule on screen');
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

  return (
    <div style={{ margin: '6px 14px 10px', padding: '6px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 10.5, lineHeight: 1.45, color: '#3E4B41' }} data-testid="tc-accel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('timecost.acceleration_crash', { ACCEL_PCT })}</span></div>
      <div data-testid="tc-cut-editor" style={{ display: 'flex', flexDirection: 'column', gap: 2, margin: '3px 0 5px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="lbl">{tr('timecost.near_critical_threshold')}</span>
          <input type="number" min="0" step="1" value={thr} onChange={e => setThr(e.target.value)} aria-label={tr('timecost.near_critical_threshold')} data-testid="tc-cut-threshold"
            style={{ width: 48, height: 18, border: '1px solid ' + (thrOk ? 'var(--line)' : '#B3261E'), borderRadius: 4, font: '10px var(--font-mono)', padding: '0 4px' }} />
          <span className="cap">{tr('timecost.near_critical_rows', { n: cands.length })}</span>
          <div style={{ flexGrow: 1 }} />
          {touched && <button className="btn ghost sm" type="button" onClick={() => setPicks(null)} data-testid="tc-cut-reset">{tr('timecost.use_crash_cuts')}</button>}
        </div>
        {!thrOk && <div style={{ color: '#B3261E' }}>{tr('timecost.threshold_invalid')}</div>}
        {!cands.length ? <div className="cap" data-testid="tc-cut-none">{tr('timecost.no_near_critical', { n: thrOk ? thrN : NEAR_CRITICAL_WD })}</div> : (
          <div style={{ maxHeight: 150, overflow: 'auto', border: '1px solid #E0D6C2', borderRadius: 6, background: 'var(--card)' }}>
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: CUTROW, gap: 6, padding: '2px 6px', fontSize: 9.5, color: '#8A8264', borderBottom: '1px solid #EAE0CC' }}><span /><span>ID</span><span>{tr('timecost.activity')}</span><span>TF</span><span>{tr('timecost.rem')}</span><span>{tr('timecost.cut_max', { pct: ACCEL_PCT })}</span><span>{tr('timecost.new_rem')}</span></div>
            {cands.map(c => {
              const pk = eff[c.id] || { on: false, cut: '' }, err = ed.errors[c.id], take = ed.cuts[c.id] || 0;
              return (
                <div key={c.id} className="mono" data-testid="tc-cut-row" style={{ display: 'grid', gridTemplateColumns: CUTROW, gap: 6, padding: '1px 6px', alignItems: 'center', fontSize: 10 }}>
                  <input type="checkbox" checked={!!pk.on} disabled={!c.cap} onChange={e => setPick(c.id, { on: e.target.checked, cut: e.target.checked && pk.cut === '' ? String(c.cap) : pk.cut })} aria-label={c.id} />
                  <span>{c.id}</span><span style={{ fontFamily: 'var(--font-sans, inherit)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.name}>{c.name}</span>
                  <span style={{ color: c.tf <= 0 ? '#B23A20' : undefined }}>{c.tf}</span><span>{c.rem}</span>
                  <input type="text" inputMode="numeric" value={pk.cut} disabled={!pk.on || !c.cap} placeholder={c.cap ? '≤ ' + c.cap : '—'} onChange={e => setPick(c.id, { cut: e.target.value })}
                    style={{ width: '100%', boxSizing: 'border-box', height: 17, border: '1px solid ' + (err ? '#B3261E' : 'var(--line)'), borderRadius: 3, font: '10px var(--font-mono)', padding: '0 3px' }} aria-label={tr('timecost.cut_max', { pct: ACCEL_PCT }) + ' ' + c.id} />
                  <span>{c.rem - take}</span>
                </div>);
            })}
          </div>)}
        {Object.entries(ed.errors).map(([id, e]) => { const c = cands.find(x => x.id === id); return <div key={id} data-testid="tc-cut-error" style={{ color: '#B3261E' }}>{tr('timecost.cut_err_' + e, { id, cap: c.cap, rem: c.rem, pct: ACCEL_PCT })}</div>; })}
      </div>
      {!rows.length ? <div className="cap">{tr('timecost.apply_crash_steps_or_manual_cuts_to')}</div> : <>
        <div className="mono" data-testid="tc-accel-rows">{rows.map(r => <span key={r.id} style={{ marginRight: 10, color: r.why ? '#B23A20' : undefined }}>{r.id} −{r.take}/{r.cap} wd{r.why ? ' (' + r.why + ')' : ''}</span>)}</div>
        <div className="mono" data-testid="tc-accel-days">{tr('timecost.saves')}{' '}<b>{s.saved} wd</b>{' '}{tr('timecost.variance_to_contract')}{' '}{s.variance == null ? <SetInSetup ctx={ctx} field="contract" label={tr('timecost.contract_date')} /> : sgn(s.variance) + ' wd'}{s.net != null && <>{' '}{tr('timecost.net')}{' '}<b style={{ color: s.net >= 0 ? '#2F6B4F' : '#B45309' }}>{sgn(s.net)} wd</b></>}{' '}<AccelState s={s} /></div>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="tc-accel-money">{tr('timecost.price')}{' '}<b>{k(s.price)}</b>{' '}{tr('timecost.vs_ld_avoided')}{' '}<b>{money.ldRate == null ? <SetInSetup ctx={ctx} field="ldRate" label={tr('timecost.ld_rate')} /> : k(s.ldAvoided)}</b>
          {s.ldAvoided != null && s.price != null && <span style={{ color: s.ldAvoided >= s.price ? '#2F6B4F' : '#B23A20' }}>{s.ldAvoided >= s.price ? tr('timecost.pays_for_itself') : tr('timecost.costs_more_than_it_avoids')}</span>}{PH}
        </div>
        {rows.some(r => r.why) && <div className="cap" style={{ color: '#B23A20' }}>{tr('timecost.capped_cuts_are_written_at_the_cap_days')}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          <button className="btn ink sm" type="button" disabled={blocked} onClick={() => file.current && file.current.click()} data-testid="tc-accel-write">{tr('timecost.write_xer_from_original')}</button>
          <button className="btn ghost sm" type="button" disabled={blocked} onClick={fromSchedule}>{tr('timecost.from_schedule_on_screen')}</button>
          <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo} onClick={accept} data-testid="tc-accel-accept">{tr('timecost.accept_plan')}</button>
          <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo || !ctx.proposeEdits} onClick={choose} data-testid="tc-accel-choose" title={ctx.proposeEdits ? undefined : tr('timecost.accel_proposal_unavailable')}>{tr('timecost.accel_choose')}</button>
          <input ref={file} type="file" accept=".xer" style={{ display: 'none' }} onChange={pick} />
        </div>
        {msg && <div className="mono" style={{ fontSize: 9.5, color: '#5C6B60' }}>{msg}</div>}
      </>}
    </div>);
}
