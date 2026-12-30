// Contract tab (CT-07) · seed: a synthetic sample agreement, so the tab can be tried and scenario projects can carry one. Pure, no I/O.
// input : makeAgreement({ packId?, formId?, sample? })  sample false = the same defaults with every synthetic name, price, date and milestone left blank (the empty state's Create)  packId default 'offshore-oil-gas'; formId default = the pack's typical form (exhibitA.ts defaultFormFor)
// output: a CT01 record (model.js) plus { sample: true, exhibitA: { items, deliverables, interfaces, exclusions } }; fresh copy on every call, valid under model.validate.
//   notice periods come from forms.js (weeks stored as days); schedule requirements from scheduleReq.ts; LD rate and cap are NOT seeded (they live in the setup LD rows).
// units : dates 'YYYY-MM-DD'; synthetic parties and figures only.
import { blankCT01, FLOAT_OWNERS } from './model.ts';
import { formFor } from './forms.ts';
import { scheduleReqFor } from './scheduleReq.ts';
import { exhibitAFor, defaultFormFor } from './exhibitA.ts';

export interface MakeAgreementOptions {
  packId?: string;
  formId?: string;
  sample?: boolean;
  currency?: string;
  startDate?: string;
  finishDate?: string;
}

export interface SeededAgreementRecord {
  sample?: boolean;
  agreement: {
    form: string;
    edition: string;
    title: string;
    parties: { employer: string; contractor: string };
    currency: string;
    contractPrice?: number;
    signedDate: string;
    commencementDate: string;
    governingLaw: string;
  };
  exhibits: Array<{ letter: string; role: string; title: string; revision: string; date: string }>;
  exhibitA: Record<string, unknown>;
  milestones: Array<{ id: string; name: string; type: string; contractDate: string; ldApplies: boolean }>;
  ld: { rateUnit: string; ldClauseRef?: string };
  noticePeriods?: { delayNoticeDays?: number; detailedClaimDays?: number; timeBar?: boolean; exceptions?: string };
  scheduleReq: Record<string, unknown>;
  [k: string]: unknown;
}

const DEFAULT_PACK = 'offshore-oil-gas';
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SYM_CUR: Record<string, string> = { '$': 'USD', '£': 'GBP', '€': 'EUR', '¥': 'JPY', 'Rp': 'IDR', 'RP': 'IDR', 'R$': 'BRL', 'S$': 'SGD', 'A$': 'AUD', 'RM': 'MYR' };

export function normCurrency(c: unknown): string {
  const s = String(c || '').trim();
  if (!s) return 'USD';
  if (SYM_CUR[s]) return SYM_CUR[s];
  if (/^[A-Z]{3}$/.test(s.toUpperCase())) return s.toUpperCase();
  return 'USD';
}

function shiftIso(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function makeAgreement({ packId, formId, sample = true, currency, startDate, finishDate }: MakeAgreementOptions = {}): SeededAgreementRecord {
  const A = exhibitAFor(packId || '') || exhibitAFor(DEFAULT_PACK)!;
  const form = formId || defaultFormFor(A.packId) || '';
  const f = formFor(form) as { edition?: string; notice?: { unit?: string; delayDays?: number | null; claimDays?: number | null; timeBar?: boolean | null; note?: string } | null; ld?: { clauseRef?: string } } | null;
  const n = f ? f.notice : null, k = n && n.unit === 'week' ? 7 : 1, sr = scheduleReqFor(form);
  const hasStart = ISO.test(String(startDate || ''));
  const commencementDate = hasStart && startDate ? startDate : '2024-07-15';
  const signedDate = hasStart && startDate ? shiftIso(startDate, -30) : '2024-06-03';
  const contractDate = ISO.test(String(finishDate || '')) && finishDate ? finishDate : hasStart && startDate ? shiftIso(startDate, 365) : '2025-07-15';
  const rec = blankCT01() as unknown as SeededAgreementRecord;
  rec.sample = true;
  rec.agreement = { form, edition: (f && f.edition) || '', title: 'Sample agreement', parties: { employer: 'Employer (sample)', contractor: 'Contractor (sample)' },
    currency: normCurrency(currency), contractPrice: 10000000, signedDate, commencementDate, governingLaw: 'Sample jurisdiction' };
  rec.exhibits = [['A', 'scope', 'Scope of work'], ['B', 'price', 'Price'], ['C', 'schedule', 'Schedule requirements']].map(([letter, role, title]) => ({ letter, role, title, revision: '0', date: signedDate }));
  const { packId: _p, ...exA } = A;
  rec.exhibitA = exA;
  rec.milestones = [{ id: 'M-COMP', name: 'Completion', type: 'completion', contractDate, ldApplies: true }];
  rec.ld = { rateUnit: 'day', ldClauseRef: (f && f.ld && f.ld.clauseRef) || undefined };
  if (n) rec.noticePeriods = { delayNoticeDays: n.delayDays == null ? undefined : n.delayDays * k, detailedClaimDays: n.claimDays == null ? undefined : n.claimDays * k, timeBar: n.timeBar ?? undefined, exceptions: n.note };
  if (sr) rec.scheduleReq = Object.fromEntries(Object.entries(sr).map(([key, v]) => [key, v.value]));
  if (rec.scheduleReq.floatOwner && !(FLOAT_OWNERS as string[]).includes(String(rec.scheduleReq.floatOwner))) delete rec.scheduleReq.floatOwner; // shortcut: scheduleReq.ts says 'shared' for alliance, model.js has no such owner; left unset, upgrade when the model adds it
  if (!sample) {
    delete rec.sample; Object.assign(rec.agreement, { title: '', parties: { employer: '', contractor: '' }, currency: '', contractPrice: undefined, signedDate: '', commencementDate: '', governingLaw: '' });
    rec.exhibits.forEach((e) => { e.revision = ''; e.date = ''; }); rec.milestones = [];
  }
  return JSON.parse(JSON.stringify(rec)) as SeededAgreementRecord; // drops the undefined keys, detaches shared arrays
}
