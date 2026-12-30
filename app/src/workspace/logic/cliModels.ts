export interface FilterModelsResult {
  matches: string[];
  total: number;
  truncated: boolean;
  customId: string;
}

export interface SaveModelPatch {
  on?: boolean;
  providerId?: string;
  provider: { id: string; model: string };
}

export const CLI_IDS: readonly string[] = ['claude', 'codex', 'gemini', 'opencode'];
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._:/[\]@-]{0,119}$/;
export const safeModelId = (s: unknown): s is string => typeof s === 'string' && SAFE.test(s);

export const parseModelLines = (out: unknown): string[] => [...new Set(String(out || '').split('\n').map(l => l.trim()).filter(l => l.includes('/') && safeModelId(l)))].slice(0, 500);

export function filterModels(list: string[] | null | undefined, query: unknown, max = 60): FilterModelsResult {
  const all = [...new Set((list || []).filter(Boolean))], q = String(query || '').trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = all.filter(id => words.every(w => id.toLowerCase().includes(w)));
  return { matches: hit.slice(0, max), total: hit.length, truncated: hit.length > max, customId: safeModelId(q) && !all.includes(q) ? q : '' };
}

export const savePatch = (id: string, model: unknown, activate?: boolean): SaveModelPatch | null => (safeModelId(model) ? { ...(activate ? { on: true, providerId: id } : {}), provider: { id, model } } : null);
