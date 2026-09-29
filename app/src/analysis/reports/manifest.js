// F37 report source block, pack manifest and the per-browser "Recent exports" list.
//
// source block (first page / first sheet of every report), schema 'report-source.v1':
//   { schema, projectCode, revision, dataDate, parity: 'Passed' | 'Failed' | 'Not run', generated (dd/mm/yyyy hh:mm), activityIds: [id] }
// manifest (manifest.json in a Build pack .zip), schema 'report-manifest.v1':
//   { schema, projectCode, revision, dataDate, parity, generated, version,
//     files: [{ report, name, ok: true } | { report, name: null, ok: false, error }] }
// recent export (localStorage 'schedmate.reports.recent', newest first, RECENT_CAP kept):
//   { report, name, projectCode, revision, parity, at (ISO), ok, error? }
import { fmtDmyHm } from './plan.js';
import { VERSION, buildReport } from './pack.js';
import { zipSync, strToU8 } from 'fflate';

export const SOURCE_SCHEMA = 'report-source.v1';
export const MANIFEST_SCHEMA = 'report-manifest.v1';
export const RECENT_KEY = 'schedmate.reports.recent';
export const RECENT_CAP = 20;

export const parityLabel = (parity) => (!parity || !parity.state || parity.state === 'not-run' || parity.state === 'idle' ? 'Not run' : parity.state === 'passed' ? 'Passed' : 'Failed');

export function sourceBlock({ projectCode, meta, parity, activityIds = [], now = Date.now() }) {
  return { schema: SOURCE_SCHEMA, projectCode: projectCode || meta.name || '', revision: meta.rev, dataDate: meta.dataDate, parity: parityLabel(parity), generated: fmtDmyHm(now), activityIds: [...new Set(activityIds)] };
}

// → error text, or null when the block is complete.
export function checkSource(b) {
  if (!b || b.schema !== SOURCE_SCHEMA) return 'not a report-source.v1 block';
  for (const k of ['projectCode', 'revision', 'dataDate', 'generated']) if (!b[k]) return `source block has no ${k}`;
  if (!['Passed', 'Failed', 'Not run'].includes(b.parity)) return 'parity must be Passed, Failed or Not run';
  if (!Array.isArray(b.activityIds)) return 'activity IDs must be a list';
  return null;
}

// Rows for a first sheet / table: [[label, value]].
export const sourceRows = (b) => [['Project', b.projectCode], ['Revision', b.revision], ['Data date', b.dataDate], ['Parity', b.parity], ['Generated', b.generated], ['Activity IDs', b.activityIds.join(' ')]];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const sourceHtml = (b) => `<table class="source" data-schema="${SOURCE_SCHEMA}">${sourceRows(b).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
export const sourceMd = (b) => sourceRows(b).map(([k, v]) => `- **${k}:** ${v}`).join('\n') + '\n';

export function manifest(block, files) {
  return { schema: MANIFEST_SCHEMA, projectCode: block.projectCode, revision: block.revision, dataDate: block.dataDate, parity: block.parity, generated: block.generated, version: VERSION,
    files: files.map(f => (f.ok === false ? { report: f.report, name: null, ok: false, error: f.error || 'failed' } : { report: f.report, name: f.name, ok: true })) };
}

// Per-browser recent exports. storage defaults to localStorage; a blocked or missing storage reads as empty.
export function recentExports(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const read = () => { try { const v = JSON.parse(storage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  return {
    list: read,
    add(e) {
      const row = { report: e.report, name: e.name || null, projectCode: e.projectCode || '', revision: e.revision || '', parity: e.parity || 'Not run', at: e.at || new Date().toISOString(), ok: e.ok !== false, ...(e.ok === false ? { error: e.error || 'failed' } : {}) };
      const next = [row, ...read()].slice(0, RECENT_CAP);
      try { storage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the export itself still downloaded */ }
      return next;
    },
    clear() { try { storage.removeItem(RECENT_KEY); } catch { /* ignore */ } return []; },
  };
}

// Build pack: each ticked report as its own file plus manifest.json in one .zip. A report that fails is left out of
// the zip and named in the manifest with its reason; the zip is produced whatever fails. x = buildReport inputs.
// → { name, data (Uint8Array), manifest, failed: [report] }
export function buildPack(keys, x) {
  const results = keys.map(k => { try { return buildReport(k, x); } catch (e) { return { report: k, ok: false, error: e.message || 'failed' }; } });
  const block = x.block([]);
  const man = manifest(block, results);
  const files = { 'manifest.json': strToU8(JSON.stringify(man, null, 2)) };
  for (const r of results) if (r.ok) files[r.name] = typeof r.data === 'string' ? strToU8(r.data) : r.data;
  return { name: x.base + '-pack.zip', data: zipSync(files), manifest: man, failed: results.filter(r => !r.ok).map(r => r.report) };
}
