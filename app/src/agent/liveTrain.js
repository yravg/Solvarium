// Live-train versioning for the deterministic agent pipeline.
// Schedule edits still go through propose → Accept; this module versions
// agent.js (and supporting files) when a learned pack is applied.
// Default auto-apply is OFF (localStorage + manifest): a learned change waits for a human unless the owner turns it on (train-apply --auto-apply true).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STORAGE_KEYS } from '../ids.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AGENT_DIR = __dirname;
export const VERSIONS_DIR = path.join(__dirname, 'versions');
export const APP_ROOT = path.resolve(__dirname, '../..');
const LS_KEY = STORAGE_KEYS.liveTrainAutoApply;

export const DEFAULT_TRACKED = [
  'src/agent/agent.js',
  'src/agent/dcma.js',
  'src/agent/liveTrain.js',
  'src/agent/trainMeta.js',
  'src/agent/wording.js',
  'src/agent/projectSummary.js',
  'src/agent/samples/modesSample.js',
  'src/agent/samples/modes-sample.json',
  'src/agent/training/CAPABILITIES.md',
  'src/agent/training/LEARNED_v1.0001.md',
  'src/agent/training/LEARNED_v1.0002.md',
  'src/agent/training/LEARNED_v1.0005.md',
  'src/agent/training/LEARNED_v1.0007.md',
  'src/agent/training/LEARNED_v1.0008.md',
  'src/agent/training/patterns/HERO_BANNER_v1.0002.md',
  'src/agent/training/patterns/WORDING.md',
  'src/agent/training/patterns/DIAGNOSE.md',
  'src/agent/training/patterns/BULK_EDIT.md',
  'src/agent/training/patterns/TIA.md',
  'src/agent/training/patterns/ASSURANCE.md',
  'src/agent/training/patterns/STRUCTURAL_BULK.md',
  'src/agent/training/patterns/REPORTING.md',
  'src/views/AgentTab.jsx',
  'src/views/GanttTab.jsx',
  'src/views/Header.jsx',
  'src/App.jsx',
];

function manifestPath() { return path.join(VERSIONS_DIR, 'manifest.json'); }

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch { return fallback; }
}

function writeJson(p, obj) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

export function getAutoApply() {
  if (typeof localStorage !== 'undefined') {
    const v = localStorage.getItem(LS_KEY);
    if (v === '0' || v === 'false') return false;
    if (v === '1' || v === 'true') return true;
  }
  const m = getManifest();
  return m.autoApply === true;
}

export function setAutoApply(on) {
  const val = !!on;
  if (typeof localStorage !== 'undefined') localStorage.setItem(LS_KEY, val ? 'true' : 'false');
  const m = getManifest();
  m.autoApply = val;
  writeJson(manifestPath(), m);
  return val;
}

export function getManifest() {
  ensureDir(VERSIONS_DIR);
  const m = readJson(manifestPath(), null);
  if (m && m.current) return { autoApply: true, versions: [], ...m };
  const fresh = { current: 'v1.0000', autoApply: true, versions: [] };
  writeJson(manifestPath(), fresh);
  return fresh;
}

export function currentVersion() { return getManifest().current; }

export function listVersions() { return getManifest().versions || []; }

export function readLog(id) {
  return readJson(path.join(VERSIONS_DIR, id, 'log.json'), null);
}

export function nextVersionId(cur) {
  const m = String(cur || 'v1.0000').match(/^v(\d+)\.(\d+)$/i);
  if (!m) return 'v1.0001';
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10) + 1;
  return `v${major}.${String(minor).padStart(4, '0')}`;
}

function copyFileRel(rel, destRoot) {
  const src = path.join(APP_ROOT, rel);
  if (!fs.existsSync(src)) return false;
  const dest = path.join(destRoot, rel);
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
  return true;
}

export function snapshotFiles(filePaths, meta = {}) {
  ensureDir(VERSIONS_DIR);
  const m = getManifest();
  const id = nextVersionId(m.current);
  const snapRoot = path.join(VERSIONS_DIR, id, 'snapshot');
  ensureDir(snapRoot);
  const files = [];
  for (const rel of filePaths) {
    if (copyFileRel(rel, snapRoot)) files.push(rel);
  }
  const log = {
    id,
    ts: new Date().toISOString(),
    summary: meta.summary || '',
    source: meta.source || 'manual',
    learnedFrom: meta.learnedFrom || [],
    files,
    verification: meta.verification || null,
    prev: m.current,
    autoApplied: meta.autoApplied !== false && getAutoApply(),
  };
  writeJson(path.join(VERSIONS_DIR, id, 'log.json'), log);
  m.current = id;
  m.autoApply = getAutoApply();
  m.versions = [...(m.versions || []).filter(v => v.id !== id), {
    id, ts: log.ts, summary: log.summary, source: log.source, prev: log.prev,
  }];
  writeJson(manifestPath(), m);
  return { id, log, manifest: m };
}

export function rollback(id) {
  const snapRoot = path.join(VERSIONS_DIR, id, 'snapshot');
  if (!fs.existsSync(snapRoot)) throw new Error('No snapshot for ' + id);
  const restored = [];
  const walk = (dir, base = '') => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.join(base, ent.name).replace(/\\/g, '/');
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, rel);
      else {
        const dest = path.join(APP_ROOT, rel);
        ensureDir(path.dirname(dest));
        fs.copyFileSync(full, dest);
        restored.push(rel);
      }
    }
  };
  walk(snapRoot);
  const m = getManifest();
  const prev = m.current;
  m.current = id;
  writeJson(manifestPath(), m);
  const note = {
    id: nextVersionId(m.current) + '-rollback-note',
    ts: new Date().toISOString(),
    summary: `Rolled back live tree to ${id} (from ${prev})`,
    source: 'rollback',
    learnedFrom: [],
    files: restored,
    verification: null,
    prev,
    autoApplied: true,
    rollbackTo: id,
  };
  return { restored, manifest: m, note };
}

export function proposeAndMaybeApply(opts) {
  const files = opts.files || DEFAULT_TRACKED.filter(f => fs.existsSync(path.join(APP_ROOT, f)));
  if (!getAutoApply()) {
    const m = getManifest();
    const id = nextVersionId(m.current);
    const proposalDir = path.join(VERSIONS_DIR, id);
    ensureDir(proposalDir);
    const proposal = {
      id, status: 'pending', ts: new Date().toISOString(),
      summary: opts.summary || '', source: opts.source || '',
      learnedFrom: opts.learnedFrom || [], files,
    };
    writeJson(path.join(proposalDir, 'proposal.json'), proposal);
    return { applied: false, id, proposal };
  }
  const result = snapshotFiles(files, {
    summary: opts.summary,
    source: opts.source,
    learnedFrom: opts.learnedFrom,
    verification: opts.verification,
    autoApplied: true,
  });
  return { applied: true, id: result.id, log: result.log };
}

export function browserStatus() {
  // Safe for UI: no fs. Reads only localStorage + optional injected version label.
  const autoApply = typeof localStorage !== 'undefined'
    ? (localStorage.getItem(LS_KEY) === 'true' || localStorage.getItem(LS_KEY) === '1')
    : false;
  return { autoApply, lsKey: LS_KEY };
}
