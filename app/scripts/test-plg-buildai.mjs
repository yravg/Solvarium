// PLG-050: Build with AI in Dev Tools, with a scripted provider (no network). The scripted model builds a look-ahead window plus a JS command
// on a new working copy; the answer lands in a candidate only (the copy is untouched), is checked and scanned, passes the test kit on the
// construction demo, and the diff lists the new files. A refused first answer (eval) gets one repair round. Jev, when connected, classifies the
// request first: its kind reaches the model as a hint, "not an extension request" stops before any model call, a low confidence is ignored.
// Unsafe paths, a changed key and a non-JSON answer are refused.
//   node scripts/test-plg-buildai.mjs
import * as D from '../src/plugins/devtools.js';
import { buildWithAI, parseReply, applyReply } from '../src/plugins/buildAI.js';
import { fixtureProjects, testExtension } from './solvarium-ext.mjs';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadSetup, modelSetupMiddleware } from '../modelsetup.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const projects = fixtureProjects().slice(0, 1);
const runKit = (cand) => testExtension({ manifest: cand.manifest, files: D.bytesOf(cand.files) }, { projects, strict: true });

const copy = D.newExtension({ key: 'acme.lookahead', name: 'Acme look-ahead', author: 'Acme Planning' });
const before = JSON.stringify(copy);
const LOOK = {
  manifest: { ...copy.manifest, name: 'Acme look-ahead', windows: [{ id: 'board', name: 'Look-ahead', entry: 'board/index.html', placements: [{ at: 'palette' }] }],
    commands: [{ id: 'lookahead', kind: 'js', file: 'commands/lookahead.js', placements: [{ at: 'palette' }] }] },
  files: {
    'board/app.js': "const cpm = await sol.cpm.current();\nconst soon = cpm.activities.filter(a => a.es <= 15 && a.ef > 0).sort((x, y) => x.es - y.es);\ndocument.getElementById('title').textContent = 'Next 3 weeks: ' + soon.length + ' activities';\nfor (const a of soon.slice(0, 40)) { const li = document.createElement('li'); li.textContent = a.id + ' starts day ' + a.es; document.getElementById('rows').append(li); }\n",
    'commands/lookahead.js': "const cpm = await sol.cpm.current();\nconst soon = cpm.activities.filter(a => a.es <= 15).map(a => a.id);\nreturn { window: '3 weeks', activities: soon.length, ids: soon };\n",
  },
  notes: 'A look-ahead board of the next three weeks and a command that lists the same activities.',
};
const script = (answers) => { const calls = []; return { calls, chat: async (system, messages) => { calls.push({ system, messages: messages.map(m => ({ ...m })) }); return { text: answers[Math.min(calls.length - 1, answers.length - 1)] } } }; };

// ---------- the scripted build passes the kit ----------
{
  const p = script(['Here it is:\n```json\n' + JSON.stringify(LOOK) + '\n```']);
  const r = await buildWithAI({ copy, request: 'Build a three-week look-ahead window', chat: p.chat, runKit });
  ok(r.ok && r.rounds === 1, 'the scripted look-ahead build is accepted in one round | ' + r.errors.join('; '));
  ok(r.kit && r.kit.ok && r.kit.rows.some(x => x.id === 'lookahead' && x.status === 'pass'), 'the test kit passes the built command | ' + JSON.stringify(r.kit && r.kit.rows));
  ok(r.candidate.files['commands/lookahead.js'] && r.candidate.manifest.commands.length === 1, 'the candidate holds the new command');
  ok(r.diff.some(x => x.path === 'commands/lookahead.js' && x.status === 'added') && r.diff.some(x => x.path === 'board/app.js' && x.status === 'changed'), 'the diff shows the added and changed files');
  ok(JSON.stringify(copy) === before, 'the working copy itself is never changed (diff before keep)');
  ok(p.calls[0].system.includes('## File board/index.html') && p.calls[0].system.includes('sol.cpm.current') && p.calls[0].system.includes('Answer with ONE JSON object'), 'the model gets the AI context of the whole copy and the answer contract');
  ok(r.candidate.manifest.version === copy.manifest.version, 'the version stays (only Create version moves it)');
  ok(r.notes.startsWith('A look-ahead board'), 'the notes come back');
}

// ---------- one repair round ----------
{
  const evil = { ...LOOK, files: { ...LOOK.files, 'commands/lookahead.js': 'return eval("1");\n' } };
  const p = script([JSON.stringify(evil), JSON.stringify(LOOK)]);
  const r = await buildWithAI({ copy, request: 'look-ahead', chat: p.chat, runKit });
  ok(r.ok && r.rounds === 2 && p.calls.length === 2, 'a refused answer gets one repair round');
  ok(/eval/.test(p.calls[1].messages.at(-1).content), 'the repair message names what failed');
  const p2 = script([JSON.stringify(evil)]);
  const r2 = await buildWithAI({ copy, request: 'look-ahead', chat: p2.chat, runKit });
  ok(!r2.ok && r2.rounds === 2 && r2.errors.some(e => /eval/.test(e)), 'two refused answers end refused');
  const nd = { ...LOOK, files: { ...LOOK.files, 'commands/lookahead.js': 'return { r: Math.random() };\n' } };
  const r3 = await buildWithAI({ copy, request: 'x', chat: script([JSON.stringify(nd)]).chat, runKit, rounds: 1 });
  ok(!r3.ok && r3.errors.some(e => /test kit: .*not deterministic/.test(e)), 'a command that is not deterministic fails the kit | ' + r3.errors.join('; '));
  const r4 = await buildWithAI({ copy, request: 'x', chat: async () => { throw new Error('offline'); } });
  ok(!r4.ok && /model call failed: offline/.test(r4.errors[0]), 'a failed model call is an error the planner sees');
}

// ---------- refusals ----------
ok(!parseReply('no json here').ok && parseReply('x {"files":{}} y').ok, 'parseReply: no object refused, outer braces read');
{
  const a = applyReply(copy, { manifest: { ...copy.manifest, key: 'evil.other' }, files: {}, remove: [] });
  ok(!a.ok && /changes the extension key/.test(a.errors[0]), 'a changed key is refused');
  const b = applyReply(copy, { manifest: null, files: { '../x.js': '', '/abs.js': '', 'a/./b.js': '', 'img.png': 'x', 'ok/fine.js': 'x', 'solvarium-extension.json': '{}' }, remove: [] });
  ok(b.errors.length === 5 && b.candidate.files['ok/fine.js'] === 'x' && !('../x.js' in b.candidate.files), 'unsafe, non-text and manifest paths are refused | ' + b.errors.join('; '));
  const c = applyReply(copy, { manifest: null, files: {}, remove: ['board/style.css'] });
  ok(c.ok && !('board/style.css' in c.candidate.files) && 'board/style.css' in copy.files, 'remove drops a file from the candidate only');
}

// ---------- Jev decision step ----------
{
  const p = script([JSON.stringify(LOOK)]);
  const decide = async (state, qs) => { ok(state.request === 'three-week look-ahead board' && qs.kind.type === 'choice' && 'window' in qs.kind.criteria, 'Jev gets the request and one choice question'); return { model: 'jev-1', answers: { kind: { choice: 'window', confidence: 0.92 } } }; };
  const r = await buildWithAI({ copy, request: 'three-week look-ahead board', chat: p.chat, decide, runKit });
  ok(r.ok && r.decision.kind === 'window' && r.decision.model === 'jev-1', 'the decision is kept on the result');
  ok(/Kind \(from a decision model\): window/.test(p.calls[0].messages[0].content), 'the kind reaches the model as a hint');
  const p2 = script([JSON.stringify(LOOK)]);
  const r2 = await buildWithAI({ copy, request: 'what is the weather', chat: p2.chat, decide: async () => ({ answers: { kind: { choice: 'none_of_these', confidence: 0.95 } } }) });
  ok(!r2.ok && p2.calls.length === 0 && /not a request to build/.test(r2.errors[0]), 'not an extension request stops before any model call');
  const p3 = script([JSON.stringify(LOOK)]);
  const r3 = await buildWithAI({ copy, request: 'hmm', chat: p3.chat, decide: async () => ({ answers: { kind: { choice: 'none_of_these', confidence: 0.4 } } }), runKit });
  ok(r3.ok && r3.decision.kind === null && !/Kind/.test(p3.calls[0].messages[0].content), 'a low confidence is ignored');
  const r4 = await buildWithAI({ copy, request: 'x', chat: script([JSON.stringify(LOOK)]).chat, decide: async () => { throw new Error('jev down'); }, runKit });
  ok(r4.ok && r4.decision.error === 'jev down', 'a failed decision falls through to the model');
}

// ---------- live Jev (optional): the connected 'typesafe' provider of model-setup.local.json (AIRL_MODEL_SETUP, else app/), through the
// same /api/llm/decide route the page uses; skips without a ready provider. The key never leaves modelsetup.mjs and is never printed.
{
  const file = process.env.AIRL_MODEL_SETUP || fileURLToPath(new URL('../model-setup.local.json', import.meta.url));
  const cfg = existsSync(file) ? loadSetup(file) : null, jev = cfg && cfg.providers && cfg.providers.typesafe;
  if (!jev || !jev.connected) console.log('SKIP  live Jev: no connected typesafe provider');
  else {
    const srv = createServer(modelSetupMiddleware(file, globalThis.fetch, {}));
    await new Promise(res => srv.listen(0, '127.0.0.1', res));
    try {
      const decide = async (state, questions) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/llm/decide`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'typesafe', state, questions }) }); if (!r.ok) throw new Error('decide ' + r.status); return r.json(); };
      const p = script([JSON.stringify(LOOK)]);
      const r = await buildWithAI({ copy, request: 'a three-week look-ahead board window for the site team', chat: p.chat, decide, runKit });
      console.log('live Jev: ' + JSON.stringify({ kind: r.decision && r.decision.kind, model: r.decision && r.decision.model, error: r.decision && r.decision.error }));
      ok(r.ok && r.decision && r.decision.kind === 'window', 'live Jev classifies the look-ahead request as a window');
    } finally { srv.close(); }
  }
}

console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
