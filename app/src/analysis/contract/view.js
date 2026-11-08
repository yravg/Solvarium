// Contract tab (CT-03) · view: one milestone list over three existing sources, no new store. Pure, no I/O.
// input : milestoneView(project, inputs, reg, ct01)
//   inputs: timecost setup inputs (analysis/timecost/costs.js ldRows: rate, cap, exhibit/clause/page, LD date, start)
//   reg   : EoT register (analysis/forensics/eot.js: contract date, awarded wd -> LD date); may be null
//   project.contract: XLG contract (analysis/xlg/cdRegister.js keyDates); may be absent
//   ct01  : CT01 record (model.js); may be null
// output: array (with .warnings: [text], e.g. a malformed XLG contract) of [{ id, name, type, activityId, contractDate, ldDate, awardedWd, rate, rateUnit, cap, start, ref (text | null), ldStatus:'empty'|'draft'|'referenced', keyDate ({due,status} | null), sources:['ct01'|'setup'|'register'|'xlg'] }]
//   joined by milestone id; order = CT01, setup LD rows, register, key dates. LD rate / cap live in the setup rows only.
//   contractDate: register > CT01 > XLG key date due. ldDate: register (contract + awarded wd) > setup > CT01 revisedDate > contractDate.
import { ldRows, ldRefText } from '../timecost/costs.js';
import { ldDate, calOf } from '../forensics/eot.js';
import { keyDates } from '../xlg/cdRegister.js';

export function milestoneView(project, inputs, reg, ct01) {
  const rows = new Map(), unit = (ct01 && ct01.ld && ct01.ld.rateUnit) || 'day';
  const get = (id, src) => { const r = rows.get(id) || { id, sources: [] }; if (!rows.has(id)) rows.set(id, r); r.sources.push(src); return r; };
  for (const m of (ct01 && ct01.milestones) || []) Object.assign(get(m.id, 'ct01'), { name: m.name, type: m.type, activityId: m.activityId, ct: m });
  for (const l of inputs ? ldRows(inputs) : []) {
    const r = get(l.id, 'setup');
    Object.assign(r, { name: r.name || l.name, rate: l.rate, cap: l.cap, start: l.start, ref: ldRefText(l.ref), ldStatus: l.status, setupLd: l.ldDate });
  }
  for (const m of (reg && reg.milestones) || []) {
    const d = ldDate(m, calOf(reg)), r = get(m.id, 'register');
    Object.assign(r, { name: r.name || m.name, activityId: r.activityId || m.act, regContract: m.contract, regLd: d.iso, awardedWd: d.awarded });
  }
  let kds = [];
  const warnings = [];
  try { kds = (project && project.contract && project.contract.keyDates) ? keyDates(project.contract) : []; } catch (e) { warnings.push('xlg: ' + ((e && e.message) || String(e))); }
  for (const k of kds) { const r = get(k.id, 'xlg'); Object.assign(r, { name: r.name || k.label, keyDate: { due: k.due, status: k.status } }); }
  const out = [...rows.values()].map((r) => {
    const contractDate = r.regContract || (r.ct && r.ct.contractDate) || (r.keyDate && r.keyDate.due) || null;
    return {
      id: r.id, name: r.name || '', type: r.type || null, activityId: r.activityId || null, contractDate,
      ldDate: r.regLd || r.setupLd || (r.ct && r.ct.revisedDate) || contractDate, awardedWd: r.awardedWd ?? null,
      rate: r.rate ?? null, rateUnit: unit, cap: r.cap ?? null, start: r.start || 0, ref: r.ref || null, ldStatus: r.ldStatus || 'empty', keyDate: r.keyDate || null, sources: r.sources,
    };
  });
  out.warnings = warnings; // the screen shows a malformed XLG contract as a warning row
  return out;
}
