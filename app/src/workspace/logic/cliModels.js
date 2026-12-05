export const CLI_IDS = ['claude', 'codex', 'gemini', 'opencode'];
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._:/[\]@-]{0,119}$/;
export const safeModelId = (s) => typeof s === 'string' && SAFE.test(s);

export const parseModelLines = (out) => [...new Set(String(out || '').split('\n').map(l => l.trim()).filter(l => l.includes('/') && safeModelId(l)))].slice(0, 500);

export function filterModels(list, query, max = 60) {
  const all = [...new Set((list || []).filter(Boolean))], q = String(query || '').trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = all.filter(id => words.every(w => id.toLowerCase().includes(w)));
  return { matches: hit.slice(0, max), total: hit.length, truncated: hit.length > max, customId: safeModelId(q) && !all.includes(q) ? q : '' };
}

export const savePatch = (id, model, activate) => (safeModelId(model) ? { ...(activate ? { on: true, providerId: id } : {}), provider: { id, model } } : null);
