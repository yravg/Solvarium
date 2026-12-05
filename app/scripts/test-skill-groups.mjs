// F206 Skills (port of Clausarium F306): the pure part behind the Home skills list and the Skills health screen
// (app/src/workspace/logic/skillGroups.js). Run: node scripts/test-skill-groups.mjs
import * as S from '../src/workspace/logic/skillGroups.js';
import { PRESETS } from '../src/agent/presets.js';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ids and the shared validation (the server twins use the same rules)
ok(S.slugId('  Weekly Look-ahead (Civil)! ') === 'weekly-look-ahead-civil', 'slugId: lower case, words joined by -');
ok(S.slugId('***') === '' && S.slugId('x'.repeat(80)).length === 60, 'slugId: empty when no letters, at most 60');
ok(same(S.BUILTIN_IDS, PRESETS.map(p => p.id)), 'BUILTIN_IDS equal the agent presets (the server copy must match too)');
const p = S.cleanPrefs({ mode: 'manual', off: ['dcma', 'dcma', 'BAD ID', 'delay'], groups: [{ name: ' Mine ', ids: ['dcma', 'x y'] }, { name: '', ids: [] }], used: [{ id: 'dcma', at: '2026-12-01T00:00:00.000Z' }] });
ok(p.mode === 'manual' && same(p.off, ['dcma', 'delay']), 'cleanPrefs: mode kept, off deduped, bad ids dropped');
ok(same(p.groups, [{ name: 'Mine', ids: ['dcma'] }]), 'cleanPrefs: group names trimmed, empty groups dropped');
ok(S.cleanPrefs({ mode: 'x' }).mode === 'auto', 'cleanPrefs: Auto is the default mode (D1)');

// the list: built-in presets plus own skills
const own = [{ id: 'crane-check', name: 'Crane check', description: 'Check crane lifts against the lift plan and the weather window', body: 'List crane lifts' }];
const all = S.allSkills(PRESETS, own);
ok(all.length === PRESETS.length + 1 && all.at(-1).own && all.at(-1).id === 'crane-check', 'allSkills: presets then own skills');

// groups: starter templates, tri-state, only this
const health = S.STARTER_GROUPS.find(g => g.key === 'health');
ok(S.STARTER_GROUPS.length >= 4 && S.STARTER_GROUPS.every(g => g.ids.every(id => S.BUILTIN_IDS.includes(id))), 'starter templates name real skills only');
ok(S.groupState(health, []) === 'on' && S.groupState(health, health.ids) === 'off' && S.groupState(health, [health.ids[0]]) === 'mixed', 'groupState: on / off / mixed');
ok(same(S.toggleGroup(['delay'], health, false).sort(), ['delay', ...health.ids].sort()) && same(S.toggleGroup(health.ids, health, true), []), 'toggleGroup switches the whole group');
const only = S.onlyGroup(all.map(s => s.id), health);
ok(only.length === all.length - health.ids.length && !only.some(id => health.ids.includes(id)), 'onlyGroup: everything else switched off');
ok(same(S.activeSkills(all, { off: ['dcma'] }).map(s => s.id).includes('dcma'), false), 'activeSkills leaves switched-off skills out');
const g2 = S.addGroup([], 'My set', ['dcma', 'delay']);
ok(g2.length === 1 && S.addGroup(g2, 'my set', ['x']).length === 1, 'addGroup: a name used twice (any case) is refused');
ok(S.addTemplate([], 'health').length === 1 && S.addTemplate([], 'health')[0].template === 'health', 'addTemplate keeps the template key');

// Auto mode: BM25 over name, hint and id; a /name wins
ok(S.slashPick('/dcma please', all) === 'dcma' && S.slashPick('/crane-check', all) === 'crane-check' && S.slashPick('/nope', all) === null, 'slashPick: /name picks that skill');
const pick = S.autoPick('Run the DCMA schedule health checks', all);
ok(pick.load[0] === 'dcma', 'autoPick loads the skill that fits: ' + pick.load.join(','));
ok(S.autoPick('/delay', all).load[0] === 'delay' && S.autoPick('/delay', all).how === 'named', 'autoPick: a slash name wins');
ok(S.autoPick('hello there', all).load.length === 0, 'autoPick loads nothing when no skill fits');
ok(S.autoPick('check crane lifts for the weather window', all).load.includes('crane-check'), 'autoPick finds own skills too');
ok(S.autoPick('Run the DCMA schedule health checks', all.filter(s => s.id !== 'dcma')).load[0] !== 'dcma', 'autoPick ranks only the given (active) set');
ok(S.autoPick('x'.repeat(5), []).load.length === 0, 'autoPick on an empty set');

// duplicates
ok(S.similarity({ name: 'Crane check', description: 'a' }, { name: 'crane  CHECK', description: 'b' }) === 1, 'similarity: the same name is 1');
const alike = S.alikeSkills({ name: 'Crane lift check', description: 'Check crane lifts against the lift plan and weather' }, all);
ok(alike.length >= 1 && alike[0].id === 'crane-check' && alike[0].score >= 0.6, 'alikeSkills lists the near copy first');
ok(S.alikeSkills({ name: 'Something new', description: 'Cost loading of the baseline' }, all).length === 0, 'alikeSkills: nothing alike');

// last used dates and the Skills used line
const used = S.markUsed([], ['dcma'], '2026-12-01T00:00:00.000Z');
const used2 = S.markUsed(used, ['delay', 'dcma'], '2026-12-05T00:00:00.000Z');
ok(same(used2.map(u => u.id), ['dcma', 'delay']) && used2[0].at === '2026-12-05T00:00:00.000Z', 'markUsed: newest first, one row per skill');
ok(S.usedAt(used2, 'delay') === '2026-12-05T00:00:00.000Z' && S.usedAt(used2, 'x') === null, 'usedAt');
ok(S.sortSkills(all, used2, 'recent')[0].id === 'dcma' || S.sortSkills(all, used2, 'recent')[0].id === 'delay', 'sortSkills recent: used first');
ok(S.sortSkills(all, [], 'name')[0].name <= S.sortSkills(all, [], 'name')[1].name, 'sortSkills by name');
ok(same(S.usedLine({ load: ['dcma'], how: 'auto' }, all), { how: 'auto', names: ['Schedule health (DCMA)'] }), 'usedLine names the loaded skills');
ok(S.usedLine({ load: [], how: 'auto' }, all) === null, 'usedLine: none when nothing loaded');

// health
const twin = [...own, { id: 'crane-check-2', name: 'Crane check', description: 'Check crane lifts against the lift plan', body: 'x' }];
const h = S.healthReport(S.allSkills(PRESETS, twin), { used: [{ id: 'crane-check', at: '2026-01-01T00:00:00.000Z' }], groups: [{ name: 'Old', ids: ['gone'] }] }, Date.parse('2026-12-05T00:00:00.000Z'));
ok(h.sameName.length === 1 && h.sameName[0].ids.length === 2, 'health: same-name copies');
ok(h.alike.some(a => a.a === 'crane-check' && a.b === 'crane-check-2'), 'health: alike pairs');
ok(h.stale.some(s => s.id === 'crane-check') && h.stale.some(s => s.id === 'crane-check-2' && s.at === null), 'health: own skills not used for 90 days or never');
ok(h.broken.length === 1 && h.broken[0].group === 'Old' && same(h.broken[0].ids, ['gone']), 'health: groups that name missing skills');
ok(h.issues === h.sameName.length + h.alike.length + h.stale.length + h.broken.length, 'health: issue count');

// export (a local file, never pushed anywhere)
const md = S.exportMarkdown(own, '2026-12-05');
ok(md.includes('name: crane-check') && md.includes('description: Check crane lifts') && md.includes('List crane lifts'), 'exportMarkdown writes SKILL.md blocks');
ok(!S.exportMarkdown([{ id: 'a', name: 'A', description: 'line1\nline2', body: '' }], 'd').includes('line1\nline2'), 'exportMarkdown keeps the description on one line');

// prepareAuto: own skills' instructions travel as hidden context, never in the user's text
const store = await import('../src/views/chat/skillStore.js');
await store.createSkill({ name: 'Crane check', description: 'Check crane lifts against the lift plan and the weather window', body: 'List every crane lift with its wind limit.' });
const auto = store.prepareAuto('check crane lifts for the weather window');
ok(auto.text === 'check crane lifts for the weather window', 'prepareAuto leaves the user text unchanged');
ok(auto.skills.length >= 1 && auto.skills[0].id === 'crane-check' && auto.skills[0].text === 'List every crane lift with its wind limit.' && auto.line.names.includes('Crane check'), 'prepareAuto: the own skill goes in skills (hidden) and the Skills used line');
ok(store.skillsPrompt(auto.skills).startsWith('### Skill: Crane check\n') && store.prepareAuto('hello there').skills.length === 0, 'skillsPrompt block; nothing picked, nothing sent');
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
