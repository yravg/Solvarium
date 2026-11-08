// Contract tab (CT-07) · seed: a synthetic sample agreement, so the tab can be tried and scenario projects can carry one. Pure, no I/O.
// input : makeAgreement({ packId?, formId?, sample? })  sample false = the same defaults with every synthetic name, price, date and milestone left blank (the empty state's Create)  packId default 'offshore-oil-gas'; formId default = the pack's typical form (exhibitA.js defaultFormFor)
// output: a CT01 record (model.js) plus { sample: true, exhibitA: { items, deliverables, interfaces, exclusions } }; fresh copy on every call, valid under model.validate.
//   notice periods come from forms.js (weeks stored as days); schedule requirements from scheduleReq.js; LD rate and cap are NOT seeded (they live in the setup LD rows).
// units : dates 'YYYY-MM-DD'; synthetic parties and figures only.
import { blankCT01, FLOAT_OWNERS } from './model.js';
import { formFor } from './forms.js';
import { scheduleReqFor } from './scheduleReq.js';
import { exhibitAFor, defaultFormFor } from './exhibitA.js';

const DEFAULT_PACK = 'offshore-oil-gas';

export function makeAgreement({ packId, formId, sample = true } = {}) {
  const A = exhibitAFor(packId) || exhibitAFor(DEFAULT_PACK), form = formId || defaultFormFor(A.packId);
  const f = formFor(form), n = f ? f.notice : null, k = n && n.unit === 'week' ? 7 : 1, sr = scheduleReqFor(form);
  const rec = blankCT01();
  rec.sample = true;
  rec.agreement = { form, edition: f ? f.edition : '', title: 'Sample agreement', parties: { employer: 'Employer (sample)', contractor: 'Contractor (sample)' },
    currency: 'USD', contractPrice: 10000000, signedDate: '2024-06-03', commencementDate: '2024-07-15', governingLaw: 'Sample jurisdiction' };
  rec.exhibits = [['A', 'scope', 'Scope of work'], ['B', 'price', 'Price'], ['C', 'schedule', 'Schedule requirements']].map(([letter, role, title]) => ({ letter, role, title, revision: '0', date: '2024-06-03' }));
  const { packId: _p, ...exA } = A;
  rec.exhibitA = exA;
  rec.milestones = [{ id: 'M-COMP', name: 'Completion', type: 'completion', contractDate: '2025-07-15', ldApplies: true }];
  rec.ld = { rateUnit: 'day', ldClauseRef: (f && f.ld.clauseRef) || undefined };
  if (n) rec.noticePeriods = { delayNoticeDays: n.delayDays == null ? undefined : n.delayDays * k, detailedClaimDays: n.claimDays == null ? undefined : n.claimDays * k, timeBar: n.timeBar ?? undefined, exceptions: n.note };
  if (sr) rec.scheduleReq = Object.fromEntries(Object.entries(sr).map(([key, v]) => [key, v.value]));
  if (rec.scheduleReq.floatOwner && !FLOAT_OWNERS.includes(rec.scheduleReq.floatOwner)) delete rec.scheduleReq.floatOwner; // shortcut: scheduleReq.js says 'shared' for alliance, model.js has no such owner; left unset, upgrade when the model adds it
  if (!sample) {
    delete rec.sample; Object.assign(rec.agreement, { title: '', parties: { employer: '', contractor: '' }, currency: '', contractPrice: undefined, signedDate: '', commencementDate: '', governingLaw: '' });
    rec.exhibits.forEach((e) => { e.revision = ''; e.date = ''; }); rec.milestones = [];
  }
  return JSON.parse(JSON.stringify(rec)); // drops the undefined keys, detaches shared arrays
}
