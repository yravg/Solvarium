// Contract tab (CT-09) · LD sheet: agreement + milestones + LD terms as CSV rows, for the Export. Pure, no I/O.
// input : ldSheetRows(ct01, rows)  ct01 = CT01 record (may be null); rows = milestoneView rows
// output: [[cell]] for util/csv.ts csvText: an Agreement block, an LD block, then one line per milestone. Draft LD rates (no exhibit + clause + page) print their rate with status "draft", as the screen does.

export interface LdSheetCt01 {
  agreement?: {
    form?: string;
    edition?: string;
    title?: string;
    currency?: string;
    contractPrice?: number | string;
    signedDate?: string;
    commencementDate?: string;
    governingLaw?: string;
    parties?: { employer?: string; contractor?: string };
    [k: string]: unknown;
  };
  ld?: {
    rateUnit?: string;
    capBasis?: string;
    soleRemedy?: boolean | string;
    startsAfter?: number | string;
    perfSeparate?: boolean | string;
  };
}

export interface LdSheetMilestoneRow {
  id: string;
  name: string;
  type?: string | null;
  contractDate?: string | null;
  ldDate?: string | null;
  awardedWd?: number | null;
  activityId?: string | null;
  rate?: number | null;
  rateUnit?: string | null;
  cap?: number | null;
  ref?: string | null;
  ldStatus: string;
}

const A = ['form', 'edition', 'title', 'currency', 'contractPrice', 'signedDate', 'commencementDate', 'governingLaw'] as const;

export function ldSheetRows(ct01: LdSheetCt01 | null | undefined, rows: LdSheetMilestoneRow[] | null | undefined): Array<Array<string | number | boolean>> {
  const a = (ct01 && ct01.agreement) || {}, ld = (ct01 && ct01.ld) || {}, p = a.parties || {};
  const out: Array<Array<string | number | boolean>> = [
    ['Agreement'], ...A.map((k) => [k, (a[k] as string | number | boolean | undefined) ?? '']), ['employer', p.employer ?? ''], ['contractor', p.contractor ?? ''], [],
    ['LD terms'], ['rateUnit', ld.rateUnit ?? ''], ['capBasis', ld.capBasis ?? ''], ['soleRemedy', ld.soleRemedy ?? ''], ['startsAfter', ld.startsAfter ?? ''], ['perfSeparate', ld.perfSeparate ?? ''], [],
    ['Milestones'], ['id', 'name', 'type', 'contractDate', 'ldDate', 'awardedWd', 'activityId', 'rate', 'rateUnit', 'cap', 'ref', 'ldStatus'],
  ];
  for (const r of rows || []) out.push([r.id, r.name, r.type ?? '', r.contractDate ?? '', r.ldDate ?? '', r.awardedWd ?? '', r.activityId ?? '', r.rate ?? '', r.rateUnit ?? '', r.cap ?? '', r.ref ?? '', r.ldStatus]);
  return out;
}
