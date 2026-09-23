// Lightweight schedule summary for agent grounding (PlanLab "AI Project Summary").
export function buildProjectSummary(project) {
  const acts = project.activities || [];
  const wbs = [...new Set(acts.map(a => a.wbs).filter(Boolean))];
  const res = (project.resources || []).map(r => `${r.id} (${r.name}, cap ${r.cap})`);
  const soft = inferSoftCodes(project);
  const codes = soft.map(c => c.id);
  const codeLines = soft.slice(0, 16).map(c => `${c.id} (${c.count})`);
  const patterns = detectParadePatterns(project);
  const interfaces = detectInterfaces(project);
  const lines = [
    `Project: ${project.name || 'Untitled'} — ${acts.length} activities.`,
    wbs.length ? `WBS phases: ${wbs.join(' | ')}` : '',
    res.length ? `Resources: ${res.join(', ')}` : '',
    codeLines.length ? `Activity codes (soft + seeded): ${codeLines.join(', ')}` : '',
    patterns.length ? `Repeating patterns: ${patterns.join('; ')}` : '',
    interfaces.length
      ? `Interfaces (cross-WBS preds): ${interfaces.slice(0, 12).map(x => `${x.id} ${x.name}`).join('; ')}${interfaces.length > 12 ? ` (+${interfaces.length - 12})` : ''}`
      : '',
    'Sample activities: ' + acts.slice(0, 40).map(a => `${a.id}=${a.name} (${a.dur}d${a.wbs ? ', ' + a.wbs : ''})`).join('; '),
  ].filter(Boolean);
  return {
    text: lines.join('\n'),
    wbs,
    codes,
    activityCount: acts.length,
    patterns,
    interfaces: interfaces.map(a => a.id),
  };
}

export function inferSoftCodes(project) {
  const stop = new Set(['with', 'from', 'that', 'this', 'zone', 'area', 'works', 'work', 'phase', 'site', 'bulk', 'and', 'the', 'for']);
  const counts = new Map(); // id → { count, short, label }
  const bump = (id, n = 1, meta = {}) => {
    const key = String(id).toLowerCase();
    if (!key) return;
    const cur = counts.get(key) || { count: 0, short: meta.short || null, label: meta.label || key };
    cur.count += n;
    if (meta.short) cur.short = meta.short;
    if (meta.label) cur.label = meta.label;
    counts.set(key, cur);
  };
  for (const a of project.activities || []) {
    const codes = a.codes || [];
    // Prefer long soft name + optional short CNC token (CON, DRN, …)
    const softNames = codes.filter(c => String(c).length > 3 || /[a-z]/.test(c));
    const shorts = codes.filter(c => /^[A-Z]{2,5}$/.test(String(c)));
    if (softNames.length || shorts.length) {
      for (const sn of softNames.length ? softNames : shorts) {
        bump(sn, 1, { short: shorts[0] || null, label: String(sn) });
      }
      for (const sh of shorts) bump(sh, 0, { short: sh, label: softNames[0] || sh }); // register short alias
    }
    const words = String(a.name || '').toLowerCase().match(/[a-z][a-z0-9&-]{3,}/g) || [];
    const seen = new Set();
    for (const w of words) {
      if (stop.has(w) || seen.has(w)) continue;
      seen.add(w);
      bump(w, 1);
    }
  }
  const out = [];
  const seenOut = new Set();
  for (const [id, meta] of counts) {
    // Seeded codes[] always surface (count may be 1); soft name tokens need ≥2.
    const seeded = [...(project.activities || [])].some(a => (a.codes || []).some(c => eqi(c, id)));
    if (!seeded && meta.count < 2) continue;
    if (seenOut.has(id)) continue;
    seenOut.add(id);
    out.push({
      id,
      label: meta.label || id,
      short: meta.short || (/^[a-z]{2,5}$/.test(id) ? id.toUpperCase() : null),
      kind: 'code',
      count: Math.max(meta.count, 1),
      insert: '#' + id,
    });
  }
  out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  return out;
}

function eqi(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }

/** Detect repeating name stems across WBS (parade / zone pattern). */
export function detectParadePatterns(project) {
  const acts = project.activities || [];
  const byStem = new Map();
  for (const a of acts) {
    const stem = String(a.name || '')
      .replace(/\s*[—\-–]\s*(zone|elevation|building)\s+[A-Za-z0-9]+/i, '')
      .replace(/\s+(zone|elevation|building)\s+[A-Za-z0-9]+$/i, '')
      .trim()
      .toLowerCase();
    if (stem.length < 4) continue;
    if (!byStem.has(stem)) byStem.set(stem, new Set());
    if (a.wbs) byStem.get(stem).add(a.wbs);
    else byStem.get(stem).add('_');
  }
  const out = [];
  for (const [stem, wbsSet] of byStem) {
    const n = [...(project.activities || [])].filter(a => {
      const s = String(a.name || '')
        .replace(/\s*[—\-–]\s*(zone|elevation|building)\s+[A-Za-z0-9]+/i, '')
        .replace(/\s+(zone|elevation|building)\s+[A-Za-z0-9]+$/i, '')
        .trim()
        .toLowerCase();
      return s === stem;
    }).length;
    if (n >= 2 && wbsSet.size >= 1) out.push(`${n}× "${stem}" across ${wbsSet.size} WBS`);
  }
  out.sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  return out.slice(0, 8);
}

/** Activities whose predecessors cross WBS boundaries. */
export function detectInterfaces(project) {
  const byId = new Map((project.activities || []).map(a => [a.id, a]));
  return (project.activities || []).filter(a => {
    const aw = (a.wbs || '').toLowerCase();
    return (a.preds || []).some(p => {
      const pred = byId.get(p.id);
      if (!pred) return false;
      const pw = (pred.wbs || '').toLowerCase();
      return aw && pw && aw !== pw;
    });
  });
}
