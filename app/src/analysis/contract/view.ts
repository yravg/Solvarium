// Contract tab (CT-03) · view: one milestone list over three existing sources, no new store. Pure, no I/O.
// input : milestoneView(project, inputs, reg, ct01)
//   inputs: timecost setup inputs (analysis/timecost/costs.js ldRows: rate, cap, exhibit/clause/page, LD date, start)
//   reg   : EoT register (analysis/forensics/eot.js: contract date, awarded wd -> LD date); may be null
//   project.contract: XLG contract (analysis/xlg/cdRegister.ts keyDates); may be absent
//   ct01  : CT01 record (model.js); may be null
// output: array (with .warnings: [text], e.g. a malformed XLG contract) of [{ id, name, type, activityId, contractDate, ldDate, awardedWd, rate, rateUnit, cap, start, ref (text | null), ldStatus:'empty'|'draft'|'referenced', keyDate ({due,status} | null), sources:['ct01'|'setup'|'register'|'xlg'] }]
//   joined by milestone id; order = CT01, setup LD rows, register, key dates. LD rate / cap live in the setup rows only.
//   contractDate: register > CT01 > XLG key date due. ldDate: register (contract + awarded wd) > setup > CT01 revisedDate > contractDate.
import { ldRows, ldRefText } from '../timecost/costs.js';
import { ldDate, calOf } from '../forensics/eot.js';
import { keyDates, type CdContractInput } from '../xlg/cdRegister.ts';

export type MilestoneSource = 'ct01' | 'setup' | 'register' | 'xlg';
export type MilestoneLdStatus = 'empty' | 'draft' | 'referenced';

export interface MilestoneKeyDateInfo {
  due: string | null;
  status: string;
}

export interface MilestoneViewRow {
  id: string;
  name: string;
  type: string | null;
  activityId: string | null;
  contractDate: string | null;
  ldDate: string | null;
  awardedWd: number | null;
  rate: number | null;
  rateUnit: string;
  cap: number | null;
  start: number;
  ref: string | null;
  ldStatus: MilestoneLdStatus;
  keyDate: MilestoneKeyDateInfo | null;
  sources: MilestoneSource[];
}

export type MilestoneViewResult = MilestoneViewRow[] & { warnings: string[] };

export interface MilestoneViewProject {
  contract?: CdContractInput | null;
  [k: string]: unknown;
}

export interface MilestoneViewCt01 {
  ld?: { rateUnit?: string; [k: string]: unknown };
  milestones?: Array<{
    id: string;
    name?: string;
    type?: string;
    activityId?: string;
    contractDate?: string;
    revisedDate?: string;
    [k: string]: unknown;
  }>;
  [k: string]: unknown;
}

export interface MilestoneViewRegister {
  milestones?: Array<{
    id: string;
    name?: string;
    act?: string;
    contract?: string;
    [k: string]: unknown;
  }>;
  [k: string]: unknown;
}

interface WorkingRow {
  id: string;
  sources: MilestoneSource[];
  name?: string;
  type?: string;
  activityId?: string;
  ct?: { contractDate?: string; revisedDate?: string };
  rate?: number | null;
  cap?: number | null;
  start?: number;
  ref?: string | null;
  ldStatus?: MilestoneLdStatus;
  setupLd?: string | null;
  regContract?: string | null;
  regLd?: string | null;
  awardedWd?: number | null;
  keyDate?: MilestoneKeyDateInfo;
}

export function milestoneView(
  project: MilestoneViewProject | null | undefined,
  inputs: Record<string, unknown> | null | undefined,
  reg: MilestoneViewRegister | null | undefined,
  ct01: MilestoneViewCt01 | null | undefined,
): MilestoneViewResult {
  const rows = new Map<string, WorkingRow>(), unit = (ct01 && ct01.ld && ct01.ld.rateUnit) || 'day';
  const get = (id: string, src: MilestoneSource): WorkingRow => {
    const r = rows.get(id) || { id, sources: [] };
    if (!rows.has(id)) rows.set(id, r);
    r.sources.push(src);
    return r;
  };
  for (const m of (ct01 && ct01.milestones) || []) Object.assign(get(m.id, 'ct01'), { name: m.name, type: m.type, activityId: m.activityId, ct: m });
  for (const l of inputs ? (ldRows(inputs) as Array<{ id: string; name?: string; rate?: number | null; cap?: number | null; start?: number; ref?: unknown; status?: MilestoneLdStatus; ldDate?: string | null }>) : []) {
    const r = get(l.id, 'setup');
    Object.assign(r, { name: r.name || l.name, rate: l.rate, cap: l.cap, start: l.start, ref: ldRefText(l.ref), ldStatus: l.status, setupLd: l.ldDate });
  }
  for (const m of (reg && reg.milestones) || []) {
    const d = ldDate(m, calOf(reg)) as { iso: string | null; awarded: number | null }, r = get(m.id, 'register');
    Object.assign(r, { name: r.name || m.name, activityId: r.activityId || m.act, regContract: m.contract, regLd: d.iso, awardedWd: d.awarded });
  }
  let kds: Array<{ id: string; label?: string; due: string | null; status: string }> = [];
  const warnings: string[] = [];
  try { kds = (project && project.contract && project.contract.keyDates) ? keyDates(project.contract) : []; } catch (e) { warnings.push('xlg: ' + ((e && typeof e === 'object' && 'message' in e && (e as { message?: string }).message) || String(e))); }
  for (const k of kds) { const r = get(k.id, 'xlg'); Object.assign(r, { name: r.name || k.label, keyDate: { due: k.due, status: k.status } }); }
  const out = [...rows.values()].map((r): MilestoneViewRow => {
    const contractDate = r.regContract || (r.ct && r.ct.contractDate) || (r.keyDate && r.keyDate.due) || null;
    return {
      id: r.id, name: r.name || '', type: r.type || null, activityId: r.activityId || null, contractDate,
      ldDate: r.regLd || r.setupLd || (r.ct && r.ct.revisedDate) || contractDate, awardedWd: r.awardedWd ?? null,
      rate: r.rate ?? null, rateUnit: unit, cap: r.cap ?? null, start: r.start || 0, ref: r.ref || null, ldStatus: r.ldStatus || 'empty', keyDate: r.keyDate || null, sources: r.sources,
    };
  }) as MilestoneViewResult;
  out.warnings = warnings; // the screen shows a malformed XLG contract as a warning row
  return out;
}
