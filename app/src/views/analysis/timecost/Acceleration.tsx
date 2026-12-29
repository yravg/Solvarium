import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { accelPlan, planCuts, accelSummary, patchXER, ACCEL_PCT, ACCEL_STEPS, accelPlanRecord, saveAccelPlan, acceptAccelPlan, accelEdits, accelCandidates, candidateCaps, editorCuts, seedPicks, rulePicks, snapPicks, stepSizes, accelSequence, changeLog, withRowOptions, noteLine, leastCostCuts, priceCuts, accXerName, PLACEHOLDER_WD, targetedOptimize, goalRows, accelGroups } from '../../../analysis/timecost/accel.ts';
import type { AccelCandidateRow, AccelExcludedRow, AccelPick, AccelSequenceStep, PatchXerLogRow, TargetedOptimizeResult } from '../../../analysis/timecost/accel.ts';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { k, baseOf, saveSetup, idxDate, dateIdx, isoDate } from '../../../analysis/timecost/model.ts';
import { appStore } from '../../../projects/appStore.ts';
import { createLessons } from '../../../agent/brain.js';
import { decodeXERBytes, projectToXER } from '../../../io/xer.js';
import { solveCPM, advanceWork } from '../../../engine/engine.js';
import './toStrings.ts';
import { SetInSetup } from './SetupMoney.tsx';
import { tr } from '../../../i18n/index.js';
import { downloadFile } from '../../../util/download.ts';
import { Select, Input, Table, Th, Tabs, StatusPill } from '../../../design/ui';
import './timecost.css';
import { keyActivate } from '../../../util/keyActivate.ts';

interface RowOverride {
  measure?: string;
  days?: string;
  cost?: string;
  mode?: string;
  risk?: string;
  [key: string]: string | undefined;
}

export interface AccelerationProps {
  ctx: Record<string, any>;
  C: Record<string, any>;
  full?: boolean;
}

// Acceleration box under the step log (F44 · US-CX01): an acceleration plan over the activities whose duration drives the
// indirect end milestone (priced, no ALAP or hard constraint; the user can add any activity back), ≤ 20% of each remaining
// duration or the measure's limit, never completed work; days saved vs the contract variance, price vs LD avoided, and the
// write-back of the plan into a new <source>_ACC01.xer with one note per changed activity.
// full = the Candidates screen (AccelCandidates.dc.html): step selector, per-row measure / days / cost, sequence, step options,
// change-log preview and export. Row edits are what-ifs on the crash side-table until saved to Project setup.
const sgn = (v: number): string => (v > 0 ? '+' : '') + v;
const MEASURES = ['Add crew', 'Overtime', 'Shift work', 'Resequence', 'Other'];
const NA: CSSProperties = { background: 'var(--card-2)', color: 'var(--muted)' };

const download = (name: string, text: string): void => { downloadFile(name, text, 'text/plain', { stamp: false }); }; // util/download.ts (CODE-17)

// one-word verdict beside the days line: green recovered, amber still late, red no gain; no-contract shows the setup link instead
function AccelState({ s }: { s: { state?: string; net?: number | null } }): ReactElement | null {
  if (s.state === 'recovered') return <StatusPill tone="ok" testid="tc-accel-state">{tr('timecost.accel_recovered')}</StatusPill>;
  if (s.state === 'amber') return <StatusPill tone="warn" testid="tc-accel-state">{tr('timecost.accel_still_late', { n: -(s.net ?? 0) })}</StatusPill>;
  if (s.state === 'no-gain') return <StatusPill tone="bad" testid="tc-accel-state">{tr('timecost.accel_no_gain')}</StatusPill>;
  return null;
}

function Tgl({ on, onClick, label, testid }: { on: boolean; onClick: () => void; label: string; testid: string }): ReactElement {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} data-testid={testid} onClick={onClick} style={{ position: 'relative', flex: 'none', width: 34, height: 20, borderRadius: 99, border: 0, padding: 0, cursor: 'pointer', background: on ? 'var(--accent)' : 'var(--muted)' }}><span style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: '50%', background: 'var(--surface)' }} /></button>;
}

export default function Acceleration({ ctx, C, full }: AccelerationProps): ReactElement {
  const { mo, cur } = C;
  const file = useRef<HTMLInputElement | null>(null);
  const [msg, setMsg] = useState('');
  // T-42-02 · cut editor: driving-path rows (priced, unconstrained) plus what the user added back; ticked and cut by hand.
  // Starts from the crash cuts, the 20% rule or the least-cost sequence, until edited.
  const [thr, setThr] = useState(String(PLACEHOLDER_WD));
  const [picks, setPicks] = useState<Record<string, AccelPick> | null>(null);
  const [start, setStart] = useState<{ kind: 'rule' | 'least'; cuts?: Record<string, number> } | null>(null);
  const [include, setInclude] = useState<string[]>([]);
  const [addId, setAddId] = useState('');
  const [log, setLog] = useState<PatchXerLogRow[] | null>(null);
  const [step, setStep] = useState('1');
  const [ovr, setOvr] = useState<Record<string, RowOverride>>({}); // row edits of the crash side-table: { act: { measure, days, cost, mode, risk } } as typed
  const [sel, setSel] = useState<string | null>(null);
  const [chk, setChk] = useState<{ ok: boolean; n: number } | null>(null);
  const [side, setSide] = useState('seq'); // Candidates, right column: sequence, change log or export
  const [goalKind, setGoalKind] = useState('finish');
  const [mileId, setMileId] = useState('');
  const [tgtMode, setTgtMode] = useState('days');
  const [daysEarlier, setDaysEarlier] = useState('5');
  const [tgtDateStr, setTgtDateStr] = useState('');
  const [capPct, setCapPct] = useState<Record<string, string>>({});
  const [toPhase, setToPhase] = useState<'loading' | 'done' | 'error' | null>(null);
  const [toErr, setToErr] = useState('');
  const [toResult, setToResult] = useState<TargetedOptimizeResult | null>(null);
  const [toOpen, setToOpen] = useState(false);
  const cutsKey = JSON.stringify(cur.cuts || {});
  useEffect(() => { setPicks(null); setStart(null); }, [cutsKey]);
  useEffect(() => { setInclude([]); setLog(null); setOvr({}); setChk(null); setToOpen(false); }, [mo.project]);
  const thrN = thr.trim() === '' ? NaN : Number(thr), thrOk = isFinite(thrN) && thrN >= 0;
  const cpm0 = useMemo(() => solveCPM(mo.project), [mo.project]);
  const inputs = useMemo(() => (Object.keys(ovr).length ? withRowOptions(mo.inputs, ovr) : mo.inputs), [mo.inputs, ovr]);
  const model = useMemo(() => (inputs === mo.inputs ? C.model : crashModel(mo.project, inputs, { normalDirect: mo.price ? mo.price.direct : null, coverage: mo.price ? mo.price.coverage.state : 'none' })), [inputs, mo, C.model]);
  const res = useMemo(() => accelCandidates(mo.project, cpm0, { endId: model.endId, priced: mo.price, inputs, include, placeholderWd: thrOk ? thrN : PLACEHOLDER_WD }), [mo.project, mo.price, inputs, cpm0, model, include, thrOk, thrN]);
  const cands: AccelCandidateRow[] = res.rows, caps = useMemo(() => candidateCaps(cands), [cands]);
  const so = { step, options: model.options };
  const eff: Record<string, AccelPick> = picks || snapPicks(cands, start ? (start.kind === 'rule' ? rulePicks(cands, so) : seedPicks(cands, start.cuts || {})) : seedPicks(cands, cur.cuts), so);
  const ed = editorCuts(cands, eff, so);
  const touched = picks != null || start != null;
  const setPick = (id: string, patch: Partial<AccelPick>): void => setPicks({ ...eff, [id]: { ...eff[id], ...patch } });
  const addBack = (id: string): void => { setInclude(v => (v.includes(id) ? v : [...v, id])); setMsg(''); };
  const addTyped = (): void => {
    const id = addId.trim(), a = mo.project.activities.find((x: { id: string; status?: string; kind?: string }) => x.id === id);
    if (!a || a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') { setMsg(tr('timecost.accel_add_unknown', { id })); return; }
    addBack(id); setAddId('');
  };
  const startLeast = (): void => {
    const r = leastCostCuts(model);
    if (!r) { setMsg(tr('timecost.accel_no_least')); return; }
    const known = new Set(cands.map(c => c.id)), miss = Object.keys(r.cuts).filter(id => !known.has(id));
    if (miss.length) setInclude(v => [...new Set([...v, ...miss])]);
    setPicks(null); setStart({ kind: 'least', cuts: r.cuts }); setMsg('');
  };
  const resetStart = (): void => { setPicks(null); setStart(null); };
  useEffect(() => { if (full) startLeast(); }, [cutsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickStep = (s: string): void => {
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
  const PH = placeholder ? <StatusPill tone="warn" testid="tc-accel-placeholder">{tr('timecost.placeholder_rate')}</StatusPill> : null;
  // US-CX01: Write defaults to the ORIGINAL XER of this version (ctx.source.xer, kept by the Projects store / the import) so the
  // copy is a byte-for-byte patch of the file P6 exported; without one it falls back to the picked file or the schedule on screen.
  const storedXer = ctx.source && ctx.source.xer ? ctx.source.xer : null;
  const src = ((storedXer && ctx.source.name) || mo.name + '-' + mo.rev).replace(/[^\w.-]+/g, '_'), xn = accXerName(src);

  const write = (text: string, from: string, source: string): void => {
    const { name, rev } = accXerName(source);
    const pr = priceCuts(model.options, cuts), byId = new Map(cands.map(c => [c.id, c]));
    const notes = Object.fromEntries(Object.keys(cuts).map(id => [id, { measure: ((pr.per[id] || {}).measures || []).join(' / ') || (byId.get(id) || { measure: '' }).measure || tr('timecost.accel_measure_default'), cost: pr.per[id] ? pr.per[id].cost : null }]));
    const out = patchXER(text, cuts, { rev, notes });
    setChk({ ok: out.check.ok, n: out.patched });
    if (!out.check.ok) { setMsg(tr('timecost.self_check_failed', { problems: out.check.problems.join(' · ') })); return; }
    download(name, out.text); setLog(out.log);
    setMsg(tr('timecost.wrote_acc', { name, from, patched: out.patched }));
  };
  const pick = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { write(decodeXERBytes(new Uint8Array(await f.arrayBuffer())), 'the picked XER', f.name); } catch (err) { setMsg(tr('timecost.not_written', { message: err instanceof Error ? err.message : String(err) })); }
  };
  const fromSchedule = (): void => write(projectToXER(mo.project, solveCPM(mo.project), { start: mo.day0 }), 'the schedule on screen', src);
  const fromStored = (): void => write(storedXer, tr('timecost.src_stored_xer'), src);
  const writeDefault = (): void => { storedXer ? fromStored() : file.current && file.current.click(); }; // header Write: the stored original, else pick a file
  const exportDefault = (): void => (storedXer ? fromStored() : fromSchedule()); // the Export button
  // T-42-10 · Accept: save the plan on the open store version, then a new version with only the cut durations changed
  // ponytail: accepts against the saved version, not unsaved edits on screen; save a version first if they matter
  const accept = async (): Promise<void> => {
    try {
      const st = appStore(ctx.E), ss = st.session();
      if (!ss) { setMsg(tr('timecost.accept_needs_saved_version')); return; }
      const pr = (await st.projects()).find((x: { id: string; code?: string }) => x.id === ss.project_id);
      const plan = saveAccelPlan(st, ss.cutoff_id, accelPlanRecord({ name: tr('timecost.accel_plan_name', { rev: mo.rev }), rows, summary: s, placeholder }));
      const c = await acceptAccelPlan(st, ss.cutoff_id, plan, { feed: ctx.pushUpdate, lessons: createLessons(localStorage), projectCode: pr ? pr.code : '' });
      setMsg(tr('timecost.accepted_as_version', { label: c.label }));
    } catch (err) { setMsg(tr('timecost.not_accepted', { message: err instanceof Error ? err.message : String(err) })); }
  };

  // T-51-11 · Choose: hand the plan to the agent as a pending proposal card (Accept / Reject there)
  const choose = (): void => {
    const edits = accelEdits(mo.project, rows);
    const summary = tr('timecost.accel_proposal', { n: edits.length, saved: s.saved });
    setMsg(ctx.proposeEdits && ctx.proposeEdits({ summary, edits, kind: 'set_duration', scenarioName: tr('timecost.accel_plan_name', { rev: mo.rev }) }) ? tr('timecost.accel_proposal_sent') : tr('timecost.accel_proposal_unavailable'));
  };

  // ---- Candidates screen: row inputs on the crash side-table, sequence, step options
  const optOf = (id: string): Record<string, any> | null => (inputs.crashOptions || []).find((o: { act: string }) => o.act === id) || null;
  const baseOfRow = (c: AccelCandidateRow): { measure: string; days: string; cost: string; mode: string; risk: string } => {
    const o = optOf(c.id), sl = inputs.activities && inputs.activities[c.id] && inputs.activities[c.id].slope;
    if (o) return { measure: o.measure || '', days: o.daysSaved == null ? '' : String(o.daysSaved), cost: o.totalCost == null ? '' : String(o.totalCost), mode: o.mode === 'STEP' ? 'STEP' : 'LINEAR', risk: o.risk || '' };
    return { measure: '', days: String(c.cap), cost: sl > 0 ? String(Math.round(sl * c.cap * 1e6) / 1e6) : '', mode: 'LINEAR', risk: '' };
  };
  const val = (c: AccelCandidateRow, f: 'measure' | 'days' | 'cost' | 'mode' | 'risk'): string => (ovr[c.id] && f in ovr[c.id] ? (ovr[c.id][f] ?? '') : baseOfRow(c)[f]);
  const editRow = (c: AccelCandidateRow, patch: RowOverride): void => setOvr(v => ({ ...v, [c.id]: { ...(v[c.id] || baseOfRow(c)), ...patch } }));
  const rowBad = (c: AccelCandidateRow): { days?: boolean; cost?: boolean } => {
    if (!ovr[c.id]) return {};
    const d = Number(ovr[c.id].days), n = ovr[c.id].cost === '' ? NaN : Number(ovr[c.id].cost);
    return { days: !(Number.isInteger(d) && d > 0 && d <= c.rem - 1), cost: !(n >= 0) };
  };
  const editedBad = cands.some(c => { const b = rowBad(c); return !!(b.days || b.cost); });
  const saveRows = (): void => {
    if (editedBad) { ctx.toast && ctx.toast(tr('timecost.opt_invalid')); return; }
    try { saveSetup(baseOf(ctx), { ...inputs, demo: false }, { role: 'Planner', note: 'Crash options edited on Candidates' }); } catch (e: any) { ctx.toast && ctx.toast(e && e.code === 'library_required' ? tr('timecost.library_required') : (e instanceof Error ? e.message : String(e))); return; }
    ctx.toast && ctx.toast(tr('timecost.opt_saved'));
  };
  const tgtDate = main && (main.ldDate || main.contractDate), tgtIdx = tgtDate ? dateIdx(mo.day0, tgtDate) : null, target = tgtIdx != null ? tgtIdx + 1 : null;
  const cal = mo.project.calendars[mo.project.defaultCal];
  const toMiles: Array<{ id: string; name: string }> = useMemo(() => mo.project.activities.filter((a: { dur: number; kind?: string }) => !(a.dur > 0) && a.kind !== 'LOE' && a.kind !== 'WBS'), [mo.project]);
  const toKeys: string[] = useMemo(() => [...new Set(Object.values(accelGroups(mo.project).of) as string[])].sort(), [mo.project]);
  const findSet = (): void => {
    setToOpen(false);
    const fail = (message: string): void => { setToPhase('error'); setToErr(message); };
    try {
      if (goalKind === 'milestone' && !toMiles.some(a => a.id === mileId)) throw new Error(tr('timecost.to_pick_milestone'));
      const base = model.measure({}, false);
      if (!base.ok) throw new Error(tr('timecost.to_cpm'));
      const at = goalKind === 'milestone' ? base.res.EF[mileId] : base.end;
      if (at == null) throw new Error(tr('timecost.to_pick_milestone'));
      let goalTarget: number;
      if (tgtMode === 'date') {
        if (!tgtDateStr) throw new Error(tr('timecost.to_date_required'));
        const idx = dateIdx(mo.day0, tgtDateStr);
        if (idx == null) throw new Error(tr('timecost.to_date_required'));
        goalTarget = idx + 1;
        if (!Number.isFinite(goalTarget)) throw new Error(tr('timecost.to_date_required'));
      } else {
        const n = Number(daysEarlier);
        if (!Number.isInteger(n) || n < 1) throw new Error(tr('timecost.to_days_invalid'));
        goalTarget = advanceWork(cal, at, -n);
      }
      const groupCaps: Record<string, number> = {};
      for (const key of toKeys) {
        const v = capPct[key];
        if (v == null || String(v).trim() === '') continue;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(tr('timecost.to_cap_invalid', { group: key }));
        groupCaps[key] = n;
      }
      const endId = goalKind === 'milestone' ? mileId : model.endId;
      const gRows = goalRows(mo.project, cpm0, endId, inputs);
      if (!gRows.length) throw new Error(tr('timecost.to_empty_path'));
      if (gRows.length > 60) throw new Error(tr('timecost.to_too_many', { n: gRows.length }));
      const goal: { kind: 'finish' | 'milestone'; id: string; target: number } = { kind: goalKind === 'milestone' ? 'milestone' : 'finish', id: endId, target: goalTarget };
      const project = mo.project, modelSnap = model, calSnap = cal, stepSnap = step;
      setToErr(''); setToPhase('loading');
      setTimeout(() => {
        try {
          const result = targetedOptimize(modelSnap, project, gRows, { goal, caps: Object.keys(groupCaps).length ? groupCaps : null, step: stepSnap, cal: calSnap });
          setToResult(result); setToPhase('done'); setToOpen(true);
          if (ctx.setAn) ctx.setAn('timecost', { targeted: { cuts: result.cuts, addedCost: result.addedCost, daysGained: result.daysGained, reached: result.reached } }); // F192 Optimize plots it as its own series
        } catch (e) { setToPhase('error'); setToErr(e instanceof Error ? e.message : String(e)); }
      }, 0);
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  };
  const tick = cands.filter(c => eff[c.id] && eff[c.id].on && c.cap > 0), tickKey = tick.map(c => c.id + ':' + c.cap).join();
  // ponytail: a step re-runs the crash model per ticked row, so the panel stays off above 30 ticked rows
  const seq = useMemo(() => (full && tick.length && tick.length <= 30 ? accelSequence(model, tick, { step, target, cal }) : null), [full, model, tickKey, step, target]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockedIds = new Set<string>(seq ? seq.locked.map((x: { id: string }) => x.id) : []), usedIds = new Set<string>(seq ? seq.steps.map((x: { id: string }) => x.id) : []);
  const selId: string = cands.some(c => c.id === sel) ? sel! : (seq && seq.steps[0] ? seq.steps[0].id : ((tick[0] || cands[0] || { id: '' }).id));
  const selRow = cands.find(c => c.id === selId);
  const sizes: number[] = selRow ? stepSizes(model.options[selId], selRow.cap, step) : [];
  const optRows = sizes.map(n => { const pr = priceCuts(model.options, { [selId]: n }).per[selId] || {}, m = model.measure({ ...cuts, [selId]: n }, false); return { n, measure: (pr.measures || []).join(' / '), cost: pr.cost ?? null, wd: m.ok ? m.wd : null }; });
  const byId = new Map(cands.map(c => [c.id, c]));
  const clRows = changeLog(rows, model.options, byId), locks: AccelExcludedRow[] = (res.excluded as AccelExcludedRow[]).filter(x => x.why === 'constraint');
  const fin = (r: { end: number }): string => idxDate(mo.day0, r.end, { finish: true, time: false });
  const flagged = cands.filter(c => c.flag);

  const lines = <>
    <div className="mono" data-testid="tc-accel-rows">{rows.map((r: { id: string; take: number; cap: number; why?: string }) => <span key={r.id} style={{ marginRight: 10, color: r.why ? 'var(--bad-ink)' : undefined }}>{r.id} −{r.take}/{r.cap} wd{r.why ? ' (' + r.why + ')' : ''}</span>)}</div>
    <div className="mono" data-testid="tc-accel-days">{tr('timecost.saves')}{' '}<b>{s.saved} wd</b>{' '}{tr('timecost.variance_to_contract')}{' '}{s.variance == null ? <SetInSetup ctx={ctx as any} field="contract" label={tr('timecost.contract_date')} /> : sgn(s.variance) + ' wd'}{s.net != null && <>{' '}{tr('timecost.net')}{' '}<b style={{ color: s.net >= 0 ? 'var(--ok-ink)' : 'var(--warn-ink)' }}>{sgn(s.net)} wd</b></>}{' '}<AccelState s={s} /></div>
    <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="tc-accel-money">{tr('timecost.price')}{' '}<b>{k(s.price)}</b>{' '}{tr('timecost.vs_ld_avoided')}{' '}<b>{money.ldRate == null ? <SetInSetup ctx={ctx as any} field="ldRate" label={tr('timecost.ld_rate')} /> : k(s.ldAvoided)}</b>
      {s.ldAvoided != null && s.price != null && <span style={{ color: s.ldAvoided >= s.price ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{s.ldAvoided >= s.price ? tr('timecost.pays_for_itself') : tr('timecost.costs_more_than_it_avoids')}</span>}{PH}
    </div>
    {rows.some((r: { why?: string }) => r.why) && <div className="cap" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.capped_cuts_are_written_at_the_cap_days')}</div>}
  </>;
  const actions = (extra?: ReactNode): ReactElement => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
      {extra}
      <button className="btn ghost sm" type="button" disabled={blocked} title={blocked ? tr('timecost.gate_empty') : undefined} onClick={fromSchedule}>{tr('timecost.from_schedule_on_screen')}</button>
      <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo} title={ctx.isDemo ? tr('timecost.demo_read_only') : blocked ? tr('timecost.gate_empty') : undefined} onClick={accept} data-testid="tc-accel-accept">{tr('timecost.accept_plan')}</button>
      <button className="btn ghost sm" type="button" disabled={blocked || !!ctx.isDemo || !ctx.proposeEdits} onClick={choose} data-testid="tc-accel-choose" title={blocked ? tr('timecost.gate_empty') : ctx.isDemo ? tr('timecost.demo_read_only') : ctx.proposeEdits ? undefined : tr('timecost.accel_proposal_unavailable')}>{tr('timecost.accel_choose')}</button>
    </div>);
  const tail = <>
    <input ref={file} type="file" accept=".xer" style={{ display: 'none' }} onChange={pick} />
    {msg && <div className="tc-note">{msg}</div>}
  </>;
  const summary = (
    <>
      {!rows.length ? <div className="cap">{tr('timecost.apply_crash_steps_or_manual_cuts_to')}</div> : <>{lines}{actions()}</>}
      {tail}
      {log && log.length > 0 && <div data-testid="tc-accel-log" style={{ marginTop: 3 }}>
        <span className="lbl">{tr('timecost.accel_log_title')}</span>
        {log.map(r => <div key={r.id} className="tc-note">{r.id} {r.oldRem} → {r.newRem} wd · {r.measure || tr('timecost.accel_measure_default')} · {r.cost == null ? tr('timecost.accel_not_priced') : k(r.cost)}</div>)}
      </div>}
    </>
  );
  if (!full) return (
    <div className="tc-accel" data-testid="tc-accel">
      <div className="tc-accel-text"><span className="lbl">{tr('timecost.acceleration_crash', { ACCEL_PCT })}</span>{summary}</div>
      <button className="btn ghost sm" type="button" onClick={() => ctx.go('timecost', 'candidates')} data-testid="tc-accel-open">{tr('timecost.accel_open_candidates')}</button>
      <button className="btn sm" type="button" disabled={blocked} onClick={writeDefault} title={storedXer ? tr('timecost.write_stored_title') : tr('timecost.write_pick_title')} data-testid="tc-accel-write">{tr('timecost.accel_write')}</button>
    </div>);

  const included = cands, noCost: AccelExcludedRow[] = (res.excluded as AccelExcludedRow[]).filter(x => x.why === 'no_cost');
  const leastOn = !!start && start.kind === 'least' && !picks;
  const reason = (c: AccelCandidateRow): ReactElement => {
    const pk = eff[c.id];
    return <span className="tc-reason">
      {c.flag && <span className="res warn" data-testid="tc-cut-flag" title={tr('timecost.accel_flag_tip', { n: thr })}>{tr('timecost.cand_over', { n: thr })}</span>}
      {c.added && <span className="res pass" data-testid="tc-cut-added">{tr('timecost.accel_added_' + c.addedWhy)}</span>}
      {lockedIds.has(c.id) && <span className="res" style={NA}>{tr('timecost.cand_lock')}</span>}
      {seq && seq.stop === 'target' && pk && pk.on && !usedIds.has(c.id) && !lockedIds.has(c.id) && <span className="res" style={NA}>{tr('timecost.cand_not_needed')}</span>}
      {!c.flag && !c.added && !lockedIds.has(c.id) && !(seq && seq.stop === 'target' && pk && pk.on && !usedIds.has(c.id)) && <span className="cap">{tr('timecost.cand_ok')}</span>}
    </span>;
  };
  const dash = <td className="num">—</td>;
  const secRow = (lbl: string, cap: string): ReactElement => <tr className="tc-sec"><td colSpan={11}><b>{tr(lbl)}</b>{tr(cap)}</td></tr>;
  const outRow = (x: AccelExcludedRow, why: string, flag: ReactNode): ReactElement => (
    <tr key={x.id} className="tc-out" data-testid="tc-cut-excluded-row">
      <td><input type="checkbox" disabled aria-label={x.id} /></td><td>{x.id}</td><td title={x.name}>{x.name}</td>{dash}<td className="num">{x.rem}</td>{dash}<td>{tr(why)}</td>{dash}{dash}{dash}
      <td>{flag}</td>
    </tr>);
  return (
    <div className="tc-cand" data-testid="tc-accel">
      <section data-testid="tc-to" style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 12px', borderBottom: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <b>{tr('timecost.to_title')}</b>
          <span>
            <span className="cap" style={{ maxWidth: 'none' }}>{tr('timecost.to_goal')}</span>
            {toMiles.length === 0 ? <b data-testid="tc-to-goal">{tr('timecost.to_finish')}</b> : (
              <Select value={goalKind} aria-label={tr('timecost.to_goal')} data-testid="tc-to-goal" onChange={(e: ChangeEvent<HTMLSelectElement>) => { const v = e.target.value; setGoalKind(v); if (v === 'milestone' && !mileId && toMiles[0]) setMileId(toMiles[0].id); }}>
                <option value="finish">{tr('timecost.to_finish')}</option>
                <option value="milestone">{tr('timecost.to_milestone')}</option>
              </Select>)}
            {toMiles.length > 0 && goalKind === 'milestone' && (
              <Select value={mileId} aria-label={tr('timecost.to_milestone')} data-testid="tc-to-milestone" onChange={(e: ChangeEvent<HTMLSelectElement>) => setMileId(e.target.value)}>
                <option value="">{tr('timecost.to_pick_milestone')}</option>
                {toMiles.map(a => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}
              </Select>)}
          </span>
          <span>
            <span className="cap" style={{ maxWidth: 'none' }}>{tr('timecost.to_target')}</span>
            <div className="seg">
              <button type="button" className={'pill' + (tgtMode === 'days' ? ' on' : '')} onClick={() => setTgtMode('days')}>{tr('timecost.to_days')}</button>
              <button type="button" className={'pill' + (tgtMode === 'date' ? ' on' : '')} onClick={() => setTgtMode('date')}>{tr('timecost.to_date')}</button>
            </div>
            {tgtMode === 'date'
              ? <Input type="date" className="tc-text" value={tgtDateStr} onChange={(e: ChangeEvent<HTMLInputElement>) => setTgtDateStr(e.target.value)} aria-label={tr('timecost.to_date')} data-testid="tc-to-date" />
              : <Input inputMode="numeric" value={daysEarlier} onChange={(e: ChangeEvent<HTMLInputElement>) => setDaysEarlier(e.target.value)} aria-label={tr('timecost.to_days')} data-testid="tc-to-days" />}
          </span>
          <button className="btn sm" type="button" data-testid="tc-to-run" disabled={toPhase === 'loading'} onClick={findSet}>{toPhase === 'loading' ? tr('timecost.to_running') : tr('timecost.to_run')}</button>
          {toPhase === 'loading' && <span data-testid="tc-to-loading">{tr('timecost.to_running')}</span>}
        </div>
        {toMiles.length === 0 && <span className="cap" data-testid="tc-to-no-milestones" style={{ maxWidth: 'none' }}>{tr('timecost.to_no_milestones')}</span>}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span className="cap" style={{ maxWidth: 'none' }}>{tr('timecost.to_caps')}</span>
          {toKeys.length === 0 ? <span data-testid="tc-to-caps-none">{tr('timecost.to_caps_none')}</span> : (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 88, overflow: 'auto' }}>
              {toKeys.map(key => (
                <label key={key} className="cap" style={{ maxWidth: 'none' }}>{key}
                  <Input inputMode="decimal" value={capPct[key] ?? ''} aria-label={key} data-testid="tc-to-cap" onChange={(e: ChangeEvent<HTMLInputElement>) => setCapPct(v => ({ ...v, [key]: e.target.value }))} />
                </label>))}
            </span>)}
          <span className="cap" style={{ maxWidth: 'none' }}>{tr('timecost.to_caps_hint')}</span>
        </div>
        {toPhase === 'error' && toErr && <div data-testid="tc-to-error" style={{ color: 'var(--bad-ink)' }}>{toErr}</div>}
      </section>
      {toOpen && toResult && (
        <div className="tc-to-layer">
          <div className="tc-to-scrim" data-testid="tc-to-scrim" onClick={() => setToOpen(false)} />
          <div className="panel tc-to-dialog" role="dialog" aria-modal="true" aria-label={tr('timecost.to_result')} data-testid="tc-to-result" onKeyDown={e => { if (e.key === 'Escape') setToOpen(false); }}
            style={{ width: 460, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 48px)', overflow: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="tc-box-row"><b>{tr('timecost.to_result')}</b><StatusPill tone={toResult.reached ? 'ok' : 'warn'} testid="tc-to-status">{toResult.reached ? tr('timecost.to_reached') : tr('timecost.to_not_reached')}</StatusPill></div>
            <div data-testid="tc-to-gain">{tr('timecost.to_days_gained')}: <b>{toResult.daysGained}</b></div>
            <div data-testid="tc-to-cost">{toResult.note ? tr('timecost.to_no_cost') : <>{tr('timecost.to_added_cost')}: <b>{k(toResult.addedCost)}</b></>}</div>
            <Table label={tr('timecost.to_set')}>
              <thead><tr><Th>{tr('timecost.to_col_id')}</Th><Th>{tr('timecost.to_col_name')}</Th><Th num>{tr('timecost.to_col_cut')}</Th><Th num>{tr('timecost.to_col_cost')}</Th></tr></thead>
              <tbody>
                {toResult.activities.map(a => <tr key={a.id} data-testid="tc-to-row"><td>{a.id}</td><td>{a.name}</td><td className="num">{a.cut}</td><td className="num">{a.cost == null ? '—' : k(a.cost)}</td></tr>)}
                {!toResult.activities.length && <tr><td colSpan={4} className="cap">{tr('timecost.to_none_cut')}</td></tr>}
              </tbody>
            </Table>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn sm" autoFocus data-testid="tc-to-close" onClick={() => setToOpen(false)}>{tr('timecost.to_close')}</button></div>
          </div>
        </div>)}
      <div className="tc-bar" data-testid="tc-cut-editor">
        <span>
          <Tgl on={leastOn} testid="tc-cut-least" label={tr('timecost.accel_start_least')} onClick={() => (leastOn ? resetStart() : startLeast())} />
          <b>{tr('timecost.accel_start_least')}</b>
        </span>
        <span className="cap">{tr('timecost.cand_least_cap')}</span>
        <i className="tc-vr" />
        <label className="cap" style={{ maxWidth: 'none' }}>{tr('timecost.accel_flag_above')}
          <Input type="number" min="0" step="1" value={thr} invalid={!thrOk} onChange={(e: ChangeEvent<HTMLInputElement>) => setThr(e.target.value)} data-testid="tc-cut-threshold" />
          {tr('timecost.cand_flag_unit')}</label>
        <i className="tc-vr" />
        <span><span className="cap">{tr('timecost.cand_step')}</span>
          <div className="seg" data-testid="tc-cut-step">{ACCEL_STEPS.map(x => <button key={x} type="button" className={'pill' + (step === x ? ' on' : '')} data-testid={'tc-step-' + x} onClick={() => pickStep(x)}>{tr('timecost.cand_step_' + x)}</button>)}</div></span>
        <i className="tc-sp" />
        <button className="btn ghost sm" type="button" onClick={() => { setPicks(null); setStart({ kind: 'rule' }); }} data-testid="tc-cut-rule">{tr('timecost.accel_start_rule', { pct: ACCEL_PCT })}</button>
        {touched && <button className="btn ghost sm" type="button" onClick={resetStart} data-testid="tc-cut-reset">{tr('timecost.use_crash_cuts')}</button>}
      </div>
      {!thrOk && <div className="tc-pad" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.threshold_invalid')}</div>}
      <div className="tc-cand-body">
        <section className="panel tc-pane" aria-label={tr('timecost.cand_title')} data-testid="tc-cut-panel">
          <div className="ph"><span className="lbl">{tr('timecost.cand_title')}</span><span className="cap">{tr('timecost.cand_sub', { end: model.endId })}</span></div>
          <div className="tc-pills">
            <StatusPill tone="ok" testid="tc-cut-count">{tr('timecost.cand_n_selected', { n: tick.length })}</StatusPill>
            <StatusPill>{tr('timecost.cand_n_rule', { n: locks.length })}</StatusPill>
            <StatusPill>{tr('timecost.cand_n_nocost', { n: noCost.length })}</StatusPill>
            {placeholder && <StatusPill tone="warn">{tr('timecost.demo_value')}</StatusPill>}
            <StatusPill>{tr('timecost.cand_driving_only')}</StatusPill>
          </div>
          <div className="tc-scroll">
            <Table label={tr('timecost.cand_title')} className="tc-x tc-rows">
              <colgroup><col style={{ width: 24 }} /><col style={{ width: 54 }} /><col /><col style={{ width: 56 }} /><col style={{ width: 36 }} /><col style={{ width: 54 }} /><col style={{ width: 116 }} /><col style={{ width: 72 }} /><col style={{ width: 58 }} /><col style={{ width: 46 }} /><col style={{ width: 146 }} /></colgroup>
              <thead><tr><Th /><Th>{tr('timecost.cand_col_id')}</Th><Th>{tr('timecost.activity')}</Th><Th num>{tr('timecost.cand_col_onpath')}</Th><Th num>{tr('timecost.rem')}</Th><Th>{tr('timecost.cand_col_cut')}</Th><Th>{tr('timecost.cand_col_measure')}</Th><Th>{tr('timecost.cand_col_days')}</Th><Th>{tr('timecost.cand_col_cost')}</Th><Th num>{tr('timecost.slope')}</Th><Th>{tr('timecost.cand_col_reason')}</Th></tr></thead>
              <tbody>
                {secRow('timecost.cand_sec_included', 'timecost.cand_sec_included_cap')}
                {!included.length && <tr><td colSpan={11} className="cap" data-testid="tc-cut-none">{tr('timecost.accel_no_rows')}</td></tr>}
                {included.map(c => {
                  const pk = eff[c.id] || { on: false, cut: '' }, err = ed.errors[c.id], bad = rowBad(c), e = ovr[c.id] || {}, cost = Number(val(c, 'cost')), days = Number(val(c, 'days'));
                  const measures = [...new Set([...MEASURES, ...(inputs.crashOptions || []).map((o: { measure?: string }) => o.measure).filter(Boolean)])] as string[], mv = val(c, 'measure');
                  return (
                    // taste-ignore U02 a button would nest the cut inputs already in this row
                    <tr key={c.id} role="button" className={c.id === selId ? 'on' : undefined} data-testid="tc-cut-row" onClick={() => setSel(c.id)} tabIndex={0} onKeyDown={keyActivate(() => setSel(c.id))} aria-current={c.id === selId ? 'true' : undefined}>
                      <td><input type="checkbox" checked={!!pk.on} disabled={!c.cap} onClick={ev => ev.stopPropagation()} onChange={ev => setPick(c.id, { on: ev.target.checked, cut: ev.target.checked && pk.cut === '' ? String(c.cap) : pk.cut })} aria-label={c.id} /></td>
                      <td><b>{c.id}</b></td><td title={c.measure ? c.name + ' · ' + c.measure : c.name}>{c.name}</td>
                      <td className="num">{c.added && c.addedWhy === 'off_path' ? '—' : c.rem}</td><td className="num">{c.rem}</td>
                      <td><Input inputMode="numeric" value={pk.cut} invalid={!!err} disabled={!pk.on || !c.cap} placeholder={c.cap ? '≤ ' + c.cap : '—'} onClick={(ev: React.MouseEvent) => ev.stopPropagation()} onChange={(ev: ChangeEvent<HTMLInputElement>) => setPick(c.id, { cut: ev.target.value })} aria-label={tr('timecost.cut_max', { pct: ACCEL_PCT }) + ' ' + c.id} /></td>
                      <td><Select value={mv} className={e.measure ? 'hot' : undefined} onClick={(ev: React.MouseEvent) => ev.stopPropagation()} onChange={(ev: ChangeEvent<HTMLSelectElement>) => editRow(c, { measure: ev.target.value })} aria-label={tr('timecost.cand_col_measure') + ' ' + c.id} data-testid={'tc-row-measure-' + c.id}>
                        <option value="">—</option>{mv && !measures.includes(mv) && <option value={mv}>{mv}</option>}{measures.map(m => <option key={m} value={m}>{m}</option>)}</Select></td>
                      <td><Input inputMode="numeric" className={'days' in e ? 'hot' : undefined} invalid={!!bad.days} value={val(c, 'days')} onClick={(ev: React.MouseEvent) => ev.stopPropagation()} onChange={(ev: ChangeEvent<HTMLInputElement>) => editRow(c, { days: ev.target.value })} aria-label={tr('timecost.cand_col_days') + ' ' + c.id} data-testid={'tc-row-days-' + c.id} /></td>
                      <td><Input inputMode="decimal" className={'cost' in e ? 'hot' : undefined} invalid={!!bad.cost} value={val(c, 'cost')} onClick={(ev: React.MouseEvent) => ev.stopPropagation()} onChange={(ev: ChangeEvent<HTMLInputElement>) => editRow(c, { cost: ev.target.value })} aria-label={tr('timecost.cand_col_cost') + ' ' + c.id} data-testid={'tc-row-cost-' + c.id} /></td>
                      <td className="num">{cost >= 0 && days > 0 && val(c, 'cost') !== '' ? (cost / days).toFixed(1) : '—'}</td>
                      <td>{reason(c)}</td>
                    </tr>);
                })}
              </tbody>
              <tbody data-testid="tc-cut-excluded">
                {locks.length > 0 && secRow('timecost.cand_sec_rule', 'timecost.cand_sec_rule_cap')}
                {locks.map(x => outRow(x, 'timecost.cand_not_costed', <span className="res" style={NA}>{tr('timecost.accel_why_constraint')}</span>))}
                {noCost.length > 0 && secRow('timecost.cand_sec_nocost', 'timecost.cand_sec_nocost_cap')}
                {noCost.map(x => outRow(x, 'timecost.accel_why_no_cost', <span className="tc-reason"><span className="res" style={NA}>{tr('timecost.cand_no_cost')}</span>
                  <button className="btn sm" type="button" style={{ height: 20, padding: '0 8px', fontSize: 11 }} onClick={() => addBack(x.id)}>{tr('timecost.accel_add_back')}</button></span>))}
              </tbody>
            </Table>
            {Object.entries(ed.errors).map(([id, er]) => { const c = cands.find(x => x.id === id); return <div key={id} className="tc-pad" data-testid="tc-cut-error" style={{ color: 'var(--bad-ink)' }}>{tr('timecost.cut_err_' + er, { id, cap: c?.cap, rem: c?.rem, pct: ACCEL_PCT, sizes: stepSizes(model.options[id], c?.cap || 0, step).join(', ') || '—' })}</div>; })}
            <div className="tc-add">
              <Input className="tc-text" value={addId} onChange={(e: ChangeEvent<HTMLInputElement>) => setAddId(e.target.value)} onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter') addTyped(); }} placeholder={tr('timecost.accel_add_id')} aria-label={tr('timecost.accel_add_id')} data-testid="tc-cut-add-id" />
              <button className="btn sm" type="button" onClick={addTyped} data-testid="tc-cut-add">{tr('timecost.accel_add')}</button>
              {locks.length > 0 && <span className="tc-card-note" style={{ background: 'var(--ok-soft)', color: 'var(--ok-ink)' }}>{tr('timecost.cand_note_lock', { ids: locks.map(x => x.id).join(', ') })}</span>}
              {flagged.length > 0 && <span className="tc-card-note" style={{ background: 'var(--warn-soft)', color: 'var(--warn-ink)' }}>{tr('timecost.cand_note_flag', { id: flagged.map(x => x.id).join(', '), rem: flagged[0].rem, n: thr })}</span>}
            </div>
          </div>
        </section>
        <aside className="tc-side" aria-label={tr('ws.sched.cand_side')}>
          <Tabs label={tr('ws.sched.cand_side')} value={side} onChange={setSide} items={[
            { value: 'seq', label: tr('timecost.seq_title'), testid: 'tc-side-seq' },
            { value: 'log', label: tr('timecost.clog_title'), testid: 'tc-side-log' },
            { value: 'export', label: tr('timecost.exp_title'), testid: 'tc-side-export' },
          ]} />
          <div className="tc-tabpane" hidden={side !== 'seq'}>
            <div className="panel" data-testid="tc-seq">
              <div className="ph"><span className="cap">{tr('timecost.seq_cap')}</span>
                {seq && seq.steps.length > 0 && <button className="btn sm" type="button" data-testid="tc-seq-use" onClick={() => setPicks(Object.fromEntries(cands.map(c => [c.id, seq.cuts[c.id] ? { on: true, cut: String(seq.cuts[c.id]) } : { on: false, cut: '' }])))}>{tr('timecost.seq_use')}</button>}</div>
              {!seq && <div className="tc-box"><span className="cap" data-testid="tc-seq-empty">{tr('timecost.seq_empty')}</span></div>}
              {seq && seq.steps.length > 0 && <Table label={tr('timecost.seq_title')}>
                <colgroup><col style={{ width: 26 }} /><col /><col style={{ width: 60 }} /><col style={{ width: 56 }} /><col style={{ width: 60 }} /></colgroup>
                <thead><tr><Th>#</Th><Th>{tr('timecost.cand_col_id')}</Th><Th>{tr('timecost.cand_col_cut')}</Th><Th num>{tr('timecost.cand_col_cost')}</Th><Th num>{tr('timecost.opt_col_finish')}</Th></tr></thead>
                <tbody>{seq.steps.map((x: AccelSequenceStep) => <tr key={x.n} data-testid="tc-seq-step"><td>{x.n}</td><td><b>{x.id}</b></td><td>−{x.cut} wd</td><td className="num">{k(x.cost)}</td><td className="num" style={{ color: 'var(--ok-ink)' }}>{x.wd} wd</td></tr>)}</tbody>
              </Table>}
              {seq && <div className="tc-box">
                <div className="tc-box-row" data-testid="tc-seq-stop">
                  <StatusPill tone={seq.stop === 'target' ? 'ok' : 'warn'}>{tr('timecost.seq_stop')}</StatusPill>
                  <span>{seq.stop === 'target' ? tr('timecost.seq_target_met', { date: isoDate(tgtDate), wd: (seq.steps[seq.steps.length - 1] || { wd: normal.wd }).wd }) : seq.stop === 'lock' ? tr('timecost.seq_lock') : target == null ? tr('timecost.seq_no_target') : tr('timecost.seq_exhausted')}</span></div>
                {seq.locked.map((x: { id: string; from: number; to: number }) => (
                  <div key={x.id} className="tc-box-row" data-testid="tc-seq-lock">
                    <b>{x.id}</b><span>{tr('timecost.seq_range', { a: x.from, b: x.to })}</span><span className="res" style={NA}>{tr('timecost.seq_gain0')}</span>
                  </div>))}
                {seq.steps.length > 0 && <span className="cap">{tr('timecost.seq_finish', { a: idxDate(mo.day0, seq.from, { finish: true, time: false }), b: idxDate(mo.day0, seq.to, { finish: true, time: false }) })}</span>}
              </div>}
            </div>
            <div className="panel" data-testid="tc-step-options">
              <div className="ph"><span className="lbl">{tr('timecost.opt_title')}</span><span className="cap">{selRow ? tr('timecost.opt_selected', { id: selId }) : ''}</span></div>
              {selRow && <>
                <Table label={tr('timecost.opt_title')}>
                  <colgroup><col style={{ width: 62 }} /><col /><col style={{ width: 56 }} /><col style={{ width: 60 }} /></colgroup>
                  <thead><tr><Th>{tr('timecost.opt_col_cut')}</Th><Th>{tr('timecost.opt_col_measure')}</Th><Th num>{tr('timecost.opt_col_cost')}</Th><Th num>{tr('timecost.opt_col_finish')}</Th></tr></thead>
                  <tbody>{optRows.map(o => (
                    // taste-ignore U02 a cell button would shrink the full-row option pick
                    <tr key={o.n} role="button" className={(eff[selId] || { on: false, cut: '' }).on && Number((eff[selId] || { on: false, cut: '' }).cut) === o.n ? 'tc-opt on' : 'tc-opt'} data-testid="tc-opt-row" onClick={() => setPick(selId, { on: true, cut: String(o.n) })} tabIndex={0} onKeyDown={keyActivate(() => setPick(selId, { on: true, cut: String(o.n) }))} aria-current={((eff[selId] || { on: false, cut: '' }).on && Number((eff[selId] || { on: false, cut: '' }).cut) === o.n) ? 'true' : undefined}>
                      <td>−{o.n} wd</td><td>{o.measure || '—'}</td><td className="num">{o.cost == null ? '—' : o.cost.toFixed(1)}</td><td className="num">{o.wd == null ? '—' : o.wd + ' wd'}</td>
                    </tr>))}</tbody>
                </Table>
                <div className="tc-box">
                  {!optRows.length && <span className="cap">{tr('timecost.opt_no_size')}</span>}
                  <span className="cap">{selRow.own ? tr('timecost.opt_limit_own', { cap: selRow.cap, rem: selRow.rem }) : tr('timecost.opt_limit', { pct: ACCEL_PCT, rem: selRow.rem, cap: selRow.cap })}</span>
                  <div className="tc-box-row">
                    <span className="cap">{tr('timecost.opt_mode')}</span>
                    <div className="seg">{['LINEAR', 'STEP'].map(m => <button key={m} type="button" className={'pill' + (val(selRow, 'mode') === m ? ' on' : '')} data-testid={'tc-mode-' + m} onClick={() => editRow(selRow, { mode: m })}>{tr(m === 'STEP' ? 'timecost.opt_mode_step' : 'timecost.opt_mode_day')}</button>)}</div>
                    <Input className={'tc-text' + ((ovr[selId] || {}).risk ? ' hot' : '')} value={val(selRow, 'risk')} placeholder={tr('timecost.opt_risk')} aria-label={tr('timecost.opt_risk')} data-testid="tc-row-risk" onChange={(e: ChangeEvent<HTMLInputElement>) => editRow(selRow, { risk: e.target.value })} />
                  </div>
                </div>
              </>}
              {Object.keys(ovr).length > 0 && <div className="tc-box"><div className="tc-box-row" data-testid="tc-opt-edited">
                <span className="cap" style={{ flexGrow: 1 }}>{tr('timecost.opt_edited')}</span>
                <button className="btn sm" type="button" disabled={editedBad} data-testid="tc-opt-save" onClick={saveRows}>{tr('timecost.opt_save')}</button>
                <button className="btn ghost sm" type="button" data-testid="tc-opt-discard" onClick={() => setOvr({})}>{tr('timecost.opt_discard')}</button>
              </div></div>}
            </div>
          </div>
          <div className="tc-tabpane" hidden={side !== 'log'}>
            <div className="panel" data-testid="tc-changelog">
              <div className="ph"><span className="cap">{tr('timecost.clog_cap')}</span></div>
              <Table label={tr('timecost.clog_title')}>
                <colgroup><col style={{ width: 54 }} /><col /><col style={{ width: 92 }} /><col style={{ width: 52 }} /></colgroup>
                <thead><tr><Th>{tr('timecost.cand_col_id')}</Th><Th>{tr('timecost.clog_col_rem')}</Th><Th>{tr('timecost.clog_col_measure')}</Th><Th num>{tr('timecost.cand_col_cost')}</Th></tr></thead>
                <tbody>
                  {clRows.map((r) => <tr key={r.id} data-testid="tc-clog-row"><td>{r.id}</td><td>{r.oldRem} wd → {r.newRem} wd</td><td title={r.measure || ''}>{r.measure || tr('timecost.accel_measure_default')}</td><td className="num">{r.cost == null ? '—' : r.cost.toFixed(1)}</td></tr>)}
                  {locks.slice(0, 2).map(x => <tr key={x.id} className="tc-out"><td>{x.id}</td><td>{tr('timecost.clog_kept')}</td><td>{tr('timecost.clog_lock')}</td><td className="num">—</td></tr>)}
                </tbody>
              </Table>
              <div className="tc-box">
                {!clRows.length && <span className="cap">{tr('timecost.clog_empty')}</span>}
                {clRows.length > 0 && <><span className="lbl">{tr('timecost.clog_note')}</span>
                  <div className="tc-card-note" data-testid="tc-clog-note" style={{ background: 'var(--card)' }}>{noteLine(xn.rev, clRows[0])}</div></>}
                <div className="tc-box-row">
                  <span className="cap">{tr('timecost.clog_finish')}</span><b>{fin(normal)}</b>
                  <span className="cap">{tr('timecost.clog_to')}</span><b style={{ color: s.saved > 0 ? 'var(--ok-ink)' : undefined }}>{fin(now)}</b>
                  <i className="tc-sp" /><span>{s.price == null ? '' : '+' + k(s.price) + ' · '}−{s.saved} wd</span>{placeholder && <StatusPill tone="warn">{tr('timecost.demo_value')}</StatusPill>}
                </div>
                {rows.length > 0 && <div>{lines}</div>}
              </div>
            </div>
          </div>
          <div className="tc-tabpane" hidden={side !== 'export'}>
            <div className="panel" data-testid="tc-export">
              <div className="ph"><span className="cap">{tr('timecost.exp_cap')}</span></div>
              <div className="tc-box">
                <button className="btn primary" type="button" disabled={blocked} onClick={exportDefault} title={storedXer ? tr('timecost.write_stored_title') : undefined} data-testid="tc-accel-export">{tr('timecost.exp_btn', { name: xn.name })}</button>
                <div className="cap">{tr('timecost.exp_help')}</div>
                <div className="tc-box-row" data-testid="tc-export-chips">
                  <span className={'res ' + (chk ? (chk.ok ? 'pass' : 'fail') : '')} style={chk ? undefined : NA}>{chk ? (chk.ok ? tr('timecost.exp_passed', { n: chk.n }) : tr('timecost.exp_failed')) : tr('timecost.exp_pending')}</span>
                  <span className="res pass">{tr('timecost.exp_source')}</span>
                </div>
                {actions(<button className="btn ghost sm" type="button" disabled={blocked} onClick={() => file.current && file.current.click()} data-testid="tc-accel-write">{tr('timecost.exp_from_file')}</button>)}
                {tail}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>);
}
