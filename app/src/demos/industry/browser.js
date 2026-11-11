// The industry demo files in the browser: the shipped Spider samples the writer needs are fetched once, the builder and the writer load on the
// first use, and a file name becomes its .sprj bytes (Projects > Demos open / download, the Risk screen's scenario siblings).
import { demoFileUrl } from '../../projects/demoFiles.js';
import { DEMO_TEMPLATE, DEMO_DONOR } from './catalog.js';

let ready = null;
const fetchBytes = async ({ folder, name }) => { const r = await fetch(demoFileUrl(folder, name)); if (!r.ok) throw new Error(name + ': HTTP ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
/** name: an industry demo file name (catalog.js industryFileName) -> Promise<Uint8Array> */
export async function industryDemoBytes(name) {
  if (!ready) ready = Promise.all([import('./index.js'), fetchBytes(DEMO_TEMPLATE), fetchBytes(DEMO_DONOR)]).catch((e) => { ready = null; throw e; });
  const [mod, t, d] = await ready;
  return mod.industryFileBytes(name, t, d);
}
