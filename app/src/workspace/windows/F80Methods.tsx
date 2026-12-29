// FEAT-15 Methods tab of F80 (Scenarios): the construction-method library of the schedule (ALICE "recipes") and the assignments of a method to a scope
// (activities, WBS node and its children, activity code value, resource, custom field / location value, saved filter). The most specific scope wins
// (activity > code / filter / resource / field > WBS); the conflicts table lists every activity two scopes claim. Saved with the version through
// api.setExt('OPT', { ...opt, methods }); pure logic in workspace/logic/methods.js. The chat ("use method B for WBS 1.2 piling") and the strategy
// generator (the alternatives of each scope) read the same data.
import React, { useCallback, useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { Btn, Chip, Sec } from './c04kit.tsx';
import { normalizeMethods, resolveMethods, scopeIds, scopeLabel, methodLabel, applyMethods, SCOPE_KINDS } from '../logic/methods.js';
import { wbsCodes } from '../logic/wbsCodes.js';
import { savedOf, evalFilter } from '../logic/filterBuilder.js';

const crewText = (crew?: Record<string, number> | null): string => Object.entries(crew || {}).map(([k, u]) => k + ' ' + u).join(', ');
const crewParse = (s: string | undefined): Record<string, number> => Object.fromEntries(String(s || '').split(',').map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^(\S+)\s*[:=]?\s*(-?\d+(?:\.\d+)?)$/); return m ? [m[1], +m[2]] : [x, NaN]; }));
const numOrNull = (v: unknown): number | null => (v === '' || v == null ? null : +v);

interface MethodDraft {
  id: string;
  name: string;
  factor?: number | string | null;
  days?: number | string | null;
  crew?: Record<string, number>;
  crewT?: string;
  crewFactor?: number | string | null;
  cost?: number | string | null;
  simops?: string;
  [k: string]: unknown;
}

interface AssignScope {
  kind: string;
  ids?: string[];
  path?: string;
  value?: string;
  res?: string;
  field?: string;
  name?: string;
}

interface AssignDraft {
  id: string;
  scope: AssignScope;
  method: string;
  alts?: string[];
}

interface MethodsState {
  library: MethodDraft[];
  assign: AssignDraft[];
}

interface LiveProject {
  activities: { id: string; codes?: string[]; [k: string]: unknown }[];
  resources: { id: string; name: string }[];
  wbsNames?: Record<string, string>;
  ext?: {
    OPT?: { methods?: { library?: MethodDraft[]; assign?: AssignDraft[] }; [k: string]: unknown };
    F16?: { codes?: Record<string, Record<string, unknown>> };
    [k: string]: unknown;
  };
}

interface MethodConflict {
  id: string;
  winner: { method: string; scope: string };
  tie?: boolean;
  others: { method: string; scope: string }[];
}

export interface F80MethodsProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    app: { E: { solveCPM: (p: LiveProject) => unknown; [k: string]: unknown } };
    setExt: (k: string, v: unknown, label?: string) => unknown;
    tip: (text: string) => Record<string, unknown>;
  };
  live: LiveProject;
  onScenario: (project: unknown, name: string, notes: string[]) => void;
  setMsg: (msg: string) => void;
}

export default function F80Methods({ api, live, onScenario, setMsg }: F80MethodsProps) {
  const t = api.t, E = api.app.E;
  const stored = (((live.ext || {}).OPT || {}).methods) || { library: [], assign: [] };
  const [draft, setDraft] = useState<MethodsState | null>(null);
  const d: MethodsState = draft || { library: (stored.library || []).map(m => ({ ...m, crewT: crewText(m.crew) })), assign: (stored.assign || []).map(a => ({ ...a })) };
  const edit = (fn: (next: MethodsState) => void) => { const next: MethodsState = { library: d.library.map(m => ({ ...m })), assign: d.assign.map(a => ({ ...a, scope: { ...a.scope } })) }; fn(next); setDraft(next); };
  const wbs = useMemo(() => (Object.entries(wbsCodes(live)) as [string, string][]).sort((a, b) => (a[1] < b[1] ? -1 : 1)), [live]);
  const codeValues = useMemo(() => { const f16 = ((live.ext || {}).F16 || {}).codes || {}; return [...new Set(live.activities.flatMap(a => [...(a.codes || []), ...Object.values(f16[a.id] || {})].map(String)))].sort(); }, [live]);
  const filters = savedOf(live) as { name: string; def: unknown }[];
  const cpm = useMemo(() => (filters.length ? E.solveCPM(live) : null), [filters.length, live, E]);
  const filterIds = useCallback((name?: string): Set<string> | null => { const f = filters.find(x => x.name === name); if (!f) return null; try { return (evalFilter(live, f.def, { cpm, E }) as { ids: Set<string> }).ids; } catch (err) { console.warn('F80 methods: saved filter ' + name + ' did not evaluate', err); return null; } }, [filters, live, E, cpm]);
  const raw = () => ({ library: d.library.map(m => ({ id: m.id, name: m.name, factor: numOrNull(m.factor), days: numOrNull(m.days), crew: crewParse(m.crewT), crewFactor: numOrNull(m.crewFactor), cost: numOrNull(m.cost), simops: m.simops })),
    assign: d.assign.map(a => ({ ...a, scope: a.scope.kind === 'filter' ? { ...a.scope, ids: [...(filterIds(a.scope.name) || a.scope.ids || [])] } : a.scope })) });
  const norm = normalizeMethods(raw(), live) as { library: MethodDraft[]; assign: AssignDraft[]; dropped: string[] };
  const { byAct, conflicts } = resolveMethods(live, norm.assign, { library: norm.library, filterIds }) as unknown as { byAct: Record<string, { assign: AssignDraft; method: MethodDraft }>; conflicts: MethodConflict[] };
  const save = () => {
    api.setExt('OPT', { ...((live.ext || {}).OPT || {}), methods: { library: norm.library, assign: norm.assign } }, t('ws.pls.mth_label'));
    setDraft(null); setMsg(t('ws.pls.mth_saved', { m: norm.library.length, a: norm.assign.length }) + (norm.dropped.length ? ' ' + t('ws.pls.mth_dropped', { why: norm.dropped.join('; ') }) : ''));
  };
  const scenario = () => {
    const r = applyMethods(live, byAct) as { touched: string[]; project: LiveProject; notes: string[]; cost?: number; simops: string[] };
    if (!r.touched.length) { setMsg(t('ws.pls.mth_none_changed')); return; }
    const p = { ...r.project, ext: { ...(r.project.ext || {}), OPT: { ...((live.ext || {}).OPT || {}), methods: { library: norm.library, assign: norm.assign } } } };
    onScenario(p, t('ws.pls.mth_scn_name'), [...r.notes, ...(r.cost ? [t('ws.pls.mth_cost', { cost: r.cost })] : []), ...r.simops.map(x => 'SIMOPS: ' + x)]);
  };
  const uid = (pre: string, list: { id: string }[]) => { let k = list.length + 1, id: string; do { id = pre + (k++).toString(36); } while (list.some(x => x.id === id)); return id; };
  const addMethod = () => edit(n => { n.library.push({ id: uid('m', n.library), name: t('ws.pls.mth_new') + ' ' + (n.library.length + 1), factor: 1, crewT: '' }); });
  const addAssign = () => edit(n => { n.assign.push({ id: uid('s', n.assign), scope: { kind: 'wbs', path: (wbs[0] || [''])[0] }, method: (norm.library[0] || { id: '' }).id || '' }); });
  const setScopeKind = (i: number, kind: string) => edit(n => { n.assign[i].scope = kind === 'activity' ? { kind, ids: [] } : kind === 'wbs' ? { kind, path: (wbs[0] || [''])[0] } : kind === 'code' ? { kind, value: codeValues[0] || '' } : kind === 'resource' ? { kind, res: (live.resources[0] || { id: '' }).id || '' } : kind === 'field' ? { kind, field: 'location', value: '' } : { kind, name: (filters[0] || { name: '' }).name || '', ids: [] }; });
  const libById = new Map(norm.library.map(m => [m.id, m]));
  const methodOptions = d.library.filter(m => m.id).map(m => ({ v: m.id, name: m.name }));

  const scopeInput = (a: AssignDraft, i: number) => {
    const s = a.scope, set = (patch: Partial<AssignScope>) => edit(n => { n.assign[i].scope = { ...n.assign[i].scope, ...patch }; });
    if (s.kind === 'activity') return <input type="text" value={(s.ids || []).join(', ')} placeholder="A7, A8" aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ ids: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} data-testid={'f80-mth-sv-' + i} />;
    if (s.kind === 'wbs') return <select value={s.path || ''} aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ path: e.target.value })} data-testid={'f80-mth-sv-' + i}>{wbs.map(([p, c]) => <option key={p} value={p}>{c + ' ' + ((live.wbsNames || {})[p] || p.split(' / ').pop())}</option>)}</select>;
    if (s.kind === 'code') return <select value={s.value || ''} aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ value: e.target.value })} data-testid={'f80-mth-sv-' + i}>{codeValues.map(v => <option key={v} value={v}>{v}</option>)}</select>;
    if (s.kind === 'resource') return <select value={s.res || ''} aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ res: e.target.value })} data-testid={'f80-mth-sv-' + i}>{live.resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>;
    if (s.kind === 'field') return <span><input type="text" value={s.field || ''} style={{ width: 80 }} aria-label={t('ws.pls.mth_field')} onChange={e => set({ field: e.target.value })} data-testid={'f80-mth-sf-' + i} /> = <input type="text" value={s.value || ''} style={{ width: 90 }} placeholder="Zone A" aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ value: e.target.value })} data-testid={'f80-mth-sv-' + i} /></span>;
    return filters.length ? <select value={s.name || ''} aria-label={t('ws.pls.mth_scope_val')} onChange={e => set({ name: e.target.value })} data-testid={'f80-mth-sv-' + i}>{filters.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}</select> : <span className="c4-muted">{t('ws.pls.mth_no_filters')}</span>;
  };

  return (
    <>
      <Sec title={t('ws.pls.mth_lib_title', { n: norm.library.length })} right={<><Btn onClick={addMethod} data-testid="f80-mth-add">{t('ws.pls.mth_add')}</Btn><Btn kind="primary" onClick={save} data-testid="f80-mth-save">{t('ws.pls.mth_save')}</Btn></>}>
        <div className="c4-muted">{t('ws.pls.mth_note')}</div>
        {d.library.length ? (
          <table className="c4-tbl" data-testid="f80-mth-lib">
            <thead><tr><th>{t('ws.pls.mth_name')}</th><th>{t('ws.pls.mth_factor')}</th><th>{t('ws.pls.mth_days')}</th><th>{t('ws.pls.mth_crew')}</th><th>{t('ws.pls.mth_crew_factor')}</th><th>{t('ws.pls.mth_cost_col')}</th><th>{t('ws.pls.mth_simops')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{d.library.map((m, i) => {
              const f = (k: string, w: number, ph?: string) => <input type="text" style={{ width: w }} value={String(m[k] ?? '')} placeholder={ph} aria-label={t('ws.pls.mth_' + (k === 'crewT' ? 'crew' : k === 'crewFactor' ? 'crew_factor' : k === 'cost' ? 'cost_col' : k))} onChange={e => edit(n => { n.library[i][k] = e.target.value; })} data-testid={'f80-mth-' + k + '-' + i} />;
              return <tr key={i}><td>{f('name', 110)}</td><td>{f('factor', 50, '0.8')}</td><td>{f('days', 44)}</td><td>{f('crewT', 110, 'PIL 1, LAB 3')}</td><td>{f('crewFactor', 50, '1')}</td><td>{f('cost', 70, '0')}</td><td>{f('simops', 150)}</td>
                <td><Btn onClick={() => edit(n => { const id = n.library[i].id; n.library.splice(i, 1); n.assign = n.assign.filter(a => a.method !== id); })} data-testid={'f80-mth-del-' + i}>{t('ws.pls.mth_delete')}</Btn></td></tr>;
            })}</tbody>
          </table>
        ) : <div className="c4-muted" data-testid="f80-mth-empty">{t('ws.pls.mth_empty')}</div>}
      </Sec>
      <Sec title={t('ws.pls.mth_asg_title', { n: norm.assign.length })} right={<><Btn onClick={addAssign} disabled={!norm.library.length} data-testid="f80-mth-asg-add">{t('ws.pls.mth_asg_add')}</Btn><Btn onClick={scenario} disabled={!norm.assign.length} data-testid="f80-mth-scn" {...api.tip(t('ws.pls.mth_scn_tip'))}>{t('ws.pls.mth_scn')}</Btn></>}>
        <div className="c4-muted">{t('ws.pls.mth_rule')}</div>
        {d.assign.length ? (
          <table className="c4-tbl" data-testid="f80-mth-asg">
            <thead><tr><th>{t('ws.pls.mth_scope')}</th><th>{t('ws.pls.mth_scope_val')}</th><th>{t('ws.pls.mth_method')}</th><th>{t('ws.pls.mth_alts')}</th><th>{t('ws.pls.mth_acts')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{d.assign.map((a, i) => {
              const n = norm.assign.find(x => x.id === a.id), ids = n ? (scopeIds(live, n.scope, { filterIds }) as string[]) : [], wins = ids.filter(id => byAct[id] && byAct[id].assign.id === (n && n.id)).length;
              return <tr key={i}>
                <td><select value={a.scope.kind} aria-label={t('ws.pls.mth_scope')} onChange={e => setScopeKind(i, e.target.value)} data-testid={'f80-mth-sk-' + i}>{(SCOPE_KINDS as string[]).map(k => <option key={k} value={k}>{t('ws.pls.mth_k_' + k)}</option>)}</select></td>
                <td>{scopeInput(a, i)}</td>
                <td><select value={a.method} aria-label={t('ws.pls.mth_method')} onChange={e => edit(x => { x.assign[i].method = e.target.value; })} data-testid={'f80-mth-m-' + i}>{methodOptions.map(o => <option key={o.v} value={o.v}>{o.name}</option>)}</select></td>
                <td>{methodOptions.filter(o => o.v !== a.method).map(o => <label key={o.v} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginRight: 8, whiteSpace: 'nowrap' }}><input type="checkbox" checked={(a.alts || []).includes(o.v)} onChange={e => edit(x => { const s = new Set(x.assign[i].alts || []); if (e.target.checked) s.add(o.v); else s.delete(o.v); x.assign[i].alts = [...s]; })} data-testid={'f80-mth-alt-' + i + '-' + o.v} />{o.name}</label>)}</td>
                <td><Chip kind={ids.length && wins < ids.length ? 'warn' : ''} testid={'f80-mth-n-' + i} title={n ? (scopeLabel(live, n.scope) as string) : ''}>{wins + ' / ' + ids.length}</Chip></td>
                <td><Btn onClick={() => edit(x => { x.assign.splice(i, 1); })} data-testid={'f80-mth-asg-del-' + i}>{t('ws.pls.mth_delete')}</Btn></td>
              </tr>;
            })}</tbody>
          </table>
        ) : <div className="c4-muted" data-testid="f80-mth-asg-empty">{t('ws.pls.mth_asg_empty')}</div>}
        {norm.dropped.length ? <div className="c4-note" data-testid="f80-mth-dropped">{t('ws.pls.mth_dropped', { why: norm.dropped.join('; ') })}</div> : null}
      </Sec>
      <Sec title={t('ws.pls.mth_conf_title', { n: conflicts.length })} testid="f80-mth-conflicts">
        {conflicts.length ? (
          <table className="c4-tbl" data-testid="f80-mth-conf">
            <thead><tr><th>{t('ws.pls.mth_act')}</th><th>{t('ws.pls.mth_wins')}</th><th>{t('ws.pls.mth_overruled')}</th></tr></thead>
            <tbody>{conflicts.map(c => <tr key={c.id}><td className="c4-mono">{c.id}</td><td>{c.winner.method} <span className="c4-muted">({t('ws.pls.mth_k_' + c.winner.scope)})</span>{c.tie ? <Chip kind="warn">{t('ws.pls.mth_tie')}</Chip> : null}</td><td>{c.others.map(o => o.method + ' (' + t('ws.pls.mth_k_' + o.scope) + ')').join(', ')}</td></tr>)}</tbody>
          </table>
        ) : <div className="c4-muted">{t('ws.pls.mth_conf_none')}</div>}
        {Object.keys(byAct).length ? <div className="c4-muted" data-testid="f80-mth-summary">{t('ws.pls.mth_summary', { n: Object.keys(byAct).length, list: [...new Set(Object.values(byAct).map(x => x.method))].map(m => m.name + ' (' + methodLabel(libById.get(m.id) || m) + ')').join('; ') })}</div> : null}
      </Sec>
    </>
  );
}
