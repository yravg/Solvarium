// Pop-up of an assignment row under an activity on the Gantt (Spider help 272-273, 278-284, 298): Properties (F104), Color, Filter, Replace, Remove from skill,
// Cut / Paste, Delete. Rows: a single resource is an 'asg' (key act|r|res), a crew an 'asgMulti' (act|c|crew), a skill pool an 'asgSkill' (act|c|multCode, looked up
// by the skill code the tree row carries; a pool inside a crew opens its crew), a team a 'team' (act|team). A resource under a team is a plain assignment; one under a skill pool is a member (Remove from
// skill); one under a crew has no menu. A crew has no number, so only a single resource can be deleted by setAssignment. Pure.
import { keyOf, readAssignments, removeAssignment, setAssignment, addAssignment } from './resModel.js';
import { readSkills, setSkill, setTeam } from './crews.js';
import { setProps, replaceAssignments } from './propsKit.js';

export interface AsgTarget {
  kind: 'asg' | 'asgMulti' | 'asgSkill' | 'team' | 'member';
  key?: string;
  canDelete?: boolean;
  res?: string;
  act: string;
  team?: string;
  skill?: string;
}

export interface AsgClip {
  res: string;
  number: number;
}

export const ASG_COLORS: readonly string[] = ['#C8553D', '#E0A030', '#6B8E23', '#2E8B8B', '#3B6EA5', '#7D5BA6'];

/** the F104 object behind a Gantt assignment row { key, kind, code, lvl }, or null */
export function asgTarget(actId: string, row: any, project?: any): AsgTarget | null {
  if (!row) return null;
  const k = String(row.key || '');
  if (row.lvl === 2) {
    if (row.kind !== 'res') return null;
    if (k.includes('|t:')) return { kind: 'asg', key: keyOf(actId, 'r', row.code), canDelete: true, res: row.code, act: actId };
    const m = /\|p:([^/]+)\//.exec(k);
    return m ? { kind: 'member', skill: m[1], res: row.code, act: actId } : null;
  }
  if (row.lvl !== 1) return null;
  if (row.kind === 'res') return { kind: 'asg', key: keyOf(actId, 'r', row.code), canDelete: true, res: row.code, act: actId };
  if (row.kind === 'crew') return { kind: 'asgMulti', key: keyOf(actId, 'c', row.code), act: actId };
  if (row.kind === 'team') return { kind: 'team', key: actId + '|' + row.code, team: row.code, act: actId };
  if (row.kind === 'pool' && project) {
    const rows = readAssignments(project).rows.filter((x: any) => x.act === actId);
    const r = rows.find((x: any) => x.kind === 'skill' && x.code === row.code); // a pool assigned on its own
    if (r) return { kind: 'asgSkill', key: r.key, act: actId, skill: row.code };
    const c = rows.find((x: any) => x.kind === 'crew' && (x.members || []).some((m: any) => m.kind === 'P' && m.code === row.code)); // a pool inside a crew: the crew is the assignment
    return c ? { kind: 'asgMulti', key: c.key, act: actId, skill: row.code } : null;
  }
  return null;
}

/** the resources an assignment row stands for (a team row: all its members; a crew row: its members) */
export function targetResources(project: any, t: AsgTarget): string[] {
  if (t.res) return [t.res];
  const rows = readAssignments(project).rows;
  if (t.kind === 'team') return rows.filter((r: any) => r.act === t.act && r.team === t.team && r.kind === 'res').map((r: any) => r.code);
  if (t.kind === 'asgMulti') { const r = rows.find((x: any) => x.key === t.key); return r && r.members ? r.members.filter((m: any) => m.kind === 'R').map((m: any) => m.code) : []; }
  return [];
}

/** delete the assignment behind a row (a team: its members and the team); { project } or { error } */
export function deleteAsg(project: any, target: AsgTarget): any {
  if (target.kind === 'team') {
    const rows = readAssignments(project).rows.filter((r: any) => r.act === target.act && r.team === target.team && r.kind === 'res');
    if (!rows.length) return { error: 'unknown' };
    let p = project;
    for (const r of rows) { const x = removeAssignment(p, r.key); if (x.error) return x; p = x.project; }
    return setTeam(p, target.act, target.team, { name: '', lag: '', calendar: '', share: null, color: '' });
  }
  if (!readAssignments(project).rows.some((r: any) => r.key === target.key)) return { error: 'unknown' };
  return removeAssignment(project, target.key);
}

/** Color: the colour of the resource(s) of a row; a team row colours the team itself */
export function colorAsg(project: any, t: AsgTarget, color: string | null | undefined): any {
  if (t.kind === 'team') return setTeam(project, t.act, t.team, { color });
  const ids = targetResources(project, t);
  return ids.length ? setProps(project, 'res', ids, { color }) : { error: 'unknown' };
}

/** Replace: the resource of an assignment row by another, on this activity only */
export const replaceAsg = (project: any, t: AsgTarget, to: string): any => replaceAssignments(project, { from: t.res, to, acts: [t.act] as any });

/** Remove from skill: the member resource leaves the skill pool; the pool keeps at least one member */
export function removeFromSkill(project: any, skillCode: string | undefined, res: string | undefined): any {
  const s = readSkills(project).find((x: any) => x.code === skillCode);
  if (!s || !s.members.some((m: any) => m.res === res)) return { error: 'unknown' };
  const members = s.members.filter((m: any) => m.res !== res).map((m: any) => ({ res: m.res, priority: m.priority, load: m.load, prod: m.prod }));
  return setSkill(project, { code: s.code, name: s.name, type: s.type, members });
}

/** Cut: the single resource assignment leaves its activity and waits in the clipboard { res, number } */
export function cutAsg(project: any, t: AsgTarget): { project: any; clip: AsgClip; error?: undefined } | { error: string; project?: undefined; clip?: undefined } {
  const row = readAssignments(project).rows.find((r: any) => r.key === t.key);
  if (!row || row.kind !== 'res') return { error: 'unknown' };
  const r = removeAssignment(project, t.key);
  return r.error ? r : { project: r.project, clip: { res: row.code, number: row.number } };
}
/** Paste: the clipboard assignment joins the activity (the number adds to an existing assignment of the same resource) */
export function pasteAsg(project: any, act: string, clip: any): any {
  if (!clip) return { error: 'noclip' };
  const have = readAssignments(project).rows.find((r: any) => r.key === keyOf(act, 'r', clip.res));
  return have ? setAssignment(project, have.key, { number: have.number + clip.number }) : addAssignment(project, act, clip.res, clip.number);
}
