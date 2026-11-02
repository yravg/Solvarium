// Skedy's feature catalogue (docs/requirements/home-hub.prd.md HUB-020 to HUB-023, HUB-026): the pure core agent/catalogue.js on hand-made
// inputs, the real catalogue's coverage, and the chat wiring (state/agentChat.js) through the headless App of agent-harness.mjs.
// Usage: node scripts/test-catalogue.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as K from '../src/agent/catalogue.js';
import * as C from '../src/workspace/logic/commands.js';
import { MENU } from '../src/workspace/logic/homeMenu.js';
import { MAIN_TABS } from '../src/workspace/logic/headerNav.js';
import { allEntries } from '../src/workspace/logic/whatsNew.js';
import home from '../src/i18n/ws/home.js';
import S from '../src/i18n/ws/catalogue.js';
import { loadFeatures } from './lib-workspace.mjs';

let fails = 0;
const ok = (c, m, d = '') => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || !d ? '' : ' :: ' + d)); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, 'got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');
const load = () => null;

// ---- 1. hand-made inputs: two screens, one locked by the edition, one menu command (HUB-020, Q5)
const mini = {
  features: [
    { id: 'F01', name: 'Calendars', category: 'plan', keywords: ['holiday', 'shift'], hotkey: 'Alt+C', minRole: 'viewer', state: 'available', load },
    { id: 'F02', name: 'Risk: odds of the finish', category: 'risk', keywords: ['monte carlo'], minRole: 'planner', state: 'available', load },
    { id: 'U01', name: 'Project window', category: 'workspace', keywords: [], state: 'available', open: () => {} },
  ],
  commands: [{ id: 'open:F01' }, { id: 'open:F02', lock: { tag: 'Pro', tip: 'Risk is in Pro.' } }, { id: 'open:U01' }, { id: 'save-version', label: 'Save version', keywords: ['store'] }],
  menu: [{ id: 'file', label: 'ws.home.t_file', about: 'ws.home.about_file', groups: [{ id: 'save', label: 'ws.home.g_save', items: [{ key: 'save_version', label: 'ws.home.m_save_version', cmd: 'save-version', keys: 'Ctrl+S', needs: 'schedule' }, { key: 'cal', label: 'ws.home.m_cal', cmd: 'open:F01' }] }] }],
  whatsNew: [{ id: 'F01', status: 'improved', windowId: 'F01', summary: 'Newer note. More.' }, { id: 'F01', status: 'new', windowId: 'F01', summary: 'Weeks and holidays per calendar. Second sentence.' }, { id: 'x', status: 'new', windowId: 'F02', summary: 'Not its own entry.' }],
  t: (k) => ({ 'ws.home.t_file': 'File', 'ws.home.g_save': 'Save', 'ws.home.m_save_version': 'Save version', 'ws.home.m_cal': 'Calendars', 'ws.home.about_file': 'Start and save a schedule.' })[k] || k,
};
const m = K.buildCatalogue(mini);
eq(m.records.map(r => r.id), ['F01', 'F02', 'U01', 'save-version'], 'records sorted by id (code points): screens, then the menu command');
eq(m.records[0], { id: 'F01', name: 'Calendars', purpose: 'Weeks and holidays per calendar.', where: { menu: ['File › Save › Calendars'], group: 'Plan', key: 'Alt+C' }, needs: { schedule: true, role: null, gated: null }, open: { window: 'F01' }, keywords: ['calendar', 'holiday', 'shift'], lang: 'en' },
  'F01: purpose = first sentence of its oldest own What\'s new entry; where = its menu path; needs a schedule (plan); opens its window');
eq([m.records[1].purpose, m.records[1].needs.role, m.records[1].locked], ['Odds of the finish.', 'planner', { tag: 'Pro', tip: 'Risk is in Pro.' }], 'F02: purpose from its name (another window\'s entry is not used), planner role, edition lock carried (Q5)');
eq(m.records[2].open, { command: 'open:U01' }, 'an action feature (no window) opens through its command');
eq(m.records[3], { id: 'save-version', name: 'Save version', purpose: 'Start and save a schedule.', where: { menu: ['File › Save › Save version'], group: null, key: 'Ctrl+S' }, needs: { schedule: true, role: null, gated: null }, open: { command: 'save-version' }, keywords: ['save', 'store', 'version'], lang: 'en' }, 'a menu command that is not a screen has its own record');
eq(JSON.stringify(K.buildCatalogue(mini)), JSON.stringify(m), 'same input, byte-identical catalogue');

// findFeature, hand-computed: "where do i set public holidays" -> words [public, holiday]; F01 keyword holiday = 2; nothing else
eq(K.findFeature(m, 'Where do I set public holidays?'), [{ id: 'F01', score: 2, why: 'holiday' }], 'holidays -> F01 score 2 (keyword holiday)');
// "open calendars": F01 name word calendar 3 + whole name +2 = 5; save-version none
eq(K.findFeature(m, 'Open calendars'), [{ id: 'F01', score: 5, why: 'calendar' }], 'calendars -> F01 score 5 (name 3 + whole name 2)');
// "how do i run monte carlo on F02": id 10 + monte 2 + carlo 2 = 14
eq(K.findFeature(m, 'How do I run monte carlo on F02'), [{ id: 'F02', score: 14, why: 'F02 carlo monte' }], 'id named 10 + two keywords 2 + 2');
eq(K.findFeature(m, 'how do i store a version'), [{ id: 'save-version', score: 4, why: 'store version' }], 'a command: name word 3 + alias 1 = 4');

const a1 = K.catalogueAnswer(m, 'Where do I set public holidays?');
eq(a1.reply, { role: 'agent', text: 'Calendars (F01): Weeks and holidays per calendar. Where: the Home menu, File › Save › Calendars. Shortcut: Alt+C. It works on an open schedule.', chips: [], mode: 'rules', opens: [{ feature: 'F01' }], catalogue: ['F01'] }, 'offline answer: names it, says where, Open chip (HUB-021)');
const a2 = K.catalogueAnswer(m, 'Where is monte carlo?');
ok(a2 && a2.reply.opens.length === 0 && a2.reply.text === 'Risk: odds of the finish (F02) is not in your edition. Risk is in Pro. Upgrade to use it: Help, About, Licence.', 'a locked feature is named with the reason and Upgrade, never opened (Q5)', a2 && a2.reply.text);
ok(a2.lines.includes('locked: Risk is in Pro.') && !a2.lines.includes('open: window F02'), 'its grounding line says locked, not openable');
eq(K.catalogueAnswer(m, 'Where do I set the weather?'), null, 'no matching record: no catalogue answer');

// ---- 2. which wordings are feature questions
const yes = ['Where do I set public holidays?', 'How do I import a P6 file?', 'how to level', 'What is SolvaHealth?', "What's the knowledge base?", 'Which screen shows earned value?', 'Is there a calendar editor?', 'Open the knowledge base', 'Di mana saya mengatur hari libur?', 'Bagaimana cara impor P6?', 'Apa itu SolvaHealth?'];
const no = ['Add 50% to the duration of all #Piling activities', 'When does #A16 finish?', 'What is the total float of #J5?', 'Tell me about the roof sequence', 'Level the schedule', 'Delay #Superstructure by 10 days'];
eq(yes.filter(q => !K.isFeatureQuestion(q)), [], 'every where / how / what / which / open wording (EN and ID) is a feature question');
eq(no.filter(q => K.isFeatureQuestion(q)), [], 'edits, #mention questions and free talk are not');

// ---- 3. a model answer (HUB-022)
eq(K.unknownFeatures(m, 'Use F01 or F999, and U77.'), ['F999', 'U77'], 'unknownFeatures: ids the catalogue lacks');
const bad = K.modelAnswer(m, a1, 'Use the holiday wizard F999.', 'llm:x/y');
eq([bad.mode, bad.text, bad.replaced], ['rules', a1.reply.text, ['F999']], 'a model naming F999 is replaced by the offline answer');
eq(K.modelAnswer(m, a1, 'Calendars F01 holds them.', 'llm:x/y'), { role: 'agent', text: 'Calendars F01 holds them.', chips: [], mode: 'llm:x/y', opens: [{ feature: 'F01' }], catalogue: ['F01'] }, 'a model naming a known feature keeps its text, with that feature\'s Open chip');
eq(K.modelAnswer(m, a1, 'Risk lives in F02.', 'llm:x/y').opens, [], 'a model naming a locked feature gets no Open chip');

// ---- 4. the real catalogue: coverage, open targets, determinism (HUB-020 acceptance)
const features = (await loadFeatures()).map(x => x.d);
const commands = C.buildCommands({ app: {}, features, views: MAIN_TABS.map(k => ({ key: k, label: k })), role: 'planner', projects: [] });
const known = new Set(commands.map(c => c.id)), fIds = new Set(features.filter(f => typeof f.load === 'function').map(f => f.id));
const build = (lang) => K.buildCatalogue({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k) => home[lang][k] || k, lang });
const cat = build('en'), ids = new Set(cat.records.map(r => r.id));
eq(features.filter(f => !ids.has(f.id)).map(f => f.id), [], `every feature descriptor has a record (${features.length})`);
const menuCmds = [...new Set(MENU.flatMap(t => t.groups.flatMap(g => g.items)).map(i => i.cmd).filter(Boolean))];
eq(menuCmds.filter(c => !(c.startsWith('open:') ? ids.has(c.slice(5)) : ids.has(c))), [], `every Home menu command has a record (${menuCmds.length})`);
eq(cat.records.filter(r => !(r.open.window ? fIds.has(r.open.window) : known.has(r.open.command))).map(r => r.id), [], `every record's open target exists (${cat.records.length} records)`);
eq(cat.records.length, ids.size, 'record ids are unique');
ok(cat.records.every(r => r.name && r.purpose && (r.where.menu.length || r.where.group)), 'every record has a name, a purpose and a place');
eq(JSON.stringify(build('en')), JSON.stringify(cat), 'the real catalogue is byte-identical on a second build');
const h = K.catalogueAnswer(cat, 'Where do I set public holidays?');
ok(h && h.reply.opens[0].feature === 'F03' && /^Calendars \(F03\): /.test(h.reply.text) && /Where: /.test(h.reply.text), 'PRD example: public holidays -> Calendars (F03), where it lives, Open F03', h && h.reply.text);

// ---- 5. Indonesian (HUB-026): same keys, records named through the ID strings where they have one
eq(Object.keys(S.id).sort(), Object.keys(S.en).sort(), 'ws.cat.* has the same keys in EN and ID');
const idCat = build('id'), sv = idCat.records.find(r => r.id === 'save-version');
ok(sv.name === home.id['ws.home.m_save_version'] && sv.where.menu[0].startsWith(home.id['ws.home.t_file'] + ' › '), 'ID: a menu command is named and placed in Indonesian', sv.name + ' | ' + sv.where.menu[0]);
const hi = K.catalogueAnswer(idCat, 'Di mana saya mengatur hari libur?');
ok(hi && hi.reply.opens[0].feature === 'F03' && hi.reply.text.includes('Letak: ') && hi.reply.text.includes('Bagian dari Rencana'), 'ID: "hari libur" -> Calendars with the Indonesian answer', hi && hi.reply.text);

// ---- 6. bundle: the catalogue loads on demand only
const chat = src('state/agentChat.js');
ok(!/^import[^\n]*catalogue/m.test(chat) && /import\('\.\.\/agent\/catalogue\.js'\)/.test(chat) && /import\('\.\.\/agent\/catalogueApp\.js'\)/.test(chat), 'agentChat.js loads the catalogue with import() only');

// ---- 7. the chat (HUB-021 to HUB-023) through the headless App
const { loadKit } = await import('./agent-harness.mjs');
const kit = await loadKit();
const mk = (reply) => {
  const a = kit.makeApp(kit.E.datasets.construction(), { startDate: '2024-07-01' });
  a.wsFeatures = () => features; a.agentAnalysis = async () => null; a.refreshAiUsage = () => {};
  if (reply) {
    a.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } };
    a.calls = []; a.modelStore = { chat: async (id, model, sys) => { a.calls.push(sys); return reply; } };
  }
  return a;
};
const ask = async (a, q) => { const n = a.state.agent.msgs.length; await a.agentSend(q); return a.state.agent.msgs.slice(n).filter(x => x.role === 'agent'); };
const Q = 'Where do I set public holidays?';
{ const a = mk(), snap = JSON.stringify(a.project), [r] = await ask(a, Q);
  ok(r && r.mode === 'rules' && r.opens && r.opens[0].feature === 'F03' && /Calendars \(F03\)/.test(r.text) && !r.proposal && JSON.stringify(a.project) === snap, 'no model: the rule path answers from the catalogue with Open F03 and edits nothing (HUB-021, HUB-023)', r && r.text); }
{ const a = mk({ text: 'Set them in the Holiday wizard (F999).' }), [r] = await ask(a, Q);
  ok(a.calls.length === 1 && a.calls[0].includes('--- APP FEATURES') && a.calls[0].includes('F03 | Calendars'), 'model: the matching records are in its grounding (HUB-022)');
  ok(r && r.mode === 'rules' && r.opens[0].feature === 'F03' && (r.replaced || []).join() === 'F999', 'model naming F999: the offline answer shows instead (HUB-022)', r && r.text); }
{ const a = mk({ text: 'Public holidays live in Calendars (F03), on the Exceptions tab.' }), [r] = await ask(a, Q);
  ok(r && /^llm:/.test(r.mode) && r.text.startsWith('Public holidays') && r.opens[0].feature === 'F03', 'model naming F03: its answer stays, with Open F03', r && r.mode); }
{ const a = mk({ toolArgs: { op: 'set_duration', value: 4, activity_ids: ['A20'] }, text: '' }), snap = JSON.stringify(a.project), [r] = await ask(a, 'How do I set the duration of Facade glazing to 4 days?');
  ok(r && /^llm:/.test(r.mode) && r.proposal && r.proposal.status === 'pending' && r.proposal.edits.length > 0 && JSON.stringify(a.project) === snap, 'model edit tool call on a catalogue question: normalizeArgs -> resolveEditIntent -> a pending proposal, the schedule unchanged until Accept (HUB-023)', r && (r.text || '').slice(0, 100)); }
{ const a = mk({ toolArgs: { op: 'delete_everything', value: 'x', activities: ['A99'] }, text: '' }), snap = JSON.stringify(a.project), [r] = await ask(a, Q);
  ok(r && !r.proposal && r.opens[0].feature === 'F03' && JSON.stringify(a.project) === snap, 'a tool call the rules refuse proposes nothing; the catalogue answer stands', r && r.text); }

console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll catalogue checks passed');
process.exit(fails ? 1 : 0);
