// PLV book, Crossings, A&R Log, heads, deliverables and punch list (canvas row 9, board 44, cards XLG-92..95). Pure; moments in minutes.
import { DAY } from './fieldTime.ts';
import { requireAnalysisWasm, wasmXlgPlvCrossings, wasmXlgPlvArLog, wasmXlgPlvHeadBox } from '../../engine/analysisWasmBridge.ts';

export interface PlvCrossingInput {
  id: string;
  line: string;
  kpDesign: number;
  joint: number;
  sepDesign: number;
  sepLaid: number;
  day?: number;
  [key: string]: unknown;
}

export interface PlvArEventInput {
  id: string;
  line: string;
  joint: number;
  abandon: number;
  recover: number;
  code: 'W' | 'CS' | 'MDT' | 'CTS' | string;
  [key: string]: unknown;
}

export interface PlvHeadInput {
  end: string;
  line: string;
  at?: number;
  spool: string;
  along: number;
  across: number;
  coa?: string;
  [key: string]: unknown;
}

export function crossingRegister({ crossings, lines, nextNcr = 1 }: {
  crossings: PlvCrossingInput[];
  lines: Array<{ line: string; jointLen: number }>;
  nextNcr?: number;
}) {
  const len = new Map(lines.map((l) => [l.line, l.jointLen]));
  const ncrs: Array<{ id: string; crossing: string; why: string }> = [];
  const punch: Array<{ cls: 'A'; text: string; open: true }> = [];
  let n = nextNcr;
  const wCr = requireAnalysisWasm(
    'crossingRegister',
    wasmXlgPlvCrossings(
      new Float64Array(crossings.map((c) => c.joint)),
      new Float64Array(crossings.map((c) => len.get(c.line)!)),
      new Float64Array(crossings.map((c) => c.kpDesign)),
      new Float64Array(crossings.map((c) => c.sepDesign)),
      new Float64Array(crossings.map((c) => c.sepLaid)),
    ),
    new Float64Array(crossings.length * 3),
  );
  const rows = crossings.map((c, i) => {
    const kpLaid = wCr[i * 3];
    const kpOff = wCr[i * 3 + 1];
    const short = wCr[i * 3 + 2] === 1;
    const r = { ...c, kpLaid, kpOff, status: short ? 'NCR-' + String(n).padStart(2, '0') : 'closed' };
    if (short) { ncrs.push({ id: r.status, crossing: c.id, why: `separation ${c.sepLaid} < ${c.sepDesign} mm` }); punch.push({ cls: 'A', text: `${c.id} separation ${c.sepLaid} mm, ${r.status} concession`, open: true }); n++; }
    return r;
  });
  return { rows, ncrs, punch };
}

const CLASS: Record<string, 'weather' | 'client' | 'own'> = { W: 'weather', CS: 'client', MDT: 'own', CTS: 'own' };
export function arLog(events: PlvArEventInput[], { client = 'Operator B', contractor = 'Contractor A' }: { client?: string; contractor?: string } = {}) {
  const clsArr = new Uint8Array(events.length);
  for (let i = 0; i < events.length; i++) {
    const cls = CLASS[events[i].code]; if (!cls) throw new Error(`plvCross: unknown A&R code ${events[i].code}`);
    clsArr[i] = cls === 'weather' ? 0 : cls === 'client' ? 1 : 2;
  }
  const wAr = requireAnalysisWasm(
    'arLog',
    wasmXlgPlvArLog(
      new Float64Array(events.map((e) => e.abandon)),
      new Float64Array(events.map((e) => e.recover)),
      clsArr,
    ),
    new Float64Array(events.length + 4),
  );
  const rows = events.map((e, i) => {
    const cls = CLASS[e.code];
    return { ...e, hours: wAr[i], cls, party: cls === 'client' ? client : cls === 'weather' ? 'weather' : contractor, agreed: cls !== 'own' };
  });
  const b = events.length;
  return { rows, events: rows.length, hours: wAr[b], weather: wAr[b + 1], client: wAr[b + 2], own: wAr[b + 3] };
}

export function headBox(heads: PlvHeadInput[], { along = 10, across = 5, dsvBook = 'DSV Petrel' }: { along?: number; across?: number; dsvBook?: string } = {}) {
  const wHb = requireAnalysisWasm(
    'headBox',
    wasmXlgPlvHeadBox(
      new Float64Array(heads.map((h) => h.along)),
      new Float64Array(heads.map((h) => h.across)),
      along, across,
    ),
    new Float64Array(heads.length * 2 + 1),
  );
  const rows = heads.map((h, i) => ({ ...h, inBox: wHb[i * 2] === 1, outside: wHb[i * 2 + 1] }));
  const proposals = rows.filter((r) => !r.inBox).map((r) => ({ kind: 'proposal' as const, to: dsvBook, text: `${r.spool} metrology to ${dsvBook} book`, why: `${r.line} ${r.end} head ${r.along > 0 ? '+' : ''}${r.along} m along, ${r.outside} m outside the box`, edits: [] as unknown[] }));
  return { rows, inBox: wHb[heads.length * 2], total: rows.length, proposals };
}

export function handover({ deliverables, punch, effective }: {
  deliverables: Array<{ status: string }>;
  punch: Array<{ cls: string; open: boolean; id?: string; text?: string }>;
  effective: number;
}) {
  const open = punch.filter((p) => p.open);
  return {
    issued: deliverables.filter((d) => d.status === 'issued').length, due: deliverables.filter((d) => d.status !== 'issued').length,
    openA: open.filter((p) => p.cls === 'A').length, openB: open.filter((p) => p.cls === 'B').length, closed: punch.length - open.length, items: punch.length,
    certificate: { effective, at: effective * DAY, carries: open.map((p) => p.id || p.text) },
  };
}
