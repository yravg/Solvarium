// Progress statusing (PRG-002..005): one deterministic operation on a project and a list of reported rows, in three modes.
// Rules (planlab "Auto Progress Updates, Done Right"): derive, never cache (inferred values come from the live forecast now, never from a frozen
// plan); never overwrite what a person entered (the gate is per field); track who wrote what (a.prov[field] = 'user' | 'inferred' | 'import').
// Inferred values are stripped at the start of every run and derived again, so running the same update twice changes nothing.
//   Full     reported activities take their updates, everything else is assumed not progressed, the data date moves; unreported work that should
//            have started (or finished) is listed in `missing` and the commit asks for confirmation.
//   Auto     unreported activities are statused from the live forecast, never over an actual a person entered; the data date moves.
//   Partial  only reported activities change, each with its own data date (a.progDate); the project data date stays.
// Rows: { id, pct?, actStart?, actFinish?, remain?, asOf?, source? } with day indices (finish exclusive). source 'import' marks a file import.
// Pure: nothing is mutated; the result carries the new project, the diff, the refused rows and a label for ONE named, undoable transaction.
import { solveCPM } from '../../engine/engine.js';
import { wasmProgressStatusConflicts } from '../../engine/analysisWasmBridge.ts';

export const MODES = ['full', 'auto', 'partial'];
const FIELDS = ['status', 'actStart', 'actFinish', 'remain'];
const protectedField = (a: any = undefined, f: any = undefined) => a[f] != null && (!a.prov || a.prov[f] !== 'inferred'); // a value with no record is an import: protected too
const copy = (project: any = undefined) => ({ ...project, activities: project.activities.map((a: any = undefined) => ({ ...a, prov: { ...(a.prov || {}) } })) });
const working = (cal: any = undefined, s: any = undefined, e: any = undefined) => (cal && e > s ? cal.idxBefore[Math.min(e, cal.idxBefore.length - 1)] - cal.idxBefore[Math.min(s, cal.idxBefore.length - 1)] : 0);
const calOf = (p: any = undefined, a: any = undefined) => p.calendars[a.cal || p.defaultCal];

/** Drop what an earlier run inferred, so it is derived again from the live forecast. */
function stripInferred(a: any = undefined) {
  for (const f of FIELDS) if (a.prov && a.prov[f] === 'inferred') { delete a[f]; delete a.prov[f]; }
}

/** Why a reported row cannot be applied to activity a, or null. Never silently overwrites a user entry. */
export function conflictOf(a: any = undefined, row: any = undefined, statusDay: any = undefined, mode: any = undefined): any {
  if (!a) return 'unknown activity';
  const pct = row.pct == null ? null : +row.pct;
  if (pct != null && !(pct >= 0 && pct <= 100)) return 'percent outside 0 to 100';
  const asOf = row.asOf != null ? row.asOf : statusDay;
  for (const f of ['actStart', 'actFinish']) if (row[f] != null && row[f] > asOf && mode !== 'partial') return f + ' after the status date';
  const s = row.actStart != null ? row.actStart : a.actStart, f = row.actFinish != null ? row.actFinish : a.actFinish;
  if (s != null && f != null && f < s) return 'finish before start';
  const startedByPerson = a.actStart != null && protectedField(a, 'actStart') || a.status === 'Active' && protectedField(a, 'status');
  const doneByPerson = a.status === 'Complete' && protectedField(a, 'status');
  if (pct === 0 && (startedByPerson || doneByPerson)) return pct + '% reported against a start entered by a person';
  if (pct != null && pct < 100 && doneByPerson) return pct + '% reported against an activity a person finished';
  if (row.actStart != null && a.actStart != null && protectedField(a, 'actStart') && row.actStart !== a.actStart) return 'actual start differs from the one entered (' + a.actStart + ' vs ' + row.actStart + ')';
  if (row.actFinish != null && a.actFinish != null && protectedField(a, 'actFinish') && row.actFinish !== a.actFinish) return 'actual finish differs from the one entered (' + a.actFinish + ' vs ' + row.actFinish + ')';
  return null;
}

// set one field with its provenance (undefined removes it)
function put(a: any = undefined, f: any = undefined, v: any = undefined, prov: any = undefined) {
  if (v === undefined) { delete a[f]; delete a.prov[f]; } else { a[f] = v; a.prov[f] = prov; }
}

/** The diff against the project as it came in (values stripped and derived again that come out the same are no change). */
function diff(before: any = undefined, after: any = undefined) {
  const was = new Map(before.activities.map((a: any = undefined) => [a.id, a])), out = [];
  for (const a of after.activities) for (const f of [...FIELDS, 'progDate']) {
    const x = (was.get(a.id) as any)[f], y = a[f];
    if (x !== y) out.push({ id: a.id, field: f, from: x === undefined ? null : x, to: y === undefined ? null : y, prov: y === undefined ? null : (a.prov[f] || 'import') });
  }
  return out;
}

/** Apply one accepted row: the person's report wins over inferred values, never over a protected entry (conflictOf filtered those). */
function applyRow(a: any = undefined, row: any = undefined, statusDay: any = undefined, fc: any = undefined, mode: any = undefined) {
  const pct = row.pct == null ? null : +row.pct, src = row.source === 'import' ? 'import' : 'user', asOf = row.asOf != null ? row.asOf : statusDay;
  const live = fc[a.id] || {}; // live forecast of this activity now: { S, F }
  const done = pct === 100 || row.actFinish != null;
  if (pct === 0 && row.actStart == null) { put(a, 'status', undefined, src); put(a, 'actStart', undefined, src); put(a, 'actFinish', undefined, src); put(a, 'remain', undefined, src); return; }
  const start = row.actStart != null ? row.actStart : (a.actStart != null ? a.actStart : Math.min(live.S != null ? live.S : asOf, asOf));
  const startProv = row.actStart != null ? src : (a.actStart != null ? a.prov.actStart || 'import' : 'inferred');
  put(a, 'actStart', start, startProv);
  if (done) {
    const fin = row.actFinish != null ? row.actFinish : Math.min(live.F != null ? live.F : asOf, asOf), finProv = row.actFinish != null ? src : 'inferred';
    put(a, 'status', 'Complete', src); put(a, 'actFinish', Math.max(fin, start), finProv); put(a, 'remain', undefined, src);
  } else {
    put(a, 'status', 'Active', src); put(a, 'actFinish', undefined, src);
    const rem = row.remain != null ? Math.max(0, +row.remain | 0) : pct != null ? Math.round(a.dur * (1 - pct / 100)) : (a.remain != null ? a.remain : a.dur);
    put(a, 'remain', rem, row.remain != null || pct != null ? src : (a.prov.remain || 'inferred'));
  }
  if (mode === 'partial' && a.progDate !== asOf) { a.progDate = asOf; a.prov.progDate = src; }
}

/** Auto: status an unreported activity from the live forecast; a value a person entered stays. */
function inferRow(p: any = undefined, a: any = undefined, statusDay: any = undefined, fc: any = undefined) {
  if (a.kind === 'LOE' || a.kind === 'WBS' || (a.status === 'Complete' && protectedField(a, 'status'))) return;
  const live = fc[a.id]; if (!live || live.S == null || live.S >= statusDay) return; // not due: stays not started
  const start = a.actStart != null && protectedField(a, 'actStart') ? a.actStart : live.S;
  put(a, 'actStart', start, protectedField(a, 'actStart') ? (a.prov.actStart || 'import') : 'inferred');
  if (live.F <= statusDay) {
    if (protectedField(a, 'status') && a.status === 'Active') return; // a person says it is still running
    put(a, 'status', 'Complete', 'inferred'); put(a, 'actFinish', Math.max(live.F, start), 'inferred'); put(a, 'remain', undefined, 'inferred');
  } else if (!(a.status === 'Active' && protectedField(a, 'remain'))) {
    const done = working(calOf(p, a), start, statusDay), rem = Math.max(0, a.dur - done);
    put(a, 'status', 'Active', 'inferred'); put(a, 'remain', rem, 'inferred');
  }
}

/** Preview a status update. -> { ok, mode, statusDay, project, changes, refused, missing, dataDate, needsConfirm, label } */
export function statusUpdate(project: any = undefined, rows: any = undefined, { mode = 'full', statusDay, confirmed = false, label = '' }: any = {}) {
  if (!MODES.includes(mode)) return { ok: false, error: 'mode must be full, auto or partial' };
  if (!Number.isInteger(statusDay) || statusDay < 0) return { ok: false, error: 'a status date (day index) is required' };
  const p = copy(project), byId = new Map(p.activities.map((a: any = undefined) => [a.id, a])), refused = [];
  p.activities.forEach(stripInferred);
  const accepted: any[] = [], seen = new Set();
  const rowList = rows || [];
  const wCodes = rowList.length > 0 ? (() => {
    const n = rowList.length;
    const aEx = new Uint8Array(n), aSt = new Uint8Array(n);
    const aS = new Float64Array(n), aF = new Float64Array(n);
    const pSt = new Uint8Array(n), pS = new Uint8Array(n), pF = new Uint8Array(n);
    const rPct = new Float64Array(n), rS = new Float64Array(n), rF = new Float64Array(n), rAs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const row = rowList[i], a: any = byId.get(row.id);
      aEx[i] = a ? 1 : 0;
      if (a) {
        aSt[i] = a.status === 'Complete' ? 2 : a.status === 'Active' ? 1 : 0;
        aS[i] = a.actStart != null ? a.actStart : NaN;
        aF[i] = a.actFinish != null ? a.actFinish : NaN;
        pSt[i] = protectedField(a, 'status') ? 1 : 0;
        pS[i] = protectedField(a, 'actStart') ? 1 : 0;
        pF[i] = protectedField(a, 'actFinish') ? 1 : 0;
      } else { aS[i] = NaN; aF[i] = NaN; }
      rPct[i] = row.pct == null ? NaN : +row.pct;
      rS[i] = row.actStart != null ? row.actStart : NaN;
      rF[i] = row.actFinish != null ? row.actFinish : NaN;
      rAs[i] = row.asOf != null ? row.asOf : statusDay;
    }
    return wasmProgressStatusConflicts(aEx, aSt, aS, aF, pSt, pS, pF, rPct, rS, rF, rAs, mode === 'partial' ? 1 : 0);
  })() : null;
  for (let i = 0; i < rowList.length; i++) {
    const row = rowList[i];
    let why: string | null = null;
    if (seen.has(row.id)) why = 'reported twice';
    else if (wCodes) {
      const code = wCodes[i];
      if (code !== 0) why = conflictOf(byId.get(row.id), row, statusDay, mode);
    } else {
      why = conflictOf(byId.get(row.id), row, statusDay, mode);
    }
    if (why) refused.push({ row, reason: why }); else { accepted.push(row); seen.add(row.id); }
  }
  // the live forecast: CPM of the logic and the actuals as they stand, with NO data-date push, so it never depends on where an earlier run moved the
  // data date (that is what makes a re-run converge). Reports are applied first, so a late reported start carries to its successors.
  // An activity reported as running whose start was inferred (and stripped above) is forecast as not started, as on the first run: the engine
  // would otherwise start it on day 0 and a re-run would infer another start.
  const forecast = () => { const c = solveCPM({ ...p, dataDate: 0, activities: p.activities.map((a: any = undefined) => (a.status === 'Active' && a.actStart == null ? { ...a, status: undefined, remain: undefined } : a)) }); return c && c.ok ? Object.fromEntries(p.activities.map((a: any = undefined) => [a.id, { S: c.S[a.id], F: c.F[a.id] }])) : {}; };
  const reported = new Set(accepted.map((r: any = undefined) => r.id)), fc0 = forecast();
  for (const row of accepted) applyRow(byId.get(row.id), row, statusDay, fc0, mode);
  const missing: any[] = [], dd0 = project.dataDate || 0, dd = mode === 'partial' ? dd0 : statusDay;
  if (mode !== 'partial') {
    const fc = forecast();
    for (const a of p.activities) {
      if (reported.has(a.id)) continue;
      if (mode === 'auto') { inferRow(p, a, statusDay, fc); continue; }
      if (a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS' || !fc[a.id]) continue;
      if (a.status !== 'Active' && fc[a.id].S < statusDay && a.dur > 0) missing.push({ id: a.id, name: a.name, why: 'should have started', plannedStart: fc[a.id].S });
      else if (a.status === 'Active' && fc[a.id].F <= statusDay) missing.push({ id: a.id, name: a.name, why: 'should have finished', plannedFinish: fc[a.id].F });
    }
  }
  p.dataDate = dd;
  const changes = diff(project, p);
  const needsConfirm = mode === 'full' && missing.length > 0 && !confirmed;
  return {
    ok: true, mode, statusDay, project: needsConfirm ? project : p, changes, refused, missing,
    dataDate: { from: dd0, to: dd }, needsConfirm, applied: !needsConfirm, label: label || `Progress update (${mode}) to day ${statusDay}`,
  };
}
