// RS-XLG.22 golden cases of the PLV book cores (analysis/xlg/plvKp.js, plvLayLog.js, plvTally.js, plvCross.js, plvDash.js) for
// engine-rs/golden/xlg-plv.json (gen-engine-golden.mjs): { label, fn, args, output } per call, a refusal as { error }. The synthetic PLB
// Kestrel book of plvSample.js (the calls of test-xlg-plv.mjs), edges, every refusal and seeded synthetic calls (seed 4243). Synthetic
// names only.
import { toMin, DAY } from '../src/analysis/xlg/fieldTime.js';
import * as PK from '../src/analysis/xlg/plvKp.js';
import * as PL from '../src/analysis/xlg/plvLayLog.js';
import * as PT from '../src/analysis/xlg/plvTally.js';
import * as PC from '../src/analysis/xlg/plvCross.js';
import * as PD from '../src/analysis/xlg/plvDash.js';
import * as S from '../src/analysis/xlg/plvSample.js';

const FNS = { ...PK, ...PL, ...PT, ...PC, ...PD };
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const rt = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

export function xlgPlvGolden() {
  const cases = [];
  const c = (label, fn, ...args) => {
    if (args.some(a => a === undefined)) throw new Error(`golden-xlg-plv: ${label} has an undefined argument`);
    const a = rt(args);
    let output;
    try { output = rt(FNS[fn](...a)); } catch (e) { output = { error: e.message }; }
    cases.push({ label, fn, args: a, output: output === undefined ? null : output });
  };
  const m = toMin, day = (s) => toMin(s) / DAY;
  const sh = S.shifts(), L2 = S.LINES[1], lineJoints = S.LINES.reduce((a, L) => a + L.joints, 0);

  // plvKp
  c('plvBook sample', 'plvBook', { cutoff: S.CUTOFF });
  c('plvBook named', 'plvBook', { project: 'P7', vessel: 'Heron', code: 'HER', cutoff: m('2026-03-01 06:00'), rev: 2 });
  for (const [km, len] of [[3.61, 12.2], [3.174, 12.2], [0, 12.2], [1.5, 0], [-2.2, 12.2], [0.0061, 12.2]]) c(`jointsOf ${km} ${len}`, 'jointsOf', km, len);
  for (const r of [{ kind: 'lay', kpFrom: 0, kpTo: 3.61 }, { kind: 'crossing', id: 'CX-9', kpFrom: 1.2345 }, { kind: 'mob', text: 'Mob', id: 'M' }, { kind: 'mob', text: '', id: 'M' }, { kind: 'pipe' }, { kind: 'lay', kpFrom: -0.0004, kpTo: 1e21 }])
    c(`labelOf ${JSON.stringify(r)}`, 'labelOf', r);
  c('kpRows sample', 'kpRows', S.ROWS, S.LINES);
  c('kpRows unknown line', 'kpRows', [{ id: 'A', line: 'L9', kind: 'mob', text: 'x' }, { id: 'B', line: 'L1', kind: 'lay', kpFrom: 0, kpTo: 1 }, { id: 'C', line: 'L1', kind: 'lay', kpFrom: 1, kpTo: 2.5 }], S.LINES);
  c('kpRows empty', 'kpRows', [], S.LINES);
  c('setKp to', 'setKp', S.ROWS, 'L1-020', { kpTo: 3.65 });
  c('setKp both', 'setKp', S.ROWS, 'L2-030', { kpFrom: 6.5, kpTo: 9.9 });
  c('setKp none', 'setKp', S.ROWS, 'Z', { kpFrom: 1 });
  c('setKp null keeps', 'setKp', S.ROWS, 'L1-020', { kpFrom: null });
  c('kpRows edited', 'kpRows', PK.setKp(S.ROWS, 'L1-020', { kpTo: 3.65 }), S.LINES);
  for (const [km, len, rate] of [[3.174, 12.2, 49], [1, 12.2, 0], [0, 1, 1], [5.5, 12.2, 65.6]]) c(`layDays ${km} ${len} ${rate}`, 'layDays', km, len, rate);
  const l2s = sh.filter(s => s.line === 'L2');
  c('rollingRate L2', 'rollingRate', l2s, S.CUTOFF);
  c('rollingRate 3 days', 'rollingRate', l2s, S.CUTOFF, 3);
  c('rollingRate 0 days', 'rollingRate', l2s, S.CUTOFF, 0);
  c('rollingRate none', 'rollingRate', [], S.CUTOFF);
  const roll = PK.rollingRate(l2s, S.CUTOFF);
  const cur = { cutoff: S.CUTOFF, remaining: lineJoints - 1347, onDeck: 74, lineLeft: 1070 - 852, nextArrival: m('2025-11-30 16:00'), fixedH: 168 };
  c('layForecast rolling', 'layForecast', { ...cur, rate: roll.rate });
  c('layForecast no arrival', 'layForecast', { ...cur, rate: 60, nextArrival: null });
  c('layForecast enough pipe', 'layForecast', { ...cur, rate: 60, onDeck: 400 });
  c('layForecast early arrival', 'layForecast', { ...cur, rate: 20, nextArrival: S.CUTOFF });
  c('layForecast refuse 0', 'layForecast', { ...cur, rate: 0 });
  c('layForecast refuse text', 'layForecast', { ...cur, rate: 'x' });
  c('scenarios sample', 'scenarios', { plan: 60, target: 80, allowance: 0.18, rolling: roll.rate, ...cur });
  c('scenarios extra keys', 'scenarios', { plan: 60, target: 80, allowance: 0, rolling: 50, ...cur, note: 'kept', id: 'x' });
  c('scenarios refuse', 'scenarios', { plan: 0, target: 80, allowance: 0, rolling: 1, ...cur });
  for (const l of ['L3', 'L2', 'L4', 'L9']) c(`startGates ${l}`, 'startGates', S.gates(), l);
  c('arTicks sample', 'arTicks', S.arEvents(), S.ROWS, S.LINES);
  c('arTicks outside', 'arTicks', [{ id: 'X', line: 'L1', joint: 9999 }, { id: 'Y', line: 'L9', joint: 1 }], S.ROWS, S.LINES);
  c('kpStrip sample', 'kpStrip', { lines: S.LINES, shifts: sh, baseline: S.baseline().events, cutoff: S.CUTOFF });
  c('kpStrip end', 'kpStrip', { lines: S.LINES, shifts: sh, baseline: S.baseline().events, cutoff: S.CLOSE });
  c('kpStrip start', 'kpStrip', { lines: S.LINES, shifts: sh, baseline: S.baseline().events, cutoff: S.MOB });

  // plvLayLog
  c('layLog sample', 'layLog', { shifts: sh, line: 'L2', jointLen: 12.2, from: day('2025-11-22'), to: day('2025-11-27') });
  c('layLog all L1', 'layLog', { shifts: sh, line: 'L1', jointLen: 12.2 });
  c('layLog plan 40', 'layLog', { shifts: sh, line: 'L4', jointLen: 12.2, from: day('2025-12-20'), to: day('2025-12-23'), plan: 40 });
  c('layLog none', 'layLog', { shifts: sh, line: 'L9', jointLen: 12.2 });
  c('closeOut sample', 'closeOut', { lines: S.LINES, shifts: sh, layHours: S.LAY_HOURS });
  c('closeOut threshold 1', 'closeOut', { lines: S.LINES, shifts: sh, layHours: S.LAY_HOURS, threshold: 1 });
  c('closeOut no hours', 'closeOut', { lines: S.LINES.slice(0, 1), shifts: [], layHours: { L1: 0 } });
  c('repairList L2', 'repairList', sh, 'L2', S.repairCause('L2'));
  c('repairList no cause', 'repairList', sh, 'L3');
  c('repairList none', 'repairList', sh, 'L9', 'x');
  const tl = S.timeLog(), cy = S.jointCycles();
  c('dayRate sample', 'dayRate', { shifts: sh, line: 'L2', day: day('2025-11-27'), timeLog: tl, cycles: cy });
  c('dayRate no log', 'dayRate', { shifts: sh, line: 'L2', day: day('2025-11-24') });
  c('dayRate even cycles', 'dayRate', { shifts: sh, line: 'L2', day: day('2025-11-27'), plan: 50, target: 70, timeLog: tl, cycles: cy.slice(0, 10) });
  c('dayRate odd cycles', 'dayRate', { shifts: sh, line: 'L2', day: day('2025-11-27'), cycles: [{ day: day('2025-11-27'), min: 30 }, { day: day('2025-11-27'), min: 12 }, { day: day('2025-11-27'), min: 18 }] });
  const zero = sh.find(s => s.line === 'L2' && s.day === day('2025-11-24') && s.shift === 1);
  c('postShift zero', 'postShift', zero);
  for (const code of ['CTS', 'W', 'XX', '']) c(`postShift zero ${code}`, 'postShift', zero, code);
  c('postShift laid', 'postShift', sh[0]);
  for (const d of ['2025-09-01', '2025-10-01', '2025-11-13', '2025-11-14', '2026-01-01']) c(`lineQty L2 ${d}`, 'lineQty', L2, day(d));
  c('lineQty L1', 'lineQty', S.LINES[0], day('2025-11-14'));

  // plvTally
  const P = S.pipes(), rows = PT.tallyRows(P.joints, 12.2);
  c('tallyRows sample', 'tallyRows', P.joints.filter(j => j.joint <= 12 || j.joint >= 830), 12.2);
  c('tallyRows unsorted', 'tallyRows', [{ line: 'b', joint: 2, len: 12 }, { line: 'a', joint: 3, len: 11.5 }, { line: 'B', joint: 1, len: 12.1 }, { line: 'a', joint: 1, len: 12.2 }, { line: 'b', joint: 1, len: 12 }], 12);
  c('tallyRows empty', 'tallyRows', [], 12.2);
  const near = rows.filter(r => r.line === 'L2' && r.joint >= 820 && r.joint <= 870);
  c('heatSearch H-41825', 'heatSearch', { rows: near, rejected: P.rejected, repairs: [{ line: 'L2', joint: 838 }, { line: 'L2', joint: 900 }] }, 'H-41825');
  c('heatSearch no repairs', 'heatSearch', { rows: near, rejected: P.rejected }, 'H-41812');
  c('heatSearch none', 'heatSearch', { rows: near, rejected: P.rejected }, 'H-0');
  const cg = PT.cargo({ shipments: S.shipments(), rows, lineJoints });
  c('cargo sample', 'cargo', { shipments: S.shipments(), rows, lineJoints });
  c('cargo unbalanced', 'cargo', { shipments: [{ ...S.shipments()[0], shipped: 521 }], rows: rows.filter(r => r.ship === 'SH-01'), lineJoints });
  c('cargo empty', 'cargo', { shipments: [], rows: [], lineJoints: 10 });
  const pob = { cutoff: S.CUTOFF, onDeck: 74, rate: roll.rate, lastJoint: 852, jointLen: 12.2, next: { id: 'SH-04', eta: m('2025-11-30 16:00') }, owner: 'Operator B', code: 'S>CS' };
  c('pipeOnBoard sample', 'pipeOnBoard', pob);
  c('pipeOnBoard lasts', 'pipeOnBoard', { cutoff: S.CUTOFF, onDeck: 300, rate: 49, lastJoint: 852, jointLen: 12.2, next: { id: 'SH-04', eta: m('2025-11-30 16:00') } });
  c('pipeOnBoard no next', 'pipeOnBoard', { ...pob, next: null });
  c('pipeOnBoard refuse', 'pipeOnBoard', { ...pob, rate: -1 });
  const toArrive = cg.rows.filter(s => s.arrived == null).reduce((a, s) => a + s.shipped, 0);
  c('mom sample', 'mom', { lineJoints, laid: cg.laid, onDeck: cg.deck, toArrive, rejected: cg.rejected, returned: cg.returned });
  c('mom empty', 'mom', {});

  // plvCross
  c('crossingRegister sample', 'crossingRegister', { crossings: S.crossings(), lines: S.LINES, nextNcr: S.NCR_NEXT });
  const many = S.crossings().map((x, i) => ({ ...x, sepLaid: x.sepDesign - i }));
  c('crossingRegister default ncr', 'crossingRegister', { crossings: many, lines: S.LINES });
  c('crossingRegister ncr 9', 'crossingRegister', { crossings: many, lines: S.LINES, nextNcr: 9 });
  c('crossingRegister ncr text', 'crossingRegister', { crossings: many, lines: S.LINES, nextNcr: '7' });
  c('crossingRegister ncr null', 'crossingRegister', { crossings: many.slice(0, 3), lines: S.LINES, nextNcr: null });
  c('crossingRegister unknown line', 'crossingRegister', { crossings: [{ id: 'X', line: 'L9', joint: 5, kpDesign: 1, sepDesign: 300, sepLaid: 200 }], lines: S.LINES });
  c('arLog sample', 'arLog', S.arEvents());
  c('arLog parties', 'arLog', S.arEvents(), { client: 'Operator C', contractor: 'Contractor E' });
  c('arLog empty', 'arLog', []);
  c('arLog refuse', 'arLog', [{ ...S.arEvents()[0], code: 'ZZ' }]);
  c('arLog refuse missing', 'arLog', [{ id: 'A', abandon: 0, recover: 60 }]);
  c('headBox sample', 'headBox', S.heads());
  c('headBox tight', 'headBox', S.heads(), { along: 3, across: 1, dsvBook: 'DSV Osprey' });
  c('headBox wide', 'headBox', S.heads(), { along: 20 });
  c('headBox negative', 'headBox', [{ end: 'start', line: 'L9', spool: 'S-09A', along: -14.25, across: 0 }, { end: 'end', line: 'L9', spool: 'S-09B', along: 'x', across: 1 }]);
  c('handover sample', 'handover', { deliverables: S.deliverables(), punch: S.punch(), effective: day('2026-01-06') });
  c('handover text items', 'handover', { deliverables: [], punch: [{ cls: 'A', text: 'no id', open: true }, { id: '', cls: 'C', text: 'blank id', open: 1 }, { id: 'P', cls: 'B', open: false }] });

  // plvDash
  c('kmWeights sample', 'kmWeights', S.LINES);
  c('kmWeights empty', 'kmWeights', []);
  const act = S.actual(), base = S.baseline().events;
  for (const t of [S.MOB, S.CUTOFF, S.CLOSE, m('2025-11-01 13:00')]) {
    c(`progressAt actual ${t}`, 'progressAt', { lines: S.LINES, events: act }, t);
    c(`progressAt baseline ${t}`, 'progressAt', { lines: S.LINES, events: base }, t);
  }
  c('progressAt odd kinds', 'progressAt', { lines: S.LINES.slice(0, 1), events: [{ line: 'L1', kind: 'mob', at: 0 }, { line: 'L1', kind: 'crossing', at: 0 }, { line: 'L1', kind: 'crossing', at: 9 }, { line: 'L1', kind: 'lay', t0: 0, t1: 0, joints: 10 }] }, 5);
  c('sCurve sample', 'sCurve', { lines: S.LINES, actual: act, baseline: base, points: [S.MOB, S.CUTOFF, S.CLOSE] });
  const fh = { kept: S.FORECASTS, current: { at: S.CUTOFF / DAY - 1, rate: roll.rate, end: day('2025-12-31') }, baselineEnd: S.BASELINE_END, actualEnd: S.ACTUAL_END };
  c('forecastHistory sample', 'forecastHistory', fh);
  c('forecastHistory replace', 'forecastHistory', { ...fh, current: { ...S.FORECASTS[1], rate: 26.04 }, actualEnd: null });
  c('forecastHistory open', 'forecastHistory', { kept: [], current: { at: 5, rate: 1.25, end: 9 }, baselineEnd: 7 });
  const time = PD.vesselTimePlv(tl), close = PL.closeOut({ lines: S.LINES, shifts: sh, layHours: S.LAY_HOURS });
  c('vesselTimePlv sample', 'vesselTimePlv', tl);
  c('vesselTimePlv empty', 'vesselTimePlv', []);
  c('vesselTimePlv ties', 'vesselTimePlv', [{ code: 'S>W', h: 2, cause: 'b', party: 'x' }, { code: 'S>W', h: 2, cause: 'a', party: 'y' }, { code: 'S>CS', h: 1.05, party: 'x' }, { code: 'MOB', h: 3 }, { code: 'DEMOB', h: 0.25 }, { code: 'O>AN', h: 4.44 }]);
  c('plvTiles sample', 'plvTiles', { close: close.total, time, weatherH: time.causes.find(x => x.k === 'Weather').h, jointLen: 12.2 });
  c('plvTiles plan', 'plvTiles', { close: close.total, time, weatherH: 0, plan: 55, target: 75, jointLen: 12.2 });
  c('plvTiles zero', 'plvTiles', { close: { km: 0, laid: 0, perDay: 0, peak: 0, layDays: 0, repairRate: 0, repairs: 0 }, time: PD.vesselTimePlv([]), weatherH: 0, jointLen: 12.2 });
  c('signOff sample', 'signOff', S.signatures());
  c('signOff missing', 'signOff', S.signatures().slice(0, 2));
  c('signOff unsigned', 'signOff', [{ role: 'OCM', party: 'Contractor A', at: null }]);
  c('signOff roles', 'signOff', S.signatures(), ['CSR', 'Witness']);

  // seeded synthetic calls
  const r = rng(4243), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[int(0, a.length - 1)];
  for (let s = 0; s < 40; s++) {
    const nl = int(1, 4), len = pick([12.2, 12.19, 11.8, 12.25]);
    const lines = Array.from({ length: nl }, (_, i) => { const kp = Math.round(r() * 15000) / 1000 + 0.5; return { line: 'L' + (i + 1), sealine: 'SL-0' + (i + 1), from: 'PB-0' + i, to: 'PB-0' + (i + 1), size: pick(['14in', '18in']), kpFrom: 0, kpTo: kp, joints: Math.round(kp * 1000 / len), jointLen: len }; });
    const shs = [];
    for (const L of lines) { const d0 = int(20000, 20100); let jt = 0; for (let k = 0; k < int(1, 8); k++) for (const shf of [0, 1]) { const n = pick([0, int(5, 45)]); shs.push({ line: L.line, day: d0 + k, shift: shf, joints: n, repairs: Array.from({ length: int(0, 2) }, () => jt + int(1, Math.max(1, n))), anchors: int(0, 6), dpr: 'DPR-' + (k + 1) }); jt += n; } }
    const L = pick(lines), d0 = Math.min(...shs.filter(x => x.line === L.line).map(x => x.day));
    c(`fuzz ${s} layLog`, 'layLog', { shifts: shs, line: L.line, jointLen: len, from: d0 + int(0, 3), to: d0 + int(3, 8), plan: pick([40, 60, 75]) });
    c(`fuzz ${s} closeOut`, 'closeOut', { lines, shifts: shs, layHours: Object.fromEntries(lines.map(x => [x.line, int(0, 400) / 2])), threshold: pick([1, 2.5, 5]) });
    c(`fuzz ${s} rollingRate`, 'rollingRate', shs, (d0 + int(0, 9)) * DAY, int(1, 7));
    c(`fuzz ${s} dayRate`, 'dayRate', { shifts: shs, line: L.line, day: d0 + int(0, 3), timeLog: Array.from({ length: int(0, 5) }, () => ({ day: d0 + int(0, 3), code: pick(['O>PL>PL', 'O>AN', 'S>W']), h: int(1, 120) / 10, line: pick([L.line, null, 'Lx']) })), cycles: Array.from({ length: int(0, 7) }, () => ({ day: d0 + int(0, 1), min: int(8, 40) })) });
    const rate = r() < 0.15 ? 0 : int(20, 80) + r();
    c(`fuzz ${s} scenarios`, 'scenarios', { plan: int(30, 80), target: int(50, 90), allowance: int(0, 30) / 100, rolling: rate, cutoff: d0 * DAY, remaining: int(0, 3000), onDeck: int(0, 300), lineLeft: int(0, 500), nextArrival: r() < 0.7 ? (d0 + int(0, 10)) * DAY : null, fixedH: int(0, 200) });
    c(`fuzz ${s} pipeOnBoard`, 'pipeOnBoard', { cutoff: d0 * DAY, onDeck: int(0, 300), rate: r() < 0.15 ? 0 : int(20, 80), lastJoint: int(0, 900), jointLen: len, next: r() < 0.8 ? { id: 'SH-' + int(1, 9), eta: (d0 + int(0, 8)) * DAY + int(0, 23) * 60 } : null, owner: 'Operator B', code: 'S>CS' });
    const kr = lines.flatMap(x => { const cut = Math.round(r() * x.kpTo * 1000) / 1000; return [{ id: x.line + '-010', line: x.line, kind: 'startup', text: 'Start-up', kpFrom: 0, kpTo: null }, { id: x.line + '-020', line: x.line, kind: 'lay', text: null, kpFrom: 0, kpTo: cut }, { id: 'CX-' + x.line, line: x.line, kind: 'crossing', text: null, kpFrom: cut, kpTo: null }, { id: x.line + '-030', line: x.line, kind: 'lay', text: null, kpFrom: cut, kpTo: x.kpTo }]; });
    c(`fuzz ${s} kpRows`, 'kpRows', kr, lines);
    c(`fuzz ${s} arTicks`, 'arTicks', Array.from({ length: int(1, 4) }, (_, i) => ({ id: 'AR-' + i, line: pick(lines).line, joint: int(0, 1300), critical: r() < 0.5 })), kr, lines);
    const bl = lines.flatMap(x => { const t0 = int(0, 50) * DAY; return [{ line: x.line, kind: 'startup', at: t0 }, { line: x.line, kind: 'lay', t0, t1: t0 + int(1, 20) * DAY, joints: x.joints }, { line: x.line, kind: pick(['crossing', 'laydown', 'survey']), at: t0 + int(0, 30) * DAY }]; });
    c(`fuzz ${s} kpStrip`, 'kpStrip', { lines, shifts: shs, baseline: bl, cutoff: (d0 + int(0, 6)) * DAY });
    c(`fuzz ${s} sCurve`, 'sCurve', { lines, actual: bl.slice(0, int(1, bl.length)), baseline: bl, points: Array.from({ length: int(1, 4) }, () => int(0, 80) * DAY) });
    const js = Array.from({ length: int(1, 30) }, () => ({ line: pick(['A', 'a', 'B', 'b-2', 'B 1']), joint: int(1, 20), len: int(11800, 12300) / 1000, heat: 'H-' + int(1, 3), ship: 'SH-' + int(1, 3), status: pick(['laid', 'deck']) }));
    c(`fuzz ${s} tallyRows`, 'tallyRows', js, len);
    c(`fuzz ${s} heatSearch`, 'heatSearch', { rows: js, rejected: [{ pipe: 'R1', heat: 'H-' + int(1, 3) }], repairs: [{ line: pick(js).line, joint: int(1, 20) }] }, 'H-' + int(1, 3));
    c(`fuzz ${s} cargo`, 'cargo', { shipments: [1, 2, 3].map(i => ({ id: 'SH-' + i, shipped: int(0, 12), rejected: int(0, 2), returned: int(0, 2), arrived: r() < 0.6 ? int(1, 9) : null, eta: Array.from({ length: int(0, 3) }, () => int(0, 99)) })), rows: js, lineJoints: int(1, 40) });
    const cx = Array.from({ length: int(1, 5) }, (_, i) => ({ id: 'CX-' + i, line: pick(lines).line, kpDesign: Math.round(r() * 9000) / 1000, joint: int(1, 900), sepDesign: pick([300, 500]), sepLaid: int(280, 520), day: int(0, 99) }));
    c(`fuzz ${s} crossingRegister`, 'crossingRegister', { crossings: cx, lines, nextNcr: int(1, 120) });
    c(`fuzz ${s} arLog`, 'arLog', Array.from({ length: int(1, 5) }, (_, i) => { const a = int(0, 99999); return { id: 'AR-' + i, abandon: a, recover: a + int(0, 3000), code: pick(['W', 'CS', 'MDT', 'CTS', ...(s % 7 ? [] : ['XX'])]) }; }));
    c(`fuzz ${s} headBox`, 'headBox', Array.from({ length: int(1, 5) }, (_, i) => ({ end: pick(['start', 'end']), line: 'L' + i, spool: 'S-0' + i + 'A', along: int(-150, 150) / 10, across: int(-80, 80) / 10 })), { along: pick([5, 10]), across: pick([2.5, 5]) });
    c(`fuzz ${s} handover`, 'handover', { deliverables: Array.from({ length: int(0, 5) }, () => ({ status: pick(['issued', 'due']) })), punch: Array.from({ length: int(0, 6) }, (_, i) => ({ id: r() < 0.7 ? 'PL-' + i : '', cls: pick(['A', 'B']), text: 'item ' + i, open: r() < 0.5 })), effective: int(0, 99) });
    c(`fuzz ${s} vesselTimePlv`, 'vesselTimePlv', Array.from({ length: int(0, 12) }, () => ({ code: pick(['O>PL>PL', 'MOB', 'DEMOB', 'S>W', 'S>CS', 'S>MDT', 'O>AN']), h: int(1, 240) / 10, cause: pick(['weather', 'anchors', 'tensioner']), party: pick(['Contractor A', 'Operator B', 'weather']) })));
    c(`fuzz ${s} forecastHistory`, 'forecastHistory', { kept: Array.from({ length: int(0, 4) }, () => ({ at: int(0, 20), rate: int(100, 900) / 10 + r() / 100, end: int(30, 90) })), current: { at: int(0, 20), rate: int(100, 900) / 10, end: int(30, 90) }, baselineEnd: int(30, 90), actualEnd: r() < 0.5 ? int(30, 90) : null });
  }
  return { cases };
}
