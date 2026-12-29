// Help centre guides (T-16-01). One Markdown file per guide and language under guides/<locale>/,
// the same shape as SDPM Layout's per-language resource files: a translator edits text files, not code.
// Pure: node tests read the files; the app bundles them (guideSources.js), so help works offline.

export interface GuideSection {
  id: string;
  title: string;
  lines?: string[];
  body: string;
}

export interface ParsedGuide {
  id: string;
  title: string;
  keywords?: string[];
  sections: GuideSection[];
}

export interface GuideSearchHit {
  guide: ParsedGuide;
  section: GuideSection | null;
  score: number;
}

export type InlineToken = { b: string } | { code: string } | { t: string };

export const GUIDE_IDS = ['import-xer', 'import-spider', 'import-excel', 'airl-search', 'dcma', 'agent-templates', 'layouts', 'p6-layout', 'alice-rates', 'alice-acceleration', 'alice-import-quality', 'alice-overtime', 'alice-export', 'alice-cash-resources', 'alice-use-cases', 'it-requirements', 'tilos-handoff'] as const;

export function parseGuide(id: string, md: string): ParsedGuide {
  const g: ParsedGuide = { id, title: id, keywords: [], sections: [] };
  let sec: GuideSection | null = null;
  for (const line of String(md).split(/\r?\n/)) {
    let m: RegExpExecArray | null;
    if ((m = /^# (.+)$/.exec(line))) g.title = m[1].trim();
    else if ((m = /^keywords:\s*(.*)$/i.exec(line)) && !sec) g.keywords = m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else if ((m = /^## (.+?)(?:\s*\{#([\w-]+)\})?$/.exec(line))) g.sections.push(sec = { id: m[2] || m[1].toLowerCase().replace(/\W+/g, '-'), title: m[1].trim(), lines: [], body: '' });
    else if (sec) sec.lines?.push(line);
  }
  for (const s of g.sections) s.body = (s.lines || []).join('\n').trim();
  return g;
}

export function loadGuides(sources: Record<string, Record<string, string>>, locale = 'en'): ParsedGuide[] {
  return GUIDE_IDS.map(id => parseGuide(id, (sources[locale] && sources[locale][id]) || sources.en[id]));
}

export function searchGuides(guides: readonly ParsedGuide[], query?: string | null): GuideSearchHit[] {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return guides.map(g => ({ guide: g, section: null, score: 0 }));
  const out: GuideSearchHit[] = [];
  for (const g of guides) {
    const head = (g.title + ' ' + (g.keywords || []).join(' ')).toLowerCase();
    const all = head + ' ' + g.sections.map(s => s.title + ' ' + s.body).join(' ').toLowerCase();
    if (!words.every(w => all.includes(w))) continue;
    const section = g.sections.find(s => words.some(w => (s.title + ' ' + s.body).toLowerCase().includes(w))) || null;
    out.push({ guide: g, section, score: words.filter(w => head.includes(w)).length * 10 + words.length });
  }
  return out.sort((a, b) => b.score - a.score);
}

export const TAB_GUIDE: Record<string, string> = { projects: 'import-xer', data: 'import-xer', dash: 'airl-search', gantt: 'airl-search', sim: 'airl-search', drag: 'airl-search', valid: 'dcma', assurance: 'dcma', agent: 'agent-templates' };
export const guideForTab = (tab: string): string | null => TAB_GUIDE[tab] || null;

export const inlineTokens = (s: string): InlineToken[] => String(s).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean)
  .map(t => (t.startsWith('**') ? { b: t.slice(2, -2) } : t.startsWith('`') ? { code: t.slice(1, -1) } : { t }));
