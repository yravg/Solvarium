#!/usr/bin/env node
// PLG-024: the extension test kit. Runs every command of an extension on fixture projects through a mocked bridge (the real scope guard and
// host, plugins/guard.js + host.js, on a stub app; JS commands in the node stand-in of the skill sandbox worker), twice, and compares the
// hashes of the two runs: the sol call transcript, the result, the proposals and the project after. Equal hashes pass; any difference (a
// random number, the clock) or a failed command fails. Windows and engine rules need a browser or the engine point runtime: listed as not run.
//
//   node scripts/solvarium-ext.mjs test <folder | file.solx> [--json] [--strict]   exit 0 = pass, 1 = fail, 2 = usage or the package cannot be read
//
//   loadExtension(path)                      -> { ok, manifest, files, errors }   a folder (solvarium-extension.json at its root) or a .solx
//   fixtureProjects()                        -> [{ name, project }]               the construction demo and the 1km road #5 demo (when present)
//   testExtension({ manifest, files }, o)   -> { ok, rows: [{ kind, id, project, status: 'pass'|'fail'|'not run', hash, note }] }
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { readSolx } from '../src/plugins/solx.js';
import { MANIFEST_FILE, parseManifest, validateManifest } from '../src/plugins/manifest.js';
import { createHost } from '../src/plugins/host.js';
import { guardHost, resetRateLimits } from '../src/plugins/guard.js';
import { runJsCommand } from '../src/plugins/jsCommand.js';
import { spiderToProject } from '../src/io/spider.js';
import { nodeSkillWorker } from './lib-skill-worker.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROAD = path.join(HERE, '..', 'public', 'uploads', 'spider-demo', '1km_road_5.json');

export function loadExtension(p) {
  try {
    if (fs.statSync(p).isDirectory()) {
      const files = {}, walk = (d, rel) => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n), r = rel ? rel + '/' + n : n; if (fs.statSync(f).isDirectory()) walk(f, r); else if (r !== MANIFEST_FILE) files[r] = new Uint8Array(fs.readFileSync(f)); } };
      const mf = path.join(p, MANIFEST_FILE);
      if (!fs.existsSync(mf)) return { ok: false, errors: ['the folder has no ' + MANIFEST_FILE] };
      const parsed = parseManifest(fs.readFileSync(mf, 'utf8'));
      if (!parsed.ok) return { ok: false, errors: parsed.errors };
      walk(p, '');
      const v = validateManifest(parsed.manifest, { files });
      return v.ok ? { ok: true, manifest: parsed.manifest, files, errors: [] } : { ok: false, errors: v.errors };
    }
    return readSolx(new Uint8Array(fs.readFileSync(p)));
  } catch (e) { return { ok: false, errors: [String((e && e.message) || e)] }; }
}

let road; // parsed once: the file is several MB
export function fixtureProjects() {
  const out = [{ name: 'construction demo', project: E.buildConstruction() }];
  if (road === undefined) { try { road = spiderToProject(fs.readFileSync(ROAD, 'utf8')).project || null; } catch { road = null; } }
  if (road) out.push({ name: '1km road #5', project: structuredClone(road) });
  return out;
}

const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };

// The mocked app behind the bridge: the same surface the host reads (workspace/api.js makeApi over it), writes recorded, never a real screen.
function stubApp(project) {
  return {
    E, project, baseline: E.solveCPM(project), order: E.makeOrder(project, 'LST'), commits: [], replies: [], toasts: [], opened: [],
    state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toastUndo(t) { this.toasts.push(String(t)); },
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    dragTable(mode) { return E.computeDragTable(this.project, { mode }); },
    attachProposalImpact: (p) => p,
    agentReply(m) { this.replies.push(m); },
    wsOpen(id, props, mode) { this.opened.push([id, props || null, mode || null]); return { ok: true }; },
    wsFeature: () => null,
  };
}

// shortcut: timing keys of the host's own logs (cmd.script reports) are dropped by name; an extension result that uses these names loses them from the hash
const HOST_TIMES = new Set(['ms', 'elapsedMs']);
// key-sorted JSON, so the hash does not depend on property order; functions and typed arrays become plain values
const stable = (x) => JSON.stringify(x, (k, v) => (typeof v === 'function' ? '[fn]' : ArrayBuffer.isView(v) ? Array.from(v) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().filter(n => !HOST_TIMES.has(n)).map(n => [n, v[n]])) : v));
const textOf = (b) => (b == null ? null : typeof b === 'string' ? b : new TextDecoder().decode(b));

async function runOnce(ext, cmd, project, o) {
  globalThis.localStorage = memStore(); // storage.device / .user start empty on every run
  resetRateLimits(); // and so does the per-extension rate window: the second run must not meet the first run's calls
  const app = stubApp(structuredClone(project)), record = { key: ext.manifest.key, version: ext.manifest.version, enabled: true, manifest: ext.manifest, files: ext.files };
  const transcript = [], confirm = async () => true, prompt = async () => '';
  let out;
  if (cmd.kind === 'js') {
    out = await runJsCommand(app, record, cmd.id, { spawn: o.spawn, budgetMs: o.budgetMs, audit: () => {}, confirm, prompt, onCall: (msg, a) => transcript.push([msg.method, msg.args || [], a.ok ? a.data : a.error]) }).promise;
    out = { ok: out.ok, status: out.status, result: out.result, error: out.error };
  } else { // spider-script: the file through cmd.script, a dry run (PRD 6.4), behind the same guard
    const guard = guardHost(createHost(app, record, { confirm, prompt }), record, { app, by: 'planner', audit: () => {} });
    // a row-menu command (PLG-011) opens on an activity: <<ACT>> = the first activity with a duration of the fixture, as the row menu would pass it
    const row = (cmd.placements || []).some(p => p.at === 'gantt.rowMenu') ? (app.project.activities.find(x => x.dur > 0) || {}).id : null;
    const text = textOf(ext.files[cmd.file]) || '';
    const a = await guard.call({ v: 1, id: 1, method: 'cmd.script', args: [row ? text.split('<<ACT>>').join(String(row)) : text, { dryRun: true }] });
    transcript.push(['cmd.script', [cmd.file], a.ok ? a.data : a.error]);
    out = { ok: a.ok && a.data.exit < 2, status: a.ok ? 'exit ' + a.data.exit : 'error', result: a.ok ? a.data : null, error: a.ok ? (a.data.exit < 2 ? null : 'the script stopped with exit ' + a.data.exit) : a.error.code + ': ' + a.error.message };
  }
  const digest = { out, transcript, replies: app.replies, commits: app.commits, toasts: app.toasts, opened: app.opened, activities: app.project.activities, ext: app.project.ext || null };
  // proposal ids are the host's (random), not the extension's: each becomes its place in the run wherever it shows (reply, call answer, result)
  let text = stable(digest);
  app.replies.forEach((r, i) => { const id = r && r.proposal && r.proposal.id; if (id) text = text.split(JSON.stringify(id)).join('"proposal-' + (i + 1) + '"'); });
  return { out, hash: crypto.createHash('sha256').update(text).digest('hex').slice(0, 16) };
}

export async function testExtension(ext, o = {}) {
  const opts = { spawn: o.spawn || nodeSkillWorker, budgetMs: o.budgetMs || 30000 }, m = ext.manifest, rows = [];
  const projects = o.projects || fixtureProjects();
  for (const cmd of m.commands || []) {
    for (const { name, project } of projects) {
      const a = await runOnce(ext, cmd, project, opts), b = await runOnce(ext, cmd, project, opts);
      const det = a.hash === b.hash;
      const note = !a.out.ok ? 'failed: ' + (a.out.error || a.out.status) : !det ? 'not deterministic: two runs on the same project differ (' + a.hash + ' / ' + b.hash + ')' : (a.out.status || 'done');
      rows.push({ kind: 'command ' + cmd.kind, id: cmd.id, project: name, status: a.out.ok && det ? 'pass' : 'fail', hash: a.hash, note });
    }
  }
  for (const w of m.windows || []) rows.push({ kind: 'window', id: w.id, project: '', status: 'not run', hash: '', note: 'a window needs a browser (scripts/test-plg-sandbox.mjs)' });
  for (const r of m.engine || []) rows.push({ kind: 'engine rule ' + r.point, id: r.id, project: '', status: 'not run', hash: '', note: 'engine rules run in the engine point runtime' });
  // --strict: a package where nothing ran (only windows or engine rules) fails instead of passing with nothing exercised
  return { ok: rows.every(r => r.status !== 'fail') && (!o.strict || rows.some(r => r.status === 'pass')), rows };
}

async function main(argv) {
  const [verb, target] = argv, json = argv.includes('--json');
  if (verb !== 'test' || !target) { console.error('usage: node scripts/solvarium-ext.mjs test <folder | file.solx> [--json] [--strict]'); return 2; }
  const ext = loadExtension(target);
  if (!ext.ok) { console.error('cannot read ' + target + ':\n  ' + ext.errors.join('\n  ')); return 2; }
  const res = await testExtension(ext, { strict: argv.includes('--strict') });
  if (json) console.log(JSON.stringify({ key: ext.manifest.key, version: ext.manifest.version, ...res }, null, 2));
  else {
    console.log(ext.manifest.key + ' ' + ext.manifest.version);
    for (const r of res.rows) console.log('  ' + r.status.padEnd(8) + r.kind + ' ' + r.id + (r.project ? ' on ' + r.project : '') + '  ' + r.note);
    const notRun = res.rows.filter(r => r.status === 'not run').length;
    console.log((res.ok ? 'pass' : 'FAIL') + (notRun ? ' (' + notRun + ' item(s) not run' + (res.rows.length === notRun ? ': nothing was exercised, --strict fails this' : '') + ')' : ''));
  }
  return res.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then(c => process.exit(c));
