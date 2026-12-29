// F75 Group work: Distribute the open project's phases into sub-projects (with managers from the user table), then Consolidate them back (Merging objects window).
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import * as GW from '../logic/groupWork.js';
import { readSchedule } from '../../io/readSchedule.js';
import { Btn as RawBtn, Sec as RawSec, Row as RawRow, Chip as RawChip, Lab as RawLab } from './c11kit.tsx';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Row = RawRow as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Lab = RawLab as unknown as (props: Record<string, unknown>) => ReactElement | null;

const inp: CSSProperties = { fontFamily: 'inherit', fontSize: 'inherit', padding: '2px 6px' };

interface OrgUser {
  id: string;
  name: string;
}

interface PhaseNode {
  node: string;
  phase: string;
  level: number;
  activities: number;
}

interface ProgMember {
  id: string;
  name: string;
  src?: string;
  group?: { node?: string; ver?: number };
}

interface ConsolidateRow {
  id: string;
  changed: number;
  added: number;
  removed: number;
  conflicts: number;
  objects?: Record<string, unknown>;
  stale?: boolean;
}

export interface GroupWorkProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    ext: (id: string) => { org?: { users?: OrgUser[] } } | null | undefined;
    commit: (project: unknown, label?: string) => { ok?: boolean } | null | undefined;
    toast: (msg: string) => void;
  };
  E: { buildFromSMText: (text: string, name: string) => unknown };
  prog: { members: ProgMember[]; managers?: Record<string, string[]> };
  project: unknown;
  save?: unknown;
  res: (result: unknown, label?: string) => unknown;
  canEdit?: boolean;
}

export default function GroupWork({ api, E, prog, project, res, canEdit }: GroupWorkProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const org = (api.ext('F74') || {}).org || null;
  const users = (org && org.users) || [];
  const [pick, setPick] = useState<string[]>([]); // phases ticked
  const [mode, setMode] = useState<string>('MERGE');
  const [objs, setObjs] = useState<string[]>([]); // object kinds merged with the activities
  const [chosen, setChosen] = useState<string[] | null>(null); // sub-projects ticked for Consolidate; null = all
  const phases = GW.nodesOf(project) as PhaseNode[];
  const ver = new Map<string, number>(prog.members.filter((m) => m.src === 'file' && m.group && m.group.node).map((m) => [m.group!.node!, m.group!.ver || 1]));
  const [unused, setUnused] = useState<Record<string, boolean>>({ RES: false, CALEN: false });
  const [by, setBy] = useState<Record<string, string>>({});
  const subs = prog.members.filter((m) => m.src === 'file' && m.group && m.group.node);
  const ids = chosen && chosen.filter((i) => subs.some((s) => s.id === i));
  const pv = (subs.length ? (GW.consolidatePreview as (...args: unknown[]) => { rows: ConsolidateRow[]; bad: unknown[] })(E, prog, project, mode, ids && ids.length ? ids : null, objs) : { rows: [], bad: [] });
  const setMgr = (ph: string, sel: string[]) => res(GW.assignManagers(prog, org, ph, sel), h('gw_l_mgr'));
  const distribute = () => { if (res(GW.distributePhases(E, prog, project, pick, org, unused), h('gw_l_dist'))) setPick([]); };
  const consolidate = () => {
    const r = (GW.consolidate as (...args: unknown[]) => { ok?: boolean; project?: unknown; rows: unknown[]; warnings: string[] })(E, prog, project, mode, ids && ids.length ? ids : null, objs);
    if (!r.ok) { res(r); return; }
    const c = api.commit(r.project, h('gw_l_cons', { m: mode }));
    if (c && c.ok === false) return;
    api.toast(h('gw_done', { n: r.rows.length }) + (r.warnings.length ? ' ' + r.warnings.join('; ') : ''));
  };
  const replace = async (id: string, e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = readSchedule(await f.arrayBuffer(), f.name) as { kind?: string; text?: string; project?: unknown };
      const p = r.kind === 'SM' ? E.buildFromSMText(r.text || '', f.name) : r.project;
      const member = prog.members.find((m) => m.id === id);
      const nodeKey = member && member.group && member.group.node ? member.group.node : '';
      res(GW.replaceSub(E, prog, id, p, by[id] || ((prog.managers || {})[nodeKey] || [])[0]), h('gw_l_repl'));
    } catch (err) { res({ ok: false, error: f.name + ': ' + (err instanceof Error ? err.message : String(err)) }); }
  };
  const tick = (ph: string) => setPick(pick.includes(ph) ? pick.filter((x) => x !== ph) : [...pick, ph]);
  return (
    <Sec title={h('gw_title')} testid="f75-group">
      <div className="c11-note">{h('gw_note')}</div>
      {phases.length ? (
        <table className="c11-tbl" data-testid="f75-gw-phases"><thead><tr><th /><th>{h('gw_phase')}</th><th>{h('gw_acts')}</th><th>{h('gw_managers')}</th><th>{h('gw_state')}</th></tr></thead>
          <tbody>{phases.map((p) => (
            <tr key={p.node} data-testid={'f75-gw-' + p.node}>
              <td><input type="checkbox" aria-label={p.phase} disabled={!canEdit} checked={pick.includes(p.node)} onChange={() => tick(p.node)} data-testid={'f75-gw-tick-' + p.node} /></td>
              <td style={{ paddingLeft: 6 + 14 * (p.level - 1) }}>{p.node.split(' / ').pop()}</td><td>{p.activities}</td>
              <td>{users.length ? <select multiple size={Math.min(3, users.length)} style={inp} aria-label={h('gw_managers')} disabled={!canEdit} value={(prog.managers || {})[p.node] || []}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setMgr(p.node, Array.from(e.target.selectedOptions).map((o) => o.value))} data-testid={'f75-gw-mgr-' + p.node}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select> : <span className="c11-note">{h('gw_nousers')}</span>}</td>
              <td>{ver.has(p.node) ? <Chip kind="good">{h('gw_distributed')} v{ver.get(p.node)}</Chip> : '-'}</td>
            </tr>))}</tbody></table>) : <div className="c11-note">{h('gw_nophase')}</div>}
      <Row><span className="c11-note">{h('gw_unused')}</span>
        {[['RES', 'gw_unused_res'], ['CALEN', 'gw_unused_cal']].map(([k, t]) => <label key={k}><input type="checkbox" checked={!!unused[k]} onChange={(e: ChangeEvent<HTMLInputElement>) => setUnused({ ...unused, [k]: !!e.target.checked })} data-testid={'f75-gw-unused-' + k} /> {h(t)}</label>)}</Row>
      <Row><Btn kind="primary" disabled={!canEdit || !pick.length} onClick={distribute} testid="f75-cmd-distribute">{h('gw_distribute')}</Btn></Row>
      {subs.length ? (
        <>
          <Row><Lab label={h('gw_mode')}><select style={inp} value={mode} onChange={(e: ChangeEvent<HTMLSelectElement>) => setMode(e.target.value)} data-testid="f75-gw-mode">
            <option value="MERGE">{h('gw_m_merge')}</option><option value="EXIST">{h('gw_m_exist')}</option><option value="NEW">{h('gw_m_new')}</option></select></Lab>
            <span className="c11-note">{h('gw_objects')}</span>{[['resources', 'gw_o_res'], ['materials', 'gw_o_mat'], ['centres', 'gw_o_cen']].map(([k, tk]) => <label key={k}><input type="checkbox" checked={objs.includes(k)} onChange={(e: ChangeEvent<HTMLInputElement>) => setObjs(e.target.checked ? [...objs, k] : objs.filter((x) => x !== k))} data-testid={'f75-gw-obj-' + k} /> {h(tk)}</label>)}</Row>
          <table className="c11-tbl" data-testid="f75-gw-subs"><thead><tr><th /><th>{h('gw_sub')}</th><th>{h('gw_changed')}</th><th>{h('gw_added')}</th><th>{h('gw_removed')}</th><th>{h('gw_conflicts')}</th>{objs.length ? <th>{h('gw_objects')}</th> : null}<th /></tr></thead>
            <tbody>{subs.map((s) => { const r = pv.rows.find((x) => x.id === s.id); const on = !ids || !ids.length || ids.includes(s.id); const nodeKey = (s.group && s.group.node) || ''; const mgrs = (prog.managers || {})[nodeKey] || []; return (
              <tr key={s.id} data-testid={'f75-gw-sub-' + s.id}>
                <td><input type="checkbox" aria-label={s.name} checked={on} onChange={() => { const cur = ids && ids.length ? ids : subs.map((x) => x.id); setChosen(cur.includes(s.id) ? cur.filter((x) => x !== s.id) : [...cur, s.id]); }} /></td>
                <td>{s.name}</td>
                {r ? <><td>{r.changed}</td><td>{r.added}</td><td>{r.removed}</td><td>{r.conflicts ? <Chip kind="warn">{r.conflicts}</Chip> : 0}</td>{objs.length ? <td data-testid={'f75-gw-objn-' + s.id}>{r.objects ? h('gw_o_line', r.objects) : ''}</td> : null}</> : <td colSpan={4 + (objs.length ? 1 : 0)}><Chip kind="bad">{h('gw_unreadable')}</Chip></td>}
                <td>{mgrs.length > 1 ? <select style={inp} aria-label={h('gw_by')} value={by[s.id] || mgrs[0]} onChange={(e: ChangeEvent<HTMLSelectElement>) => setBy({ ...by, [s.id]: e.target.value })} data-testid={'f75-gw-by-' + s.id}>{mgrs.map((i) => <option key={i} value={i}>{(users.find((u) => u.id === i) || { name: i }).name}</option>)}</select> : null}<label className="c11-btn" style={{ cursor: canEdit ? 'pointer' : 'default' }}>{h('gw_replace')}<input type="file" hidden disabled={!canEdit} onChange={(e: ChangeEvent<HTMLInputElement>) => replace(s.id, e)} data-testid={'f75-gw-repl-' + s.id} /></label></td>
              </tr>); })}</tbody></table>
          <Row><Btn kind="primary" disabled={!canEdit || !pv.rows.length} onClick={consolidate} testid="f75-gw-consolidate">{h('gw_consolidate')}</Btn>
            {pv.rows.some((r) => r.stale) ? <Chip kind="warn">{h('gw_stale')}</Chip> : null}</Row>
        </>) : null}
      <div className="c11-note">{h('gw_conflict_note')}</div>
    </Sec>
  );
}
