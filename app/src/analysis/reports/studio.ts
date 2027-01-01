import { escapeHtml as esc } from '../../util/html.ts';

export const REPORT_CATEGORIES = {
  'Status & controls': ['exec', 'progress', 'variance', 'wbs-summary', 'workbook'],
  'Schedule & planning': ['schedule', 'lookahead', 'milestones', 'critical', 'update-movement', 'resource-capacity'],
  'Quality & logic': ['dcma', 'logic-exceptions'],
  'Risk & forensics': ['risk', 'qualityrisk', 'mitigation-compare', 'forensic'],
} as const;

export type StudioPreset = 'executive' | 'analytical' | 'full' | 'custom';
export type StudioScope = 'all' | 'critical' | 'milestones' | 'incomplete';
export interface StudioDraft {
  title: string;
  subtitle: string;
  author: string;
  reference: string;
  abstract: string;
  notes: string;
  recipient: string;
  logo: string;
  logoName: string;
  cover?: boolean;
  preset: StudioPreset;
  parts: string[];
  excluded: string[];
  scope: StudioScope;
  from: string;
  to: string;
  baseline: boolean;
  period: 14 | 21 | 42;
  paper: string;
}

export interface StudioPart {
  id: string;
  title: string;
  kind: 'section' | 'chart';
  html: string;
  required?: boolean;
}

const storageKey = 'solv.reportStudio.v1.';
const text = (value: unknown, limit: number): string => typeof value === 'string' ? value.slice(0, limit) : '';
const date = (value: unknown): string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
const ids = (value: unknown): string[] => Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string' && s.length < 180).slice(0, 80) : [];
const paperSizes = ['A1', 'A2', 'A3', 'A4'];
const scopes: StudioScope[] = ['all', 'critical', 'milestones', 'incomplete'];

export function studioDraft(value: Partial<StudioDraft> = {}): StudioDraft {
  return {
    title: text(value.title, 150), subtitle: text(value.subtitle, 200), author: text(value.author, 120),
    reference: text(value.reference, 120), abstract: text(value.abstract, 4000), notes: text(value.notes, 4000),
    recipient: text(value.recipient, 140), logoName: text(value.logoName, 150),
    logo: typeof value.logo === 'string' && value.logo.length <= 410000 && /^data:image\/(png|jpeg|gif|svg\+xml|webp);base64,[A-Za-z0-9+/=]+$/.test(value.logo) ? value.logo : '',
    cover: typeof value.cover === 'boolean' ? value.cover : undefined,
    preset: value.preset === 'executive' || value.preset === 'analytical' || value.preset === 'custom' ? value.preset : 'full',
    parts: ids(value.parts), excluded: ids(value.excluded),
    scope: value.scope && scopes.includes(value.scope) ? value.scope : 'all',
    from: date(value.from), to: date(value.to), baseline: Boolean(value.baseline),
    period: value.period === 14 || value.period === 42 ? value.period : 21,
    paper: typeof value.paper === 'string' && paperSizes.some(p => [p + ' portrait', p + ' landscape'].includes(value.paper!)) ? value.paper : '',
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Drafts = Record<string, StudioDraft>;
export function loadStudio(scope: string, store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): Drafts {
  try {
    const entries = JSON.parse(store?.getItem(storageKey + scope) || '{}');
    return Object.fromEntries(Object.entries(entries).filter(([, entry]) => entry && typeof entry === 'object').map(([key, entry]) => [key, studioDraft(entry as StudioDraft)]));
  } catch { return {}; }
}
export function saveStudio(scope: string, drafts: Drafts, store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  try {
    if (!store) return false;
    store.setItem(storageKey + scope, JSON.stringify({ ...loadStudio(scope, store), ...drafts }));
    return true;
  } catch { return false; }
}

const heading = /<h2(?:\s[^>]*)?>([^<]*)<\/h2>/gi;
const figure = /<figure\b[^>]*>[\s\S]*?<\/figure>/gi;
const provenance = /<table\s+class="source"[^>]*>[\s\S]*?<\/table>/gi;
const footer = /<footer\b[^>]*>[\s\S]*?<\/footer>/i;
const bodyOf = (html: string) => html.match(/<body(?:\s[^>]*)?>([\s\S]*)<\/body>/i)?.[1] ?? '';
const plain = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function outline(body: string) {
  const parts: StudioPart[] = [], unique = new Map<string, number>();
  const idFor = (kind: StudioPart['kind'], title: string) => {
    const key = kind + ':' + title.slice(0, 135), n = (unique.get(key) ?? 0) + 1;
    unique.set(key, n);
    return key + ':' + n;
  };
  if (/<section class="pg"/.test(body)) return { preamble: body, parts };
  const matches = Array.from(body.matchAll(heading));
  const spans = [
    { title: '', start: 0, end: matches[0]?.index ?? body.length },
    ...matches.map((m, i) => ({ title: plain(m[1]), start: m.index, end: matches[i + 1]?.index ?? body.length })),
  ];
  let preamble = '';
  for (const span of spans) {
    const charts: StudioPart[] = [];
    const html = body.slice(span.start, span.end).replace(figure, chart => {
      const title = plain(chart.match(/aria-label="([^"]+)"/)?.[1] ?? chart.match(/<figcaption[^>]*>([^<]+)/)?.[1] ?? 'Chart');
      charts.push({ id: idFor('chart', title), title, kind: 'chart', html: chart });
      return '';
    });
    if (!span.title) preamble = html;
    else if (html.replace(heading, '').trim()) parts.push({ id: idFor('section', span.title), title: span.title, kind: 'section', html, required: span.title === 'Run basis' });
    parts.push(...charts);
  }
  return { preamble, parts };
}

export function studioOutline(html: string): StudioPart[] {
  return outline(bodyOf(html).replace(provenance, '').replace(footer, '')).parts;
}

export function studioParts(parts: StudioPart[], draft: StudioDraft): StudioPart[] {
  const positions = new Map(draft.parts.map((id, index) => [id, index]));
  return [...parts].sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
}

export function studioPreset(preset: Exclude<StudioPreset, 'custom'>, parts: StudioPart[]): Pick<StudioDraft, 'preset' | 'parts' | 'excluded'> {
  if (preset === 'full') return { preset, parts: [], excluded: [] };
  const charts = parts.filter(p => p.kind === 'chart'), sections = parts.filter(p => p.kind === 'section');
  return preset === 'executive'
    ? { preset, parts: [], excluded: [...charts.slice(1), ...sections.slice(2)].filter(p => !p.required).map(p => p.id) }
    : { preset, parts: [...charts, ...sections].map(p => p.id), excluded: [] };
}

export function composeStudioHtml(html: string, draft: StudioDraft | undefined): string {
  if (!draft) return html;
  let body = bodyOf(html);
  const abstract = draft.abstract.trim(), notes = draft.notes.trim();
  const title = draft.title.trim();
  const schedule = /<section class="pg"/.test(body);
  if (draft.parts.length || draft.excluded.length) {
    const src = body.match(provenance)?.join('') || '';
    const tail = body.match(footer)?.[0] || '';
    const { preamble, parts } = outline(body.replace(provenance, '').replace(footer, ''));
    if (parts.length) body = src + preamble + studioParts(parts, draft).filter(p => p.required || !draft.excluded.includes(p.id))
      .map(p => `<section data-studio-part="${esc(p.id)}">${p.html}</section>`).join('') + tail;
  }
  if (title) {
    html = html.replace(/(<title>)[\s\S]*?(<\/title>)/i, (_, start, end) => start + esc(title) + end);
    body = schedule
      ? body.replace(/(<div class="tt"><b>)[\s\S]*?(<\/b>)|(<h1[^>]*>)[\s\S]*?(<\/h1>)/gi, (_, dwtsStart, dwtsEnd, genericStart, genericEnd) => (dwtsStart || genericStart) + esc(title) + (dwtsEnd || genericEnd))
      : body.replace(/(<h1[^>]*>)[\s\S]*?(<\/h1>)/i, (_, start, end) => start + esc(title) + end);
  }
  const metadata = [draft.subtitle, draft.author, draft.reference].map(s => s.trim()).filter(Boolean);
  const summary = (metadata.length ? `<p class="pub-note" data-studio-metadata>${metadata.map(esc).join(' · ')}</p>` : '')
    + (abstract ? `<section class="pub-band" data-studio-abstract><h2>Abstract</h2><p style="white-space:pre-wrap">${esc(abstract)}</p></section>` : '');
  if (summary) {
    if (schedule) body = body.replace(/(<table class="t">)/, token => summary + token);
    else if (/<\/h1>/i.test(body)) body = body.replace(/<\/h1>/i, token => token + summary);
    else body = summary + body;
  }
  if (notes) body += `<section class="pub-note" data-report-commentary><h2>Author’s notes</h2><p style="white-space:pre-wrap">${esc(notes)}</p></section>`;
  if (draft.paper) html = html.replace('</head>', `<style data-studio-paper>@page{size:${draft.paper}}</style></head>`);
  return html.replace(/(<body(?:\s[^>]*)?>)[\s\S]*?(<\/body>)/i, (_, start, end) => start + body + end);
}
