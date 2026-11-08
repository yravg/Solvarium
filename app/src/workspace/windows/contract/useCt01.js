// Contract tab: read and write the project's CT01 record (project.ext.F189, saved with every version, undoable).
// ctx given to every section: { api, t, ct01, save(next, label), set(path, value), project, readOnly }.
import { blankCT01 } from '../../../analysis/contract/model.js';

export const EXT = 'F189';
export const getCt01 = (api) => api.ext(EXT) || null;

export function makeCtx(api) {
  const ct01 = getCt01(api);
  const save = (next, label) => api.setExt(EXT, next, label || 'Contract');
  // set('agreement.form', v) copies the path, so the stored record is never mutated in place
  const set = (path, value, label) => {
    const base = JSON.parse(JSON.stringify(ct01 || blankCT01())), keys = path.split('.');
    let o = base; for (const k of keys.slice(0, -1)) o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {};
    o[keys[keys.length - 1]] = value;
    return save(base, label);
  };
  return { api, t: api.t, ct01, save, set, project: api.project() };
}
