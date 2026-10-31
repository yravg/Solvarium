import React, { useEffect, useState } from 'react';
import { wdBetween } from '../../../engine/engine.js';
import { idxDate, dateIdx, k, replay, listScenarios, saveScenario, scenarioRecord, logRows, crashEdits, scenarioColumns } from '../../../analysis/timecost/model.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject, ldAvoided, ldExposure, delayCost, ldRefOf } from '../../../analysis/timecost/costs.js';
import { useCrash } from './useCrash.js';
import { SetInSetup } from './SetupMoney.jsx';
import Acceleration from './Acceleration.jsx';
import { NetworkPreview } from './Network.jsx';
import Compare from './Compare.jsx';
import { tr } from '../../../i18n/index.js';
import { rowsCsv, download } from '../../../analysis/forensics/xlsx.js';

// Time–Cost · Crash (TimeCost.dc.html): KPI cards, total cost vs duration curve, step log, manual cut, acceleration
// and the logic network preview. F20 engine, F21 screen, F44 acceleration box.
const LOG = '22px 52px minmax(130px, 1fr) 30px 40px 38px 92px 52px 52px 52px';
const CUT = '52px minmax(0, 1fr) 40px 52px 52px 52px 52px 52px 30px 50px 50px 150px 120px';
const SERIES = [['total', 'series_total', '#171717'], ['direct', 'series_direct', '#3C6FA8'], ['indirect', 'series_indirect', '#C08A1E']]; // curve polylines
const tagSm = { height: 18, padding: '0 7px', fontSize: 9.5, letterSpacing: '.04em' };
const mini = { height: 18, width: 20, padding: 0, justifyContent: 'center' };

// T-41-05 · why the curve cannot be drawn on a real project: 'gate' (the open XER has not passed parity), 'setup' (the
// indirect rate or the end milestone is blank: the curve refuses to run, PRD US-CC01), 'cost' (no cost on the driving
// path) or 'limits' (nothing can be shortened: no crash limits). null = draw it. The demo and an applied history always draw.
export function emptyReason({ coverage, applied, projected, hard, demo, setup, gate }) {
  if (gate) return 'gate';
  if (setup) return 'setup';
  if (demo || applied > 1 || hard) return null;
  if (coverage === 'none') return 'cost';
  return projected < 2 ? 'limits' : null;
}

export default function Crash({ ctx }) {
  const C = useCrash(ctx);
  const { mo, model, hist, cur, full, setHist, gate } = C;
  const blocked = gate.blocked; // US-CC01: no step / least / full / manual cut while the open XER has not passed parity
  const [cutBy, setCutBy] = useState({});
  const [show, setShow] = useState({ total: true, direct: true, indirect: true }); // curve series
  const [cmpOpen, setCmpOpen] = useState(true);
  const [scOpen, setScOpen] = useState(false);
  const [view, setView] = useState('curve'); // 'curve' = total cost vs duration, 'delay' = LD owed vs crash cost by delay
  const [naming, setNaming] = useState(null); // Save as scenario dialog: the name being typed, null = closed
  const [nameErr, setNameErr] = useState(false);
  const names = Object.fromEntries(mo.project.activities.map(a => [a.id, a.name]));
  const defCal = mo.project.calendars[mo.project.defaultCal];
  const applied = cur.log, projected = full[full.length - 1].log;
  const normal = applied[0], now = applied[applied.length - 1], last = projected[projected.length - 1];
  const lc = model.leastCost(projected);
  const ld = last; // least duration = end of the fully crashed curve
  const fin = (r) => idxDate(mo.day0, r.end, { finish: true, short: true, time: false });
  const push = (states) => setHist([...hist, ...states]);
  // click a log row: back to an applied step, or apply the projected steps up to it
  const pick = (s) => (s < applied.length ? setHist(hist.slice(0, s + 1)) : push(full.slice(1, s - now.step + 1)));
  const csvLog = () => download('step-log.csv', rowsCsv(logRows(projected, applied.length, fin, ['#', tr('timecost.type'), tr('timecost.activity'), tr('timecost.paths_cut'), tr('timecost.cut'), tr('timecost.slope'), 'wd', tr('timecost.finish'), tr('timecost.total'), tr('timecost.log_state'), tr('timecost.gained'), tr('timecost.direct_col'), tr('timecost.indirect_col'), tr('timecost.deadline')], { applied: tr('timecost.applied'), projected: tr('timecost.projected'), deadline: tr('timecost.deadline_met') })), 'text/csv');
  const toLeast = () => { if (lc && lc.step > now.step) push(full.slice(1, lc.step - now.step + 1)); };
  const main = C.main;
  const indirectSet = mo.inputs.money && mo.inputs.money.indirectRateWeek > 0;
  const placeholder = mo.inputs.demo;
  const hard = hist.length === 1 && cur.stop && /hard constraint/.test(cur.stop);

  const openSave = () => { setNameErr(false); setNaming(tr('timecost.crash_wd', { wd: now.wd, v1: now.total == null ? 'no cost' : k(now.total) })); };
  const saveSc = () => {
    if (!String(naming || '').trim()) { setNameErr(true); return; }
    try {
      const sc = scenarioRecord({ name: naming, rev: mo.rev, inputs: mo.inputs, state: cur });
      saveScenario(mo.projectId, sc, mo.cid);
      setNaming(null);
      ctx.toast && ctx.toast(tr('timecost.saved_scenario', { name: sc.name }));
    } catch (e) { ctx.toast && ctx.toast(tr('timecost.scenario_not_saved', { message: e.message })); }
  };
  // T-40-10 · Send to review: the chosen step's cuts become a pending agent proposal; the schedule changes only on Accept
  const sendReview = () => {
    const edits = crashEdits(mo.project, cur.cuts);
    const summary = tr('timecost.crash_proposal', { wd: now.wd, n: edits.length, ids: edits.map(e => e.activityId).join(', ') });
    const sent = !!(ctx.proposeEdits && ctx.proposeEdits({ summary, edits, kind: 'set_duration', scenarioName: tr('timecost.crash_proposal_name', { wd: now.wd }) }));
    if (sent && ctx.pushUpdate) ctx.pushUpdate('proposal', tr('timecost.crash_review_update'), summary);
    ctx.toast && ctx.toast(sent ? tr('timecost.crash_proposal_sent') : tr('timecost.crash_proposal_unavailable'));
  };
  const empty = emptyReason({ coverage: model.coverage, applied: applied.length, projected: projected.length, hard, demo: placeholder || ctx.isDemo, setup: model.refused, gate: blocked });
  const dRow = projected.find(r => r.deadlineMet) || null; // first step whose finish meets the deadline (separate from the least-cost point)
  const cov = mo.price && mo.price.coverage; // priced share of the remaining driving-path duration
  const openSc = (sc) => {
    const price = priceProject(mo.project, mo.cpm, sc.inputs, null);
    const m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
    const s = replay(m2, sc.ops, sc.softened);
    ctx.toast && ctx.toast(tr('timecost.reopened_wd', { name: sc.name, wd: s.log[s.log.length - 1].wd, v2: k(s.log[s.log.length - 1].total), v3: JSON.stringify(sc.inputs) !== JSON.stringify(mo.inputs) ? ' · with the inputs it was run with' : '' }));
    ctx.setAn('timecost', { scenario: { id: sc.id, name: sc.name, state: s, project: mo.project, day0: mo.day0, at: Date.now() }, openScenario: null });
    setScOpen(false);
  };
  const scenarios = listScenarios(mo.projectId, mo.cid);
  const opened = ctx.an.timecost && ctx.an.timecost.scenario;
  // the app scenario list (Dashboard / Agent) opens a crash scenario by id
  const want = ctx.an.timecost && ctx.an.timecost.openScenario;
  useEffect(() => { if (!want) return; const sc = scenarios.find(x => x.id === want); if (sc) openSc(sc); else ctx.setAn('timecost', { openScenario: null }); }, [want]); // eslint-disable-line react-hooks/exhaustive-deps

  const cands = model.candidates(cur);
  const csvCands = () => download('crash-candidates.csv', rowsCsv([[ 'ID', tr('timecost.activity'), tr('timecost.path'), tr('timecost.normal') + ' wd', tr('timecost.crash_dur') + ' wd', tr('timecost.normal_cost'), tr('timecost.crash_cost'), tr('timecost.limit', { v0: mo.inputs.crashLimitPct ?? 20 }), tr('timecost.cut'), tr('timecost.slope'), 'TF', tr('timecost.status') ],
    ...cands.map(c => [c.id, c.name, c.path, c.normal, c.crashDur, c.normalCost == null ? '' : +c.normalCost.toFixed(2), c.crashCost == null ? '' : +c.crashCost.toFixed(2), c.limit, c.cut, +c.slope.toFixed(2), c.tf, c.eligible ? tr('timecost.eligible') : tr('timecost.left_out')])]), 'text/csv');
  const kpi = (lbl, r, d, extra) => (
    <div className="kpi" style={{ width: 186, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, height: 62, padding: '0 14px', ...(extra || {}) }}>
      <span className="lbl">{lbl}</span>
      {r ? <span className="v" style={extra && extra.vColor ? { color: extra.vColor } : null}>{r.wd}<small>wd · {fin(r)} 17:00</small></span> : <span className="v mono" style={{ fontSize: 15, color: 'var(--muted)' }}>{tr('timecost.none')}</span>}
      <span className="d">{d}</span>
    </div>);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="tc-crash">
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, padding: '10px 14px 0', flexWrap: 'wrap' }}>
        {kpi(tr('timecost.normal'), normal, normal.total == null ? tr('timecost.direct', { v0: k(normal.direct), label: model.label }) : k(normal.total) + ' = ' + normal.direct.toFixed(1) + ' + ' + normal.indirect.toFixed(1) + ' ind')}
        {kpi(tr('timecost.current'), now, tr('timecost.steps', { v0: now.total == null ? model.label : k(now.total), v1: applied.length - 1, v2: k(now.added) }), { borderColor: 'var(--ink)', boxShadow: 'inset 0 -3px 0 #C2410C' })}
        {kpi(tr('timecost.least_cost'), lc, lc ? tr('timecost.after_step', { v0: k(lc.total), step: lc.step }) : !indirectSet ? tr('timecost.needs_the_indirect_rate') : !model.endGiven ? tr('timecost.needs_the_end_milestone') : tr('timecost.not_priced', { label: model.label }), { borderColor: 'var(--line-2)', vColor: '#2F6B4F' })}
        {kpi(tr('timecost.least_duration_2'), ld, tr('timecost.steps_cap', { v0: (ld.total == null ? '' : k(ld.total) + ' · ') + (projected.length - 1), v1: mo.inputs.crashLimitPct ?? 20 }))}
        <div className="kpi" style={{ width: 186, boxSizing: 'border-box', borderStyle: 'dashed', borderColor: '#D9B868', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, height: 62, padding: '0 14px' }}>
          <span className="lbl">{tr('timecost.indirect_rate_3')}</span>
          <span className="v mono" style={{ fontSize: 15, color: 'var(--warn-ink)' }}>{indirectSet ? k(mo.inputs.money.indirectRateWeek) : <SetInSetup ctx={ctx} field="indirectRateWeek" label={tr('timecost.indirect_rate_2')} />}</span>
          <span className="d">{tr('timecost.per_week', { v0: indirectSet ? (placeholder ? tr('timecost.demo_value') : 'entered') + ' · ' + k(mo.inputs.money.indirectRateWeek / 7, 2) + '/cd' : tr('timecost.set_in_project_setup') })}</span>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 6, position: 'relative', flex: 'none' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {model.label !== 'optimal' && <span className={'tag ' + (model.label === 'best found' ? '' : 'bad')} style={tagSm} data-testid="tc-label"><span className="dot" />{model.label}</span>}
            {placeholder && <span className="tag warn" style={tagSm}><span className="dot" />{tr('timecost.placeholder_rate_every_cost_below')}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ width: 170, fontSize: 9, lineHeight: 1.3, color: 'var(--muted)', textAlign: 'right' }}>{tr('timecost.set_in_project_setup_by_the_planner')}</span>
            {scenarios.length > 0 && <button className="btn sm" type="button" onClick={() => setScOpen(o => !o)}>{tr('timecost.scenarios', { length: scenarios.length })}</button>}
            <button className="btn sm" type="button" disabled={now.step === 0 || !!ctx.isDemo || !ctx.proposeEdits} title={ctx.proposeEdits ? tr('timecost.send_to_review_title') : tr('timecost.crash_proposal_unavailable')} onClick={sendReview} data-testid="tc-send-review">{tr('timecost.send_to_review')}</button>
            <button className="btn primary" type="button" onClick={openSave} data-testid="tc-save-scenario">{tr('timecost.save_as_scenario')}</button>
          </div>
          {naming != null && (
            <div className="panel" role="dialog" aria-label={tr('timecost.save_as_scenario')} data-testid="tc-save-dialog" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 6, width: 320, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
              <label className="lbl" htmlFor="tc-save-name">{tr('timecost.scenario_name')}</label>
              <input id="tc-save-name" className="inp" autoFocus value={naming} onChange={e => { setNaming(e.target.value); setNameErr(false); }} onKeyDown={e => { if (e.key === 'Enter') saveSc(); if (e.key === 'Escape') setNaming(null); }} data-testid="tc-save-name" style={nameErr ? { borderColor: '#C2410C' } : null} />
              {nameErr && <span className="cap" style={{ color: 'var(--bad-ink)' }} data-testid="tc-save-error">{tr('timecost.scenario_name_required')}</span>}
              <span className="cap">{tr('timecost.scenario_saves', { wd: now.wd, steps: applied.length - 1 })}</span>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button className="btn ghost sm" type="button" onClick={() => setNaming(null)}>{tr('timecost.cancel')}</button>
                <button className="btn primary sm" type="button" onClick={saveSc} data-testid="tc-save-confirm">{tr('timecost.save')}</button>
              </div>
            </div>)}
          {scOpen && (
            <div className="panel" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 5, minWidth: 320, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
              {scenarios.map(sc => <div key={sc.id} className="tr" style={{ gridTemplateColumns: 'minmax(0,1fr) 60px', cursor: 'pointer' }} onClick={() => openSc(sc)}><span>{sc.name}</span><span className="m">{sc.rev}</span></div>)}
            </div>)}
        </div>
      </div>
      {blocked && (
        <div className="panel" role="alert" data-testid="tc-gate" title={tr('timecost.gate_exempt')} style={{ margin: '8px 14px 0', padding: '8px 14px', background: '#FBE3DA', borderColor: 'var(--bad)', color: 'var(--bad-ink)', fontSize: 11.5 }}>
          <b>{tr('timecost.gate_title')}</b>{' '}{tr('timecost.gate_text', { state: gate.state, mismatches: gate.mismatches == null ? '—' : gate.mismatches, reason: gate.reason ? ' · ' + gate.reason : '' })}{' '}<span style={{ color: '#5C3A2E' }}>{tr('timecost.gate_exempt')}</span>
        </div>)}
      {(model.warnings.length > 0 || hard || opened || cov || dRow || (cur.block && cur.block.kind === 'p6')) && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px 0', flexWrap: 'wrap', fontSize: 11 }}>
          {model.warnings.map(w => <span key={w} className="tag warn" style={tagSm}><span className="dot" />{w}</span>)}
          {cov && cov.pct != null && <span className={'tag ' + (cov.state === 'full' ? 'ok' : 'warn')} style={tagSm} data-testid="tc-coverage" title={tr('timecost.coverage_title', { wd: cov.wd, missing: cov.wdMissing })}><span className="dot" />{tr('timecost.coverage', { pct: cov.pct })}</span>}
          {dRow && <span className="tag ok" style={tagSm} data-testid="tc-deadline-tag" title={model.deadline ? tr('timecost.deadline_src_' + model.deadline.source) : ''}><span className="dot" />{tr('timecost.deadline_met_at', { step: dRow.step, wd: dRow.wd })}</span>}
          {cur.block && cur.block.kind === 'p6' && <span className="tag bad" style={tagSm} data-testid="tc-p6-stop"><span className="dot" />{cur.stop}</span>}
          {hard && <><span className="tag bad" style={tagSm}><span className="dot" />{cur.stop}</span><button className="btn sm" type="button" onClick={() => setHist([model.soften()])}>{tr('timecost.soften_constraints_what_if')}</button></>}
          {opened && <span className="tag ok" style={tagSm}><span className="dot" />{tr('timecost.scenario_wd', { name: opened.name, wd: opened.state.log[opened.state.log.length - 1].wd, v2: k(opened.state.log[opened.state.log.length - 1].total) })}</span>}
          {cur.softened && cur.softened.length > 0 && <span className="tag warn" style={tagSm}><span className="dot" />{tr('timecost.what_if_softened', { v0: cur.softened.join(', ') })}</span>}
        </div>)}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gridTemplateRows: '318px minmax(260px, 1fr) auto', gap: 10, padding: '10px 14px 12px', flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('timecost.total_cost_vs_duration')}</span><span className="cap" title={view === 'delay' ? tr('timecost.dc_cap') : tr('timecost.direct_indirect_per_step_ld_is_computed')} style={{ flex: '1 1 0', minWidth: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{view === 'delay' ? tr('timecost.dc_cap') : tr('timecost.direct_indirect_per_step_ld_is_computed')}</span>
            <div className="seg" data-testid="tc-view">{[['curve', 'dc_curve'], ['delay', 'dc_delay']].map(([v, l]) => <button key={v} type="button" className={'pill' + (view === v ? ' on' : '')} onClick={() => setView(v)} data-testid={'tc-view-' + v}>{tr('timecost.' + l)}</button>)}</div>
            <button className="btn ink sm" type="button" disabled={!!cur.stop || blocked} onClick={() => push([full[1]].filter(Boolean))} data-testid="tc-step">{tr('timecost.crash_one_step')}</button>
            <button className="btn ink sm" type="button" disabled={!lc || lc.step <= now.step || blocked} onClick={toLeast} data-testid="tc-least">{tr('timecost.to_least_cost')}</button>
            <button className="btn sm" type="button" disabled={full.length < 2 || blocked} onClick={() => push(full.slice(1))} data-testid="tc-full">{tr('timecost.fully_crash')}</button></div>
          {empty ? (
            <div data-testid="tc-empty" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24, textAlign: 'center' }}>
              <b style={{ fontSize: 13 }}>{tr({ gate: 'timecost.gate_title', setup: 'timecost.empty_setup_title', cost: 'timecost.empty_no_cost_title' }[empty] || 'timecost.empty_no_limits_title')}</b>
              <span className="cap" style={{ maxWidth: 440 }}>{empty === 'gate' ? tr('timecost.gate_empty') : empty === 'setup' ? tr('timecost.empty_setup', { missing: model.setupStop ? model.setupStop.replace(/^setup: /, '').replace(/ · .*$/, '') : '' }) : tr(empty === 'cost' ? 'timecost.empty_no_cost' : 'timecost.empty_no_limits')}</span>
              {empty === 'setup' ? <span style={{ display: 'flex', gap: 12 }}><SetInSetup ctx={ctx} field="indirectRateWeek" label={tr('timecost.indirect_rate_2')} /><SetInSetup ctx={ctx} field="indirectEndMilestone" label={tr('timecost.empty_setup_milestone')} /></span>
                : empty === 'gate' ? <button type="button" className="btn sm" onClick={() => ctx.go('assurance', 'parity')} data-testid="tc-gate-open">{tr('timecost.gate_open_parity')}</button>
                  : <SetInSetup ctx={ctx} field={empty === 'cost' ? 'costs' : 'crashLimitPct'} label={tr('timecost.open_data_setup')} />}
            </div>
          ) : view === 'delay' ? <DelayCurve mo={mo} main={main} defCal={defCal} projected={projected} now={now} />
            : <Curve applied={applied} projected={projected} lc={lc} ld={ld} now={now} fin={fin} mo={mo} main={main} defCal={defCal} show={show} dRow={dRow} />}
          {!main && <div className="cap" data-testid="tc-no-contract" style={{ padding: '2px 14px', color: 'var(--warn-ink)' }}>{tr('timecost.contract_date_not_set')}{' '}<button type="button" className="mono" onClick={() => ctx.go('forensics', 'eot')} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'var(--warn-ink)', fontSize: 'inherit', textDecoration: 'underline dotted' }}>‹{tr('timecost.open_eot_register')}›</button></div>}
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '4px 14px 8px', fontSize: 10.5, color: 'var(--muted)', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 16, height: 2, background: 'var(--ink)', display: 'inline-block' }} />{tr('timecost.applied')}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 16, height: 0, borderTop: '2px dashed var(--ink)', display: 'inline-block' }} />{tr('timecost.projected')}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--ok)', display: 'inline-block' }} />{tr('timecost.least_cost_2')}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid var(--ink)', boxSizing: 'border-box', display: 'inline-block' }} />{tr('timecost.least_duration_3')}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--bad)', display: 'inline-block' }} />{tr('timecost.current_2')}</span>
            {dRow && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 8, height: 8, background: 'var(--warn)', transform: 'rotate(45deg)', display: 'inline-block' }} />{tr('timecost.deadline_met')}</span>}
            {view === 'curve' && !empty && SERIES.map(([key, lbl, color]) => (
              <button key={key} type="button" role="switch" aria-checked={show[key]} className="mono" data-testid={'tc-series-' + key} onClick={() => setShow({ ...show, [key]: !show[key] })}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, border: '1px solid ' + (show[key] ? color : 'var(--dim)'), background: show[key] ? 'var(--surface)' : 'transparent', color: show[key] ? 'var(--text)' : 'var(--muted)', borderRadius: 99, padding: '1px 8px', fontSize: 10, cursor: 'pointer' }}>
                <i style={{ width: 12, height: 0, borderTop: '2px solid ' + (show[key] ? color : 'var(--dim)'), display: 'inline-block' }} />{tr('timecost.' + lbl)}</button>))}
            <div style={{ flexGrow: 1 }} />
            <span>{tr('timecost.indirect')}{' '}<span style={{ color: 'var(--warn-ink)' }}>{indirectSet ? k(mo.inputs.money.indirectRateWeek) + '/wk ÷ 7' : tr('timecost.indirect_rate')}</span>{' '}{tr('timecost.calendar_days_to', { endId: model.endId })}</span>
            {(mo.inputs.ldDrafts || []).length > 0 && <span data-testid="tc-ld-drafts" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.ld_drafts_left_out', { ids: mo.inputs.ldDrafts.map(x => x.id).join(', ') })}</span>}
            {mo.inputs.money && mo.inputs.money.ldRate != null && <span data-testid="tc-ld-basis">{ldRefOf(mo.inputs, 'whole') ? tr('timecost.ld_basis', { ref: ldRefOf(mo.inputs, 'whole') }) : tr('timecost.ld_basis_none')}</span>}
            {placeholder && <span className="tag warn" style={tagSm}><span className="dot" />{tr('timecost.placeholder_rate')}</span>}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('timecost.step_log')}</span><span className="cap">{tr('timecost.applied_projected', { v0: applied.length - 1, v1: projected.length - 1 - (applied.length - 1) })}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={csvLog} title={tr('timecost.download_log_csv')} data-testid="tc-log-csv">{tr('shell.ext_csv')}</button>
            <button className="btn sm" type="button" disabled={hist.length < 2} onClick={() => setHist(hist.slice(0, -1))} data-testid="tc-undo">{tr('timecost.undo')}</button>
            <button className="btn ghost sm" type="button" disabled={hist.length < 2} onClick={() => setHist([hist[0]])}>{tr('timecost.reset')}</button></div>
          <div style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <div style={{ minWidth: 760 }}>
          <div className="tr h" style={{ gridTemplateColumns: LOG, gap: 6 }}><span>#</span><span>{tr('timecost.type')}</span><span>{tr('timecost.activity')}</span><span>{tr('timecost.cut')}</span><span>{tr('timecost.slope')}</span><span title={tr('timecost.gained_title')}>{tr('timecost.gained')}</span><span>{tr('timecost.finish')}</span><span>{tr('timecost.direct_col')}</span><span>{tr('timecost.indirect_col')}</span><span>{tr('timecost.total')}</span></div>
            {applied.slice(1).map(r => <LogRow key={'a' + r.step} r={r} names={names} lc={lc} ld={ld} sel={r.step === now.step} onPick={pick} fin={fin} />)}
            {projected.length > applied.length && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 14px 2px' }}><span className="lbl">{tr('timecost.projected_from_step', { step: now.step })}</span><div style={{ flexGrow: 1, borderTop: '1px dashed var(--line-2)' }} /></div>}
            {projected.slice(applied.length).map(r => <LogRow key={'p' + r.step} r={r} names={names} lc={lc} ld={ld} projected onPick={pick} fin={fin} />)}
            {(full[full.length - 1].stop || cur.stop) && <div className="mono" data-testid="tc-log-end" style={{ padding: '4px 14px', fontSize: 9.5, color: 'var(--muted)' }}><b style={{ color: 'var(--text-2)' }}>{tr('timecost.no_further_crashing')}</b> · {tr('timecost.stops', { v0: cur.stop || full[full.length - 1].stop })}</div>}
          </div></div>
          <Acceleration ctx={ctx} C={C} />
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('timecost.manual_cut')}</span><span className="cap">{tr('timecost.crash_candidates_remaining_work_on_and')}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('timecost.slope_in_k_per_wd')}</span>
            <button className="btn ghost sm" type="button" onClick={csvCands} title={tr('timecost.download_candidates_csv')} data-testid="tc-cand-csv">{tr('shell.ext_csv')}</button></div>
          <div style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <div style={{ minWidth: 900 }}>
          <div className="tr h" style={{ gridTemplateColumns: CUT, gap: 6 }}><span>ID</span><span>{tr('timecost.activity')}</span><span>{tr('timecost.path')}</span><span>{tr('timecost.normal')}</span><span title={tr('timecost.crash_dur_title')}>{tr('timecost.crash_dur')}</span><span title={tr('timecost.normal_cost_title')}>{tr('timecost.normal_cost')}</span><span title={tr('timecost.crash_cost_title')}>{tr('timecost.crash_cost')}</span><span>{tr('timecost.limit', { v0: mo.inputs.crashLimitPct ?? 20 })}</span><span>{tr('timecost.cut')}</span><span>{tr('timecost.slope')}</span><span>TF</span><span>{tr('timecost.cut_by')}</span><span>{tr('timecost.status')}</span></div>
            {cands.map(c => {
              const n = Math.min(cutBy[c.id] ?? (c.room ? 1 : 0), c.room);
              const lastManual = [...applied].reverse().find(r => r.type === 'manual' && r.acts[0] === c.id);
              const noTime = lastManual && lastManual.noTime;
              return (
                <div key={c.id} className="tr" style={{ gridTemplateColumns: CUT, gap: 6, background: noTime ? 'var(--warn-soft)' : undefined }} data-testid={'tc-cand-' + c.id}>
                  <b className="mono">{c.id}</b><span>{c.name}</span><span className="m">{c.path}</span><span className="m">{c.normal} wd</span><span className="m" data-testid={'tc-cand-crashdur-' + c.id}>{c.crashDur} wd</span>
                  <span className="m" data-testid={'tc-cand-ncost-' + c.id}>{c.normalCost == null ? '—' : c.normalCost.toFixed(1)}</span><span className="m" data-testid={'tc-cand-ccost-' + c.id}>{c.crashCost == null ? '—' : c.crashCost.toFixed(1)}</span>
                  <span className="m">{c.limit}</span><span className="m">{c.cut}</span>
                  <span className="m">{c.slope.toFixed(1)}</span>{c.tf ? <b className="mono" style={{ color: 'var(--warn-ink)' }}>+{c.tf}</b> : <span className="m">0</span>}
                  {c.room && c.eligible && !blocked ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button className="btn sm" type="button" style={mini} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.max(1, n - 1) })}>−</button>
                      <b className="mono" style={{ width: 18, textAlign: 'center' }}>{n}</b>
                      <button className="btn sm" type="button" style={mini} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.min(c.room, n + 1) })}>+</button>
                      <button className="btn ink sm" type="button" style={{ height: 18, padding: '0 8px', fontSize: 10.5 }} onClick={() => push([model.manual(cur, c.id, n)])}>{tr('timecost.cut_2')}</button>
                    </div>) : <span className="mono" style={{ color: 'var(--dim)' }}>—</span>}
                  {noTime ? <span><span className="tag warn" style={tagSm}>{tr('timecost.bought_no_time')}</span></span>
                    : <span className="mono" style={{ fontSize: 10, color: c.room ? 'var(--muted)' : 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {!c.eligible ? tr(c.pinned ? 'timecost.left_out_pinned' : 'timecost.left_out') : c.room ? tr('timecost.wd_left', { room: c.room }) : tr('timecost.at_crash_limit')}
                      {!c.eligible && <button className="btn sm" type="button" style={{ height: 18, padding: '0 6px', fontSize: 10 }} title={tr('timecost.add_back_title')} onClick={() => C.toggleAddBack(c.id)} data-testid={'tc-addback-' + c.id}>{tr('timecost.add_back')}</button>}
                      {c.added && C.addBack.includes(c.id) && <button className="btn ghost sm" type="button" style={{ height: 18, padding: '0 6px', fontSize: 10 }} title={tr('timecost.remove_added_title')} onClick={() => C.toggleAddBack(c.id)} data-testid={'tc-removeback-' + c.id}>{tr('timecost.remove_added')}</button>}
                    </span>}
                </div>);
            })}
          </div></div>
          <div style={{ padding: '6px 14px 10px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.path_1_the_driving_path_to_higher_paths', { endId: model.endId, v1: mo.inputs.crashLimitPct ?? 20, v2: placeholder ? tr('timecost.demo_values') : '' })}</div>
        </div>

        <NetworkPreview ctx={ctx} C={C} />

        {!blocked && !empty && <Compare C={C} projected={projected} lc={lc} main={main} scenarios={scenarios} open={cmpOpen} onToggle={() => setCmpOpen(o => !o)} />}
      </div>
    </div>
  );
}

function LogRow({ r, names, lc, ld, projected, sel, onPick, fin }) {
  const label = r.acts.map(id => id + ' ' + (names[id] || '')).join(' + ') + (r.lengthen.length ? tr('timecost.give_back', { v0: r.lengthen.join(', ') }) : '');
  const manual = r.type === 'manual', m1 = (v) => (v == null ? '—' : v.toFixed(1));
  return (<>
    <div className="tr" data-testid="tc-log-row" aria-selected={!!sel} title={tr('timecost.select_step')} onClick={() => onPick && onPick(r.step)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' && onPick) onPick(r.step); }} style={{ gridTemplateColumns: LOG, gap: 6, height: 21, cursor: 'pointer', ...(sel ? { boxShadow: 'inset 3px 0 0 #C2410C', fontWeight: 600 } : {}), ...(manual ? { background: '#FBF1DC', borderBottom: r.noTime ? 0 : undefined } : {}), ...(projected ? { color: '#636363', fontStyle: 'italic' } : {}) }}>
      <span className="mono" style={{ color: manual ? 'var(--warn-ink)' : 'var(--muted)' }}>{r.step}</span>
      <span className="mono" style={{ fontSize: 10, color: manual ? 'var(--warn-ink)' : undefined }}>{projected ? r.kind : r.type}</span>
      <span title={label}>{label}{r.acts.length > 1 && <span className="tag warn" data-testid="tc-parallel" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>{tr('timecost.parallel_paths', { n: r.acts.length })}</span>}{lc && lc.step === r.step && <span className="tag ok" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>{tr('timecost.least_cost_2')}</span>}{ld && ld.step === r.step && <span className="tag" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>{tr('timecost.least_duration_3')}</span>}{r.deadlineMet && <span className="tag ok" data-testid="tc-log-deadline" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>{tr('timecost.deadline_met')}</span>}{r.noTime && <span className="tag warn" data-testid="tc-zero-days" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>{tr('timecost.bought_no_time')}</span>}</span>
      <span className="mono">−{r.cut}</span><span className="mono">{r.slope == null ? '—' : r.slope.toFixed(1)}</span>
      <span className="mono" data-testid="tc-log-gained" style={r.gained === 0 ? { color: '#B23A20', fontWeight: 700 } : null}>{r.gained == null ? '—' : r.gained > 0 ? '+' + r.gained : r.gained}</span>
      <span className="mono" title={r.wd + ' wd'}>{r.wd} wd · {fin(r)}</span>
      <span className="mono">{m1(r.direct)}</span><span className="mono">{m1(r.indirect)}</span>
      {lc && lc.step === r.step ? <b className="mono" style={{ color: '#2F6B4F' }}>{r.total.toFixed(1)}</b> : <span className="mono">{m1(r.total)}</span>}
    </div>
    {r.noTime && <div className="mono" style={{ padding: '0 14px 3px 96px', fontSize: 9.5, color: 'var(--warn-ink)', background: 'var(--warn-soft)', borderBottom: '1px solid var(--line)' }}>{r.why}</div>}
  </>);
}

function Curve({ applied, projected, lc, ld, now, fin, mo, main, defCal, show, dRow }) {
  const W = 850, H0 = 14, H1 = 206, X0 = 50, X1 = 830;
  const priced = projected[0].total != null;
  const val = (r) => (priced ? r.total : r.added);
  const DD = mo.project.dataDate | 0;
  const ldWd = main && main.ldDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.ldDate) + 1) : null;
  // LD-avoided overlay: total cost net of the LD each step saves against the normal finish (rate from Project setup).
  const saved = (r) => ldAvoided(mo.inputs.money, ldWd, projected[0].wd, r.wd);
  const showLd = priced && saved(projected[0]) != null;
  const net = (r) => val(r) - saved(r);
  // direct and indirect cost lines beside the total (US-CC01 curve): only when priced; each can be toggled off
  const sh = show || { total: true, direct: true, indirect: true };
  const dLine = priced && sh.direct && projected.every(r => r.direct != null), iLine = priced && sh.indirect && projected.every(r => r.indirect != null);
  const wds = projected.map(r => r.wd), vals = projected.map(val).concat(showLd ? projected.map(net) : [], dLine ? projected.map(r => r.direct) : [], iLine ? projected.map(r => r.indirect) : []);
  let lo = Math.min(...wds), hi = Math.max(...wds);
  const cWd = main && main.contractDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.contractDate) + 1) : null;
  for (const w of [ldWd, cWd]) if (w != null && w >= lo - 3 && w <= hi + 3) { lo = Math.min(lo, w); hi = Math.max(hi, w); }
  if (hi === lo) { hi += 1; lo -= 1; }
  const vmin = Math.min(...vals), vmax = Math.max(...vals), pad = Math.max(1, (vmax - vmin) * 0.15);
  const y0 = vmin - pad, y1 = vmax + pad;
  const pad2 = (X1 - X0) / (hi - lo + 1) / 2;
  const x = (w) => X1 - pad2 - (hi - w) * (X1 - X0 - 2 * pad2) / (hi - lo || 1);
  const y = (v) => H1 - (v - y0) * (H1 - H0 - 13) / (y1 - y0 || 1);
  const ticks = []; const stepV = niceStep((y1 - y0) / 6);
  for (let v = Math.ceil(y0 / stepV) * stepV; v <= y1; v += stepV) ticks.push(v);
  const pts = (rs, f = val) => rs.map(r => x(r.wd).toFixed(2) + ',' + y(f(r)).toFixed(2)).join(' ');
  const proj = projected.slice(applied.length - 1);
  const xs = []; for (let w = lo; w <= hi; w++) xs.push(w);
  const everyX = Math.ceil(xs.length / 16);
  const lbl = (r) => r.wd + ' wd · ' + fin(r) + ' · ' + (priced ? k(val(r)) : '+' + k(val(r)));
  // hover tooltip (native SVG <title>) on every point: role, step, finish, cost, what was cut
  const tip = (r, role) => <title>{(role ? role + ' · ' : '') + tr('timecost.tip_step', { step: r.step }) + ' · ' + lbl(r) + (showLd ? ' · ' + tr('timecost.tip_net_of_ld', { v: k(net(r)) }) : '') + (r.acts && r.acts.length ? ' · ' + tr('timecost.tip_cut', { acts: r.acts.join(', ') }) : '')}</title>;
  return (
    <div style={{ padding: '6px 14px 0 8px' }}>
      <svg viewBox={`0 0 ${W} 236`} width="100%" height="236" style={{ display: 'block', fontFamily: "var(--font-mono)" }} data-testid="tc-curve">
        <line x1={X0} y1={H1} x2={X1} y2={H1} stroke="var(--line-2)" />
        {ticks.map(v => <g key={v}><line x1={X0} y1={y(v)} x2={X1} y2={y(v)} stroke="var(--card-2)" /><text x={44} y={y(v) + 3} fontSize="9" fill="var(--dim)" textAnchor="end">{v.toFixed(stepV < 1 ? 1 : 0)}k</text></g>)}
        {ldWd != null && ldWd >= lo && ldWd <= hi && <><line x1={x(ldWd)} y1={H0} x2={x(ldWd)} y2={H1} stroke="var(--bad)" strokeWidth="1.2"><title>{tr('timecost.tip_ld_line', { d: main.ldDate, wd: ldWd }) + (ldRefOf(mo.inputs, 'whole') ? ' · ' + ldRefOf(mo.inputs, 'whole') : '')}</title></line><text x={x(ldWd) + 5} y={16} fontSize="9" fill="var(--bad)" fontWeight="600">{tr('timecost.ld_date_register', { v0: main.ldDate.slice(8, 10), v1: main.ldDate.slice(5, 7) })}</text></>}
        {cWd != null && cWd >= lo && cWd <= hi && cWd !== ldWd && <><line x1={x(cWd)} y1={H0} x2={x(cWd)} y2={H1} stroke="#B23A20" strokeDasharray="1 3"><title>{tr('timecost.tip_contract_line', { d: main.contractDate, wd: cWd })}</title></line><text x={x(cWd) + 5} y={16} fontSize="9" fill="#B23A20">{tr('timecost.contract', { v0: main.contractDate.slice(8, 10), v1: main.contractDate.slice(5, 7) })}</text></>}
        {showLd && <g data-testid="tc-ld-avoided"><polyline points={projected.map(r => x(r.wd).toFixed(2) + ',' + y(net(r)).toFixed(2)).join(' ')} fill="none" stroke="var(--ok)" strokeWidth="1.4" strokeDasharray="2 3" />
          <text x={x(ld.wd) + 6} y={Math.min(y(net(ld)) + 12, H1 - 20)} fontSize="9" fill="var(--ok)">{tr('timecost.net_of_ld_avoided', { v0: k(saved(ld)) })}</text></g>}
        {dLine && <g data-testid="tc-line-direct"><polyline points={pts(projected, r => r.direct)} fill="none" stroke="#3C6FA8" strokeWidth="1.4" /><text x={x(projected[0].wd) - 6} y={y(projected[0].direct) - 5} fontSize="9" fill="#3C6FA8" textAnchor="end">{tr('timecost.series_direct')}</text>
          <g fill="#3C6FA8">{projected.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(r.direct)} r="2"><title>{tr('timecost.series_direct') + ' · ' + tr('timecost.tip_step', { step: r.step }) + ' · ' + r.wd + ' wd · ' + k(r.direct)}</title></circle>)}</g></g>}
        {iLine && <g data-testid="tc-line-indirect"><polyline points={pts(projected, r => r.indirect)} fill="none" stroke="var(--warn)" strokeWidth="1.4" /><text x={x(projected[0].wd) - 6} y={y(projected[0].indirect) - 5} fontSize="9" fill="var(--warn)" textAnchor="end">{tr('timecost.series_indirect')}</text>
          <g fill="var(--warn)">{projected.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(r.indirect)} r="2"><title>{tr('timecost.series_indirect') + ' · ' + tr('timecost.tip_step', { step: r.step }) + ' · ' + r.wd + ' wd · ' + k(r.indirect)}</title></circle>)}</g></g>}
        {sh.total && <polyline points={pts(applied)} fill="none" stroke="var(--ink)" strokeWidth="2.2" />}
        {sh.total && proj.length > 1 && <polyline points={pts(proj)} fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeDasharray="6 4" />}
        {sh.total && <g fill="var(--ink)">{applied.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="4">{tip(r)}</circle>)}</g>}
        {sh.total && <g fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.5">{proj.slice(1).map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="3.5">{tip(r, tr('timecost.tip_projected'))}</circle>)}</g>}
        {dRow && <g data-testid="tc-deadline-marker"><rect x={x(dRow.wd) - 5} y={y(val(dRow)) - 5} width="10" height="10" fill="var(--warn)" stroke="var(--panel)" strokeWidth="1.2" transform={`rotate(45 ${x(dRow.wd)} ${y(val(dRow))})`}><title>{tr('timecost.deadline_met') + ' · ' + tr('timecost.tip_step', { step: dRow.step }) + ' · ' + lbl(dRow)}</title></rect>
          <text x={x(dRow.wd)} y={Math.max(26, y(val(dRow)) - 12)} fontSize="9.5" fill="#8A5E12" textAnchor="middle" fontWeight="700">{tr('timecost.deadline_met_at', { step: dRow.step, wd: dRow.wd })}</text></g>}
        {lc && <><circle cx={x(lc.wd)} cy={y(val(lc))} r="4.5" fill="var(--ok)" /><circle cx={x(lc.wd)} cy={y(val(lc))} r="9" fill="transparent" stroke="var(--ok)" strokeWidth="1.5">{tip(lc, tr('timecost.least_cost'))}</circle>
          <text x={Math.min(700, Math.max(160, x(lc.wd)))} y={H1 - 7} fontSize="10" fill="#2F6B4F" textAnchor="middle" fontWeight="700">{tr('timecost.least_cost_3', { v0: lc.step === ld.step ? tr('timecost.least_duration') : '', v1: lbl(lc) })}</text></>}
        {ld.step !== 0 && <><circle cx={x(ld.wd)} cy={y(val(ld))} r="9" fill="transparent" stroke="#171717" strokeWidth="1.5">{tip(ld, tr('timecost.least_duration_2'))}</circle>
          {!(lc && lc.step === ld.step) && <text x={Math.min(560, x(ld.wd) + 14)} y={Math.max(44, y(val(ld)) - 14)} fontSize="10" fill="#171717" fontWeight="600">{tr('timecost.least_duration_4', { v0: lbl(ld) })}</text>}</>}
        <text x={820} y={32} fontSize="10" fill="var(--ink)" textAnchor="end" fontWeight="600">{tr('timecost.normal_2', { v0: lbl(projected[0]) })}</text>
        <circle cx={x(now.wd)} cy={y(val(now))} r="5" fill="var(--bad)">{tip(now, tr('timecost.current'))}</circle>
        {now.step > 0 && <text x={Math.max(250, x(now.wd) - 11)} y={y(val(now)) - 6} fontSize="10" fill="var(--bad)" fontWeight="700" textAnchor="end">{tr('timecost.current_wd', { wd: now.wd, v1: priced ? k(val(now)) : '+' + k(val(now)) })}</text>}
        {now.noTime && <text x={Math.max(250, x(now.wd) - 11)} y={y(val(now)) + 7} fontSize="9" fill="var(--bad)" textAnchor="end">{tr('timecost.step_cut_bought_no_time', { step: now.step, v1: now.acts[0] })}</text>}
        {xs.map((w, i) => (i % everyX === 0 ? <text key={w} x={x(w)} y={222} fontSize="9" fill="#6B6B6B" textAnchor="middle">{w}</text> : null))}
        <text x={830} y={234} fontSize="9" fill="var(--dim)" textAnchor="end">{tr('timecost.remaining_duration_from_wd', { v0: idxDate(mo.day0, DD, { short: true }), v1: priced ? '' : tr('timecost.y_added_direct_cost_not_priced') })}</text>
      </svg>
    </div>);
}
// Delay vs cost: x = working days past the LD date, y = money. The red line is the LD owed at that delay (capped);
// the dots are the crash steps at their finish, the green line the crash cost paid to reach each one.
function DelayCurve({ mo, main, defCal, projected }) {
  const DD = mo.project.dataDate | 0, money = mo.inputs.money;
  const ldWd = main && main.ldDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.ldDate) + 1) : null;
  const D = delayCost(money, ldWd, projected);
  if (!D || D.rate == null) return <div className="cap" data-testid="tc-delay-empty" style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>{tr('timecost.dc_no_ld')}</div>;
  const W = 850, H0 = 14, H1 = 206, X0 = 50, X1 = 830, ref = ldRefOf(mo.inputs, 'whole');
  const lates = D.rows.map(r => r.late);
  const lo = Math.min(0, ...lates) - 1, hi = Math.max(0, ...lates) + 1;
  const grid = []; for (let l = lo; l <= hi; l++) grid.push(l);
  const paid = D.rows.filter(r => r.added != null);
  const ymax = Math.max(1, D.cap != null && D.capDays != null && D.capDays <= hi ? D.cap : 0, ...D.rows.map(r => r.ld ?? 0), ...paid.map(r => r.added)) * 1.12;
  const x = (l) => X0 + (l - lo) * (X1 - X0) / (hi - lo), y = (v) => H1 - v * (H1 - H0 - 13) / ymax;
  const ticks = []; const st = niceStep(ymax / 5); for (let v = 0; v <= ymax; v += st) ticks.push(v);
  const every = Math.ceil(grid.length / 16);
  return (
    <div style={{ padding: '6px 14px 0 8px' }}>
      <svg viewBox={`0 0 ${W} 236`} width="100%" height="236" style={{ display: 'block', fontFamily: "var(--font-mono)" }} data-testid="tc-delay-curve">
        <line x1={X0} y1={H1} x2={X1} y2={H1} stroke="var(--line-2)" />
        {ticks.map(v => <g key={v}><line x1={X0} y1={y(v)} x2={X1} y2={y(v)} stroke="var(--card-2)" /><text x={44} y={y(v) + 3} fontSize="9" fill="var(--dim)" textAnchor="end">{v.toFixed(st < 1 ? 1 : 0)}k</text></g>)}
        <line x1={x(0)} y1={H0} x2={x(0)} y2={H1} stroke="var(--bad)" strokeWidth="1.2"><title>{tr('timecost.tip_ld_line', { d: main.ldDate, wd: ldWd }) + (ref ? ' · ' + ref : '')}</title></line>
        <text x={x(0) + 5} y={16} fontSize="9" fill="var(--bad)" fontWeight="600">{tr('timecost.ld_date_register', { v0: main.ldDate.slice(8, 10), v1: main.ldDate.slice(5, 7) })}</text>
        {D.cap != null && D.capDays != null && <g><line x1={X0} y1={y(D.cap)} x2={X1} y2={y(D.cap)} stroke="var(--bad)" strokeDasharray="3 3" /><text x={X1} y={y(D.cap) - 3} fontSize="9" fill="var(--bad)" textAnchor="end">{tr('timecost.dc_cap_at', { cap: D.cap })}</text></g>}
        <polyline data-testid="tc-delay-ld-line" points={grid.map(l => x(l).toFixed(2) + ',' + y(ldExposure(money, l)).toFixed(2)).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="1.8" />
        {paid.length > 1 && <polyline points={paid.slice().sort((a, b) => a.late - b.late).map(r => x(r.late).toFixed(2) + ',' + y(r.added).toFixed(2)).join(' ')} fill="none" stroke="var(--ok)" strokeWidth="1.4" strokeDasharray="2 3" />}
        <g fill="var(--ink)">{D.rows.map(r => <circle key={r.step} cx={x(r.late)} cy={y(r.ld ?? 0)} r="4" data-testid="tc-delay-pt"><title>{tr('timecost.dc_tip', { step: r.step, late: r.late, ld: r.ld == null ? '—' : k(r.ld), added: r.added == null ? '—' : k(r.added) })}</title></circle>)}</g>
        <g fill="var(--ok)">{paid.map(r => <circle key={r.step} cx={x(r.late)} cy={y(r.added)} r="3"><title>{tr('timecost.dc_tip', { step: r.step, late: r.late, ld: r.ld == null ? '—' : k(r.ld), added: k(r.added) })}</title></circle>)}</g>
        <text x={X0 + 6} y={30} fontSize="10" fill="var(--bad)" fontWeight="600">{tr('timecost.dc_ld')}</text>
        <text x={X0 + 6} y={43} fontSize="10" fill="var(--ok)" fontWeight="600">{tr('timecost.dc_crash')}</text>
        {grid.map((l, i) => (i % every === 0 ? <text key={l} x={x(l)} y={222} fontSize="9" fill="#6B6B6B" textAnchor="middle">{l}</text> : null))}
        <text x={830} y={234} fontSize="9" fill="var(--dim)" textAnchor="end">{tr('timecost.dc_x')}</text>
      </svg>
    </div>);
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

Crash.caption = (ctx) => <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.dd_remaining_work_only_costs_in_k_cpm', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate, v2: ctx.isDemo ? ' (demo)' : '' })}</span>;
