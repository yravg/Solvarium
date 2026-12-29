import { priceProject } from '../../analysis/timecost/costs.js';
import { crashModel } from '../../analysis/timecost/crash.js';
import { replay, tcResult } from '../../analysis/timecost/model.ts';
import { need, stable } from './model.ts';

export interface CrashOp {
  type: 'manual' | 'auto' | string;
  [k: string]: unknown;
}

export interface CrashSetup {
  inputs: any;
  ops: CrashOp[];
  softened?: unknown;
  result: unknown;
}

export interface CrashScenarioInput extends CrashSetup {
  name: string;
}

export interface CrashModelOwner {
  name?: string;
  day0?: string;
  project?: { name?: string; activities?: unknown[]; [k: string]: any } | any;
  cpm?: unknown;
  [k: string]: any;
}

export interface CrashCaseOutput {
  name: string;
  project: unknown;
  res: unknown;
  options: { cuts: unknown; crash: CrashSetup };
}

export interface CrashSpecOutput {
  title: string | undefined;
  day0: string | undefined;
  base: { name: string; project: CrashModelOwner['project']; res: unknown };
  cases: CrashCaseOutput[];
}

export function repeatCuts(project: any, cpm: unknown, setup: any): {
  m: { ok: boolean; p: any; res: any };
  log: unknown[];
  cuts: unknown;
  [k: string]: unknown;
} {
  const { inputs, ops, softened, result } = setup;
  need(Array.isArray(ops) && ops.length <= 1000 && ops.length * project.activities.length <= 4000000 && ops.every((o) => o.type === 'manual' || o.type === 'auto'), 'Invalid time-cost steps.');
  const price = priceProject(project, cpm, inputs, null);
  const model = crashModel(project, inputs, { normalDirect: price.direct, coverage: price.coverage.state });
  const state = replay(model, ops, softened);
  need(state.m.ok && state.log.length === ops.length + 1 && Boolean(result) && stable(tcResult(state)) === stable(result), 'Time, cost or sequence changed. Open the source version and run the scenario again.');
  return state;
}

export function crashSpec(mo: CrashModelOwner, scenarios: Array<CrashScenarioInput | Record<string, any>>, reference: string): CrashSpecOutput {
  return {
    title: mo.project.name || mo.name,
    day0: mo.day0,
    base: { name: reference, project: mo.project, res: mo.cpm },
    cases: scenarios.map((sc: any) => {
      const crash: CrashSetup = { inputs: sc.inputs, ops: sc.ops, softened: sc.softened, result: sc.result };
      const state = repeatCuts(mo.project, mo.cpm, crash);
      return { name: sc.name, project: state.m.p, res: state.m.res, options: { cuts: state.cuts, crash } };
    }),
  };
}
