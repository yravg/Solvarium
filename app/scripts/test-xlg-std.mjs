// XLG-140..159 report standard (boards 56-60): src/analysis/xlg/stdCore.js, stdDsv.js, stdHlv.js, stdPlv.js, stdMomPob.js on the synthetic
// data of stdDemo.js. Every expected number is the card's "Done when" (docs/plans/xlg-field.prd.md section 12), hand-computed in the comments.
import * as C from '../src/analysis/xlg/stdCore.js';
import * as D from '../src/analysis/xlg/stdDsv.js';
import * as H from '../src/analysis/xlg/stdHlv.js';
import * as P from '../src/analysis/xlg/stdPlv.js';
import * as M from '../src/analysis/xlg/stdMomPob.js';
import * as X from '../src/analysis/xlg/stdDemo.js';
import * as V from '../src/analysis/xlg/stdView.js';
import * as R from '../src/analysis/xlg/stdReports.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  got ${JSON.stringify(a)} want ${JSON.stringify(b)}`));

// ---- XLG-140 DPR core: 33 fields once, 14 sections, each vessel type's DPR fills it, opening + in - out = ROB
const cc = C.coreCheck();
eq([cc.fields, cc.sections, cc.ok], [33, 14, true], 'XLG-140 33 core fields, each once, in 14 sections 0-13');
eq(C.coreCheck([...C.CORE_FIELDS, C.CORE_FIELDS[0]]).duplicates, ['no'], 'XLG-140 a field listed twice is reported');
for (const r of [X.DSV_DPR, X.HLV_DPR, X.PLV_DPR]) eq(C.coreCoverage(r), { missing: [], ok: true }, `XLG-140 ${r.header.vessel} ${r.header.no} (${r.header.type}) maps to every core field`);
eq(C.coreCoverage({ ...X.DSV_DPR, concerns: [] }).missing, ['concerns'], 'XLG-140 an empty block is a missing field');
eq(C.HSE_COUNTERS.length, 14, 'XLG-140 HSE has 14 counters');
for (const r of [X.DSV_DPR, X.HLV_DPR, X.PLV_DPR]) {
  const l = C.ledger(r.consumables.MGO), f = C.ledger(r.consumables.FW);
  ok(l.rob === l.opening + l.received - l.transferred - l.used && l.rob === 495 && f.rob === 399, `XLG-140 ${r.header.vessel} MGO 412 + 120 - 15 - 22 = 495, FW 380 + 60 - 41 = 399`);
  eq([l.cover, f.cover], [r.endurance.MGO, r.endurance.FW], `XLG-140 ${r.header.vessel} endurance = ROB / 7-day use (22.6 d MGO, 9.8 d FW)`);
}
eq(C.ledger({ opening: 10, used: 4 }).cover, null, 'XLG-140 no use history gives no endurance');

// ---- XLG-141 cut-off and file naming
const rd = C.reportDay('2026-02-14');
eq([rd.label, rd.from, rd.to, rd.issueBy, rd.signBy], ['13 Feb 06:00 - 14 Feb 06:00', '2026-02-13 06:00', '2026-02-14 06:00', '2026-02-14 12:00', '2026-02-15 18:00'],
  'XLG-141 DPR-0113 covers 13 Feb 06:00 - 14 Feb 06:00, issue by 12:00, sign by 15 Feb 18:00');
eq(C.reportDay('2026-02-14', '6am').ok, false, 'XLG-141 a bad cut-off clock is refused');
eq(C.fileName({ prj: 'P1', vessel: 'DSV Petrel', doc: 'DPR-0113', cutoff: '2026-02-14', rev: 0, ext: 'xlsx' }), 'P1-DSV_Petrel_DPR-0113_260214_R0.xlsx', 'XLG-141 file name from its parts');
eq(C.parseFileName('P1-HLV_Aurora_2WLA_260201_R1.xlsm'), { ok: true, prj: 'P1', vessel: 'HLV Aurora', doc: '2WLA', cutoff: '2026-02-01', rev: 1, ext: 'xlsm' }, 'XLG-141 2WLA name parses');
eq(C.parseFileName('P1-DSV_Petrel_MOM-0113_260214_R0.docx').doc, 'MOM-0113', 'XLG-141 MOM name parses');
eq(C.parseFileName('P1-DSV_Petrel_DPR-0113_260214_R0 (23).xlsx'), { ok: false, reason: 'browser copy' }, 'XLG-141 "(23)" copy refused');
eq(C.parseFileName('P1-DSV_Petrel_DPR-0113_260214_R0_signed.pdf'), { ok: false, reason: 'signed suffix' }, 'XLG-141 "_signed" refused');
eq(C.parseFileName('P1-DSV_Petrel_DPR-0113_260214_REV1.xlsx').reason, 'REV suffix', 'XLG-141 "_REV1" refused');
eq(C.parseFileName('P1-DSV_Petrel_DPR-0113_260214_R0_JD.xlsx').reason, 'initials', 'XLG-141 initials refused');
eq(C.parseFileName('P1-DSV_Petrel_DPR-0113_261314_R0.xlsx').reason, 'bad date', 'XLG-141 month 13 refused');

// ---- XLG-142 revision and sign-off
let rv = C.issue([], { sections: { 3: 'log v1', 5: 'dives v1' } });
ok(rv.ok && rv.revs[0].rev === 0, 'XLG-142 R0 issues without a reason');
eq(C.issue(rv.revs, { reason: ' ', sections: { 3: 'log v2', 5: 'dives v1' } }), { ok: false, reason: 'reason required' }, 'XLG-142 R1 without a reason cannot be issued');
eq(C.issue(rv.revs, { reason: 'typo', sections: { 3: 'log v1', 5: 'dives v1' } }), { ok: false, reason: 'nothing changed' }, 'XLG-142 a no-change reissue is blocked');
const signed = C.sign(rv.revs[0], [{ role: 'prepared', method: 'digital' }, { role: 'reviewed', method: 'digital' }, { role: 'acknowledged', method: 'wet' }]);
ok(signed.ok && signed.rev.signed && !C.canEdit(signed.rev), 'XLG-142 R0 signed by the 3 roles is read-only');
eq(C.sign(signed.rev, [{ role: 'prepared', method: 'digital' }]), { ok: false, reason: 'signed revision is locked' }, 'XLG-142 a signed revision takes no more signatures');
eq(C.sign(rv.revs[0], [{ role: 'prepared' }]).reason, 'role and method required', 'XLG-142 a signature needs its method');
ok(C.sign(rv.revs[0], [{ role: 'prepared', method: 'digital' }]).rev.signed === false, 'XLG-142 one role is not a signed revision');
const r1 = C.issue([signed.rev], { reason: 'WX row recoded', sections: { 3: 'log v2', 5: 'dives v1' } });
ok(r1.ok && r1.revs[1].rev === 1 && r1.revs[0].superseded && !C.canEdit(r1.revs[0]) && C.canEdit(r1.revs[1]), 'XLG-142 R1 with a reason supersedes R0');
eq(r1.revs[1].changed, [3], 'XLG-142 R1 lists the changed section');
const days = [{ no: 112, dives: 7 }, { no: 113, dives: 8 }, { no: 114, dives: 6 }];
const t0 = C.toDate(days, ['dives']), t1 = C.toDate([days[0], { no: 113, dives: 9 }, days[2]], ['dives']);
eq([t0[2].dives, t1[2].dives], [{ today: 6, previous: 15, toDate: 21 }, { today: 6, previous: 16, toDate: 22 }], 'XLG-142 a revision of day N re-totals day N+1 (previous never typed)');

// ---- XLG-143 one code tree
eq(C.CLASSES.map(c => c.code), ['OP', 'WX', 'SBO', 'SBC', 'BD', 'MD'], 'XLG-143 6 classes = the charter categories');
eq(C.parseCode('OP.TIE.FLANGE'), { cls: 'OP', op: 'TIE', sub: 'FLANGE' }, 'XLG-143 CLASS.OP.SUB parses');
eq([C.parseCode('XX.TIE.FLANGE'), C.parseCode('OP.TIE')], [null, null], 'XLG-143 unknown class or missing part is not a code');
const pr = C.classRollup(X.PETREL_CAMPAIGN);
eq(pr.hours, { OP: 1890, WX: 312, SBO: 236, SBC: 98, BD: 64, MD: 136 }, 'XLG-143 DSV Petrel log rolls up OP 1,890 WX 312 SBO 236 SBC 98 BD 64 MD 136');
eq([pr.total, X.PETREL_CAMPAIGN.length > 114], [2736, true], 'XLG-143 2,736 h (114 days)');
const hc = C.classRollup(X.HLV_LOG_CLASSES), pc = C.classRollup(X.PLV_LOG_CLASSES);
ok(!hc.unknown.length && !pc.unknown.length && Object.keys(hc.hours).join() === Object.keys(pr.hours).join() && Object.keys(pc.hours).join() === Object.keys(pr.hours).join(),
  'XLG-143 an HLV and a PLV log use the same 6 classes');
eq(C.classRollup([{ from: '06:00', to: '07:00', code: 'LAY.WELD' }]).unknown, ['LAY.WELD'], 'XLG-143 a code outside the tree is listed');
for (const r of [X.DSV_DPR, X.HLV_DPR, X.PLV_DPR]) ok(C.dayCheck(r.log).ok, `XLG-143 ${r.header.no} time log: 24.0 h per stream, no gap, no overlap`);
const gap = C.dayCheck([{ stream: 'main', from: '06:00', to: '12:00' }, { stream: 'main', from: '13:00', to: '06:00' }]);
eq([gap.ok, gap.streams[0].gaps, gap.streams[0].min], [false, 1, 1380], 'XLG-143 a 1 h gap fails the day');
eq(C.dayCheck([{ stream: 'main', from: '06:00', to: '13:00' }, { stream: 'main', from: '12:00', to: '06:00' }]).streams[0].overlaps, 1, 'XLG-143 an overlap fails the day');

// ---- XLG-144 extraction class
eq(cc.byClass, { A: 23, B: 9, C: 1 }, 'XLG-144 every core field carries a class: A 23, B 9, C 1');
eq(cc.identity, [], 'XLG-144 no identity field exists in the template');
ok(!C.coreCheck([...C.CORE_FIELDS, { sec: 9, key: 'pax', field: 'Passport No', ex: 'A' }]).ok, 'XLG-144 a passport field fails the check');
eq(C.pickSource([{ name: 'a.pdf', kind: 'pdf-image' }, { name: 'a.pdf', kind: 'pdf-text' }, { name: 'a.xlsx', kind: 'xlsx' }]).kind, 'xlsx', 'XLG-144 native xlsx before PDF before OCR');
eq(C.pickSource([{ name: 'a.pdf', kind: 'pdf-image' }]), { name: 'a.pdf', kind: 'pdf-image', manual: true }, 'XLG-144 an image-only scan alone is manual entry');

// ---- XLG-145 air diving block
const dl = D.diveLog(X.DIVES);
eq([dl.totals.dives, dl.totals.bottom, dl.totals.inWaterH, dl.totals.maxDepth, dl.totals.surdRuns, dl.totals.surd], [8, 226, 5.1, 46.8, 8, 496],
  'XLG-145 8 dives give 226 bottom min, 5.1 diver in-water h, max 46.8 m, 8 SurD runs 496 min');
eq(dl.perDiver.map(p => [p.diver, p.dives, p.inWater, p.surd, p.standby, p.interval]), [['Diver 02', 1, 40, 62, 2, null], ['Diver 03', 2, 75, 124, 1, 670],
  ['Diver 05', 2, 78, 124, 2, 747], ['Diver 06', 1, 40, 62, 1, null], ['Diver 08', 2, 73, 124, 2, 1002]], 'XLG-145 diver hours per diver (intervals 11 h 10, 12 h 27, 16 h 42 past midnight)');
eq(D.diveLog([{ ...X.DIVES[0], lb: '06:30' }]).errors, ['D-0412'], 'XLG-145 L/B before R/B is an error, not a dive');
ok(X.DIVES.every(d => /^Diver \d\d$/.test(d.diver)), 'XLG-145 divers are role IDs');

// ---- XLG-146 SAT variant and the gas ledger
const sat = D.satStatus(X.SAT);
eq([sat.bellToday, sat.bellToDate], [2, 61], 'XLG-146 DSV Shearwater 2 / 61 bell runs');
eq(sat.bellMinToday, 465 + 475, 'XLG-146 bell run time = lock on - lock off (7 h 45 + 7 h 55 past midnight)');
eq([sat.teams[0].days, sat.teams[0].warn, sat.maxDays], [19, false, 28], 'XLG-146 team A 19 days in sat, warning at 28');
eq(sat.teams[2].decomp, { day: 3, of: 4 }, 'XLG-146 team C decompression day 3 of 4');
ok(D.satStatus({ ...X.SAT, date: '2026-02-23' }).teams[0].warn, 'XLG-146 day 28 raises the warning');
const he = C.ledger(X.SAT.gas['Heliox 5 %']), o2 = C.ledger(X.O2_AIR);
eq([he.rob, he.cover], [41200, 9.4], 'XLG-146 heliox 5 %: 40,500 + 5,100 - 4,400 = 41,200 m3, 9.4 d cover');
eq([o2.rob, o2.cover], [1628, 7.7], 'XLG-146 5E O2: 1,840 + 0 - 212 = 1,628 m3, 7.7 d');
eq(Object.keys(X.SAT.gas), ['O2', 'Heliox 2 %', 'Heliox 5 %', 'Heliox 13 %', 'Heliox 20 %'], 'XLG-146 5E lists O2 and heliox 2 / 5 / 13 / 20 %');

// ---- XLG-147 spools and SIMOPS
const sp = D.spoolProgress(X.SPOOLS);
eq([sp.total.installed, sp.total.new, sp.total.removed, sp.total.removal, sp.total.earned, sp.total.weight, sp.total.pct], [27, 30, 6, 6, 84.0, 92.5, 90.8],
  'XLG-147 5 sealines: 27 / 30 installed, 6 / 6 removed, 84.0 of 92.5 d earned = 90.8 %');
eq(sp.rows.map(r => r.earned), [16, 24.5, 16.3, 15.5, 11.7], 'XLG-147 earned per sealine (22.0 x 74 % = 16.3, 14.5 x 81 % = 11.7)');
ok(sp.rows.every(r => r.gasketOk) && !D.spoolProgress([{ ...X.SPOOLS[3], gasket: 'R70' }]).rows[0].gasketOk, 'XLG-147 1500# takes R71, 900# R70');
const cf = D.simopsConflicts([{ no: 'D-0418', zone: 'SL-03 PLEM end', from: 910, to: 950 }], [{ unit: 'AHT Tern', zone: 'SL-03 PLEM end', from: 930, to: 1000 }, { unit: 'CSV Meridian', zone: 'SL-03 PLEM end', from: 900, to: 960 }], X.SIMOPS_RULES);
eq(cf.map(c => c.unit), ['AHT Tern'], 'XLG-147 a dive under anchor handling is a SIMOPS conflict, an unlisted unit is not');

// ---- XLG-148 DSV KPIs
const dk = D.dsvKpis({ log: X.DSV_DPR.log, dives: X.DIVES, spools: X.SPOOLS, ...X.DSV_KPI });
eq([dk.divesToday, dk.divesToDate, dk.inWaterH, dk.installed, dk.removed, dk.pct, dk.forecast, dk.op, dk.wx, dk.punch],
  [8, 419, 5.1, 27, 6, 90.8, '2026-02-28 10:00', 21, 3, 5], 'XLG-148 KPI card: 8 / 419 dives, 5.1 h, 27 / 30, 6 / 6, 90.8 %, 28 Feb 10:00, OP / WX 21.0 / 3.0 h, 5 punch');
ok(dk.pct === sp.total.pct && dk.inWaterH === dl.totals.inWaterH, 'XLG-148 the card reads the same block functions');

// ---- XLG-149 lift register
const lr = H.liftRegister(X.LIFTS, X.HLV_DAY), ts = lr.rows.find(r => r.id === 'L-PB06-TS');
eq([ts.hookLoad, ts.util, ts.flag, ts.blocked], [3247, 90.2, true, true], 'XLG-149 L-PB06-TS (2,850 + 95) x 1.05 x 1.05 = 3,247 t, 90.2 % of 3,600 t flagged, blocked');
eq(lr.rows.map(r => r.hookLoad), [50, 181, 168, 181, 3247], 'XLG-149 hook loads computed');
eq(H.setStatus(X.LIFTS[4], 'ready'), { ok: false, reason: 'MWS certificate of approval required' }, 'XLG-149 cannot turn "ready" without SD-COA');
ok(H.setStatus({ ...X.LIFTS[4], coa: 'SD-COA-064' }, 'ready').ok, 'XLG-149 ready once its CoA is linked');
eq(lr.today, { lifts: 3, dry: 326, hook: 399 }, 'XLG-149 3 lifts today, 326 t dry, 399 t hook');

// ---- XLG-150 piles and hook-up
const pl = H.pileRegister(X.PILES);
eq([pl.driven, pl.piles, pl.refusals], [4, 8, ['P3']], 'XLG-150 PB-06 counts 4 / 8 driven, refusal on P3');
eq(pl.steps.drive, { C: 4, P: 1, L: 3 }, 'XLG-150 drive step C / P / L');
const hu = H.hookup(X.HOOKUP);
eq([hu[0].done, hu[0].applicable, hu[0].pct, hu[0].openItems], [297, 338, 87.9, 23], 'XLG-150 PB-04 297 / 338 steps = 87.9 %, 23 items open');
eq(hu[1].pct, 72.4, 'XLG-150 PB-05 220 / 304 = 72.4 %');

// ---- XLG-151 weighted WBS and limits
const wb = H.weightedWbs(X.PLATFORMS);
eq(wb.rows.map(r => [r.id, r.jacket, r.topside, r.pct]), [['PB-03', 0.194, 0.056, 100], ['PB-04', 0.194, 0.0485, 97], ['PB-05', 0.194, 0.031, 90], ['PB-06', 0.094, 0, 37.6]],
  'XLG-151 platform = jacket 0.194 + topside 0.056 (PB-06 jacket 0.039 + 5 piles x 0.011)');
eq([wb.jacket, wb.topside, wb.pct], [0.676, 0.1355, 81.2], 'XLG-151 the 4 platforms give 0.8115 = 81.2 %');
const win = H.limitWindows(X.FORECAST, X.HLV_LIMITS[0]);
eq(win, [['2026-02-03 18:00', '2026-02-05 06:00']], 'XLG-151 topside lift goes only inside 03 Feb 18:00 - 05 Feb 06:00');
eq([H.goAt(win, '2026-02-04 05:00'), H.goAt(win, '2026-02-03 12:00'), H.goAt(win, '2026-02-05 06:00')], [true, false, false], 'XLG-151 go 04 Feb 05:00, no-go outside');

// ---- XLG-152 HLV KPIs and the Condor 2026 flags
const cd = H.downtimeFlags(X.CONDOR_2025);
eq([cd.total, cd.weather, cd.weatherPct], [1150, 870, 75.7], 'XLG-152 Condor 2025 re-totals to 1,150 h with 870 h weather (75.7 %)');
eq([cd.critical, cd.nonCritical, cd.agreed, cd.notAgreed], [960, 190, 790, 80], 'XLG-152 critical / non-critical 960 / 190, weather agreed / not agreed 790 / 80');
const hk = H.hlvKpis({ lifts: X.LIFTS, piles: X.PILES, hookupRows: X.HOOKUP, platforms: X.PLATFORMS, log: X.HLV_DPR.log, day: X.HLV_DAY, campaign: X.HLV_CAMPAIGN });
eq([hk.lifts, hk.dry, hk.driven, hk.campaignDriven, hk.hPerPile, hk.hookupOpen[0], hk.utilisation, hk.pct, hk.next], [3, 326, 4, 28, 15.6, 23, 82, 81.2, { id: 'L-PB06-TS', util: 90.2 }],
  'XLG-152 KPI card: 3 lifts 326 t, 4 / 8 and 28 / 32 piles, 15.6 h per pile, 23 open, 82 %, 81.2 %, next PB-06 TS 90.2 %');

// ---- XLG-153 production and line quantity
const pd = P.production({ ...X.PLV_SHIFTS, log: X.PLV_DPR.log });
eq(pd.rows.map(r => [r.joints, r.metres, r.kpFrom, r.kpTo, r.prodH, r.jph]), [[41, 500.2, 6.515, 7.015, 11.2, 3.7], [37, 451.4, 7.015, 7.466, 10.6, 3.5]],
  'XLG-153 shifts: 41 j 500.2 m KP 6.515-7.015 11.2 h 3.7 j/h; 37 j 451.4 m to 7.466, 10.6 h 3.5 j/h');
eq([pd.day.joints, pd.day.metres, pd.day.kpTo, pd.day.prodH, pd.day.jph], [78, 951.6, 7.466, 21.8, 3.6], 'XLG-153 L2 shows 78 joints, 951.6 m, KP 7.466');
ok(X.PLV_SHIFTS.shifts.every(s => !('metres' in s) && !('kpTo' in s)), 'XLG-153 nothing typed but joints');
const lq = P.lineQuantity(X.LINE_VERSIONS, X.LAID_0057), l2 = lq.rows.find(r => r.line === 'L2');
eq([l2.joints, l2.versions, l2.balance, l2.laidKm, l2.perDay, l2.layDays], [1057, [1060, 1057], 445, 7.466, 47, 13], 'XLG-153 L2 1,057 joints (was 1,060), 445 to go, 47 j / lay day');
eq([lq.total.joints, lq.total.km, lq.total.laid, lq.total.laidKm, lq.total.balance, lq.total.laidPct], [2602, 31.744, 1096, 13.371, 1506, 42], 'XLG-153 L1-L4 2,602 joints, 31.744 km, 1,096 laid (42 %)');
eq(P.balanceDays(445, X.PLV_AVG7, '2025-11-28 06:00'), { days: 7.3, forecast: '2025-12-05' }, 'XLG-153 L2 balance 7.3 d at 61 j/d, fc 05 Dec');

// ---- XLG-154 NDT / repair and special operations
eq([lq.total.repairs, lq.total.rate], [22, 2.0], 'XLG-154 repair rate 22 / 1,096 = 2.0 % at this cut-off');
eq(P.lineQuantity(X.LINE_VERSIONS, X.LAID_CLOSE).total.rate, 1.8, 'XLG-154 47 / 2,602 = 1.8 % at close');
eq([lq.rows[0].rate, l2.rate], [2.7, 1.5], 'XLG-154 per line L1 13 / 484 = 2.7 %, L2 9 / 612 = 1.5 %');
const so = P.specialOps(X.SPECIAL_OPS);
eq([so.every(o => o.known), so[1].hours], [true, 31.5], 'XLG-154 special operations typed, A&R 14 Nov 02:10 - 15 Nov 09:40 = 31.5 h');
eq(P.specialOps([{ type: 'hot tap' }])[0].known, false, 'XLG-154 an unknown operation type is flagged');

// ---- XLG-155 anchors and BD sub-codes
const an = P.anchorPattern(X.ANCHORS, X.PLV_DPR.log);
eq(an.filter(a => a.runs.length).map(a => [a.id, a.runs[0].by, a.runs[0].at]), [['A3', 'AHT Tern', '03:10'], ['A4', 'AHT Tern', '04:40']], 'XLG-155 A3 and A4 runs by AHT Tern from the log, nothing typed');
eq([an.length, an.filter(a => a.status === 'deployed').length], [8, 6], 'XLG-155 8-point mooring, 6 deployed with no change');
const bd = P.bdTotals(X.KESTREL_CLOSE_LOG);
eq([bd.bySub, bd.total, bd.unknown], [{ TENS: 110, ANCH: 90, REP: 60 }, 260, []], 'XLG-155 PLB breakdowns total under BD: TENS 110 + ANCH 90 + REP 60 = 260 h');
eq(bd.total, C.classRollup(X.KESTREL_CLOSE_LOG).hours.BD, 'XLG-155 BD sub-codes sum to the common class');
eq(P.bdTotals([{ from: '06:00', to: '07:00', code: 'BD.GEN.MAIN' }]).unknown, ['BD.GEN.MAIN'], 'XLG-155 a sub-code outside the PLB list is flagged');

// ---- XLG-156 PLV KPIs and the Heron rule
const pk = P.plvKpis({ versions: X.LINE_VERSIONS, laid: X.LAID_CLOSE, log: X.KESTREL_CLOSE_LOG, calendarH: 101 * 24, dayJoints: X.KESTREL_DAY_JOINTS });
eq([pk.perDay, pk.peak, pk.rate, pk.downtimePct, pk.weatherPct], [[30, 47, 44, 52], 78, 1.8, 18.2, 1.6], 'XLG-156 Kestrel close 30 / 47 / 44 / 52 j/d, peak 78, 1.8 %, 18.2 % and 1.6 %');
const hp = P.heronPrints(X.PLV_DPR.log);
ok(hp.same && hp.total === C.classRollup(X.PLV_DPR.log).total, 'XLG-156 Heron: one record, the Operator layout and the coded table give the same total');
eq(hp.coded.find(c => c.sub === 'T2'), { code: 'BD', wpk: 'TENS', sub: 'T2', hours: 0.3 }, 'XLG-156 coded table: Code > WPK > SubCode = CLASS.OP.SUB');

// ---- XLG-157 MOM
eq(M.momNo('DPR-0113'), 'MOM-0113', 'XLG-157 MOM no = DPR no');
const mm = M.mom('MOM-0113', X.MOM_REGISTER, X.MOM_CHANGES), act = (id) => mm.actions.find(a => a.id === id);
eq([act('A-0109-03').status, act('A-0109-03').carried, act('A-0111-02').status], ['open', true, 'closed'], 'XLG-157 MOM-0113 shows A-0109-03 carried open and A-0111-02 closed');
eq(mm.refused, [{ text: 'update the SL-05 metrology report', reason: 'owner role required' }], 'XLG-157 an action without an owner role cannot be saved');
eq(M.saveAction({ item: 1, text: 'x', owner: 'Mr X', due: '2026-02-16' }).reason, 'owner role required', 'XLG-157 a person as owner is refused');
eq(mm.actions.filter(a => !a.carried).map(a => a.id), ['A-0113-01', 'A-0113-02'], 'XLG-157 new actions numbered from the MOM');
ok(!act('A-0110-01'), 'XLG-157 an action closed earlier does not carry');
eq(mm.items.filter(i => i.open + i.closed + i.new + i.carried).map(i => [i.no, i.open, i.closed, i.new, i.carried]), [[1, 1, 0, 1, 0], [2, 1, 0, 1, 0], [5, 0, 1, 0, 1], [8, 1, 0, 0, 1]],
  'XLG-157 item counts open / closed / new / carried');
const mi = M.momItems(X.DSV_DPR);
eq([mi.length, mi[1].value, mi[6].value], [9, 'WX 3 h', 'POB 78 · in 4 / out 2'], 'XLG-157 9 fixed items filled from the DPR of the same cut-off');

// ---- XLG-158 POB without identity data
eq([M.POB_COLUMNS.length, M.templateCheck(M.POB_COLUMNS.map(c => ({ name: 'std', columns: [c.column] }))).ok, M.templateCheck(X.POB_TEMPLATES).ok], [10, true, true], 'XLG-158 the 10 kept columns and the templates hold no identity column');
eq(M.templateCheck([{ name: 't', columns: M.NEVER_COLUMNS }]).identity.length, 5, 'XLG-158 name, DOB, passport, client ID and medical are each refused');
const rp = M.readPob(X.OLD_DPR_SHEETS, '2025-11-28');
eq([rp.read, rp.skipped, rp.rows.map(r => r.id)], [['POB'], [{ sheet: 'Embarkation POB', why: 'hidden' }], ['P-0412', 'P-0413']], 'XLG-158 the hidden embarkation sheet of an old DPR is skipped');
const sc = M.snapshotChecks(X.POB_ROSTER, { date: '2026-02-14', capacity: 80 });
eq([sc.pob, sc.blocksIssue, sc.checks.map(c => c.pass)], [78, false, [true, true, true, true]], 'XLG-158 4 snapshot checks pass at 78 / 80');
const bad = M.snapshotChecks([...X.POB_ROSTER, { ...X.POB_ROSTER[0] }, { ref: 'P-0900', cert: 'expired', arrived: '2026-02-10', departed: null }, { ref: 'P-0901', cert: 'valid', arrived: null, departed: '2026-02-12' }], { date: '2026-02-14', capacity: 80 });
eq(bad.checks.map(c => [c.id, c.pass, c.detail]), [['duplicate', false, ['P-0400']], ['expired', false, ['P-0900']], ['capacity', true, ['80 / 80']], ['noArrival', false, ['P-0901']]],
  'XLG-158 duplicate ref, expired cert and departure without arrival fail');
ok(bad.blocksIssue, 'XLG-158 a failed check blocks the issue');
ok(!M.snapshotChecks(X.POB_ROSTER, { date: '2026-02-14', capacity: 70 }).checks[2].pass, 'XLG-158 POB above capacity fails');

// ---- XLG-159 New book
const nb = M.newBook(X.NEW_BOOK);
eq([nb.ok, nb.files.length, nb.lanes], [true, 12, ['CSV Meridian', 'AHT Tern']], 'XLG-159 P2 writes exactly 12 files, lane-only vessels get none');
eq(nb.files.filter(f => f.vessel === 'HLV Aurora').map(f => f.name), ['P2-HLV_Aurora_DPR-0001_270301_R0.xlsx', 'P2-HLV_Aurora_MOM-0001_270301_R0.docx', 'P2-HLV_Aurora_POB_270301_R0.xlsx',
  'P2-HLV_Aurora_BOOK_270301_R0.xlsx'], 'XLG-159 names P2-<VSL>_<DOC>_270301_R0');
ok(nb.files.every(f => /^P2-[A-Z]{3}_[A-Za-z]+_[A-Z0-9-]+_270301_R0\.(xlsx|docx)$/.test(f.name) && C.parseFileName(f.name).ok), 'XLG-159 every file follows the naming rule');
const again = M.newBook(X.NEW_BOOK, ['P2-DSV_Petrel_POB_270301_R0.xlsx']);
eq([again.files.length, again.skipped.map(f => f.name)], [11, ['P2-DSV_Petrel_POB_270301_R0.xlsx']], 'XLG-159 an existing file is never overwritten');
eq([M.newBook({ ...X.NEW_BOOK, prj: 'p 2' }).ok, M.newBook({ ...X.NEW_BOOK, tz: 'UTC+7' }).ok, M.newBook({ ...X.NEW_BOOK, first: '2027-02-30' }).ok], [false, false, false], 'XLG-159 bad project code, zone or first cut-off refused');

// ---- F134 window model (stdView.js): every tab reads the cores on the samples
const cv = V.coreView('DSV');
eq([cv.fields.length, cv.check.ok, cv.coverage.ok, cv.day.label, cv.file], [33, true, true, '13 Feb 06:00 - 14 Feb 06:00', 'P1-DSV_Petrel_DPR-0113_260214_R0.xlsx'], 'F134 core tab: 33 fields, check and coverage, report day, file name');
ok(['HLV', 'PLV'].every(k => V.coreView(k).coverage.ok), 'F134 core tab: HLV and PLV samples cover the core');
const dv = V.dsvView(), hv = V.hlvView(), pv = V.plvView(), mv = V.momView();
eq([dv.totals.bottom, dv.spools.total.installed], [226, 27], 'F134 DSV tab: bottom time 226 min, 27 spools installed');
eq([hv.wbs.pct, hv.condor.total], [81.2, 1150], 'F134 HLV tab: weighted WBS 81.2 %, Condor 1150 h');
eq([pv.day.joints, pv.close.perDay], [78, [30, 47, 44, 52]], 'F134 PLV tab: 78 joints on the day, close-out joints per day');
eq([mv.no, mv.items.length, mv.pob.read], ['MOM-0113', 9, ['POB']], 'F134 MOM tab: MOM-0113, 9 items, only the POB sheet read');

// --- XLG-160..164 report numbers, spread, MOM carry-over (stdReports.js)
{
const RS = R.reportSet(X.REPORT_SET);
eq([RS.noFinal, RS.groups[0].first, RS.groups[0].last, RS.groups[0].gaps], [['DPR-0038'], 'DPR-0035', 'DPR-0042', []], 'XLG-160: the set flags DPR-0038 without a final');
const gap = R.reportSet([...X.REPORT_SET.filter(r => r.no !== 'DPR-0040'), { ...X.REPORT_SET[0] }, { vessel: 'HLV Aurora', campaign: 'C1', no: 'DPR 41', revs: [] }]);
eq([gap.groups[0].gaps, gap.groups[0].duplicates, gap.bad], [['DPR-0040'], ['DPR-0035'], ['DPR 41']], 'XLG-160: a gap, a duplicate and a malformed number are flagged');
const rp = R.reprint(X.REPORT_SET[3].revs[1], '2026-02-01 09:00');
ok(rp.issuedAt === '2026-01-23 11:40' && rp.printedAt === '2026-02-01 09:00' && R.reprint({ rev: 0 }, '2026-02-01 09:00').issuedAt === '2026-02-01 09:00', 'XLG-160: a reprint keeps the issue time (never a live NOW())');
eq([R.recordFinal({ rev: 1, signed: false }, 'a.pdf').reason, R.recordFinal({ rev: 1, signed: true }, 'a.xlsx').ok, R.recordFinal({ rev: 1, signed: true }, 'a.pdf').rev.final], ['not signed', false, 'a.pdf'], 'XLG-160: only a signed revision takes its signed PDF as the final');
eq(R.changedSince({ a: 1, b: [1, 2], c: 'x' }, { a: 1, b: [1, 3], d: 0 }), ['b', 'c', 'd'], 'XLG-160: changed since yesterday from a diff');
const sp = R.spreadOn(X.SPREAD, '2026-02-02'), tern = sp.find(v => v.name === 'AHT Tern');
ok(tern && tern.arriving && tern.eta === '06:00' && sp.length === 2 && R.assetField('PB-04-xx', X.ASSET_TABLE) === 'PFBB' && R.assetField('PB-07-01', X.ASSET_TABLE) === 'PF field' && R.assetField('Q', X.ASSET_TABLE) === null,
  'XLG-161: AHT Tern on-hire 02 Feb with ETA 06:00; PB-04-xx resolves to PFBB by the longest prefix');
const hs = R.momHse(X.PREV_HSE);
eq([hs.ratio, hs.target, hs.meets, hs.ptw], ['1:304', 300, false, { closed: 1, open: 2 }], 'XLG-162: the ratio reads 1:304 against the 1:300 target');
eq([R.momHse({}).ratio, R.momHse({ sorc: { act: 1 }, manhours: { in500: 300 } }).meets], [null, true], 'XLG-162: no SORC gives no ratio; 1:300 meets the target');
const mc = R.momCarry(X.MOM_CARRY);
eq([mc.permits.remaining, mc.spread[0], mc.stock[0]], [9, { vessel: 'DSV Petrel', mgo: 22.3, fw: 11.8, food: 21 }, { item: 'Ring gasket R70', stock: 40, today: 6, prev: 6, cum: 12, remaining: 28 }],
  'XLG-163: permits carry 12 + 4 - 5 - 2 = 9, endurance days and the stock row');
eq(R.momCarry({ permits: { open: 1, closed: 2 } }), { ok: false, reason: 'more permits closed than open' }, 'XLG-163: a negative permit count is refused');
eq(R.dprNumber({ prj: 'P1', vessel: 'DSV Petrel', day: 114, cutoff: '2026-02-15' }), { fileNo: 'P1-DSV_Petrel-DPR-114', file: 'P1-DSV_Petrel_DPR-0114_260215_R0.xlsx' }, 'XLG-164: file number and file name from the project code and the day');
ok(C.parseFileName(R.dprNumber({ prj: 'P1', vessel: 'DSV Petrel', day: 114, cutoff: '2026-02-15' }).file).ok, 'XLG-164: the file name passes the naming rule');
eq([R.nextDpr(X.PETREL_DPRS, 'DPR-0115'), R.nextDpr(X.PETREL_DPRS, 'DPR-0113').reason, R.nextDpr(X.PETREL_DPRS, 'DPR-0114').ok, R.nextDpr([], 'DPR-0001').ok, R.nextDpr(X.PETREL_DPRS, 'MOM-0114').reason],
  [{ ok: false, reason: 'gap', missing: ['DPR-0114'] }, 'duplicate', true, true, 'bad number'], 'XLG-164: DPR-0115 is refused while DPR-0114 is missing; a duplicate is refused');
eq(R.onBoard(X.EQUIPMENT, '2026-02-14').map(e => e.tag), ['ROV-1', 'ROV-2'], 'XLG-164: 14 Feb lists the ROV spread but not the demobilised saturation chamber');
// --- round 2: XLG-160 HLV sign-off roles, XLG-162 health / weather / sign table, XLG-163 cargo / subcontractors / AOB
const r38 = { rev: 1, signed: false };
const s1 = C.sign(r38, [{ role: 'prepared', method: 'digital', at: '2026-01-24 08:00' }, { role: 'OIM', method: 'digital', at: '2026-01-24 09:00' }], C.HLV_ROLES);
const s2 = C.sign(s1.rev, [{ role: 'CSR', method: 'digital', at: '2026-01-24 10:30' }], C.HLV_ROLES);
eq([s1.rev.signed, s2.rev.signed, s2.rev.signoff.map(s => s.role), R.recordFinal(s1.rev, 'a.pdf').reason, R.recordFinal(s2.rev, 'P1-HLV_Aurora_DPR-0038_260124_R1.pdf').rev.final],
  [false, true, ['prepared', 'OIM', 'CSR'], 'not signed', 'P1-HLV_Aurora_DPR-0038_260124_R1.pdf'], 'XLG-160: prepared + OIM is not signed; CSR completes the HLV set and the signed PDF becomes the final');
eq([C.sign(r38, [{ role: 'reviewed', method: 'digital' }], C.HLV_ROLES).reason, C.sign(s1.rev, [{ role: 'OIM', method: 'wet' }], C.HLV_ROLES).rev.signoff.map(s => s.role + ':' + s.method)],
  ['role and method required', ['prepared:digital', 'OIM:wet']], 'XLG-160: a MOM role is refused on an HLV DPR; a role signed again replaces its signature');
const hl = R.momHealth(X.PREV_HSE);
eq([hl.rows.map(r => [r.key, r.done, r.issues, r.ok]), hl.attention], [[['drugAlcohol', 12, 0, true], ['medical', 2, 0, true], ['hygiene', 1, 1, false], ['water', 2, 0, true]], ['hygiene']],
  'XLG-162: health matters - 12 drug and alcohol tests, 2 medical cases, 1 hygiene finding, 2 water samples');
eq(R.momHealth({}).rows.map(r => r.ok), [null, null, null, null], 'XLG-162: a matter not reported is neither ok nor an issue');
const fc = R.readForecast(X.FORECAST_TEXT);
eq([fc.slots.length, fc.slots[0], fc.bad], [4, { at: '2026-02-15 06:00', hs: 1.2, wind: 15 }, []], 'XLG-162: the forecast paste reads 4 slots, the header skipped');
eq(R.readForecast('2026-02-15 06:00 1.2 15\n2026-02-30 06:00 1 1\n2026-02-15 25:00 1 1\n2026-02-15 07:00 -1 1\n2026-02-15 08:00 1').bad.map(b => b.line), [2, 3, 4, 5], 'XLG-162: a bad day, clock, negative or missing value is listed by its line');
const wx = R.momWeather(fc.slots, X.WX_LIMITS);
eq([wx.from, wx.to, wx.maxHs, wx.maxWind, wx.ops], ['2026-02-15 06:00', '2026-02-16 00:00', 2.1, 27,
  [{ op: 'main operation', workable: 3, of: 4, firstBreach: '2026-02-15 18:00' }, { op: 'lift', workable: 1, of: 4, firstBreach: '2026-02-15 12:00' }]],
  'XLG-162: main operation workable 3 of 4 slots (breach at 18:00, Hs 2.1 and wind 27), lifts 1 of 4 (breach at 12:00, Hs 1.6 over 1.5)');
eq(R.momWeather([], X.WX_LIMITS).ops[0], { op: 'main operation', workable: 0, of: 0, firstBreach: null }, 'XLG-162: no forecast gives no workable slot and no breach');
const st = R.signTable({ rev: 0, signoff: [{ role: 'prepared', method: 'digital', at: '2026-02-15 09:10' }] });
eq([st.rows.map(r => [r.role, r.signed, r.at]), st.complete], [[['prepared', true, '2026-02-15 09:10'], ['reviewed', false, null], ['acknowledged', false, null]], false], 'XLG-162: the MOM sign table lists prepared / reviewed / acknowledged');
eq(R.signTable(s2.rev, C.HLV_ROLES).complete, true, 'XLG-160: the HLV table is complete after CSR');
const cg = R.momCargo(X.CARGO, '2026-02-15');
eq([cg.yesterday, cg.today, cg.rows.length, cg.bad], [{ in: { qty: 2, t: 8.4 }, out: { qty: 3, t: 1.5 } }, { in: { qty: 7, t: 1.4 }, out: { qty: 0, t: 0 } }, 4, ['Hose']],
  'XLG-163: cargo moved yesterday 2 in (8.4 t) and 3 out (1.5 t), today 7 in (1.4 t); a row with no direction is listed');
eq(R.momBullets(X.SUBCON), [{ party: 'Contractor A', bullets: ['Spool SL-03 fit-up done', 'NDT on 4 welds'] }, { party: 'Surveyor D', bullets: ['As-built survey PB-04'] }],
  'XLG-163: subcontractor bullets by party, a repeat and a blank line dropped');
eq(R.momAob(X.DSV_DPR.concerns, X.AOB_CARRIED), [{ no: 1, text: 'Crane 2 certificate renewal', from: 'carried' }, { no: 2, text: 'WX standby hours of the day to agree', from: 'DPR' }],
  'XLG-163: AOB = the open items carried from the last MOM, then the DPR concerns flagged carry to MOM');
const mv = V.momView();
eq([mv.health.attention, mv.weather.ops[0].workable, mv.sign.complete, mv.cargo.today.in.qty, mv.bullets.length, mv.aob.length], [['hygiene'], 3, false, 7, 2, 2], 'F134 MOM tab reads the round-2 cores');
const rv = V.reportsView();
eq([rv.set.noFinal, rv.number.fileNo, rv.onBoard.length, V.momView().hse.ratio, V.momView().carry.permits.remaining], [['DPR-0038'], 'P1-DSV_Petrel-DPR-114', 2, '1:304', 9], 'F134 reports tab and MOM blocks read the cores');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
