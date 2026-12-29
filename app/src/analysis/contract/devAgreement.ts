// Contract tab (CT-08) · attach a synthetic agreement to a Development folder project, so every scenario opens with a contract standard.
// input : devAgreement(item, startDate)  item = a devFolder item ({ kind:'benchmark'|'pack'|'cycle', key }); startDate 'YYYY-MM-DD'
// output: a CT01 record from seed.js (form = the pack's first library contract, labelled sample); withDevAgreement(project, item, startDate) returns the project with it under ext.F189 (kept if one is already there).
// units : dates 'YYYY-MM-DD'; synthetic data only. The offshore scenarios use the offshore pack, the 1 km road the road pack.
import { makeAgreement } from './seed.js';

export interface DevFolderItem {
  kind: 'benchmark' | 'pack' | 'cycle' | string;
  key: string;
}

export interface DevAgreementOptions {
  finishDate?: string;
  currency?: string;
}

export interface DevAgreementProject {
  currency?: string;
  ext?: { F189?: unknown; [k: string]: unknown };
  [k: string]: unknown;
}

const packOf = (item: DevFolderItem): string => (item.kind === 'pack' ? String(item.key).slice(5) : item.kind === 'cycle' ? 'road' : 'offshore-oil-gas');

export function devAgreement(item: DevFolderItem, startDate: string, opts: DevAgreementOptions = {}) {
  return (makeAgreement as (o: Record<string, unknown>) => unknown)({ packId: packOf(item), startDate, finishDate: opts.finishDate, currency: opts.currency });
}

export const withDevAgreement = <T extends DevAgreementProject>(project: T, item: DevFolderItem, startDate: string): T =>
  (project.ext && project.ext.F189 ? project : { ...project, ext: { ...(project.ext || {}), F189: devAgreement(item, startDate, { currency: project && project.currency }) } });
