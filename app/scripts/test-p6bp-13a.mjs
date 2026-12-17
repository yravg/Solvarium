// P6BP-200..202: prompt texts and default buttons, prompt-free actions, role-row defaults, assign by role keeps role and units.
import fs from 'fs';
import pack from '../src/i18n/ws/p6bp13a.json' with { type: 'json' };
import { PROMPTS, PROMPT_FREE, answer, shouldAsk, suppress, memPrefs, prefsOf, promptOf } from '../src/workspace/p6bp/prompts.js';
import { addRole, assignByRole, assignmentRows, rolesForAssign, byRoleGroup, ROLE_RATE, ROLE_SCOPES, BY_ROLE_FILTERS, BY_ROLE_DEFAULT } from '../src/workspace/p6bp/resources.js';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));

const LIVE = {
  'resources.remove': ['Are you sure you want to delete the selected resource assignment(s)?', 'no', false],
  'byrole.price': ['Do you want to use the Price/Unit for the new assignment?', 'yes', true],
  'byrole.units': ['Do you want to use the Units Per Time and Overtime Factor values for the new resource?', 'yes', true],
  'expenses.delete': ['Are you sure you want to delete the selected project expense(s)?  This cannot be undone.', 'no', false],
  'codes.remove': ['Are you sure you want to remove the selected code(s)?', 'yes', false],
  'notebook.delete': ['Are you sure you want to remove the selected Activity Notebook?', 'yes', false],
  'wpdocs.remove': ['Are you sure you want to remove the selected Document Assignment?', 'yes', false],
  'links.remove': ['Are you sure you want to remove the selected Activity Relationship?', 'yes', false],
};

console.log('— prompts —');
eq(Object.keys(pack.en).sort(), Object.keys(pack.id).sort(), 'en and id carry the same keys');
for (const [id, [text, def, again]] of Object.entries(LIVE)) {
  const p = PROMPTS[id];
  ok(p && pack.en[p.key] === text && pack.id[p.key] === text, id + ' text matches live2 in en and id');
  ok(p && p.def === def && p.again === again && p.text === text, id + ' default ' + def);
  ok(answer(id, 'Escape') === false && answer(id, 'no') === false, id + ' Esc is No');
  ok(answer(id, 'Enter') === (def === 'yes') && answer(id, 'yes') === true, id + ' Enter follows the default button');
}
for (const id of PROMPT_FREE) ok(promptOf(id) == null && answer(id, 'Enter') == null, id + ' asks nothing');
ok(PROMPTS['notebook.delete'].info && PROMPTS['wpdocs.remove'].info && PROMPTS['links.remove'].info, 'notebook, documents and relationships use the info prompt');

const mem = memPrefs();
ok(shouldAsk(mem, 'byrole.price') && shouldAsk(mem, 'byrole.units'), 'both assign-by-role questions ask the first time');
suppress(mem, 'byrole.price');
ok(!shouldAsk(mem, 'byrole.price') && shouldAsk(mem, 'byrole.units'), 'Do not ask suppresses only the question that was ticked');
ok(shouldAsk({ get() { throw new Error('blocked'); } }, 'byrole.units'), 'a prefs read that throws still asks');
const thrown = prefsOf({ prefs() { throw new Error('no prefs'); } });
ok(thrown.get('missing', 1) === 1, 'prefs fallback returns the default when storage is missing');
try { thrown.set('missing', 2); ok(true, 'prefs fallback set does not throw'); } catch (e) { ok(false, 'prefs fallback set threw ' + e.message); }

console.log('— role row —');
{
  const project = {
    activities: [{ id: 'A', name: 'Pour', dur: 4, preds: [], req: { LAB: 2 }, primary: 'LAB', cal: 'std' }],
    resources: [
      { id: 'LAB', name: 'Labour', type: 'RT_Labor', role: '7' },
      { id: 'ADM', name: 'Admin', type: 'RT_Labor', role: '9' },
    ],
    roles: [
      { id: '7', code: 'FIT', name: 'Fitter' },
      { id: '9', code: 'ACC', name: 'Accounting' },
      { id: '10', code: 'NEW', name: 'Unstaffed' },
    ],
  };
  const added = addRole(project, 'A', '9');
  const act = added.project.activities[0];
  const row = act.asg.at(-1);
  ok(!row.rsrc && row.role === '9' && row.unitsPerDay === ROLE_RATE && row.lag === 0, 'role row has no resource, 8 per day, lag 0');
  ok(row.start == null && row.finish == null && row.budgeted === ROLE_RATE * 4 && row.remaining === ROLE_RATE * 4 && row.actual === 0, 'dates stay on the activity and units equal 8 x duration');
  ok(act.primary === 'LAB' && act.req.LAB === 2 && !act.req.ADM, 'primary stays off the new row and demand is unchanged');
  const view = assignmentRows(added.project, act, { ES: { A: 2 }, EF: { A: 6 } }).at(-1);
  ok(view.type === 'Labor' && view.primary === false && view.start === 2 && view.finish === 6, 'the row shows Labor, primary off, and the activity dates');
  const denied = assignByRole(added.project, 'A', act.asg.length - 1, 'LAB');
  ok(denied.error && !denied.project, 'assign by role refuses a resource that does not hold the role');
  const filled = assignByRole(added.project, 'A', act.asg.length - 1, 'ADM');
  const kept = filled.project.activities[0].asg.at(-1);
  ok(kept.rsrc === 'ADM' && kept.role === '9' && kept.unitsPerDay === 8 && kept.budgeted === 32 && kept.remaining === 32, 'the row keeps its role and units');
  ok(filled.project.activities[0].primary === 'LAB', 'filling the resource does not make the row primary');
  eq(rolesForAssign(project, { scope: 'current' }).map(r => r.id), ['7', '9'], 'current project roles are the ones a resource holds');
  eq(rolesForAssign(project, { scope: 'all' }).map(r => r.id), ['7', '9', '10'], 'all roles includes one nobody holds');
  eq(rolesForAssign(project, { scope: 'all', q: 'fit' }).map(r => r.code), ['FIT'], 'search matches the role id and the name');
  eq(ROLE_SCOPES, ['all', 'current'], 'Assign Roles filters by all roles or the current project');
  eq(BY_ROLE_FILTERS, ['all_required', 'staffed', 'unstaffed', 'unstaffed_prof'], 'Filter By lists the four live2 choices');
  ok(BY_ROLE_DEFAULT.scope === 'current' && BY_ROLE_DEFAULT.filter === 'all_required', 'Filter By opens on the current project and All Roles Required');
  const held = byRoleGroup(project, '7', { scope: 'current', filter: 'all_required' });
  eq(held.resources.map(r => r.id), ['LAB'], 'the role band lists the resources that hold the role');
  eq(byRoleGroup(project, '7', { scope: 'all' }).resources.map(r => r.id), ['LAB'], 'All Resources matches the project dictionary');
  ok(byRoleGroup(project, '7', { filter: 'staffed' }).show && !byRoleGroup(project, '7', { filter: 'unstaffed' }).show, 'a staffed role shows under Staffed and not under Unstaffed');
  const empty = byRoleGroup(project, '10', { filter: 'unstaffed' });
  ok(empty.show && empty.resources.length === 0, 'an unstaffed role shows an empty band');
  ok(!byRoleGroup(project, '10', { filter: 'unstaffed_prof' }).show, 'required proficiency lists nothing (no proficiency is stored)');
}

console.log('— wiring —');
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const near = (src, id) => {
  const i = src.indexOf('data-testid="' + id + '"');
  if (i < 0) return '';
  const end = src.indexOf('</button>', i);
  return src.slice(i, end < 0 ? i + 160 : end);
};
const res = read('../src/workspace/p6bp/Resources.jsx');
const roles = read('../src/workspace/p6bp/RoleAssign.jsx');
ok(near(res, 'p6bp-res-remove').includes('resources.remove') && !near(res, 'p6bp-add-role').includes('setAsk'), 'Resources Remove asks; Add Role does not');
ok(near(roles, 'p6bp-role-assign').includes('addRole') && !near(roles, 'p6bp-role-assign').includes('Confirm'), 'Assign in the role window adds the row with no prompt');
ok(read('../src/workspace/p6bp/Expenses.jsx').includes('expenses.delete') && !near(read('../src/workspace/p6bp/Expenses.jsx'), 'p6bp-exp-add').includes('setAsk'), 'Expenses Delete asks; Add does not');
ok(near(read('../src/workspace/p6bp/Codes.jsx'), 'p6bp4-code-remove').includes('codes.remove') && !near(read('../src/workspace/p6bp/Codes.jsx'), 'p6bp4-code-assign').includes('setAsk'), 'Codes Remove asks; Assign does not');
ok(near(read('../src/workspace/p6bp/Notebook.jsx'), 'p6bp4-topic-del').includes('notebook.delete') && !near(read('../src/workspace/p6bp/Notebook.jsx'), 'p6bp4-topic-add').includes('setAsk'), 'Notebook Delete asks; Add does not');
ok(near(read('../src/workspace/p6bp/WpDocs.jsx'), 'p6bp-doc-remove').includes('wpdocs.remove') && !near(read('../src/workspace/p6bp/WpDocs.jsx'), 'p6bp-doc-assign').includes('setAsk'), 'WPs & Docs Remove asks; Assign does not');
ok(near(read('../src/workspace/p6bp/Links.jsx'), 'p6bp-link-remove').includes('links.remove'), 'Predecessors and Successors Remove ask');
for (const file of ['Steps.jsx', 'Discussion.jsx', 'Feedback.jsx']) {
  const src = read('../src/workspace/p6bp/' + file);
  ok(!src.includes("Confirm.jsx") && !src.includes('prompts.js'), file + ' stays prompt-free');
}
ok(!read('../src/workspace/p6bp/Confirm.jsx').includes('window.confirm') && !read('../src/workspace/p6bp/prompts.js').includes('window.confirm'), 'the confirm helper is not the browser confirm');

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
