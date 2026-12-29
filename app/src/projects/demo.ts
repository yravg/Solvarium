// The demo / tutorial / benchmark project (owner ask, 14 Oct 2026): 1km road #5 by default, Riverside Depot 30 one switch away.
//   demoChoice() / setDemoChoice(v)   'spider' (default) | 'riverside', stored in localStorage like the neighbouring options
//   demoEntry()                       the catalog entry the Demo buttons open (store.ts CATALOG)
//   tutorialKey() / shelfCatalog(c)   which tutorial card the Templates shelf shows; demos shelf order
//   openDemoProject(app, opts)        opens (or first clones) the demo and resolves true once its Spider source is ready
//   openBenchmark(app)                openDemoProject, then the Benchmark table over the Gantt (views/BenchmarkDialog.tsx): this app's numbers
//                                     against the values Spider stored in the file, per activity (pass / fail per value)
// The 9 MB file is fetched only here, on a click (projects/store.ts catalogProject), never bundled or inlined in the single file.
// The engine's own cold-start dataset (Riverside, the golden tests) is not touched.
import { catalogEntry } from './store.ts';
import type { CatalogEntry } from './store.ts';
import { tr } from '../i18n/index.js';
import { tickOnboarding } from '../onboarding/checklist.js';
import { bestEffort } from '../util/safe.ts';

const KEY = 'airl.demo.project.v1';
export const DEMO_CHOICES = ['spider', 'riverside'] as const;
export type DemoChoice = (typeof DEMO_CHOICES)[number];
const BY: Record<DemoChoice, { demo: string; tutorial: string }> = { spider: { demo: 'demo-spider-5', tutorial: 'tutorial-spider-5' }, riverside: { demo: 'demo-riv', tutorial: 'tutorial' } };

export interface DemoCatalogCard {
  key?: string;
  [key: string]: any;
}

export interface DemoProjectRow {
  id?: string | number;
  kind?: string;
  code?: string;
}

export interface DemoApp {
  project?: { spiderSource?: unknown } | null;
  wsGuard?: (fn: () => Promise<boolean>) => Promise<boolean>;
  projUiSet?: (patch: Record<string, unknown>) => void;
  projLoad?: () => Promise<DemoProjectRow[]>;
  projApi?: { createProject: (opts: { from_template: string }) => Promise<DemoProjectRow> };
  projOpen?: (p: DemoProjectRow) => Promise<boolean>;
  setState?: (next: Record<string, unknown> | ((s: { tab?: string }) => Record<string, unknown> | null)) => void;
  projErr?: (e: unknown) => void;
  [key: string]: unknown;
}

const ls = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
export function demoChoice(st: Storage | null = ls()): DemoChoice {
  try { const v = st && st.getItem(KEY); return (DEMO_CHOICES as readonly string[]).includes(v || '') ? (v as DemoChoice) : 'spider'; } catch { return 'spider'; }
}
export function setDemoChoice(v: string, st: Storage | null = ls()): DemoChoice {
  if (!(DEMO_CHOICES as readonly string[]).includes(v)) return demoChoice(st);
  try { if (st) st.setItem(KEY, v); } catch (e) { bestEffort('private window: the demo choice holds until reload')(e); }
  return v as DemoChoice;
}
export const demoEntry = (choice: DemoChoice = demoChoice()): CatalogEntry | null => catalogEntry(BY[choice].demo);
export const tutorialKey = (choice: DemoChoice = demoChoice()): string => BY[choice].tutorial;
const ALL_TUTORIALS = [BY.spider.tutorial, BY.riverside.tutorial];
/** Templates shelf: only the tutorial of the chosen demo (the other stays reachable from New project). */
export const shelfCatalog = (c: DemoCatalogCard, choice: DemoChoice = demoChoice()): boolean => !ALL_TUTORIALS.includes(c.key || '') || c.key === tutorialKey(choice);
/** Demos shelf: the chosen demo first. */
export const demoFirst = <T extends DemoCatalogCard>(list: T[], choice: DemoChoice = demoChoice()): T[] => [...list].sort((a, b) => Number(b.key === BY[choice].demo) - Number(a.key === BY[choice].demo));
export const isChosenDemo = (c: DemoCatalogCard, choice: DemoChoice = demoChoice()): boolean => c.key === BY[choice].demo;
/** A saved clone of the chosen demo (codes SP-ROAD-5, SP-ROAD-5-2 ...). */
const cloneOf = (entry: CatalogEntry | null) => (p: DemoProjectRow): boolean => !!(entry && p.kind === 'demo' && new RegExp('^' + entry.code + '(-\\d+)?$').test(p.code || ''));
export const isDemoClone = (p: DemoProjectRow, choice: DemoChoice = demoChoice()): boolean => cloneOf(demoEntry(choice))(p);

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
// The Spider source rides on the project; wait for it (a few seconds at most) so a caller can read the Spider numbers at once.
async function sourceReady(app: DemoApp, entry: CatalogEntry): Promise<boolean> {
  if (!entry.spiderJson) return true;
  for (let i = 0; i < 100; i++) { if (app.project && app.project.spiderSource) return true; await sleep(50); }
  return false;
}

export function openDemoProject(app: DemoApp | Record<string, unknown> | any, { key }: { key?: string } = {}): Promise<boolean> {
  const entry = key ? catalogEntry(key) : demoEntry();
  if (!entry) return Promise.resolve(false);
  return app.wsGuard(async () => {
    app.projUiSet({ demoLoading: entry.name });
    try {
      let rows = await app.projLoad();
      let p = rows.find(cloneOf(entry));
      if (!p) { p = await app.projApi.createProject({ from_template: entry.key }); rows = await app.projLoad(); p = rows.find((r: any) => r.id === p.id) || p; }
      if (!(await app.projOpen(p))) return false;
      tickOnboarding('import', { demo: true }); // a user without a schedule of their own: the demo counts as the import step
      app.setState((s: any) => (s.tab === 'projects' ? { tab: 'dash', tour: -1 } : null));
      return await sourceReady(app, entry);
    } catch (e) {
      // a static / offline build has no public/uploads copy: say so instead of the bare "not found"
      app.projErr(entry.spiderJson && /not found/i.test(((e as { message?: string }).message) || '') ? new Error(tr('projects.demo_absent', { name: entry.name })) : e);
      return false;
    } finally { app.projUiSet({ demoLoading: null }); }
  });
}

export async function openBenchmark(app: DemoApp | Record<string, unknown> | any): Promise<boolean> {
  const ok = await openDemoProject(app);
  if (!ok) return false;
  app.setState({ tab: 'gantt', tour: -1, benchOpen: true }); // audit v2 F5: the per-activity table over the Gantt (views/BenchmarkDialog.tsx)
  return true;
}
