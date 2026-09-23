// Lightweight schedule summary for agent grounding (PlanLab "AI Project Summary").
export function buildProjectSummary(project) {
  const acts = project.activities || [];
  const wbs = [...new Set(acts.map(a => a.wbs).filter(Boolean))];
  const res = (project.resources || []).map(r => `${r.id} (${r.name}, cap ${r.cap})`);
  const codes = inferSoftCodes(project).map(c => c.id);
  const lines = [
    `Project: ${project.name || 'Untitled'} — ${acts.length} activities.`,
    wbs.length ? `WBS phases: ${wbs.join(' | ')}` : '',
    res.length ? `Resources: ${res.join(', ')}` : '',
    codes.length ? `Soft activity-codes (name tokens): ${codes.slice(0, 24).join(', ')}` : '',
    'Sample activities: ' + acts.slice(0, 40).map(a => `${a.id}=${a.name} (${a.dur}d${a.wbs ? ', ' + a.wbs : ''})`).join('; '),
  ].filter(Boolean);
  return { text: lines.join('\n'), wbs, codes, activityCount: acts.length };
}

export function inferSoftCodes(project) {
  const stop = new Set(['with', 'from', 'that', 'this', 'zone', 'area', 'works', 'work', 'phase', 'site', 'bulk', 'and', 'the', 'for']);
  const counts = new Map();
  for (const a of project.activities || []) {
    const words = String(a.name || '').toLowerCase().match(/[a-z][a-z0-9&-]{3,}/g) || [];
    const seen = new Set();
    for (const w of words) {
      if (stop.has(w) || seen.has(w)) continue;
      seen.add(w);
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }
  const out = [];
  for (const [id, n] of counts) {
    if (n >= 2) out.push({ id, label: id, kind: 'code', count: n, insert: '#' + id });
  }
  out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  return out;
}
