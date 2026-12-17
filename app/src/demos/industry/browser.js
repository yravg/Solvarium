import { parseIndustryFile } from './catalog.js';

let ready = null;
export async function industryDemoBytes(name) {
  const f = parseIndustryFile(name);
  if (!f) throw new Error('not an industry demo file: ' + name);
  if (!ready) ready = import('./build.js').catch((e) => { ready = null; throw e; });
  const { buildIndustryProject } = await ready;
  const sp = buildIndustryProject(f.spec, { version: f.version, scenario: f.scenario });
  return new TextEncoder().encode(JSON.stringify(sp));
}
