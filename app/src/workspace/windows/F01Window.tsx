// F01 Activity properties: the 14-page activity dialog on the PropertyDialog shell. Values and validation: workspace/logic/activityProps.js;
// the commit goes through api.commit (undo snapshot, Spider source follows, CPM re-solved, plan re-levelled). Pinned = the dialog follows the
// selected activity; a selection change with unsaved edits asks first (Apply & switch / Discard / Stay).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import PropertyDialog from '../components/PropertyDialog.tsx';
import { kindLocked, volRemOf, riskCodes, prodOf, prodSet } from '../logic/activityProps.ts';
import { readEdition } from '../logic/editions.js';
import { checkCode, activityState, propsOf, applyProps, pagesFor, calculatedOf, calcAssignment, engineGated, syncProduction, floatCells, costCentreOf, costFormulaComps, STATE_KEYS } from '../logic/activityProps.ts';
import * as RM from '../logic/resModel.js';
import * as CR from '../logic/crews.js';
import * as SW from '../logic/switches.ts';
import { defaultNewActivity, cloneProject, isoOfDay } from '../logic/projectEdit.ts';
import { userFieldRows, setUserValue } from '../logic/userFields.js';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { calcMoreOf, linksOf, additionalOf } from '../logic/activityCalc.ts';
import { hpdFor } from '../logic/activityTypes.ts';
import { LAG_UNITS, VOLUME_UNITS } from '../logic/linkEdit.ts';
import { useRelTarget, useProduction } from '../logic/engineOptions.js';
import * as ST from '../logic/structures.ts';
import { linkOf } from '../logic/userFields.js';
import { varLoadModel, varLoadMode, VAR_LOAD_MODES } from '../logic/varLoad.ts';
import { normalizeRcsOptions } from '../logic/calcOptions.ts';
import { costComps, costComponentRows, materialPlanRows, assignAsOptions } from '../logic/f01Plan.ts';
import { makeCtx } from '../logic/ctx.js';
import * as RP from '../logic/refPaths.ts';
import { calcModel } from '../logic/costModel.js';

import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import type { WinWindowProps } from './winApi.ts';
const DAY0: any = Date.UTC(2024, 6, 15);
const PAGE_FIELDS: any = {
  data: ['relPriority', 'name', 'code', 'shortName', 'typeCode', 'snet', 'fnlt', 'factStart', 'factFin', 'volume', 'volUnit', 'priority', 'dph', 'dur', 'cal', 'alap', 'scalable', 'keyVolume', 'adjustable', 'color', 'font', 'fontDefault', 'volDone', 'targetStart', 'targetFin', 'targetStartT', 'targetFinT', 'riskCode', 'mc'],
  additional: ['wbs', 'contract', 'struct', 'mgr', 'stages'], links: ['preds', 'pcond', 'lx', 'sx'], resources: ['req', 'asg', 'crews'], switch: ['swState', 'swMode', 'swFormula', 'trigProb', 'trigMc', 'trigDesc', 'cond'], production: ['prodEvents'], costs: ['crashCut', 'crashCost', 'costEntries'], materials: ['matEntries'], materialSets: ['matEntries'], performance: ['remain', 'factStart', 'factFin', 'volDone', 'perf'], notes: ['notes'], userFields: ['uf'],
};

/** An amount input that reads 450,000 at rest and the raw text (450000) while it is typed in: the stored value is never the grouped text. */
function GroupIn({ value, ...rest }: any) {
  const [on, setOn] = useState(false), t: any = String(value);
  return <input {...rest} value={!on && /^-?\d+(\.\d+)?$/.test(t) ? Number(t).toLocaleString('en-US', { maximumFractionDigits: 6 }) : t} onFocus={() => setOn(true)} onBlur={() => setOn(false)} />;
}

export default function F01Window({ api, props, close }: WinWindowProps) {
  const T: any = (k: any, v?: any) => api.t('ws.f01.' + k.toLowerCase(), v);
  const [, setTick] = useState(0);
  useEffect(() => { const h = setInterval(() => setTick((n: any) => n + 1), 250); return () => clearInterval(h); }, []);
  const project: any = api.project();
  const firstId: any = () => (props && props.id) || api.selection()[0] || (project && project.activities[0] && project.activities[0].id);
  const [id, setId] = useState(firstId);
  const [page, setPage] = useState((props && props.page) || 'data');
  const [pinned, setPinned] = useState(true);
  const rpP: any = useMemo(() => api.prefs('F01refs'), [api]), [rpBase, setRpBase] = useState(() => String(rpP.get('base', ''))), [rpStores, setRpStores] = useState(() => String(rpP.get('storages', '')));
  const rpSet: any = (k: any, v: any, set: any) => { rpP.set(k, v); set(v); };
  const [form, setForm] = useState<any>(null);
  const [pending, setPending] = useState<any>(null); // selection moved while edits are unsaved: { to }
  const [hours, setHours] = useState(false);
  const [copied, setCopied] = useState(false);
  const [addOpen, setAddOpen] = useState(false); // the Add assignment button opens the resource picker
  const [selRes, setSelRes] = useState<any>(null); // the assignment row picked for Remove / Calculate
  const [ccMode, setCcMode] = useState('applied'); // Cost components view: unit cost applied | ignored (CST-004)
  const [selLink, setSelLink] = useState<any>(null); // the predecessor row picked for Remove link
  const [errs, setErrs] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [prodEdit, setProdEdit] = useState<any>(null); // the productivity text while it is typed
  const [busy, setBusy] = useState(''); // a kind change re-solves the CPM on Apply / OK: shown while it runs
  const [calcMsg, setCalcMsg] = useState('');
  const [calcBusy, setCalcBusy] = useState(''); // 'workload' | 'productivity' while Calculate runs (board T-08 Loading state)
  const planCache: any = useRef({});
  const day0: any = api.app && api.app.startUTC ? api.app.startUTC() : DAY0;
  const ctx: any = { E: api.engine(), day0, spider: !!(project && project.spiderSource) };
  const base: any = project && project.activities.some((a: any) => a.id === id) ? propsOf(project, id, ctx) : null;
  const cpmNow: any = api.cpm();
  const ufBase: any = useMemo(() => (project ? userFieldRows(project, id, { cpm: cpmNow, day0 }) : []), [project, id, cpmNow, day0]);
  const cur: any = form && form.id === id ? form : base ? { ...base, uf: Object.fromEntries(ufBase.map((r: any) => [r.code, r.raw])) } : null;
  const baseFull: any = base ? { ...base, uf: Object.fromEntries(ufBase.map((r: any) => [r.code, r.raw])) } : null;
  const dirtyKeys: any = cur && baseFull ? Object.keys(cur).filter((k: any) => JSON.stringify(cur[k]) !== JSON.stringify(baseFull[k])) : [];
  const dirty: any = dirtyKeys.length > 0;
  const readOnly: any = api.role() === 'viewer';

  // follow the selection when pinned (a project switch or a deleted activity falls back to the first one)
  const sel: any = api.selection()[0];
  useEffect(() => {
    if (!project) return;
    if (!project.activities.some((a: any) => a.id === id)) { setId(project.activities[0] ? project.activities[0].id : null); setForm(null); return; }
    if (!pinned || !sel || sel === id || !project.activities.some((a: any) => a.id === sel)) return;
    if (dirty) { if (!pending || pending.to !== sel) setPending({ to: sel }); } else { setId(sel); setForm(null); setErrs([]); }
  });

  const pickRef: any = useRef(null); // the hooks stay above the early returns below: a project that has no such activity yet must not change the hook count
  useEffect(() => { // L-10: opened again with another target (a warning row): follow it
    if (!props) return;
    if (props.page) setPage(props.page);
    if (props.id && project && project.activities.some((a: any) => a.id === props.id) && pickRef.current) pickRef.current(props.id);
  }, [props]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!project) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  if (!cur) return <div className="c01" style={{ padding: 16 }}>{T('no_activity')}</div>;
  const act: any = project.activities.find((a: any) => a.id === id);
  const set: any = (k: any, v: any) => { setForm({ ...cur, [k]: v }); setMsg(''); };
  const setReq: any = (r: any, v: any) => set('req', { ...cur.req, [r]: v });
  const ASG0: any = { prod: '', load: '100', loadMin: '', variable: false, numberMin: '', team: '', typeKey: '' };
  const setAsg: any = (r: any, patch: any) => set('asg', { ...cur.asg, [r]: { ...ASG0, ...(cur.asg[r] || {}), ...patch } });
  const codeCheck: any = cur.code !== base.code ? checkCode(cur.code, project, id) : { ok: true };
  const trial: any = dirty ? applyProps(project, id, cur, ctx) : { errors: [], notCarried: [] };
  const fieldErr: any = (f: any) => { const e = (errs.length ? errs : trial.errors).find((x: any) => x.field === f || x.field.startsWith(f + '.')); return e ? e.msg : ''; };
  const errorCount: any = trial.errors.length;

  const commit: any = (then: any) => {
    const r: any = applyProps(project, id, cur, ctx);
    if (r.errors.length) { setErrs(r.errors); return false; }
    let next: any = r.project;
    if (cur.uf && JSON.stringify(cur.uf) !== JSON.stringify(baseFull.uf)) {
      const nid: any = r.changed.includes('code') ? String(cur.code) : id;
      for (const [code, v] of Object.entries(cur.uf)) if (String(v) !== String(baseFull.uf[code])) next = setUserValue(next, nid, code, v);
    }
    if (next === project) { if (then) { switchTo(then); api.select([then]); } else setForm(null); return true; }
    const res: any = api.commit(next, T('commit_label', { id }));
    if (!res || !res.ok) { setErrs([{ field: 'commit', msg: (res && res.error) || 'not applied' }]); return false; }
    const nid: any = r.changed.includes('code') ? String(cur.code) : id;
    const go: any = then || nid;
    setId(go); setForm(null); setErrs([]); setPending(null); api.select([go]);
    setMsg(r.notCarried.length ? T('not_carried', { list: r.notCarried.join(', ') }) : T('applied'));
    return true;
  };
  const run: any = (fn: any) => { // one frame to paint the busy line before the (synchronous) re-solve
    if (!dirtyKeys.includes('dph')) return fn();
    setBusy(T('kind_busy', { kind: T('dph_' + cur.dph) }));
    setTimeout(fn, 40); setTimeout(() => setBusy(''), 400); // the line stays long enough to read
  };
  const switchTo: any = (to: any) => { setId(to); setForm(null); setErrs([]); setPending(null); setMsg(''); };
  const pick: any = (to: any) => { if (to === id) return; if (dirty) setPending({ to }); else { switchTo(to); api.select([to]); } };
  pickRef.current = pick;
  const newActivity: any = () => {
    const p: any = cloneProject(project), idx: any = p.activities.findIndex((a: any) => a.id === id);
    const neu: any = defaultNewActivity(project, { wbs: act.wbs });
    p.activities.splice(idx + 1, 0, neu);
    const res: any = api.commit(p, T('new_label', { id: neu.id }));
    if (res && res.ok) { switchTo(neu.id); api.select([neu.id]); setPage('data'); }
  };

  const fmtDay: any = (d: any) => (d == null ? '' : api.app && api.app.fmtDate ? api.app.fmtDate(d) : isoOfDay(d, day0));
  const cpm: any = api.cpm();
  const sa: any = ctx.spider ? spiderAnalysis(project) : null;
  const srowAny: any = sa && sa.ok ? sa.byCode.get(id) : null; // hours of the activity's mean working day (effective calendar)
  const srow: any = srowAny && !sa.stale && api.app && api.app.spiderOn && api.app.spiderOn() ? srowAny : null;
  const hpd: any = srowAny && srowAny.dayH ? srowAny.dayH : 8;
  const state: any = activityState(act, project);
  // board T-08: the plan numbers of the Cost components and Materials pages come from the form as typed (the trial project) and are recomputed only when their inputs change
  const memo: any = (key: any, deps: any, fn: any) => { const c = planCache.current[key]; if (c && deps.every((d: any, i: any) => d === c.deps[i])) return c.v; const v = fn(); planCache.current[key] = { deps, v }; return v; };
  const tp: any = trial.project && !trial.errors.length ? trial.project : project, costCtx: any = () => makeCtx(tp, cpm, isoOfDay(0, day0));
  const matPlan: any = memo('mat', [project, cpm, id, JSON.stringify(cur.matEntries)], () => (cpm && cpm.S ? materialPlanRows(tp, id, costCtx()) : []));
  const nComps: any = costComps(project).length;
  const succs: any = project.activities.filter((a: any) => (a.preds || []).some((l: any) => l.id === id));
  const succLinks: any = succs.reduce((n: any, a: any) => n + a.preds.filter((l: any) => l.id === id).length, 0); // two links to one successor (SS and FF) are two rows
  const tagOf: any = (p: any) => p.readOnly ? T('read_only') : p.id === 'links' ? String((act.preds || []).length + succLinks) : p.id === 'resources' ? String(Object.keys(act.req || {}).length) : p.id === 'costs' ? (nComps ? String(nComps) : '') : p.id === 'materials' ? (matPlan.length ? String(matPlan.length) : '') : '';
  const pages: any = pagesFor(project, id, project.ext).map((p: any) => ({ ...p, label: T('page_' + p.id), dirty: ((PAGE_FIELDS as any)[p.id] || []).some((k: any) => dirtyKeys.includes(k)), tag: tagOf(p) }));
  const ro: any = readOnly;
  const inp: any = (k: any, o: any = {}) => (
    <input className={'c01-in' + (o.num ? ' num' : '') + (fieldErr(k) ? ' bad' : '') + (dirtyKeys.includes(k) && !fieldErr(k) ? ' edited' : '')} data-testid={'f01-' + k} value={cur[k]} disabled={ro || o.disabled} type={o.type || 'text'}
      onChange={(e: any) => set(k, e.target.value)} aria-label={T('f_' + k)} aria-invalid={!!fieldErr(k)} placeholder={o.ph || ''} />
  );
  const fld: any = (k: any, node: any, o: any = {}) => (
    <div className={'c01-f' + (o.span ? ' span' + o.span : '')}><label>{o.label || T('f_' + k)}</label>{node.type === 'select' && !node.props['aria-label'] ? (React as any).cloneElement(node, { 'aria-label': o.label || T('f_' + k) }) : node}{fieldErr(k) && !o.noMsg ? <span className="c01-msg" data-testid={'f01-err-' + k}>{fieldErr(k)}</span> : null}</div>
  );
  const chk: any = (k: any, label: any) => (<label className="c01-check"><input type="checkbox" data-testid={'f01-' + k} checked={!!cur[k]} disabled={ro} onChange={(e: any) => set(k, e.target.checked)} />{label || T('f_' + k)}</label>);
  const seg: any = (k: any, opts: any) => (<span className="c01-seg" role="radiogroup" aria-label={T('f_' + k)}>{opts.map(([v, l]: any) => <button type="button" key={String(v)} role="radio" aria-checked={cur[k] === v} className={cur[k] === v ? 'on' : ''} disabled={ro} data-testid={'f01-' + k + '-' + v} onClick={() => set(k, v)}>{l}</button>)}</span>);
  const cals: any = Object.values(project.calendars || {});
  const typeCodes: any = [...new Map(project.activities.filter((a: any) => (a.codes || []).length).map((a: any) => [a.codes[1] || a.codes[0], a.codes])).entries()];
  const stateChip: any = (k: any) => <span key={k} className={'c01-chip' + (k === state.key ? ' cur' : '')} data-testid={'f01-state-' + k} aria-current={k === state.key ? 'true' : undefined}>{T('st_' + k)}</span>;
  const cal: any = calculatedOf(project, cpm, id);
  const sfmt: any = srow && api.app.spiderFmt ? api.app.spiderFmt().date : null; // the Gantt cell format
  const money: any = (v: any) => (project.currency || '£') + Math.round(v).toLocaleString('en-GB');
  const r2: any = (v: any) => Math.round(v * 100) / 100;
  // one hours / days pair for the same duration: a Spider activity keeps its exact hours (DurPlan), the day grid rounds them up to whole days
  // durPlanH is the import-time value: after a duration edit it is stale, so it counts only while it still rounds up to the activity's days
  const importH: any = act.spider && act.spider.durPlanH > 0 && Math.ceil(act.spider.durPlanH / hpd - 1e-9) === act.dur ? act.spider.durPlanH : null;
  const realH: any = act.durH > 0 ? act.durH : importH;
  const hrsOf: any = (days: any) => (realH && +days === act.dur ? realH : (+days || 0) * hpd);
  const pairText: any = (days: any) => r2(hrsOf(days) / hpd) + ' d · ' + r2(hrsOf(days)) + ' h';
  const gUnit: any = api.app && api.app.state && api.app.state.gantt && api.app.state.gantt.floatUnit === 'd' ? 'd' : 'h';
  const fc: any = srow ? floatCells(srow, gUnit) : null;
  const assignedRes: any = (project.resources || []).filter((r: any) => cur.asg[r.id] || (+cur.req[r.id] || 0) > 0);
  const rowSet: any = (k: any, i: any, patch: any) => set(k, cur[k].map((r: any, j: any) => (j === i ? { ...r, ...patch } : r)));
  const rowDel: any = (k: any, i: any) => set(k, cur[k].filter((_: any, j: any) => j !== i));
  const rcell: any = (k: any, tid: any, i: any, f: any, o: any = {}) => { const In = o.group ? GroupIn : 'input'; return <In className={'c01-in' + (o.num === false ? '' : ' num')} style={{ width: o.w || 66 }} data-testid={'f01-' + tid + '-' + f + '-' + i} value={cur[k][i][f]} disabled={ro || o.disabled} aria-label={T(o.label || tid + '_' + f)} onChange={(e: any) => rowSet(k, i, { [f]: e.target.value })} />; };
  const resSel: any = (k: any, tid: any, i: any, f: any, none: any) => (<select className="c01-in" style={{ width: 120 }} data-testid={'f01-' + tid + '-' + f + '-' + i} value={cur[k][i][f]} disabled={ro} aria-label={T(tid + '_' + f)} onChange={(e: any) => rowSet(k, i, { [f]: e.target.value })}>{none ? <option value="">{none}</option> : null}{assignedRes.map((r: any) => <option key={r.id} value={r.id}>{r.id}</option>)}{cur[k][i][f] && !assignedRes.some((r: any) => r.id === cur[k][i][f]) ? <option value={cur[k][i][f]}>{cur[k][i][f]}</option> : null}</select>);
  const f32: any = RM.extOf(project, 'F32'), f59: any = RM.extOf(project, 'F59');
  const entryComps: any = f32 ? (f32.components || []).filter((c: any) => !c.system && c.basis !== 'amount' && c.basis !== 'formula') : [];
  const compName: any = (cid: any) => { const c = f32 && (f32.components || []).find((x: any) => x.id === cid); return c ? c.code + (c.name && c.name !== c.code ? ' · ' + c.name : '') : cid; };
  const centreBadge: any = (cid: any) => { const c = costCentreOf(project, cid); return c ? <span className="c01-chip" data-testid={'f01-centre-' + cid} title={T(c.mode === 'ignored' ? 'centre_ignored_t' : 'centre_applied_t')}>{c.code + ' · ' + T('centre_' + c.mode)}</span> : <span className="c01-muted">—</span>; };
  const matName: any = (mid: any) => { const m = f59 && ((f59.materials || []).find((x: any) => x.id === mid) || (f59.sets || []).find((x: any) => x.id === mid)); return m ? m.code + (m.name && m.name !== m.code ? ' · ' + m.name : '') : mid; };
  const n2: any = (v: any) => v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const actualCost: any = cur.costEntries.reduce((s: any, e: any) => s + (+e.fact || 0), 0);

  // Part C: read-only values from activityCalc.js; a value the engine lacks prints "engine support off", never a number
  const OFF_HINTS: any = ['spider', 'level', 'f73', 'mc', 'no-budget', 'baseline-unsolved', 'no-cost-model', 'no-cost', 'no-basis-cost', 'no-volume', 'no-material-budget'];
  const offCell: any = (r: any) => <span className="c01-muted" data-testid={'f01-off-' + r.key} title={T(r.hint && OFF_HINTS.includes(r.hint) ? 'off_' + r.hint.replace(/-/g, '_') : 'off_other')}>{T('engine_off')}</span>;
  const GROUP1: any = ['tf', 'ff', 'finFloat', 'super', 'flexStart', 'flexFin', 'drag', 'critType', 'asapS', 'asapF'];
  const relTarget: any = useRelTarget(project);
  const prodOn: any = useProduction(project);
  const setProdOn: any = (v: any) => { const q = RM.withExt(project, 'F01', { ...(api.ext('F01') || {}), useProduction: v }); api.commit((v && syncProduction(q).project) || q, T('prod_label')); };
  const setRelTarget: any = (v: any) => api.setExt('F01', { ...(api.ext('F01') || {}), useRelTarget: v }, T('rt_label'));
  const resolving: any = !!(api.app && api.app._spLevelJob && srow); // the resource-constrained re-run after an edit is still working off the page (schedules of 2,000 activities or more)
  const resolveNote: any = resolving ? <div className="c01-muted" role="status" data-testid="f01-resolving"><span className="c01-skel" aria-hidden="true">…</span> {T('resolving')}</div> : null;
  const calcMore: any = () => {
    const run: any = api.app && api.app.spiderRunOf ? api.app.spiderRunOf(api.app.leveled) : null, lrow: any = run && run.rows ? run.rows.get(id) : null;
    const ds: any = !run && srow && api.app.spiderDragState ? api.app.spiderDragState() : null;
    const rows: any = calcMoreOf(project, id, { srow, drag: run ? run.drag : ds && ds.map, dragPending: run ? !run.drag : !!(ds && ds.pending), hasRun: !!run, resolving, asap: lrow && sfmt ? { S: lrow.S, F: lrow.F } : null, fmtMs: sfmt, risk: api.app && api.app.state && api.app.state.an && api.app.state.an.risk ? api.app.state.an.risk.result || null : null, cpm, useTargets: relTarget, delayText: lrow && api.app.spiderDelayText ? api.app.spiderDelayText(lrow) : '', startDate: day0 });
    const group: any = (title: any, list: any, tid: any) => (
      <div className="c01-box" style={{ marginTop: 10 }} data-testid={tid}><div className="c01-lbl" style={{ marginBottom: 6 }}>{title}</div>
        <table className="c01-tbl c01-tiles"><tbody>{list.map((r: any) => (<tr key={r.key}><td>{T('calc_' + r.key)}</td><td className="num" data-testid={'f01-cm-' + r.key}>{r.off ? offCell(r) : r.pending ? <span className="c01-skel" title={T('resolving')}>…</span> : r.code ? T('crit_' + r.code) : r.text}</td></tr>))}</tbody></table></div>);
    return (<div data-testid="f01-calc-more">
      {group(T('calc_g_dates'), rows.filter((r: any) => GROUP1.includes(r.key)), 'f01-calc-g1')}
      {group(T('calc_g_value'), rows.filter((r: any) => !GROUP1.includes(r.key) && !/^tgt/.test(r.key)), 'f01-calc-g2')}
      {relTarget ? group(T('calc_g_target'), rows.filter((r: any) => /^tgt/.test(r.key)), 'f01-calc-g3') : null}</div>);
  };
  const copyCalc: any = () => {
    const txt: any = [...document.querySelectorAll('[data-ws-f01-calc] tr')].map((tr: any) => [...tr.children].map((c: any) => c.textContent.trim()).join('\t')).join('\n');
    try { navigator.clipboard.writeText(txt).then(() => setCopied(true), () => setCopied(false)); } catch { setCopied(false); }
  };
  const MAT_ON: any = { fixed: ['qty', 'timing'], hour: ['rate', 'timing'], volume: ['rate', 'timing'], profile: ['atStart', 'atFinish'] };
  const matPage: any = (kits: any) => {
    const isSet: any = (m: any) => !!(f59 && (f59.sets || []).some((s: any) => s.id === m)), pool: any = f59 ? (kits ? f59.sets || [] : f59.materials || []) : [];
    const rows: any = cur.matEntries.map((r: any, i: any) => ({ r, i })).filter(({ r }: any) => isSet(r.mat) === kits);
    return (
      <>
        <h3>{T(kits ? 'page_materialSets' : 'page_materials')}<small>{T(kits ? 'set_hint' : 'mat_hint')}</small></h3>
        {f59 && !kits ? (matPlan.length ? <>
          <div className="c01-lbl" style={{ margin: '4px 0 6px' }}>{T('mat_plan_title')}</div>
          <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-matplan"><thead><tr><th>{T('mat_material')}</th><th>{T('mat_mode')}</th><th className="num">{T('mat_consumption')}</th><th className="num">{T('mat_supply')}</th><th className="num">{T('mat_total')}</th></tr></thead>
            <tbody>{matPlan.map((p: any) => (<tr key={p.mat} data-testid={'f01-matplan-row-' + p.mat}><td>{matName(p.mat)}</td><td>{p.modes.map((m: any) => T('mode_' + m)).join(', ')}</td>
              <td className="num">{n2(p.consumption)}</td><td className="num">{n2(p.supply)}</td><td className="num" data-testid={'f01-matplan-total-' + p.mat}>{n2(p.total)}</td></tr>))}</tbody></table></div>
          <div className="c01-muted" style={{ margin: '6px 0 12px' }}>{T('mat_plan_note')}</div>
          <div className="c01-lbl" style={{ margin: '4px 0 6px' }}>{T('mat_entries_title')}</div>
        </> : !cur.matEntries.length ? <div className="c01-box" data-testid="f01-mat-none-act"><b>{T('mat_none_act', { id })}</b><div className="c01-muted" style={{ marginTop: 4 }}>{T('mat_none_hint')}</div></div> : null) : null}
        {f59 ? <>
          <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid={kits ? 'f01-msets' : 'f01-mats'}><thead><tr><th>{T(kits ? 'mat_set' : 'mat_material')}</th><th>{T('ce_res')}</th><th>{T('mat_mode')}</th><th className="num">{T('mat_qty')}</th><th className="num">{T('mat_rate')}</th><th>{T('mat_timing')}</th><th className="num">{T('mat_atstart')}</th><th className="num">{T('mat_atfinish')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{rows.map(({ r, i }: any) => { const on = (MAT_ON as any)[r.mode] || []; return (
              <tr key={i} data-testid={'f01-mat-row-' + i}>
                <td><select className="c01-in" style={{ width: 150 }} data-testid={'f01-mat-mat-' + i} value={r.mat} disabled={ro} aria-label={T('mat_material')} onChange={(ev: any) => rowSet('matEntries', i, { mat: ev.target.value })}>{pool.map((m: any) => <option key={m.id} value={m.id}>{matName(m.id)}</option>)}{pool.some((m: any) => m.id === r.mat) ? null : <option value={r.mat}>{matName(r.mat)}</option>}</select></td>
                <td>{resSel('matEntries', 'mat', i, 'res', T('ce_activity'))}</td>
                <td><select className="c01-in" style={{ width: 100 }} data-testid={'f01-mat-mode-' + i} value={r.mode} disabled={ro} aria-label={T('mat_mode')} onChange={(ev: any) => rowSet('matEntries', i, { mode: ev.target.value })}>{['fixed', 'hour', 'volume', 'profile'].map((m: any) => <option key={m} value={m}>{T('mode_' + m)}</option>)}</select></td>
                <td className="num">{rcell('matEntries', 'mat', i, 'qty', { disabled: !on.includes('qty') })}</td><td className="num">{rcell('matEntries', 'mat', i, 'rate', { disabled: !on.includes('rate') })}</td>
                <td><select className="c01-in" style={{ width: 84 }} data-testid={'f01-mat-timing-' + i} value={r.timing} disabled={ro || !on.includes('timing')} aria-label={T('mat_timing')} onChange={(ev: any) => rowSet('matEntries', i, { timing: ev.target.value })}>{['even', 'start', 'finish'].map((m: any) => <option key={m} value={m}>{T('timing_' + m)}</option>)}</select></td>
                <td className="num">{rcell('matEntries', 'mat', i, 'atStart', { disabled: !on.includes('atStart') })}</td><td className="num">{rcell('matEntries', 'mat', i, 'atFinish', { disabled: !on.includes('atFinish') })}</td>
                <td><button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} data-testid={'f01-mat-del-' + i} onClick={() => rowDel('matEntries', i)}>×</button></td></tr>); })}
              {rows.length ? null : <tr><td colSpan={9} className="c01-muted" data-testid="f01-mat-empty">{T(kits ? 'set_empty' : 'mat_empty')}</td></tr>}</tbody></table></div>
          {fieldErr('matEntries') ? <div className="c01-msg" data-testid="f01-err-matEntries">{fieldErr('matEntries')}</div> : null}
          <div className="c01-row" style={{ marginTop: 8 }}>
            <select className="c01-in" style={{ width: 240 }} value="" disabled={ro || !pool.length} data-testid={kits ? 'f01-mat-addset' : 'f01-mat-add'} aria-label={T(kits ? 'set_add' : 'mat_add')}
              onChange={(e: any) => e.target.value && set('matEntries', [...cur.matEntries, { id: '', mat: e.target.value, res: '', mode: 'fixed', qty: '1', rate: '', timing: 'even', atStart: '', atFinish: '', volume: '' }])}>
              <option value="">{T(kits ? 'set_add' : 'mat_add')}</option>{pool.map((m: any) => <option key={m.id} value={m.id}>{matName(m.id)}</option>)}
            </select>
            <button type="button" className="btn sm" onClick={() => api.open('F59')}>{T('open_f59')}</button>
            {kits ? null : <span className="c01-chip dash" data-testid="f01-mat-balance" title={T('mat_balance_t')}>{T('mat_balance')}</span>}
          </div>
        </> : <div className="c01-box" data-testid="f01-mat-none"><b>{T(kits ? 'no_material_sets' : 'no_materials')}</b><div className="c01-row" style={{ marginTop: 6 }}><button type="button" className="btn sm primary" data-testid="f01-mat-open" onClick={() => api.open('F59')}>{T(kits ? 'open_f59' : 'mat_add_btn')}</button></div></div>}
      </>
    );
  };

  const KINDS: any = ['Duration', 'Productivity', 'Milestone', 'Hammock', 'Switch', 'Trigger'];
  const edition: any = (() => { try { return readEdition(window.localStorage).edition; } catch { return 'open'; } })();
  const edName: any = api.t('ws.ed.name_' + edition), kindLock: any = KINDS.some((k: any) => kindLocked(k, edition));
  const vr: any = volRemOf(cur), codes: any = riskCodes(project), prodSum: any = prodOf(cur);
  const prodDays: any = prodSum.total > 0 ? r2(Math.max(0, (+cur.volume || 0) - (+cur.volDone || 0)) / prodSum.total / hpdFor(project, cur.cal)) : null; // the exact days a Productivity activity needs (the day grid keeps them rounded)
  const newLbl: any = (k: any) => <>{T('f_' + k)} <span className="c01-new">{T('new_chip')}</span></>;
  const body: any = {
    data: () => (
      <>
        <h3>{T('page_data')}<small>{T('data_hint')}</small></h3>
        <div className="c01-grid">
          {fld('name', inp('name'), { span: 2 })}
          {fld('code', <>{inp('code')}{cur.code !== base.code && codeCheck.ok ? <span className="c01-ok" data-testid="f01-code-ok">{T('code_ok')}</span> : null}</>)}
          {fld('shortName', inp('shortName'))}
          {fld('typeCode', <select className="c01-in" data-testid="f01-typeCode" value={cur.typeCode} disabled={ro} onChange={(e: any) => set('typeCode', e.target.value)}><option value="">{T('none')}</option>{typeCodes.map(([k, c]: any) => <option key={k} value={k}>{k + (c[0] && c[0] !== k ? ' · ' + c[0] : '')}</option>)}{cur.typeCode && !typeCodes.some(([k]: any) => k === cur.typeCode) ? <option value={cur.typeCode}>{cur.typeCode}</option> : null}</select>)}
          {fld('cal', <select className="c01-in" data-testid="f01-cal" value={cur.cal} disabled={ro} onChange={(e: any) => set('cal', e.target.value)}>{cals.map((c: any) => <option key={c.id} value={c.id}>{c.id + ' · ' + (c.name || c.id)}</option>)}</select>)}
          {fld('dph', <>
            <span className="c01-seg" role="radiogroup" aria-label={T('f_dph')} data-testid="f01-dph" style={{ display: 'flex', flexWrap: 'wrap' }}>{KINDS.map((v: any) => { const lk = kindLocked(v, edition) && cur.dph !== v; return (
              <button type="button" key={v} role="radio" aria-checked={cur.dph === v} className={cur.dph === v ? 'on' : ''} disabled={ro || lk} title={lk ? T('kind_lock', { ed: edName }) : undefined} data-testid={'f01-dph-' + v} onClick={() => set('dph', v)}>{T('dph_' + v)}</button>); })}</span>
            {kindLock ? <span className="c01-banner" data-testid="f01-kind-lock" style={{ margin: '4px 0 0' }}>{T('kind_lock', { ed: edName })}</span> : null}
          </>, { span: 3, label: <>{T('f_dph')} <span className="c01-new">{T('new_chip')}</span> <span className="c01-muted">{T('kind_hint')}</span></> })}
          {fld('volume', inp('volume', { num: true }), { label: T('f_volplan') })}
          {fld('volRem', <>
            <input className={'c01-in num c01-mono' + (vr.editable && dirtyKeys.includes('volume') ? ' edited' : '')} data-testid="f01-volRem" value={vr.value} disabled={ro || !vr.editable} aria-label={T('f_volrem')} onChange={(e: any) => set('volume', e.target.value)} />
            <span className="c01-muted" data-testid="f01-volRem-why">{T('volrem_' + vr.why)}</span></>, { label: newLbl('volRem') })}
          {fld('volUnit', inp('volUnit', { ph: 'm3' }))}
          {fld('dur', <div className="c01-row" style={{ flexWrap: 'nowrap' }}>
            {hours ? <input className="c01-in num" data-testid="f01-dur-h" style={{ minWidth: 48 }} value={String(r2(hrsOf(cur.dur)))} disabled={ro || cur.dph !== 'Duration'} aria-label={T('f_dur')} onChange={(e: any) => { const h = +e.target.value; set('dur', Number.isFinite(h) ? String(realH && h === realH ? act.dur : Math.max(0, Math.round(h / hpd))) : cur.dur); }} />
              : <input className={'c01-in num' + (fieldErr('dur') ? ' bad' : '')} data-testid="f01-dur" style={{ minWidth: 48 }} value={prodDays != null && cur.dph === 'Productivity' ? prodDays : cur.dur} disabled={ro || cur.dph !== 'Duration'} aria-label={T('f_dur')} onChange={(e: any) => set('dur', e.target.value)} />}
            {!hours && realH && +cur.dur === act.dur && r2(realH / hpd) !== act.dur ? <span className="c01-muted" data-testid="f01-dur-exact">= {r2(realH / hpd)} d</span> : null}
            <span className="c01-seg"><button type="button" className={hours ? '' : 'on'} onClick={() => setHours(false)}>{T('days')}</button><button type="button" className={hours ? 'on' : ''} data-testid="f01-hours" onClick={() => setHours(true)}>{T('hours')}</button></span>
          </div>, { label: T('f_durplan') })}
          {fld('prod', <>
            <input className="c01-in num" data-testid="f01-prod" value={prodEdit != null ? prodEdit : prodSum.total ? String(r2(prodSum.total)) : ''} disabled={ro || !prodSum.single} aria-label={T('f_prod')} onChange={(e: any) => { setProdEdit(e.target.value); const a = prodSet(cur, e.target.value); if (a) set('asg', a); }} onBlur={() => setProdEdit(null)} />
            <span className="c01-muted" data-testid="f01-prod-why">{T(prodSum.single ? 'prod_one' : Object.values(cur.req || {}).some((v: any) => +v > 0) ? 'prod_many' : 'prod_none')}</span></>)}
          {fld('durRem', <div className="c01-ro" data-testid="f01-durRem">{pairText(cur.remain)}</div>, { label: T('f_durrem') })}
          {fld('alap', seg('alap', [[false, 'ASAP'], [true, 'ALAP']]))}
          {fld('snet', inp('snet', { type: 'date' }))}
          {fld('fnlt', inp('fnlt', { type: 'date' }))}
          {fld('priority', inp('priority', { num: true }))}
          {fld('relPriority', <>{inp('relPriority', { num: true })}{relTarget ? <span className="c01-chip" data-testid="f01-relPriority-on" title={T('rt_applied_t')}>{T('rt_applied')}</span> : <><span className="c01-chip dash" data-testid="f01-relPriority-off" title={T('engine_off')}>{T('engine_off')}</span><span className="c01-muted" data-testid="f01-relPriority-note">{T('relprio_off_note')}</span></>}</>, { label: newLbl('relPriority') })}
          {fld('targetStart', <div className="c01-row" style={{ flexWrap: 'nowrap' }}>{inp('targetStart', { type: 'date' })}{inp('targetStartT', { type: 'time' })}</div>, { label: newLbl('targetStart') })}
          {fld('targetFin', <div className="c01-row" style={{ flexWrap: 'nowrap' }}>{inp('targetFin', { type: 'date' })}{inp('targetFinT', { type: 'time' })}</div>, { label: newLbl('targetFin') })}
          {fld('riskCode', <>
            <select className={'c01-in' + (dirtyKeys.includes('riskCode') ? ' edited' : '')} data-testid="f01-riskCode" value={cur.riskCode} disabled={ro} aria-label={T('f_riskCode')} onChange={(e: any) => set('riskCode', e.target.value)}>
              <option value="">{T('none')}</option>{codes.map((c: any) => <option key={c} value={c}>{c}</option>)}{cur.riskCode && !codes.includes(cur.riskCode) ? <option value={cur.riskCode}>{cur.riskCode}</option> : null}</select>
            {codes.length ? null : <span className="c01-muted" data-testid="f01-risk-empty">{T('risk_empty')}</span>}</>, { label: newLbl('riskCode') })}
          {fld('mcflag', <div className="c01-row" style={{ minHeight: 30 }}>{chk('mc')}</div>, { label: T('f_mc') })}
          {fld('flags', <div className="c01-row" style={{ minHeight: 30 }}>{chk('scalable')}{chk('keyVolume')}{chk('adjustable')}</div>, { label: T('f_flags') })}
          {fld('state', <div className="c01-ro" data-testid="f01-state">{T('st_' + state.key)}{state.factStart == null ? <span className="c01-muted"> · {T('no_factstart')}</span> : null}</div>, { label: T('f_state') })}
          {fld('early', <div className="c01-ro" data-testid="f01-early">{cal ? fmtDay(actStartDay(act, cal.S)) + ' → ' + fmtDay(actFinishDay(act, cal.F)) : '—'}</div>, { label: T('f_early') })}
          {fld('factStart', inp('factStart', { type: 'date' }))}
          {fld('factFin', inp('factFin', { type: 'date' }))}
          {fld('volDone', inp('volDone', { num: true }))}
          {fld('teams', <div className="c01-ro" data-testid="f01-teams">{pairText(cur.dur)}</div>, { label: T('f_teams') })}
          {fld('color', <div className="c01-row" style={{ flexWrap: 'nowrap' }}><input type="color" aria-label={T('f_color')} value={/^#[0-9a-f]{6}$/i.test(cur.color) ? cur.color : '#c2410c'} disabled={ro} onChange={(e: any) => set('color', e.target.value)} style={{ width: 34, height: 30, border: 0, background: 'none', padding: 0 }} /><input className="c01-in" data-testid="f01-font" value={cur.font} disabled={ro || cur.fontDefault} placeholder="Space Grotesk 12" aria-label={T('f_font')} onChange={(e: any) => set('font', e.target.value)} /></div>)}
          <div className="c01-f span3"><label className="c01-check"><input type="checkbox" checked={!!cur.fontDefault} disabled={ro} onChange={(e: any) => setForm({ ...cur, fontDefault: e.target.checked, font: e.target.checked ? '' : cur.font })} />{T('f_fontDefault')}</label></div>
        </div>
        <div className="c01-box" style={{ marginTop: 12 }} data-testid="f01-reltarget">
          <label className="c01-check"><input type="checkbox" data-testid="f01-useRelTarget" checked={relTarget} disabled={ro} aria-describedby="f01-rt-help" onChange={(e: any) => setRelTarget(e.target.checked)} />{T('rt_label')}</label>
          <div className="c01-muted" id="f01-rt-help" style={{ marginTop: 4 }} data-testid="f01-rt-help">{T('rt_help')}</div>
        </div>
        <div className="c01-box" style={{ marginTop: 12 }} data-testid="f01-gated">
          <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('gated_title')}</div>
          <div className="c01-row">{engineGated(project, id).filter((g: any) => !(relTarget && g.key === 'relPriority')).map((g: any) => <span key={g.key} className="c01-chip" data-testid={'f01-gated-' + g.key} title={T('engine_off')}>{T('gated_' + g.key)}{g.value ? ': ' + g.value : ''} · <i>{T('engine_off')}</i></span>)}</div>
        </div>
        <div className="c01-box" style={{ marginTop: 12 }}>
          <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('state_title')}</div>
          <div className="c01-state">{stateChip('notStarted')}<span className="c01-arrow">→ FactStart →</span>{stateChip('inProgress')}<span className="c01-arrow">→ FactFin →</span>{stateChip('completed')}</div>
          <div className="c01-state" style={{ marginTop: 6 }}>{stateChip('interrupted')}<span className="c01-muted">{T('st_interrupted_hint')}</span>{stateChip('cancelled')}<span className="c01-muted">{T('st_cancelled_hint')}</span></div>
        </div>
      </>
    ),
    additional: () => {
      const ad: any = additionalOf(project, id), stg: any = cur.stages, planN: any = +cur.volume || 0, structs: any = ST.structureList(project);
      const managers: any = [...new Set(Object.values((RM.extOf(project, 'F21') || {}).attrs || {}).flatMap((o: any) => Object.values(o).map((x: any) => x && x.manager).filter(Boolean)))];
      const setStage: any = (i: any, patch: any) => set('stages', stg.map((x: any, j: any) => (j === i ? { ...x, ...patch } : x)));
      return (
        <>
          <h3>{T('page_additional')}<small>{T('ad_hint')}</small></h3>
          <div className="c01-grid c01-grid2" data-testid="f01-ad-structs">
            {ad ? ad.members.map((m: any) => { const sd = structs.find((x: any) => x.code === m.code), manual = sd && sd.kind === 'manual', main = m.code === 'struct_main'; return (
              <div className="c01-f" key={m.code} data-testid={'f01-ad-' + m.code}><label>{T('ad_node_of', { t: m.type }) + (ad.members.filter((x: any) => x.type === m.type).length > 1 ? ' · ' + m.name : '')}</label>
                {main
                  ? <select className={'c01-in' + (dirtyKeys.includes('wbs') ? ' edited' : '')} data-testid="f01-wbs" value={cur.wbs} disabled={ro} aria-label={T('ad_node_of', { t: m.type })} onChange={(e: any) => set('wbs', e.target.value)}>
                      <option value="">{T('none')}</option>{ST.mainTree(project).nodes.map((nd: any) => <option key={nd.code} value={nd.path}>{nd.path}</option>)}{cur.wbs && !ST.mainTree(project).nodes.some((nd: any) => nd.path === cur.wbs) ? <option value={cur.wbs}>{cur.wbs}</option> : null}</select>
                  : manual
                  ? <select className={'c01-in' + (dirtyKeys.includes('struct') && cur.struct[m.code] !== baseFull.struct[m.code] ? ' edited' : '')} data-testid={'f01-ad-node-' + m.code} value={cur.struct[m.code] || ''} disabled={ro} aria-label={m.type + ' ' + T('ad_node')} onChange={(e: any) => set('struct', { ...cur.struct, [m.code]: e.target.value })}>
                        <option value="">{T('none')}</option>{ST.treeOf(project, sd).nodes.map((nd: any) => <option key={nd.code} value={nd.code}>{nd.name}</option>)}</select>
                  : <div className="c01-ro" data-testid={'f01-ad-node-' + m.code}>{m.node || <span className="c01-muted">—</span>}</div>}
                {m.manager && !main ? <span className="c01-muted" data-testid={'f01-ad-mgr-' + m.code}>{T('ad_manager')}: {m.manager}</span> : null}</div>); }) : null}
            {fld('mgr', <>
              <select className={'c01-in' + (dirtyKeys.includes('mgr') ? ' edited' : '')} data-testid="f01-mgr" value={cur.mgr} disabled={ro || !cur.wbs} aria-label={T('ad_manager')} onChange={(e: any) => set('mgr', e.target.value)}>
                <option value="">{T('none')}</option>{managers.map((x: any) => <option key={x} value={x}>{x}</option>)}{cur.mgr && !managers.includes(cur.mgr) ? <option value={cur.mgr}>{cur.mgr}</option> : null}</select>
              {managers.length || cur.mgr ? null : <span className="c01-muted" data-testid="f01-mgr-empty">{T('mgr_empty')}</span>}</>, { label: T('ad_manager') })}
            {fld('codes', <div className="c01-ro">{(act.codes || []).join(' · ') || '—'}</div>, { label: T('f_codes') })}
            {fld('contract', <div className="c01-row" style={{ minHeight: 30 }}>{chk('contract', T('f_contract_chk'))}{cur.contract && act.contractDate ? <span className="c01-muted">{T('contract_yes', { d: act.contractDate })}</span> : null}</div>, { label: T('f_contract') })}
            {fld('kind', <div className="c01-ro">{T('dph_' + cur.dph)}</div>, { label: T('f_dph') })}
          </div>
          {ad ? (() => {
            const na: any = <span className="c01-muted">—</span>, it: any = ad.interruptions;
            return (<>
              {fieldErr('struct') ? <div className="c01-msg">{fieldErr('struct')}</div> : null}
              <div className="c01-muted" style={{ marginTop: 4 }}>{T('ad_one_node')}</div>
              <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('ad_intr')} <span className="c01-chip dash" data-testid="f01-intr-off" title={T('engine_off')}>{T('engine_off')}</span></div>
              {it ? (<table className="c01-tbl" data-testid="f01-ad-intr"><tbody>
                <tr><td>{T('ad_split')}</td><td>{it.split ? T('yes') : T('no')}</td><td>{T('ad_continuous')}</td><td>{it.continuous ? T('yes') : T('no')}</td></tr>
                <tr><td>{T('ad_minchunk')}</td><td>{it.minChunk != null ? it.minChunk + ' ' + it.minChunkUnit : na}</td><td>{T('ad_mode')}</td><td>{it.mode}</td></tr>
              </tbody></table>) : stg.length ? null : <p className="c01-muted" data-testid="f01-ad-intr-none">{T('ad_intr_none')}</p>}
              <div style={{ overflowX: 'auto', marginTop: 8 }}><table className="c01-tbl" data-testid="f01-stages"><thead><tr><th>{T('ad_stage')}</th><th className="num">{T('ad_stage_vol')}</th><th className="num">{T('ad_stage_lag')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{stg.map((x: any, i: any) => (<tr key={i}><td>{i + 1}</td>
                  <td className="num"><input className="c01-in num" style={{ width: 90 }} value={x.vol} disabled={ro} aria-label={T('ad_stage_vol') + ' ' + (i + 1)} data-testid={'f01-stage-vol-' + i} onChange={(e: any) => setStage(i, { vol: e.target.value })} /></td>
                  <td className="num"><input className="c01-in num" style={{ width: 70 }} value={x.lag} disabled={ro} aria-label={T('ad_stage_lag') + ' ' + (i + 1)} data-testid={'f01-stage-lag-' + i} onChange={(e: any) => setStage(i, { lag: e.target.value })} /></td>
                  <td><button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} data-testid={'f01-stage-del-' + i} onClick={() => set('stages', stg.filter((_: any, j: any) => j !== i))}>×</button></td></tr>))}</tbody></table></div>
              {fieldErr('stages') ? <div className="c01-msg" data-testid="f01-err-stages">{fieldErr('stages')}</div> : null}
              <div className="c01-row" style={{ marginTop: 8 }}>
                <button type="button" className="btn sm" disabled={ro} data-testid="f01-stage-add" onClick={() => set('stages', [...stg, { vol: '', lag: '0' }])}>{T('ad_stage_add')}</button>
                <span className="c01-muted">{T('ad_stage_sum', { v: planN || '—', u: cur.volUnit })}</span> <span className="c01-chip warn">{api.t('ws.props.assumed')}</span>
              </div>
            </>);
          })() : null}
        </>
      );
    },
    links: () => {
      const L: any = linksOf(project, id, { cpm }), Lrows: any = L ? L.rows : [], nBase: any = baseFull.preds.length, na: any = <span className="c01-muted">—</span>;
      const lagBad: any = (v: any) => String(v).trim() === '' || Number.isNaN(+v) || Math.round(+v) !== +v;
      const typeName: any = (t: any) => T('lt_' + t);
      // Unit, Calendar, Condition and 2nd lag edit in place. ed = { lxKey, dirty, condKey, condMap, setCond }: lxKey names the Spider link row ('pred>succ|type'),
      // dirty = the row's type or lag is edited in this same Apply (its Spider cells wait: the day grid and the Spider source would be written twice)
      const srcCals: any = project.spiderSource ? (project.spiderSource.calendars || []).map((c: any) => String(c.Code)) : [];
      const lxAt: any = (k: any) => (cur.lx || {})[k] || {};
      const setLx: any = (k: any, f: any, v: any, orig: any) => { const o = { ...lxAt(k), [f]: v }; if (String(v) === String(orig)) delete o[f]; const lx = { ...cur.lx }; if (Object.keys(o).length) lx[k] = o; else delete lx[k]; set('lx', lx); };
      // a volume-lag row: the Lag column holds the lag as Spider has it (4000 units, 20 %) and the Unit column says which; the day grid lag is only its equivalent
      const volLag: any = (r: any, p: any, ed: any) => {
        if (!(r && r.lagType === 'Volume' && r.lagRaw != null)) return null;
        const k: any = ed.lxKey, v: any = lxAt(k).lagRaw !== undefined ? lxAt(k).lagRaw : r.lagRaw, bad: any = String(v).trim() === '' || Number.isNaN(+v);
        return <input className={'c01-in num' + (bad ? ' bad' : '') + (lxAt(k).lagRaw !== undefined ? ' edited' : '')} style={{ width: 70 }} value={v} disabled={ro || ed.dirty || !r.src} aria-label={T('lk_lag_h')} aria-invalid={bad} data-testid={p + 'lagraw-' + r.id + '-' + r.type} onChange={(e: any) => setLx(k, 'lagRaw', e.target.value, r.lagRaw)} />;
      };
      const calcCells: any = (r: any, p: any, ed: any = {}) => {
        const k: any = ed.lxKey, lx: any = k ? lxAt(k) : {}, can: any = !!(k && !ro && !ed.dirty && r && r.src), edited: any = (f: any) => (lx[f] !== undefined ? ' edited' : '');
        const vol: any = !!(r && r.lagType === 'Volume'), unitOk: any = can, condOk: any = !!(r && ed.condKey && !ro && !ed.dirty && ed.condMap && ed.condMap[ed.condKey] !== undefined);
        const cal: any = lx.calendar !== undefined ? lx.calendar : r && r.calendar, unit: any = lx.lagUnit !== undefined ? lx.lagUnit : r && r.lagUnit, l2: any = lx.lag2 !== undefined ? lx.lag2 : r && r.lag2 ? r.lag2.value : '';
        return (<>
          <td>{unitOk ? <><select className={'c01-in' + edited('lagUnit')} style={{ minWidth: vol ? 124 : 84 }} value={unit} aria-label={T('lk_unit')} data-testid={p + 'unit-' + r.id + '-' + r.type} onChange={(e: any) => setLx(k, 'lagUnit', e.target.value, r.lagUnit)}>{(vol ? VOLUME_UNITS : LAG_UNITS).map((u: any) => <option key={u} value={u}>{u}</option>)}{unit && !(vol ? VOLUME_UNITS : LAG_UNITS).includes(unit) ? <option value={unit}>{unit}</option> : null}</select>{!vol && r.lagRaw != null ? <span className="c01-muted" style={{ whiteSpace: 'nowrap' }}> · {r.lagRaw}</span> : null}</> : r && r.lagUnit ? r.lagUnit + (r.lagRaw != null && r.lagType !== 'Volume' ? ' · ' + r.lagRaw : '') : T('lk_unit_wd')}</td>
          <td>{can ? <select className={'c01-in' + edited('calendar')} style={{ minWidth: 84 }} value={cal || ''} aria-label={T('lk_cal')} data-testid={p + 'cal-' + r.id + '-' + r.type} onChange={(e: any) => setLx(k, 'calendar', e.target.value, r.calendar || '')}>{!cal ? <option value="">—</option> : null}{srcCals.map((c: any) => <option key={c} value={c}>{c}</option>)}{cal && !srcCals.includes(cal) ? <option value={cal}>{cal}</option> : null}</select> : (r && r.calendar) || na}</td>
          <td data-testid={r ? p + 'cond-' + r.id + '-' + r.type : undefined}>{condOk ? <select className={'c01-in' + (ed.condMap[ed.condKey] !== ed.condBase ? ' edited' : '')} style={{ minWidth: 84 }} value={ed.condMap[ed.condKey]} aria-label={T('lk_cond')} data-testid={p + 'cond-sel-' + r.id + '-' + r.type} onChange={(e: any) => ed.setCond(e.target.value)}>{['Always', 'Yes', 'No'].map((c: any) => <option key={c} value={c}>{c}</option>)}</select> : r ? <span title={T('lk_cond_why')}>{r.cond}</span> : na}</td>
          <td>{can ? <><input className={'c01-in num' + edited('lag2')} style={{ width: 56 }} value={l2} placeholder="—" aria-label={T('lk_lag2')} data-testid={p + 'lag2-' + r.id + '-' + r.type} onChange={(e: any) => setLx(k, 'lag2', e.target.value, r.lag2 ? r.lag2.value : '')} />{r.lag2 ? <span className="c01-muted"> {r.lag2.unit + (r.lag2.calendar ? ' · ' + r.lag2.calendar : '')}</span> : null}</> : r && r.lag2 ? r.lag2.value + ' ' + r.lag2.unit + (r.lag2.calendar ? ' · ' + r.lag2.calendar : '') : na}</td>
          <td title={T('engine_off')}>{na}</td>
          <td data-testid={r ? p + 'drive-' + r.id + '-' + r.type : undefined}>{r && r.drives != null ? (r.drives ? '● ' + T('yes') : '○ ' + T('no')) : na}</td>
          <td data-testid={r ? p + 'state-' + r.id + '-' + r.type : undefined}>{r ? T('lk_state_' + r.state) : na}</td></>);
      };
      const head: any = <thead><tr><th>{T('lk_activity')}</th><th>{T('type')}</th><th className="num">{T('lk_lag_h')}</th><th>{T('lk_unit')}</th><th>{T('lk_cal')}</th><th>{T('lk_cond')}</th><th>{T('lk_lag2')}</th><th>{T('lk_left')}</th><th>{T('lk_drive')}</th><th>{T('lk_state')}</th></tr></thead>;
      const offRows: any = Lrows.slice(nBase);
      const selOk: any = cur.preds.some((l: any) => l.id === selLink);
      const sxAt: any = (k: any) => (cur.sx || {})[k] || {};
      const setSx: any = (k: any, f: any, v: any, orig: any) => { const o = { ...sxAt(k), [f]: v }; if (String(v) === String(orig)) delete o[f]; const sx = { ...cur.sx }; if (Object.keys(o).length) sx[k] = o; else delete sx[k]; set('sx', sx); };
      const succEd: any = (s: any, l: any, r: any) => ({ lxKey: r && id + '>' + s.id + '|' + r.type, dirty: Object.keys(sxAt(s.id + '|' + (l.type || 'FS'))).length > 0, condKey: s.id + '|' + (l.type || 'FS'), condMap: cur.cond, condBase: baseFull.cond[s.id + '|' + (l.type || 'FS')], setCond: (v: any) => set('cond', { ...cur.cond, [s.id + '|' + (l.type || 'FS')]: v }) });
      const succRows: any = succs.flatMap((s: any) => { const X = linksOf(project, s.id, { cpm }), mine = s.preds.filter((x: any) => x.id === id); return mine.map((l: any) => ({ s, l, r: X ? X.rows.find((r: any) => r.id === id && r.type === (l.type || 'FS')) || null : null, tid: mine.length > 1 ? s.id + '-' + (l.type || 'FS') : s.id })); });
      return (
        <>
          <h3>{T('page_links')}<small>{T('links_hint')}</small></h3>
          {resolveNote}
          <div className="c01-lbl" style={{ margin: '4px 0 6px' }} data-testid="f01-preds-hd">{T('lk_preds')} · {cur.preds.length + offRows.length}</div>
          {cur.preds.length + offRows.length ? <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-preds">{head}
            <tbody>{cur.preds.map((l: any, i: any) => {
              const pa: any = project.activities.find((a: any) => a.id === l.id), r: any = i < nBase && baseFull.preds[i].id === l.id ? Lrows[i] : null;
              const upd: any = (patch: any) => set('preds', cur.preds.map((x: any, j: any) => (j === i ? { ...x, ...patch } : x)));
              const bad: any = lagBad(l.lag), ed: any = { lxKey: r && l.id + '>' + id + '|' + r.type, dirty: !r || l.type !== baseFull.preds[i].type || String(l.lag) !== String(baseFull.preds[i].lag), condKey: l.id + '|' + l.type, condMap: cur.pcond, condBase: baseFull.pcond[l.id + '|' + l.type], setCond: (v: any) => set('pcond', { ...cur.pcond, [l.id + '|' + l.type]: v }) };
              return (<tr key={i} data-testid={r ? 'f01-lk-' + r.id + '-' + r.type : undefined} className={selLink === l.id ? 'c01-sel-row' : undefined}>
                <td><label className="c01-row" style={{ flexWrap: 'nowrap', gap: 6 }}><input type="radio" name="f01-linksel" checked={selLink === l.id} disabled={ro} data-testid={'f01-link-sel-' + l.id} aria-label={T('lk_pick', { id: l.id })} onChange={() => setSelLink(l.id)} /><span className="c01-mono">{l.id}</span><span className="c01-muted">{pa ? pa.name : '?'}</span></label></td>
                <td><select className="c01-in" style={{ minWidth: 128 }} value={l.type} disabled={ro} aria-label={T('type')} onChange={(e: any) => upd({ type: e.target.value })}>{['FS', 'SS', 'FF', 'SF'].map((x: any) => <option key={x} value={x}>{typeName(x)}</option>)}</select></td>
                <td>{volLag(r, 'f01-lk-', ed) || <input className={'c01-in num' + (bad ? ' bad' : '')} style={{ width: 70 }} value={l.lag} disabled={ro} aria-label={T('lag_wd')} aria-invalid={bad} data-testid={'f01-lag-' + l.id} onChange={(e: any) => upd({ lag: e.target.value })} />}</td>
                {calcCells(r, 'f01-lk-', ed)}</tr>);
            })}
            {offRows.map((r: any, i: any) => (<tr key={'off' + i} data-testid={'f01-lk-' + r.id + '-' + r.type}><td className="c01-mono">{r.id}</td><td>{typeName(r.type)}</td><td className="num">{r.lag}</td>{calcCells(r, 'f01-lk-')}</tr>))}</tbody></table></div>
            : <div className="c01-box" data-testid="f01-preds-empty"><b>{T('lk_empty', { id })}</b><div className="c01-muted">{T('lk_empty_hint')}</div><button type="button" className="btn sm" style={{ marginTop: 8 }} disabled={ro} data-testid="f01-lk-add" onClick={() => { const el = document.querySelector('[data-testid="f01-addpred"]'); if (el) (el as any).focus(); }}>{T('lk_add')}</button></div>}
          {cur.preds.some((l: any) => lagBad(l.lag)) ? <div className="c01-msg" data-testid="f01-lag-err">{T('lk_lag_err')}</div> : null}
          {fieldErr('preds') && !cur.preds.some((l: any) => lagBad(l.lag)) ? <div className="c01-msg">{fieldErr('preds')}</div> : null}
          {['pcond', 'lx', 'sx'].map((f: any) => (fieldErr(f) ? <div className="c01-msg" key={f} data-testid={'f01-err-' + f}>{fieldErr(f)}</div> : null))}
          <div className="c01-row" style={{ marginTop: 8 }}>
            <select className="c01-in" style={{ width: 240 }} value="" disabled={ro} data-testid="f01-addpred" aria-label={T('add_pred')} onChange={(e: any) => { if (e.target.value) { set('preds', [...cur.preds, { id: e.target.value, type: 'FS', lag: '0' }]); setSelLink(e.target.value); } }}>
              <option value="">{T('add_pred')}</option>{project.activities.filter((a: any) => a.id !== id && !cur.preds.some((l: any) => l.id === a.id)).map((a: any) => <option key={a.id} value={a.id}>{a.id + ' · ' + a.name}</option>)}
            </select>
            <button type="button" className="btn sm" disabled={ro || !selOk} data-testid="f01-link-remove" onClick={() => { set('preds', cur.preds.filter((l: any) => l.id !== selLink)); setSelLink(null); }}>{T('lk_remove')}</button>
            {ro || selOk ? null : <span className="c01-muted" data-testid="f01-link-remove-why">{T('lk_remove_why')}</span>}
          </div>
          <div className="c01-muted" data-testid="f01-lk-note" style={{ marginTop: 6 }}>{T('lk_computed')} <span className="c01-new">{T('new_chip')}</span> {T('lk_new_cols')} · {T('lk_rem')}: <span data-testid="f01-off-remainingLag" className="c01-muted">{T('engine_off')}</span></div>
          <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('succs')} · {succRows.length}</div>
          {succRows.length ? <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-succs">{head}
            <tbody>{succRows.map(({ s, l, r, tid }: any) => (<tr key={tid} data-testid={'f01-sk-' + tid}>
              <td><button type="button" className="c01-chip" onClick={() => pick(s.id)} aria-label={T('lk_goto', { id: s.id })}>{s.id}</button> <span className="c01-muted">{s.name}</span></td>
              <td>{(() => { const ty = l.type || 'FS', sk = s.id + '|' + ty, pt = sxAt(sk); return (<select className={'c01-in' + (pt.type !== undefined ? ' edited' : '')} style={{ minWidth: 128 }} value={pt.type !== undefined ? pt.type : ty} disabled={ro} aria-label={T('type') + ' ' + s.id} data-testid={'f01-sk-type-' + tid} onChange={(e: any) => setSx(sk, 'type', e.target.value, ty)}>{['FS', 'SS', 'FF', 'SF'].map((x: any) => <option key={x} value={x}>{typeName(x)}</option>)}</select>); })()}</td>
              <td className="num">{volLag(r, 'f01-sk-', succEd(s, l, r)) || (() => { const ty = l.type || 'FS', sk = s.id + '|' + ty, pt = sxAt(sk), v = pt.lag !== undefined ? pt.lag : String(l.lag || 0); return (<input className={'c01-in num' + (lagBad(v) ? ' bad' : '') + (pt.lag !== undefined ? ' edited' : '')} style={{ width: 70 }} value={v} disabled={ro} aria-label={T('lag_wd') + ' ' + s.id} aria-invalid={lagBad(v)} data-testid={'f01-sk-lag-' + tid} onChange={(e: any) => setSx(sk, 'lag', e.target.value, String(l.lag || 0))} />); })()}</td>
              {calcCells(r, 'f01-sk-', succEd(s, l, r))}</tr>))}</tbody></table></div>
            : <span className="c01-muted">—</span>}
          <div style={{ marginTop: 12 }}><button type="button" className="btn sm" data-testid="f01-link-diagram" onClick={() => api.open('F55', { view: 'neighbours', id })}>{T('lk_diagram')}</button></div>
        </>
      );
    },
    resources: () => {
      const assigned: any = (project.resources || []).filter((r: any) => cur.asg[r.id] || (+cur.req[r.id] || 0) > 0), free: any = (project.resources || []).filter((r: any) => !assigned.includes(r));
      const pickOk: any = assigned.some((r: any) => r.id === selRes), noVolDur: any = !(((+cur.volume || 0) - (+cur.volDone || 0)) > 0) || !(+cur.dur > 0);
      const vlMode: any = varLoadMode(project), vl: any = varLoadModel(project, id, cur, vlMode), vlOf: any = (rid: any) => vl.rows.find((x: any) => x.rid === rid);
      const crewAll: any = CR.readCrews(project), crewFree: any = crewAll.filter((c: any) => !cur.crews.includes(c.code));
      const calc: any = (rid: any, kind: any) => {
        setCalcBusy(kind); setCalcMsg('');
        setTimeout(() => { // one tick later, so the Calculating state paints before the numbers land
          const r: any = calcAssignment(project, id, cur, rid, kind);
          setCalcBusy('');
          if (!r.ok) { setCalcMsg(T('res_calc_failed')); return; }
          const v: any = Math.round(r.value * 1e4) / 1e4;
          setAsg(rid, kind === 'workload' ? { load: String(v) } : { prod: String(v) });
          setCalcMsg(kind + ' ' + rid + ' = ' + v + (r.warnings.includes('over100') ? ' · ' + T('res_calc_over') : ''));
        }, 0);
      };
      const cellBad: any = (rid: any, k: any) => { const es = errs.length ? errs : trial.errors; return es.some((x: any) => x.field === 'asg.' + rid || x.field === 'asg.' + rid + '.' + k); };
      const cell: any = (rid: any, k: any, o: any = {}) => <input className={'c01-in num' + (cellBad(rid, k) ? ' bad' : '')} aria-invalid={cellBad(rid, k)} style={{ width: o.w || 62 }} data-testid={'f01-asg-' + k + '-' + rid} value={(cur.asg[rid] || ASG0)[k]} disabled={ro} aria-label={T('res_' + k.toLowerCase()) + ' ' + rid} onChange={(e: any) => setAsg(rid, { [k]: e.target.value })} />;
      const teamSel: any = (rid: any) => { const row = cur.asg[rid] || ASG0, n = Math.max(1, Math.ceil(+cur.req[rid] || 1), +row.team || 0); return (
        <select className="c01-in" style={{ width: 62 }} data-testid={'f01-asg-team-' + rid} value={row.team} disabled={ro} aria-label={T('res_team') + ' ' + rid} onChange={(e: any) => setAsg(rid, { team: e.target.value })}>
          <option value="">—</option>{Array.from({ length: n }, (_: any, i: any) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}</select>); };
      return (
        <>
          <h3>{T('page_resources')}<small data-testid="f01-res-count">{T('res_count', { n: assigned.length })}</small><small>{T('res_hint')}</small></h3>
          <div className="c01-row" style={{ margin: '4px 0 8px' }} data-testid="f01-res-bar">
            <button type="button" className="btn sm" disabled={ro || !free.length} aria-expanded={addOpen} data-testid="f01-add-asg" onClick={() => setAddOpen((o: any) => !o)}>{T('res_add')}</button>
            {addOpen && !ro && free.length ? <select className="c01-in" style={{ width: 200 }} value="" data-testid="f01-addres" aria-label={T('res_add')} onChange={(e: any) => { if (e.target.value) { set('req', { ...cur.req, [e.target.value]: '1' }); setSelRes(e.target.value); setAddOpen(false); } }}>
              <option value="">{T('res_add')}</option>{free.map((r: any) => <option key={r.id} value={r.id}>{r.id + ' · ' + r.name}</option>)}
            </select> : null}
            <button type="button" className="btn sm" disabled={ro || !pickOk} data-testid="f01-asg-remove" onClick={() => { const { [selRes]: gone, ...rest } = cur.asg; setForm({ ...cur, req: { ...cur.req, [selRes]: '' }, asg: rest }); setMsg(''); setSelRes(null); }}>{T('res_remove')}</button>
            {ro ? null : <>
              <button type="button" className="btn sm" disabled={!pickOk || !!calcBusy} data-testid="f01-calc-workload" onClick={() => calc(selRes, 'workload')}>{T('res_workload')}</button>
              <button type="button" className="btn sm" disabled={!pickOk || noVolDur || !!calcBusy} data-testid="f01-calc-productivity" onClick={() => calc(selRes, 'productivity')}>{T('res_productivity')}</button></>}
            <label className="c01-row" style={{ marginLeft: 'auto', gap: 6 }}>{T('vl_label')} <select className="c01-in" style={{ width: 'auto', minWidth: 150 }} value={vlMode} disabled={ro} data-testid="f01-var-mode" aria-label={T('vl_label')} title={T('vl_help')} onChange={(e: any) => api.setExt('F18', normalizeRcsOptions({ ...(api.ext('F18') || {}), varLoad: e.target.value }), T('vl_label'))}>{VAR_LOAD_MODES.map((v: any) => <option key={v} value={v}>{T('vl_' + v)}{v === 'spider' ? ' · ' + T('vl_rec') : ''}</option>)}</select></label>
            <label className="c01-check"><input type="checkbox" data-testid="f01-use-production" checked={prodOn} disabled={ro} title={T('prod_help')} aria-label={T('prod_label')} onChange={(e: any) => setProdOn(e.target.checked)} />{T('prod_label')}</label>
            {prodOn ? null : <span className="c01-chip dash" data-testid="f01-prod-off" title={T('prod_help')}>{T('engine_off')}</span>}
            {vlMode === 'off' ? <span className="c01-chip dash" data-testid="f01-var-off" title={T('res_var_warn')}>{T('engine_off')}</span> : null}
          </div>
          {ro ? <div className="c01-muted" data-testid="f01-res-ro">{T('res_ro')}</div> : !pickOk ? <div className="c01-muted" data-testid="f01-res-why">{T('res_pick_why')}</div> : noVolDur ? <div className="c01-muted" data-testid="f01-prod-why">{T('res_prod_why')}</div> : null}
          <div style={{ overflowX: 'auto' }}>
            <table className="c01-tbl vl" data-testid="f01-res"><thead><tr><th>{T('resource')}</th><th className="num">{T('res_number')}</th><th className="num">{T('res_load')}</th><th className="num">{T('res_prod')}</th><th>{T('res_variable')}</th><th className="num">{T('res_numbermin')}</th><th>{T('res_team')}</th><th>{T('res_assigned_as')}</th><th className="num">{T('res_loadmin')}</th><th>{T('res_effect')} <span className="c01-new">{api.t('ws.props.tag_new')}</span></th><th>{T('res_typekey')}</th></tr></thead>
              <tbody>{assigned.map((r: any) => {
                const row: any = cur.asg[r.id] || ASG0, sug: any = RM.suggestTypeKey(project, id, r.id), crewed: any = !base.asg[r.id] && (+base.req[r.id] || 0) > 0;
                return (<tr key={r.id} data-testid={'f01-asgrow-' + r.id} className={selRes === r.id ? 'c01-sel-row' : undefined}><td><label className="c01-row" style={{ flexWrap: 'nowrap', gap: 6 }}><input type="radio" name="f01-ressel" checked={selRes === r.id} disabled={ro} data-testid={'f01-ressel-' + r.id} aria-label={T('res_pick', { id: r.id })} onChange={() => setSelRes(r.id)} /><span>{r.name} <span className="c01-mono c01-muted">{r.id}</span></span></label>{crewed ? <span className="c01-muted"> · {T('res_crew_from')}</span> : null}</td>
                  <td className="num"><input className={'c01-in num' + (fieldErr('req.' + r.id) ? ' bad' : '')} style={{ width: 70 }} data-testid={'f01-req-' + r.id} value={cur.req[r.id]} disabled={ro} aria-label={r.id} onChange={(e: any) => setReq(r.id, e.target.value)} /></td>
                  <td className="num">{cell(r.id, 'load')}</td>
                  <td className="num">{cell(r.id, 'prod')}</td>
                  <td><input type="checkbox" data-testid={'f01-asg-variable-' + r.id} checked={!!row.variable} disabled={ro} aria-label={T('res_variable') + ' ' + r.id} onChange={(e: any) => setAsg(r.id, { variable: e.target.checked })} /></td>
                  <td className="num">{cell(r.id, 'numberMin')}</td>
                  <td>{teamSel(r.id)}</td>
                  <td>{(() => {
                    const opt: any = crewed ? null : assignAsOptions(project, r.id, cur.crews), usedCrew: any = crewed ? crewAll.find((c: any) => cur.crews.includes(c.code) && c.members.some((m: any) => m.kind === 'P' || m.code === r.id)) : null, asKind: any = usedCrew && usedCrew.members.length === 1 && usedCrew.members[0].kind === 'P' ? 'skill' : crewed ? 'crew' : 'res', none: any = !opt || (!opt.crew.length && !opt.skill.length);
                    const move: any = (kind: any) => { const code = opt[kind][0], { [r.id]: gone, ...rest } = cur.asg; setForm({ ...cur, crews: [...cur.crews, code], req: { ...cur.req, [r.id]: '' }, asg: rest }); setMsg(T('res_as_moved', { res: r.id, kind: T('as_' + kind).toLowerCase(), code })); setSelRes(null); };
                    return <select className="c01-in" style={{ width: 96 }} data-testid={'f01-asg-kind-' + r.id} value={asKind} disabled={ro || crewed || none} title={crewed ? T('res_as_why') : none ? T('res_as_none') : undefined} aria-label={T('res_assigned_as') + ' ' + r.id} onChange={(e: any) => { if (e.target.value !== 'res') move(e.target.value); }}>
                      <option value="res">{T('as_resource')}</option><option value="crew" disabled={!crewed && !(opt && opt.crew.length)}>{T('as_crew')}</option><option value="skill" disabled={!crewed && !(opt && opt.skill.length)}>{T('as_skill')}</option></select>; })()}</td>
                  <td className="num">{cell(r.id, 'loadMin')}</td>
                  <td>{(() => { const st = (vlOf(r.id) || { state: 'fixed' }).state, chip = <span className={'c01-chip sym' + (st === 'applied' ? ' ok' : st === 'stored' ? ' warn' : ' dash')} data-testid={'f01-eff-' + r.id} title={st === 'stored' ? T('engine_off') : undefined}>{T('eff_' + st)}</span>; return st === 'stored' ? <span data-testid={'f01-asg-varoff-' + r.id}>{chip}</span> : chip; })()}</td>
                  <td>{cell(r.id, 'typeKey', { w: 90 })}{!row.typeKey && sug ? <button type="button" className="btn sm ghost" disabled={ro} data-testid={'f01-asg-suggest-' + r.id} onClick={() => setAsg(r.id, { typeKey: sug })}>{T('res_suggest', { key: sug })}</button> : null}</td>
                </tr>);
              })}{assigned.length ? null : <tr><td colSpan={11} className="c01-muted">{T('res_none')}</td></tr>}</tbody></table>
          </div>
          {vl.stored ? <div className="c01-banner" role="status" data-testid="f01-var-warn">{T('res_var_warn')}</div> : null}
          {assigned.some((r: any) => { const x = cur.asg[r.id] || ASG0; return !x.variable && (String(x.numberMin).trim() || String(x.loadMin).trim()); }) ? <div className="c01-muted" data-testid="f01-min-hint">{T('min_hint')}</div> : null}
          {vl.rows.filter((x: any) => x.range).map((x: any) => (
            <div key={x.rid} className="c01-rng" data-testid={'f01-range-' + x.rid}>
              <div className="c01-lbl">{T('range_hd', { res: x.rid, act: id })} <span className="c01-chip ok">{api.t('ws.props.tag_new')}</span></div>
              <table className="c01-tbl"><thead><tr><th>{T('range_setting')}</th><th className="num">{T('range_numload')}</th><th className="num">{T('range_units')}</th><th className="num">{T('range_dur', { w: Math.round(x.range.full.dur * x.range.full.units * 10) / 10 })}</th></tr></thead>
                <tbody>
                  <tr><td>{T('range_full')}</td><td className="num">{x.range.full.number} × {x.range.full.load} %</td><td className="num">{x.range.full.units}</td><td className="num">{x.range.full.dur} d</td></tr>
                  <tr><td>{T('range_min')}</td><td className="num">{x.range.min.number} × {x.range.min.load} %</td><td className="num">{x.range.min.units}</td><td className="num"><b>{x.range.min.dur} d</b></td></tr>
                </tbody></table>
              <div className="c01-muted">{T(vlMode === 'off' ? 'range_note' : 'range_note_' + vlMode)}</div>
            </div>))}
          {assigned.map((r: any) => { const e = (errs.length ? errs : trial.errors).find((x: any) => x.field === 'asg.' + r.id || x.field.startsWith('asg.' + r.id + '.')); return e ? <div key={r.id} className="c01-msg err" role="alert" data-testid={'f01-asg-err-' + r.id}>{assigned.length > 1 ? <span className="c01-mono">{r.id} </span> : null}{e.key ? T(e.key, e.params) : e.msg}</div> : null; })}
          {fieldErr('req') ? <div className="c01-msg">{fieldErr('req')}</div> : null}
          {calcBusy ? <div className="c01-box" role="status" aria-busy="true" data-testid="f01-calc-loading" style={{ marginTop: 6 }}><div className="c01-muted">{T('res_calc_' + calcBusy)}</div><div className="c01-skel" /><div className="c01-skel short" /></div> : null}
          {msg ? <div className="c01-muted" role="status" data-testid="f01-res-msg" style={{ marginTop: 6 }}>{msg}</div> : null}
          {calcMsg ? <div className="c01-muted" data-testid="f01-calc-msg" style={{ marginTop: 6 }}>{calcMsg}</div> : null}
          <div className="c01-muted" style={{ marginTop: 6 }}><span className="c01-new">{T('new_chip')}</span> {T('res_new_note')}</div>
          <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('res_crews')}</div>
          <div className="c01-row">{cur.crews.map((c: any) => <span key={c} className="c01-chip" data-testid={'f01-crew-' + c}>{c}<button type="button" className="x" disabled={ro} aria-label={T('remove') + ' ' + c} data-testid={'f01-crew-remove-' + c} onClick={() => set('crews', cur.crews.filter((x: any) => x !== c))}>×</button></span>)}{cur.crews.length ? null : <span className="c01-muted">—</span>}
            <select className="c01-in" style={{ width: 200 }} value="" disabled={ro || !crewFree.length} data-testid="f01-addcrew" aria-label={T('res_crew_add')} onChange={(e: any) => e.target.value && set('crews', [...cur.crews, e.target.value])}>
              <option value="">{T('res_crew_add')}</option>{crewFree.map((c: any) => <option key={c.code} value={c.code}>{c.code + (c.name ? ' · ' + c.name : '')}</option>)}
            </select></div>
        </>
      );
    },
    production: () => (
      <>
        <h3>{T('page_production')}<small>{T('prod_head')}</small></h3>
        <div className="c01-lbl" style={{ margin: '4px 0 6px' }}>{T('prod_derived')}</div>
        <table className="c01-tbl" data-testid="f01-prod-derived"><thead><tr><th>{T('resource')}</th><th className="num">{T('prod_workload')}</th><th className="num">{T('units')}</th></tr></thead>
          <tbody>{assignedRes.filter((r: any) => (+cur.req[r.id] || 0) > 0).map((r: any) => { const u = +cur.req[r.id], ld = (cur.asg[r.id] || ASG0).load, load = ld === '' || !(+ld > 0) ? 100 : +ld;
            return <tr key={r.id} data-testid={'f01-prod-row-' + r.id}><td><span className="c01-mono">{r.id}</span> {r.name}</td><td className="num" data-testid={'f01-prod-h-' + r.id}>{r2(hrsOf(cur.dur) * u * load / 100)}</td><td className="num">{u}</td></tr>; })}</tbody></table>
        <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('ev_title')} <span className="c01-muted" data-testid="f01-ev-ref">{T('ev_ref')}</span><span className="c01-muted"> · {T('ev_hint')}</span></div>
        <table className="c01-tbl" data-testid="f01-events"><thead><tr><th>{T('resource')}</th><th>{T('ev_kind')}</th><th>{T('ev_date')}</th><th className="num">{T('ev_offset')}</th><th className="num">{T('ev_delta')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{cur.prodEvents.map((e: any, i: any) => (
            <tr key={i} data-testid={'f01-ev-row-' + i}><td>{resSel('prodEvents', 'ev', i, 'rid')}</td>
              <td><select className="c01-in" style={{ width: 110 }} data-testid={'f01-ev-kind-' + i} value={e.kind} disabled={ro} aria-label={T('ev_kind')} onChange={(ev: any) => rowSet('prodEvents', i, { kind: ev.target.value })}>{['start', 'finish', 'date'].map((k: any) => <option key={k} value={k}>{T('ev_k_' + k)}</option>)}</select></td>
              <td><input className="c01-in" type="date" data-testid={'f01-ev-date-' + i} value={e.date} disabled={ro || e.kind !== 'date'} aria-label={T('ev_date')} onChange={(ev: any) => rowSet('prodEvents', i, { date: ev.target.value })} /></td>
              <td className="num">{rcell('prodEvents', 'ev', i, 'offset', { disabled: e.kind === 'date' })}</td><td className="num">{rcell('prodEvents', 'ev', i, 'delta')}</td>
              <td><button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} data-testid={'f01-ev-del-' + i} onClick={() => rowDel('prodEvents', i)}>×</button></td></tr>))}
            {cur.prodEvents.length ? null : <tr><td colSpan={6} className="c01-muted" data-testid="f01-ev-empty">{T('ev_none')}</td></tr>}</tbody></table>
        {fieldErr('prodEvents') ? <div className="c01-msg" data-testid="f01-err-prodEvents">{fieldErr('prodEvents')}</div> : null}
        <div className="c01-row" style={{ marginTop: 8 }}><button type="button" className="btn sm" disabled={ro || !assignedRes.length} data-testid="f01-ev-add" onClick={() => set('prodEvents', [...cur.prodEvents, { id: '', rid: assignedRes[0].id, kind: 'start', date: '', offset: '0', delta: '1' }])}>{T('ev_add')}</button>{assignedRes.length ? null : <span className="c01-muted">{T('res_none')}</span>}</div>
      </>
    ),
    costs: () => {
      const rows: any = Object.entries(act.req || {}).filter(([, u]: any) => u > 0).map(([r, u]: any) => { const res = (project.resources || []).find((x: any) => x.id === r) || {}; return { r, u, rate: res.rate || 0, cost: u * (res.rate || 0) * act.dur }; });
      const costRows: any = costComps(project).length ? memo('cost', [project, cpm, id, JSON.stringify([cur.costEntries, cur.req, cur.asg, cur.dur])], () => costComponentRows(tp, id, cur.costEntries, cpm && cpm.S && tp.ext && tp.ext.F32 ? calcModel(tp.ext.F32, costCtx(), { materials: tp.ext.F59 || null }) : null)) : [];
      // the component's own entry (the activity itself, no resource): typing into an empty cell creates it, the entries list below shows it too
      const setCompEntry: any = (c: any, f: any, v: any) => { if (c.entry >= 0) rowSet('costEntries', c.entry, { [f]: v }); else if (String(v).trim() !== '') set('costEntries', [...cur.costEntries, { id: '', comp: c.id, res: '', fix: '0', hour: '', vol: '', volume: '', fact: '', [f]: v }]); };
      const ccIn: any = (c: any, f: any) => { const In = f === 'fix' ? GroupIn : 'input'; return c.calculated ? <span className="c01-muted" title={T('cc_calculated')}>—</span> : <In className="c01-in num" style={{ width: f === 'fix' ? 96 : 64 }} data-testid={'f01-cc-' + f + '-' + c.id} value={c[f]} disabled={ro} aria-label={T('ce_' + f) + ' ' + c.code} onChange={(e: any) => setCompEntry(c, f, e.target.value)} />; };
      return (
        <>
          <h3>{T('page_costs')}<small data-testid="f01-cc-count">{T('cc_count', { n: costRows.length })}</small></h3>
          {costRows.length ? <>
            <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-ccomps"><thead><tr><th>{T('ce_comp')}</th><th className="num">{T('cc_from_res')}</th><th className="num">{T('ce_fix')}</th><th className="num">{T('ce_hour')}</th><th className="num">{T('ce_vol')}</th><th>{T('cc_centre')}</th><th className="num">{T('total')}</th></tr></thead>
              <tbody>{costRows.map((c: any) => (
                <tr key={c.id} data-testid={'f01-cc-row-' + c.id}><td><span className="c01-mono">{c.code}</span> {c.name !== c.code ? c.name : ''}</td>
                  <td className="num" data-testid={'f01-cc-fromres-' + c.id}>{n2(c.fromRes)}</td>
                  <td className="num">{ccIn(c, 'fix')}</td><td className="num">{ccIn(c, 'hour')}</td><td className="num">{ccIn(c, 'vol')}</td>
                  <td>{centreBadge(c.id)}</td>
                  <td className="num" data-testid={'f01-cc-total-' + c.id}>{c.total == null ? '—' : n2(c.total)}</td></tr>))}</tbody></table></div>
            <div className="c01-muted" style={{ marginTop: 6 }}><span className="c01-new">{T('new_chip')}</span> {T('cc_comp_note')}</div>
          </> : f32 ? <div className="c01-muted" data-testid="f01-cc-none">{T('cc_none')}</div> : null}
          <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('page_resources')}<span className="c01-muted"> · {T('cost_hint')}</span></div>
          <table className="c01-tbl" data-testid="f01-costs"><thead><tr><th>{T('resource')}</th><th className="num">{T('units')}</th><th className="num">{T('rate_d')}</th><th className="num">{T('days')}</th><th className="num">{T('cost')}</th></tr></thead>
            <tbody>{rows.map((x: any) => <tr key={x.r}><td>{x.r}</td><td className="num">{x.u}</td><td className="num">{money(x.rate)}</td><td className="num">{act.dur}</td><td className="num">{money(x.cost)}</td></tr>)}
              <tr><td colSpan={4}><b>{T('total')}</b></td><td className="num" data-testid="f01-cost-total"><b>{money(rows.reduce((s: any, x: any) => s + x.cost, 0))}</b></td></tr></tbody></table>
          {f32 ? <>
            <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('ce_title')}<span className="c01-muted"> · {T('ce_hint')}</span></div>
            <div className="c01-row" style={{ marginBottom: 6 }}><span className="c01-seg" role="radiogroup" aria-label={T('cc_view')} data-testid="f01-cc-mode">{['applied', 'ignored'].map((m: any) => <button type="button" key={m} role="radio" aria-checked={ccMode === m} className={ccMode === m ? 'on' : ''} data-testid={'f01-cc-' + m} onClick={() => setCcMode(m)}>{T('centre_' + m)}</button>)}</span><span className="c01-muted">{T('cc_note')} <span className="c01-chip warn">{api.t('ws.props.assumed')}</span></span></div>
            <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-centries"><thead><tr><th>{T('ce_comp')}</th><th>{T('ce_res')}</th><th className="num">{T('ce_fix')}</th><th className="num">{T('ce_hour')}</th><th className="num">{T('ce_vol')}</th><th className="num">{T('ce_volume')}</th><th className="num">{T('ce_fact')}</th><th>{T('ce_centre')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{cur.costEntries.map((e: any, i: any) => ({ e, i })).filter(({ e }: any) => (costCentreOf(project, e.comp) || { mode: 'applied' }).mode === ccMode).map(({ e, i }: any) => (
                <tr key={i} data-testid={'f01-ce-row-' + i}>
                  <td><select className="c01-in" style={{ width: 150 }} data-testid={'f01-ce-comp-' + i} value={e.comp} disabled={ro} aria-label={T('ce_comp')} onChange={(ev: any) => rowSet('costEntries', i, { comp: ev.target.value })}>{entryComps.map((c: any) => <option key={c.id} value={c.id}>{compName(c.id)}</option>)}{entryComps.some((c: any) => c.id === e.comp) ? null : <option value={e.comp}>{compName(e.comp)}</option>}</select></td>
                  <td>{resSel('costEntries', 'ce', i, 'res', T('ce_activity'))}</td>
                  <td className="num">{rcell('costEntries', 'ce', i, 'fix', { group: true, w: 96 })}</td><td className="num">{rcell('costEntries', 'ce', i, 'hour')}</td><td className="num">{rcell('costEntries', 'ce', i, 'vol')}</td><td className="num">{rcell('costEntries', 'ce', i, 'volume')}</td><td className="num">{rcell('costEntries', 'ce', i, 'fact')}</td>
                  <td>{centreBadge(e.comp)}</td>
                  <td><button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} data-testid={'f01-ce-del-' + i} onClick={() => rowDel('costEntries', i)}>×</button></td></tr>))}
                {cur.costEntries.some((e: any) => (costCentreOf(project, e.comp) || { mode: 'applied' }).mode === ccMode) ? null : <tr><td colSpan={9} className="c01-muted" data-testid="f01-ce-empty">{T('ce_none')}</td></tr>}</tbody></table></div>
            {fieldErr('costEntries') ? <div className="c01-msg" data-testid="f01-err-costEntries">{fieldErr('costEntries')}</div> : null}
            <div className="c01-row" style={{ marginTop: 8 }}><button type="button" className="btn sm" disabled={ro || !entryComps.length} data-testid="f01-ce-add" onClick={() => { const c0 = entryComps.find((c: any) => (costCentreOf(project, c.id) || { mode: 'applied' }).mode === ccMode) || entryComps[0]; setCcMode((costCentreOf(project, c0.id) || { mode: 'applied' }).mode); set('costEntries', [...cur.costEntries, { id: '', comp: c0.id, res: '', fix: '0', hour: '', vol: '', volume: '', fact: '' }]); }}>{T('ce_add')}</button>{entryComps.length ? null : <span className="c01-muted">{T('ce_no_comps')}</span>}</div>
            {costFormulaComps(project).length ? <>
              <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('cf_title')}<span className="c01-muted"> · {T('cf_hint')}</span></div>
              <table className="c01-tbl" data-testid="f01-cformulas"><tbody>{costFormulaComps(project).map((c: any) => <tr key={c.id}><td>{compName(c.id)}</td><td className="c01-mono">{c.formula || (c.spiderByFormula ? T('cf_spider') : '')}</td><td>{centreBadge(c.id)}</td></tr>)}</tbody></table>
            </> : null}
          </> : null}
          <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('crash')}</div>
          <div className="c01-grid">{fld('crashCut', inp('crashCut', { num: true }), { noMsg: true })}{fld('crashCost', inp('crashCost', { num: true }), { noMsg: true })}</div>
          {fieldErr('crash') ? <div className="c01-msg">{fieldErr('crash')}</div> : null}
        </>
      );
    },
    materials: () => matPage(false),
    materialSets: () => matPage(true),
    userFields: () => (
      <>
        <h3>{T('page_userFields')}<small>{T('uf_hint')}</small></h3>
        {ufBase.length ? <table className="c01-tbl" data-testid="f01-uf"><thead><tr><th>{T('uf_code')}</th><th>{T('f_name')}</th><th>{T('type')}</th><th>{T('value')}</th></tr></thead>
          <tbody>{ufBase.map((r: any) => <tr key={r.code}><td className="c01-mono">{r.code}</td><td>{r.name}</td><td>{r.type}{r.byFormula ? ' · ' + T('formula') : ''}</td>
            <td>{r.byFormula ? <span className="c01-mono" data-testid={'f01-uf-' + r.code} title={r.formula}>{r.error ? <span className="c01-msg">{r.error}</span> : r.display}</span>
              : r.type === 'enum' || r.type === 'signal' ? <select className="c01-in" data-testid={'f01-uf-' + r.code} value={cur.uf[r.code] ?? ''} disabled={ro} onChange={(e: any) => set('uf', { ...cur.uf, [r.code]: e.target.value })}><option value="" />{r.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                : <input className="c01-in" data-testid={'f01-uf-' + r.code} type={r.type === 'date' ? 'date' : 'text'} value={cur.uf[r.code] ?? ''} disabled={ro} onChange={(e: any) => set('uf', { ...cur.uf, [r.code]: e.target.value })} />}</td></tr>)}</tbody></table> : <p className="c01-muted">{T('no_uf')}</p>}
        <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => api.open('F49')}>{T('open_f49')}</button>
      </>
    ),
    switch: () => {
      const roles: any = ufBase.filter((r: any) => r.role === 'switch').concat(ufBase.filter((r: any) => r.role === 'cost'));
      const isSw: any = cur.dph === 'Switch', isTr: any = cur.dph === 'Trigger', outs: any = isSw || isTr ? SW.outgoing(project, id) : [];
      return (
        <>
          <h3>{T('page_switch')}</h3>
          {!isSw && !isTr ? <p className="c01-muted" data-testid="f01-sw-not">{T('sw_not')}</p> : null}
          {isSw ? <div className="c01-grid">
            {fld('swMode', seg('swMode', [['manual', T('sw_manual')], ['formula', T('sw_formula_mode')]]), { label: T('page_switch') })}
            {cur.swMode === 'manual' ? fld('swState', seg('swState', [['Yes', 'Yes'], ['No', 'No']]), { label: T('sw_state') }) : fld('swFormula', inp('swFormula', { ph: 'Progress(A1) > 50' }), { span: 2 })}
            {fld('swNow', <div className="c01-ro" data-testid="f01-sw-now">{base.swState}</div>, { label: T('sw_state') })}
          </div> : null}
          {isTr ? <div className="c01-grid">
            {fld('trigProb', inp('trigProb', { num: true }))}
            {fld('trigMc', <div className="c01-row" style={{ minHeight: 30 }}>{chk('trigMc')}</div>, { label: T('f_mc') })}
            {fld('trigDesc', inp('trigDesc'), { span: 3 })}
          </div> : null}
          {isSw || isTr ? <>
            <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('sw_links')}</div>
            <table className="c01-tbl" data-testid="f01-sw-links"><tbody>{outs.map((o: any) => { const k = o.succ + '|' + o.type; return (
              <tr key={k}><td className="c01-mono">{o.succ}</td><td>{o.name}</td><td>{o.type}</td>
                <td><select className="c01-in" value={cur.cond[k] || o.cond} disabled={ro} data-testid={'f01-cond-' + o.succ + '-' + o.type} aria-label={o.succ} onChange={(e: any) => set('cond', { ...cur.cond, [k]: e.target.value })}>{['Yes', 'No', 'Always'].map((v: any) => <option key={v}>{v}</option>)}</select></td></tr>); })}
              {outs.length ? null : <tr><td className="c01-muted">{T('sw_no_links')}</td></tr>}</tbody></table>
          </> : null}
          {roles.map((r: any) => <div key={r.code} className="c01-box" style={{ marginTop: 8 }} data-testid={'f01-role-' + r.code}><div className="c01-lbl">{T(r.role === 'switch' ? 'switch_state' : 'cost_component')} · {r.code}</div>
            <div className="c01-mono" style={{ margin: '4px 0' }}>{r.formula}</div><b>{r.error ? <span className="c01-msg">{r.error}</span> : r.display}</b></div>)}
        </>
      );
    },
    performance: () => {
      const rec: any = (act.dur > 0 && cal) ? fmtDay(cal.F - 1) : cal ? fmtDay(cal.F) : '—';
      const spent: any = cur.perf.durSpentH !== '' ? +cur.perf.durSpentH : null;
      return (
        <>
          <h3>{T('page_performance')}<small>{T('perf_hint', { d: fmtDay(project.dataDate | 0) })}</small></h3>
          <div className="c01-grid">
            {fld('state', <div className="c01-ro">{T('st_' + state.key)}</div>, { label: T('f_state') })}
            {fld('factStart', inp('factStart', { type: 'date' }))}
            {fld('factFin', inp('factFin', { type: 'date' }))}
            {fld('remain', inp('remain', { num: true, disabled: state.key !== 'inProgress' && !cur.factStart }))}
            {fld('pct', <div className="c01-ro" data-testid="f01-pct">{act.dur > 0 ? Math.round(100 * (act.dur - (+cur.remain || 0)) / act.dur) + ' %' : '—'}</div>, { label: T('f_pct') })}
            {fld('volDone', inp('volDone', { num: true }))}
            {fld('volRem', <div className="c01-ro c01-mono" data-testid="f01-perf-volrem">{cur.volume === '' ? '—' : String(Math.max(0, (+cur.volume || 0) - (+cur.volDone || 0))) + (cur.volUnit ? ' ' + cur.volUnit : '')}</div>, { label: T('f_volrem') })}
            {fld('expFin', <div className="c01-ro" data-testid="f01-perf-expfin">{rec}</div>, { label: T('perf_expfin') })}
          </div>
          <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('perf_inputs')}<span className="c01-muted"> · {T('perf_inputs_hint')}</span></div>
          <div className="c01-grid">
            {[['durSpentH', 'perf_dur_spent'], ['qtyActual', 'perf_qty_actual'], ['resHours', 'perf_res_hours'], ['workload', 'perf_workload'], ['matConsumed', 'perf_mat_consumed'], ['matFixed', 'perf_mat_fixed']].map(([k, lab]: any) => <React.Fragment key={k}>{fld('perf_' + k,
              <input className="c01-in num" data-testid={'f01-perf-' + k} value={cur.perf[k]} disabled={ro} aria-label={T(lab)} onChange={(e: any) => set('perf', { ...cur.perf, [k]: e.target.value })} />, { label: T(lab), noMsg: true })}</React.Fragment>)}
            {fld('perf_cost', <div className="c01-ro" data-testid="f01-perf-cost">{cur.costEntries.some((e: any) => e.fact !== '') ? money(actualCost) : '—'}</div>, { label: T('perf_cost_actual') })}
            {fld('perf_spent_d', <div className="c01-ro" data-testid="f01-perf-spent-d">{spent == null ? '—' : r2(spent / hpd) + ' d · ' + r2(spent) + ' h'}</div>, { label: T('perf_spent_pair') })}
          </div>
          {fieldErr('perf') ? <div className="c01-msg" data-testid="f01-err-perf">{fieldErr('perf')}</div> : null}
          {act.spider && (act.spider.factStart || act.spider.factFin) ? <div className="c01-box" style={{ marginTop: 10 }} data-testid="f01-spider-fact"><div className="c01-lbl">{T('spider_fact')}</div>
            <div className="c01-mono" style={{ marginTop: 4 }}>FactStart {act.spider.factStart || '—'} · FactFin {act.spider.factFin || '—'}</div></div> : null}
          <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => api.open('F34')}>{T('open_f34')}</button>
        </>
      );
    },
    references: () => (
      <>
        <h3>{T('page_references')}<small>{T('ref_hint')}</small></h3>
        <div className="c01-lbl" style={{ margin: '4px 0 6px' }}>{T('ref_list')} <span className="c01-chip dash" title={T('off_docs')}>{T('engine_off')}</span></div>
        <details style={{ margin: '4px 0 6px' }} data-testid="f01-ref-paths"><summary>{api.t('ws.hwd.rf_base')}</summary>
          <div className="c01-row" style={{ gap: 8, alignItems: 'flex-start' }}><input className="c01-in" style={{ width: 280 }} value={rpBase} aria-label={api.t('ws.hwd.rf_base')} data-testid="f01-ref-base" onChange={(e: any) => rpSet('base', e.target.value, setRpBase)} />
            <textarea className="c01-in" rows={3} style={{ width: 280 }} value={rpStores} aria-label={api.t('ws.hwd.rf_storages')} placeholder={api.t('ws.hwd.rf_storages')} data-testid="f01-ref-stores" onChange={(e: any) => rpSet('storages', e.target.value, setRpStores)} /></div></details>
        <div style={{ overflowX: 'auto' }}><table className="c01-tbl" data-testid="f01-refs"><thead><tr><th>{T('ref_kind')}</th><th>{T('ref_target')}</th><th>{T('ref_note')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{cur.refs.map((r: any, i: any) => { const upd = (patch: any) => set('refs', cur.refs.map((x: any, j: any) => (j === i ? { ...x, ...patch } : x))), lk = r.kind === 'document' ? linkOf(r.target) : null; return (
            <tr key={i}>
              <td><select className="c01-in" style={{ width: 110 }} value={r.kind} disabled={ro} aria-label={T('ref_kind')} data-testid={'f01-ref-kind-' + i} onChange={(e: any) => upd({ kind: e.target.value, target: '' })}><option value="document">{T('ref_k_document')}</option><option value="activity">{T('ref_k_activity')}</option></select></td>
              <td>{r.kind === 'activity'
                ? <select className="c01-in" style={{ width: 200 }} value={r.target} disabled={ro} aria-label={T('ref_target')} data-testid={'f01-ref-target-' + i} onChange={(e: any) => upd({ target: e.target.value })}><option value="">{T('none')}</option>{project.activities.filter((a: any) => a.id !== id).map((a: any) => <option key={a.id} value={a.id}>{a.id + ' · ' + a.name}</option>)}</select>
                : <span className="c01-row" style={{ flexWrap: 'nowrap', gap: 6 }}><input className="c01-in" style={{ width: 220 }} value={r.target} disabled={ro} aria-label={T('ref_target')} data-testid={'f01-ref-target-' + i} onChange={(e: any) => upd({ target: e.target.value })} />
                  <button type="button" className="btn sm ghost" disabled={ro || !rpBase} title={api.t('ws.hwd.rf_rel')} data-testid={'f01-ref-rel-' + i} onClick={() => upd({ target: RP.toRelative(RP.fromStorageName(r.target, RP.parseStorages(rpStores)), rpBase) })}>{api.t('ws.hwd.rf_rel')}</button>
                  <button type="button" className="btn sm ghost" disabled={ro} title={api.t('ws.hwd.rf_full')} data-testid={'f01-ref-full-' + i} onClick={() => upd({ target: RP.toFull(RP.fromStorageName(r.target, RP.parseStorages(rpStores)), rpBase) })}>{api.t('ws.hwd.rf_full')}</button>
                  <button type="button" className="btn sm ghost" disabled={ro} title={api.t('ws.hwd.rf_store')} data-testid={'f01-ref-store-' + i} onClick={() => upd({ target: RP.toStorageName(RP.toFull(r.target, rpBase), RP.parseStorages(rpStores)) })}>{api.t('ws.hwd.rf_store')}</button>
                  {lk && lk.kind === 'link' ? <a href={lk.href} target="_blank" rel="noopener noreferrer" className="c01-link" title={T('ref_open_hint')} data-testid={'f01-ref-open-' + i} onClick={(e: any) => { if (!(e.ctrlKey || e.metaKey)) e.preventDefault(); }}>↗</a> : lk && lk.kind === 'unsafe' ? <span className="c01-chip bad">{T('not_a_link')}</span> : null}</span>}</td>
              <td><input className="c01-in" style={{ width: 200 }} value={r.note} disabled={ro} aria-label={T('ref_note')} data-testid={'f01-ref-note-' + i} onChange={(e: any) => upd({ note: e.target.value })} /></td>
              <td><button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} data-testid={'f01-ref-del-' + i} onClick={() => set('refs', cur.refs.filter((_: any, j: any) => j !== i))}>×</button></td></tr>); })}
            {cur.refs.length ? null : <tr><td colSpan={4} className="c01-muted" data-testid="f01-refs-empty">{T('ref_empty')}</td></tr>}</tbody></table></div>
        {fieldErr('refs') ? <div className="c01-msg" data-testid="f01-err-refs">{fieldErr('refs')}</div> : null}
        <div className="c01-row" style={{ margin: '8px 0 14px' }}><button type="button" className="btn sm" disabled={ro} data-testid="f01-ref-add" onClick={() => set('refs', [...cur.refs, { kind: 'document', target: '', note: '' }])}>{T('ref_add')}</button><span className="c01-muted">{T('ref_open_hint')} <span className="c01-chip warn">{api.t('ws.props.assumed')}</span></span></div>
        <table className="c01-tbl"><tbody>
          <tr><td>{T('f_wbs')}</td><td>{act.wbs || '—'}</td></tr>
          <tr><td>{T('pred')}</td><td className="c01-mono">{(act.preds || []).map((l: any) => l.id).join(', ') || '—'}</td></tr>
          <tr><td>{T('succs')}</td><td className="c01-mono">{succs.map((s: any) => s.id).join(', ') || '—'}</td></tr>
          <tr><td>{T('ref_spider')}</td><td>{ctx.spider ? T('ref_spider_yes', { code: id }) : '—'}</td></tr>
          <tr><td>{T('ref_uf')}</td><td>{ufBase.length}</td></tr>
          <tr><td>{T('ref_cost')}</td><td data-testid="f01-ref-cost">{cur.costEntries.length}</td></tr>
          <tr><td>{T('ref_mat')}</td><td data-testid="f01-ref-mat">{cur.matEntries.length}</td></tr>
          <tr><td>{T('ref_teams')}</td><td data-testid="f01-ref-teams">{[...new Set(Object.values(cur.asg).map((a: any) => a.team).filter(Boolean))].join(', ') || '—'}</td></tr>
          <tr><td>{T('ref_docs')}</td><td data-testid="f01-off-documents"><span className="c01-muted" title={T('off_docs')}>{T('engine_off')}</span></td></tr>
          <tr><td>{T('ref_structs')}</td><td data-testid="f01-ref-structs">{(((RM.extOf(project, 'F21') || {}).structures) || []).flatMap((st: any) => (st.nodes || []).filter((n: any) => (n.objs || []).includes(id)).map((n: any) => st.type + ' ' + n.name)).join(' · ') || '—'}</td></tr>
        </tbody></table>
      </>
    ),
    calculated: () => (
      <>
        <h3>{T('page_calculated')}<small>{T('calc_ro')}</small></h3>
        <div className="c01-row" style={{ marginBottom: 6 }}><button type="button" className="btn sm" data-testid="f01-calc-copy" onClick={copyCalc}>{copied ? T('calc_copied') : T('calc_copy')}</button>{cal ? <span className="c01-chip ok" data-testid="f01-calc-solved">{T('calc_solved')}</span> : null}<span className="c01-muted">{T('calc_nothing')} {T('calc_hint')}</span></div>
        <div data-ws-f01-calc="">
        {cal ? <table className="c01-tbl c01-tiles" data-testid="f01-calc"><tbody>
          {srow ? null : <><tr><td>{T('es')}</td><td className="num">{fmtDay(actStartDay(act, cal.S))}</td></tr><tr><td>{T('ef')}</td><td className="num">{fmtDay(actFinishDay(act, cal.F))}</td></tr></>}
          {srow ? null : cal.LS != null ? <><tr><td>{T('ls')}</td><td className="num">{fmtDay(actStartDay(act, cal.LS))}</td></tr><tr><td>{T('lf')}</td><td className="num">{fmtDay(actFinishDay(act, cal.LF))}</td></tr></> : null}
          {srow ? null : <><tr><td>{T('tf')}</td><td className="num" data-testid="f01-calc-tf">{fc ? fc.tf : cal.TF == null ? '—' : r2(cal.TF) + ' ' + api.unit()}</td></tr><tr><td>{T('ff')}</td><td className="num" data-testid="f01-calc-ff">{fc ? fc.ff : cal.FF == null ? '—' : r2(cal.FF) + ' ' + api.unit()}</td></tr></>}
          <tr><td>{T('critical')}</td><td>{cal.critical ? T('yes') : T('no')}</td></tr><tr><td>{T('f_dur')}</td><td className="num">{act.dur + ' ' + api.unit()}</td></tr>
        </tbody></table> : <p className="c01-muted">{T('no_cpm')}</p>}
        {srow ? <div className="c01-box" style={{ marginTop: 10 }} data-testid="f01-spider"><div className="c01-lbl" style={{ marginBottom: 6 }}>{T('spider_cpm')} <span className="c01-seg">{['h', 'd'].map((u: any) => <button type="button" key={u} className={gUnit === u ? 'on' : ''} data-testid={'f01-funit-' + u} onClick={() => api.app.gtSet && api.app.gtSet('floatUnit', u)}>{T(u === 'd' ? 'days' : 'hours')}</button>)}</span></div>
          <table className="c01-tbl c01-tiles"><tbody>
            <tr><td>{T('es')}</td><td className="num">{sfmt(srow.ES)}</td></tr><tr><td>{T('ef')}</td><td className="num">{sfmt(srow.EF)}</td></tr>
            <tr><td>{T('ls')}</td><td className="num" data-testid="f01-spider-ls">{sfmt(srow.LS)}</td></tr><tr><td>{T('lf')}</td><td className="num" data-testid="f01-spider-lf">{sfmt(srow.LF)}</td></tr>
            <tr><td>{T('tf')}</td><td className="num" data-testid="f01-spider-tf">{fc.tf}</td></tr><tr><td>{T('ff')}</td><td className="num" data-testid="f01-spider-ff">{fc.ff}</td></tr>
          </tbody></table></div> : sa && sa.stale ? <p className="c01-msg">{T('spider_stale')}</p> : null}
        {resolveNote}
        {calcMore()}
        </div>
      </>
    ),
    notes: () => (<><h3>{T('page_notes')}</h3><textarea className="c01-code" data-testid="f01-notes" style={{ minHeight: 160, fontFamily: 'var(--font-sans)' }} value={cur.notes} disabled={ro} onChange={(e: any) => set('notes', e.target.value)} aria-label={T('page_notes')} /></>),
  };

  const pendingTo: any = pending && project.activities.find((a: any) => a.id === pending.to);
  const banner: any = pendingTo ? (
    <div className="c01-banner" data-testid="f01-unsaved">
      <div style={{ flex: '1 1 260px' }}><b>{T('unsaved_title')}</b><div className="c01-muted" style={{ color: 'inherit' }}>{T('unsaved_body', { a: id, b: pendingTo.id, fields: dirtyKeys.map((k: any) => T('f_' + k)).join(', ') })}</div></div>
      <button type="button" className="btn sm primary" data-testid="f01-unsaved-apply" onClick={() => commit(pending.to)}>{T('apply_switch')}</button>
      <button type="button" className="btn sm" data-testid="f01-unsaved-discard" onClick={() => switchTo(pending.to)}>{T('discard')}</button>
      <button type="button" className="btn sm ghost" data-testid="f01-unsaved-stay" onClick={() => { setPending(null); api.select([id]); }}>{T('stay', { id })}</button>
    </div>
  ) : busy ? <div className="c01-banner" role="status" data-testid="f01-busy"><div style={{ flex: '1 1 260px' }}>{busy}<progress style={{ display: 'block', width: '100%', marginTop: 6 }} aria-label={busy} /></div></div> : errs.length ? <div className="c01-banner bad" data-testid="f01-errbanner">{errs.map((e: any, i: any) => <div key={i}>{e.msg}</div>)}</div> : null;
  const bannerAll: any = readOnly ? <>{banner}<div className="c01-banner" data-testid="f01-viewer">{T('viewer_notice')}</div></> : banner;

  const idx: any = project.activities.findIndex((a: any) => a.id === id);
  const subtitle: any = id + ' · ' + (cur.name || '');
  const tools: any = (
    <span className="c01-row" style={{ flexWrap: 'nowrap', gap: 4 }}>
      <button type="button" className="x" aria-label={T('prev')} onClick={() => idx > 0 && pick(project.activities[idx - 1].id)}>‹</button>
      <select data-testid="f01-pick" value={id} onChange={(e: any) => pick(e.target.value)} aria-label={T('pick')} style={{ background: 'var(--ink-2)', color: 'var(--on-ink-2)', border: '1px solid var(--ink-line)', borderRadius: 6, padding: '2px 4px', maxWidth: 300 }}>
        {project.activities.map((a: any) => <option key={a.id} value={a.id}>{a.id + ' · ' + a.name}</option>)}
      </select>
      <button type="button" className="x" aria-label={T('next')} onClick={() => idx < project.activities.length - 1 && pick(project.activities[idx + 1].id)}>›</button>
    </span>
  );
  const note: any = msg || (trial.notCarried.length ? T('not_carried', { list: trial.notCarried.join(', ') }) : T('foot_note'));
  return (
    <PropertyDialog testid="f01" t={api.t} title={T('title')} subtitle={subtitle} tools={tools} pages={pages} page={page} onPage={setPage}
      pinned={pinned} onPin={() => setPinned(!pinned)} dirty={dirty} errors={errorCount} readOnly={readOnly}
      onApply={() => run(() => commit())} onOk={() => run(() => { if (!dirty || commit()) close && close(); })} onCancel={() => close && close()} onHelp={() => setMsg(T('help'))}
      actions={<button type="button" className="btn sm" disabled={readOnly} data-testid="f01-new" onClick={newActivity}>+ {T('new_activity')}</button>}
      note={<span data-testid="f01-note">{note}</span>} banner={bannerAll} readPage={page === 'calculated'}>
      {(body[page] || body.data)()}
    </PropertyDialog>
  );
}
