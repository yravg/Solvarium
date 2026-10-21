// PLV book, Crossings, A&R Log, heads, deliverables and punch list (canvas row 9, board 44, cards XLG-92..95). Pure; moments in minutes.
//   crossingRegister XLG-92 as-laid KP from the Lay Log joint over the asset (joint x the line's joint length), separation laid against design:
//                 less than design opens the next NCR and an A punch item
//   arLog         XLG-93 hours abandon to recover, totals by class (W weather, CS client, MDT / CTS own equipment); CS books to the client, agreed
//   headBox       XLG-94 offsets against the target box (+-10 m along, +-5 m across); a head out of the box proposes a metrology job to the
//                 DSV book and never edits it
//   handover      XLG-95 deliverables issued / due, punch open A / B and closed, the handover certificate carries the open items
import { DAY, round } from './fieldTime.js';

/** crossings [{ id, line, kpDesign, joint, sepDesign, sepLaid, day }] + lines + nextNcr -> rows, new NCRs and punch items */
export function crossingRegister({ crossings, lines, nextNcr = 1 }) {
  const len = new Map(lines.map(l => [l.line, l.jointLen])), ncrs = [], punch = [];
  let n = nextNcr;
  const rows = crossings.map(c => {
    const kpLaid = round(c.joint * len.get(c.line) / 1000, 3), short = c.sepLaid < c.sepDesign;
    const r = { ...c, kpLaid, kpOff: round((kpLaid - c.kpDesign) * 1000), status: short ? 'NCR-' + String(n).padStart(2, '0') : 'closed' };
    if (short) { ncrs.push({ id: r.status, crossing: c.id, why: `separation ${c.sepLaid} < ${c.sepDesign} mm` }); punch.push({ cls: 'A', text: `${c.id} separation ${c.sepLaid} mm, ${r.status} concession`, open: true }); n++; }
    return r;
  });
  return { rows, ncrs, punch };
}

const CLASS = { W: 'weather', CS: 'client', MDT: 'own', CTS: 'own' };
/** events [{ id, line, joint, abandon, recover, code }] + client party -> rows with hours, party, agreed, and totals */
export function arLog(events, { client = 'Operator B', contractor = 'Contractor A' } = {}) {
  const rows = events.map(e => {
    const cls = CLASS[e.code]; if (!cls) throw new Error(`plvCross: unknown A&R code ${e.code}`);
    return { ...e, hours: round((e.recover - e.abandon) / 60, 1), cls, party: cls === 'client' ? client : cls === 'weather' ? 'weather' : contractor, agreed: cls !== 'own' };
  });
  const by = (c) => round(rows.filter(r => r.cls === c).reduce((a, r) => a + r.hours, 0), 1);
  return { rows, events: rows.length, hours: round(rows.reduce((a, r) => a + r.hours, 0), 1), weather: by('weather'), client: by('client'), own: by('own') };
}

/** heads [{ end, line, at, spool, along, across, coa }] -> in box per head, the distance outside, and proposals for the DSV book */
export function headBox(heads, { along = 10, across = 5, dsvBook = 'DSV Petrel' } = {}) {
  const rows = heads.map(h => {
    const outAlong = Math.max(0, Math.abs(h.along) - along), outAcross = Math.max(0, Math.abs(h.across) - across);
    return { ...h, inBox: !outAlong && !outAcross, outside: round(Math.max(outAlong, outAcross), 1) };
  });
  const proposals = rows.filter(r => !r.inBox).map(r => ({ kind: 'proposal', to: dsvBook, text: `${r.spool} metrology to ${dsvBook} book`, why: `${r.line} ${r.end} head ${r.along > 0 ? '+' : ''}${r.along} m along, ${r.outside} m outside the box`, edits: [] }));
  return { rows, inBox: rows.filter(r => r.inBox).length, total: rows.length, proposals };
}

/** deliverables [{ status }], punch [{ cls, open }], effective day -> the handover certificate */
export function handover({ deliverables, punch, effective }) {
  const open = punch.filter(p => p.open);
  return {
    issued: deliverables.filter(d => d.status === 'issued').length, due: deliverables.filter(d => d.status !== 'issued').length,
    openA: open.filter(p => p.cls === 'A').length, openB: open.filter(p => p.cls === 'B').length, closed: punch.length - open.length, items: punch.length,
    certificate: { effective, at: effective * DAY, carries: open.map(p => p.id || p.text) },
  };
}
