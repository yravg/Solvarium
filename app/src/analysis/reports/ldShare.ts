// US-ST01 · LD share per activity: the working days an activity added to the current slip (slip attribution,
// pack.js contribOf) times the LD rate of the governing milestone. Read-only: the rate comes from Project setup
// (analysis/timecost/costs.js ldRows) and the milestone from the EoT register through contractSelector; nothing here
// writes. A rate that is not confirmed stays labelled as a placeholder; a draft rate (no exhibit, clause and page) is
// left out, as in every other money figure.
import { ldRows, ldRefText } from '../timecost/costs.js';
import { contractSelector } from '../forensics/eot.ts';
import { wasmReportsLdShareBatch } from '../../engine/analysisWasmBridge.ts';

export type LdContextStatus = 'none' | 'draft' | 'placeholder' | 'referenced' | 'confirmed';

export interface LdMilestoneInfo {
  id: string;
  name: string;
  contract: string | null;
  ld: string | null;
}

export interface LdContextResult {
  milestone: LdMilestoneInfo | null;
  rate: number | null;
  cap: number | null;
  status: LdContextStatus;
  placeholder: boolean;
  ref: string | null;
  missing: string[];
  text: string;
}

export interface LdRateStoreRow {
  id: string;
  confirmed?: boolean;
}

export interface LdContextInput {
  inputs?: Record<string, unknown> | null;
  reg?: unknown;
  finishId?: string | null;
  rates?: LdRateStoreRow[] | null;
}

interface LdRowShape {
  id?: string;
  name?: string;
  status: string;
  rate: number;
  cap: number | null;
  source?: string;
  ldDate?: string | null;
  ref?: Record<string, unknown>;
}

export const LD_BASIS = 'days added to the slip × LD rate per day';

// → { milestone: { id, name, contract, ld } | null, rate: number | null, cap: number | null,
//     status: 'none' | 'draft' | 'placeholder' | 'referenced' | 'confirmed', placeholder, ref, missing: [parts], text }
//   inputs: Project setup inputs (timecost/model.js inputsFor); reg: the EoT register (readRegister / loadRegister);
//   finishId: the schedule's finish activity (selects the milestone when the register names none); rates: rate-store rows (ratesStore.rates()).
export function ldContext({ inputs, reg, finishId = null, rates = null }: LdContextInput = {}): LdContextResult {
  const gov = contractSelector(reg || null, finishId).milestone as LdMilestoneInfo | null;
  const rows = ldRows(inputs || {}) as LdRowShape[];
  const row = (gov && rows.find(r => r.id === gov.id)) || (!gov ? rows.find(r => r.status !== 'empty') : null) || null;
  const milestone: LdMilestoneInfo | null = gov ? { id: gov.id, name: gov.name, contract: gov.contract, ld: gov.ld } : row && row.id ? { id: row.id, name: row.name || '', contract: null, ld: row.ldDate || null } : null;
  const none = (text: string): LdContextResult => ({ milestone, rate: null, cap: null, status: 'none', placeholder: false, ref: null, missing: [], text });
  if (!row || row.status === 'empty') return none(milestone ? 'No LD rate is set for ' + milestone.id + ' in Project setup' : 'No LD rate or governing milestone is set');
  if (row.status === 'draft') return { ...none('LD rate left out as a draft: exhibit, clause and page are not all entered'), status: 'draft', ref: ldRefText(row.ref), missing: ['exhibit', 'clause', 'page'].filter(f => !(row.ref && String(row.ref[f] ?? '').trim())) };
  const stored = (rates || []).find(r => r.id === 'ldRate:' + row.id) || null;
  const confirmed = !!(stored && stored.confirmed);
  const placeholder = row.source === 'demo' || (!!stored && !confirmed);
  const status: LdContextStatus = placeholder ? 'placeholder' : confirmed ? 'confirmed' : 'referenced';
  const refText = ldRefText(row.ref);
  return {
    milestone, rate: row.rate, cap: row.cap, status, placeholder, ref: refText, missing: [],
    text: (milestone ? milestone.id + ' · ' : '') + 'LD rate ' + row.rate + ' per day' + (refText ? ' · ' + refText : '') + (placeholder ? ' · placeholder rate' : ''),
  };
}

// LD money of one activity: its days added to the slip times the rate. null without a rate or a slip attribution;
// days that shortened the slip count as 0.
export const ldShareOf = (contribWd: number | null | undefined, ld: { rate?: number | null } | null | undefined): number | null =>
  (!ld || ld.rate == null || contribWd == null ? null : Math.max(0, contribWd) * ld.rate);

// Total of the shares, capped at the LD cap when one is set.
export function ldTotal(shares: Array<number | null | undefined>, ld: { cap?: number | null } | null | undefined): number | null {
  if (!ld) return null;
  const w = shares.length ? wasmReportsLdShareBatch(
    new Float64Array(shares.map((x) => (x != null ? x : NaN))),
    1,
    ld.cap != null ? 1 : 0,
    ld.cap ?? 0,
  ) : null;
  if (w) return Number.isFinite(w[shares.length]) ? w[shares.length] : null;
  const v = shares.filter((x): x is number => x != null);
  if (!v.length) return null;
  const sum = v.reduce((a, b) => a + b, 0);
  return ld.cap != null ? Math.min(sum, ld.cap) : sum;
}

export const fmtLd = (v: number | null | undefined): string => (v == null ? '—' : Math.round(v).toLocaleString('en-GB'));
