// What the Report standards window (F134, XLG-140..158) shows: the standard applied to the synthetic sample DPRs of boards 56-60
// (stdDemo.js), one call per tab (reports and the MOM HSE / carry-over blocks: stdReports.js). Pure; every number comes from the cores, nothing is typed here.
import * as C from './stdCore.ts';
import * as D from './stdDsv.ts';
import * as H from './stdHlv.ts';
import * as P from './stdPlv.ts';
import * as M from './stdMomPob.ts';
import * as X from './stdDemo.ts';
import * as R from './stdReports.ts';

export type StdSampleType = 'DSV' | 'HLV' | 'PLV';

export const SAMPLES = { DSV: X.DSV_DPR, HLV: X.HLV_DPR, PLV: X.PLV_DPR };

/** core tab of one sample DPR: fields with their section, check, coverage, report day, class hours, 24 h check, MGO / FW ledgers */
export function coreView(type: StdSampleType = 'DSV') {
  const rec = SAMPLES[type], roll = C.classRollup(rec.log) as { hours: Record<string, number>; total: number; unknown: unknown[] };
  const secs = C.SECTIONS as unknown as Record<string, string>;
  const ledgerFn = C.ledger as (l: unknown) => Record<string, unknown>;
  return {
    no: rec.header.no, vessel: rec.header.vessel,
    fields: (C.CORE_FIELDS as unknown as Array<{ sec: string; [k: string]: unknown }>).map((f) => ({ ...f, section: secs[f.sec] })), check: C.coreCheck(), coverage: C.coreCoverage(rec),
    day: C.reportDay(rec.header.cutoff, rec.header.at), file: C.fileName({ prj: 'P1', vessel: rec.header.vessel, doc: rec.header.no, cutoff: rec.header.cutoff, ext: 'xlsx' }),
    classes: (C.CLASSES as Array<{ code: string; name: string }>).map((c) => ({ code: c.code, name: c.name, hours: roll.hours[c.code] })), total: roll.total, unknown: roll.unknown,
    streams: (C.dayCheck(rec.log) as { streams: unknown }).streams, ledgers: Object.entries(rec.consumables || {}).map(([liquid, l]) => ({ liquid, ...ledgerFn(l) })),
    petrel: (C.classRollup(X.PETREL_CAMPAIGN) as { total: number }).total,
  };
}

export function dsvView() {
  const ledgerFn = C.ledger as (l: unknown) => Record<string, unknown>;
  const satGas = X.SAT.gas as Record<string, unknown>;
  const dl = D.diveLog(X.DIVES), gas = Object.entries({ O2: X.O2_AIR, ...satGas }).map(([mix, l]) => ({ mix, ...ledgerFn(l) }));
  return {
    dives: dl.dives, perDiver: dl.perDiver, totals: dl.totals, sat: D.satStatus(X.SAT), gas, spools: D.spoolProgress(X.SPOOLS),
    kpis: D.dsvKpis({ log: X.DSV_DPR.log, dives: X.DIVES, spools: X.SPOOLS, ...X.DSV_KPI }),
  };
}

export function hlvView() {
  const hookupRows = X.HOOKUP as unknown as Parameters<typeof H.hookup>[0];
  const lr = H.liftRegister(X.LIFTS, X.HLV_DAY), pr = H.pileRegister(X.PILES);
  return {
    lifts: lr.rows, today: lr.today, steps: H.PILE_STEPS.map((s) => ({ step: s, ...pr.steps[s] })), piles: pr, hookup: H.hookup(hookupRows),
    wbs: H.weightedWbs(X.PLATFORMS), windows: X.HLV_LIMITS.map((l) => ({ op: l.op, hs: l.hs, wind: l.wind, windows: H.limitWindows(X.FORECAST, l).map((w) => w.join(' - ')).join('; ') })),
    condor: H.downtimeFlags(X.CONDOR_2025), kpis: H.hlvKpis({ lifts: X.LIFTS, piles: X.PILES, hookupRows, platforms: X.PLATFORMS, log: X.HLV_DPR.log, day: X.HLV_DAY, campaign: X.HLV_CAMPAIGN }),
  };
}

export function plvView() {
  const pd = P.production({ ...X.PLV_SHIFTS, log: X.PLV_DPR.log }), lq = P.lineQuantity(X.LINE_VERSIONS, X.LAID_0057);
  const l2 = lq.rows.find((r) => r.line === X.PLV_SHIFTS.line)!;
  return {
    shifts: pd.rows, day: pd.day, lines: lq.rows, total: lq.total, balance: P.balanceDays(l2.balance, X.PLV_AVG7, X.PLV_DPR.header.cutoff + ' ' + X.PLV_DPR.header.at),
    special: P.specialOps(X.SPECIAL_OPS), anchors: P.anchorPattern(X.ANCHORS, X.PLV_DPR.log).map((a) => ({ ...a, by: a.runs.map((r) => r.by).join(', ') })), bd: P.bdTotals(X.PLV_DPR.log),
    close: P.plvKpis({ versions: X.LINE_VERSIONS, laid: X.LAID_CLOSE, log: X.KESTREL_CLOSE_LOG, calendarH: 101 * 24, dayJoints: X.KESTREL_DAY_JOINTS }), heron: P.heronPrints(X.PLV_DPR.log),
  };
}

export function momView() {
  const m = (M.mom as (no: unknown, reg: unknown, ch: unknown) => { no: string; items: Array<Record<string, unknown>>; actions: unknown; refused: unknown })(M.momNo(X.DSV_DPR.header.no), X.MOM_REGISTER, X.MOM_CHANGES);
  const values = M.momItems(X.DSV_DPR) as Array<{ value: unknown }>;
  const healthFn = R.momHealth as (h: unknown) => unknown;
  const weatherFn = R.momWeather as (s: unknown, l: unknown) => unknown;
  return {
    no: m.no, items: m.items.map((it, i) => ({ ...it, value: values[i].value })), actions: m.actions, refused: m.refused,
    columns: M.POB_COLUMNS, never: M.NEVER_COLUMNS, templates: M.templateCheck(X.POB_TEMPLATES), pob: M.readPob(X.OLD_DPR_SHEETS, X.PLV_DPR.header.cutoff),
    snapshot: M.snapshotChecks(X.POB_ROSTER, { date: X.DSV_DPR.header.cutoff, capacity: 80 }), hse: (R.momHse as (h: unknown) => unknown)(X.PREV_HSE), carry: (R.momCarry as (c: unknown) => unknown)(X.MOM_CARRY),
    health: healthFn(X.PREV_HSE), weather: weatherFn((R.readForecast(X.FORECAST_TEXT) as { slots: unknown }).slots, X.WX_LIMITS),
    sign: R.signTable({ signoff: [{ role: 'prepared', method: 'digital', at: '2026-02-15 09:10' }] }), cargo: R.momCargo(X.CARGO, '2026-02-15'),
    bullets: R.momBullets(X.SUBCON), aob: R.momAob(X.DSV_DPR.concerns, X.AOB_CARRIED), forecast: X.FORECAST_TEXT, limits: X.WX_LIMITS,
  };
}

/** reports tab (XLG-160, 161, 164): the HLV Aurora report set, a reprint, the spread on 02 Feb, PLANT tags, DPR numbering and equipment on board 14 Feb */
export function reportsView() {
  const dpr38 = (X.REPORT_SET as Array<{ no: string; revs: unknown[] }>).find((r) => r.no === 'DPR-0038')!;
  return {
    set: R.reportSet(X.REPORT_SET), reprint: R.reprint(dpr38.revs[1], '2026-02-01 09:00'), spread: R.spreadOn(X.SPREAD, '2026-02-02'),
    assets: ['PB-04-xx', 'PB-05-12', 'PB-07-01', 'SL-03-A', 'X-1'].map((tag) => ({ tag, field: R.assetField(tag, X.ASSET_TABLE) })),
    number: R.dprNumber({ prj: 'P1', vessel: 'DSV Petrel', day: 114, cutoff: '2026-02-15' }), dprs: X.PETREL_DPRS,
    onBoard: R.onBoard(X.EQUIPMENT, '2026-02-14'), equipment: X.EQUIPMENT,
  };
}
