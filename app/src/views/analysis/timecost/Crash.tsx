import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactElement, RefObject } from 'react';
import { wdBetween } from '../../../engine/engine.js';
import { idxDate, dateIdx, k, replay, listScenarios, saveScenario, scenarioRecord, logRows, crashEdits } from '../../../analysis/timecost/model.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject, ldAvoided, ldExposure, delayCost, ldRefOf } from '../../../analysis/timecost/costs.js';
import { useCrash } from './useCrash.ts';
import { SetInSetup } from './SetupMoney.tsx';
import Acceleration from './Acceleration.tsx';
import { NetworkPreview } from './Network.tsx';
import Compare from './Compare.tsx';
import Delivery from '../../whatif/Delivery.jsx';
import { tr } from '../../../i18n/index.js';
import { rowsCsv, download } from '../../../analysis/forensics/xlsx.js';
import { KpiBand, KpiTile, StatusPill, Table, Th, Tabs, Input } from '../../../design/ui';
import { keyActivate } from '../../../util/keyActivate.js';
import './toStrings.ts';
import './timecost.css';

type SeriesKey = 'total' | 'direct' | 'indirect';
type SeriesShow = Record<SeriesKey, boolean>;

export interface EmptyReasonInput {
  coverage?: string;
  applied: number;
  projected: number;
  hard?: boolean;
  demo?: boolean;
  setup?: boolean;
  gate?: boolean;
}

interface CrashLogEntry {
  step: number;
  type: string;
  kind?: string;
  acts: string[];
  lengthen: string[];
  cut: number;
  slope: number | null;
  gained: number | null;
  wd: number;
  end: number;
  direct: number | null;
  indirect: number | null;
  total: number | null;
  added: number;
  deadlineMet?: boolean;
  noTime?: boolean;
  why?: string;
}

interface CrashCandidate {
  id: string;
  name: string;
  path: number;
  normal: number;
  crashDur: number;
  normalCost: number | null;
  crashCost: number | null;
  limit: number;
  cut: number;
  room: number;
  slope: number;
  tf: number;
  eligible: boolean;
  pinned?: boolean;
  added?: boolean;
}

interface CurveProps {
  applied: CrashLogEntry[];
  projected: CrashLogEntry[];
  lc: CrashLogEntry | null;
  ld: CrashLogEntry;
  now: CrashLogEntry;
  fin: (r: CrashLogEntry) => string;
  mo: Record<string, any>;
  main: Record<string, any> | null;
  defCal: unknown;
  show: SeriesShow;
  dRow: CrashLogEntry | null;
}

interface DelayCurveProps {
  mo: Record<string, any>;
  main: Record<string, any> | null;
  defCal: unknown;
  projected: CrashLogEntry[];
  now?: CrashLogEntry;
}

const AccelBox = Acceleration as (props: { ctx: Record<string, any>; C: ReturnType<typeof useCrash>; full?: boolean }) => ReactElement;
const DeliveryBtn = Delivery as (props: { test?: string; count?: number; disabled?: boolean; make: () => Promise<unknown> }) => ReactElement;

// Time–Cost · Crash (TimeCost.dc.html): KPI cards, total cost vs duration curve, step log, manual cut, acceleration
// and the logic network preview. F20 engine, F21 screen, F44 acceleration box.
const SERIES: Array<[SeriesKey, string, string]> = [['total', 'series_total', '#171717'], ['direct', 'series_direct', '#3C6FA8'], ['indirect', 'series_indirect', '#C08A1E']]; // curve polylines

// T-41-05 · why the curve cannot be drawn on a real project: 'gate' (the open XER has not passed parity), 'setup' (the
// indirect rate or the end milestone is blank: the curve refuses to run, PRD US-CC01), 'cost' (no cost on the driving
// path) or 'limits' (nothing can be shortened: no crash limits). null = draw it. The demo and an applied history always draw.
export function emptyReason({ coverage, applied, projected, hard, demo, setup, gate }: EmptyReasonInput): 'gate' | 'setup' | 'cost' | 'limits' | null {
  if (gate) return 'gate';
  if (setup) return 'setup';
  if (demo || applied > 1 || hard) return null;
  if (coverage === 'none') return 'cost';
  return projected < 2 ? 'limits' : null;
}

export default function Crash({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const C = useCrash(ctx);
  const { mo, model, hist, cur, full, setHist, gate } = C;
  const blocked = gate.blocked; // US-CC01: no step / least / full / manual cut while the open XER has not passed parity
  const [cutBy, setCutBy] = useState<Record<string, number>>({});
  const [show, setShow] = useState<SeriesShow>({ total: true, direct: true, indirect: true }); // curve series
  const [cmpOpen, setCmpOpen] = useState(true);
  const [low, setLow] = useState('cut'); // the tab under the curve: manual cut or scenario comparison
  const [scOpen, setScOpen] = useState(false);
  const [view, setView] = useState<'curve' | 'delay'>('curve'); // 'curve' = total cost vs duration, 'delay' = LD owed vs crash cost by delay
  const [naming, setNaming] = useState<string | null>(null); // Save as scenario dialog: the name being typed, null = closed
  const [nameErr, setNameErr] = useState(false);
  const names: Record<string, string> = Object.fromEntries(mo.project.activities.map((a: { id: string; name: string }) => [a.id, a.name]));
  const defCal = mo.project.calendars[mo.project.defaultCal];
  const applied = cur.log as CrashLogEntry[], projected = full[full.length - 1].log as CrashLogEntry[];
  const normal = applied[0], now = applied[applied.length - 1], last = projected[projected.length - 1];
  const lc = model.leastCost(projected) as CrashLogEntry | null;
  const ld = last; // least duration = end of the fully crashed curve
  const fin = (r: CrashLogEntry): string => idxDate(mo.day0, r.end, { finish: true, short: true, time: false });
  const push = (states: Record<string, any>[]): void => setHist([...hist, ...states]);
  // click a log row: back to an applied step, or apply the projected steps up to it
  const pick = (s: number): void => (s < applied.length ? setHist(hist.slice(0, s + 1)) : push(full.slice(1, s - now.step + 1)));
  const csvLog = (): void => download('step-log.csv', rowsCsv(logRows(projected, applied.length, fin, ['#', tr('timecost.type'), tr('timecost.activity'), tr('timecost.paths_cut'), tr('timecost.cut'), tr('timecost.slope'), 'wd', tr('timecost.finish'), tr('timecost.total'), tr('timecost.log_state'), tr('timecost.gained'), tr('timecost.direct_col'), tr('timecost.indirect_col'), tr('timecost.deadline')], { applied: tr('timecost.applied'), projected: tr('timecost.projected'), deadline: tr('timecost.deadline_met') })), 'text/csv');
  const toLeast = (): void => { if (lc && lc.step > now.step) push(full.slice(1, lc.step - now.step + 1)); };
  const main = C.main;
  const indirectSet = !!(mo.inputs.money && mo.inputs.money.indirectRateWeek > 0);
  const placeholder = !!mo.inputs.demo;
  const hard = !!(hist.length === 1 && cur.stop && /hard constraint/.test(cur.stop));

  const openSave = (): void => { setNameErr(false); setNaming(tr('timecost.crash_wd', { wd: now.wd, v1: now.total == null ? 'no cost' : k(now.total) })); };
  const saveSc = (): void => {
    if (!String(naming || '').trim()) { setNameErr(true); return; }
    try {
      const sc = scenarioRecord({ id: undefined, createdAt: undefined, name: naming, rev: mo.rev, inputs: mo.inputs, state: cur });
      saveScenario(mo.projectId, sc, mo.cid);
      setNaming(null);
      ctx.toast && ctx.toast(tr('timecost.saved_scenario', { name: sc.name }));
    } catch (e) { ctx.toast && ctx.toast(tr('timecost.scenario_not_saved', { message: (e as Error).message })); }
  };
  // T-40-10 · Send to review: the chosen step's cuts become a pending agent proposal; the schedule changes only on Accept
  const sendReview = (): void => {
    const edits: Array<{ activityId: string }> = crashEdits(mo.project, cur.cuts);
    const summary = tr('timecost.crash_proposal', { wd: now.wd, n: edits.length, ids: edits.map(e => e.activityId).join(', ') });
    const sent = !!(ctx.proposeEdits && ctx.proposeEdits({ summary, edits, kind: 'set_duration', scenarioName: tr('timecost.crash_proposal_name', { wd: now.wd }) }));
    if (sent && ctx.pushUpdate) ctx.pushUpdate('proposal', tr('timecost.crash_review_update'), summary);
    ctx.toast && ctx.toast(sent ? tr('timecost.crash_proposal_sent') : tr('timecost.crash_proposal_unavailable'));
  };
  const empty = emptyReason({ coverage: model.coverage, applied: applied.length, projected: projected.length, hard, demo: placeholder || ctx.isDemo, setup: model.refused, gate: blocked });
  const dRow = projected.find(r => r.deadlineMet) || null; // first step whose finish meets the deadline (separate from the least-cost point)
  const cov = mo.price && mo.price.coverage; // priced share of the remaining driving-path duration
  const openSc = (sc: Record<string, any>): void => {
    const price = priceProject(mo.project, mo.cpm, sc.inputs, null);
    const m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
    const s = replay(m2, sc.ops, sc.softened);
    ctx.toast && ctx.toast(tr('timecost.reopened_wd', { name: sc.name, wd: s.log[s.log.length - 1].wd, v2: k(s.log[s.log.length - 1].total), v3: JSON.stringify(sc.inputs) !== JSON.stringify(mo.inputs) ? ' · with the inputs it was run with' : '' }));
    ctx.setAn('timecost', { scenario: { id: sc.id, name: sc.name, state: s, project: mo.project, day0: mo.day0, at: Date.now() }, openScenario: null });
    setScOpen(false);
  };
  const scenarios: Array<Record<string, any>> = listScenarios(mo.projectId, mo.cid);
  const opened = ctx.an.timecost && ctx.an.timecost.scenario;
  // the app scenario list (Dashboard / Agent) opens a crash scenario by id
  const want = ctx.an.timecost && ctx.an.timecost.openScenario;
  useEffect(() => { if (!want) return; const sc = scenarios.find(x => x.id === want); if (sc) openSc(sc); else ctx.setAn('timecost', { openScenario: null }); }, [want]); // eslint-disable-line react-hooks/exhaustive-deps

  const cands = model.candidates(cur) as CrashCandidate[];
  const csvCands = (): void => download('crash-candidates.csv', rowsCsv([['ID', tr('timecost.activity'), tr('timecost.path'), tr('timecost.normal') + ' wd', tr('timecost.crash_dur') + ' wd', tr('timecost.normal_cost'), tr('timecost.crash_cost'), tr('timecost.limit', { v0: mo.inputs.crashLimitPct ?? 20 }), tr('timecost.cut'), tr('timecost.slope'), 'TF', tr('timecost.status')],
    ...cands.map(c => [c.id, c.name, c.path, c.normal, c.crashDur, c.normalCost == null ? '' : +c.normalCost.toFixed(2), c.crashCost == null ? '' : +c.crashCost.toFixed(2), c.limit, c.cut, +c.slope.toFixed(2), c.tf, c.eligible ? tr('timecost.eligible') : tr('timecost.left_out')])]), 'text/csv');
  const kpi = (lbl: string, r: CrashLogEntry | null, d: string, tone?: string): ReactElement | null => {
    const row = r && Number.isFinite(r.wd) ? r : null;
    return <KpiTile label={lbl} value={row ? row.wd : tr('timecost.none')} unit={row ? 'wd · ' + fin(row) + ' 17:00' : null} note={d} tone={row ? tone : undefined} />;
  };
  const logged = [...applied.slice(1), ...projected.slice(applied.length)];
  const lowActive = low === 'compare' && !blocked && !empty ? 'compare' : 'cut';
  const viewOpts: Array<['curve' | 'delay', string]> = [['curve', 'dc_curve'], ['delay', 'dc_delay']];
  const emptyTitleMap: Record<string, string> = { gate: 'timecost.gate_title', setup: 'timecost.empty_setup_title', cost: 'timecost.empty_no_cost_title' };

  return (
    <div className="tc-page sc-page" data-testid="tc-crash">
      <div className="tc-top">
        <KpiBand cols={5} label={tr('ws.sched.kpi_group')}>
          {kpi(tr('timecost.normal'), normal, normal.total == null ? tr('timecost.direct', { v0: k(normal.direct), label: model.label }) : k(normal.total) + ' = ' + normal.direct!.toFixed(1) + ' + ' + normal.indirect!.toFixed(1) + ' ind')}
          {kpi(tr('timecost.current'), now, tr('timecost.steps', { v0: now.total == null ? model.label : k(now.total), v1: applied.length - 1, v2: k(now.added) }))}
          {kpi(tr('timecost.least_cost'), lc, lc ? tr('timecost.after_step', { v0: k(lc.total), step: lc.step }) : !indirectSet ? tr('timecost.needs_the_indirect_rate') : !model.endGiven ? tr('timecost.needs_the_end_milestone') : tr('timecost.not_priced', { label: model.label }), 'ok')}
          {kpi(tr('timecost.least_duration_2'), ld, tr('timecost.steps_cap', { v0: (ld.total == null ? '' : k(ld.total) + ' · ') + (projected.length - 1), v1: mo.inputs.crashLimitPct ?? 20 }))}
          <KpiTile label={tr('timecost.indirect_rate_3')} value={indirectSet ? k(mo.inputs.money.indirectRateWeek) : <SetInSetup ctx={ctx} field="indirectRateWeek" label={tr('timecost.indirect_rate_2')} />} tone="warn"
            note={tr('timecost.per_week', { v0: indirectSet ? (placeholder ? tr('timecost.demo_value') : 'entered') + ' · ' + k(mo.inputs.money.indirectRateWeek / 7, 2) + '/cd' : tr('timecost.set_in_project_setup') })} />
        </KpiBand>
        <div className="tc-acts">
          <button className="btn primary sm" type="button" onClick={openSave} data-testid="tc-save-scenario">{tr('timecost.save_as_scenario')}</button>
          <button className="btn sm" type="button" disabled={now.step === 0 || !!ctx.isDemo || !ctx.proposeEdits} title={ctx.isDemo ? tr('timecost.demo_read_only') : now.step === 0 ? tr('timecost.take_a_step_first') : ctx.proposeEdits ? tr('timecost.send_to_review_title') : tr('timecost.crash_proposal_unavailable')} onClick={sendReview} data-testid="tc-send-review">{tr('timecost.send_to_review')}</button>
          {scenarios.length > 0 && <DeliveryBtn test="tc-present" count={scenarios.length} disabled={blocked} make={async () => {
            const { crashSpec } = await import('../../../io/scenarioDelivery/cost.js');
            return crashSpec(mo, scenarios, tr('timecost.normal'));
          }} />}
          {scenarios.length > 0 && <button className="btn sm" type="button" onClick={() => setScOpen(o => !o)}>{tr('timecost.scenarios', { length: scenarios.length })}</button>}
          {naming != null && (
            <div className="panel tc-pop" role="dialog" aria-label={tr('timecost.save_as_scenario')} data-testid="tc-save-dialog">
              <label className="lbl" htmlFor="tc-save-name">{tr('timecost.scenario_name')}</label>
              <Input id="tc-save-name" autoFocus value={naming} invalid={nameErr} onChange={(e: ChangeEvent<HTMLInputElement>) => { setNaming(e.target.value); setNameErr(false); }} onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') saveSc(); if (e.key === 'Escape') setNaming(null); }} data-testid="tc-save-name" />
              {nameErr && <span className="cap" style={{ color: 'var(--bad-ink)' }} data-testid="tc-save-error">{tr('timecost.scenario_name_required')}</span>}
              <span className="cap">{tr('timecost.scenario_saves', { wd: now.wd, steps: applied.length - 1 })}</span>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button className="btn ghost sm" type="button" onClick={() => setNaming(null)}>{tr('timecost.cancel')}</button>
                <button className="btn primary sm" type="button" onClick={saveSc} data-testid="tc-save-confirm">{tr('timecost.save')}</button>
              </div>
            </div>)}
          {scOpen && (
            <div className="panel tc-pop tc-pop-list">
              {scenarios.map(sc => <button key={sc.id} type="button" className="tc-sc" onClick={() => openSc(sc)}><span>{sc.name}</span><span>{sc.rev}</span></button>)}
            </div>)}
        </div>
      </div>
      {blocked && (
        <div className="panel tc-gate" role="alert" data-testid="tc-gate" title={tr('timecost.gate_exempt')}>
          <b>{tr('timecost.gate_title')}</b>{' '}{tr('timecost.gate_text', { state: gate.state, mismatches: gate.mismatches == null ? '—' : gate.mismatches, reason: gate.reason ? ' · ' + gate.reason : '' })}{' '}<span>{tr('timecost.gate_exempt')}</span>
        </div>)}
      <div className="tc-pills">
        {model.label !== 'optimal' && <StatusPill tone={model.label === 'best found' ? undefined : 'bad'} testid="tc-label">{model.label}</StatusPill>}
        {placeholder && <StatusPill tone="warn">{tr('timecost.placeholder_rate_every_cost_below')}</StatusPill>}
        {(model.warnings as string[]).map(w => <StatusPill key={w} tone="warn">{w}</StatusPill>)}
        {cov && cov.pct != null && <StatusPill tone={cov.state === 'full' ? 'ok' : 'warn'} testid="tc-coverage" title={tr('timecost.coverage_title', { wd: cov.wd, missing: cov.wdMissing })}>{tr('timecost.coverage', { pct: cov.pct })}</StatusPill>}
        {dRow && <StatusPill tone="ok" testid="tc-deadline-tag" title={model.deadline ? tr('timecost.deadline_src_' + model.deadline.source) : ''}>{tr('timecost.deadline_met_at', { step: dRow.step, wd: dRow.wd })}</StatusPill>}
        {cur.block && cur.block.kind === 'p6' && <StatusPill tone="bad" testid="tc-p6-stop">{cur.stop}</StatusPill>}
        {hard && <><StatusPill tone="bad">{cur.stop}</StatusPill><button className="btn sm" type="button" onClick={() => setHist([model.soften()])}>{tr('timecost.soften_constraints_what_if')}</button></>}
        {opened && <StatusPill tone="ok">{tr('timecost.scenario_wd', { name: opened.name, wd: opened.state.log[opened.state.log.length - 1].wd, v2: k(opened.state.log[opened.state.log.length - 1].total) })}</StatusPill>}
        {cur.softened && cur.softened.length > 0 && <StatusPill tone="warn">{tr('timecost.what_if_softened', { v0: cur.softened.join(', ') })}</StatusPill>}
        <span className="tc-sp" /><span className="tc-note">{tr('timecost.set_in_project_setup_by_the_planner')}</span>
      </div>

      <div className="tc-row1">
        <section className="panel tc-pane" aria-label={tr('timecost.total_cost_vs_duration')}>
          <div className="ph"><span className="lbl" title={view === 'delay' ? tr('timecost.dc_cap') : tr('timecost.direct_indirect_per_step_ld_is_computed')}>{tr('timecost.total_cost_vs_duration')}</span><span className="tc-sp" />
            <div className="seg" data-testid="tc-view">{viewOpts.map(([v, l]) => <button key={v} type="button" className={'pill' + (view === v ? ' on' : '')} onClick={() => setView(v)} data-testid={'tc-view-' + v}>{tr('timecost.' + l)}</button>)}</div>
            <button className="btn ink sm" type="button" disabled={!!cur.stop || blocked} title={blocked ? tr('timecost.gate_empty') : cur.stop || undefined} onClick={() => push([full[1]].filter(Boolean))} data-testid="tc-step">{tr('timecost.crash_one_step')}</button>
            <button className="btn ink sm" type="button" disabled={!lc || lc.step <= now.step || blocked} title={blocked ? tr('timecost.gate_empty') : !lc ? tr('timecost.not_priced', { label: model.label }) : lc.step <= now.step ? tr('timecost.already_least') : undefined} onClick={toLeast} data-testid="tc-least">{tr('timecost.to_least_cost')}</button>
            <button className="btn sm" type="button" disabled={full.length < 2 || blocked} title={blocked ? tr('timecost.gate_empty') : full.length < 2 ? tr('timecost.empty_no_limits') : undefined} onClick={() => push(full.slice(1))} data-testid="tc-full">{tr('timecost.fully_crash')}</button></div>
          {empty ? (
            <div data-testid="tc-empty" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24, textAlign: 'center' }}>
              <b style={{ fontSize: 13 }}>{tr(emptyTitleMap[empty] || 'timecost.empty_no_limits_title')}</b>
              <span className="cap" style={{ maxWidth: 440 }}>{empty === 'gate' ? tr('timecost.gate_empty') : empty === 'setup' ? tr('timecost.empty_setup', { missing: model.setupStop ? model.setupStop.replace(/^setup: /, '').replace(/ · .*$/, '') : '' }) : tr(empty === 'cost' ? 'timecost.empty_no_cost' : 'timecost.empty_no_limits')}</span>
              {empty === 'setup' ? <span style={{ display: 'flex', gap: 12 }}><SetInSetup ctx={ctx} field="indirectRateWeek" label={tr('timecost.indirect_rate_2')} /><SetInSetup ctx={ctx} field="indirectEndMilestone" label={tr('timecost.empty_setup_milestone')} /></span>
                : empty === 'gate' ? <button type="button" className="btn sm" onClick={() => ctx.go('assurance', 'parity')} data-testid="tc-gate-open">{tr('timecost.gate_open_parity')}</button>
                  : <SetInSetup ctx={ctx} field={empty === 'cost' ? 'costs' : 'crashLimitPct'} label={tr('timecost.open_data_setup')} />}
            </div>
          ) : view === 'delay' ? <DelayCurve mo={mo} main={main} defCal={defCal} projected={projected} now={now} />
            : <Curve applied={applied} projected={projected} lc={lc} ld={ld} now={now} fin={fin} mo={mo} main={main} defCal={defCal} show={show} dRow={dRow} />}
          {!main && <div className="cap" data-testid="tc-no-contract" style={{ padding: '2px 12px', color: 'var(--warn-ink)' }}>{tr('timecost.contract_date_not_set')}{' '}<button type="button" onClick={() => ctx.go('forensics', 'eot')} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'var(--warn-ink)', fontSize: 'inherit', textDecoration: 'underline dotted' }}>‹{tr('timecost.open_eot_register')}›</button></div>}
          <div className="tc-legend">
            {view === 'curve' && !empty && <>
            <span><i style={{ width: 16, height: 2, background: 'var(--ink)' }} />{tr('timecost.applied')}</span>
            <span><i style={{ width: 16, height: 0, borderTop: '2px dashed var(--ink)' }} />{tr('timecost.projected')}</span>
            <span><i style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--ok)' }} />{tr('timecost.least_cost_2')}</span>
            <span><i style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid var(--ink)', boxSizing: 'border-box' }} />{tr('timecost.least_duration_3')}</span>
            <span><i style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--bad)' }} />{tr('timecost.current_2')}</span>
            {dRow && <span><i style={{ width: 8, height: 8, background: 'var(--warn)', transform: 'rotate(45deg)' }} />{tr('timecost.deadline_met')}</span>}
            </>}
            {view === 'curve' && !empty && SERIES.map(([key, lbl, color]) => (
              <button key={key} type="button" role="switch" aria-checked={show[key]} className="btn sm tc-sw" data-testid={'tc-series-' + key} onClick={() => setShow({ ...show, [key]: !show[key] })} style={{ boxShadow: '0 0 0 1px ' + (show[key] ? color : 'var(--dim)'), color: show[key] ? 'var(--text)' : 'var(--muted)' }}>
                <i style={{ width: 12, height: 0, borderTop: '2px solid ' + (show[key] ? color : 'var(--dim)') }} />{tr('timecost.' + lbl)}</button>))}
            <em className="tc-sp" />
            <span>{tr('timecost.indirect')}{' '}<b style={{ color: 'var(--warn-ink)', fontWeight: 400 }}>{indirectSet ? k(mo.inputs.money.indirectRateWeek) + '/wk ÷ 7' : tr('timecost.indirect_rate')}</b>{' '}{tr('timecost.calendar_days_to', { endId: model.endId })}</span>
            {(mo.inputs.ldDrafts || []).length > 0 && <span data-testid="tc-ld-drafts" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.ld_drafts_left_out', { ids: mo.inputs.ldDrafts.map((x: { id: string }) => x.id).join(', ') })}</span>}
            {mo.inputs.money && mo.inputs.money.ldRate != null && <span data-testid="tc-ld-basis">{ldRefOf(mo.inputs, 'whole') ? tr('timecost.ld_basis', { ref: ldRefOf(mo.inputs, 'whole') }) : tr('timecost.ld_basis_none')}</span>}
            {placeholder && <StatusPill tone="warn">{tr('timecost.placeholder_rate')}</StatusPill>}
          </div>
        </section>

        <section className="panel tc-pane tc-log" aria-label={tr('timecost.step_log')}>
          <div className="ph"><span className="lbl">{tr('timecost.step_log')}</span><span className="cap">{tr('timecost.applied_projected', { v0: applied.length - 1, v1: projected.length - 1 - (applied.length - 1) })}{projected.length > applied.length ? ' · ' + tr('timecost.projected_from_step', { step: now.step }) : ''}</span>
            <button className="btn ghost sm" type="button" onClick={csvLog} title={tr('timecost.download_log_csv')} data-testid="tc-log-csv">{tr('shell.ext_csv')}</button>
            <button className="btn sm" type="button" disabled={hist.length < 2} title={hist.length < 2 ? tr('timecost.take_a_step_first') : undefined} onClick={() => setHist(hist.slice(0, -1))} data-testid="tc-undo">{tr('timecost.undo')}</button>
            <button className="btn ghost sm" type="button" disabled={hist.length < 2} title={hist.length < 2 ? tr('timecost.take_a_step_first') : undefined} onClick={() => setHist([hist[0]])}>{tr('timecost.reset')}</button></div>
          <div className="tc-scroll">
            <Table label={tr('timecost.step_log')} className="tc-x">
              <colgroup><col style={{ width: 22 }} /><col style={{ width: 44 }} /><col /><col style={{ width: 34 }} /><col style={{ width: 44 }} /><col style={{ width: 50 }} /><col style={{ width: 90 }} /><col style={{ width: 48 }} /><col style={{ width: 52 }} /><col style={{ width: 48 }} /></colgroup>
              <thead><tr><Th>#</Th><Th>{tr('timecost.type')}</Th><Th>{tr('timecost.activity')}</Th><Th num>{tr('timecost.cut')}</Th><Th num>{tr('timecost.slope')}</Th><Th num title={tr('timecost.gained_title')}>{tr('timecost.gained')}</Th><Th num>{tr('timecost.finish')}</Th><Th num>{tr('timecost.direct_col')}</Th><Th num>{tr('timecost.indirect_col')}</Th><Th num>{tr('timecost.total')}</Th></tr></thead>
              <tbody>
                {applied.slice(1).map(r => <LogRow key={'a' + r.step} r={r} names={names} lc={lc} sel={r.step === now.step} onPick={pick} fin={fin} />)}
                {projected.slice(applied.length).map(r => <LogRow key={'p' + r.step} r={r} names={names} lc={lc} projected onPick={pick} fin={fin} />)}
              </tbody>
            </Table>
            {logged.map(r => <StepTags key={r.step} r={r} lc={lc} ld={ld} />)}
            {(full[full.length - 1].stop || cur.stop) && <div className="tc-note tc-pad" data-testid="tc-log-end"><b>{tr('timecost.no_further_crashing')}</b> · {tr('timecost.stops', { v0: cur.stop || full[full.length - 1].stop })}</div>}
          </div>
          <AccelBox ctx={ctx} C={C} />
        </section>
      </div>

      <div className="tc-row2">
        <section className="tc-pane">
          <div className="tc-lowbar">
            <Tabs label={tr('ws.sched.crash_detail')} value={lowActive} onChange={setLow} items={[
              { value: 'cut', label: tr('timecost.manual_cut'), title: tr('timecost.crash_candidates_remaining_work_on_and'), testid: 'tc-low-cut' },
              { value: 'compare', label: tr('timecost.cmp_title'), disabled: blocked || !!empty, testid: 'tc-low-compare' },
            ]} />
            {lowActive === 'cut' && <><span className="tc-sp" /><span className="tc-note">{tr('timecost.slope_in_k_per_wd')}</span>
              <button className="btn ghost sm" type="button" onClick={csvCands} title={tr('timecost.download_candidates_csv')} data-testid="tc-cand-csv">{tr('shell.ext_csv')}</button></>}
          </div>
          <div className="tc-tabpane" hidden={lowActive !== 'cut'}>
            <Table label={tr('timecost.manual_cut')} className="tc-x tc-cuts">
              <colgroup><col style={{ width: 56 }} /><col /><col style={{ width: 36 }} /><col style={{ width: 48 }} /><col style={{ width: 62 }} /><col style={{ width: 76 }} /><col style={{ width: 66 }} /><col style={{ width: 62 }} /><col style={{ width: 28 }} /><col style={{ width: 44 }} /><col style={{ width: 24 }} /><col style={{ width: 122 }} /><col style={{ width: 96 }} /></colgroup>
              <thead><tr><Th>ID</Th><Th>{tr('timecost.activity')}</Th><Th num>{tr('timecost.path')}</Th><Th num>{tr('timecost.normal')}</Th><Th num title={tr('timecost.crash_dur_title')}>{tr('timecost.crash_dur')}</Th><Th num title={tr('timecost.normal_cost_title')}>{tr('timecost.normal_cost')}</Th><Th num title={tr('timecost.crash_cost_title')}>{tr('timecost.crash_cost')}</Th><Th num>{tr('timecost.limit', { v0: mo.inputs.crashLimitPct ?? 20 })}</Th><Th num>{tr('timecost.cut')}</Th><Th num>{tr('timecost.slope')}</Th><Th num>TF</Th><Th>{tr('timecost.cut_by')}</Th><Th>{tr('timecost.status')}</Th></tr></thead>
              <tbody>
                {cands.map(c => {
                  const n = Math.min(cutBy[c.id] ?? (c.room ? 1 : 0), c.room);
                  const lastManual = [...applied].reverse().find(r => r.type === 'manual' && r.acts[0] === c.id);
                  const noTime = lastManual && lastManual.noTime;
                  return (
                    <tr key={c.id} style={noTime ? { background: 'var(--warn-soft)' } : undefined} data-testid={'tc-cand-' + c.id}>
                      <td><b>{c.id}</b></td><td title={c.name}>{c.name}</td><td className="num">{c.path}</td><td className="num">{c.normal} wd</td><td className="num" data-testid={'tc-cand-crashdur-' + c.id}>{c.crashDur} wd</td>
                      <td className="num" data-testid={'tc-cand-ncost-' + c.id}>{c.normalCost == null ? '—' : c.normalCost.toFixed(1)}</td><td className="num" data-testid={'tc-cand-ccost-' + c.id}>{c.crashCost == null ? '—' : c.crashCost.toFixed(1)}</td>
                      <td className="num">{c.limit}</td><td className="num">{c.cut}</td>
                      <td className="num">{c.slope.toFixed(1)}</td><td className="num">{c.tf ? <b style={{ color: 'var(--warn-ink)' }}>+{c.tf}</b> : 0}</td>
                      <td>{c.room && c.eligible && !blocked ? (
                        <div className="tc-cutby">
                          <button className="btn sm" type="button" aria-label={tr('ws.sched.cut_less', { id: c.id })} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.max(1, n - 1) })}>−</button>
                          <b>{n}</b>
                          <button className="btn sm" type="button" aria-label={tr('ws.sched.cut_more', { id: c.id })} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.min(c.room, n + 1) })}>+</button>
                          <button className="btn ink sm" type="button" onClick={() => push([model.manual(cur, c.id, n)])}>{tr('timecost.cut_2')}</button>
                        </div>) : '—'}</td>
                      <td className="tc-status">{noTime ? <StatusPill tone="warn" dot={false}>{tr('timecost.bought_no_time')}</StatusPill>
                        : <>{!c.eligible ? tr(c.pinned ? 'timecost.left_out_pinned' : 'timecost.left_out') : c.room ? tr('timecost.wd_left', { room: c.room }) : tr('timecost.at_crash_limit')}
                          {!c.eligible && <button className="btn sm" type="button" title={tr('timecost.add_back_title')} onClick={() => C.toggleAddBack(c.id)} data-testid={'tc-addback-' + c.id}>{tr('timecost.add_back')}</button>}
                          {c.added && C.addBack.includes(c.id) && <button className="btn ghost sm" type="button" title={tr('timecost.remove_added_title')} onClick={() => C.toggleAddBack(c.id)} data-testid={'tc-removeback-' + c.id}>{tr('timecost.remove_added')}</button>}</>}
                      </td>
                    </tr>);
                })}
              </tbody>
            </Table>
            <div className="tc-note tc-foot">{tr('timecost.path_1_the_driving_path_to_higher_paths', { endId: model.endId, v1: mo.inputs.crashLimitPct ?? 20, v2: placeholder ? tr('timecost.demo_values') : '' })}</div>
          </div>
          {!blocked && !empty && <div className="tc-tabpane" hidden={lowActive !== 'compare'}><Compare C={C} projected={projected} lc={lc} main={main} scenarios={scenarios as any} open={cmpOpen} onToggle={() => setCmpOpen(o => !o)} /></div>}
        </section>

        <NetworkPreview ctx={ctx} C={C} />
      </div>
    </div>
  );
}

// One line under the log for a step that earned a mark, so the Activity column stays clean
function StepTags({ r, lc, ld }: { r: CrashLogEntry; lc: CrashLogEntry | null; ld: CrashLogEntry }): ReactElement | null {
  const parallel = r.acts.length > 1, least = lc && lc.step === r.step, shortest = ld && ld.step === r.step;
  if (!parallel && !least && !shortest && !r.deadlineMet && !r.noTime) return null;
  return (
    <div className="tc-steptags" data-testid="tc-step-tags">{tr('timecost.tip_step', { step: r.step })}
      {parallel && <StatusPill tone="warn" testid="tc-parallel">{tr('timecost.parallel_paths', { n: r.acts.length })}</StatusPill>}
      {least && <StatusPill tone="ok">{tr('timecost.least_cost_2')}</StatusPill>}
      {shortest && <StatusPill>{tr('timecost.least_duration_3')}</StatusPill>}
      {r.deadlineMet && <StatusPill tone="ok" testid="tc-log-deadline">{tr('timecost.deadline_met')}</StatusPill>}
      {r.noTime && <StatusPill tone="warn" testid="tc-zero-days">{tr('timecost.bought_no_time')}</StatusPill>}
    </div>);
}

function LogRow({ r, names, lc, projected, sel, onPick, fin }: { r: CrashLogEntry; names: Record<string, string>; lc: CrashLogEntry | null; projected?: boolean; sel?: boolean; onPick: (step: number) => void; fin: (r: CrashLogEntry) => string }): ReactElement {
  const label = r.acts.map(id => id + ' ' + (names[id] || '')).join(' + ') + (r.lengthen.length ? tr('timecost.give_back', { v0: r.lengthen.join(', ') }) : '');
  const manual = r.type === 'manual', m1 = (v: number | null): string => (v == null ? '—' : v.toFixed(1));
  return (<>
    {/* taste-ignore U02 a cell button would shrink the full-row step pick */}
    <tr role="button" className={'tc-row' + (sel ? ' sel' : '') + (manual ? ' manual' : '') + (projected ? ' proj' : '')} data-testid="tc-log-row" aria-current={sel ? 'true' : undefined} title={tr('timecost.select_step')} onClick={() => onPick && onPick(r.step)} tabIndex={0} onKeyDown={keyActivate(() => onPick && onPick(r.step))}>
      <td>{r.step}</td>
      <td>{projected ? r.kind : r.type}</td>
      <td title={label}>{label}</td>
      <td className="num">−{r.cut}</td><td className="num">{r.slope == null ? '—' : r.slope.toFixed(1)}</td>
      <td className="num" data-testid="tc-log-gained" style={r.gained === 0 ? { color: 'var(--bad-ink)', fontWeight: 700 } : undefined}>{r.gained == null ? '—' : r.gained > 0 ? '+' + r.gained : r.gained}</td>
      <td className="num" title={r.wd + ' wd'}>{r.wd} wd · {fin(r)}</td>
      <td className="num">{m1(r.direct)}</td><td className="num">{m1(r.indirect)}</td>
      <td className="num">{lc && lc.step === r.step && r.total != null ? <b style={{ color: 'var(--ok-ink)' }}>{r.total.toFixed(1)}</b> : m1(r.total)}</td>
    </tr>
    {r.noTime && <tr><td colSpan={10} className="tc-why">{r.why}</td></tr>}
  </>);
}

// T-UI-AUDIT F11: the chart's viewBox is W wide and shrinks with its column; fz(n) keeps a label at n px on screen (up to 1.8x in the viewBox)
function useTextScale(W: number): [RefObject<SVGSVGElement>, (n: number) => number] {
  const ref = useRef<SVGSVGElement | null>(null), [f, setF] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; setF(w > 0 ? Math.min(1.8, Math.max(1, W / w)) : 1); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W]);
  return [ref, (n: number) => +(n * f).toFixed(2)];
}

function Curve({ applied, projected, lc, ld, now, fin, mo, main, defCal, show, dRow }: CurveProps): ReactElement {
  const W = 850, H0 = 14, H1 = 206, X0 = 50, X1 = 830, [svgRef, fz] = useTextScale(W);
  const priced = projected[0].total != null;
  const val = (r: CrashLogEntry): number => (priced ? (r.total ?? 0) : r.added);
  const DD = (mo.project.dataDate ?? 0) | 0;
  const ldIdx = main && main.ldDate ? dateIdx(mo.day0, main.ldDate) : null;
  const ldWd = ldIdx != null ? wdBetween(defCal, DD, ldIdx + 1) : null;
  // LD-avoided overlay: total cost net of the LD each step saves against the normal finish (rate from Project setup).
  const saved = (r: CrashLogEntry): number | null => ldAvoided(mo.inputs.money, ldWd, projected[0].wd, r.wd);
  const showLd = priced && saved(projected[0]) != null;
  const net = (r: CrashLogEntry): number => val(r) - (saved(r) ?? 0);
  // direct and indirect cost lines beside the total (US-CC01 curve): only when priced; each can be toggled off
  const sh = show || { total: true, direct: true, indirect: true };
  const dLine = priced && sh.direct && projected.every(r => r.direct != null), iLine = priced && sh.indirect && projected.every(r => r.indirect != null);
  const wds = projected.map(r => r.wd), vals = projected.map(val).concat(showLd ? projected.map(net) : [], dLine ? projected.map(r => r.direct ?? 0) : [], iLine ? projected.map(r => r.indirect ?? 0) : []);
  let lo = Math.min(...wds), hi = Math.max(...wds);
  const cIdx = main && main.contractDate ? dateIdx(mo.day0, main.contractDate) : null;
  const cWd = cIdx != null ? wdBetween(defCal, DD, cIdx + 1) : null;
  for (const w of [ldWd, cWd]) if (w != null && w >= lo - 3 && w <= hi + 3) { lo = Math.min(lo, w); hi = Math.max(hi, w); }
  if (hi === lo) { hi += 1; lo -= 1; }
  const vmin = Math.min(...vals), vmax = Math.max(...vals), pad = Math.max(1, (vmax - vmin) * 0.15);
  const y0 = vmin - pad, y1 = vmax + pad;
  const pad2 = (X1 - X0) / (hi - lo + 1) / 2;
  const x = (w: number): number => X1 - pad2 - (hi - w) * (X1 - X0 - 2 * pad2) / (hi - lo || 1);
  const y = (v: number): number => H1 - (v - y0) * (H1 - H0 - 13) / (y1 - y0 || 1);
  const ticks: number[] = []; const stepV = niceStep((y1 - y0) / 6);
  for (let v = Math.ceil(y0 / stepV) * stepV; v <= y1; v += stepV) ticks.push(v);
  const pts = (rs: CrashLogEntry[], f: (r: CrashLogEntry) => number = val): string => rs.map(r => x(r.wd).toFixed(2) + ',' + y(f(r)).toFixed(2)).join(' ');
  const proj = projected.slice(applied.length - 1);
  const xs: number[] = []; for (let w = lo; w <= hi; w++) xs.push(w);
  const everyX = Math.ceil(xs.length / 16);
  const lbl = (r: CrashLogEntry): string => r.wd + ' wd · ' + fin(r) + ' · ' + (priced ? k(val(r)) : '+' + k(val(r)));
  // hover tooltip (native SVG <title>) on every point: role, step, finish, cost, what was cut
  const tip = (r: CrashLogEntry, role?: string): ReactElement => <title>{(role ? role + ' · ' : '') + tr('timecost.tip_step', { step: r.step }) + ' · ' + lbl(r) + (showLd ? ' · ' + tr('timecost.tip_net_of_ld', { v: k(net(r)) }) : '') + (r.acts && r.acts.length ? ' · ' + tr('timecost.tip_cut', { acts: r.acts.join(', ') }) : '')}</title>;
  return (
    <div style={{ padding: '6px 14px 0 8px' }}>
      <svg viewBox={`0 0 ${W} 248`} width="100%" ref={svgRef} style={{ display: 'block', height: 'auto', maxHeight: 248, fontFamily: 'var(--font-mono)' }} data-testid="tc-curve">
        <line x1={X0} y1={H1} x2={X1} y2={H1} stroke="var(--line-2)" />
        {ticks.map(v => <g key={v}><line x1={X0} y1={y(v)} x2={X1} y2={y(v)} stroke="var(--card-2)" /><text x={44} y={y(v) + 3} fontSize={fz(9)} fill="var(--dim)" textAnchor="end">{v.toFixed(stepV < 1 ? 1 : 0)}k</text></g>)}
        {ldWd != null && ldWd >= lo && ldWd <= hi && main && <><line x1={x(ldWd)} y1={H0} x2={x(ldWd)} y2={H1} stroke="var(--bad)" strokeWidth="1.2"><title>{tr('timecost.tip_ld_line', { d: main.ldDate, wd: ldWd }) + (ldRefOf(mo.inputs, 'whole') ? ' · ' + ldRefOf(mo.inputs, 'whole') : '')}</title></line><text x={x(ldWd) + 5} y={16} fontSize={fz(9)} fill="var(--bad)" fontWeight="600">{tr('timecost.ld_date_register', { v0: main.ldDate.slice(8, 10), v1: main.ldDate.slice(5, 7) })}</text></>}
        {cWd != null && cWd >= lo && cWd <= hi && cWd !== ldWd && main && <><line x1={x(cWd)} y1={H0} x2={x(cWd)} y2={H1} stroke="var(--bad-ink)" strokeDasharray="1 3"><title>{tr('timecost.tip_contract_line', { d: main.contractDate, wd: cWd })}</title></line><text x={x(cWd) + 5} y={ldWd != null && ldWd >= lo && ldWd <= hi ? 16 + fz(12) : 16} fontSize={fz(9)} fill="var(--bad-ink)">{tr('timecost.contract', { v0: main.contractDate.slice(8, 10), v1: main.contractDate.slice(5, 7) })}</text></>}
        {showLd && <g data-testid="tc-ld-avoided"><polyline points={projected.map(r => x(r.wd).toFixed(2) + ',' + y(net(r)).toFixed(2)).join(' ')} fill="none" stroke="var(--ok)" strokeWidth="1.4" strokeDasharray="2 3" />
          <text x={x(ld.wd) + 6} y={Math.min(y(net(ld)) + 12, H1 - 20)} fontSize={fz(9)} fill="var(--ok-ink)">{tr('timecost.net_of_ld_avoided', { v0: k(saved(ld)) })}</text></g>}
        {dLine && <g data-testid="tc-line-direct"><polyline points={pts(projected, r => r.direct ?? 0)} fill="none" stroke="#3C6FA8" strokeWidth="1.4" /><text x={x(projected[0].wd) - 6} y={y(projected[0].direct ?? 0) - 5} fontSize={fz(9)} fill="#3C6FA8" textAnchor="end">{tr('timecost.series_direct')}</text>
          <g fill="#3C6FA8">{projected.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(r.direct ?? 0)} r="2"><title>{tr('timecost.series_direct') + ' · ' + tr('timecost.tip_step', { step: r.step }) + ' · ' + r.wd + ' wd · ' + k(r.direct)}</title></circle>)}</g></g>}
        {iLine && <g data-testid="tc-line-indirect"><polyline points={pts(projected, r => r.indirect ?? 0)} fill="none" stroke="var(--warn)" strokeWidth="1.4" /><text x={x(projected[0].wd) - 6} y={y(projected[0].indirect ?? 0) - 5} fontSize={fz(9)} fill="var(--warn-ink)" textAnchor="end">{tr('timecost.series_indirect')}</text>
          <g fill="var(--warn)">{projected.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(r.indirect ?? 0)} r="2"><title>{tr('timecost.series_indirect') + ' · ' + tr('timecost.tip_step', { step: r.step }) + ' · ' + r.wd + ' wd · ' + k(r.indirect)}</title></circle>)}</g></g>}
        {sh.total && <polyline points={pts(applied)} fill="none" stroke="var(--ink)" strokeWidth="2.2" />}
        {sh.total && proj.length > 1 && <polyline points={pts(proj)} fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeDasharray="6 4" />}
        {sh.total && <g fill="var(--ink)">{applied.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="4">{tip(r)}</circle>)}</g>}
        {sh.total && <g fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.5">{proj.slice(1).map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="3.5">{tip(r, tr('timecost.tip_projected'))}</circle>)}</g>}
        {dRow && <g data-testid="tc-deadline-marker"><rect x={x(dRow.wd) - 5} y={y(val(dRow)) - 5} width="10" height="10" fill="var(--warn)" stroke="var(--panel)" strokeWidth="1.2" transform={`rotate(45 ${x(dRow.wd)} ${y(val(dRow))})`}><title>{tr('timecost.deadline_met') + ' · ' + tr('timecost.tip_step', { step: dRow.step }) + ' · ' + lbl(dRow)}</title></rect>
          {!(lc && lc.step === dRow.step) && <text x={x(dRow.wd)} y={Math.max(40, y(val(dRow)) - 12)} fontSize={fz(9.5)} fill="var(--warn-ink)" textAnchor="middle" fontWeight="700">{tr('timecost.deadline_met_at', { step: dRow.step, wd: dRow.wd })}</text>}</g>}
        {lc && <><circle cx={x(lc.wd)} cy={y(val(lc))} r="4.5" fill="var(--ok)" /><circle cx={x(lc.wd)} cy={y(val(lc))} r="9" fill="transparent" stroke="var(--ok)" strokeWidth="1.5">{tip(lc, tr('timecost.least_cost'))}</circle>
          <text x={x(lc.wd) < 160 ? X0 + 4 : Math.min(700, Math.max(160, x(lc.wd)))} y={Math.max(26, y(val(lc)) - 14)} fontSize={fz(10)} fill="var(--ok-ink)" textAnchor={x(lc.wd) < 160 ? 'start' : 'middle'} fontWeight="700">{tr('timecost.least_cost_3', { v0: lc.step === ld.step ? tr('timecost.least_duration') : '', v1: lbl(lc) })}</text></>}
        {ld.step !== 0 && <><circle cx={x(ld.wd)} cy={y(val(ld))} r="9" fill="transparent" stroke="var(--text)" strokeWidth="1.5">{tip(ld, tr('timecost.least_duration_2'))}</circle>
          {!(lc && lc.step === ld.step) && <text x={Math.min(560, x(ld.wd) + 14)} y={Math.max(44, y(val(ld)) - 14)} fontSize={fz(10)} fill="var(--text)" fontWeight="600">{tr('timecost.least_duration_4', { v0: lbl(ld) })}</text>}</>}
        <text x={820} y={32} fontSize={fz(10)} fill="var(--ink)" textAnchor="end" fontWeight="600">{tr('timecost.normal_2', { v0: lbl(projected[0]) })}</text>
        <circle cx={x(now.wd)} cy={y(val(now))} r="5" fill="var(--bad)">{tip(now, tr('timecost.current'))}</circle>
        {now.step > 0 && !(lc && lc.step === now.step) && !(dRow && dRow.step === now.step) && <text x={Math.max(250, x(now.wd) - 11)} y={lc ? Math.min(H1 - 8, y(val(now)) + 14) : y(val(now)) - 6} fontSize={fz(10)} fill="var(--bad-ink)" fontWeight="700" textAnchor="end">{tr('timecost.current_wd', { wd: now.wd, v1: priced ? k(val(now)) : '+' + k(val(now)) })}</text>}
        {now.noTime && <text x={Math.max(250, x(now.wd) - 11)} y={y(val(now)) + 7} fontSize={fz(9)} fill="var(--bad-ink)" textAnchor="end">{tr('timecost.step_cut_bought_no_time', { step: now.step, v1: now.acts[0] })}</text>}
        {xs.map((w, i) => (i % everyX === 0 ? <text key={w} x={x(w)} y={222} fontSize={fz(9)} fill="var(--dim)" textAnchor="middle">{w}</text> : null))}
        <text x={830} y={244} fontSize={fz(9)} fill="var(--dim)" textAnchor="end">{tr('timecost.remaining_duration_from_wd', { v0: idxDate(mo.day0, DD, { short: true }), v1: priced ? '' : tr('timecost.y_added_direct_cost_not_priced') })}</text>
      </svg>
    </div>);
}
// Delay vs cost: x = working days past the LD date, y = money. The red line is the LD owed at that delay (capped);
// the dots are the crash steps at their finish, the green line the crash cost paid to reach each one.
function DelayCurve({ mo, main, defCal, projected }: DelayCurveProps): ReactElement {
  const DD = (mo.project.dataDate ?? 0) | 0, money = mo.inputs.money;
  const ldIdx = main && main.ldDate ? dateIdx(mo.day0, main.ldDate) : null;
  const ldWd = ldIdx != null ? wdBetween(defCal, DD, ldIdx + 1) : null;
  const D = delayCost(money, ldWd, projected) as { rate: number | null; cap: number | null; capDays: number | null; rows: Array<{ step: number; late: number; ld: number | null; added: number | null }> } | null;
  if (!D || D.rate == null) return <div className="cap" data-testid="tc-delay-empty" style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>{tr('timecost.dc_no_ld')}</div>;
  const W = 850, H0 = 14, H1 = 206, X0 = 50, X1 = 830, ref = ldRefOf(mo.inputs, 'whole'), [svgRef, fz] = useTextScale(W);
  const lates = D.rows.map(r => r.late);
  const lo = Math.min(0, ...lates) - 1, hi = Math.max(0, ...lates) + 1;
  const grid: number[] = []; for (let l = lo; l <= hi; l++) grid.push(l);
  const paid = D.rows.filter((r): r is { step: number; late: number; ld: number | null; added: number } => r.added != null);
  const ymax = Math.max(1, D.cap != null && D.capDays != null && D.capDays <= hi ? D.cap : 0, ...D.rows.map(r => r.ld ?? 0), ...paid.map(r => r.added)) * 1.12;
  const x = (l: number): number => X0 + (l - lo) * (X1 - X0) / (hi - lo), y = (v: number): number => H1 - v * (H1 - H0 - 13) / ymax;
  const ticks: number[] = []; const st = niceStep(ymax / 5); for (let v = 0; v <= ymax; v += st) ticks.push(v);
  const every = Math.ceil(grid.length / 16);
  return (
    <div style={{ padding: '6px 14px 0 8px' }}>
      <svg viewBox={`0 0 ${W} 248`} width="100%" ref={svgRef} style={{ display: 'block', height: 'auto', maxHeight: 248, fontFamily: 'var(--font-mono)' }} data-testid="tc-delay-curve">
        <line x1={X0} y1={H1} x2={X1} y2={H1} stroke="var(--line-2)" />
        {ticks.map(v => <g key={v}><line x1={X0} y1={y(v)} x2={X1} y2={y(v)} stroke="var(--card-2)" /><text x={44} y={y(v) + 3} fontSize={fz(9)} fill="var(--dim)" textAnchor="end">{v.toFixed(st < 1 ? 1 : 0)}k</text></g>)}
        {main && <><line x1={x(0)} y1={H0} x2={x(0)} y2={H1} stroke="var(--bad)" strokeWidth="1.2"><title>{tr('timecost.tip_ld_line', { d: main.ldDate, wd: ldWd }) + (ref ? ' · ' + ref : '')}</title></line>
        <text x={x(0) + 5} y={16} fontSize={fz(9)} fill="var(--bad)" fontWeight="600">{tr('timecost.ld_date_register', { v0: main.ldDate.slice(8, 10), v1: main.ldDate.slice(5, 7) })}</text></>}
        {D.cap != null && D.capDays != null && <g><line x1={X0} y1={y(D.cap)} x2={X1} y2={y(D.cap)} stroke="var(--bad)" strokeDasharray="3 3" /><text x={X1} y={Math.max(H0 + fz(9), y(D.cap) - 3)} fontSize={fz(9)} fill="var(--bad)" textAnchor="end">{tr('timecost.dc_cap_at', { cap: D.cap })}</text></g>}
        <polyline data-testid="tc-delay-ld-line" points={grid.map(l => x(l).toFixed(2) + ',' + y(ldExposure(money, l) ?? 0).toFixed(2)).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="1.8" />
        {paid.length > 1 && <polyline points={paid.slice().sort((a, b) => a.late - b.late).map(r => x(r.late).toFixed(2) + ',' + y(r.added).toFixed(2)).join(' ')} fill="none" stroke="var(--ok)" strokeWidth="1.4" strokeDasharray="2 3" />}
        <g fill="var(--ink)">{D.rows.map(r => <circle key={r.step} cx={x(r.late)} cy={y(r.ld ?? 0)} r="4" data-testid="tc-delay-pt"><title>{tr('timecost.dc_tip', { step: r.step, late: r.late, ld: r.ld == null ? '—' : k(r.ld), added: r.added == null ? '—' : k(r.added) })}</title></circle>)}</g>
        <g fill="var(--ok)">{paid.map(r => <circle key={r.step} cx={x(r.late)} cy={y(r.added)} r="3"><title>{tr('timecost.dc_tip', { step: r.step, late: r.late, ld: r.ld == null ? '—' : k(r.ld), added: k(r.added) })}</title></circle>)}</g>
        <text x={X0 + 6} y={30} fontSize={fz(10)} fill="var(--bad)" fontWeight="600">{tr('timecost.dc_ld')}</text>
        <text x={X0 + 6} y={30 + fz(12)} fontSize={fz(10)} fill="var(--ok-ink)" fontWeight="600">{tr('timecost.dc_crash')}</text>
        {grid.map((l, i) => (i % every === 0 ? <text key={l} x={x(l)} y={222} fontSize={fz(9)} fill="var(--dim)" textAnchor="middle">{l}</text> : null))}
        <text x={830} y={244} fontSize={fz(9)} fill="var(--dim)" textAnchor="end">{tr('timecost.dc_x')}</text>
      </svg>
    </div>);
}
function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

Crash.caption = (ctx: Record<string, any>): ReactElement => <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.dd_remaining_work_only_costs_in_k_cpm', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate, v2: ctx.isDemo ? ' (demo)' : '' })}</span>;
