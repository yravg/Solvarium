// Spider users / access rights / areas (W-68) -> the F74 organisation, and the PBS (W-70) -> the F75 programme. Pure; spiderModel.js calls it.
// Users are personal data: nothing here puts a name or an address into a warning or a report.
// Columns of users / accessRights / areas / areasParams are those of the shipped Spider demo (JSON export). UNVERIFIED: the pbs / pbsCont / pbsObjects shape
// (no export we hold has a pbs table; it is assumed to be shaped like obs / obsCont / obsObjects, objects = project codes) and the accessRightsCont columns (0 rows seen).
import { newOrg } from '../workspace/logic/access.js';
import { newProgramme } from '../workspace/logic/portfolio.js';
import { wasmSpiderOrgProgramme } from '../engine/ioWasmBridge.ts';

export type SpiderTableRow = Record<string, unknown>;
export type SpiderExport = Record<string, unknown>;

export interface SpiderOrgResult {
  org: Record<string, any>;
  warnings: string[];
}

export interface SpiderProgrammeResult {
  prog: Record<string, any>;
  warnings: string[];
}

const str = (v: unknown, d = ''): string => (v === undefined || v === null ? d : String(v));
const rowsOf = (sp: SpiderExport, k: string): SpiderTableRow[] => (Array.isArray(sp[k]) ? (sp[k] as SpiderTableRow[]) : []);
const yes = (v: unknown): boolean => str(v) === 'Yes';

/** -> { org, warnings } or null. Rights: the right named Admin is the admin role, every other right a viewer (least privilege); per-node grants are not guessed. */
export function spiderOrg(sp: SpiderExport, project: { name?: string }): SpiderOrgResult | null {
  const w = wasmSpiderOrgProgramme<{ ok: boolean; org?: SpiderOrgResult | null }>(sp, project?.name || '');
  if (w?.ok) return w.org ?? null;
  const rows = rowsOf(sp, 'users'); if (!rows.length) return null;
  const org: Record<string, any> = newOrg(project.name || 'Spider');
  const warnings: string[] = [];
  const seen = new Set<string>();
  org.rights = rowsOf(sp, 'accessRights').map(r => ({ code: str(r.Code), name: str(r.Name, str(r.Code)) }));
  for (const r of rows) {
    const id = str(r.Code); if (!id || seen.has(id)) continue; seen.add(id);
    const u: Record<string, unknown> = { id, name: str(r.Name, id), email: '', role: /^admin/i.test(str(r.RightCode)) ? 'admin' : 'viewer', spiderRight: str(r.RightCode), rightName: str(r.RightName) };
    for (const [col, key] of [['Notify', 'notify'], ['SendWhole', 'sendWhole'], ['f_UseRemoteConnection', 'remote'], ['f_OpenPortfolio', 'openPortfolio']] as const) if (col in r) u[key] = yes(r[col]);
    for (const [col, key] of [['Folder', 'folder'], ['Notes', 'notes'], ['AddressIn', 'addressIn'], ['AddressOut', 'addressOut']] as const) if (col in r) u[key] = str(r[col]);
    org.users.push(u);
  }
  if (!org.users.some((u: { role: string }) => u.role === 'admin')) warnings.push('users: none has the Admin right, so all are viewers; sign-off checks the first user until an admin is set in F74');
  const params = rowsOf(sp, 'areasParams');
  org.areas = rowsOf(sp, 'areas').map(a => ({
    code: str(a.Code), name: str(a.Name, str(a.Code)),
    conds: params.filter(p => str(p.AreaCode) === str(a.Code)).map(p => ({ field: str(p.Code), cond: str(p.f_Cond), bound: Number.isFinite(Number(p.f_Bound)) && str(p.f_Bound) !== '' ? Number(p.f_Bound) : str(p.f_Bound) })),
  }));
  if (rowsOf(sp, 'accessRightsCont').length) warnings.push('accessRightsCont: per-node access grants not imported (column layout not seen in any export); the file still holds them');
  return { org, warnings };
}

/** -> { prog, warnings } or null. First pbs head only; Level nests the nodes, an object whose parent node is unknown stays at the top. */
export function spiderProgramme(sp: SpiderExport, project: { name?: string }): SpiderProgrammeResult | null {
  const w = wasmSpiderOrgProgramme<{ ok: boolean; prog?: SpiderProgrammeResult | null }>(sp, project?.name || '');
  if (w?.ok) return w.prog ?? null;
  const conts = rowsOf(sp, 'pbsCont'); if (!conts.length) return null;
  const heads = rowsOf(sp, 'pbs'), head = heads[0] || {}, sc = str(head.Code, str(conts[0].StructCode));
  const warnings = ['pbs: read as a programme, but a pbs table has not been seen in a real export (shape assumed like obs); projects are placeholders until a schedule file is bound'];
  if (heads.length > 1) warnings.push('pbs: ' + heads.length + ' structures in the file, only the first became the programme');
  const prog: Record<string, any> = newProgramme(str(head.Name, project.name || 'Programme'));
  const stack: string[] = [];
  for (const r of conts.filter(c => str(c.StructCode) === sc)) {
    const lvl = Number(r.Level) || stack.length + 1; stack.length = Math.max(0, Math.min(stack.length, lvl - 1));
    prog.pbs.push({ id: str(r.Code), name: str(r.Name, str(r.Code)), parent: stack.length ? stack[stack.length - 1] : null }); stack[lvl - 1] = str(r.Code);
  }
  const ids = new Set<string>(prog.pbs.map((n: { id: string }) => n.id));
  for (const o of rowsOf(sp, 'pbsObjects').filter(c => str(c.StructCode) === sc)) prog.members.push({ id: str(o.ObjCode), name: str(o.ObjCode), src: 'spider', node: ids.has(str(o.ParentCode)) ? str(o.ParentCode) : null });
  return prog.pbs.length ? { prog, warnings } : null;
}
