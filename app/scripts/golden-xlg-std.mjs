// RS-XLG golden cases of the report standard cores (analysis/xlg/stdCore.js, stdDsv.js, stdHlv.js, stdPlv.js, stdMomPob.js, stdReports.js) for
// engine-rs/golden/xlg-std.json (gen-engine-golden.mjs). The synthetic boards 56-60 data of stdDemo.js, hand-made refusals and seeded
// variants (seed 1212). Each case: { name, input, out | error }; the key is the function. Never client data.
import * as C from '../src/analysis/xlg/stdCore.js';
import * as D from '../src/analysis/xlg/stdDsv.js';
import * as H from '../src/analysis/xlg/stdHlv.js';
import * as P from '../src/analysis/xlg/stdPlv.js';
import * as M from '../src/analysis/xlg/stdMomPob.js';
import * as R from '../src/analysis/xlg/stdReports.js';
import * as X from '../src/analysis/xlg/stdDemo.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const r = rng(1212), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[Math.floor(r() * a.length)];
const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const clk = () => String(int(0, 23)).padStart(2, '0') + ':' + String(pick([0, 10, 15, 30, 40, 45, 59])).padStart(2, '0');
const codes = ['OP.TIE.FLANGE', 'OP.LAY.WELD', 'OP.LAY.FJC', 'WX.HS.AGREED', 'SBO.PTW.WAIT', 'SBC.EQP.SPREAD', 'BD.TENS.T2', 'BD.ANCH.W4', 'BD.GEN.X', 'MD.MOB.TRANSIT', 'OP.ANCH.A3', 'XX.Y.Z', 'OP.TIE', null];
const randLog = (n) => Array.from({ length: n }, () => ({ stream: pick(['main', 'main', 'diving']), from: clk(), to: clk(), code: pick(codes), party: pick(['AHT Tern', 'Contractor A', '']),
  critical: r() < 0.5, weather: pick(['agreed', 'not agreed', null]), line: pick(['L2', 'L3']) }));
const list = (fn, inputs) => inputs.map((input, i) => ({ name: String(i), input, ...ex(() => fn(input)) }));
const recs = [X.DSV_DPR, X.HLV_DPR, X.PLV_DPR];

export function xlgStdGolden() {
  const logs = [X.DSV_DPR.log, X.HLV_DPR.log, X.PLV_DPR.log, X.PETREL_CAMPAIGN, X.CONDOR_2025, X.KESTREL_CLOSE_LOG, [], [{ stream: 'main', from: '6am', to: '07:00', code: 'OP.A.B' }],
    ...Array.from({ length: 12 }, () => randLog(int(1, 12)))];
  const names = ['P1-DSV_Petrel_DPR-0113_260214_R0.xlsx', 'P1-HLV_Aurora_2WLA_260201_R1.xlsm', 'P1-DSV_Petrel_MOM-0113_260214_R0.docx', 'P1-DSV_Petrel_DPR-0113_260214_R0 (23).xlsx',
    'P1-DSV_Petrel_DPR-0113_260214_R0_signed.pdf', 'P1-DSV_Petrel_DPR-0113_260214_rev2.xlsx', 'P1-DSV_Petrel_DPR-0113_260214_R0_JD.xlsx', 'P1-DSV_Petrel_DPR-0113_260214_R123_JD.xlsx',
    'P1-DSV_Petrel_DPR-0113_261314_R0.xlsx', 'P1-DSV_Petrel_DPR-0113_260229_R0.xlsx', 'P1-DSV_Petrel_DPR-0113_240229_R0.xlsx', 'p1-DSV_Petrel_DPR-0113_260214_R0.xlsx', 'P2-PLB_Kestrel_POB_270301_R0.xlsx',
    'P2-XYZ_Kestrel_POB_270301_R0.xlsx', 'P2-PLB_Kestrel_POB_270301_R0.txt', 'P2-PLB_Kes_trel_POB_270301_R0.xlsx', 'P123456789-PLB_Kestrel_POB_270301_R0.xlsx', 'P2-PLB_Kestrel_BOOK_270301_R10.xlsx', '', null,
    'P2-PLB_Kestrel_POB_270301_R0_signedX.xlsx', 'A_SIGNED.pdf'];
  const revs0 = C.issue([], { sections: { 3: 'a', 5: 'b' } }).revs;
  return {
    coreCheck: list(C.coreCheck, [C.CORE_FIELDS, [...C.CORE_FIELDS, C.CORE_FIELDS[3]], [...C.CORE_FIELDS.slice(1), { sec: 0, key: 'pp', field: 'Passport No', ex: 'D' }], C.CORE_FIELDS.slice(0, 20),
      [{ sec: 1, key: 'n', field: 'Next of kin e-mail', ex: 'A' }, { sec: 13, key: 'ic', field: 'IC No', ex: 'B' }, { sec: 2, key: 'idx', field: 'Index (hidden)', ex: 'C' }]]),
    coreCoverage: list(C.coreCoverage, [...recs, { ...X.DSV_DPR, concerns: [], log: [{}] }, {}, { header: { no: '' } }]),
    ledger: list(C.ledger, [X.O2_AIR, ...Object.values(X.SAT.gas), X.DSV_DPR.consumables.MGO, X.DSV_DPR.consumables.FW, { opening: 10, used: 4 }, {},
      ...Array.from({ length: 8 }, () => ({ opening: int(0, 9000), received: int(0, 900), transferred: int(0, 90), used: int(0, 400), last7: Array.from({ length: int(0, 7) }, () => int(0, 500)) }))]),
    reportDay: list((i) => C.reportDay(i.cutoff, i.at), [{ cutoff: '2026-02-14' }, { cutoff: '2026-03-01', at: '00:00' }, { cutoff: '2028-02-29', at: '24:00' }, { cutoff: '2026-01-01', at: '6am' }, { cutoff: '2025-12-31', at: '23:59' }]),
    fileName: list(C.fileName, [{ prj: 'P1', vessel: 'DSV Petrel', doc: 'DPR-0113', cutoff: '2026-02-14', ext: 'xlsx' }, { prj: 'P2', vessel: ' HLV  Aurora ', doc: '2WLA', cutoff: '2027-03-01', rev: 3, ext: 'xlsm' }]),
    parseFileName: list(C.parseFileName, names),
    issue: list((i) => C.issue(i.revs, i.next), [{ revs: [], next: { sections: { 3: 'a' } } }, { revs: revs0, next: { reason: '', sections: { 3: 'x' } } }, { revs: revs0, next: { reason: 'r', sections: { 3: 'a', 5: 'b' } } },
      { revs: revs0, next: { reason: ' fix ', sections: { 3: 'a', 5: 'c', 7: 'n' } } }, { revs: revs0, next: { reason: 'drop', sections: { 3: 'a' } } }, { revs: [], next: { reason: 'r0', sections: {} } }]),
    sign: list((i) => C.sign(i.rev, i.sigs, i.roles), [{ rev: revs0[0], sigs: C.ROLES.map(role => ({ role, method: 'digital' })) }, { rev: { ...revs0[0], signed: true }, sigs: [] },
      { rev: revs0[0], sigs: [{ role: 'prepared', method: 'fax' }] }, { rev: revs0[0], sigs: [{ role: 'prepared', method: 'wet' }] }, { rev: revs0[0], sigs: [{ role: 'boss', method: 'wet' }] },
      { rev: { ...revs0[0], signoff: [{ role: 'prepared', method: 'digital', at: 'x' }] }, sigs: [{ role: 'OIM', method: 'wet' }, { role: 'CSR', method: 'digital' }], roles: C.HLV_ROLES }, { rev: revs0[0], sigs: [{ role: 'reviewed', method: 'wet' }], roles: C.HLV_ROLES },
      { rev: { ...revs0[0], signoff: [{ role: 'prepared', method: 'digital' }, { role: 'reviewed', method: 'wet' }] }, sigs: [{ role: 'prepared', method: 'wet' }] }]),
    toDate: list((i) => C.toDate(i.days, i.keys), [{ days: [{ no: 1, dives: 7, j: 3 }, { no: 2, dives: 8 }, { no: 3, dives: 6, j: 1 }], keys: ['dives', 'j'] }, { days: [], keys: ['x'] }]),
    parseCode: list(C.parseCode, [...codes, ' OP.LAY.WELD ', 'op.lay.weld', 'OP.LAY.WELD.X', 'OP..X', 'OP.L_A.X', 'OP.LAY.T2a', 'OPX.LAY.WELD']),
    classRollup: list(C.classRollup, logs),
    dayCheck: list(C.dayCheck, logs.filter(l => l.length < 40)),
    opMinutes: list((i) => C.opMinutes(i.log, i.prefix, i.opts), [{ log: X.PLV_DPR.log, prefix: 'OP.LAY', opts: { fromMin: 0, toMin: 720 } }, { log: X.PLV_DPR.log, prefix: 'OP.LAY', opts: { fromMin: 720, toMin: 1440 } },
      { log: X.PLV_DPR.log, prefix: 'OP' }, { log: X.DSV_DPR.log, prefix: 'OP.TIE.METRO', opts: { dayStart: '00:00' } }, ...logs.slice(8, 12).map(log => ({ log, prefix: 'OP.LAY', opts: { fromMin: 100, toMin: 900 } }))]),
    pickSource: list(C.pickSource, [[{ name: 'a', kind: 'pdf-image' }, { name: 'b', kind: 'pdf-text' }], [{ name: 'a', kind: 'pdf-image' }], [], [{ name: 'c', kind: 'xlsx' }, { name: 'd', kind: 'xlsx' }]]),
    diveLog: list((i) => D.diveLog(i.dives, i.opts), [{ dives: X.DIVES }, { dives: X.DIVES.slice(2, 6), opts: { minIntervalMin: 200, surdMin: 40, dayStart: '00:00' } }, { dives: [{ ...X.DIVES[0], lb: '06:30' }, { ...X.DIVES[1], table: 'in-water' }, { ...X.DIVES[2], rs: 'x' }] }, { dives: [] }]),
    satStatus: list(D.satStatus, [X.SAT, { ...X.SAT, date: '2026-02-23' }, { date: '2026-02-14' }]),
    spoolProgress: list(D.spoolProgress, [X.SPOOLS, [], Array.from({ length: 6 }, (_, k) => ({ sl: 'SL-0' + k, new: int(0, 9), installed: int(0, 9), removal: int(0, 3), removed: int(0, 3), cls: pick(['900#', '1500#', '600#']), gasket: pick(['R70', 'R71']), weight: int(0, 300) / 10, pct: int(0, 100), punch: int(0, 4) }))]),
    simopsConflicts: list((i) => D.simopsConflicts(i.dives, i.others, i.rules), [{ dives: [{ no: 'D-0418', zone: 'SL-03 PLEM end', from: 910, to: 950 }, { no: 'D-0419', zone: 'PB-04 riser zone', from: 0, to: 60 }, { no: 'D-1', zone: 'none', from: 0, to: 9 }],
      others: [{ unit: 'AHT Tern', zone: 'SL-03 PLEM end', from: 930, to: 1000 }, { unit: 'CSV Meridian', zone: 'PB-04 riser zone', from: 60, to: 90 }, { unit: 'CSV Meridian', zone: 'PB-04 riser zone', from: 59, to: 90 }], rules: X.SIMOPS_RULES }]),
    dsvKpis: list(D.dsvKpis, [{ log: X.DSV_DPR.log, dives: X.DIVES, spools: X.SPOOLS, ...X.DSV_KPI }, { log: [], dives: [], spools: [] }]),
    liftRegister: list((i) => H.liftRegister(i.lifts, i.opts), [{ lifts: X.LIFTS, opts: X.HLV_DAY }, { lifts: X.LIFTS, opts: { flagAt: 40 } },
      { lifts: Array.from({ length: 6 }, (_, k) => ({ id: 'L' + k, item: 'x', dry: int(1, 4000), rig: int(0, 200), daf: pick([1, 1.05, 1.1, 1.15, 1.25]), cont: int(0, 10), hook: 'main', radius: int(10, 60), cap: int(100, 5000),
        status: pick(['planned', 'ready', 'set']), set: pick([null, '2026-01-31 08:00', '2026-02-01 06:00']), coa: pick([null, 'C-1']) })), opts: X.HLV_DAY }]),
    setStatus: list((i) => H.setStatus(i.lift, i.status), [{ lift: X.LIFTS[4], status: 'ready' }, { lift: X.LIFTS[4], status: 'planned' }, { lift: X.LIFTS[3], status: 'set' }]),
    pileRegister: list(H.pileRegister, [X.PILES, []]),
    hookup: list(H.hookup, [X.HOOKUP]),
    weightedWbs: list((i) => H.weightedWbs(i), [X.PLATFORMS, [], [{ id: 'X', jacket: ['positioning', 'bogus'], piles: 12, topside: 0.01234 }]]),
    limitWindows: list((i) => H.limitWindows(i.forecast, i.limit), [...X.HLV_LIMITS.map(limit => ({ forecast: X.FORECAST, limit })), { forecast: [], limit: X.HLV_LIMITS[0] }, { forecast: X.FORECAST.slice(10, 13), limit: X.HLV_LIMITS[0] }]),
    goAt: list((i) => H.goAt(i.windows, i.at), [{ windows: [['2026-02-03 18:00', '2026-02-05 06:00']], at: '2026-02-04 05:00' }, { windows: [['2026-02-03 18:00', '2026-02-05 06:00']], at: '2026-02-05 06:00' }, { windows: [], at: '2026-02-04' }]),
    downtimeFlags: list(H.downtimeFlags, logs.slice(0, 7)),
    hlvKpis: list(H.hlvKpis, [{ lifts: X.LIFTS, piles: X.PILES, hookupRows: X.HOOKUP, platforms: X.PLATFORMS, log: X.HLV_DPR.log, day: X.HLV_DAY, campaign: X.HLV_CAMPAIGN }]),
    production: list((i) => P.production(i, i.opts), [{ ...X.PLV_SHIFTS, log: X.PLV_DPR.log }, { line: 'L3', laidBefore: 0, shifts: [{ shift: '06-18', joints: 5, fjc: 1, ndt: 1, accepted: 1, repairs: 0 }, { shift: 'odd', joints: 3, fjc: 0, ndt: 0, accepted: 0, repairs: 0 }], log: logs[9], opts: { jointDm: 120 } }, { line: 'L1', laidBefore: 9, shifts: [] }]),
    lineQuantity: list((i) => P.lineQuantity(i.versions, i.laid), [{ versions: X.LINE_VERSIONS, laid: X.LAID_0057 }, { versions: X.LINE_VERSIONS, laid: X.LAID_CLOSE }, { versions: [] }]),
    balanceDays: list((i) => P.balanceDays(i.balance, i.avg7, i.cutoff), [{ balance: 445, avg7: 61, cutoff: '2025-11-28 06:00' }, { balance: 10, avg7: 0, cutoff: '2025-11-28 06:00' }, { balance: 1000, avg7: 7, cutoff: '2025-12-31 23:00' }]),
    specialOps: list(P.specialOps, [X.SPECIAL_OPS, [{ type: 'A&R', abandon: 'x' }, { type: 'hot tap' }]]),
    anchorPattern: list((i) => P.anchorPattern(i.anchors, i.log), [{ anchors: X.ANCHORS, log: X.PLV_DPR.log }, { anchors: X.ANCHORS.slice(0, 2), log: [] }]),
    bdTotals: list(P.bdTotals, logs.slice(0, 12)),
    plvKpis: list(P.plvKpis, [{ versions: X.LINE_VERSIONS, laid: X.LAID_CLOSE, log: X.KESTREL_CLOSE_LOG, calendarH: 2424, dayJoints: X.KESTREL_DAY_JOINTS }, { versions: X.LINE_VERSIONS, laid: X.LAID_0057, log: X.PLV_DPR.log, calendarH: 24 }]),
    heronPrints: list(P.heronPrints, logs.slice(0, 12)),
    momItems: list(M.momItems, [...recs, {}]),
    saveAction: list(M.saveAction, [{ item: 1, text: 'x', owner: 'OCM', due: '2026-02-16' }, { item: 0, text: 'x', owner: 'OCM', due: '2026-02-16' }, { item: 2, text: ' ', owner: 'OCM', due: '2026-02-16' },
      { item: 2, text: 'x', owner: 'Mr X', due: '2026-02-16' }, { item: 9, text: 'x', owner: 'Planner', due: '2026-02-30' }, { item: 9, text: 'x', owner: 'Planner' }]),
    mom: list((i) => M.mom(i.no, i.register, i.changes), [{ no: 'MOM-0113', register: X.MOM_REGISTER, changes: X.MOM_CHANGES }, { no: 'MOM-0001', register: [] }]),
    templateCheck: list(M.templateCheck, [X.POB_TEMPLATES, [{ name: 't', columns: M.NEVER_COLUMNS }], [{ name: 'u', columns: ['Surname', 'IDcard', 'id no.', 'Medical condition', 'Medical', 'Address', 'Firstname', 'e-mail', 'Email', 'Mobile no', 'Ridge'] }]]),
    snapshotChecks: list((i) => M.snapshotChecks(i.roster, i.opts), [{ roster: X.POB_ROSTER, opts: { date: '2026-02-14', capacity: 80 } }, { roster: X.POB_ROSTER, opts: { date: '2026-02-01', capacity: 30 } },
      { roster: [...X.POB_ROSTER.slice(0, 3), { ...X.POB_ROSTER[0] }, { ref: 'P-0900', cert: 'expired', arrived: '2026-02-10', departed: null }, { ref: 'P-0901', cert: 'valid', arrived: null, departed: '2026-02-12' }, { ref: 'P-0902', cert: 'valid', arrived: '2026-02-01', departed: '2026-02-14' }], opts: { date: '2026-02-14', capacity: 80 } }]),
    newBook: list((i) => M.newBook(i.project, i.existing), [{ project: X.NEW_BOOK }, { project: X.NEW_BOOK, existing: ['P2-DSV_Petrel_POB_270301_R0.xlsx'] }, { project: { ...X.NEW_BOOK, prj: 'p 2' } },
      { project: { ...X.NEW_BOOK, tz: 'UTC+7' } }, { project: { ...X.NEW_BOOK, tz: '-15:00' } }, { project: { ...X.NEW_BOOK, cutoff: '25:00' } }, { project: { ...X.NEW_BOOK, first: '2027-02-30' } },
      { project: { ...X.NEW_BOOK, vessels: [{ name: 'Tug Alpha', profile: 'DSV air' }, { name: 'DSV Petrel', profile: 'DSV sat' }] } }, { project: { prj: 'P9', tz: '+05:45', cutoff: '00:00', first: '2026-01-01' } }]),
    reportSet: list(R.reportSet, [X.REPORT_SET, [...X.REPORT_SET.filter(x => x.no !== 'DPR-0040'), { ...X.REPORT_SET[0] }, { vessel: 'HLV Aurora', campaign: 'C1', no: 'DPR 41', revs: [] }, { vessel: 'HLV Aurora', campaign: 'C1' }],
      [{ vessel: 'DSV Petrel', campaign: 'C2', no: 'MOM-0003' }, { vessel: 'DSV Petrel', campaign: 'C2', no: 'MOM-0001', revs: [{ final: 'a.pdf' }] }, { vessel: 'AHT Tern', campaign: 'C1', no: 'DPR-0001', revs: [{ final: '' }] }, { no: 'DPR-0009' }], [],
      Array.from({ length: 12 }, () => ({ vessel: pick(['DSV Petrel', 'HLV Aurora']), campaign: pick(['C1', 'C2']), no: pick(['DPR', 'MOM', 'DPR']) + '-' + String(int(1, 9)).padStart(4, '0'), revs: r() < 0.3 ? [] : [{ rev: 0, final: r() < 0.5 ? 'x.pdf' : null }] }))]),
    reprint: list((i) => R.reprint(i.rev, i.now), [{ rev: X.REPORT_SET[3].revs[1], now: '2026-02-01 09:00' }, { rev: { rev: 0 }, now: '2026-02-01 09:00' }, { rev: { rev: 1, issuedAt: '', printedAt: 'old' }, now: 'n' }, { rev: { rev: 2 } }]),
    recordFinal: list((i) => R.recordFinal(i.rev, i.file), [{ rev: { rev: 1, signed: false }, file: 'a.pdf' }, { rev: { rev: 1, signed: true }, file: 'a.xlsx' }, { rev: { rev: 1, signed: true, final: null }, file: 'A.PDF' }, { rev: { rev: 1, signed: true } }, { rev: {}, file: 'a.pdf' }]),
    changedSince: list((i) => R.changedSince(i.today, i.yesterday), [{ today: { a: 1, b: [1, 2], c: 'x' }, yesterday: { a: 1, b: [1, 3], d: 0 } }, { today: {}, yesterday: {} }, { today: { z: null, y: { p: 1 }, B: 2 }, yesterday: { y: { p: 1 }, a: null } }]),
    spreadOn: list((i) => R.spreadOn(i.moves, i.date), [{ moves: X.SPREAD, date: '2026-02-02' }, { moves: X.SPREAD, date: '2026-01-31' }, { moves: X.SPREAD, date: '2026-02-21' }, { moves: X.SPREAD }, { moves: [{ name: 'X', onHire: '' }, { onHire: '2026-01-01', offHire: '2026-01-01', role: '', eta: '' }], date: '2026-01-01' }]),
    assetField: list((i) => R.assetField(i.tag, i.table), [{ tag: 'PB-04-xx', table: X.ASSET_TABLE }, { tag: 'PB-07-01', table: X.ASSET_TABLE }, { tag: 'Q', table: X.ASSET_TABLE }, { tag: ' sl-03 ', table: X.ASSET_TABLE }, { table: X.ASSET_TABLE }, { tag: 'PB-05', table: [{ prefix: '' }, { prefix: 'pb-05', field: 'b' }, { prefix: ' PB-0 ', field: 'a' }] }, { tag: 'A', table: [] }]),
    momHse: list((i) => R.momHse(i.prev, i.opts), [{ prev: X.PREV_HSE }, { prev: {} }, { prev: { sorc: { act: 1 }, manhours: { in500: 300 } } }, { prev: { sorc: { act: 2, safe: 1 }, manhours: { out500: 1000 }, ptw: [{ state: 'open' }, {}, { state: 'open' }] }, opts: { target: 500 } }, { prev: X.PREV_HSE, opts: {} }]),
    momCarry: list(R.momCarry, [X.MOM_CARRY, { permits: { open: 1, closed: 2 } }, {}, { permits: { open: 3, new: 0, closed: 3 }, spread: [{ vessel: 'V', mgo: { rob: 10, perDay: 3 }, fw: { perDay: 0 }, food: { rob: 5, perDay: -1 } }], stock: [{ item: 'I', used: [] }, { item: 'J', stock: 2, used: [5] }] }]),
    dprNumber: list(R.dprNumber, [{ prj: 'P1', vessel: 'DSV Petrel', day: 114, cutoff: '2026-02-15' }, { prj: 'P2', vessel: ' HLV  Aurora ', day: 7, cutoff: '2027-03-01', rev: 2, ext: 'pdf' }, { prj: 'P1', vessel: 'DSV Petrel', day: 12345, cutoff: '2026-02-15' }]),
    nextDpr: list((i) => R.nextDpr(i.existing, i.no), [{ existing: X.PETREL_DPRS, no: 'DPR-0115' }, { existing: X.PETREL_DPRS, no: 'DPR-0113' }, { existing: X.PETREL_DPRS, no: 'DPR-0114' }, { existing: [], no: 'DPR-0001' }, { existing: X.PETREL_DPRS, no: 'MOM-0114' },
      { existing: X.PETREL_DPRS, no: 'DPR-0100' }, { existing: ['DPR-0001', 'junk', 'DPR-0004'], no: 'DPR-0006' }, { no: 'DPR-0002' }, { existing: X.PETREL_DPRS }]),
    onBoard: list((i) => R.onBoard(i.register, i.date), [{ register: X.EQUIPMENT, date: '2026-02-14' }, { register: X.EQUIPMENT, date: '2026-02-12' }, { register: X.EQUIPMENT, date: '2026-02-11' }, { register: X.EQUIPMENT, date: '2026-02-15' }, { register: X.EQUIPMENT }, { register: [{ tag: 'T', arrive: '' }] }]),
    momHealth: list(R.momHealth, [X.PREV_HSE, {}, { health: {} }, { health: { drugAlcohol: { tests: 3, positive: 1 }, water: { samples: 0 }, medical: 0, hygiene: { findings: 2 } } }]),
    readForecast: list(R.readForecast, [X.FORECAST_TEXT, '', 'Hs wind\r\n2026-02-15 18:00 2 30\n2026-02-15 06:00 1,10\n2026-02-30 06:00 1 1\n2026-02-15 7am 1 1\n2026-02-15 06:00 -1 2\n2026-02-15 06:00 1\n\t2026-02-15;24:00;0.5;8.5 extra',
      '2026-02-15 06:00 1.2. 3', '2026-02-15 06:00 .5 3']),
    momWeather: list((i) => R.momWeather(i.slots, i.limits), [{ slots: R.readForecast(X.FORECAST_TEXT).slots, limits: X.WX_LIMITS }, { slots: [], limits: X.WX_LIMITS }, { slots: R.readForecast(X.FORECAST_TEXT).slots },
      { slots: R.readForecast(X.FORECAST_TEXT).slots, limits: [{ op: 'any' }, { op: 'hs only', hs: 1.6 }, { op: 'wind only', wind: 15 }, { op: 'none', hs: 0, wind: 0 }] }]),
    signTable: list((i) => R.signTable(i.rev, i.roles), [{ rev: { signoff: [{ role: 'prepared', method: 'digital', at: '2026-02-15 09:10' }] } }, { rev: {} }, { rev: { signoff: [{ role: 'prepared', method: 'wet' }, { role: 'OIM', method: 'digital', at: '' }, { role: 'CSR', method: 'digital', at: 'x' }] }, roles: C.HLV_ROLES },
      { rev: { signoff: [{ role: 'OIM' }] }, roles: C.HLV_ROLES }]),
    momCargo: list((i) => R.momCargo(i.manifest, i.today), [{ manifest: X.CARGO, today: '2026-02-15' }, { manifest: X.CARGO, today: '2026-02-14' }, { manifest: [], today: '2026-03-01' }, { today: '2026-03-01' },
      { manifest: [{ date: '2026-02-28', dir: 'in', item: 'A', qty: 1, t: 0.15 }, { date: '2026-02-28', dir: 'in', item: 'B', t: 0.15 }, { date: '2026-03-01', dir: 'IN', item: 'C', qty: 2 }, { date: '2026-03-01', dir: 'out' }], today: '2026-03-01' }, { manifest: X.CARGO, today: 'x' }]),
    momBullets: list(R.momBullets, [X.SUBCON, [], [{ party: ' A ', text: ' a ' }, { party: 'A', text: 'a' }, { party: '', text: 'x' }, { party: 'B', text: '  ' }, { party: 'B', text: 'b' }, { party: 'A', text: 'c' }, { text: 'y' }, { party: 7, text: 8 }]]),
    momAob: list((i) => R.momAob(i.concerns, i.carried), [{ concerns: X.DSV_DPR.concerns, carried: X.AOB_CARRIED }, {}, { concerns: [{ text: 'a', mom: true }, { text: 'a', mom: true }, { text: 'b' }, { text: 'c', mom: 1 }], carried: [{ text: 'c' }, { text: 'd', closed: true }, {}] }]),
  };
}
