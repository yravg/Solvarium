// Help centre guides (T-16-01). One Markdown file per guide and language under guides/<locale>/,
// the same shape as Spider Project's per-language resource files: a translator edits text files, not code.
// Pure: node tests read the files; the app bundles them (guideSources.js), so help works offline.

export const GUIDE_IDS = ['import-xer', 'import-spider', 'import-excel', 'airl-search', 'dcma', 'agent-templates', 'layouts', 'p6-layout', 'alice-rates', 'alice-acceleration', 'alice-import-quality', 'alice-overtime', 'alice-export', 'alice-cash-resources', 'alice-use-cases', 'it-requirements', 'tilos-handoff'];

// "# Title" / "keywords: a, b" / "## Section {#id}" / body lines.
export function parseGuide(id, md) {
  const g = { id, title: id, keywords: [], sections: [] };
  let sec = null;
  for (const line of String(md).split(/\r?\n/)) {
    let m;
    if ((m = /^# (.+)$/.exec(line))) g.title = m[1].trim();
    else if ((m = /^keywords:\s*(.*)$/i.exec(line)) && !sec) g.keywords = m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if ((m = /^## (.+?)(?:\s*\{#([\w-]+)\})?$/.exec(line))) g.sections.push(sec = { id: m[2] || m[1].toLowerCase().replace(/\W+/g, '-'), title: m[1].trim(), lines: [] });
    else if (sec) sec.lines.push(line);
  }
  for (const s of g.sections) s.body = s.lines.join('\n').trim();
  return g;
}

// Guides for a locale, falling back to English per guide (as the UI tables do per key).
export function loadGuides(sources, locale = 'en') {
  return GUIDE_IDS.map(id => parseGuide(id, (sources[locale] && sources[locale][id]) || sources.en[id]));
}

// Search: every word must appear in the guide; title and keyword hits rank first. Returns [{ guide, section, score }].
export function searchGuides(guides, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return guides.map(g => ({ guide: g, section: null, score: 0 }));
  const out = [];
  for (const g of guides) {
    const head = (g.title + ' ' + g.keywords.join(' ')).toLowerCase();
    const all = head + ' ' + g.sections.map(s => s.title + ' ' + s.body).join(' ').toLowerCase();
    if (!words.every(w => all.includes(w))) continue;
    const section = g.sections.find(s => words.some(w => (s.title + ' ' + s.body).toLowerCase().includes(w))) || null;
    out.push({ guide: g, section, score: words.filter(w => head.includes(w)).length * 10 + words.length });
  }
  return out.sort((a, b) => b.score - a.score);
}

// The guide that matches the tab the user is on (Help link opens it directly).
export const TAB_GUIDE = { projects: 'import-xer', data: 'import-xer', dash: 'airl-search', gantt: 'airl-search', sim: 'airl-search', drag: 'airl-search', valid: 'dcma', assurance: 'dcma', agent: 'agent-templates' };
export const guideForTab = (tab) => TAB_GUIDE[tab] || null;

// Inline Markdown → tokens for the view: **bold**, `code`, plain text.
export const inlineTokens = (s) => String(s).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean)
  .map(t => (t.startsWith('**') ? { b: t.slice(2, -2) } : t.startsWith('`') ? { code: t.slice(1, -1) } : { t }));
