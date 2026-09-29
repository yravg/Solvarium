// Saved risk scenarios (F32) over localStorage: save, list, rename and delete, one list per project
// under the airl.scenarios.v1 namespace. Pure apart from the storage it is given (default: localStorage).
// Never touches the schedule: a scenario is a snapshot of a run's inputs and read-outs.
export const SCENARIO_CAP = 50; // oldest-first eviction past this many runs
export const scenarioStoreKey = project => 'airl.scenarios.v1:risk:' + (project || 'demo');
const ls = () => globalThis.localStorage;

export function listScenarios(key, store = ls()) {
  try { return JSON.parse(store.getItem(key) || '[]'); } catch { return []; }
}
// Writes the list (newest SCENARIO_CAP kept); false when storage is full or blocked.
export function writeScenarios(key, list, store = ls()) {
  try { store.setItem(key, JSON.stringify(list.slice(-SCENARIO_CAP))); return true; } catch { return false; }
}
export function addScenario(key, s, store = ls()) { return writeScenarios(key, [...listScenarios(key, store), s], store); }
export function renameScenario(key, id, name, store = ls()) {
  const n = String(name || '').trim();
  const list = listScenarios(key, store);
  if (!n || !list.some(s => s.id === id)) return false;
  return writeScenarios(key, list.map(s => (s.id === id ? { ...s, name: n } : s)), store);
}
export function deleteScenario(key, id, store = ls()) {
  return writeScenarios(key, listScenarios(key, store).filter(s => s.id !== id), store);
}

// Export of the saved runs. fmt turns an engine day into a date label (the UI passes fmtFinish).
const COLS = ['Scenario', 'Note', 'Rev', 'Seed', 'Iterations', 'Mode', 'P10', 'P50', 'P80', 'P90', 'C50', 'C80', 'C90', 'LD P80 (d)', 'Weather P80 (wd)', 'Saved'];
const rowOf = (s, fmt) => [s.name, s.note || '', s.rev, s.seed, s.iterations, s.mode, ...[10, 50, 80, 90].map(q => fmt(s.p[q])),
  ...[50, 80, 90].map(q => (s.cost ? Math.round(s.cost[q]) : '')), s.ldP80 ?? '', s.weatherP80 ?? '', s.at];
export function scenariosCsv(list, fmt = String) {
  const q = x => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  return [COLS.join(','), ...list.map(s => rowOf(s, fmt).map(q).join(','))].join('\n');
}
export function scenariosMd(list, fmt = String, title = 'Risk scenarios') {
  const cell = x => String(x ?? '').replace(/\|/g, '\\|') || '—';
  return [`# ${title}`, '', `${list.length} saved run${list.length === 1 ? '' : 's'} (newest ${SCENARIO_CAP} kept).`, '',
    '| ' + COLS.join(' | ') + ' |', '|' + COLS.map(() => '---').join('|') + '|', ...list.map(s => '| ' + rowOf(s, fmt).map(cell).join(' | ') + ' |')].join('\n') + '\n';
}
