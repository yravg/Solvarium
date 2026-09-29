// Saved risk scenarios (F32) over localStorage: save, list, rename and delete, one list per project
// under the airl.scenarios.v1 namespace. Pure apart from the storage it is given (default: localStorage).
// Never touches the schedule: a scenario is a snapshot of a run's inputs and read-outs.
export const SCENARIO_CAP = 20;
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
