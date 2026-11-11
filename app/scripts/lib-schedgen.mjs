// SchedGen on Node (scripts and the bridge): the corpus on disk, the committed and the local model files, training and the holdout gate.
// The local model (app/schedgen.local/, gitignored; SCHEDGEN_LOCAL_DIR moves it) is trained on client files and NEVER committed: source ids are
// hashes of the file contents, no file name, project name or code is written or printed (CLAUDE.md client data policy).
//
//   repoSources()                    committed corpus: Spider samples (.sprj, versions + opt / pes / exp siblings), the 1 km road Spider JSON exports,
//                                    the P6 demo XER projects, the agent's industry packs, the industry-demos specs when that module exists
//   localSources(dirs)               client files under AIRL_P6_DIR, AIRL_SPIDER_DIR, SCHEDGEN_LOCAL_DIRS (comma separated), plus the features of the
//                                    projects solv.gen.learn added (app/schedgen.local/corpus/)
//   runTraining({ local, apply, init }) -> { local, sources, holdout, gate, applied }  refit + gate (lib-holdout.mjs gate()); writes only when apply and the gate passes
//   train(sources, { seed, base })  -> { lib, held: [{ id, f }], counts }  train split into lib; holdout features read with lib's classifier
//   committedLibrary() / localLibrary() / runtimeLibrary()   the model files; runtime = committed + local
//   writeModel(lib) / writeLocal(lib) / readBaselineFile(file) / writeBaselineFile(file, pass)
//   ingestStaged(input, cls)         the bridge's solv.gen.learn: one project into the local corpus (features file + local library), returns its id;
//                                    cls = the runtime library's classifier (labels the work types)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readAny, packProject, PACK_INDUSTRY, groupKey } from '../src/schedgen/learn/ingest.js';
import { extractFeatures } from '../src/schedgen/learn/features.js';
import { createLibrary, addFeatures, mergeLibraries } from '../src/schedgen/learn/library.js';
import { isHoldoutSource } from '../src/schedgen/eval/holdout.js';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.js';
import { holdoutRows } from '../src/schedgen/eval/holdout.js';
import { gate } from './lib-holdout.mjs';

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MODEL_FILE = path.join(APP, 'src', 'schedgen', 'model', 'library.js');
export const BASELINE_FILE = path.join(APP, 'src', 'schedgen', 'model', 'holdout-baseline.json');
export const localDir = () => process.env.SCHEDGEN_LOCAL_DIR || path.join(APP, 'schedgen.local');
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
const FILES = /\.(sprj|json|xer|xml|xlsx|csv)$/i;

function groupFiles(dir, files, idOf) {
  const groups = new Map();
  for (const f of files) {
    const g = groupKey(f);
    if (g.scenario === 'cpm') continue; // the CPM twin of a resource-levelled file: the same plan
    const k = g.base + (/\.json$/i.test(f) ? '#json' : '');
    (groups.get(k) || groups.set(k, []).get(k)).push({ f, ...g });
  }
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, list]) => {
    const plain = list.filter(x => !x.scenario).sort((a, b) => a.version - b.version), main = plain[0] || list[0];
    return {
      id: idOf(k, path.join(dir, main.f)), kind: 'files', count: list.length,
      load() {
        const read = (x) => readAny(new Uint8Array(fs.readFileSync(path.join(dir, x.f))), x.f);
        const m = read(main), sib = (s) => { const x = list.find(y => y.scenario === s && y.version === main.version) || list.find(y => y.scenario === s); return x ? read(x).project : null; };
        return { project: m.project, spider: m.spider, siblings: { opt: sib('opt'), pes: sib('pes'), exp: sib('exp') }, versions: plain.slice(1).map(x => read(x).project) };
      },
    };
  });
}
const listDir = (d) => { try { return fs.readdirSync(d).filter(f => FILES.test(f) && fs.statSync(path.join(d, f)).isFile()).sort(); } catch { return []; } };

export function repoSources() {
  const up = path.join(APP, 'public', 'uploads'), out = [];
  const sp = path.join(up, 'demo-files', 'spider');
  out.push(...groupFiles(sp, listDir(sp), (k) => 'spider:' + k));
  const sj = path.join(up, 'spider-demo');
  out.push(...groupFiles(sj, listDir(sj), (k) => 'spiderjson:' + k));
  for (const sub of ['p6-24.12', 'p6-25.12']) { const d = path.join(up, 'demo-files', sub); for (const f of listDir(d)) out.push({ id: 'p6:' + sub + ':' + f.replace(/\.xer$/i, ''), kind: 'xer', load: () => readAny(new Uint8Array(fs.readFileSync(path.join(d, f))), f) }); }
  for (const pk of INDUSTRY_PACKS) { const p = packProject(pk); if (p) out.push({ id: 'pack:' + pk.id, kind: 'pack', industry: PACK_INDUSTRY[pk.id], load: () => ({ project: p }) }); }
  return out;
}
/** industry-demos (app/src/demos/industry): its specs join the corpus once that module is merged; until then nothing is added. */
export async function demoSources() {
  const f = path.join(APP, 'src', 'demos', 'industry', 'index.js');
  if (!fs.existsSync(f)) return [];
  try {
    const m = await import(pathToFileURL(f).href), specs = m.SPECS || m.INDUSTRY_SPECS || m.specs || [];
    if (typeof m.buildIndustryProject !== 'function') return [];
    return (Array.isArray(specs) ? specs : Object.values(specs)).map((s, i) => ({ id: 'demo:' + (s.id || s.industry || i), kind: 'demo', load: () => { const r = m.buildIndustryProject(s, { seed: 1 }); return { project: r.project || r, spider: r.spider || null }; } }));
  } catch { return []; }
}

export function localSources(dirs = [process.env.AIRL_P6_DIR, process.env.AIRL_SPIDER_DIR, ...String(process.env.SCHEDGEN_LOCAL_DIRS || '').split(/[,;]/)].filter(Boolean)) {
  const out = [];
  for (const d of [...new Set(dirs)]) {
    const files = listDir(d);
    out.push(...groupFiles(d, files, (k, file) => 'L' + sha(fs.readFileSync(file))));
  }
  const corpus = path.join(localDir(), 'corpus'); // projects added through the bridge (solv.gen.learn): features only
  for (const f of listDir(corpus).filter(x => /\.json$/.test(x))) { try { out.push({ id: f.replace(/\.json$/, ''), kind: 'features', features: JSON.parse(fs.readFileSync(path.join(corpus, f), 'utf8')) }); } catch { /* a broken file is skipped */ } }
  return out;
}

export function train(sources, { seed = true, base = null } = {}) {
  const lib = createLibrary({ seed }), heldSrc = [], counts = { train: 0, holdout: 0, failed: 0 };
  for (const s of sources) {
    if (isHoldoutSource(s.id)) { heldSrc.push(s); continue; }
    let f; try { f = s.features || extractFeatures({ ...s.load(), industry: s.industry || null, cls: (base ? mergeLibraries(base, lib) : lib).cls }); } catch { counts.failed++; continue; }
    addFeatures(lib, f, s.id);
    counts.train++;
  }
  const full = base ? mergeLibraries(base, lib) : lib, held = [];
  for (const s of heldSrc) { let f; try { f = s.features || extractFeatures({ ...s.load(), industry: s.industry || null, cls: full.cls }); } catch { counts.failed++; continue; } held.push({ id: s.id, f }); counts.holdout++; }
  return { lib, held, counts };
}

export const committedLibrary = async () => (await import(pathToFileURL(MODEL_FILE).href + '?t=' + fs.statSync(MODEL_FILE).mtimeMs)).default;
export function localLibrary() { try { return JSON.parse(fs.readFileSync(path.join(localDir(), 'library.json'), 'utf8')); } catch { return null; } }
export async function runtimeLibrary() { const c = await committedLibrary(), l = localLibrary(); return l ? mergeLibraries(c, l) : c; }

export function writeModel(lib) {
  fs.mkdirSync(path.dirname(MODEL_FILE), { recursive: true });
  fs.writeFileSync(MODEL_FILE, '// SchedGen committed pattern library: generated by scripts/schedgen-train.mjs from the repo corpus only (Spider samples, P6 demo projects, industry packs).\n// Do not edit by hand. No client data: client files train the local model (app/schedgen.local/, gitignored).\nexport default ' + JSON.stringify(lib) + ';\n');
}
export function writeLocal(lib) { fs.mkdirSync(localDir(), { recursive: true }); fs.writeFileSync(path.join(localDir(), 'library.json'), JSON.stringify(lib)); }
export function readBaselineFile(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')).pass || null; } catch { return null; } }
export function writeBaselineFile(file, pass) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ note: 'SchedGen holdout cases the applied model passes (ids are hashes or public sample names)', pass: [...pass].sort() }, null, 1) + '\n'); }

/** One staged project into the local corpus: its features are kept (corpus/<id>.json, no names) and added to the local library. */
export function ingestStaged(input, cls) {
  const text = JSON.stringify(input.project.activities.map(a => [a.id, a.name, a.dur, a.preds]));
  const id = 'L' + sha(text), dir = path.join(localDir(), 'corpus');
  const base = localLibrary() || createLibrary({ seed: false });
  if (base.sources.some(s => s.id === id)) return { id, added: false, sources: base.sources.length };
  const f = extractFeatures({ ...input, cls });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ ...f, names: [] }));
  writeLocal(addFeatures(base, f, id));
  return { id, added: true, sources: base.sources.length + 1, industry: f.industry, activities: f.net.n };
}

export async function runTraining({ local = false, apply = false, init = false } = {}) {
  let lib, held, counts, baseFile, write, full;
  if (!local) {
    ({ lib, held, counts } = train([...repoSources(), ...(await demoSources())]));
    full = lib; baseFile = BASELINE_FILE; write = () => writeModel(lib);
  } else {
    const committed = await committedLibrary(), src = localSources();
    if (!src.length) return { local, sources: { train: 0, holdout: 0, failed: 0 }, holdout: { cases: 0, pass: 0 }, gate: { ok: false, lost: 0, gained: 0, error: 'no local corpus: set AIRL_P6_DIR, AIRL_SPIDER_DIR or SCHEDGEN_LOCAL_DIRS, or add projects with solv.gen.learn' }, applied: false };
    ({ lib, held, counts } = train(src, { seed: false, base: committed }));
    full = mergeLibraries(committed, lib); baseFile = path.join(localDir(), 'holdout-baseline.json'); write = () => writeLocal(lib);
  }
  const rows = holdoutRows(full, held), baseline = readBaselineFile(baseFile);
  const verdict = baseline ? gate(baseline, rows) : { ok: false, lost: [], gained: [], error: 'no baseline yet (first build: --init --apply)' };
  const out = { local, sources: counts, holdout: { cases: rows.length, pass: rows.filter(r => r.pass).length }, gate: { ok: verdict.ok, lost: verdict.lost.length, gained: verdict.gained.length, error: verdict.error || '' }, applied: false };
  if (apply && (verdict.ok || init)) { write(); writeBaselineFile(baseFile, rows.filter(r => r.pass).map(r => r.q)); out.applied = true; out.wrote = local ? 'app/schedgen.local/ (gitignored)' : 'app/src/schedgen/model/library.js'; }
  return out;
}
