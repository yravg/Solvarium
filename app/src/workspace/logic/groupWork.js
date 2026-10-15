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
import { phaseOf, subprojectOf, subFileOf, mergeByMode, MERGE_MODES } from './measure.js';
import { addProjectFromFile, fileLoader, memberProps } from './portfolioProps.js';
import { serializeProject } from '../../projects/store.js';

const MAX_SOURCE = 2e6;

export function phasesOf(project) {
  const by = new Map();
  for (const a of project.activities || []) { const ph = phaseOf(a); if (ph) by.set(ph, (by.get(ph) || 0) + 1); }
  return [...by].map(([phase, activities]) => ({ phase, activities }));
}

// ---------------------------------------------------------------- managers of a phase
export function assignManagers(prog, org, phase, ids) {
  const name = String(phase == null ? '' : phase).trim(); if (!name) return { ok: false, error: 'name the phase' };
  const known = new Set(((org && org.users) || []).map(u => u.id)), list = [...new Set(ids || [])], bad = list.find(i => !known.has(i));
  if (bad) return { ok: false, error: 'no user ' + bad + ' in the user table' };
  const managers = { ...(prog.managers || {}) };
  if (list.length) managers[name] = list; else delete managers[name];
  const next = { ...prog }; if (Object.keys(managers).length) next.managers = managers; else delete next.managers;
  return { ok: true, prog: next };
}
export const managersOf = (prog, org, phase) => ((prog.managers || {})[phase] || []).map(id => { const u = ((org && org.users) || []).find(x => x.id === id); return { id, name: u ? u.name : id }; });

// ---------------------------------------------------------------- Distribute
const isSub = (m) => m.src === 'file' && m.group && m.group.node;
export const distributedPhases = (prog) => prog.members.filter(isSub).map(m => m.group.node);

export function distributePhases(E, prog, project, phases, org) {
  const have = new Map(phasesOf(project).map(p => [p.phase, p.activities])), done = new Set(distributedPhases(prog)), list = [...new Set(phases || [])];
  if (!list.length) return { ok: false, error: 'choose at least one phase' };
  for (const ph of list) { if (!have.has(ph)) return { ok: false, error: 'no phase ' + ph + ' in the project' }; if (done.has(ph)) return { ok: false, error: 'phase ' + ph + ' is already distributed; consolidate it or remove its sub-project first' }; }
  let p = prog; const ids = [];
  for (const ph of list) {
    const made = subprojectOf(project, ph, { master: project.name, masterVer: '1', nodeCode: ph, dropExt: ['F74', 'F75'] }); if (!made) return { ok: false, error: 'phase ' + ph + ' holds no activities' };
    const mgr = managersOf(p, org, ph).map(m => m.name).join(', ');
    const r = addProjectFromFile(E, p, { project: made.sub, title: ph, idBase: project.name + '-' + ph, member: { props: { ...memberProps({}), type: 'subproject', manager: mgr }, group: { node: ph } } });
    if (!r.ok) return { ok: false, error: ph + ': ' + r.error };
    p = r.prog; ids.push(r.id);
  }
  return { ok: true, prog: p, ids };
}
/** the file a manager returns: replaces the stored sub-project, keeping our record of master, phase and base */
export function replaceSub(E, prog, id, project) {
  const m = prog.members.find(x => x.id === id); if (!m || !isSub(m)) return { ok: false, error: 'no sub-project ' + id };
  const old = fileLoader(E, prog, () => null)(m), rec = old.ext && old.ext.F67sub; if (!rec) return { ok: false, error: id + ' has no sub-project record' };
  const text = serializeProject({ ...project, ext: { ...(project.ext || {}), F67sub: rec } });
  if (text.length > MAX_SOURCE) return { ok: false, error: 'the project is over 2 MB' };
  return { ok: true, prog: { ...prog, sources: { ...prog.sources, [id]: text } } };
}

// ---------------------------------------------------------------- Consolidate
/** the sub-projects of this master: [{ member, sf }]; a sub-project that cannot be read is listed in `bad` */
function subsOf(E, prog, project, ids) {
  const load = fileLoader(E, prog, () => null), out = [], bad = [];
  for (const m of prog.members.filter(isSub)) {
    if (ids && !ids.includes(m.id)) continue;
    let sub; try { sub = load(m); } catch { bad.push(m.id); continue; }
    const sf = subFileOf(sub); if (sf && sub.ext.F67sub.master === project.name) out.push({ member: m, sf });
  }
  return { out, bad };
}
const count = (rows, k) => rows.filter(r => r.kind === k).length;
export function consolidatePreview(E, prog, project, mode = 'MERGE', ids = null) {
  const { out, bad } = subsOf(E, prog, project, ids);
  return { bad, rows: out.map(({ member, sf }) => { const { pv, mp, created } = mergeByMode(project, sf, mode); return { id: member.id, name: member.name, node: sf.node, changed: count(mp.rows, 'changed'), added: count(mp.rows, 'added'), removed: count(mp.rows, 'removed'), linksAdded: count(mp.rows, 'link+'), linksRemoved: count(mp.rows, 'link-'), conflicts: mode === 'MERGE' ? pv.conflicts : 0, stale: pv.stale, created, items: mp.rows }; }) };
}
/** -> { ok, project (the master with every chosen sub-project merged in), rows (as the preview, each against the master at that point), warnings } */
export function consolidate(E, prog, project, mode = 'MERGE', ids = null) {
  if (!MERGE_MODES.includes(mode)) return { ok: false, error: 'the Merging objects choice is ' + MERGE_MODES.join(', ') };
  const { out, bad } = subsOf(E, prog, project, ids), warnings = bad.map(i => 'sub-project ' + i + ' could not be read: skipped');
  if (!out.length) return { ok: false, error: 'no sub-project of ' + project.name + ' to consolidate' };
  let master = project; const rows = [];
  for (const { member, sf } of out) {
    const { merged, pv, mp, created } = mergeByMode(master, sf, mode);
    rows.push({ id: member.id, name: member.name, node: sf.node, changed: count(mp.rows, 'changed'), added: count(mp.rows, 'added'), removed: count(mp.rows, 'removed'), conflicts: mode === 'MERGE' ? pv.conflicts : 0, created });
    master = merged;
  }
  return { ok: true, project: master, rows, warnings };
}
