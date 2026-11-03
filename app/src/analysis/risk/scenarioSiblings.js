// Review F58: Spider keeps its risk scenarios as sibling files of the plan (1km_road.005.sprj -> 1km_road_opt / _exp / _pes.005.sprj).
// Read them as the Monte Carlo's three-point inputs (remaining working days, the units cfg.inputs uses).
//   siblingNames(name)                       { opt, exp, pes } file names, or null when the name has no Spider version suffix
//   threePointInputs(project, versions)      { [id]: { o, ml, p, dist: 'tri' } } for the unfinished activities all three versions carry
//   loadSiblingInputs(name, project, fetchBytes, read)   the same, fetching and reading the three files; null when any is missing
const WHICH = ['opt', 'exp', 'pes'];

export function siblingNames(name) {
  const m = /^(.+?)\.(\d{3})\.sprj$/i.exec(String(name || ''));
  if (!m || /_(opt|exp|pes)$/i.test(m[1])) return null;
  return Object.fromEntries(WHICH.map(w => [w, m[1] + '_' + w + '.' + m[2] + '.sprj']));
}

const remainOf = (a) => (a.status === 'Active' ? Math.max(0, a.remain ?? a.dur) : a.dur);

export function threePointInputs(project, versions) {
  const by = Object.fromEntries(WHICH.map(w => [w, new Map(versions[w].activities.map(a => [a.id, a]))]));
  const out = {};
  for (const a of project.activities) {
    if (a.status === 'Complete') continue;
    const [o, ml, p] = WHICH.map(w => { const x = by[w].get(a.id); return x ? remainOf(x) : null; });
    if (o == null || ml == null || p == null || !(p > o)) continue; // no spread: the activity stays deterministic
    out[a.id] = { o: Math.min(o, ml), ml, p: Math.max(p, ml), dist: 'tri' };
  }
  return out;
}

/** fetchBytes(fileName) -> ArrayBuffer | null; read(bytes, fileName) -> { project }. */
export async function loadSiblingInputs(name, project, fetchBytes, read) {
  const names = siblingNames(name);
  if (!names) return null;
  const versions = {};
  for (const w of WHICH) {
    const bytes = await fetchBytes(names[w]);
    if (!bytes) return null;
    versions[w] = (await read(bytes, names[w])).project;
  }
  return { inputs: threePointInputs(project, versions), files: WHICH.map(w => names[w]) };
}
