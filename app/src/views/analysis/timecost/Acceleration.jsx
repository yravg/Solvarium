import React, { useRef, useState } from 'react';
import { accelPlan, planCuts, accelSummary, patchXER, ACCEL_PCT, accelPlanRecord, saveAccelPlan, acceptAccelPlan, accelEdits } from '../../../analysis/timecost/accel.js';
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
  const rows = accelPlan(mo.project, cur.cuts);
  const cuts = planCuts(rows);
  const log = cur.log, normal = log[0], now = log[log.length - 1];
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
      {!rows.length ? <div className="cap">{tr('timecost.apply_crash_steps_or_manual_cuts_to')}</div> : <>
        <div className="mono" data-testid="tc-accel-rows">{rows.map(r => <span key={r.id} style={{ marginRight: 10, color: r.why ? '#B23A20' : undefined }}>{r.id} −{r.take}/{r.cap} wd{r.why ? ' (' + r.why + ')' : ''}</span>)}</div>
        <div className="mono" data-testid="tc-accel-days">{tr('timecost.saves')}{' '}<b>{s.saved} wd</b>{' '}{tr('timecost.variance_to_contract')}{' '}{s.variance == null ? <SetInSetup ctx={ctx} field="contract" label={tr('timecost.contract_date')} /> : sgn(s.variance) + ' wd'}{s.net != null && <>{' '}{tr('timecost.net')}{' '}<b style={{ color: s.net >= 0 ? '#2F6B4F' : '#B45309' }}>{sgn(s.net)} wd</b></>}{' '}<AccelState s={s} /></div>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="tc-accel-money">{tr('timecost.price')}{' '}<b>{k(s.price)}</b>{' '}{tr('timecost.vs_ld_avoided')}{' '}<b>{money.ldRate == null ? <SetInSetup ctx={ctx} field="ldRate" label={tr('timecost.ld_rate')} /> : k(s.ldAvoided)}</b>
          {s.ldAvoided != null && s.price != null && <span style={{ color: s.ldAvoided >= s.price ? '#2F6B4F' : '#B23A20' }}>{s.ldAvoided >= s.price ? tr('timecost.pays_for_itself') : tr('timecost.costs_more_than_it_avoids')}</span>}{PH}
        </div>
        {rows.some(r => r.why) && <div className="cap" style={{ color: '#B23A20' }}>{tr('timecost.capped_cuts_are_written_at_the_cap_days')}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          <button className="btn ink sm" type="button" disabled={!Object.keys(cuts).length} onClick={() => file.current && file.current.click()} data-testid="tc-accel-write">{tr('timecost.write_xer_from_original')}</button>
          <button className="btn ghost sm" type="button" disabled={!Object.keys(cuts).length} onClick={fromSchedule}>{tr('timecost.from_schedule_on_screen')}</button>
          <button className="btn ghost sm" type="button" disabled={!Object.keys(cuts).length || !!ctx.isDemo} onClick={accept} data-testid="tc-accel-accept">{tr('timecost.accept_plan')}</button>
          <button className="btn ghost sm" type="button" disabled={!Object.keys(cuts).length || !!ctx.isDemo || !ctx.proposeEdits} onClick={choose} data-testid="tc-accel-choose" title={ctx.proposeEdits ? undefined : tr('timecost.accel_proposal_unavailable')}>{tr('timecost.accel_choose')}</button>
          <input ref={file} type="file" accept=".xer" style={{ display: 'none' }} onChange={pick} />
        </div>
        {msg && <div className="mono" style={{ fontSize: 9.5, color: '#5C6B60' }}>{msg}</div>}
      </>}
    </div>);
}
