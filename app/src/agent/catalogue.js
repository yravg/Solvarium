// Skedy's feature catalogue (docs/requirements/home-hub.prd.md HUB-020 to HUB-023, HUB-026; section 6 "Catalogue"). Pure: no React, no DOM,
// no storage, no clock. agent/catalogueApp.js gathers the inputs in the browser; scripts/test-catalogue.mjs gathers them in node.
//
// Contract
//   buildCatalogue({ features, commands, menu, whatsNew, t, lang }) -> { lang, records: [record] }   records sorted by id (code-point order)
//     features: descriptors of workspace/features/*.js ({ id, name, category, keywords, state, gate, minRole, hotkey, needs, load | open })
//     commands: buildCommands output ({ id, label, keywords, lock? }); a feature's edition lock is its open:<id> command's `lock` ({ tag, tip })
//     menu:     homeMenu.js MENU; t(key) -> its label in `lang` (the key itself when missing)
//     whatsNew: allEntries() of whatsNew.js ({ id, status, summary, windowId }, newest first); a feature's own entry (id = windowId) gives its
//               purpose in English, else the description after ': ' in its name, else its category sentence (every language)
//     record: { id, name, purpose, where: { menu: [path], group, key }, needs: { schedule, role, gated }, open: { window } | { command },
//               keywords: [stem], lang, locked? }
//       id: the feature id (F03, U02) or, for a Home menu command that is not a screen, the command id (save-version, tab:models)
//       where.menu: 'File › Import › Import wizard' paths of the Home menu, in menu order; group: the category name (null for a command)
//       needs.role: null for viewer; needs.gated: the gate reason or null; locked: { tag, tip } when the edition lacks it (Q5)
//   isFeatureQuestion(msg) -> boolean          "where / how do I / what is / which screen / open ..." (EN and ID), never with a #mention
//   findFeature(cat, query) -> [{ id, score, why }]   score > 0, highest first, ties by id; why = the matched words, sorted
//       score: id named 10; per query word a name word 3, else a keyword 2 (a command's alias 1); every name word asked +2
//   catalogueAnswer(cat, msg) -> null | { reply, lines, ids }
//       reply: the offline answer { role: 'agent', text, chips: [], mode: 'rules', opens: [{ feature }], catalogue: [id] }; a locked or gated
//              record is named with its reason and never opened (Q5); lines: the grounding block for a model (HUB-022)
//   unknownFeatures(cat, text) -> [id]          F/U ids a model names that the catalogue does not have
//   modelAnswer(cat, hit, text, mode) -> reply  HUB-022: the model's text with Open chips for the ids it names, or the offline answer when it
//                                               names an unknown feature (replaced: [id])
// Refusals: nothing throws; bad input gives an empty catalogue or null.
import S from '../i18n/ws/catalogue.js';
import { needsSchedule } from '../workspace/logic/homePane.js';

const STOP = new Set(('where how what which who when why is are was do does did can could should i we you me my our your the a an to of in on at for '
  + 'with from by it its this that there here find set setting open see use using change make get add show screen window feature tab tool page menu '
  + 'and or app please want need go run list about into up called kind thing things way '
  + 'di mana bagaimana cara apa itu saya kita yang untuk ke dari dan atau buka atur mengatur ini layar fitur menu ada').split(' '));
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !/(ss|is|us)$/.test(w) ? w.slice(0, -1) : w); // holidays -> holiday; analysis, status stay
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(stem);
const uniq = (a) => [...new Set(a)].sort();
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? String(v[k]) : m));
const str = (lang, key, v = {}) => fill((S[lang] || S.en)[key] || S.en[key] || key, v);
const firstSentence = (s) => { const m = String(s || '').match(/^.*?[.!?](?=\s|$)/); return (m ? m[0] : String(s || '')).trim(); };

export function buildCatalogue({ features = [], commands = [], menu = [], whatsNew = [], t = (k) => k, lang = 'en' } = {}) {
  lang = S[lang] ? lang : 'en';
  const cmdById = new Map((commands || []).filter(c => c && c.id).map(c => [c.id, c]));
  const paths = new Map(); // command id -> ['File › Import › Import wizard', ...] in menu order
  const firstItem = new Map();
  for (const tab of menu || []) for (const g of tab.groups || []) for (const it of g.items || []) {
    if (!it.cmd) continue;
    const p = [t(tab.label), t(g.label), t(it.label)].join(' › ');
    if (!paths.has(it.cmd)) { paths.set(it.cmd, []); firstItem.set(it.cmd, { tab, it }); }
    if (!paths.get(it.cmd).includes(p)) paths.get(it.cmd).push(p);
  }
  const intro = new Map(); // feature id -> the summary of its own entry (entry id = window id), the oldest one (whatsNew is newest first)
  for (const e of whatsNew || []) if (e && e.id && e.id === e.windowId && e.status !== 'soon' && e.summary) intro.set(e.id, firstSentence(e.summary));
  const out = [];
  for (const f of features || []) {
    if (!f || !f.id || !f.name) continue;
    const cmd = cmdById.get('open:' + f.id), lock = cmd && cmd.lock;
    const own = f.name.indexOf(': ') > 0 ? f.name.slice(f.name.indexOf(': ') + 2) : ''; // "Knowledge base: wiki pages, cited facts ..."
    const purpose = (lang === 'en' && (intro.get(f.id) || (own && own[0].toUpperCase() + own.slice(1) + '.'))) || str(lang, 'ws.cat.purpose', { group: str(lang, 'ws.cat.c_' + f.category), hint: str(lang, 'ws.cat.h_' + f.category) });
    out.push({
      id: f.id, name: f.name, purpose,
      where: { menu: paths.get('open:' + f.id) || [], group: str(lang, 'ws.cat.c_' + f.category), key: f.hotkey || null },
      needs: { schedule: needsSchedule(f), role: f.minRole && f.minRole !== 'viewer' ? f.minRole : null, gated: f.state === 'gated' ? String((f.gate && f.gate.reason) || 'gated') : null },
      open: typeof f.load === 'function' ? { window: f.id } : { command: 'open:' + f.id },
      keywords: uniq([...words(f.name), ...(f.keywords || []).flatMap(words)]), lang,
      ...(lock ? { locked: { tag: String(lock.tag || ''), tip: String(lock.tip || '') } } : {}),
    });
  }
  for (const [id, ps] of paths) {
    if (id.startsWith('open:')) continue;
    const { tab, it } = firstItem.get(id), c = cmdById.get(id) || {};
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
const ASK = /^\s*(where\b|how\s+(do|can|should|would)\s+(i|we|you)\b|how\s+to\b|what\s+(is|are|does)\b|what's\b|which\s+(screen|window|feature|tab|tool|menu)\b|is\s+there\s+(a|an)\b|open\b|di\s*mana\b|bagaimana\b|cara\b|apa\s+itu\b|buka\b)/i;
export const isFeatureQuestion = (msg) => ASK.test(String(msg || '')) && !String(msg).includes('#');

export function findFeature(cat, query) {
  const q = new Set(words(query)), raw = String(query || '').toUpperCase(), hits = [];
  for (const r of (cat && cat.records) || []) {
    const name = new Set(words(r.name)), kw = new Set(r.keywords), why = [];
    let score = /^[FU]\d/.test(r.id) && new RegExp('\\b' + r.id + '\\b').test(raw) ? 10 : 0;
    if (score) why.push(r.id);
    const kwW = /^[FU]\d/.test(r.id) ? 2 : 1; // a command's palette aliases are broad, a screen's keywords are its own
    for (const w of q) if (name.has(w)) { score += 3; why.push(w); } else if (kw.has(w)) { score += kwW; why.push(w); }
    if (name.size && [...name].every(w => q.has(w))) score += 2; // the whole name asked for
    if (score > 0) hits.push({ id: r.id, score, why: uniq(why).join(' ') });
  }
  return hits.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const MIN = 2, MORE = 2;
const byId = (cat, id) => ((cat && cat.records) || []).find(r => r.id === id) || null;
const openable = (r) => !!(r && !r.locked && !r.needs.gated && r.open.window);

function describe(r, lang) {
  if (r.locked) return str(lang, 'ws.cat.locked', { name: r.name, id: r.id, tip: r.locked.tip });
  const parts = [str(lang, /^[FU]\d/.test(r.id) ? 'ws.cat.is' : 'ws.cat.cmd_is', { name: r.name.split(': ')[0], id: r.id, purpose: r.purpose })];
  parts.push(r.where.menu.length ? str(lang, 'ws.cat.menu', { path: r.where.menu[0] }) : str(lang, 'ws.cat.group', { group: r.where.group }));
  if (r.where.key) parts.push(str(lang, 'ws.cat.key', { key: r.where.key }));
  if (r.needs.schedule) parts.push(str(lang, 'ws.cat.needs_schedule'));
  if (r.needs.role) parts.push(str(lang, 'ws.cat.needs_role', { role: r.needs.role }));
  if (r.needs.gated) parts.push(str(lang, 'ws.cat.gated', { reason: r.needs.gated }));
  return parts.join(' ');
}
const line = (r) => [r.id, r.name, r.purpose, r.where.menu[0] || r.where.group || '', r.locked ? 'locked: ' + r.locked.tip : r.needs.gated ? 'not available' : r.open.window ? 'open: window ' + r.open.window : 'open: command ' + r.open.command].filter(Boolean).join(' | ');

export function catalogueAnswer(cat, msg) {
  if (!cat || !isFeatureQuestion(msg)) return null;
  const hits = findFeature(cat, msg).filter(h => h.score >= MIN);
  if (!hits.length) return null;
  const top = byId(cat, hits[0].id), rest = hits.slice(1).filter(h => h.score >= 3 && 2 * h.score >= hits[0].score).slice(0, MORE).map(h => byId(cat, h.id));
  const text = describe(top, cat.lang) + (rest.length ? '\n\n' + str(cat.lang, 'ws.cat.also', { list: rest.map(r => r.name + (/^[FU]\d/.test(r.id) ? ' (' + r.id + ')' : '')).join(', ') }) : '');
  const shown = [top, ...rest];
  return {
    reply: { role: 'agent', text, chips: [], mode: 'rules', opens: shown.filter(openable).map(r => ({ feature: r.open.window })), catalogue: shown.map(r => r.id) },
    lines: hits.slice(0, 5).map(h => line(byId(cat, h.id))).join('\n'),
    ids: shown.map(r => r.id),
  };
}

export function unknownFeatures(cat, text) {
  const have = new Set(((cat && cat.records) || []).map(r => r.id));
  return uniq((String(text || '').match(/\b[FU]\d{2,3}\b/g) || []).filter(id => !have.has(id)));
}

export function modelAnswer(cat, hit, text, mode) {
  const bad = unknownFeatures(cat, text);
  if (bad.length) return { ...hit.reply, replaced: bad };
  const named = uniq(String(text || '').match(/\b[FU]\d{2,3}\b/g) || []).map(id => byId(cat, id)); // the features it names, or else the offline ones
  return { role: 'agent', text: String(text), chips: [], mode, opens: (named.length ? named.filter(openable).map(r => ({ feature: r.open.window })) : hit.reply.opens), catalogue: hit.ids };
}
