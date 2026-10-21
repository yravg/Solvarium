// What the Report standards window (F134, XLG-140..158) shows: the standard applied to the synthetic sample DPRs of boards 56-60
// (stdDemo.js), one call per tab. Pure; every number comes from the cores, nothing is typed here.
import * as C from './stdCore.js';
import * as D from './stdDsv.js';
import * as H from './stdHlv.js';
import * as P from './stdPlv.js';
import * as M from './stdMomPob.js';
import * as X from './stdDemo.js';

export const SAMPLES = { DSV: X.DSV_DPR, HLV: X.HLV_DPR, PLV: X.PLV_DPR };

/** core tab of one sample DPR: fields with their section, check, coverage, report day, class hours, 24 h check, MGO / FW ledgers */
export function coreView(type = 'DSV') {
  const rec = SAMPLES[type], roll = C.classRollup(rec.log);
  return {
    no: rec.header.no, vessel: rec.header.vessel,
    fields: C.CORE_FIELDS.map(f => ({ ...f, section: C.SECTIONS[f.sec] })), check: C.coreCheck(), coverage: C.coreCoverage(rec),
    day: C.reportDay(rec.header.cutoff, rec.header.at), file: C.fileName({ prj: 'P1', vessel: rec.header.vessel, doc: rec.header.no, cutoff: rec.header.cutoff, ext: 'xlsx' }),
    classes: C.CLASSES.map(c => ({ code: c.code, name: c.name, hours: roll.hours[c.code] })), total: roll.total, unknown: roll.unknown,
    streams: C.dayCheck(rec.log).streams, ledgers: Object.entries(rec.consumables || {}).map(([liquid, l]) => ({ liquid, ...C.ledger(l) })),
    petrel: C.classRollup(X.PETREL_CAMPAIGN).total,
  };
}

export function dsvView() {
  const dl = D.diveLog(X.DIVES), gas = Object.entries({ O2: X.O2_AIR, ...X.SAT.gas }).map(([mix, l]) => ({ mix, ...C.ledger(l) }));
  return { dives: dl.dives, perDiver: dl.perDiver, totals: dl.totals, sat: D.satStatus(X.SAT), gas, spools: D.spoolProgress(X.SPOOLS),
    kpis: D.dsvKpis({ log: X.DSV_DPR.log, dives: X.DIVES, spools: X.SPOOLS, ...X.DSV_KPI }) };
}

export function hlvView() {
  const lr = H.liftRegister(X.LIFTS, X.HLV_DAY), pr = H.pileRegister(X.PILES);
  return { lifts: lr.rows, today: lr.today, steps: H.PILE_STEPS.map(s => ({ step: s, ...pr.steps[s] })), piles: pr, hookup: H.hookup(X.HOOKUP),
    wbs: H.weightedWbs(X.PLATFORMS), windows: X.HLV_LIMITS.map(l => ({ op: l.op, hs: l.hs, wind: l.wind, windows: H.limitWindows(X.FORECAST, l).map(w => w.join(' - ')).join('; ') })),
    condor: H.downtimeFlags(X.CONDOR_2025), kpis: H.hlvKpis({ lifts: X.LIFTS, piles: X.PILES, hookupRows: X.HOOKUP, platforms: X.PLATFORMS, log: X.HLV_DPR.log, day: X.HLV_DAY, campaign: X.HLV_CAMPAIGN }) };
}

export function plvView() {
  const pd = P.production({ ...X.PLV_SHIFTS, log: X.PLV_DPR.log }), lq = P.lineQuantity(X.LINE_VERSIONS, X.LAID_0057);
  const l2 = lq.rows.find(r => r.line === X.PLV_SHIFTS.line);
  return { shifts: pd.rows, day: pd.day, lines: lq.rows, total: lq.total, balance: P.balanceDays(l2.balance, X.PLV_AVG7, X.PLV_DPR.header.cutoff + ' ' + X.PLV_DPR.header.at),
    special: P.specialOps(X.SPECIAL_OPS), anchors: P.anchorPattern(X.ANCHORS, X.PLV_DPR.log).map(a => ({ ...a, by: a.runs.map(r => r.by).join(', ') })), bd: P.bdTotals(X.PLV_DPR.log),
    close: P.plvKpis({ versions: X.LINE_VERSIONS, laid: X.LAID_CLOSE, log: X.KESTREL_CLOSE_LOG, calendarH: 101 * 24, dayJoints: X.KESTREL_DAY_JOINTS }), heron: P.heronPrints(X.PLV_DPR.log) };
}

export function momView() {
  const m = M.mom(M.momNo(X.DSV_DPR.header.no), X.MOM_REGISTER, X.MOM_CHANGES), values = M.momItems(X.DSV_DPR);
  return { no: m.no, items: m.items.map((it, i) => ({ ...it, value: values[i].value })), actions: m.actions, refused: m.refused,
    columns: M.POB_COLUMNS, never: M.NEVER_COLUMNS, templates: M.templateCheck(X.POB_TEMPLATES), pob: M.readPob(X.OLD_DPR_SHEETS, X.PLV_DPR.header.cutoff),
    snapshot: M.snapshotChecks(X.POB_ROSTER, { date: X.DSV_DPR.header.cutoff, capacity: 80 }) };
}
