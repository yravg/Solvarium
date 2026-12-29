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
import { escapeHtml as esc } from '../../util/html.ts'; // QA-08: the shared escaper

export type ParityText = 'Passed' | 'Failed' | 'Not run';

export interface ReportSourceBlock {
  schema: typeof SOURCE_SCHEMA;
  projectCode: string;
  revision: string;
  dataDate: string;
  parity: ParityText;
  generated: string;
  activityIds: string[];
}

export interface ManifestFileEntry {
  report: string;
  name: string | null;
  ok: boolean;
  error?: string;
}

export interface ReportManifest {
  schema: typeof MANIFEST_SCHEMA;
  projectCode: string;
  revision: string;
  dataDate: string;
  parity: ParityText;
  generated: string;
  version: string;
  files: ManifestFileEntry[];
}

export interface RecentExportEntry {
  report: string;
  name?: string;
  projectCode: string;
  revision: string;
  parity: string;
  at: string;
  ok: boolean;
  error?: string;
}

export interface BuildPackInput {
  base?: string;
  block?: (ids: string[]) => ReportSourceBlock;
  [k: string]: unknown;
}

export interface BuildPackResult {
  name: string;
  data: Uint8Array<ArrayBuffer>;
  manifest: ReportManifest;
  failed: string[];
}

export const SOURCE_SCHEMA = 'report-source.v1' as const;
export const MANIFEST_SCHEMA = 'report-manifest.v1' as const;
export const RECENT_KEY = 'schedmate.reports.recent';
export const RECENT_CAP = 20;

export const parityLabel = (parity: { state?: string } | null | undefined): ParityText =>
  (!parity || !parity.state || parity.state === 'not-run' || parity.state === 'idle' ? 'Not run' : parity.state === 'passed' ? 'Passed' : 'Failed');

export function sourceBlock({
  projectCode,
  meta,
  parity,
  activityIds = [],
  now = Date.now(),
}: {
  projectCode?: string;
  meta?: { name?: string; rev?: string; dataDate?: string } | null;
  parity?: { state?: string } | null;
  activityIds?: string[];
  now?: number;
}): ReportSourceBlock {
  const m = meta || {};
  return {
    schema: SOURCE_SCHEMA,
    projectCode: projectCode || m.name || '',
    revision: m.rev || '',
    dataDate: m.dataDate || '',
    parity: parityLabel(parity),
    generated: fmtDmyHm(now) as string,
    activityIds: [...new Set(activityIds)],
  };
}

// → error text, or null when the block is complete.
export function checkSource(b: Partial<ReportSourceBlock> | null | undefined): string | null {
  if (!b || b.schema !== SOURCE_SCHEMA) return 'not a report-source.v1 block';
  for (const k of ['projectCode', 'revision', 'dataDate', 'generated'] as const) if (!b[k]) return `source block has no ${k}`;
  if (!b.parity || !['Passed', 'Failed', 'Not run'].includes(b.parity)) return 'parity must be Passed, Failed or Not run';
  if (!Array.isArray(b.activityIds)) return 'activity IDs must be a list';
  return null;
}

// Rows for a first sheet / table: [[label, value]].
export const sourceRows = (b: ReportSourceBlock): Array<[string, string]> => [
  ['Project', b.projectCode], ['Revision', b.revision], ['Data date', b.dataDate], ['Parity', b.parity], ['Generated', b.generated], ['Activity IDs', b.activityIds.join(' ')],
];
export const sourceHtml = (b: ReportSourceBlock): string =>
  `<table class="source" data-schema="${SOURCE_SCHEMA}">${sourceRows(b).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
export const sourceMd = (b: ReportSourceBlock): string => sourceRows(b).map(([k, v]) => `- **${k}:** ${v}`).join('\n') + '\n';

export function manifest(
  block: ReportSourceBlock,
  files: Array<{ report: string; name?: string | null; ok?: boolean; error?: string }>,
): ReportManifest {
  return {
    schema: MANIFEST_SCHEMA, projectCode: block.projectCode, revision: block.revision, dataDate: block.dataDate, parity: block.parity, generated: block.generated, version: VERSION,
    files: files.map((f) => (f.ok === false ? { report: f.report, name: null, ok: false, error: f.error || 'failed' } : { report: f.report, name: f.name ?? null, ok: true })),
  };
}

// Per-browser recent exports. storage defaults to localStorage; a blocked or missing storage reads as empty.
export function recentExports(storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
  const read = (): RecentExportEntry[] => { try { const v = JSON.parse(storage!.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  return {
    list: read,
    add(e: Partial<RecentExportEntry> & { report: string }): RecentExportEntry[] {
      const row: RecentExportEntry = {
        report: e.report, name: (e.name || null) as unknown as string | undefined, projectCode: e.projectCode || '', revision: e.revision || '', parity: e.parity || 'Not run',
        at: e.at || new Date().toISOString(), ok: e.ok !== false, ...(e.ok === false ? { error: e.error || 'failed' } : {}),
      };
      const next = [row, ...read()].slice(0, RECENT_CAP);
      try { storage!.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the export itself still downloaded */ }
      return next;
    },
    clear(): RecentExportEntry[] { try { storage!.removeItem(RECENT_KEY); } catch { /* ignore */ } return []; },
  };
}

// Build pack: each ticked report as its own file plus manifest.json in one .zip. A report that fails is left out of
// the zip and named in the manifest with its reason; the zip is produced whatever fails. x = buildReport inputs.
// → { name, data (Uint8Array), manifest, failed: [report] }
export function buildPack(keys: string[], x: BuildPackInput): BuildPackResult {
  const results = keys.map((k) => {
    try { return buildReport(k, x) as { report: string; ok: boolean; name?: string; data?: string | Uint8Array; error?: string }; }
    catch (e) { return { report: k, ok: false, error: (e as Error).message || 'failed' }; }
  });
  const block = x.block!([]);
  const man = manifest(block, results);
  const files: Record<string, Uint8Array> = { 'manifest.json': strToU8(JSON.stringify(man, null, 2)) };
  for (const r of results) if (r.ok && r.name && r.data != null) files[r.name] = typeof r.data === 'string' ? strToU8(r.data) : r.data;
  return { name: (x.base || '') + '-pack.zip', data: zipSync(files) as Uint8Array<ArrayBuffer>, manifest: man, failed: results.filter((r) => !r.ok).map((r) => r.report) };
}
