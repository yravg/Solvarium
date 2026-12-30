// Group work in the portfolio (Wave D; Spider help: Group work, Distribute, Consolidate, Merging objects window, assign a manager to a phase). Pure.
//
//   phasesOf(project)                                  the top-level WBS phases of the project on screen (the master)
//   assignManagers / managersOf                        prog.managers = { [phase]: [user id] }, picked from the user table of the organisation (ext.F74.org); several per phase
//   distributePhases(E, prog, project, phases, org)    one sub-project per phase, added to the programme as a member (type subproject, managers of the phase). The sub-project
//                                                      carries its master, phase and base snapshot (ext.F67sub, logic/measure.js subprojectOf); the organisation and the programme
//                                                      are NOT copied into it (users, rights and password hashes stay with the master)
//   replaceSub(E, prog, id, project)                   the file a manager returns replaces the stored sub-project; its record of master and base is kept
//   consolidatePreview / consolidate                   the Merging objects window: MERGE (merge changes of existing objects), EXIST (leave existing objects, add new ones only),
//                                                      NEW (create changed objects as new ones); a conflict (changed on both sides) keeps the master value. Same rule as PROJCONSOLIDATEPHASE.
import { phaseOf, subprojectOf, subFileOf, mergeByMode, mergeObjects, MERGE_MODES } from './measure.ts';
import { addProjectFromFile, fileLoader, memberProps } from './portfolioProps.ts';
import { serializeProject } from '../../projects/store.ts';

const MAX_SOURCE = 2e6;

export function phasesOf(project?: any) {
  const by = new Map<any, any>();
  for (const a of project.activities || []) { const ph = phaseOf(a); if (ph) by.set(ph, (by.get(ph) || 0) + 1); }
  return [...by].map(([phase, activities]: any) => ({ phase, activities }));
}

// ---------------------------------------------------------------- managers of a phase
export function assignManagers(prog?: any, org?: any, phase?: any, ids?: any) {
  const name = String(phase == null ? '' : phase).trim(); if (!name) return { ok: false, error: 'name the phase' };
  const known = new Set(((org && org.users) || []).map((u?: any) => u.id)), list = [...new Set(ids || [])], bad = list.find((i?: any) => !known.has(i));
  if (bad) return { ok: false, error: 'no user ' + bad + ' in the user table' };
  const managers = { ...(prog.managers || {}) };
  if (list.length) managers[name] = list; else delete managers[name];
  const next = { ...prog }; if (Object.keys(managers).length) next.managers = managers; else delete next.managers;
  return { ok: true, prog: next };
}
export const managersOf = (prog?: any, org?: any, phase?: any) => ((prog.managers || {})[phase] || []).map((id?: any) => { const u = ((org && org.users) || []).find((x?: any) => x.id === id); return { id, name: u ? u.name : id }; });

// ---------------------------------------------------------------- Distribute
const isSub = (m?: any) => m.src === 'file' && m.group && m.group.node;
export const distributedPhases = (prog?: any) => prog.members.filter(isSub).map((m?: any) => m.group.node);

const SEP = ' / ';
/** every WBS node, any level: { node (the path), level, activities } in first-seen order */
export function nodesOf(project?: any) {
  const by = new Map<any, any>();
  for (const a of project.activities || []) {
    const parts = String(a.wbs || '').split(SEP).filter(Boolean);
    parts.forEach((_?: any, i?: any) => { const node = parts.slice(0, i + 1).join(SEP); by.set(node, { node, level: i + 1, activities: (by.get(node) || { activities: 0 }).activities + 1 }); });
  }
  return [...by.values()];
}
const under = (child?: any, node?: any) => child.startsWith(node + SEP);
/** Help (Subproject distribution): from the phase picked the program moves down the WBS to the phases that have a manager; with no manager assigned anywhere the phase itself is sent */
function targetsOf(prog?: any, nodes?: any, picked?: any) {
  const mg = prog.managers || {}, group = Object.keys(mg).length > 0, out: any[] = [];
  for (const ph of picked) {
    if (!group || (mg[ph] || []).length) { out.push(ph); continue; }
    const below = nodes.filter((n?: any) => under(n.node, ph) && (mg[n.node] || []).length).map((n?: any) => n.node).filter((n?: any, _?: any, all?: any) => !all.some((o?: any) => o !== n && under(n, o)));
    if (below.length) out.push(...below);
    else if (nodes.some((n?: any) => under(n.node, ph))) return { error: 'no phase under ' + ph + ' has a manager' };
    else out.push(ph);
  }
  return { list: [...new Set(out)] };
}

/** opts.RES / opts.CALEN = the Subprojects distribution options: delete the resources / calendars the phase does not use. Each mailing of a phase is the next version (the first is 1). */
export function distributePhases(E?: any, prog?: any, project?: any, phases?: any, org?: any, opts: any = {}) {
  const nodes = nodesOf(project), have = new Set(nodes.map((n?: any) => n.node)), picked = [...new Set(phases || [])];
  if (!picked.length) return { ok: false, error: 'choose at least one phase' };
  for (const ph of picked) if (!have.has(ph)) return { ok: false, error: 'no phase ' + ph + ' in the project' };
  if (picked.some((a?: any) => picked.some((b?: any) => under(a, b)))) return { ok: false, error: 'a phase and one of its own sub-phases cannot be distributed together' };
  const t = targetsOf(prog, nodes, picked); if (t.error) return { ok: false, error: t.error };
  let p = prog; const ids: any[] = [];
  for (const ph of (t as any).list) {
    const old = p.members.find((m?: any) => isSub(m) && m.group.node === ph), ver = old ? (old.group.ver || 1) + 1 : 1;
    const made = subprojectOf(project, ph, { master: project.name, masterVer: String(ver), nodeCode: ph, dropExt: ['F74', 'F75'], o: { RES: !!opts.RES, CALEN: !!opts.CALEN } }); if (!made) return { ok: false, error: 'phase ' + ph + ' holds no activities' };
    const mgr = managersOf(p, org, ph).map((m?: any) => m.name).join(', ');
    if (old) {
      const text = serializeProject(made.sub); if (text.length > MAX_SOURCE) return { ok: false, error: ph + ': the sub-project is over 2 MB' };
      p = { ...p, sources: { ...p.sources, [old.id]: text }, members: p.members.map((m?: any) => (m === old ? { ...m, props: { ...m.props, manager: mgr }, group: { ...m.group, ver } } : m)) };
      ids.push(old.id); continue;
    }
    const r = addProjectFromFile(E, p, { project: made.sub, title: ph, idBase: project.name + '-' + ph, member: { props: { ...memberProps({}), type: 'subproject', manager: mgr }, group: { node: ph, ver } } });
    if (!r.ok) return { ok: false, error: ph + ': ' + r.error };
    p = r.prog; ids.push(r.id);
  }
  return { ok: true, prog: p, ids };
}
/** the file a manager returns: replaces the stored sub-project, keeping our record of master, phase and base */
export function replaceSub(E?: any, prog?: any, id?: any, project?: any, by?: any) {
  const m = prog.members.find((x?: any) => x.id === id); if (!m || !isSub(m)) return { ok: false, error: 'no sub-project ' + id };
  const mgrs = (prog.managers || {})[m.group.node] || []; if (by && mgrs.length && mgrs[0] !== by) return { ok: false, error: 'only the responsible manager (' + mgrs[0] + ', first in the list) returns this sub-project' };
  const old = fileLoader(E, prog, () => null)(m), rec = old.ext && old.ext.F67sub; if (!rec) return { ok: false, error: id + ' has no sub-project record' };
  const text = serializeProject({ ...project, ext: { ...(project.ext || {}), F67sub: rec } });
  if (text.length > MAX_SOURCE) return { ok: false, error: 'the project is over 2 MB' };
  return { ok: true, prog: { ...prog, sources: { ...prog.sources, [id]: text } } };
}

// ---------------------------------------------------------------- Consolidate
/** the sub-projects of this master: [{ member, sf }]; a sub-project that cannot be read is listed in `bad` */
function subsOf(E?: any, prog?: any, project?: any, ids?: any) {
  const load = fileLoader(E, prog, () => null), out: any[] = [], bad: any[] = [];
  for (const m of prog.members.filter(isSub)) {
    if (ids && !ids.includes(m.id)) continue;
    let sub: any; try { sub = load(m); } catch { bad.push(m.id); continue; }
    const sf = subFileOf(sub); if (sf && sub.ext.F67sub.master === project.name) out.push({ member: m, sf });
  }
  return { out, bad };
}
const count = (rows?: any, k?: any) => rows.filter((r?: any) => r.kind === k).length;
const objCounts = (rows?: any) => ({ added: count(rows, 'added'), changed: count(rows, 'changed'), conflicts: count(rows, 'conflict') });
export function consolidatePreview(E?: any, prog?: any, project?: any, mode = 'MERGE', ids: any = null, objects: any = []) {
  const { out, bad } = subsOf(E, prog, project, ids);
  return { bad, rows: out.map(({ member, sf }: any) => { const { pv, mp, created } = mergeByMode(project, sf, mode); return { id: member.id, name: member.name, node: sf.node, changed: count(mp.rows, 'changed'), added: count(mp.rows, 'added'), removed: count(mp.rows, 'removed'), linksAdded: count(mp.rows, 'link+'), linksRemoved: count(mp.rows, 'link-'), conflicts: mode === 'MERGE' ? pv.conflicts : 0, stale: pv.stale, created, items: mp.rows, objects: objCounts(mergeObjects(project, sf, mode, objects).rows) }; }) };
}
/** -> { ok, project (the master with every chosen sub-project merged in), rows (as the preview, each against the master at that point), warnings } */
export function consolidate(E?: any, prog?: any, project?: any, mode = 'MERGE', ids: any = null, objects: any = []) {
  if (!MERGE_MODES.includes(mode)) return { ok: false, error: 'the Merging objects choice is ' + MERGE_MODES.join(', ') };
  const { out, bad } = subsOf(E, prog, project, ids), warnings = bad.map((i?: any) => 'sub-project ' + i + ' could not be read: skipped');
  if (!out.length) return { ok: false, error: 'no sub-project of ' + project.name + ' to consolidate' };
  let master = project; const rows: any[] = [];
  for (const { member, sf } of out) {
    const { merged, pv, mp, created } = mergeByMode(master, sf, mode);
    rows.push({ id: member.id, name: member.name, node: sf.node, changed: count(mp.rows, 'changed'), added: count(mp.rows, 'added'), removed: count(mp.rows, 'removed'), conflicts: mode === 'MERGE' ? pv.conflicts : 0, created });
    const mo = objects.length ? mergeObjects(merged, sf, mode, objects) : null;
    if (mo) rows[rows.length - 1].objects = objCounts(mo.rows);
    master = mo ? mo.project : merged;
  }
  return { ok: true, project: master, rows, warnings };
}
