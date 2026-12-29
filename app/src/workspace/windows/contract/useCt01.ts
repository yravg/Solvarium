import { blankCT01 } from '../../../analysis/contract/model.ts';
import { makeAgreement } from '../../../analysis/contract/seed.ts';
import { detectIndustry, INDUSTRY_PACKS } from '../../../agent/industry/index.js';
import { defaultFormFor } from '../../../analysis/contract/exhibitA.ts';
import { isoAddDays } from '../../../util/dates.js';

export const EXT = 'F189';

export interface Ct01SeedOpts {
  currency?: string;
  startDate: string;
  finishDate: string;
}

export interface Ct01ApiLike {
  ext: (id: string) => Record<string, unknown> | null | undefined;
  setExt: (id: string, next: unknown, label?: string) => unknown;
  project: () => { name?: string; currency?: string; [key: string]: unknown } | null | undefined;
  cpm?: () => { makespan?: number; [key: string]: unknown } | null | undefined;
  t: (key: string, vars?: Record<string, unknown>) => string;
  app?: {
    day0ISO?: () => string;
    state?: { startDate?: string };
    _tcBase?: { name?: string };
    [key: string]: unknown;
  };
}

export interface Ct01Context {
  api: Ct01ApiLike;
  t: Ct01ApiLike['t'];
  ct01: Record<string, unknown> | null;
  save: (next: unknown, label?: string) => unknown;
  set: (path: string, value: unknown, label?: string) => unknown;
  project: ReturnType<Ct01ApiLike['project']>;
  seedOpts: Ct01SeedOpts;
  openSection: (sec: string) => void;
  loadSample: () => unknown;
}

export const getCt01 = (api: Pick<Ct01ApiLike, 'ext'>): Record<string, unknown> | null => api.ext(EXT) || null;

export function seedOptsOf(api: Partial<Ct01ApiLike>): Ct01SeedOpts {
  const project = api.project && api.project();
  const app = api.app || {};
  const startDate = (app.day0ISO && app.day0ISO()) || (app.state && app.state.startDate) || '';
  const cpm = api.cpm && api.cpm();
  const finishDate = startDate && cpm && (cpm.makespan ?? 0) > 0 ? isoAddDays(startDate, Math.max(0, Math.ceil(cpm.makespan ?? 0) - 1)) : '';
  return { currency: project ? project.currency : undefined, startDate, finishDate };
}

export function makeCtx(api: Ct01ApiLike, openSection?: (sec: string) => void): Ct01Context {
  const ct01 = getCt01(api);
  const save = (next: unknown, label?: string) => api.setExt(EXT, next, label || 'Contract');
  const set = (path: string, value: unknown, label?: string) => {
    const base = JSON.parse(JSON.stringify(ct01 || blankCT01())) as Record<string, unknown>;
    const keys = path.split('.');
    let o: Record<string, unknown> = base;
    for (const k of keys.slice(0, -1)) {
      const cur = o[k];
      o = (o[k] = cur && typeof cur === 'object' ? (cur as Record<string, unknown>) : {});
    }
    o[keys[keys.length - 1]] = value;
    return save(base, label);
  };
  const project = api.project();
  const seedOpts = seedOptsOf(api);
  const loadSample = () => {
    const name = (api.app && api.app._tcBase && api.app._tcBase.name) || (project && project.name) || '';
    const packId = detectIndustry(name) || INDUSTRY_PACKS[0].id;
    return save((makeAgreement as (opts: Record<string, unknown>) => unknown)({ packId, formId: defaultFormFor(packId), ...seedOpts }), 'Load sample contract agreement');
  };
  return { api, t: api.t, ct01, save, set, project, seedOpts, openSection: openSection || (() => {}), loadSample };
}
