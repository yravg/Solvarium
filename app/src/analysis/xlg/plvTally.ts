// PLV book, Pipe Tally and Cargo & Shipments (canvas row 9, board 43, cards XLG-89..91). Pure; moments in minutes, lengths in m, KP in km.
//   tallyRows     XLG-89 one row per joint: measured length, cumulative measured km per line, KP on the nominal joint length beside it
//   heatSearch    XLG-89 every pipe of a heat: laid (joints, KP range), on deck, rejected, and the weld repairs on it
//   cargo         XLG-90 per shipment shipped = laid + rejected + returned + on deck (a shipment that does not balance is flagged);
//                 laid of shipped to date (arrived) and planned (line joints / all shipped)
//   pipeOnBoard   XLG-91 the on-deck pipe against the lay rate: stock-out moment (to the hour), joint and KP, gap to the next arrival, owner
//   mom           XLG-91 welds to date and remaining, pipe on board and still to arrive, rejected and returned
import { DAY, round } from './fieldTime.ts';
import { wasmXlgPlvTallyCum, wasmXlgPlvCargoBalance } from '../../engine/analysisWasmBridge.ts';

export interface PlvJointRow {
  line: string;
  joint: number;
  pipe?: string;
  heat: string;
  len: number;
  ship?: string;
  bay?: string;
  status: string;
  weld?: string;
  dpr?: string;
  [k: string]: unknown;
}

export interface PlvTallyRow extends PlvJointRow {
  cum: number;
  kp: number;
}

export interface PlvShipment {
  id: string;
  shipped: number;
  rejected: number;
  returned: number;
  arrived: number | null;
  eta: number[];
  [k: string]: unknown;
}

/** joints [{ line, joint, pipe, heat, len, ship, bay, status, weld, dpr }] -> rows with cum (measured km) and kp (nominal km) */
export function tallyRows<T extends PlvJointRow>(joints: T[], jointLen: number): Array<T & { cum: number; kp: number }> {
  const lineNames = [...new Set(joints.map((j) => j.line))].sort((a, b) => a.localeCompare(b));
  const lRank = new Map(lineNames.map((l, i) => [l, i]));
  const w = wasmXlgPlvTallyCum(
    new Uint32Array(joints.map((j) => lRank.get(j.line)!)),
    new Float64Array(joints.map((j) => j.joint)),
    new Float64Array(joints.map((j) => j.len)),
    jointLen,
  );
  if (w) {
    const res: Array<T & { cum: number; kp: number }> = [];
    for (let i = 0; i < joints.length; i++) {
      res.push({ ...joints[w[i * 3]], cum: w[i * 3 + 1], kp: w[i * 3 + 2] });
    }
    return res;
  }
  const cum = new Map<string, number>();
  return [...joints].sort((a, b) => a.line.localeCompare(b.line) || a.joint - b.joint).map((j) => {
    const c = (cum.get(j.line) || 0) + j.len; cum.set(j.line, c);
    return { ...j, cum: round(c / 1000, 3) as number, kp: round(j.joint * jointLen / 1000, 3) as number };
  });
}

/** every pipe of one heat; repairs [{ line, joint }] */
export function heatSearch<T extends PlvJointRow, R extends { heat: string }, Rep extends { line: string; joint: number }>(
  { rows, rejected, repairs = [] }: { rows: T[]; rejected: R[]; repairs?: Rep[] },
  heat: string,
) {
  const mine = rows.filter((r) => r.heat === heat), laid = mine.filter((r) => r.status === 'laid');
  const rep = repairs.filter((x) => laid.some((r) => r.line === x.line && r.joint === x.joint));
  return {
    heat, pipes: mine.length + rejected.filter((r) => r.heat === heat).length,
    laid: laid.length, from: laid[0] || null, to: laid[laid.length - 1] || null, deck: mine.filter((r) => r.status === 'deck').length,
    rejected: rejected.filter((r) => r.heat === heat), repairs: rep,
  };
}

/** shipments [{ id, shipped, rejected, returned, arrived, eta: [moments] }] + tally rows + line joints -> balance, state and utilisation */
export function cargo<T extends PlvShipment>({ shipments, rows, lineJoints }: { shipments: T[]; rows: Array<{ ship?: string; status: string }>; lineJoints: number }) {
  const by = (id: string, st: string): number => rows.filter((r) => r.ship === id && r.status === st).length;
  const ns = shipments.length;
  const laidArr = new Float64Array(ns), deckArr = new Float64Array(ns);
  for (let i = 0; i < ns; i++) { laidArr[i] = by(shipments[i].id, 'laid'); deckArr[i] = by(shipments[i].id, 'deck'); }
  const w = wasmXlgPlvCargoBalance(
    new Float64Array(shipments.map((s) => s.shipped)),
    new Float64Array(shipments.map((s) => s.rejected)),
    new Float64Array(shipments.map((s) => s.returned)),
    new Uint8Array(shipments.map((s) => (s.arrived != null ? 1 : 0))),
    new Uint8Array(shipments.map((s) => (s.eta.length > 1 && s.eta[s.eta.length - 1] > s.eta[0] ? 1 : 0))),
    laidArr, deckArr, lineJoints,
  );
  if (w) {
    const states = ['due', 'late', 'in use', 'closed', 'used'];
    const out = shipments.map((s, i) => ({
      ...s, laid: laidArr[i], deck: deckArr[i], balanced: w[i * 2] === 1, state: states[w[i * 2 + 1] | 0],
      eta: s.eta.length ? s.eta[s.eta.length - 1] : null, etaWas: s.eta.length > 1 ? s.eta[0] : null,
    }));
    const b = ns * 2;
    return {
      rows: out, shipped: w[b], arrived: w[b + 1], laid: w[b + 2], rejected: w[b + 3], returned: w[b + 4], deck: w[b + 5],
      toDate: w[b + 6], planned: w[b + 7], unbalanced: out.filter((s) => !s.balanced).map((s) => s.id),
    };
  }
  const out = shipments.map((s, i) => {
    const laid = laidArr[i], deck = deckArr[i], bal = laid + s.rejected + s.returned + deck;
    const late = s.eta.length > 1 && s.eta[s.eta.length - 1] > s.eta[0];
    const state = s.arrived == null ? (late ? 'late' : 'due') : deck ? 'in use' : s.returned ? 'closed' : 'used';
    return { ...s, laid, deck, balanced: s.arrived == null || bal === s.shipped, state, eta: s.eta.length ? s.eta[s.eta.length - 1] : null, etaWas: s.eta.length > 1 ? s.eta[0] : null };
  });
  const arrived = out.filter((s) => s.arrived != null).reduce((a, s) => a + s.shipped, 0), shipped = out.reduce((a, s) => a + s.shipped, 0), laid = out.reduce((a, s) => a + s.laid, 0);
  return {
    rows: out, shipped, arrived, laid, rejected: out.reduce((a, s) => a + s.rejected, 0), returned: out.reduce((a, s) => a + s.returned, 0), deck: out.reduce((a, s) => a + s.deck, 0),
    toDate: round(100 * laid / arrived, 1) as number, planned: round(100 * lineJoints / shipped, 1) as number, unbalanced: out.filter((s) => !s.balanced).map((s) => s.id),
  };
}

const HOUR = 60;
/** { cutoff, onDeck, rate (j/d), lastJoint, jointLen, next: { id, eta }, owner, code } -> the shortfall warning, or null when pipe lasts */
export function pipeOnBoard({ cutoff, onDeck, rate, lastJoint, jointLen, next, owner, code }: {
  cutoff: number; onDeck: number; rate: number; lastJoint: number; jointLen: number; next?: { id: string; eta: number } | null; owner?: string; code?: string;
}) {
  if (!(rate > 0)) throw new Error('plvTally: lay rate must be above 0 joints per day');
  const out = Math.round((cutoff + onDeck / rate * DAY) / HOUR) * HOUR, joint = lastJoint + onDeck;
  if (!next || next.eta <= out) return null;
  return { stockOut: out, joint, kp: round(joint * jointLen / 1000, 3) as number, days: round(onDeck / rate, 1) as number, next: next.id, arrives: next.eta, gapH: round((next.eta - out) / HOUR, 1) as number, owner, code };
}

/** { lineJoints, laid, onDeck, toArrive, rejected, returned } -> the MOM material summary */
export const mom = ({ lineJoints, laid, onDeck, toArrive, rejected, returned }: {
  lineJoints: number; laid: number; onDeck: number; toArrive: number; rejected: number; returned: number;
}) => ({ welds: laid, remaining: lineJoints - laid, onBoard: onDeck, toArrive, rejected, returned });
