// US-ST01 · LD share per activity: the working days an activity added to the current slip (slip attribution,
// pack.js contribOf) times the LD rate of the governing milestone. Read-only: the rate comes from Project setup
// (analysis/timecost/costs.js ldRows) and the milestone from the EoT register through contractSelector; nothing here
// writes. A rate that is not confirmed stays labelled as a placeholder; a draft rate (no exhibit, clause and page) is
// left out, as in every other money figure.
import { ldRows, ldRefText } from '../timecost/costs.js';
import { contractSelector } from '../forensics/eot.js';

export const LD_BASIS = 'days added to the slip × LD rate per day';

// → { milestone: { id, name, contract, ld } | null, rate: number | null, cap: number | null,
//     status: 'none' | 'draft' | 'placeholder' | 'referenced' | 'confirmed', placeholder, ref, missing: [parts], text }
//   inputs: Project setup inputs (timecost/model.js inputsFor); reg: the EoT register (readRegister / loadRegister);
//   finishId: the schedule's finish activity (selects the milestone when the register names none); rates: rate-store rows (ratesStore.rates()).
export function ldContext({ inputs, reg, finishId = null, rates = null } = {}) {
  const gov = contractSelector(reg || null, finishId).milestone;
  const rows = ldRows(inputs || {});
  const row = (gov && rows.find(r => r.id === gov.id)) || (!gov ? rows.find(r => r.status !== 'empty') : null) || null;
  const milestone = gov ? { id: gov.id, name: gov.name, contract: gov.contract, ld: gov.ld } : row && row.id ? { id: row.id, name: row.name || '', contract: null, ld: row.ldDate || null } : null;
  const none = (text) => ({ milestone, rate: null, cap: null, status: 'none', placeholder: false, ref: null, missing: [], text });
  if (!row || row.status === 'empty') return none(milestone ? 'No LD rate is set for ' + milestone.id + ' in Project setup' : 'No LD rate or governing milestone is set');
  if (row.status === 'draft') return { ...none('LD rate left out as a draft: exhibit, clause and page are not all entered'), status: 'draft', ref: ldRefText(row.ref), missing: ['exhibit', 'clause', 'page'].filter(f => !(row.ref && String(row.ref[f] ?? '').trim())) };
  const stored = (rates || []).find(r => r.id === 'ldRate:' + row.id) || null;
  const confirmed = !!(stored && stored.confirmed);
  const placeholder = row.source === 'demo' || (!!stored && !confirmed);
  const status = placeholder ? 'placeholder' : confirmed ? 'confirmed' : 'referenced';
  return { milestone, rate: row.rate, cap: row.cap, status, placeholder, ref: ldRefText(row.ref), missing: [],
    text: (milestone ? milestone.id + ' · ' : '') + 'LD rate ' + row.rate + ' per day' + (ldRefText(row.ref) ? ' · ' + ldRefText(row.ref) : '') + (placeholder ? ' · placeholder rate' : '') };
}

// LD money of one activity: its days added to the slip times the rate. null without a rate or a slip attribution;
// days that shortened the slip count as 0.
export const ldShareOf = (contribWd, ld) => (!ld || ld.rate == null || contribWd == null ? null : Math.max(0, contribWd) * ld.rate);

// Total of the shares, capped at the LD cap when one is set.
export function ldTotal(shares, ld) {
  const v = shares.filter(x => x != null);
  if (!v.length || !ld) return null;
  const sum = v.reduce((a, b) => a + b, 0);
  return ld.cap != null ? Math.min(sum, ld.cap) : sum;
}

export const fmtLd = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-GB'));
