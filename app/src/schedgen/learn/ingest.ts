// SchedGen ingest: any schedule the app reads -> what features.ts needs. Pure (bytes in, objects out), runs in the browser, Node and the bridge.
// Formats: Spider .sprj and Spider JSON (the Spider tables are kept for the table, layout, rule and script patterns), P6 XER, MS Project XML,
// Excel and CSV (through io/readSchedule.js), and the agent's industry packs (agent/industry/*, synthetic reference specs).
//
// Contract
//   readAny(bytes, name)       -> { project, spider | null, format }   throws Error with the reader's plain message
//   packProject(pack)          -> engine project of an industry pack's reference spec (5-day calendar, 7-day for offshore), or null
//   PACK_INDUSTRY              { pack id: SchedGen industry }
//   groupKey(fileName)         -> { base, version, scenario }  'road.003.sprj' -> base 'road', version 3; '_opt' / '_pes' / '_exp' / '_CPM' -> scenario
import { readSchedule } from '../../io/readSchedule.js';
import { isSprj, sprjToSpiderJSON } from '../../io/sprj.js';
import { makeCalendar } from '../../engine/engine.js';

export interface IngestResult {
  project: any;
  spider: any | null;
  format: string;
}

export interface GroupKeyResult {
  base: string;
  version: number;
  scenario: string | null;
}

export function readAny(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, name: string): IngestResult {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
  let spider: any = null;
  if (isSprj(b)) { const j = sprjToSpiderJSON(b, { name }); if (j && j._decoder && j._decoder.status !== 'ERROR') spider = j; }
  else if (/\.json$/i.test(name) || b[0] === 0x7B || (b[0] === 0xEF && b[3] === 0x7B)) { try { const o = JSON.parse(new TextDecoder('utf-8').decode(b).replace(/^\uFEFF/, '')); if (o && Array.isArray(o.activities)) spider = o; } catch { spider = null; } }
  const r: any = readSchedule(b, name);
  if (!r || !r.project || !Array.isArray(r.project.activities)) throw new Error('no activities read from ' + (name.split('.').pop() || 'file'));
  return { project: r.project, spider, format: String(r.kind || 'file').toLowerCase() };
}

export const PACK_INDUSTRY: Record<string, string> = { building: 'building', road: 'road', bridge: 'civil', rail: 'civil', 'offshore-oil-gas': 'offshore', turnaround: 'turnaround', renewables: 'solar',
  pipeline: 'pipeline', mining: 'mining', 'power-plant': 'generic', 'process-plant': 'turnaround', 'data-centre': 'building' };

export function packProject(pack: any): any | null {
  const spec = pack && pack.reference && pack.reference.spec;
  if (!spec || !Array.isArray(spec.activities) || !spec.activities.length) return null;
  const H = Math.max(400, spec.activities.reduce((s: number, a: any) => s + (a.dur || 0), 0) * 2), week = pack.id === 'offshore-oil-gas' || pack.id === 'turnaround' ? [1, 1, 1, 1, 1, 1, 1] : [1, 1, 1, 1, 1, 0, 0];
  const names = new Map<string, string>(), resources: Array<{ id: string; name: string; cap: number; rate: number }> = [];
  const acts = spec.activities.map((a: any) => {
    const req: Record<string, number> = {};
    for (const r of a.resources || []) { if (!names.has(r.name)) { names.set(r.name, 'R' + (names.size + 1)); resources.push({ id: names.get(r.name)!, name: r.name, cap: (spec.caps || {})[r.name] || 2, rate: 0 }); } req[names.get(r.name)!] = r.qty || 1; }
    return { id: a.id, name: a.name, dur: a.dur || 0, wbs: a.wbs || '', req, cal: 'c', preds: (a.preds || []).map((p: any) => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : { id: p.id, type: p.type || 'FS', lag: p.lag || 0 })) };
  });
  return { key: 'pack-' + pack.id, name: spec.name || pack.label, unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: makeCalendar('c', 'Pack calendar', week, 0, H) }, resources, activities: acts };
}

export function groupKey(fileName: string): GroupKeyResult {
  const f = String(fileName).replace(/\.(sprj|json|xer|xml|xlsx|csv)$/i, '');
  const v = /[._](\d{1,4})$/.exec(f), core = v ? f.slice(0, v.index) : f;
  const s = /_(opt|pes|exp|cpm)$/i.exec(core);
  return { base: s ? core.slice(0, s.index) : core, version: v ? +v[1] : 0, scenario: s ? s[1].toLowerCase() : null };
}
