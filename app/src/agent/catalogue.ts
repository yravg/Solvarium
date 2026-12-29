// Skedy's feature catalogue (docs/requirements/home-hub.prd.md HUB-020 to HUB-023, HUB-026; section 6 "Catalogue"). Pure: no React, no DOM,
// no storage, no clock. agent/catalogueApp.js gathers the inputs in the browser; scripts/test-catalogue.mjs gathers them in node.
//
// Contract
//   buildCatalogue({ features, commands, menu, whatsNew, t, lang, strings }) -> { lang, records: [record] }   records sorted by id (code-point order)
//     features: descriptors of workspace/features/*.js ({ id, name, category, keywords, state, gate, minRole, hotkey, needs, load | open })
//     commands: buildCommands output ({ id, label, keywords, lock? }); a feature's edition lock is its open:<id> command's `lock` ({ tag, tip })
//     menu:     homeMenu.js MENU; t(key) -> its label in `lang` (the key itself when missing)
//     whatsNew: allEntries() of whatsNew.js ({ id, status, summary, windowId }, newest first); a feature's own entry (id = windowId) gives its
//               purpose in English, else the description after ': ' in its name, else its category sentence (every language)
//     strings:  { en: {key: text}, [lang]: {key: text} } the ws.* string tables (HUB-026). Outside English a screen is named, in this order, by
//               its own ws.<id>.title, its Home menu label, or the lowest ws.* key whose English text is its name (the same case first; capitalised); else its English name stays.
//               English never reads them. A mod panel (descriptor ext.panel, MOD-011) keeps its own title and gets the mod purpose.
//     record: { id, name, purpose, where: { menu: [path], group, key }, needs: { schedule, role, gated }, open: { window } | { command },
//               keywords: [stem], lang, locked? }
//       id: the feature id (F03, U02) or, for a Home menu command that is not a screen, the command id (save-version, tab:models)
//       en: the English name, only when `name` is another language's (it still finds the record)
//       where.menu: 'File › Import › Import wizard' paths of the Home menu, in menu order; group: the category name (null for a command)
//       needs.role: null for viewer; needs.gated: the gate reason or null; locked: { tag, tip } when the edition lacks it (Q5)
//   isFeatureQuestion(msg) -> boolean          "where / how do I / what is / which screen / open ..." (EN and ID), never with a #mention
//   isHere(msg) -> boolean                     "this screen / window / tab", "here", "layar ini", "di sini" (HUB-009)
//   findFeature(cat, query) -> [{ id, score, why }]   score > 0, highest first, ties by id; why = the matched words, sorted
//       score: id named 10; per query word a name word 3, else a keyword 2 (a command's alias 1); every name word asked +2
//   catalogueAnswer(cat, msg, { pane }) -> null | { reply, lines, ids }
//       reply: the offline answer { role: 'agent', text, chips: [], mode: 'rules', opens: [{ feature, name }], catalogue: [id] }; a locked or gated
//              record is named with its reason and never opened (Q5); lines: the grounding block for a model (HUB-022)
//       pane: the feature id open in the work pane (homePane.paneFeature). HUB-009: a "this screen" question with no other match answers about
//             it (no Open chip, it is open); any answer's grounding starts with an "Open in the work pane:" line for it
//   driveSplits(cat, msg) -> [{ id, edit }]    HUB-025: "open <feature> and|then|, <edit>" (ID buka / dan / lalu): each split whose feature part
//                                               names an openable screen (a name word, score >= 3); the caller resolves the edit (resolveEditIntent)
//   unknownFeatures(cat, text) -> [id]          F/U ids a model names that the catalogue does not have
//   modelAnswer(cat, hit, text, mode) -> reply  HUB-022: the model's text with Open chips for the ids it names, or the offline answer when it
//                                               names an unknown feature (replaced: [id])
// Refusals: nothing throws; bad input gives an empty catalogue or null.
import S from '../i18n/ws/catalogue.json' with { type: 'json' };
import { needsSchedule } from '../workspace/logic/homePane.js';

export interface CatalogueRecord {
  id: string;
  name: string;
  purpose: string;
  where: { menu: string[]; group: string | null; key: string | null };
  needs: { schedule: boolean; role: string | null; gated: string | null };
  open: { window?: string; command?: string };
  keywords: string[];
  lang: string;
  en?: string;
  locked?: { tag: string; tip: string };
}

export interface FeatureCatalogue {
  lang: string;
  records: CatalogueRecord[];
}

export interface FeatureHit {
  id: string;
  score: number;
  why: string;
}

export interface CatalogueOpenChip {
  feature: string;
  name: string;
}

export interface CatalogueAnswerResult {
  reply: {
    role: 'agent';
    text: string;
    chips: unknown[];
    mode: string;
    opens: CatalogueOpenChip[];
    catalogue: string[];
    replaced?: string[];
  };
  lines: string;
  ids: string[];
}

const STRINGS = S as Record<string, Record<string, string>>;
const STOP = new Set(('where how what which who when why is are was do does did can could should i we you me my our your the a an to of in on at for '
  + 'with from by it its this that there here find set setting open see use using change make get add show screen window feature tab tool page menu '
  + 'and or app please want need go run list about into up called kind thing things way '
  + 'di mana bagaimana cara apa itu saya kita yang untuk ke dari dan atau buka atur mengatur ini layar fitur menu ada').split(' '));
const stem = (w: string): string => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !/(ss|is|us)$/.test(w) ? w.slice(0, -1) : w); // holidays -> holiday; analysis, status stay
const words = (s: unknown): string[] => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem);
const uniq = (a: string[]): string[] => [...new Set(a)].sort();
const fill = (s: string, v: Record<string, unknown>): string => String(s).replace(/\{(\w+)\}/g, (m, k: string) => (v[k] != null ? String(v[k]) : m));
const str = (lang: string, key: string, v: Record<string, unknown> = {}): string => fill((STRINGS[lang] || STRINGS.en)[key] || STRINGS.en[key] || key, v);
const screen = (id: string): boolean => /^[FU]\d/.test(id); // a built-in screen, shown with its id; a mod or extension window (x:...) is shown by name
const firstSentence = (s: unknown): string => { const m = String(s || '').match(/^.*?[.!?](?=\s|$)/); return (m ? m[0] : String(s || '')).trim(); };

// HUB-026: the name of a screen outside English (see the contract); null keeps the English one
function namer(lang: string, strings: Record<string, Record<string, string>> | null | undefined) {
  const EN = (strings && strings.en) || {}, L = (lang !== 'en' && strings && strings[lang]) || null, byText = new Map<string, string>(); // EN, not E: E names the engine (test:pl5-worker)
  if (L) for (const k of Object.keys(EN).sort()) if (k.startsWith('ws.') && typeof EN[k] === 'string' && typeof L[k] === 'string' && L[k]) for (const x of [EN[k], EN[k].toLowerCase()]) if (!byText.has(x)) byText.set(x, k);
  return (f: Record<string, any>, menuLabel: string | null): string | null => {
    if (lang === 'en' || f.runtime) return null;
    const own = L && L['ws.' + f.id.toLowerCase() + '.title'];
    if (own) return own;
    if (menuLabel) return menuLabel;
    const n = f.name.split(': ')[0], k = byText.get(n) || byText.get(n.toLowerCase()); // the same text first, then any case
    return k && L ? L[k][0].toUpperCase() + L[k].slice(1) : null;
  };
}

export function buildCatalogue({ features = [], commands = [], menu = [], whatsNew = [], t = (k: string) => k, lang = 'en', strings = null }: {
  features?: ReadonlyArray<Record<string, any>>;
  commands?: ReadonlyArray<Record<string, any>>;
  menu?: ReadonlyArray<Record<string, any>>;
  whatsNew?: ReadonlyArray<Record<string, any>>;
  t?: (k: string) => string;
  lang?: string;
  strings?: Record<string, Record<string, string>> | null;
} = {}): FeatureCatalogue {
  lang = STRINGS[lang] ? lang : 'en';
  const local = namer(lang, strings);
  const cmdById = new Map<string, Record<string, any>>((commands || []).filter((c) => c && c.id).map((c) => [c.id, c]));
  const paths = new Map<string, string[]>(); // command id -> ['File › Import › Import wizard', ...] in menu order
  const firstItem = new Map<string, { tab: Record<string, any>; it: Record<string, any> }>();
  for (const tab of menu || []) for (const g of tab.groups || []) for (const it of g.items || []) {
    if (!it.cmd) continue;
    const p = [t(tab.label), t(g.label), t(it.label)].join(' › ');
    if (!paths.has(it.cmd)) { paths.set(it.cmd, []); firstItem.set(it.cmd, { tab, it }); }
    if (!paths.get(it.cmd)!.includes(p)) paths.get(it.cmd)!.push(p);
  }
  const intro = new Map<string, string>(); // feature id -> the summary of its own entry (entry id = window id), the oldest one (whatsNew is newest first)
  for (const e of whatsNew || []) if (e && e.id && e.id === e.windowId && e.status !== 'soon' && e.summary) intro.set(e.id, firstSentence(e.summary));
  const out: CatalogueRecord[] = [];
  for (const f of features || []) {
    if (!f || !f.id || !f.name) continue;
    const cmd = cmdById.get('open:' + f.id), lock = cmd && cmd.lock;
    const own = f.name.indexOf(': ') > 0 ? f.name.slice(f.name.indexOf(': ') + 2) : ''; // "Knowledge base: wiki pages, cited facts ..."
    const mod = f.ext && f.ext.panel ? str(lang, 'ws.cat.mod', { mod: f.ext.key }) : ''; // MOD-011: a mod's home panel
    const purpose = mod || (lang === 'en' && (intro.get(f.id) || (own && own[0].toUpperCase() + own.slice(1) + '.'))) || str(lang, 'ws.cat.purpose', { group: str(lang, 'ws.cat.c_' + f.category), hint: str(lang, 'ws.cat.h_' + f.category) });
    const fi = firstItem.get('open:' + f.id), label = fi && t(fi.it.label), name = local(f, label && fi && label !== fi.it.label ? label : null) || f.name;
    out.push({
      id: f.id, name, purpose,
      where: { menu: paths.get('open:' + f.id) || [], group: str(lang, 'ws.cat.c_' + f.category), key: f.hotkey || null },
      needs: { schedule: needsSchedule(f), role: f.minRole && f.minRole !== 'viewer' ? f.minRole : null, gated: f.state === 'gated' ? String((f.gate && f.gate.reason) || 'gated') : null },
      open: typeof f.load === 'function' ? { window: f.id } : { command: 'open:' + f.id },
      keywords: uniq([...words(f.name), ...(name !== f.name ? words(name) : []), ...(f.keywords || []).flatMap(words)]), lang,
      ...(name !== f.name ? { en: f.name } : {}),
      ...(lock ? { locked: { tag: String(lock.tag || ''), tip: String(lock.tip || '') } } : {}),
    });
  }
  for (const [id, ps] of paths) {
    if (id.startsWith('open:')) continue;
    const { tab, it } = firstItem.get(id)!, c = cmdById.get(id) || {};
    out.push({
      id, name: t(it.label), purpose: t(tab.about),
      where: { menu: ps, group: null, key: it.keys || null },
      needs: { schedule: it.needs === 'schedule', role: null, gated: null },
      open: { command: id },
      keywords: uniq([...words(t(it.label)), ...words(c.label), ...(c.keywords || []).flatMap(words)]), lang,
    });
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { lang, records: out };
}

// EN: where / how do I / how to / what is / which screen / is there a / open; ID: di mana / bagaimana / cara / apa itu / buka. A #mention
// names schedule data, so that question belongs to the schedule rules, never to the catalogue.
const ASK = /(?:^\s*|[.?!]\s+)(where\b|how\b(?!\s+(?:many|much|long|far|old)\b)|what\s+(is|are|does)\b|what's\b|which\s+(screen|window|feature|tab|tool|menu)\b|is\s+there\s+(a|an)\b|open\b|di\s*mana\b|bagaimana\b|cara\b|apa\s+(itu|fungsi|guna|kegunaan)\b|buka\b)/i;
export const isFeatureQuestion = (msg: string): boolean => ASK.test(String(msg || '')) && !String(msg).includes('#');
const HERE = /\b(this|current)\s+(screen|window|tab|page|panel|feature|view)\b|\bhere\b|\b(layar|jendela|tab|halaman|panel|fitur)\s+ini\b|\bdi\s*sini\b/i;
export const isHere = (msg: string): boolean => HERE.test(String(msg || ''));

export function findFeature(cat: FeatureCatalogue | Record<string, any> | null | undefined, query: string): FeatureHit[] {
  const text = String(query || ''), q = new Set(words(text)), raw = text.toUpperCase(), hits: FeatureHit[] = [];
  if (/\b(?:come|send|get|bring|put)\s+back\b/i.test(text)) q.delete('back');
  for (const r of (cat && cat.records) || []) {
    const name = new Set([...words(r.name), ...words(r.en)]), kw = new Set(r.keywords), why: string[] = [];
    let score = screen(r.id) && new RegExp('\\b' + r.id + '\\b').test(raw) ? 10 : 0;
    if (score) why.push(r.id);
    const kwW = r.open.window ? 2 : 1; // a command's palette aliases are broad, a window's keywords are its own
    for (const w of q) if (name.has(w)) { score += 3; why.push(w); } else if (kw.has(w)) { score += kwW; why.push(w); }
    if ([r.name, r.en].some((n) => n && words(n).length && words(n).every((w) => q.has(w)))) score += 2; // the whole name asked for (either language)
    if (score > 0) hits.push({ id: r.id, score, why: uniq(why).join(' ') });
  }
  return hits.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const MIN = 2, MORE = 2;
const GENERIC = new Set(['back', 'open', 'view', 'set', 'new', 'add', 'save', 'start', 'end', 'edit', 'show', 'run', 'file', 'data', 'list', 'table', 'report']); // words a question uses in any sentence: they do not name a feature on their own
const byId = (cat: FeatureCatalogue | Record<string, any> | null | undefined, id: string | null | undefined): CatalogueRecord | null => (id ? (((cat && cat.records) || []) as CatalogueRecord[]).find((r) => r.id === id) || null : null);
const openable = (r: CatalogueRecord | null | undefined): r is CatalogueRecord => !!(r && !r.locked && !r.needs.gated && r.open.window);

function describe(r: CatalogueRecord, lang: string): string {
  if (r.locked) return str(lang, 'ws.cat.locked', { name: r.name, id: r.id, tip: r.locked.tip });
  const parts = [str(lang, screen(r.id) ? 'ws.cat.is' : 'ws.cat.cmd_is', { name: r.name.split(': ')[0], id: r.id, purpose: r.purpose })];
  parts.push(r.where.menu.length ? str(lang, 'ws.cat.menu', { path: r.where.menu[0] }) : str(lang, 'ws.cat.group', { group: r.where.group }));
  if (r.where.key) parts.push(str(lang, 'ws.cat.key', { key: r.where.key }));
  if (r.needs.schedule) parts.push(str(lang, 'ws.cat.needs_schedule'));
  if (r.needs.role) parts.push(str(lang, 'ws.cat.needs_role', { role: r.needs.role }));
  if (r.needs.gated) parts.push(str(lang, 'ws.cat.gated', { reason: r.needs.gated }));
  return parts.join(' ');
}
const line = (r: CatalogueRecord): string => [r.id, r.name, r.purpose, r.where.menu[0] || r.where.group || '', r.locked ? 'locked: ' + r.locked.tip : r.needs.gated ? 'not available' : r.open.window ? 'open: window ' + r.open.window : 'open: command ' + r.open.command].filter(Boolean).join(' | ');

const chip = (r: CatalogueRecord): CatalogueOpenChip => ({ feature: r.open.window!, name: r.name.split(': ')[0] });

export function catalogueAnswer(cat: FeatureCatalogue | Record<string, any> | null | undefined, msg: string, { pane = null }: { pane?: string | null } = {}): CatalogueAnswerResult | null {
  if (!cat) return null;
  const here = byId(cat, pane), deictic = !!here && isHere(msg), data = /^\s*what(?:'s|\s+(?:is|are|does))\b/i.test(String(msg)); // 'what are the issues I should send back' is a data question: one word matching a command name is not enough
  const hits = isFeatureQuestion(msg) || deictic ? findFeature(cat, msg).filter((h) => h.score >= MIN && (!data || !h.why.split(' ').every((w) => GENERIC.has(w)))) : [];
  if (!hits.length && !deictic) return null;
  const top = (hits.length ? byId(cat, hits[0].id) : here)!;
  const rest = hits.slice(1).filter((h) => h.score >= 3 && 2 * h.score >= hits[0].score).slice(0, MORE).map((h) => byId(cat, h.id)).filter((r): r is CatalogueRecord => Boolean(r));
  const text = describe(top, cat.lang) + (rest.length ? '\n\n' + str(cat.lang, 'ws.cat.also', { list: rest.map((r) => r.name + (screen(r.id) ? ' (' + r.id + ')' : '')).join(', ') }) : '');
  const shown = [top, ...rest];
  return {
    reply: { role: 'agent', text, chips: [], mode: 'rules', opens: shown.filter((r) => openable(r) && r !== here).map(chip), catalogue: shown.map((r) => r.id) },
    lines: [...(here ? ['Open in the work pane: ' + line(here)] : []), ...hits.slice(0, 5).map((h) => line(byId(cat, h.id)!))].join('\n'),
    ids: shown.map((r) => r.id),
  };
}

const DRIVE = /^\s*(?:please\s+)?(?:open|buka)\s+(?:the\s+)?/i, SEP = /\s*,\s*(?:then\s+|lalu\s+)?|\s+(?:and(?:\s+then)?|then|dan|lalu)\s+/gi;
export function driveSplits(cat: FeatureCatalogue | Record<string, any> | null | undefined, msg: string): Array<{ id: string; edit: string }> {
  const m = String(msg || '').match(DRIVE);
  if (!cat || !m) return [];
  const rest = String(msg).slice(m[0].length), out: Array<{ id: string; edit: string }> = [];
  for (const s of rest.matchAll(SEP)) {
    const idx = s.index ?? 0;
    const edit = rest.slice(idx + s[0].length).trim(), h = findFeature(cat, rest.slice(0, idx))[0], r = h && h.score >= 3 ? byId(cat, h.id) : null;
    if (edit && openable(r)) out.push({ id: r.id, edit });
  }
  return out;
}

export function unknownFeatures(cat: FeatureCatalogue | Record<string, any> | null | undefined, text: string): string[] {
  const have = new Set((((cat && cat.records) || []) as CatalogueRecord[]).map((r) => r.id));
  return uniq((String(text || '').match(/\b[FU]\d{2,3}\b/g) || []).filter((id) => !have.has(id)));
}

export function modelAnswer(cat: FeatureCatalogue | Record<string, any> | null | undefined, hit: CatalogueAnswerResult | Record<string, any>, text: string, mode: string): CatalogueAnswerResult['reply'] {
  const bad = unknownFeatures(cat, text);
  if (bad.length) return { ...hit.reply, replaced: bad };
  const named = uniq(String(text || '').match(/\b[FU]\d{2,3}\b/g) || []).map((id) => byId(cat, id)); // the features it names, or else the offline ones
  return { role: 'agent', text: String(text), chips: [], mode, opens: (named.length ? named.filter(openable).map(chip) : hit.reply.opens), catalogue: hit.ids };
}
