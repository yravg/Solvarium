// Skill Lab and Quality pages render (chat shell CH15-CH17, CH22-CH24): every exported page renders on a stub api (offline, no app) and on a
// lab document with a skill, its draft, golden cases and eval runs; the drawn sections are there, every string key resolves in English and
// Indonesian, nothing throws. Server render through esbuild (no browser, no server), as test-analysis-cuteditor does. Interactions are
// covered by the logic suites (test-skilllab, test-quality-pages). Run: node scripts/test-skilllab-ui.mjs
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fail = 0, pass = 0;
const ok = (c, m, got) => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${!c && got !== undefined ? '  → ' + String(got).slice(0, 400) : ''}`); };
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../.tmp-skilllab-ui-'));
const p = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export * as Lab from ${p('../src/views/skilllab/index.js')};
export * as Q from ${p('../src/views/quality/index.js')};
export { tr, setLocale, TABLES } from ${p('../src/i18n/index.js')};
export * as SL from ${p('../src/agent/skillLab.js')};
export { runSkillEval } from ${p('../src/agent/skillEval.js')};
export { buildConstruction } from ${p('../src/engine/engine.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const raw = { name: 'raw', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
  b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: 'export default ' + JSON.stringify(readFileSync(a.path, 'utf8')), loader: 'js' }));
} };
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*'], plugins: [raw], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });

const missing = new Set();
const api = { t: (k, v) => { const s = M.tr(k, v); if (s === k) missing.add(k); return s; }, project: () => null, role: () => 'planner' };
const html = (el) => { try { return M.renderToString(el).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; } };
const has = (h, ids) => ids.every(id => h.includes('data-testid="' + id + '"'));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

console.log('— offline, empty browser —');
globalThis.localStorage = mem();
{
  const h = html(M.createElement(M.Lab.SkillLabPage, { api }));
  ok(!h.startsWith('THROW') && has(h, ['skilllab-page', 'skilllab-list', 'skilllab-gates', 'skilllab-new']), 'Skill Lab list renders', h.slice(0, 300));
  ok((h.match(/data-testid="skilllab-open-/g) || []).length === 14 && h.includes('Delay impact') && h.includes('Needs eval'), '14 built-in skills, Needs eval with no golden cases');
  ok(h.includes('14 of 14 shown') && h.includes('Schedule builder'), 'count line and the five agent-wide sets');
  const tr = html(M.createElement(M.Lab.SkillLabPage, { api, tab: 'training' }));
  ok(has(tr, ['skilllab-training', 'skilllab-train', 'skilllab-use-chats']) && tr.includes('Manual only'), 'Training tab: plan, consent switch, manual only');
  const me = html(M.createElement(M.Lab.SkillLabPage, { api, tab: 'memory' }));
  ok(has(me, ['skilllab-memory', 'skilllab-scopes', 'skilllab-learned', 'skilllab-prune']), 'Memory tab: scopes, learned memory, retention');
  const b = html(M.createElement(M.Q.BenchmarkPage, { api }));
  ok(!b.startsWith('THROW') && has(b, ['quality-bench', 'bench-run', 'bench-sets', 'bench-models', 'bench-estimate']), 'Benchmark renders', b.slice(0, 300));
  ok(b.includes('214') && b.includes('70') && b.includes('no model call · free') && b.includes('No run stored yet'), 'numbers from ratchet.json; rules estimate is free; no stored run');
  ok(/<svg viewBox="0 0 760 168"/.test(b) && !/NSGA|DFPA/i.test(b), 'trend chart drawn from results.tsv');
  const s = html(M.createElement(M.Q.SolversPage, { api }));
  ok(!s.startsWith('THROW') && has(s, ['quality-solvers', 'solvers-list', 'solvers-bench', 'solver-cpm', 'solver-opt', 'solver-gen']), 'Solvers renders', s.slice(0, 300));
  ok(s.includes('145') && s.includes('480') && !/NSGA|DFPA/i.test(s), 'Spider parity and PSPLIB numbers from bench files; no dropped engine named');
  const so = html(M.createElement(M.Q.SolversPage, { api, solver: 'opt' }));
  ok(has(so, ['solvers-settings', 'solvers-algorithms']) && so.includes('GA·DJ') && so.includes('q:optimize') && so.includes('T2') && so.includes('LST') && !/NSGA|DFPA/i.test(so), 'SolvaOpt detail: settings with defaults, tools with tiers, SA and GA·DJ only');
  const r = html(M.createElement(M.Q.ReadinessPage, { api }));
  ok(!r.startsWith('THROW') && has(r, ['quality-ready', 'ready-score', 'ready-tiles', 'ready-group-chat', 'ready-group-more', 'ready-group-optional', 'ready-providers', 'ready-check-rule', 'ready-check-solvers']), 'Readiness renders', r.slice(0, 300));
  ok(r.includes('Checking') && r.includes('Rule parser') && r.includes('Needs you'), 'checks not run yet show Checking; no model needs you');
}

console.log('— a skill with a draft, cases and runs —');
{
  const P = M.buildConstruction();
  let d = M.SL.newFromPreset(M.SL.emptyDoc(), 'delay', {}, 1).doc;
  d = M.SL.addCase(d, 'sk1', { name: 'Superstructure', vars: { wbs: 'Superstructure' }, expect: { route: 'edit', kind: 'delay_start', value: 10, ids: ['A14', 'A15', 'A16', 'A17'] } }, 2).doc;
  d = M.SL.recordEval(d, 'sk1', await M.runSkillEval(M.SL.getSkill(d, 'sk1'), 1, P, { at: 3 }));
  d = M.SL.promote(d, 'sk1', { ok: true });
  d = M.SL.saveDraft(d, 'sk1', { prompt: 'Delay {wbs} by 5 days', steps: [{ title: 'Find', detail: 'x', mode: 'read' }] }, 4);
  d = M.SL.recordEval(d, 'sk1', await M.runSkillEval(M.SL.getSkill(d, 'sk1'), 2, P, { at: 5 }));
  globalThis.localStorage = mem(); globalThis.localStorage.setItem(M.SL.STORE_KEY, JSON.stringify(d));
  const l = html(M.createElement(M.Lab.SkillLabPage, { api }));
  ok(l.includes('15 of 15 shown') && l.includes('v2 draft') && l.includes('Draft') && l.includes('100%'), 'list: custom skill, draft v2, Production pass rate', l.match(/Delay impact.{0,600}/g));
  const tabs = { edit: ['skilllab-editor', 'skilllab-prompt', 'skilllab-tools', 'skilllab-try'], eval: ['skilllab-eval-result', 'skilllab-case-table', 'skilllab-golden'], trace: ['skilllab-trace-run'], changes: ['skilllab-changes'], promote: ['skilllab-jev', 'skilllab-gate', 'skilllab-promote'] };
  for (const [tab, ids] of Object.entries(tabs)) {
    const h = html(M.createElement(M.Lab.SkillEditor, { api, skillId: 'sk1', tab }));
    ok(!h.startsWith('THROW') && has(h, ids), 'editor tab ' + tab, h.slice(0, 300));
    if (tab === 'edit') ok(h.includes('Commit to the schedule (not allowed)') && h.includes('aria-checked="true"') && h.includes('Delay {wbs} by 5 days'), 'edit: commit shown not allowed, proposal switch locked on, draft prompt');
    if (tab === 'eval') ok(h.includes('0%<s>from 100%') && h.includes('-100 pts') && h.includes('1 new miss'), 'eval: one case, v1 pass to v2 miss: 100 % to 0 %, one new miss');
    if (tab === 'changes') ok(h.includes('Step 1') && h.includes('Delay {wbs} by 5 days'), 'changes: prompt and the new step');
    if (tab === 'promote') ok(h.includes('Not below Production') && h.includes('aria-disabled') === false && /data-testid="skilllab-promote"[^>]*disabled|disabled=""[^>]*data-testid="skilllab-promote"/.test(h) && h.includes('Only an admin can change this.'), 'promote: gate shown, Promote disabled (below Production), share text admin only');
  }
}

console.log('— strings —');
ok(missing.size === 0, 'every rendered string key resolves in English', [...missing].join(', '));
{
  const en = Object.keys(M.TABLES.en).filter(k => /^ws\.(skilllab|quality)\./.test(k));
  const lab = (await import(pathToFileURL(join(here, '../src/i18n/ws/skilllab.json')).href, { with: { type: 'json' } })).default, q = (await import(pathToFileURL(join(here, '../src/i18n/ws/quality.json')).href, { with: { type: 'json' } })).default;
  const idOk = [lab, q].every(t => Object.keys(t.en).every(k => typeof t.id[k] === 'string' && t.id[k].trim()));
  const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  const slotOk = [lab, q].every(t => Object.keys(t.en).every(k => slots(t.en[k]) === slots(t.id[k])));
  ok(en.length > 600 && idOk && slotOk, 'English and Indonesian rows for every key, same {slots}', en.length);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
