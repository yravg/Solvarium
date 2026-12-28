// Saved risk scenarios (F32) over localStorage: save, list, rename and delete, one list per project
// under the airl.scenarios.v1 namespace. Pure apart from the storage it is given (default: localStorage).
// Never touches the schedule: a scenario is a snapshot of a run's inputs and read-outs.
export const SCENARIO_CAP = 50; // oldest-first eviction past this many runs
export const scenarioStoreKey = (project?: string | null): string => 'airl.scenarios.v1:risk:' + (project || 'demo');

export interface ScenarioStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface SavedRiskScenario {
  id: string;
  name: string;
  note?: string;
  rev?: string;
  cid?: string | number | null;
  seed?: number;
  iterations?: number;
  mode?: string;
  p: Record<number, number>;
  cost?: Record<number, number> | null;
  costCurve?: number[] | null;
  ldP80?: number | null;
  weatherP80?: number | null;
  at?: string;
  [key: string]: unknown;
}

export interface ScenarioCompareRow {
  s: SavedRiskScenario;
  base: boolean;
  d: Record<number, number>;
}

const ls = (): ScenarioStorageLike => globalThis.localStorage;

export function listScenarios(key: string, store: ScenarioStorageLike = ls()): SavedRiskScenario[] {
  try { return JSON.parse(store.getItem(key) || '[]'); } catch { return []; }
}
// Writes the list (newest SCENARIO_CAP kept); false when storage is full or blocked.
export function writeScenarios(key: string, list: SavedRiskScenario[], store: ScenarioStorageLike = ls()): boolean {
  try { store.setItem(key, JSON.stringify(list.slice(-SCENARIO_CAP))); return true; } catch { return false; }
}
export function addScenario(key: string, s: SavedRiskScenario, store: ScenarioStorageLike = ls()): boolean { return writeScenarios(key, [...listScenarios(key, store), s], store); }
// A name no other scenario uses: 'Base' → 'Base (2)', 'Base (3)', … (names compare trimmed, case-insensitive).
export function uniqueName(list: SavedRiskScenario[], name: string, exceptId?: string): string {
  const taken = new Set(list.filter(s => s.id !== exceptId).map(s => String(s.name).trim().toLowerCase()));
  const n = String(name || '').trim();
  if (!taken.has(n.toLowerCase())) return n;
  for (let i = 2; ; i++) if (!taken.has(`${n} (${i})`.toLowerCase())) return `${n} (${i})`;
}
// Rename refuses a blank name, an unknown id and a name another scenario already has.
export function renameScenario(key: string, id: string, name: string, store: ScenarioStorageLike = ls()): boolean {
  const n = String(name || '').trim();
  const list = listScenarios(key, store);
  if (!n || !list.some(s => s.id === id) || uniqueName(list, n, id) !== n) return false;
  return writeScenarios(key, list.map(s => (s.id === id ? { ...s, name: n } : s)), store);
}
export function deleteScenario(key: string, id: string, store: ScenarioStorageLike = ls()): boolean {
  return writeScenarios(key, listScenarios(key, store).filter(s => s.id !== id), store);
}

// Export of the saved runs. fmt turns an engine day into a date label (the UI passes fmtFinish).
const COLS = ['Scenario', 'Note', 'Rev', 'Seed', 'Iterations', 'Mode', 'P10', 'P50', 'P80', 'P90', 'C50', 'C80', 'C90', 'LD P80 (d)', 'Weather P80 (wd)', 'Saved'];
const rowOf = (s: SavedRiskScenario, fmt: (v: number) => string): unknown[] => [s.name, s.note || '', s.rev, s.seed, s.iterations, s.mode, ...[10, 50, 80, 90].map(q => fmt(s.p[q])),
  ...[50, 80, 90].map(q => (s.cost ? Math.round(s.cost[q]) : '')), s.ldP80 ?? '', s.weatherP80 ?? '', s.at];
export function scenariosCsv(list: SavedRiskScenario[], fmt: (v: number) => string = String): string {
  const q = (x: unknown): string => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  return [COLS.join(','), ...list.map(s => rowOf(s, fmt).map(q).join(','))].join('\n');
}
export function scenariosMd(list: SavedRiskScenario[], fmt: (v: number) => string = String, title = 'Risk scenarios'): string {
  const cell = (x: unknown): string => String(x ?? '').replace(/\|/g, '\\|') || '—';
  return [`# ${title}`, '', `${list.length} saved run${list.length === 1 ? '' : 's'} (newest ${SCENARIO_CAP} kept).`, '',
    '| ' + COLS.join(' | ') + ' |', '|' + COLS.map(() => '---').join('|') + '|', ...list.map(s => '| ' + rowOf(s, fmt).map(cell).join(' | ') + ' |')].join('\n') + '\n';
}

// Comparison against a baseline scenario (F32): per scenario P50/P80/P90 and the difference in working days
// (positive = later than the baseline). wd turns an engine day into a working-day count (default: identity).
export function compareRows(list: SavedRiskScenario[], baseId?: string | null, wd: (t: number) => number = t => t): ScenarioCompareRow[] {
  const base = list.find(s => s.id === baseId) || list[0];
  return list.map(s => ({ s, base: s === base, d: Object.fromEntries([50, 80, 90].map(q => [q, base && s !== base ? wd(s.p[q]) - wd(base.p[q]) : 0])) }));
}
// Tab-separated copy of the comparison table (pastes into a spreadsheet as columns).
export function compareTsv(rows: ScenarioCompareRow[], fmt: (v: number) => string = String): string {
  const sg = (n: number): string => (n > 0 ? '+' + n : String(n));
  return [['Scenario', 'Rev', 'P50', 'P80', 'P90', 'ΔP50 (wd)', 'ΔP80 (wd)', 'ΔP90 (wd)'].join('\t'),
    ...rows.map(r => [r.s.name + (r.base ? ' (baseline)' : ''), r.s.rev, ...[50, 80, 90].map(q => fmt(r.s.p[q])), ...[50, 80, 90].map(q => (r.base ? '—' : sg(r.d[q])))].join('\t'))].join('\n');
}
// A scenario saved on a Projects-store version that no longer exists (cids: every version id in the store).
export const revisionRemoved = (s: SavedRiskScenario, cids: Set<string | number> | null | undefined): boolean => !!cids && s.cid != null && !cids.has(s.cid);

// Cost S-curve points of a saved scenario: [[cost, probability 0..1], …] ascending, or null without cost.
// A scenario that saved its full cost curve (costCurve: 21 costs at 0, 5 … 100 %) gives that curve; otherwise the
// curve passes through the P50 / P80 / P90 costs it did save (three points, never interpolated further).
export function costPoints(s: SavedRiskScenario | null | undefined): Array<[number, number]> | null {
  if (!s) return null;
  if (Array.isArray(s.costCurve) && s.costCurve.length > 1 && s.costCurve.every(Number.isFinite)) {
    const n = s.costCurve.length - 1;
    return s.costCurve.map((c, i): [number, number] => [c, Math.max(0.001, i / n)]);
  }
  if (s.cost && [50, 80, 90].every(q => Number.isFinite(s.cost![q]))) return [[s.cost[50], 0.5], [s.cost[80], 0.8], [s.cost[90], 0.9]];
  return null;
}
// Overlay data for the cost chart: the scenarios that carry cost (with their index in the full list, for colour).
export const costOverlay = (list: SavedRiskScenario[]): Array<{ s: SavedRiskScenario; i: number; pts: Array<[number, number]> }> =>
  list.map((s, i) => ({ s, i, pts: costPoints(s) })).filter((x): x is { s: SavedRiskScenario; i: number; pts: Array<[number, number]> } => !!x.pts);
