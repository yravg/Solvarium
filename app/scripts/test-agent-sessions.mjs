import fs from 'node:fs';
import { createSessions, bucketSessions, historySections, agoLabel, providerOf } from '../src/agent/sessions.js';
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';
import { PRESETS, fillPreset, buildPrompt } from '../src/agent/presets.js';
import { WANTS_MC_WHATIF } from '../src/workspace/logic/generativeGate.js';
import { createLessons, chipNodeIds, buildBrain, localGraph, refsFor, scopeLessons, lessonLine } from '../src/agent/brain.js';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const DAY = 86400000;
const PRESET_IDS = ['delay', 'accelerate', 'weather', 'weather-risk-mc', 'productivity', 'insert', 'lookahead', 'why-late', 'critical', 'dcma', 'fix-ends', 'level', 'summary', 'compare'];

// sessions round-trip
{
  let t = Date.parse('2026-09-24T10:00:00Z');
  const S = createSessions(mem(), () => t);
  const s = S.create({ project: 'DEMO-J30', version: 'Update 1', preset: null });
  S.save(s.id, [{ t: 1, role: 'user', text: 'Delay #Piling by 10 days' }, { t: 2, role: 'agent', text: 'ok', mode: 'rules', proposal: { status: 'pending', edits: [{ activityId: 'A7' }] } }]);
  const back = S.get(s.id);
  check('title from first user line', back.title === 'Delay #Piling by 10 days', back.title);
  check('turns and proposal survive', back.turns.length === 2 && back.turns[1].proposal.status === 'pending');
  check('project + version tagged', back.project === 'DEMO-J30' && back.version === 'Update 1');
  const f = S.fork(s.id, 0);
  check('fork keeps turns up to index', f.turns.length === 1 && /\(fork\)$/.test(f.title), f.title);
  check('list newest first', S.list()[0].id === f.id);
  S.remove(f.id);
  check('remove', S.list().length === 1);
  const task = S.create({ project: 'X', preset: 'Delay impact' });
  S.save(task.id, [{ t: 3, role: 'user', text: 'Delay #A by 2 days' }]);
  check('preset title', S.get(task.id).title === 'Delay impact: Delay #A by 2 days', S.get(task.id).title);
  const prov = S.create({ project: 'custom', version: '' }); // WF-T07: a drop + Send asks before the import is filed; the session then follows the filed project
  check('patch retags a session asked on the provisional tag', S.patch(prov.id, { project: 'SYNTH_DEPOT', version: 'Update 1' }) && S.get(prov.id).project === 'SYNTH_DEPOT' && S.get(prov.id).version === 'Update 1');
  check('provider from modes', providerOf(back) === 'rules' && providerOf({ turns: [{ role: 'agent', mode: 'llm:x' }] }) === 'llm');
}
// buckets + search
{
  const now = Date.parse('2026-09-24T15:00:00');
  const list = [
    { id: 'a', title: 'today', updated: now - 3600000, turns: [] },
    { id: 'b', title: 'yesterday', updated: now - DAY, turns: [] },
    { id: 'c', title: 'week', updated: now - 3 * DAY, turns: [] },
    { id: 'd', title: 'old', updated: now - 30 * DAY, turns: [{ role: 'user', text: 'piling lag' }] },
  ];
  const g = bucketSessions(list, '', now).map(x => x.label + ':' + x.items.map(i => i.id).join(''));
  check('four buckets', g.join('|') === 'Today:a|Yesterday:b|Last 7 days:c|Older:d', g.join('|'));
  const q = bucketSessions(list, 'PILING', now);
  check('search matches turn text', q.length === 1 && q[0].items[0].id === 'd');
  check('ago label', agoLabel(now - 6 * 3600000, now) === '6h ago' && agoLabel(now - 90000, now) === '2m ago');
  const withArch = list.concat([{ id: 'e', title: 'old archived', updated: now - 3600000, archived: true, turns: [{ role: 'user', text: 'piling lag' }] }]);
  const hs = historySections(withArch, '', now);
  check('archived chats leave the date groups', hs.every(g => g.label !== 'Archived' || g.items.every(i => i.id === 'e')) && !hs.filter(g => g.label !== 'Archived').some(g => g.items.some(i => i.id === 'e')));
  check('Archived group starts collapsed', hs.find(g => g.label === 'Archived') && hs.find(g => g.label === 'Archived').collapsed === true && hs.find(g => g.label === 'Archived').items.map(i => i.id).join() === 'e');
  const found = historySections(withArch, 'PILING', now);
  check('search still finds an archived chat', found.some(g => g.items.some(i => i.id === 'e')));
  const tab = fs.readFileSync(new URL('../src/views/AgentTab.jsx', import.meta.url), 'utf8');
  const chat = (fs.readFileSync(new URL('../src/state/agentChat.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/state/agentChatTurns.js', import.meta.url), 'utf8'));
  check('Assist history Restore and Archive', /agent-hist-restore/.test(tab) && /agent-hist-archive/.test(tab) && /historySections\(list, ag\.sessQuery/.test(chat));
}
// storage that throws must not break
{
  const bad = { getItem: () => { throw new Error('nope'); }, setItem: () => { throw new Error('full'); } };
  const S = createSessions(bad);
  const s = S.create({});
  check('create on broken storage returns a session', !!s && S.list().length === 0);
  check('save on broken storage returns null', S.save(s.id, []) === null);
}
// presets
{
  const p = E.buildConstruction();
  // 14: aac2b718 added weather-risk-mc (T-04-08, Monte Carlo P50/P80/P90 what-if)
  check('14 presets', PRESETS.length === 14, PRESETS.length);
  check('preset ids in order', PRESETS.map(x => x.id).join() === PRESET_IDS.join(), PRESETS.map(x => x.id).join());
  for (const pr of PRESETS) {
    const { text, refs } = fillPreset(pr, p);
    const q = A.matchQuery(p, text, {});
    const r = q ? null : A.resolveEditIntent(p, text);
    const struct = !q && (!r || r.kind === 'unknown') ? A.parseStructural(p, text) : null;
    // a risk-cued downtime % takes the chat generative path (generativeGate WANTS_MC_WHATIF -> chatWire -> resolveGenerativeIntent), as in agentChat
    const gen = !q && WANTS_MC_WHATIF.test(text) ? A.resolveGenerativeIntent(p, text) : null;
    const okParse = !!q || (r && r.kind !== 'unknown' && r.ok) || (struct && !struct.error && struct.type) || (gen && gen.kind === 'mc_what_if');
    check('preset parses: ' + pr.id, okParse, text);
    check('preset refs are entities: ' + pr.id, refs.every(x => x.kind && x.label), JSON.stringify(refs));
  }
  const j30 = E.buildFromSMText(fs.readFileSync(new URL('../public/uploads/j30.sm/j301_1.sm', import.meta.url), 'utf8'), 'j301_1.sm');
  const noWbs = fillPreset(PRESETS[0], j30);
  check('no-WBS project falls back to an activity id', /^Delay #\w+ by 10 days$/.test(noWbs.text), noWbs.text);
  const s = buildPrompt({ summary: 'S', refs: [{ kind: 'wbs', label: 'Piling' }], lessons: [{ when: 1758700000000, project: 'P', request: 'r', impact: '+2d' }], text: 'Delay #Piling by 10 days' });
  check('prompt has all blocks in order', /PROJECT[\s\S]*REFERENCES[\s\S]*EARLIER ON THIS SCOPE[\s\S]*REQUEST/.test(s) && s.endsWith('Delay #Piling by 10 days\n'), s.length);
}
// brain
{
  const pA = E.buildConstruction();
  const pB = { ...E.buildConstruction(), activities: E.buildConstruction().activities.slice(0, 5) };
  const L = createLessons(mem(), () => 1758700000000);
  L.add({ project: 'A', version: 'Update 1', request: 'Add 20% to all #Piling', summary: '2 edits', impact: '48wd → 50wd (+2wd)', nodes: chipNodeIds('A', [{ kind: 'wbs', id: 'Piling', label: 'Piling' }]), session: 's1' });
  const brain = buildBrain([{ code: 'A', name: 'Alpha', version: 'Update 1', project: pA }, { code: 'B', name: 'Beta', version: 'Update 3', project: pB }], L.list());
  const ids = new Set(brain.nodes.map(n => n.id));
  check('project and version nodes', ids.has('p:A') && ids.has('v:A/Update 1') && ids.has('v:B/Update 3'));
  check('shared resource node links both projects', brain.nodes.filter(n => n.id === 'r:laborers').length === 1 && brain.edges.some(e => e.s === 'a:A/A2' && e.t === 'r:laborers') && brain.edges.some(e => e.s === 'a:B/A2' && e.t === 'r:laborers'));
  check('activity link edge', brain.edges.some(e => e.s === 'a:A/A1' && e.t === 'a:A/A2'));
  check('lesson node linked to scope', brain.edges.some(e => e.s.startsWith('l:') && e.t === 'n:piling'));
  const lg = localGraph(brain, 'r:laborers', 1);
  check('local graph has focus + neighbours only', lg.nodes.some(n => n.id === 'r:laborers') && lg.nodes.every(n => n.id === 'r:laborers' || brain.edges.some(e => (e.s === 'r:laborers' && e.t === n.id) || (e.t === 'r:laborers' && e.s === n.id))));
  const cross = L.forNodes(chipNodeIds('B', [{ kind: 'wbs', id: 'Piling', label: 'Piling' }]));
  check('lesson on same scope name surfaces in another project', cross.length === 1);
  check('different scope does not match', L.forNodes(chipNodeIds('B', [{ kind: 'wbs', id: 'Roof', label: 'Roof' }])).length === 0);
  const refs = refsFor({ tag: { project: 'B', version: 'Update 3', dataDate: '2024-07-15' }, chips: [{ kind: 'wbs', id: 'Piling', label: 'Piling' }], lessons: cross, text: 'DCMA 11 checks ran' });
  check('refs: version, chip, lesson, check', ['version', 'wbs', 'lesson', 'check'].every(k => refs.some(r => r.kind === k)), refs.map(r => r.kind).join(','));
}
// scope lessons for risk identification (US-RR01)
{
  const pA = E.buildConstruction();
  const act = pA.activities.find(a => a.wbs) || pA.activities[0];
  let t = 1758700000000;
  const L = createLessons(mem(), () => t);
  L.add({ project: 'A', version: 'Update 1', request: 'older edit', summary: 's', impact: '+1wd', nodes: ['a:A/' + act.id] });
  t += 1000;
  L.add({ project: 'A', version: 'Update 2', request: 'newer edit', summary: 's', impact: '+2wd', nodes: ['a:A/' + act.id] });
  L.add({ project: 'B', version: 'Update 5', request: 'same phase elsewhere', summary: 's', impact: '+3wd', nodes: act.wbs ? ['n:' + act.wbs.toLowerCase()] : ['a:A/' + act.id] });
  L.add({ project: 'A', version: 'rev 01', kind: 'analysis', request: 'Identify risks', summary: 'x', impact: '3 risk proposals', record: { key: 'risks', headline: '3 risk proposals' }, nodes: ['a:A/' + act.id] });
  L.add({ project: 'A', version: 'rev 01', kind: 'analysis', request: 'quality score', summary: 'x', impact: '74', record: { key: 'quality', headline: '74' }, nodes: ['a:A/' + act.id] });
  L.add({ project: 'A', version: 'Update 1', request: 'elsewhere', summary: 's', impact: '+9wd', nodes: ['a:A/NOPE'] });
  const got = scopeLessons(L.list(), { code: 'A', activities: [act] });
  check('scope lessons: touching the activity or its phase name, newest first, limited to 3', got.length === 3 && got[0].request !== 'older edit' && got.every(l => l.request !== 'elsewhere'), got.map(l => l.request).join(' | '));
  check('scope lessons: an earlier "Identify risks" run is not cited as a lesson, other analysis lessons are', !got.concat(scopeLessons(L.list(), { code: 'A', activities: [act], limit: 9 })).some(l => l.request === 'Identify risks') && scopeLessons(L.list(), { code: 'A', activities: [act], limit: 9 }).some(l => l.request === 'quality score'));
  check('scope lessons: another project\'s lesson on the same phase name surfaces; another code does not match a: nodes', (!act.wbs || scopeLessons(L.list(), { code: 'Z', activities: [act], limit: 9 }).some(l => l.request === 'same phase elsewhere')) && scopeLessons(L.list(), { code: 'Z', activities: [{ id: act.id }], limit: 9 }).length === 0);
  check('scope lessons: nothing for no activities; lessonLine reads date · project · request → impact', scopeLessons(L.list(), { code: 'A', activities: [] }).length === 0 && /^2025-09-24 · A · older edit → \+1wd$/.test(lessonLine(L.list()[0])), lessonLine(L.list()[0]));
}
console.log(fail ? `\n${fail} FAILED` : '\nall agent-sessions checks passed');
process.exit(fail ? 1 : 0);
