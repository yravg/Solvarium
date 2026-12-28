// F41 demo inputs as Projects-store records beside a version (T-22-05 stored shape).
// One record kind per input group; every row keeps demo: true and every generated number keeps its
// { value, unit, demo: true } wrapper, so a stored value still shows the "demo value" tag.
//   demo.rates       one row, id 'money': seed, project, rev, dataDate, money, ldFrom, contract milestones
//   demo.revisions   rev 01..07, id = rev: data date, progress, M060, parity result
//   demo.eot         EoT register rows (EOT-01 …)
//   demo.crash       crash limits per activity: maxCutWd, slope
//   demo.risks       risk register rows (R01 …)
//   demo.threePoint  min / most likely / max per activity
import type {
  DemoInputsBundle,
  DemoRevisionEntry,
  DemoContractMilestone,
  DemoEotEntry,
  DemoMoneyInputs,
  DemoCrashEntry,
  DemoThreePointEntry,
  DemoRiskEntry,
  DemoValue,
} from './demoInputs.ts';

export type DemoInputKind = 'rates' | 'revisions' | 'eot' | 'crash' | 'risks' | 'threePoint';

export interface DemoRatesRecord {
  id: 'money';
  seed: number;
  project: string;
  rev: string;
  dataDate: string;
  money: DemoMoneyInputs;
  ldFrom: DemoValue<string>;
  milestones: DemoContractMilestone[];
  demo: true;
}

export type DemoRevisionRecord = DemoRevisionEntry & { id: string };

export interface DemoRecordsMap {
  rates: DemoRatesRecord[];
  revisions: DemoRevisionRecord[];
  eot: DemoEotEntry[];
  crash: DemoCrashEntry[];
  risks: DemoRiskEntry[];
  threePoint: DemoThreePointEntry[];
}

export interface DemoProjectLike {
  kind?: string;
  code?: string;
  cutoffs?: Array<{ id: string }>;
}

export interface DemoInputsStore {
  loadRecords: (cid: string, kind: string) => Array<{ id: string; [key: string]: unknown }>;
  deleteRecord: (cid: string, kind: string, id: string) => unknown;
  saveRecord: (cid: string, kind: string, rec: unknown, opts: { carry: boolean }) => unknown;
}

export const INPUT_KINDS: readonly DemoInputKind[] = ['rates', 'revisions', 'eot', 'crash', 'risks', 'threePoint'];
export const kindOf = (k: DemoInputKind): string => 'demo.' + k;

/** generateDemoInputs() result → { [group]: rows[] } in the stored shape. */
export function toRecords(inp: DemoInputsBundle): DemoRecordsMap {
  return {
    rates: [{ id: 'money', seed: inp.seed, project: inp.project, rev: inp.rev, dataDate: inp.dataDate, money: inp.money, ldFrom: inp.contract.ldFrom, milestones: inp.contract.milestones, demo: true }],
    revisions: inp.revisions.map(r => ({ ...r, id: r.rev })),
    eot: inp.contract.eot, crash: inp.crash, risks: inp.riskRegister, threePoint: inp.threePoint,
  };
}

/** Stored rows → the generateDemoInputs() shape, or null when no demo inputs are stored. */
export function fromRecords(recs: Partial<DemoRecordsMap>): DemoInputsBundle | null {
  const m = (recs.rates || [])[0];
  if (!m) return null;
  return {
    seed: m.seed, project: m.project, rev: m.rev, dataDate: m.dataDate,
    revisions: (recs.revisions || []).map(({ id: _id, ...r }) => r),
    contract: { milestones: m.milestones, eot: recs.eot || [], ldFrom: m.ldFrom },
    money: m.money, crash: recs.crash || [], threePoint: recs.threePoint || [], riskRegister: recs.risks || [],
  };
}

// T-22-09 store API. Generated inputs are written only to the construction demo (a Riverside clone from the
// Demos shelf or the tutorial); any other project is refused, so real projects keep "set in project setup".
export const isConstructionDemo = (p: DemoProjectLike | null | undefined): boolean =>
  !!p && p.kind === 'demo' && /^(DEMO-RIV|TUT1)(-\d+)?$/.test(p.code || '');

/** Replace the demo inputs stored on version `cid` of `project` (regenerate = same call). Kinds carry into new versions. */
export function saveDemoInputs(store: DemoInputsStore, project: DemoProjectLike | null | undefined, cid: string, inputs: DemoInputsBundle): DemoRecordsMap {
  if (!isConstructionDemo(project)) throw new Error('Generated inputs are saved only to the construction demo; ' + ((project && project.code) || 'this project') + ' keeps its inputs "set in project setup"');
  if (!(project!.cutoffs || []).some(c => c.id === cid)) throw new Error('Version ' + cid + ' is not part of ' + project!.code);
  const recs = toRecords(inputs);
  for (const k of INPUT_KINDS) {
    const kind = kindOf(k);
    for (const r of store.loadRecords(cid, kind)) store.deleteRecord(cid, kind, r.id);
    for (const r of recs[k]) store.saveRecord(cid, kind, r, { carry: true });
  }
  return recs;
}
export const loadDemoInputs = (store: DemoInputsStore, cid: string): DemoInputsBundle | null =>
  fromRecords(Object.fromEntries(INPUT_KINDS.map(k => [k, store.loadRecords(cid, kindOf(k))])) as Partial<DemoRecordsMap>);
