#!/usr/bin/env node
// PLG-024: the extension test kit. Runs every command of an extension on fixture projects through a mocked bridge (the real scope guard and
// host, plugins/guard.js + host.js, on a stub app; JS commands in the node stand-in of the skill sandbox worker), twice, and compares the
// hashes of the two runs: the sol call transcript, the result, the proposals and the project after. Equal hashes pass; any difference (a
// random number, the clock) or a failed command fails. Calendars and check sets the pack ships are installed and run on the fixtures the same
// way (src/plugins/testKit.js runData). Windows and engine rules need a browser or the engine point runtime: listed as not run.
//
//   node scripts/solvarium-ext.mjs test <folder | file.solx> [--json] [--strict]   exit 0 = pass, 1 = fail, 2 = usage or the package cannot be read
//
//   loadExtension(path)                      -> { ok, manifest, files, errors }   a folder (solvarium-extension.json at its root) or a .solx
//   fixtureProjects()                        -> [{ name, project }]               the construction demo and the 1km road #5 demo (when present)
//   testExtension({ manifest, files }, o)   -> { ok, rows: [{ kind, id, project, status: 'pass'|'fail'|'not run', hash, note }] }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { readSolx } from '../src/plugins/solx.js';
import { MANIFEST_FILE, parseManifest, validateManifest } from '../src/plugins/manifest.js';
import { testExtension as kitTest } from '../src/plugins/testKit.js';
import { spiderToProject } from '../src/io/spider.js';
import { nodeSkillWorker } from './lib-skill-worker.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROAD = path.join(HERE, '..', 'public', 'uploads', 'solvarium-demo', 'corridor_5.json');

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

/** the kit core is src/plugins/testKit.js (Dev Tools runs the same one); here: the node skill worker, the fixture projects and an in-memory localStorage */
export async function testExtension(ext, o = {}) {
  if (typeof globalThis.localStorage === 'undefined') globalThis.localStorage = memStore();
  return kitTest(ext, { E, spawn: o.spawn || nodeSkillWorker, budgetMs: o.budgetMs, strict: o.strict, projects: o.projects || fixtureProjects() });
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
