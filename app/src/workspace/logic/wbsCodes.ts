// Main WBS paths and their stable outline codes (F21): a.wbs is a path 'Phase / Sub-phase'; each node gets a code kept in project.ext.F21.codes
// (path -> code; a rename keeps the code), new paths get the next outline number under their parent (1, 2 ... / 1.1, 1.2 ...). No imports, so the
// agent parser and the construction-method scopes (methods.js) can read WBS 1.2 without loading the structures screen.
const SEP = ' / ';
const parentPath = (path: string): string => { const i = path.lastIndexOf(SEP); return i < 0 ? '' : path.slice(0, i); };

/** every WBS path of the schedule with its ancestors (first seen order), plus the empty phases of ext.F21.empty */
export function wbsPaths(project: any): string[] {
  const seen: string[] = [], add = (p: string) => { if (p && !seen.includes(p)) seen.push(p); };
  const chain = (path: string) => { const parts = path.split(SEP); parts.forEach((_, i) => add(parts.slice(0, i + 1).join(SEP))); };
  for (const a of project.activities) if (a.wbs) chain(a.wbs);
  for (const p of ((project.ext && project.ext.F21) || {}).empty || []) chain(p);
  return seen;
}
/** path -> outline code ('1', '1.2', ...) */
export function wbsCodes(project: any): Record<string, string> {
  const kept: Record<string, string> = { ...(((project.ext && project.ext.F21) || {}).codes || {}) }, out: Record<string, string> = {};
  const paths = wbsPaths(project);
  for (const p of paths) if (kept[p]) out[p] = kept[p];
  for (const p of paths) {
    if (out[p]) continue;
    const par = parentPath(p), pre = par ? (out[par] + '.') : '';
    const taken = new Set(Object.values(out).filter(c => c.startsWith(pre) && !c.slice(pre.length).includes('.')).map(c => +c.slice(pre.length)));
    let i = 1; while (taken.has(i)) i++;
    out[p] = pre + i;
  }
  return out;
}
/** The code of the main WBS structure of a Spider file: the head marked RespStruct (script help: "RespStruct - main"), else the first head, else the structure of the first node row. */
export function mainWbsCode(sp: any): string | null {
  const heads: any[] = (sp && sp.wbs) || [], h = heads.find(r => String(r.RespStruct) === 'Yes') || heads[0];
  return h ? String(h.Code) : sp && sp.wbsCont && sp.wbsCont[0] ? String(sp.wbsCont[0].StructCode) : null;
}
