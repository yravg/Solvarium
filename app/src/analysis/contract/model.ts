// Contract tab (CT-03) · model: the project.ext.CT01 record and its validation. Pure, no I/O.
// input : a CT01 record (below); all fields optional except agreement.form.
//   { agreement:{ form, edition, title, parties:{employer,contractor}, currency, contractPrice, signedDate, commencementDate, governingLaw },
//     exhibits:[{ letter, role:'scope'|'price'|'schedule'|'other', title, fileRef, revision, date }],
//     milestones:[{ id, name, type, contractDate, revisedDate, activityId, bonusRate, ldApplies }],   // NO LD rates: those stay in the setup LD rows (analysis/timecost/costs.js)
//     ld:{ delayRate, rateUnit:'day'|'week' (default 'day'), cap, capBasis, soleRemedy, startsAfter, perfSeparate (bool), perSection, ldClauseRef },
//     noticePeriods:{ delayNoticeDays, detailedClaimDays, timeBar, exceptions },
//     noticeEvents:[{ id, label, date }] (events typed on the Notices screen), noticeServed:{ <eventId>: 'YYYY-MM-DD' } (date the notice was served),
//     scheduleReq:{ baselineLevel, baselineDueDays, ownerReviewDays, updateInterval, dataDateRule, floatOwner, progressMethod, recoveryTriggerDays, delayNoticeDays, software, nativeFormat, wbsRequired, codeDictionaryRef } }
// output: validate(rec) -> [{ path, code }] ([] = valid); never throws on user input.
// units : dates 'YYYY-MM-DD'; money in agreement.currency; LD rate per day or per week (see exposure.js for the week rule).
// source: docs/research/contract-tab-research.md "Model implications".

export const MILESTONE_TYPES = ['completion', 'section', 'key date', 'mechanical', 'sail-away', 'other'];
export const EXHIBIT_ROLES = ['scope', 'price', 'schedule', 'other'];
export const RATE_UNITS = ['day', 'week'];
export const FLOAT_OWNERS = ['employer', 'contractor', 'first-come', 'silent'];

export const blankCT01 = () => ({ agreement: { form: '' }, exhibits: [], milestones: [], ld: { rateUnit: 'day' }, noticePeriods: {}, scheduleReq: {} });

const isoOk = (s: any = undefined) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const blank = (v: any = undefined) => v == null || v === '';

export function validate(rec: any = undefined): any {
  const out: any[] = [], bad = (path: any = undefined, code: any = undefined) => out.push({ path, code });
  const r = rec || {}, a = r.agreement || {}, ld = r.ld || {}, np = r.noticePeriods || {}, sr = r.scheduleReq || {};
  if (blank(a.form)) bad('agreement.form', 'required');
  for (const k of ['signedDate', 'commencementDate']) if (!blank(a[k]) && !isoOk(a[k])) bad('agreement.' + k, 'date');
  if (!blank(a.contractPrice) && !(Number(a.contractPrice) >= 0)) bad('agreement.contractPrice', 'number');
  (r.exhibits || []).forEach((e: any = undefined, i: any = undefined) => {
    if (!blank(e.role) && !EXHIBIT_ROLES.includes(e.role)) bad(`exhibits[${i}].role`, 'enum');
    if (!blank(e.date) && !isoOk(e.date)) bad(`exhibits[${i}].date`, 'date');
  });
  const seen = new Set();
  (r.milestones || []).forEach((m: any = undefined, i: any = undefined) => {
    if (blank(m.id) || seen.has(m.id)) bad(`milestones[${i}].id`, blank(m.id) ? 'required' : 'duplicate'); else seen.add(m.id);
    if (!blank(m.type) && !MILESTONE_TYPES.includes(m.type)) bad(`milestones[${i}].type`, 'enum');
    for (const k of ['contractDate', 'revisedDate']) if (!blank(m[k]) && !isoOk(m[k])) bad(`milestones[${i}].${k}`, 'date');
  });
  if (!blank(ld.rateUnit) && !RATE_UNITS.includes(ld.rateUnit)) bad('ld.rateUnit', 'enum');
  for (const k of ['delayRate', 'cap', 'startsAfter']) if (!blank(ld[k]) && !(Number(ld[k]) >= 0)) bad('ld.' + k, 'number');
  for (const k of ['delayNoticeDays', 'detailedClaimDays']) if (!blank(np[k]) && !(Number(np[k]) >= 0)) bad('noticePeriods.' + k, 'number');
  if (!blank(sr.floatOwner) && !FLOAT_OWNERS.includes(sr.floatOwner)) bad('scheduleReq.floatOwner', 'enum');
  return out;
}
