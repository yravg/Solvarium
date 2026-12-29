// F18 run control: SchedMate's "best of dispatch variants" (spiderRsc.js bestOfDispatchVariants, the deterministic stand-in for Spider's Optimization)
// run one variant per slice, so the page keeps painting, with a progress bar, a time budget and a Cancel that keeps the best schedule found so far.
// Each slice calls the engine's own solveSpiderRsc; run to the end the result is exactly bestOfDispatchVariants (same order, same tie rule).
//
//   startVariantSearch(project, { budgetMs, onProgress, onDone, defer, clock, variants })  -> { cancel() }
//     onProgress({ done, total, best, elapsedMs })     after every variant
//     onDone({ best, variants, cancelled, timedOut, done, total, elapsedMs })   best = { field, direction, name, finish, workingUnits } | null
//   searchOptions(best, extra)  -> the spiderLevelRun options that reproduce `best` ({ variant: 'advance', field, direction } + the opt-in options of the run)
import { networkFromSpider } from '../../analysis/parity/network.js';
import { readSpiderResourceModel, solveSpiderRsc, bestDispatchScore, DISPATCH_VARIANTS } from '../../analysis/parity/spiderRsc.ts';

export interface DispatchVariantSpec {
  field: string;
  direction: string;
}

export interface VariantRow extends DispatchVariantSpec {
  name: string;
  finish: number;
  workingUnits: number;
  hours: number;
  realFinish: number;
}

export interface VariantProgress {
  done: number;
  total: number;
  best: VariantRow | null;
  elapsedMs: number;
}

export interface VariantSearchDone {
  best: VariantRow | null;
  variants: VariantRow[];
  cancelled: boolean;
  timedOut: boolean;
  done: number;
  total: number;
  elapsedMs: number;
  error: string | null;
}

export interface VariantSearchOptions {
  variants?: DispatchVariantSpec[];
  defer?: (fn: () => void) => void;
  clock?: () => number;
  budgetMs?: number;
  unit?: number;
  extra?: Record<string, unknown>;
  onProgress?: (p: VariantProgress) => void;
  onDone?: (d: VariantSearchDone) => void;
}

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const keyLt = (a: number[], b: number[]): boolean => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false; };

export function startVariantSearch(project: { spiderSource?: any }, o: VariantSearchOptions = {}): { cancel: () => void } {
  const variants: DispatchVariantSpec[] = o.variants || DISPATCH_VARIANTS;
  const defer = o.defer || ((f: () => void) => setTimeout(f, 0));
  const clock = o.clock || nowMs;
  const budget = (o.budgetMs ?? 0) > 0 ? (o.budgetMs as number) : Infinity; // RCS-011: no budget = every variant runs, the result never depends on the clock
  const t0 = clock(), rows: VariantRow[] = [];
  let best: VariantRow | null = null, bestKey: number[] | null = null, i = 0, stopped = false, net: any = null, model: any = null, error: string | null = null;
  try { net = networkFromSpider(project.spiderSource, { unit: o.unit || 1000 }); model = readSpiderResourceModel(project.spiderSource); } catch (e: unknown) { error = String((e && typeof e === 'object' && 'message' in e && (e as any).message) || e); }
  const finish = (why: 'end' | 'cancel' | 'budget'): void => {
    if (stopped) return; stopped = true;
    const out: VariantSearchDone = { best, variants: rows, cancelled: why === 'cancel', timedOut: why === 'budget', done: rows.length, total: variants.length, elapsedMs: clock() - t0, error };
    if (o.onDone) o.onDone(out);
  };
  const step = (): void => {
    if (stopped) return;
    if (error || i >= variants.length) { finish('end'); return; }
    const v = variants[i++];
    const res = solveSpiderRsc(net, model, { ...(o.extra || {}), field: v.field, direction: v.direction });
    if (res.ok) {
      const s = bestDispatchScore(net, res, v.field);
      const row: VariantRow = { ...v, name: v.field + (v.direction === 'desc' ? '-' : ''), finish: res.finish, workingUnits: s.workingUnits, hours: s.workingUnits / (3600000 / net.unit), realFinish: s.realFinish };
      rows.push(row);
      if (!bestKey || keyLt(s.key, bestKey)) { best = row; bestKey = s.key; } // a tie keeps the first variant, as bestOfDispatchVariants
    }
    if (o.onProgress) o.onProgress({ done: i, total: variants.length, best, elapsedMs: clock() - t0 });
    if (i < variants.length && clock() - t0 >= budget) { finish('budget'); return; }
    defer(step);
  };
  defer(step);
  return { cancel: () => finish('cancel') };
}

export const searchOptions = (best: DispatchVariantSpec | null | undefined, extra: Record<string, unknown> = {}): Record<string, unknown> | null => (best ? { ...extra, variant: 'advance', field: best.field, direction: best.direction } : null);
