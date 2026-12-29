// US-MS01 · Marine spread days per revision (vessel × active days), kept per version so the vessel standby exposure
// (LD model) can read how the spread grew or shrank between revisions of the offshore Excel schedule.
// Read-only to io/xlsxGantt.js: the vessel rows of the import (project resources + meta.asPlanned spans) are only read.
//
// Stored as the 'spread-days' record of each Projects store version (one record per version, id 1, NOT carried into new
// versions: every version keeps the spread of its own import). Record:
//   { id: 1, v: 1, label, vessels: [{ rid, vessel, activeDays, counterDays | null, spans, first, last }], totalVesselDays }
// activeDays = distinct calendar days covered by the vessel's spans (the same count the importer matches to the sheet's
// own total counter); counterDays = that counter when the sheet had one.
import { wasmForensicsSpreadUnion } from '../../engine/analysisWasmBridge.ts';

const DAY = 86400000;
const dayNo = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);

export const SPREAD_KIND = 'spread-days';

export interface SpreadVesselRow {
  rid: string;
  vessel: string;
  activeDays: number;
  counterDays: number | null;
  spans: number;
  first: string;
  last: string;
}

export interface SpreadRecord {
  id: number;
  v: number;
  label: string;
  vessels: SpreadVesselRow[];
  totalVesselDays: number;
}

export interface SpreadRevisionEntry {
  cid: string | number;
  label: string;
  cutoff: string | null;
  has: boolean;
  vessels: SpreadVesselRow[];
  totalVesselDays: number | null;
}

export interface SpreadDaysByRevisionResult {
  revisions: SpreadRevisionEntry[];
  matrix: {
    vessels: string[];
    revisions: string[];
    rows: Array<{ vessel: string; days: Array<number | null> }>;
  };
}

// project/meta as returned by readSchedule for an XLSX vessel Gantt → vessel rows (empty for any other import)
export function spreadFromImport(project: any, meta: any): SpreadVesselRow[] {
  const planned: Record<string, any> = (meta && meta.asPlanned) || {};
  const resList: any[] = (project && project.resources) || [];
  const resIdx = new Map(resList.map((r, i) => [r.id, i]));
  const sV: number[] = [], sS: number[] = [], sE: number[] = [];
  for (const p of Object.values(planned)) {
    if (!p || !p.vessel || !p.start || !p.end) continue;
    const vi = resIdx.get(p.vessel);
    if (vi == null) continue;
    sV.push(vi); sS.push(dayNo(p.start)); sE.push(dayNo(p.end));
  }
  const w = resList.length ? wasmForensicsSpreadUnion(resList.length, new Uint32Array(sV), new Int32Array(sS), new Int32Array(sE)) : null;
  if (w) {
    const out: SpreadVesselRow[] = [];
    for (let i = 0; i < resList.length; i++) {
      const spans = w[i * 4 + 1];
      if (!spans) continue;
      const r = resList[i];
      out.push({
        rid: r.id, vessel: r.name || r.id, activeDays: w[i * 4], counterDays: r.totalDays ?? null, spans,
        first: new Date(w[i * 4 + 2] * DAY).toISOString().slice(0, 10), last: new Date(w[i * 4 + 3] * DAY).toISOString().slice(0, 10),
      });
    }
    return out;
  }
  const out: SpreadVesselRow[] = [];
  for (const r of resList) {
    const spans = Object.values(planned).filter(p => p && p.vessel === r.id && p.start && p.end);
    if (!spans.length) continue;
    const days = new Set<number>();
    for (const s of spans) for (let d = dayNo(s.start); d <= dayNo(s.end); d++) days.add(d);
    const all = [...days].sort((a, b) => a - b);
    out.push({ rid: r.id, vessel: r.name || r.id, activeDays: days.size, counterDays: r.totalDays ?? null, spans: spans.length,
      first: new Date(all[0] * DAY).toISOString().slice(0, 10), last: new Date(all[all.length - 1] * DAY).toISOString().slice(0, 10) });
  }
  return out;
}

export const spreadRecord = (label: string | null | undefined, vessels: SpreadVesselRow[]): SpreadRecord => ({ id: 1, v: 1, label: label || '', vessels, totalVesselDays: vessels.reduce((s, x) => s + x.activeDays, 0) });

// Call at import, once the version exists. store = Projects store (sync record calls). → the stored record, or null when
// the import has no vessel rows (not an offshore Excel Gantt), or when the version cannot be written (read-only / full).
export function recordSpreadDays(store: any, cid: string | number, project: any, meta: any, label?: string): SpreadRecord | null {
  const vessels = spreadFromImport(project, meta);
  if (!vessels.length) return null;
  try { return store.saveRecord(cid, SPREAD_KIND, spreadRecord(label, vessels)); } catch { return null; }
}

// Spread days of each revision, oldest first. versions = the project's cutoffs ({ id, label, cutoff_date }) or bare ids.
// → { revisions: [{ cid, label, cutoff, has, vessels, totalVesselDays }]  (has = false: no spread recorded for that version),
//     matrix: { vessels: [name], revisions: [label], rows: [{ vessel, days: [n | null] }] } }  (null = no record for that version)
export function spreadDaysByRevision(store: any, versions: Array<any> | null | undefined): SpreadDaysByRevisionResult {
  const list = (versions || []).map(v => (typeof v === 'object' ? v : { id: v })).slice()
    .sort((a, b) => String(a.cutoff_date || '').localeCompare(String(b.cutoff_date || '')) || (a.ver || 0) - (b.ver || 0));
  const revs: SpreadRevisionEntry[] = list.map(v => {
    const rec: SpreadRecord | null = store.loadRecords(v.id, SPREAD_KIND).find((x: any) => x.v === 1) || null;
    return { cid: v.id, label: v.label || String(v.id), cutoff: v.cutoff_date || null, has: !!rec, vessels: rec ? rec.vessels : [], totalVesselDays: rec ? rec.totalVesselDays : null };
  });
  const names = [...new Set(revs.flatMap(r => r.vessels.map(x => x.vessel)))];
  const matrix = { vessels: names, revisions: revs.map(r => r.label), rows: names.map(n => ({ vessel: n, days: revs.map(r => { const x = r.vessels.find(y => y.vessel === n); return x ? x.activeDays : r.has ? 0 : null; }) })) };
  return { revisions: revs, matrix };
}
