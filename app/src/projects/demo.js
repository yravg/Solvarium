// The demo / tutorial / benchmark project (owner ask, 14 Oct 2026): 1km road #5 by default, Riverside Depot 30 one switch away.
//   demoChoice() / setDemoChoice(v)   'spider' (default) | 'riverside', stored in localStorage like the neighbouring options
//   demoEntry()                       the catalog entry the Demo buttons open (store.js CATALOG)
//   tutorialKey() / shelfCatalog(c)   which tutorial card the Templates shelf shows; demos shelf order
//   openDemoProject(app, opts)        opens (or first clones) the demo and resolves true once its Spider source is ready
//   openBenchmark(app)                openDemoProject, then the Validation tab, whose Spider parity card scores this app's numbers
//                                     against the values Spider stored in the file (pass / fail per field)
// The 9 MB file is fetched only here, on a click (projects/store.js catalogProject), never bundled or inlined in the single file.
// The engine's own cold-start dataset (Riverside, the golden tests) is not touched.
import { catalogEntry } from './store.js';
import { tr } from '../i18n/index.js';
import { tickOnboarding } from '../onboarding/checklist.js';
import { bestEffort } from '../util/safe.js';

const KEY = 'airl.demo.project.v1';
export const DEMO_CHOICES = ['spider', 'riverside'];
const BY = { spider: { demo: 'demo-spider-5', tutorial: 'tutorial-spider-5' }, riverside: { demo: 'demo-riv', tutorial: 'tutorial' } };

const ls = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
export function demoChoice(st = ls()) {
  try { const v = st && st.getItem(KEY); return DEMO_CHOICES.includes(v) ? v : 'spider'; } catch { return 'spider'; }
}
export function setDemoChoice(v, st = ls()) {
  if (!DEMO_CHOICES.includes(v)) return demoChoice(st);
  try { if (st) st.setItem(KEY, v); } catch (e) { bestEffort('private window: the demo choice holds until reload')(e); }
  return v;
}
export const demoEntry = (choice = demoChoice()) => catalogEntry(BY[choice].demo);
export const tutorialKey = (choice = demoChoice()) => BY[choice].tutorial;
const ALL_TUTORIALS = [BY.spider.tutorial, BY.riverside.tutorial];
/** Templates shelf: only the tutorial of the chosen demo (the other stays reachable from New project). */
export const shelfCatalog = (c, choice = demoChoice()) => !ALL_TUTORIALS.includes(c.key) || c.key === tutorialKey(choice);
/** Demos shelf: the chosen demo first. */
export const demoFirst = (list, choice = demoChoice()) => [...list].sort((a, b) => (b.key === BY[choice].demo) - (a.key === BY[choice].demo));
export const isChosenDemo = (c, choice = demoChoice()) => c.key === BY[choice].demo;
/** A saved clone of the chosen demo (codes SP-ROAD-5, SP-ROAD-5-2 ...). */
const cloneOf = (entry) => (p) => p.kind === 'demo' && new RegExp('^' + entry.code + '(-\\d+)?$').test(p.code || '');
export const isDemoClone = (p, choice = demoChoice()) => cloneOf(demoEntry(choice))(p);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// The Spider source rides on the project; wait for it (a few seconds at most) so a caller can read the Spider numbers at once.
async function sourceReady(app, entry) {
  if (!entry.spiderJson) return true;
  for (let i = 0; i < 100; i++) { if (app.project && app.project.spiderSource) return true; await sleep(50); }
  return false;
}

export function openDemoProject(app, { key } = {}) {
  const entry = key ? catalogEntry(key) : demoEntry();
  if (!entry) return Promise.resolve(false);
  return app.wsGuard(async () => {
    app.projUiSet({ demoLoading: entry.name });
    try {
      let rows = await app.projLoad();
      let p = rows.find(cloneOf(entry));
      if (!p) { p = await app.projApi.createProject({ from_template: entry.key }); rows = await app.projLoad(); p = rows.find(r => r.id === p.id) || p; }
      if (!(await app.projOpen(p))) return false;
      tickOnboarding('import', { demo: true }); // a user without a schedule of their own: the demo counts as the import step
      app.setState(s => (s.tab === 'projects' ? { tab: 'dash', tour: -1 } : null));
      return await sourceReady(app, entry);
    } catch (e) {
      // a static / offline build has no public/uploads copy: say so instead of the bare "not found"
      app.projErr(entry.spiderJson && /not found/i.test((e && e.message) || '') ? new Error(tr('projects.demo_absent', { name: entry.name })) : e);
      return false;
    } finally { app.projUiSet({ demoLoading: null }); }
  });
}

export async function openBenchmark(app) {
  const ok = await openDemoProject(app);
  if (!ok) return false;
  app.setState({ tab: 'valid', tour: -1 });
  // the parity card sits below the health checks: bring it into view once the tab has rendered it
  for (let i = 0; i < 60 && typeof document !== 'undefined'; i++) {
    const el = document.querySelector('[data-testid="spider-parity-card"]');
    if (el) { el.scrollIntoView({ block: 'start' }); break; }
    await sleep(50);
  }
  return true;
}
