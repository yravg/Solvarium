// Skedy's feature catalogue (docs/requirements/home-hub.prd.md HUB-020 to HUB-023, HUB-026): the pure core agent/catalogue.js on hand-made
// inputs, the real catalogue's coverage, and the chat wiring (state/agentChat.js) through the headless App of agent-harness.mjs.
// Usage: node scripts/test-catalogue.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as K from '../src/agent/catalogue.ts';
import * as C from '../src/workspace/logic/commands.js';
import { MENU } from '../src/workspace/logic/homeMenu.js';
import { MAIN_TABS } from '../src/workspace/logic/headerNav.js';
import { allEntries } from '../src/workspace/logic/whatsNew.js';
import home from '../src/i18n/ws/home.json' with { type: 'json' };
import S from '../src/i18n/ws/catalogue.json' with { type: 'json' };
import { loadFeatures } from './lib-workspace.mjs';
import * as P from '../src/workspace/logic/homePane.js';
import ws from '../src/i18n/ws/index.js';
import lazy from '../src/i18n/ws/lazy.ts';
const WS = { en: { ...ws.en, ...lazy.en }, id: { ...ws.id, ...lazy.id } }; // every ws.* string table, as catalogueApp gathers them for ID
const paneWs = (id) => (id ? { wins: { k1: { key: 'k1', id: 'F09' }, k2: { key: 'k2', id } }, groups: [{ gid: 'g1', mode: 'dock', zone: 'home', keys: ['k1', 'k2'], active: 'k2' }] } : { wins: {}, groups: [] });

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
const backCat = { lang: 'en', records: [{ id: 'go-back', name: 'Back', purpose: 'Go to the previous view.', where: { menu: ['Home'], group: null, key: null }, needs: { schedule: false, role: null, gated: null }, open: { command: 'go-back' }, keywords: ['back'], lang: 'en' }] };
eq(K.findFeature(backCat, 'How do their notes come back to us?'), [], 'come back does not select the Back command');
eq(K.findFeature(backCat, 'How do I go back?')[0].id, 'go-back', 'go back still selects the Back command');

const a1 = K.catalogueAnswer(m, 'Where do I set public holidays?');
eq(a1.reply, { role: 'agent', text: 'Calendars (F01): Weeks and holidays per calendar. Where: the Home menu, File › Save › Calendars. Shortcut: Alt+C. It works on an open schedule.', chips: [], mode: 'rules', opens: [{ feature: 'F01', name: 'Calendars' }], catalogue: ['F01'] }, 'offline answer: names it, says where, Open chip (HUB-021)');
const a2 = K.catalogueAnswer(m, 'Where is monte carlo?');
ok(a2 && a2.reply.opens.length === 0 && a2.reply.text === 'Risk: odds of the finish (F02) is not in your edition. Risk is in Pro. Upgrade to use it: Help, About, Licence.', 'a locked feature is named with the reason and Upgrade, never opened (Q5)', a2 && a2.reply.text);
ok(a2.lines.includes('locked: Risk is in Pro.') && !a2.lines.includes('open: window F02'), 'its grounding line says locked, not openable');
eq(K.catalogueAnswer(m, 'Where do I set the weather?'), null, 'no matching record: no catalogue answer');

// ---- 2. which wordings are feature questions
const yes = ['Where do I set public holidays?', 'How do I import a P6 file?', 'how to level', 'What is SolvaHealth?', "What's the knowledge base?", 'Which screen shows earned value?', 'Is there a calendar editor?', 'Open the knowledge base', 'Di mana saya mengatur hari libur?', 'Bagaimana cara impor P6?', 'Apa itu SolvaHealth?', 'I know P6 well. Where do I find the activities layout?'];
const no = ['Add 50% to the duration of all #Piling activities', 'When does #A16 finish?', 'What is the total float of #J5?', 'Tell me about the roof sequence', 'Level the schedule', 'Delay #Superstructure by 10 days', 'I know where the crane is'];
eq(yes.filter(q => !K.isFeatureQuestion(q)), [], 'every where / how / what / which / open wording (EN and ID) is a feature question');
eq(no.filter(q => K.isFeatureQuestion(q)), [], 'edits, #mention questions and free talk are not');

// ---- 3. a model answer (HUB-022)
eq(K.unknownFeatures(m, 'Use F01 or F999, and U77.'), ['F999', 'U77'], 'unknownFeatures: ids the catalogue lacks');
const bad = K.modelAnswer(m, a1, 'Use the holiday wizard F999.', 'llm:x/y');
eq([bad.mode, bad.text, bad.replaced], ['rules', a1.reply.text, ['F999']], 'a model naming F999 is replaced by the offline answer');
eq(K.modelAnswer(m, a1, 'Calendars F01 holds them.', 'llm:x/y'), { role: 'agent', text: 'Calendars F01 holds them.', chips: [], mode: 'llm:x/y', opens: [{ feature: 'F01', name: 'Calendars' }], catalogue: ['F01'] }, 'a model naming a known feature keeps its text, with that feature\'s Open chip');
eq(K.modelAnswer(m, a1, 'Risk lives in F02.', 'llm:x/y').opens, [], 'a model naming a locked feature gets no Open chip');

// ---- 4. the real catalogue: coverage, open targets, determinism (HUB-020 acceptance)
const features = (await loadFeatures()).map(x => x.d);
const commands = C.buildCommands({ app: {}, features, views: MAIN_TABS.map(k => ({ key: k, label: k })), role: 'planner', projects: [] });
const known = new Set(commands.map(c => c.id)), fIds = new Set(features.filter(f => typeof f.load === 'function').map(f => f.id));
const build = (lang) => K.buildCatalogue({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k) => home[lang][k] || k, lang, strings: WS });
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
const chat = (src('state/agentChat.ts') + src('state/agentChatTurns.ts'));
ok(!/^import[^\n]*catalogue/m.test(chat) && /import\('\.\.\/agent\/catalogue\.[jt]s'\)/.test(chat) && /import\('\.\.\/agent\/catalogueApp\.[jt]s'\)/.test(chat), 'agentChat.js loads the catalogue with import() only');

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

// ---- 8. HUB-009: the open pane tab is part of the answer and of the grounding
eq(P.paneFeature(paneWs('F01'), 'home'), 'F01', 'paneFeature: the active window of the docked home group');
eq([P.paneFeature(paneWs('F01'), 'gantt'), P.paneFeature({ ...paneWs('F01'), groups: [{ ...paneWs('F01').groups[0], min: true }] }, 'home'), P.paneFeature(null, 'home')], [null, null, null], 'paneFeature: null off Home, with the pane hidden, or with no windows');
{ const r = K.catalogueAnswer(m, 'What does this screen do?', { pane: 'F01' });
  ok(r && r.reply.text.startsWith('Calendars (F01): Weeks and holidays per calendar.') && r.reply.opens.length === 0 && r.ids.join() === 'F01', '"What does this screen do?" with F01 in the pane -> the answer is about F01, no Open chip (it is open)', r && r.reply.text);
  ok(r && r.lines.startsWith('Open in the work pane: F01 | Calendars'), 'the grounding names the open pane tab first', r && r.lines); }
eq(K.catalogueAnswer(m, 'What does this screen do?'), null, 'the same question with nothing in the pane: no catalogue answer');
{ const r = K.catalogueAnswer(m, 'Where do I set public holidays?', { pane: 'F02' });
  ok(r && r.reply.opens[0].feature === 'F01' && r.lines.split('\n')[0].startsWith('Open in the work pane: F02'), 'another question still answers its feature; the pane tab rides along in the grounding', r && r.lines); }
ok(['what does this window do', 'What is this tab for?', 'What can I do here?', 'Apa fungsi layar ini?', 'Apa itu jendela ini?'].every(q => K.isHere(q)) && !K.isHere('Where do I set public holidays?'), 'isHere: "this screen / window / tab / here" wordings (EN and ID)');

// ---- 9. HUB-025: "open <feature> and <edit>" drives the feature to one proposal
eq(K.driveSplits(m, 'Open Calendars and set the duration of #A20 to 4 days'), [{ id: 'F01', edit: 'set the duration of #A20 to 4 days' }], 'driveSplits: the feature part names an openable screen, the rest is the edit');
eq(K.driveSplits(m, 'Open Calendars'), [], 'no edit part: not a drive');
eq(K.driveSplits(m, 'Open monte carlo and set the duration of #A20 to 4 days'), [], 'a locked feature is never driven (Q5)');

// ---- 10. HUB-026: Indonesian feature names where a ws.* string has one
eq(JSON.stringify(K.buildCatalogue({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k) => home.en[k] || k, lang: 'en' })), JSON.stringify(cat), 'EN: the string tables change nothing');
{ const nm = (id) => (idCat.records.find(r => r.id === id) || {}).name;
  eq([nm('F03'), nm('F01'), nm('F114'), nm('F10')], ['Kalender', WS.id['ws.f01.title'], home.id['ws.home.m_xl_sync'], WS.id['ws.calc.title']], 'ID names: Calendars, Activity properties (own title), Excel sync (Home menu), Calculation report (same English text)');
  const own = features.filter(f => WS.id['ws.' + f.id.toLowerCase() + '.title']);
  eq(own.filter(f => nm(f.id) !== WS.id['ws.' + f.id.toLowerCase() + '.title']).map(f => f.id), [], `every feature with its own ws.<id>.title is named by it in ID (${own.length})`);
  const named = idCat.records.filter(r => /^[FU]\d/.test(r.id) && r.name !== cat.records.find(x => x.id === r.id).name);
  ok(named.length >= 90, `ID: ${named.length} of ${features.length} screens have an Indonesian name`, String(named.length));
  const h2 = K.catalogueAnswer(idCat, 'Di mana saya mengatur hari libur?');
  ok(h2 && h2.reply.text.startsWith('Kalender (F03): ') && h2.reply.opens[0].name === 'Kalender', 'ID answer names Kalender (F03), the chip too', h2 && h2.reply.text);
  const h3 = K.catalogueAnswer(idCat, 'Buka calendars');
  ok(h3 && h3.reply.opens[0].feature === 'F03', 'ID: the English name still finds it', h3 && h3.reply.text); }

// ---- 11. MOD-011: a mod's home panel is a catalogue record at runtime (descriptor as plugins/runtime.js descriptorsOf makes it)
const modPanel = { id: 'x:acme.lookahead:panel-lookahead', name: 'Weekly look-ahead', category: 'workspace', keywords: ['acme.lookahead', 'Weekly look-ahead', 'lookahead', 'mod', 'solvamod'], hotkey: null, runtime: true, ext: { key: 'acme.lookahead', version: '1.2.0', panel: 'lookahead', command: 'look' }, load };
{ const mc = K.buildCatalogue({ ...mini, features: [...mini.features, modPanel] }), r = mc.records.find(x => x.id === modPanel.id);
  eq([r.name, r.purpose, r.open], ['Weekly look-ahead', 'A panel of the mod acme.lookahead; on Home it opens in the work pane.', { window: modPanel.id }], 'the panel record: its title, a mod purpose, opens its window');
  const a = K.catalogueAnswer(mc, 'Open the look-ahead');
  ok(a && a.reply.opens[0].feature === modPanel.id && a.reply.text.startsWith('Weekly look-ahead: A panel of the mod'), '"Open the look-ahead" -> the mod panel, with its Open chip', a && a.reply.text); }

// ---- 12. HUB-024 in Assist: the reply's opens as Open chips in the thread (a float there, the kbChat path)
{ const v = src('views/AgentCards.jsx');
  ok(/m\.raw && m\.raw\.opens/.test(v) && /onAgentOpenOutput\(\{ feature: o\.feature/.test(v) && /'agent-open-' \+ o\.feature/.test(v) && /ws\.hub\.open_chip/.test(v), 'AgentCards renders the opens as Open chips through onAgentOpenOutput (kbChat.openOutput -> wsOpen, a float off Home)'); }

// ---- 13. the chat: pane tab (HUB-009), drive (HUB-025), mods (MOD-011)
const onHome = (a, id) => { a.state.tab = 'home'; a.state.ws = paneWs(id); a.opened = []; a.wsOpen = (fid) => a.opened.push(fid); a.undos = []; a.snapUndo = (l) => a.undos.push(l); return a; };
{ const a = onHome(mk(), 'F03'), [r] = await ask(a, 'What does this screen do?');
  ok(r && /^Calendars \(F03\): /.test(r.text) && r.mode === 'rules', 'chat: "What does this screen do?" with Calendars in the pane -> about Calendars (HUB-009)', r && r.text); }
{ const a = onHome(mk({ text: 'This is the calendar editor (F03).' }), 'F03'); await ask(a, 'What does this screen do?');
  ok(a.calls[0] && a.calls[0].includes('Open in the work pane: F03 | Calendars'), 'model: the open pane tab is in its grounding (HUB-009)'); }
{ const a = onHome(mk(), null), snap = JSON.stringify(a.project), n0 = a.state.agent.msgs.length, [r] = await ask(a, 'Open Activity properties and set the duration of #A20 to 4 days');
  const props = a.state.agent.msgs.slice(n0).filter(x => x.proposal);
  ok(r && a.opened.join() === 'F01' && r.opens[0].feature === 'F01', 'drive: the feature opens (on Home, in the pane)', a.opened.join());
  ok(props.length === 1 && r.proposal.status === 'pending' && r.proposal.edits.length === 1 && JSON.stringify(a.project) === snap && a.undos.length === 0, 'drive: exactly one pending proposal; the schedule is unchanged until Accept', r && r.text);
  ok(r && /Activity properties \(F01\)/.test(r.text) && /Accept/.test(r.text), 'drive: the reply says which feature and that Accept applies it', r && r.text);
  a.agentDecide(r.t, true); await new Promise(res => setTimeout(res, 20));
  const a20 = a.project.activities.find(x => x.id === 'A20');
  ok(a20.dur === 4 && a.undos.length === 1 && a.state.agent.msgs.find(x => x.t === r.t).proposal.status === 'accepted', 'Accept applies it as one undo step (HUB-025)', a20.dur + ' / ' + JSON.stringify(a.undos)); }
{ const a = onHome(mk(), null), snap = JSON.stringify(a.project), [r] = await ask(a, 'Open Activity properties and paint it blue');
  ok(!a.opened.length && !(r && r.proposal) && JSON.stringify(a.project) === snap, 'drive: an edit the rules cannot read opens nothing and proposes nothing', r && r.text); }
{ const a = onHome(mk(), null); let fs = features; a.wsFeatures = () => fs;
  const [r0] = await ask(a, 'Open the look-ahead');
  fs = [...features, modPanel]; const [r1] = await ask(a, 'Open the look-ahead');
  ok(r0 && r0.opens[0].feature !== modPanel.id && r1 && r1.opens[0].feature === modPanel.id, 'chat: a mod installed after the first question -> "Open the look-ahead" opens its panel (catalogue rebuilt, MOD-011)', (r0 && r0.opens[0].feature) + ' then ' + (r1 && r1.opens[0].feature)); }

console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll catalogue checks passed');
process.exit(fails ? 1 : 0);
