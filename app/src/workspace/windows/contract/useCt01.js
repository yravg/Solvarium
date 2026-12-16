import { blankCT01 } from '../../../analysis/contract/model.js';
import { makeAgreement } from '../../../analysis/contract/seed.js';
import { detectIndustry, INDUSTRY_PACKS } from '../../../agent/industry/index.js';
import { defaultFormFor } from '../../../analysis/contract/exhibitA.js';
import { isoAddDays } from '../../../util/dates.js';

export const EXT = 'F189';
export const getCt01 = (api) => api.ext(EXT) || null;

export function seedOptsOf(api) {
  const project = api.project && api.project();
  const app = api.app || {};
  const startDate = (app.day0ISO && app.day0ISO()) || (app.state && app.state.startDate) || '';
  const cpm = api.cpm && api.cpm();
  const finishDate = startDate && cpm && cpm.makespan > 0 ? isoAddDays(startDate, Math.max(0, Math.ceil(cpm.makespan) - 1)) : '';
  return { currency: project && project.currency, startDate, finishDate };
}

export function makeCtx(api, openSection) {
  const ct01 = getCt01(api);
  const save = (next, label) => api.setExt(EXT, next, label || 'Contract');
  const set = (path, value, label) => {
    const base = JSON.parse(JSON.stringify(ct01 || blankCT01())), keys = path.split('.');
    let o = base; for (const k of keys.slice(0, -1)) o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {};
    o[keys[keys.length - 1]] = value;
    return save(base, label);
  };
  const project = api.project();
  const seedOpts = seedOptsOf(api);
  const loadSample = () => {
    const name = (api.app && api.app._tcBase && api.app._tcBase.name) || (project && project.name) || '';
    const packId = detectIndustry(name) || INDUSTRY_PACKS[0].id;
    return save(makeAgreement({ packId, formId: defaultFormFor(packId), ...seedOpts }), 'Load sample contract agreement');
  };
  return { api, t: api.t, ct01, save, set, project, seedOpts, openSection: openSection || (() => {}), loadSample };
}
