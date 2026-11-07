// Skill Lab boards CH15-CH17 (canvas-c): a Settings page to develop, test, train and promote skills (owner decision 10).
// Reuses settings-ui.mjs unchanged; the Skill Lab nav item is spliced into NAV only while a window is built.
import { win, mkBoard, NAV, row, card, table, tg, sl, inp, bt, sg, pl, nw, pt, pn, nt, notes } from './settings-ui.mjs';

const lab = (a) => {
  const g = NAV[0][1], i = g.findIndex(x => x[0] === 'agents') + 1;
  g.splice(i, 0, ['lab', 'Skill Lab', 'list', 'NEW']);
  try { return win({ active: 'lab', scope: 'Personal', ...a }); } finally { g.splice(i, 1); }
};
const bar = (p, k = '') => `<span class="sk-bar ${k}"><i style="width:${p}%"></i></span>${p}%`;
const finish = (b) => { b.html = b.html.replace('<link rel="stylesheet" href="settings.css">', '<link rel="stylesheet" href="settings.css">\n<link rel="stylesheet" href="skilllab.css">'); return b; };
const REF = { note: 'No third-party product shows a skill lab; Orca rows give the page pattern only.', shots: [{ n: 'S3-rows', cap: 'Orca: cards of rows. No reference exists for skill versions, eval runs or training; those are ours.' }] };
const HINT = 'Skills and their training are yours. An admin can publish a skill to the organisation (Organisation scope).';
const T = (rows) => rows.map(r => ({ c: r }));

// ------------------------------------------------------------------ CH15 Skill Lab home
const ch15 = (() => {
  const S = [
    ['Schedule health (DCMA)', 'Built in', pl('Production', 'ok'), 'v1.0009', bar(100), '28 Oct'],
    ['Critical path review', 'Built in', pl('Production', 'ok'), 'v1.0009', bar(100), '28 Oct'],
    ['Delay impact', 'Built in', pl('Production', 'ok'), 'v1.0009', bar(97), '28 Oct'],
    ['Next-month lookahead', 'Built in', pl('Needs eval', 'warn'), 'v1.0009', '<span class="s-mu">no eval set yet</span>', 'never'],
    ['Weather risk (Monte Carlo)', 'Built in', pl('Needs eval', 'warn'), 'v1.0009', '<span class="s-mu">no eval set yet</span>', 'never'],
    ['Pour sequence check', 'Custom', pl('Draft', 'acc'), 'v3 draft', bar(82, 'warn'), 'today 09:40'],
    ['Weekly site report', 'Custom', pl('Production', 'ok'), 'v2', bar(94), '3 Nov'],
  ].map(r => [`<b>${r[0]}</b>`, ...r.slice(1), bt('Open', 'sm')]);
  const home = lab({
    hint: HINT, title: 'Skill Lab', desc: 'Develop any skill, existing or new: edit it, test it on a sample schedule, score it, train it, then promote a version.',
    body: `<div style="display:flex;gap:8px;margin:-4px 0 14px;align-items:center">${inp('Search skills', { ph: 1, w: 1 })}${sl('All statuses', 150)}${sl('All kinds', 130)}${nw(bt('New skill', 'pri'))}</div>`
      + pt(card('Skills', '14 built-in task presets and your own. Home and Assist offer only the Production version of each.', table(['Skill', 'Kind', 'Status', 'Version', 'Pass rate', 'Last trained', ''], T(S), [210, 80, 100, 90, 140, 110, 70]) + '<div class="s-r"><div class="s-rt"><span>7 of 16 shown. Pass rate is the latest eval run of the version in Production, or of the draft if there is none.</span></div><div class="s-rc">' + bt('Show all', 'sm') + '</div></div>'))
      + card('Agent-wide accuracy gates', 'Today’s eval sets guard the whole agent, not one skill. They stay the floor every promotion must keep.', table(['Eval set', 'Cases', 'Passed', 'Pending'], T([['Planner requests (evalset.js)', '37', '37', '0'], ['Broad wording', '116', '75', '41'], ['Real-world wording', '76', '47', '29'], ['Dashboards', '55', '55', '0'], ['Schedule builder', '300', '217', '0']]), [300, 100, 100, 100]))
      + notes(pn('14 task presets in app/src/agent/presets.js (label, hint, text with {wbs} {act} placeholders); ratchet.json per eval set', 'a list with no status, version or per-skill score', 'status, version, pass rate and last trained per skill'), nt('<b>Open</b> a row: the editor (next board). <b>New skill</b>: start from a preset, blank, or from a chat I liked (needs consent).'), nt('<b>Needs eval</b> blocks Promote: a skill with no golden cases cannot reach Production.'))
  });
  const nu = lab({
    hint: HINT, title: 'Skill Lab', desc: 'Develop any skill, existing or new: edit it, test it on a sample schedule, score it, train it, then promote a version.',
    body: nw(card('New skill', 'Pick where it starts. Nothing reaches Home until a version is promoted.', row('Start from a built-in preset', 'Copies the prompt and placeholders of a preset, so you improve it without touching the built-in.', `${sl('Schedule health (DCMA)', 220)}${bt('Create draft', 'pri')}`) + row('Blank skill', 'Name, a first instruction and the tools it may use.', bt('Create blank')) + row('From a chat I liked', 'Turns the steps of one finished chat into a draft. Only chats you pick; nothing is read without your OK.', `${sl('Pick a chat…', 220)}${bt('Review what is used')}`)))
      + card('Name and purpose', '', row('Name', 'Shown in the composer’s Skill menu.', inp('Pour sequence check', { min: 260 })) + row('One-line purpose', 'Shown under the name in the menu.', inp('Does each pour wait for its cure and inspection?', { min: 320 })) + row('Starter eval set', 'The training agent proposes 10 golden cases from the preset’s examples for you to review.', tg(true)))
      + notes(nt('<b>Create draft</b>: the editor opens at draft v1, status Needs eval.'), nt('<b>From a chat</b>: a dialog lists exactly which messages and schedule fields would be copied; Riverside Depot names stay in your project.'))
  });
  return finish(mkBoard({
    id: 'CH15', slug: 'skilllab-home', name: 'Skill Lab: home', title: 'Settings: Skill Lab (skill list, new skill)', start: 'list',
    ext: 'The 14 task presets (app/src/agent/presets.js) and the Accuracy benchmark’s eval sets.', lives: 'Settings › AI capabilities › Skill Lab (new nav item, NEW badge); the composer Skill menu › “Manage skills…” opens it.',
    views: [{ id: 'list', label: 'Skill list', html: home }, { id: 'new', label: 'New skill', html: nu }], refs: REF,
    side: {
      must: ['Skill Lab in the Settings nav under Agents, with a NEW badge.', 'A table of skills: name, built-in or custom, status (Production, Draft, Needs eval), version, pass rate bar, last trained, Open.', 'New skill with three starts: from a preset, blank, from a chat I liked (consent).', 'The five agent-wide eval sets with cases and passed, as the floor every skill keeps.', 'A skill with no golden cases shows Needs eval and cannot be promoted.'],
      motion: [['Open a row', 'Editor slides in, 150 ms'], ['Pass rate bar', 'Fills to value in 300 ms'], ['Reduce Motion', 'No slide, bar set at once']],
      stories: [['CHS-300', 'new', 'Skill Lab page in the Settings nav', ''], ['CHS-301', 'partial', 'Skill list from the 14 presets plus custom skills', 'presets.js lists id, label, hint, text.', 'status, version, pass rate, last trained, custom skills'], ['CHS-302', 'new', 'Status Production / Draft / Needs eval gates Home and Assist', ''], ['CHS-303', 'new', 'New skill: from preset, blank, from a chat (consent)', ''], ['CHS-304', 'built', 'Agent-wide eval sets and their pass counts', 'versions/ratchet.json, evalset*.js.'], ['CHS-305', 'new', 'Search and filter skills, duplicate, delete with confirm', '']],
      where: 'Settings › AI capabilities › Skill Lab. Code now: agent/presets.js, versions/ratchet.json, evalset.js, evalset.broad.js, evalset.realworld.js. Per-skill pass rates on this board are samples; the agent-wide numbers are from ratchet.json.'
    }
  }));
})();

// ------------------------------------------------------------------ CH16 Skill editor and test
const ch16 = (() => {
  const head = (extra) => `<div style="display:flex;gap:8px;align-items:center;margin:-4px 0 14px"><b style="font-size:14px">Pour sequence check</b>${pl('Draft v3', 'acc')}${pl('Production v2', 'ok')}<span class="s-sp"></span>${extra}</div>`;
  const step = (n, t, d, p) => `<div class="sk-step"><span class="n">${n}</span><b>${t}</b><span class="s-mu">${d}</span><span class="s-sp"></span>${p}</div>`;
  const edit = lab({
    hint: HINT, wide: true, title: 'Pour sequence check', desc: 'Edit the prompt and steps, choose the tools, and try it on a sample schedule before you run the eval.',
    body: head(`${bt('Save draft')}${bt('Run eval', 'pri')}`)
      + pt(card('Prompt and steps', 'Placeholders {wbs}, {act} and {pct} are filled from the schedule, as the built-in presets do.', '<div class="sk-code"><b>Task</b> Check that every pour in {wbs} waits for rebar inspection and 3 days of cure before the next lift.\n<b>Answer</b> A short list of pours that break the rule, each with its predecessor and the days short.\n<b>Edit rule</b> Only suggest links or lags; never write to the schedule.</div>'
        + step(1, 'Find pours', 'activities named Pour or Cast in {wbs}', pl('read-only')) + step(2, 'Check predecessors', 'inspection and cure lag', pl('read-only')) + step(3, 'Propose fixes', 'links or lags, shown as a proposal', pl('Accept needed', 'warn')), { right: bt('Add step', 'sm') }))
      + nw(card('Tools this skill may use', 'Taken from the agent tool tiers. Edits always come back as a proposal you Accept.', '<div class="sk-chips">' + ['Critical path', 'Float', 'Predecessors', 'Calendar', 'Add lag', 'Add link'].map(x => pl(x, 'acc')).join('') + pl('Delete activity (not allowed)', 'bad') + pl('Resource levelling (off)') + '</div>' + row('Allowed to propose edits', 'Passes the same checks as a chat edit: normalizeArgs, then resolveEditIntent. The model never edits directly.', tg(true), { lock: 'Cannot be turned off for a skill that proposes edits.' })))
      + pt(card('Try it', 'Runs the draft once on the sample project. Nothing is saved to the schedule.', row('Sample', 'Riverside Depot demo.', `${sl('Riverside Depot', 190)}${sl('Scope: Foundations', 170)}${bt('Try', 'pri')}`) + '<div class="sk-chat"><div class="u">Rina · Pour sequence check on Foundations</div><b>2 pours break the rule.</b> A1040 Pour pad B waits 1 day for cure, 2 days short. A1075 Pour wall C has no inspection predecessor.<div style="margin-top:8px;display:flex;gap:8px;align-items:center">' + bt('Show proposal', 'sm') + bt('Add as golden case', 'sm') + '<span class="s-mu" style="margin-left:auto">about 2 credits · 4.1 s · model Auto</span></div></div>'))
      + notes(pn('Preset parse on the construction project (test:agent-sessions); proposals with Accept; tool tiers in agent/tiers.js', 'a preset is one text; a chat runs a proposal', 'a step editor, a per-skill tool list and a Try that stays out of the schedule'), nt('<b>Try</b> uses the model chip on Home (Auto or your key); the cost hint shows under the result.'), nt('<b>Add as golden case</b> saves this question and the accepted answer into the eval set (next view).'))
  });
  const rd = (v, a, b, c) => `<div class="sk-col"><h5>${v}</h5><div class="sk-big">${a}<small>${b}</small></div><div class="s-mu">${c}</div></div>`;
  const ev = lab({
    hint: HINT, wide: true, title: 'Pour sequence check: eval', desc: 'Run the golden cases. Compare two versions, or two models, side by side before you promote.',
    body: head(`${sg(['Two versions', 'Two models'], 0)}${bt('Run eval', 'pri')}`)
      + nw(card('Eval run · 17 golden cases · Riverside Depot', '', '<div class="sk-two">' + rd('Production v2', '14 / 17', '82%', 'Auto · 0.8 s a case · about 14 credits') + rd('Draft v3', '16 / 17', '94%', 'Auto · 0.9 s a case · about 15 credits') + '</div>' + table(['Case', 'v2', 'v3', 'Note'], T([['Pour after cure lag', pl('pass', 'ok'), pl('pass', 'ok'), ''], ['Missing inspection link', pl('miss', 'bad'), pl('pass', 'ok'), 'fixed in v3'], ['Pour in two calendars', pl('miss', 'bad'), pl('pass', 'ok'), 'fixed in v3'], ['Wall lift after slab', pl('pass', 'ok'), pl('pass', 'ok'), ''], ['Ask about a nonexistent WBS', pl('pass', 'ok'), pl('miss', 'bad'), 'new miss: answers instead of asking']]), [260, 90, 90, 280])))
      + pt(card('What changed, and the floor', 'Misses show the question, expected and got, as the Accuracy benchmark does for a model.', '<div class="sk-diff"><div class="d">- Check every pour in {wbs} waits for inspection.</div><div class="a">+ Check that every pour in {wbs} waits for rebar inspection and 3 days of cure.</div><div class="a">+ If {wbs} does not exist, ask which phase is meant. Do not guess.</div></div>'
        + row('Agent-wide floor', 'Planner requests 37 of 37, Broad 75 of 116, Real-world 47 of 76 must not fall (ratchet.json).', pl('floor kept', 'ok'))))
      + notes(pn('Accuracy benchmark in the Models tab: model select, Run, score table, misses; ratchet.json floors', 'one model at a time, agent-wide cases', 'per-skill cases, a second column, and a version diff'), pn('versions/ snapshots and log.json of the agent pack', 'files per pack version, rollback in Node', 'per-skill versions and the diff view'), nt('<b>Two models</b>: same cases, two columns, cost per run shown for each.'), nt('<b>A miss on v3</b> blocks Promote until it is fixed or accepted with a reason.'))
  });
  return finish(mkBoard({
    id: 'CH16', slug: 'skilllab-editor', name: 'Skill Lab: editor and eval', title: 'Settings: Skill editor, Try it, eval run (versions side by side)', start: 'edit',
    ext: 'Task presets (presets.js) and the Accuracy benchmark in ModelSetupTab.jsx.', lives: 'Settings › AI capabilities › Skill Lab › a skill.',
    views: [{ id: 'edit', label: 'Edit and try', html: edit }, { id: 'eval', label: 'Eval: v2 vs v3', html: ev }], refs: REF,
    side: {
      must: ['Prompt box with placeholders, ordered steps, each marked read-only or Accept needed.', 'Tools list taken from the agent tiers; disallowed tools shown, not hidden.', 'Try it on Riverside Depot with the result, a proposal link, cost hint and Add as golden case.', 'Eval run with pass rate for two versions or two models side by side, a per-case table and the misses.', 'A prompt diff between versions and the agent-wide floor kept.'],
      motion: [['Run eval', 'Rows fill in as cases finish'], ['Diff', 'Changed lines tint for 600 ms'], ['Reduce Motion', 'Results appear at once']],
      stories: [['CHS-310', 'partial', 'Prompt with placeholders and steps', 'presets.js text with {wbs} {act} {pct}.', 'step editor, save as draft'], ['CHS-311', 'partial', 'Tools allowed per skill', 'agent/tiers.js tool tiers.', 'a per-skill list'], ['CHS-312', 'built', 'Edits only as proposals through normalizeArgs and resolveEditIntent', 'agent/CLAUDE.md rule, models.js.'], ['CHS-313', 'partial', 'Try it on the Riverside Depot demo, nothing saved', 'chat proposals need Accept; presets parse on the demo.', 'a Try button outside a chat'], ['CHS-314', 'partial', 'Eval set per skill with golden cases', 'agent-wide sets only.', 'per-skill cases, add from a chat'], ['CHS-315', 'partial', 'Eval run: pass rate and misses', 'Accuracy benchmark per model.', 'per-skill run'], ['CHS-316', 'new', 'Side by side: two versions or two models', ''], ['CHS-317', 'partial', 'Versions with a diff', 'versions/ snapshots of the agent pack with log.json.', 'per-skill versions and a diff view']],
      where: 'Settings › AI capabilities › Skill Lab › a skill. Code now: agent/presets.js, tiers.js, evalset*.js, views/ModelSetupTab.jsx (benchmark), liveTrain.js and versions/. Numbers on this board are samples.'
    }
  }));
})();

// ------------------------------------------------------------------ CH17 Training agent, memory, Jev and promotion
const ch17 = (() => {
  const head = `<div style="display:flex;gap:8px;align-items:center;margin:-4px 0 14px"><b style="font-size:14px">Pour sequence check</b>${pl('Draft v3', 'acc')}</div>`;
  const step = (n, t, d, p) => `<div class="sk-step"><span class="n">${n}</span><b>${t}</b><span class="s-mu">${d}</span><span class="s-sp"></span>${p}</div>`;
  const train = lab({
    hint: HINT, wide: true, title: 'Training agent', desc: 'An agent that proposes lessons and examples, runs the evals and keeps memory tidy. It changes skills and memory only, never the schedule.',
    body: pt(card('Plan', 'What it will do next. You approve each step.', step(1, 'Collect', '12 accepted proposals from your chats, after you agree', pl('waiting for OK', 'warn')) + step(2, 'Draft lessons', '3 lessons and 6 examples for the draft', pl('queued')) + step(3, 'Run eval', '17 golden cases, v3 vs v2', pl('queued')) + step(4, 'Report', 'pass rate, misses, cost, then Promote or not', pl('queued')), { right: bt('Start training', 'pri') }))
      + card('Settings', '', row('Auto-apply learned packs', 'Today’s agent pack (v1.0009) applies on its own. Skills do not until you turn this on.', tg(false)) + row('Use my chats as examples', 'Off until you say yes. Each chat is shown before it is used; nothing leaves this browser.', tg(false)) + row('Share with the organisation', 'Lessons you approve can be offered to Riverside Build Co. An admin approves.', tg(false)))
      + card('Recent runs', '', table(['Run', 'Started', 'What', 'Result', 'Cost'], T([['#14', 'today 09:52', 'Draft v3 eval', pl('16 / 17', 'ok'), '15 credits'], ['#13', 'today 09:20', '3 lessons added', pl('3 kept', 'ok'), '0'], ['#12', '3 Nov', 'Site report v2', pl('94%', 'ok'), '12 credits']]), [70, 140, 280, 110, 100]))
      + notes(pn('scripts/train-apply.mjs, liveTrain.js (versions, auto-apply default ON), LEARNED_v*.md packs, lessons in airl.agent.lessons.v1', 'a command-line pack flow for the agent', 'an in-app plan, runs list and consent'), nt('<b>Start training</b>: the agent asks before step 1 reads any chat.'), nt('<b>Every run</b> lists its cost and can be stopped; unrun steps are not billed.'))
  });
  const act = `${bt('Edit', 'sm')} ${bt('Forget', 'sm')}`;
  const mem = lab({
    hint: 'Memory is kept in three scopes. Your scope shows your own; an admin sees Organisation.', wide: true, title: 'Memory and context', desc: 'What Skedy remembers, per chat, per project and per organisation. View it, edit it, forget it.',
    body: nw(card('Scopes', '', table(['Scope', 'What it holds', 'Items', 'Kept', ''], T([['Session', 'This chat’s steps and picks', '8', 'until the chat ends', bt('View', 'sm')], ['Project · Riverside Depot', 'Lessons, calendar notes, habits', '41', '12 months', bt('View', 'sm')], ['Organisation · Riverside Build Co', 'Approved lessons shared by the admin', '15', '24 months', bt('View', 'sm')]]), [230, 280, 70, 150, 70])))
      + pt(card('Project memory · Riverside Depot', '41 of 5 000 records. The oldest and weakest go first when full.', table(['Memory', 'Source', 'Used', ''], T([['Pours need 3 days cure before a lift', 'Accepted proposal', '9 times', act], ['Site works Mon to Sat, no Sunday pours', 'You wrote it', '5 times', act], ['Add a 1 day buffer before handover', 'Accepted proposal', '2 times', act]]), [330, 150, 100, 150])))
      + card('Retention', '', row('Keep project memory', 'Records older than this are removed, strongest last.', sl('12 months', 150)) + row('Forget everything in this project', 'Removes all project memory. Export first if you may want it back.', `${bt('Export')}${bt('Forget all', 'bad')}`))
      + notes(pn('agent/memory/*: records of accepted decisions per project and engine, cap 5 000, export and import, stats', 'one store, a size cap, no screen', 'scopes, view, edit, forget and a retention setting'), nt('<b>Forget</b> asks once; the record also leaves the next eval’s examples.'), nt('<b>Organisation</b> memory is read-only for members.'))
  });
  const jev = lab({
    hint: 'Judge and cost settings follow the scope. The Jev key is set under AI Provider Accounts.', wide: true, title: 'Jev and promotion', desc: 'Use TypeSafe Jev as the judge for training and scoring, then promote a version only when it passes the gate.',
    body: head
      + pt(card('TypeSafe Jev as judge', 'Jev scores each answer against a rubric. It decides; it never writes text and never edits.', row('Use Jev for training and scoring', 'Off: exact match and the chat model. On: Jev also judges with the rubric below.', tg(true)) + row('Jev key', 'Write-only. The page shows “key set” and a hint, never the key.', `${pl('key set · …f3a9', 'ok')}${bt('Open AI Provider Accounts', 'sm')}`) + row('Send project data to Jev', 'Question and answer text only, project names removed. Needs your OK each run.', tg(false)) + row('Cost', 'About 0.2 credit per judged case; 17 cases about 3.4 credits.', pl('shown before Run', 'acc'))))
      + nw(card('Judge rubric', 'Each answer gets a probability per line. A case passes when every line is above its bar.', table(['Rubric line', 'Bar', 'v3'], T([['Answer matches the golden answer', '0.80', pl('0.91', 'ok')], ['Asks when the phase does not exist', '0.70', pl('0.58', 'bad')], ['Proposes an edit only as a proposal', '1.00', pl('1.00', 'ok')]]), [380, 100, 100])))
      + nw(card('Promotion gate', 'Production moves to v3 only when every gate is green. Roll back restores v2.', step(1, 'Pass rate at least 90%', '', pl('94%', 'ok')) + step(2, 'No fall in the agent-wide floors', 'ratchet', pl('kept', 'ok')) + step(3, 'Every rubric line above its bar', '', pl('1 line below', 'bad')) + step(4, 'You review the diff and the misses', '', pl('not yet', 'warn')), { right: `${bt('Roll back to v2')}${bt('Promote v3', 'pri dis')}` }))
      + notes(pn('Jev is the “decision” provider (systemOne.js, jevEdit.js, confidence gate 0.7); ratchet.json floors; liveTrain.rollback(id)', 'Jev as an edit router; floors; rollback in Node', 'Jev as judge, rubric, cost line, gate screen, rollback button'), nt('<b>Promote</b> stays dim until every gate is green; the reason shows on hover.'), nt('<b>Roll back</b> makes a new version that restores the old files, as liveTrain does; history is kept.'))
  });
  return finish(mkBoard({
    id: 'CH17', slug: 'skilllab-training', name: 'Skill Lab: training, memory, Jev', title: 'Settings: Training, memory, Jev judge, promotion', start: 'train', grow: 120,
    ext: 'liveTrain.js (versions, rollback), agent/memory, systemOne.js and jevEdit.js (Jev), ratchet.json.', lives: 'Settings › AI capabilities › Skill Lab › Training, Memory, Jev and promotion.',
    views: [{ id: 'train', label: 'Training agent', html: train }, { id: 'mem', label: 'Memory scopes', html: mem }, { id: 'jev', label: 'Jev and promotion', html: jev }], refs: REF,
    side: {
      must: ['Training agent plan in four steps with a status each, Start training, and a runs list with cost.', 'Consent line before any chat is used as an example; the organisation share is off by default.', 'Memory in three scopes (session, project, organisation) with items, retention, View, Edit, Forget, Forget all and Export.', 'Jev switch, write-only key line, data-sharing switch (off), cost before Run.', 'Rubric with a bar per line, and a promotion gate with four checks, Promote and Roll back.'],
      motion: [['Run steps', 'Status pills change as each step ends'], ['Promote', 'Confirm dialog, then the pill moves to Production'], ['Reduce Motion', 'Pills change at once']],
      stories: [['CHS-320', 'partial', 'Training agent: plan, runs, cost', 'train-apply.mjs, liveTrain.js proposeAndMaybeApply.', 'in-app plan and runs list'], ['CHS-321', 'partial', 'Lessons from accepted proposals', 'airl.agent.lessons.v1, agent/memory.', 'a lessons list with source'], ['CHS-322', 'new', 'Consent before a chat is used as an example', ''], ['CHS-323', 'new', 'Memory scopes: session, project, organisation', ''], ['CHS-324', 'partial', 'View, edit, forget and export memory', 'export and import in memory/store.js.', 'view, edit, forget screens'], ['CHS-325', 'partial', 'Retention setting', 'cap of 5 000 records, weakest evicted.', 'user retention in months'], ['CHS-326', 'partial', 'Jev switch for training and scoring', 'TypeSafe provider, confidence-gated edit route, bench-jev.mjs.', 'Jev as judge and the switch'], ['CHS-327', 'new', 'Judge rubric with bars and cost before Run', ''], ['CHS-328', 'built', 'Jev key is write-only (key set and hint only)', 'model-setup server, test:agent.'], ['CHS-329', 'partial', 'Promotion gate on pass rate and floors', 'ratchet.json never lowers a floor.', 'threshold and gate screen'], ['CHS-330', 'partial', 'Rollback to an earlier version', 'liveTrain.rollback(id) in Node.', 'a button and per-skill rollback'], ['CHS-331', 'new', 'Data leaves only with consent; names removed', '']],
      where: 'Settings › AI capabilities › Skill Lab. Code now: liveTrain.js, trainMeta.js, training/, versions/, memory/, knowledge/, systemOne.js, jevEdit.js. Open for the owner: whether skills auto-apply like the agent pack (drawn off), and the 90% bar.'
    }
  }));
})();

export const boards = [ch15, ch16, ch17];
