// Industry demo projects (Projects > Demos, one folder per industry): eight invented projects, each in five progress updates (.001-.005) and
// the three Spider risk scenario siblings (_opt / _exp / _pes) of every update, built on demand from plain-data specs (specs/*.js) and written
// as .sprj by io/sprjWrite.js on a shipped Spider sample file (DEMO_TEMPLATE). Nothing here is committed as a binary.
//   INDUSTRY_SPECS (also SPECS, SchedGen's corpus name)  the specs, in shelf order
//   buildIndustryProject(spec, { version, scenario, seed })   -> Spider JSON shape (build.js)
//   industryFiles(spec) -> [{ name, version, scenario }]        the 20 file names of one industry (<file>.00n.sprj, <file>_opt.00n.sprj ...)
//   parseIndustryFile(name) -> { spec, version, scenario } | null
//   industryFileBytes(name, templateBytes, donorBytes?) -> Uint8Array   the .sprj of one file name
import { parseIndustryFile } from './catalog.js';
import { buildIndustryProject } from './build.js';
import { encodeSprj, withDonorTables } from '../../io/sprjWrite.js';

export { buildIndustryProject };
export { INDUSTRY_SPECS, INDUSTRY_SPECS as SPECS, DEMO_TEMPLATE, DEMO_DONOR, SCENARIOS, industryFileName, industryFiles, parseIndustryFile } from './catalog.js';

/** templateBytes: DEMO_TEMPLATE; donorBytes: DEMO_DONOR (optional: without it the holidays are left out of the file) */
let joined = null;
export function industryFileBytes(name, templateBytes, donorBytes) {
  const f = parseIndustryFile(name);
  if (!f) throw new Error('not an industry demo file: ' + name);
  if (donorBytes && !(joined && joined.t === templateBytes && joined.d === donorBytes)) joined = { t: templateBytes, d: donorBytes, b: withDonorTables(templateBytes, donorBytes) };
  const sp = buildIndustryProject(f.spec, { version: f.version, scenario: f.scenario });
  if (!donorBytes) { sp.excepts = []; sp.calendarsExcepts = []; }
  return encodeSprj(sp, donorBytes ? joined.b : templateBytes);
}
