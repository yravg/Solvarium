// Excel vessel-Gantt import/export tests against real client workbooks.
// Fixtures are CONFIDENTIAL client files outside the repo: each check SKIPs when the
// file is missing, and only counts / first-3 labels are printed.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { readGanttWorkbook, ganttToProject, taskSheetToProject, projectToGanttWorkbook, roundTrip, daysBetween, isoToSerial, serialToIso, parseTextDate, uncertaintyToWorkbook, readUncertaintyWorkbook } from '../src/io/xlsxGantt.js';
import { solveCPM, datasets } from '../src/engine/engine.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { clientFixture, SYNTHETIC } from './fixtures.mjs';

const REV08B = clientFixture('xlsx-client-a-rev08b');
const REV08A = clientFixture('xlsx-client-a-rev08a');
const REV00 = clientFixture('xlsx-client-a-rev00');
const SCRATCH = process.env.SCRATCH_DIR || join(tmpdir(), 'airl-xlsx');

let fail = 0, pass = 0, skip = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const info = msg => console.log('      ' + msg);
const first3 = arr => arr.slice(0, 3).map(s => JSON.stringify(s)).join(', ');
const vesselOf = (g, re) => g.rows.find(r => r.kind === 'vessel' && re.test(r.label));
const annotations = g => g.rows.filter(r => r.kind !== 'vessel' && r.kind !== 'counter');
const kindsOf = g => { const k = {}; for (const r of g.rows) k[r.kind] = (k[r.kind] || 0) + 1; return k; };

function section(title, file, fn) {
  console.log(`\n— ${title} —`);
  if (file && !existsSync(file)) { skip++; console.log(`SKIP  fixture missing: ${file.split('/').pop()}`); return null; }
  try { return fn(); } catch (e) { fail++; console.log('FAIL  threw: ' + (e.stack || e)); return null; }
}

// (S) CI: synthetic stand-ins (synth-fixtures.mjs) get generic checks; the client values below need the real files
if (SYNTHETIC) section('(S) synthetic REV 00 / 08A / 08B', REV08B, () => {
  for (const f of [REV00, REV08A, REV08B]) {
    const rows = readGanttWorkbook(f).rows.filter(r => r.kind === 'vessel');
    ok(rows.length > 0 && rows.every(r => r.spans.length > 0), `${f.split('/').pop()}: ${rows.length} rows, each with bars`);
  }
  const rt = roundTrip(readFileSync(REV08B));
  ok(rt.diff.spans === 0 && rt.diff.labels === 0 && rt.diff.dates === 0 && rt.diff.rows === 0 && rt.diff.colors === 0, 'synthetic REV 08B round-trips: ' + JSON.stringify(rt.diff));
});

// (1) read REV 08B
const g = SYNTHETIC ? null : section('(1) read REV 08B', REV08B, () => {
  const t0 = Date.now();
  const g = readGanttWorkbook(REV08B);
  info(`parsed in ${Date.now() - t0} ms · sheet "${g.sheetName}" · header row ${g.dateHeader.row} · ${g.meta.sheets.length} sheets · ${g.meta.mergedRanges} merged ranges · date1904 ${g.meta.date1904} · textHeader ${g.meta.textHeader}`);
  ok(g.dateHeader.startDate === '2027-01-01', `date header starts ${g.dateHeader.startDate} (expect 2027-01-01), ends ${g.dateHeader.endDate}`);
  const vessels = g.rows.filter(r => r.kind === 'vessel');
  ok(vessels.length >= 6, `${vessels.length} vessel rows (≥6): ${first3(vessels.map(v => v.label))}`);
  info('row kinds: ' + JSON.stringify(kindsOf(g)));
  const hlv = vesselOf(g, /^HLV/);
  ok(hlv && hlv.spans.length >= 14, `HLV row has ${hlv?.spans.length} spans (≥14)`);
  const s0 = hlv?.spans[0];
  ok(s0 && s0.label === 'Remove TS (FUWR)' && s0.start === '2027-04-30' && s0.end === '2027-05-02' && s0.days === 3,
    `HLV first span ${JSON.stringify(s0?.label)} ${s0?.start}→${s0?.end} (${s0?.days} d) color ${s0?.colorRgb}`);
  const cb1 = vesselOf(g, /^Cargo Barge #1/), dsv = vesselOf(g, /^DSV/), tb1 = vesselOf(g, /^Transport Barge #1/);
  ok(cb1?.totalDays === 166, `Cargo Barge #1 counter = ${cb1?.totalDays} (expect 166)`);
  ok(hlv?.totalDays === 145, `HLV counter = ${hlv?.totalDays} (expect 145)`);
  ok(dsv?.totalDays === 205, `DSV counter = ${dsv?.totalDays} (expect 205)`);
  ok(dsv?.counter && dsv.counter.total === 205 && dsv.counter.counted === 205 && dsv.counter.runs.length >= 1 && dsv.counter.runs.reduce((n, r) => n + r.days, 0) === 205,
    `DSV counter runs: ${dsv?.counter?.runs.length} run(s) ${dsv?.counter?.start}→${dsv?.counter?.end}, Σdays ${dsv?.counter?.runs.reduce((n, r) => n + r.days, 0)} = counted ${dsv?.counter?.counted}`);
  ok(tb1?.counter?.total === 179 && tb1.counter.counted === 179, `Transport Barge #1 counter ${tb1?.counter?.total} counted ${tb1?.counter?.counted} (expect 179 — includes uncoloured standby)`);
  const totalSpans = vessels.reduce((n, v) => n + v.spans.length, 0);
  const mergedSpans = vessels.reduce((n, v) => n + v.spans.filter(s => s.merged).length, 0);
  const colored = vessels.reduce((n, v) => n + v.spans.filter(s => s.colorRgb).length, 0);
  const themed = vessels.reduce((n, v) => n + v.spans.filter(s => s.colorTheme).length, 0);
  info(`total vessel spans ${totalSpans} (${mergedSpans} from merges, ${totalSpans - mergedSpans} single-cell/fill-run) vs ${g.meta.mergedRanges} merged ranges on sheet; ${colored} with a resolved fill color, ${themed} theme-based`);
  ok(mergedSpans <= g.meta.mergedRanges, 'merged spans ≤ merged ranges');
  const ms = g.rows.filter(r => r.kind === 'milestone');
  info(`milestone rows ${ms.length}: ${first3(ms.map(r => r.label))}; markers on first: ${ms[0]?.markers.length}`);
  const ann = annotations(g);
  info(`annotation rows ${ann.length} (${ann.reduce((n, r) => n + r.markers.length, 0)} markers) · reader warnings ${g.warnings.length}: ${first3(g.warnings)}`);
  ok(g.meta.platforms.length >= 8, `NTP platforms: ${g.meta.platforms.length} → ${first3(g.meta.platforms.map(p => p.code))}`);
  info(`title "${g.meta.title}" · revision "${g.meta.revision}"`);
  return g;
});

// (2) ganttToProject + CPM + counter reconciliation
let conv = null;
if (g) section('(2) ganttToProject → solveCPM, counters', REV08B, () => {
  conv = ganttToProject(g);
  const { project, meta } = conv;
  const cpm = solveCPM(project);
  ok(cpm.ok, `solveCPM ok · ${project.activities.length} activities · ${project.resources.length} resources · makespan ${cpm.makespan} d · day0 ${meta.day0} · horizon ${project.horizon}`);
  // as-planned dates must be reproduced by CPM (START-offset chain)
  let bad = 0; for (const a of project.activities) { const p = meta.asPlanned[a.id]; if (p && cpm.S[a.id] !== p.offset) bad++; }
  ok(bad === 0, `CPM start == as-planned offset for all activities (${bad} mismatches)`);
  for (const v of g.rows.filter(r => r.kind === 'vessel' && r.totalDays != null)) {
    const spans = [...v.spans].sort((a, b) => a.col - b.col);
    const sumDur = spans.reduce((n, s) => n + s.days, 0);
    let gaps = 0; for (let i = 1; i < spans.length; i++) gaps += Math.max(0, daysBetween(spans[i - 1].end, spans[i].start) - 1);
    const active = new Set(); for (const s of spans) for (let d = 0; d < s.days; d++) active.add(isoToSerial(s.start) + d);
    const envelope = daysBetween(spans[0].start, spans[spans.length - 1].end) + 1;
    const line = `${v.label.padEnd(36)} counter ${String(v.totalDays).padStart(3)} · Σdur ${String(sumDur).padStart(3)} · gaps ${String(gaps).padStart(3)} · active ${String(active.size).padStart(3)} · envelope ${envelope} · spans ${spans.length}`;
    if (/^HLV/.test(v.label)) ok(Math.abs(active.size - v.totalDays) <= 2 || Math.abs(sumDur + gaps - v.totalDays) <= 2, line + '  (HLV within ±2 d)');
    else info(line);
  }
  info('explain: the counter row counts 1..n over the days the planner marks as chargeable (incl. uncoloured standby); Σdur+gaps = envelope. HLV: 146 active vs 145 counted — the trailing single-cell WOW after the last hook-up is not counted.');
  ok(Object.keys(meta.counters).length === 10 && meta.counters.DSV?.total === 205, `meta.counters: ${Object.keys(meta.counters).length} vessels with an original counter (DSV ${meta.counters.DSV?.total})`);
  ok(meta.layout && meta.layout.annotations.length === annotations(g).length && Object.keys(meta.layout.vessels).length === project.resources.length, `meta.layout keeps ${meta.layout?.annotations.length} annotation rows + ${Object.keys(meta.layout?.vessels || {}).length} vessel row positions`);
  info(`warnings ${meta.warnings.length}: ${first3(meta.warnings)}`);
  info(`suggestedLinks (cross-vessel, same platform token): ${meta.suggestedLinks.length} → ${first3(meta.suggestedLinks.map(l => `${l.from}→${l.to} +${l.lag}d [${l.token}]`))}`);
  ok(project.activities.every(a => a.preds.every(p => p.lag >= 0)), 'all lags ≥ 0');
  ok(project.activities.every(a => a.preds.length <= 1), 'default: no cross-vessel preds (suggestedLinks only)');
});

// (2b) linkAcrossVessels
if (g) section('(2b) ganttToProject({linkAcrossVessels:true})', REV08B, () => {
  const { project, meta } = ganttToProject(g, { linkAcrossVessels: true });
  const cross = project.activities.reduce((n, a) => n + a.preds.filter(p => p.token).length, 0);
  ok(cross > 0 && cross === meta.promotedLinks.length && cross <= meta.suggestedLinks.length, `${cross} cross-vessel FS preds promoted of ${meta.suggestedLinks.length} suggested → ${first3(meta.promotedLinks.map(l => `${l.from}→${l.to} +${l.lag}d`))}`);
  const cpm = solveCPM(project);
  let bad = 0; for (const a of project.activities) { const p = meta.asPlanned[a.id]; if (p && cpm.S[a.id] !== p.offset) bad++; }
  ok(cpm.ok && bad === 0, `CPM still reproduces as-planned dates with cross-vessel links (${bad} mismatches, makespan ${cpm.makespan})`);
  ok(project.activities.every(a => a.preds.every(p => p.lag >= 0)), 'all lags ≥ 0 with links on');
});

// (3) roundTrip
if (g) section('(3) roundTrip read→project→workbook→read', REV08B, () => {
  const rt = roundTrip(readFileSync(REV08B));
  ok(rt.diff.spans === 0 && rt.diff.labels === 0 && rt.diff.dates === 0 && rt.diff.rows === 0, `roundTrip mismatches: ${JSON.stringify(rt.diff)}`);
  if (rt.mismatches.length) info(first3(rt.mismatches));
  ok(rt.diff.colors === 0, `fill colors survive round trip (${rt.diff.colors} mismatches)`);
  ok(rt.diff.counters === 0, `original counters survive round trip (${rt.diff.counters} mismatches)`);
  ok(rt.diff.markers === 0, `annotation rows/markers survive round trip (${rt.diff.markers} mismatches; ${annotations(rt.reread).length} annotation rows re-read)`);
  const dsv = vesselOf(rt.reread, /^DSV/), tb1 = vesselOf(rt.reread, /^Transport Barge #1/);
  ok(dsv?.totalDays === 205 && tb1?.totalDays === 179, `re-read counters DSV ${dsv?.totalDays} (205) · Transport Barge #1 ${tb1?.totalDays} (179)`);
  info(`fresh workbook ${rt.workbook.byteLength} bytes · re-read ${rt.reread.rows.filter(r => r.kind === 'vessel').length} vessel rows · kinds ${JSON.stringify(kindsOf(rt.reread))}`);
});

// (4) other revisions: report only
for (const [name, file] of [['REV 08A', REV08A], ['REV 00', REV00]]) section(`(4) read ${name} (report only)`, file, () => {
  try {
    const gx = readGanttWorkbook(file);
    const vessels = gx.rows.filter(r => r.kind === 'vessel');
    const spans = vessels.reduce((n, v) => n + v.spans.length, 0);
    info(`sheet "${gx.sheetName}" · header ${gx.dateHeader.startDate}→${gx.dateHeader.endDate} (row ${gx.dateHeader.row}) · ${vessels.length} vessel rows · ${spans} spans · ${gx.meta.mergedRanges} merges · platforms ${gx.meta.platforms.length} · warnings ${gx.warnings.length}`);
    info(`vessels: ${first3(vessels.map(v => `${v.label} [${v.spans.length} spans, counter ${v.totalDays}]`))}`);
    pass++; console.log(`PASS  ${name} readable`);
  } catch (e) { info(`${name} not parsed with current layout rules: ${e.message}`); pass++; console.log(`PASS  ${name} reported (no assertion)`); }
});

// (5) export fresh + template workbooks to scratch, re-read
if (g && conv) section('(5) export to scratch and re-read', REV08B, () => {
  mkdirSync(SCRATCH, { recursive: true });
  const { project, meta } = conv;
  const cpm = solveCPM(project);
  const fresh = projectToGanttWorkbook(project, cpm, { day0: meta.day0, meta, title: g.meta.title, sheetName: 'REV XLSX-TEST' });
  const p1 = join(SCRATCH, 'gantt-fresh.xlsx'); writeFileSync(p1, Buffer.from(fresh));
  const r1 = readGanttWorkbook(readFileSync(p1));
  ok(r1.rows.filter(r => r.kind === 'vessel').length === project.resources.length, `fresh: ${p1} (${fresh.byteLength} B) re-read ${r1.rows.filter(r => r.kind === 'vessel').length} vessel rows = ${project.resources.length} resources, header ${r1.dateHeader.startDate}→${r1.dateHeader.endDate}`);
  const warnings = [];
  const tplBuf = readFileSync(REV08B);
  const tpl = projectToGanttWorkbook(project, cpm, { day0: meta.day0, meta, template: tplBuf, sheetName: g.sheetName, strictTemplate: true, warnings });
  const p2 = join(SCRATCH, 'gantt-template.xlsm'); writeFileSync(p2, Buffer.from(tpl));
  const r2 = readGanttWorkbook(readFileSync(p2), { sheet: g.sheetName });
  const v2 = r2.rows.filter(r => r.kind === 'vessel');
  ok(v2.length === project.resources.length && r2.meta.sheets.length === g.meta.sheets.length && r2.meta.platforms.length === g.meta.platforms.length,
    `template: ${p2} (${tpl.byteLength} B) keeps ${r2.meta.sheets.length} sheets + NTP (${r2.meta.platforms.length} platforms); ${v2.length} vessel rows re-read on "${r2.sheetName}"`);
  const hlv2 = v2.find(v => /^HLV/.test(v.label));
  ok(hlv2 && hlv2.spans.length === vesselOf(g, /^HLV/).spans.length && hlv2.totalDays === 145, `template HLV: ${hlv2?.spans.length} spans, counter ${hlv2?.totalDays} (= original 145, not the 146 active days)`);
  const plb = vesselOf(r2, /^PLB/);
  ok(plb?.totalDays === 88, `PLB counter attaches to PLB (not the 'Post Lay Survey' sub-row): ${plb?.totalDays} (expect 88)`);
  ok(JSON.stringify(kindsOf(r2)) === JSON.stringify(kindsOf(g)), `template row kinds identical to source: ${JSON.stringify(kindsOf(r2))}`);
  const sameRows = g.rows.every(r => r2.rows.some(x => x.row === r.row && x.kind === r.kind && x.label === r.label));
  ok(sameRows, 'every source row (vessel/counter/milestone/supplier/other) re-read at its original row number');
  // template fidelity: row attributes, cols, theme fills, original xf ids
  const sheetPath = pkgSheetPath(tplBuf, g.sheetName);
  const srcXml = strFromU8(unzipSync(new Uint8Array(tplBuf))[sheetPath]), outXml = strFromU8(unzipSync(new Uint8Array(tpl))[sheetPath]);
  const rowAttr = (x, r) => (x.match(new RegExp(`<row r="${r}"([^>]*)>`)) || ['', ''])[1].replace(/\s*\bspans="[^"]*"/, '');
  const hlvRow = vesselOf(g, /^HLV/).row, dsvRow = vesselOf(g, /^DSV/).row;
  ok(rowAttr(srcXml, hlvRow) === rowAttr(outXml, hlvRow) && rowAttr(srcXml, dsvRow) === rowAttr(outXml, dsvRow) && /ht="/.test(rowAttr(outXml, hlvRow)),
    `row attributes copied from template (HLV row ${hlvRow}:${rowAttr(outXml, hlvRow)})`);
  const colsOf = x => (x.match(/<cols>[\s\S]*?<\/cols>/) || [''])[0];
  ok(colsOf(srcXml) === colsOf(outXml) && colsOf(outXml).length > 0, `<cols> kept verbatim (${colsOf(outXml).length} chars)`);
  const hlvSrc = vesselOf(g, /^HLV/), hlvOut = vesselOf(r2, /^HLV/);
  const themedKept = hlvSrc.spans.filter((s, i) => s.colorTheme && hlvOut.spans[i]?.colorTheme && s.colorTheme.theme === hlvOut.spans[i].colorTheme.theme).length;
  ok(themedKept === hlvSrc.spans.filter(s => s.colorTheme).length, `theme fills stay theme refs on template rewrite (HLV: ${themedKept}/${hlvSrc.spans.filter(s => s.colorTheme).length})`);
  const xfKept = hlvSrc.spans.filter((s, i) => s.xf === hlvOut.spans[i]?.xf).length;
  ok(xfKept === hlvSrc.spans.length, `original cell style ids (fonts/borders) reused for ${xfKept}/${hlvSrc.spans.length} HLV spans`);
});
function pkgSheetPath(buf, name) {
  const pkg = unzipSync(new Uint8Array(buf));
  const wb = strFromU8(pkg['xl/workbook.xml']), rels = strFromU8(pkg['xl/_rels/workbook.xml.rels']);
  const rid = wb.match(new RegExp(`<sheet name="${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*r:id="(rId\\d+)"`))[1];
  return 'xl/' + rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))[1];
}

// (6) synthetic workbook (written by the exporter): text date header, 1904 date system, multi-row merge, fresh counter fallback
section('(6) synthetic: text header · date1904 · multi-row merge · fresh counter', null, () => {
  const project = {
    key: 'custom', name: 'synthetic', unit: 'd', horizon: 120, defaultCal: 'all7', calendars: {}, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
    resources: [{ id: 'V1', name: 'Vessel One', cap: 1, rate: 0, color: '#4472C4' }, { id: 'V2', name: 'Vessel Two', cap: 1, rate: 0, color: '#ED7D31' }],
    activities: [
      { id: 'V1-01', name: 'Mob PLTF', dur: 5, preds: [], req: { V1: 1 }, cal: 'all7', wbs: 'Vessel One' },
      { id: 'V1-02', name: 'Install PLTF', dur: 10, preds: [], req: { V1: 1 }, cal: 'all7', wbs: 'Vessel One' },
      { id: 'V2-01', name: 'Hook-up PLTF', dur: 7, preds: [], req: { V2: 1 }, cal: 'all7', wbs: 'Vessel Two' }],
  };
  const S = { 'V1-01': 0, 'V1-02': 8, 'V2-01': 30 }, F = { 'V1-01': 5, 'V1-02': 18, 'V2-01': 37 };
  const buf = projectToGanttWorkbook(project, { S, F }, { day0: '2027-01-01', sheetName: 'REV SYN', title: 'synthetic' });
  const base = readGanttWorkbook(buf);
  ok(base.dateHeader.startDate === '2027-01-01' && vesselOf(base, /One/)?.totalDays === 15 && vesselOf(base, /Two/)?.spans[0]?.start === '2027-01-31',
    `exporter output re-read: header ${base.dateHeader.startDate}→${base.dateHeader.endDate}, V1 counter ${vesselOf(base, /One/)?.totalDays} (active-days fallback = 15), V2 start ${vesselOf(base, /Two/)?.spans[0]?.start}`);
  ok(parseTextDate('1-Jan-27') === isoToSerial('2027-01-01') && parseTextDate('01 Feb 2027') === isoToSerial('2027-02-01') && parseTextDate('2027-03-01') === isoToSerial('2027-03-01') && parseTextDate('foo') === null, 'parseTextDate: 1-Jan-27 / 01 Feb 2027 / ISO / junk');
  // mutate the package: header row → text dates; add a multi-row merge in the grid
  const pkg = unzipSync(new Uint8Array(buf));
  let sx = strFromU8(pkg['xl/worksheets/sheet1.xml']);
  const textSx = sx.replace(/<c r="([A-Z]+)2" s="2"><v>(\d+)<\/v><\/c>/g, (m, col, v) => { const iso = serialToIso(+v); const [Y, M, D] = iso.split('-'); return `<c r="${col}2" s="2" t="inlineStr"><is><t>${+D}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+M - 1]}-${Y.slice(2)}</t></is></c>`; })
    .replace(/<mergeCells count="(\d+)">/, (m, n) => `<mergeCells count="${+n + 1}"><mergeCell ref="D9:F10"/>`);
  const zip = (sheetXml, wbXml) => zipSync({ ...pkg, 'xl/worksheets/sheet1.xml': strToU8(sheetXml), ...(wbXml ? { 'xl/workbook.xml': strToU8(wbXml) } : {}) });
  const gText = readGanttWorkbook(zip(textSx));
  ok(gText.meta.textHeader && gText.dateHeader.startDate === base.dateHeader.startDate && gText.dateHeader.endDate === base.dateHeader.endDate && vesselOf(gText, /One/)?.spans[1]?.start === '2027-01-09',
    `text header '1-Jan-27' style: ${gText.dateHeader.startDate}→${gText.dateHeader.endDate}, V1 span 2 starts ${vesselOf(gText, /One/)?.spans[1]?.start}`);
  ok(gText.warnings.length === 1 && /multi-row merge D9:F10/.test(gText.warnings[0]), `multi-row merge warned: ${JSON.stringify(gText.warnings[0])}`);
  // 1904 date system: serials shift by 1462, workbookPr date1904="1"
  const sx1904 = sx.replace(/<c r="([A-Z]+)2" s="2"><v>(\d+)<\/v><\/c>/g, (m, col, v) => `<c r="${col}2" s="2"><v>${+v - 1462}</v></c>`);
  const wb1904 = strFromU8(pkg['xl/workbook.xml']).replace('<sheets>', '<workbookPr date1904="1"/><sheets>');
  const g1904 = readGanttWorkbook(zip(sx1904, wb1904));
  ok(g1904.meta.date1904 && g1904.dateHeader.startDate === base.dateHeader.startDate && vesselOf(g1904, /Two/)?.spans[0]?.start === '2027-01-31',
    `date1904 workbook: header ${g1904.dateHeader.startDate}, V2 start ${vesselOf(g1904, /Two/)?.spans[0]?.start}`);
  const rt = roundTrip(buf);
  ok(rt.ok, `synthetic roundTrip ok: ${JSON.stringify(rt.diff)}`);
  // header with no date row, only month labels ('Jan-2027') over day numbers 1..31
  const monthSx = sx.replace(/<row r="2"[^>]*>.*?<\/row>/, '<row r="2"/>');
  const gMonth = readGanttWorkbook(zip(monthSx));
  ok(gMonth.dateHeader.startDate === base.dateHeader.startDate && gMonth.dateHeader.endDate === base.dateHeader.endDate && vesselOf(gMonth, /Two/)?.spans[0]?.start === '2027-01-31',
    `month label + day-of-month header: ${gMonth.dateHeader.startDate}→${gMonth.dateHeader.endDate}, V2 start ${vesselOf(gMonth, /Two/)?.spans[0]?.start}`);
  // a hidden 'Rev.09' sheet with no date header in front of the live sheet is skipped
  const wbHidden = strFromU8(pkg['xl/workbook.xml']).replace('<sheets>', '<sheets><sheet name="Rev.09 (old)" sheetId="9" state="hidden" r:id="rIdOld"/>');
  const relsHidden = strFromU8(pkg['xl/_rels/workbook.xml.rels']).replace('</Relationships>', '<Relationship Id="rIdOld" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet9.xml"/></Relationships>');
  const gHidden = readGanttWorkbook(zipSync({ ...pkg, 'xl/workbook.xml': strToU8(wbHidden), 'xl/_rels/workbook.xml.rels': strToU8(relsHidden),
    'xl/worksheets/sheet9.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>old</t></is></c></row></sheetData></worksheet>') }));
  ok(gHidden.sheetName === 'REV SYN', `auto-pick skips header-less sheets: picked "${gHidden.sheetName}"`);
  // two rows with the same label stay two rows through export
  const dupBuf = zip(sx.replace(/>Vessel Two</g, '>Vessel One<'));
  const rtDup = roundTrip(dupBuf);
  ok(rtDup.ok && rtDup.reread.rows.filter(r => r.kind === 'vessel').length === 2, `duplicate row labels round-trip as 2 rows: ${JSON.stringify(rtDup.diff)}`);
  // task table (Task / Start / End with hours, no bar chart): readGanttWorkbook refuses, taskSheetToProject reads it
  const at = (iso, h = 0) => isoToSerial(iso) + h / 24;
  const cell = (ref, v) => typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  const trow = (r, ...vals) => `<row r="${r}">${vals.map((v, i) => v == null ? '' : cell('ABCD'[i] + r, v)).join('')}</row>`;
  const taskXml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + trow(2, 'Synthetic task plan') + trow(3, 'Task', 'Start(Calculated)', 'End(Calculated)', 'Progress') + trow(4, 'Phase A')
    + trow(5, 'Mobilise', at('2027-01-01', 8), at('2027-01-02', 12), 1) // 2 days
    + trow(6, 'Lift', at('2027-01-04'), at('2027-01-05'), 0)             // ends at 00:00 → 1 day, FS lag 1
    + trow(7, 'Survey', at('2027-01-04', 6), at('2027-01-04', 18), 0)     // overlaps Lift → SS lag 0
    + '</sheetData></worksheet>';
  const taskBuf = zip(taskXml);
  let refused = ''; try { readGanttWorkbook(taskBuf); } catch (e) { refused = e.message; }
  const ts = taskSheetToProject(taskBuf), byId = Object.fromEntries(ts.project.activities.map(a => [a.id, a]));
  const tsCpm = solveCPM(ts.project);
  ok(/No daily date header/.test(refused) && ts.meta.taskSheet && ts.meta.day0 === '2027-01-01' && ts.project.name === 'Synthetic task plan'
    && byId.R5.dur === 2 && byId.R5.wbs === 'Phase A' && byId.R6.dur === 1 && byId.R6.preds[0].type === 'FS' && byId.R6.preds[0].lag === 1
    && byId.R7.preds[0].type === 'SS' && byId.R7.preds[0].id === 'R6' && tsCpm.ES.R6 === 3 && tsCpm.ES.R7 === 3 && tsCpm.makespan === 4 && ts.project.resources[0].cap === 2,
    `task sheet: durs ${byId.R5.dur}/${byId.R6.dur}/${byId.R7.dur}, R6 ${byId.R6.preds[0].type}+${byId.R6.preds[0].lag}, R7 ${byId.R7.preds[0].type}, ES R6/R7 ${tsCpm.ES.R6}/${tsCpm.ES.R7}, CPM ${tsCpm.makespan} d, cap ${ts.project.resources[0].cap}`);
});

section('(U) uncertainty template round trip (F25)', null, () => {
  const P = datasets.construction();
  const live = P.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0);
  const [a, b] = live;
  const inputs = { [a.id]: { o: 1, ml: a.dur, p: a.dur + 3.5, dist: 'pert', basis: 'analyst' }, [b.id]: { o: b.dur, ml: b.dur, p: b.dur * 2, dist: 'tri', basis: 'template' } };
  const durs = P.activities.map(x => x.dur).join();
  const buf = uncertaintyToWorkbook(P, inputs);
  const back = readUncertaintyWorkbook(buf, P);
  const got = Object.fromEntries(back.rows.map(r => [r.id, { o: r.o, ml: r.ml, p: r.p, dist: r.dist, basis: r.basis }]));
  ok(back.ok && back.sheet === 'Uncertainty' && JSON.stringify(got) === JSON.stringify(inputs) && back.skipped.length === 0,
    `export → import gives back the same ranges on the same activities (${back.rows.length} rows, ${back.skipped.length} skipped)`);
  ok(P.activities.map(x => x.dur).join() === durs, 'export and import leave planned durations alone');
  const cplt = P.activities.find(x => x.status === 'Complete' || x.kind === 'LOE' || !x.dur);
  const H = ['Activity ID', 'Name', 'Planned duration', 'O', 'ML', 'P', 'Distribution', 'Basis'];
  const filled = writeXlsx([{ name: 'Uncertainty', rows: [H, [a.id, '', a.dur, 2, '', a.dur + 1, 'weird', ''], ['ZZ99', 'ghost', 3, 1, 2, 3],
    [b.id, '', b.dur, 9, 4, 3], [a.id, '', a.dur, 1, 2, 3], [live[2].id, '', live[2].dur, 'x', 2, 3], [live[3].id, '', live[3].dur, '', '', ''],
    ...(cplt ? [[cplt.id, '', 0, 1, 1, 1]] : [])] }]);
  const rd = readUncertaintyWorkbook(filled, P), why = Object.fromEntries(rd.skipped.map(x => [x.id + '@' + x.row, x.reason]));
  ok(rd.rows.length === 1 && rd.rows[0].id === a.id && rd.rows[0].ml === a.dur && rd.rows[0].dist === 'tri' && rd.rows[0].basis === 'template',
    'blank ML falls back to the planned duration; unknown distribution reads as triangular');
  ok(why['ZZ99@3'] === 'unknown' && why[b.id + '@4'] === 'range' && why[a.id + '@5'] === 'duplicate' && why[live[2].id + '@6'] === 'numbers' && (!cplt || why[cplt.id + '@8'] === 'complete') && !rd.skipped.some(x => x.id === live[3].id),
    'skip reasons per row: ' + rd.skipped.map(x => x.row + ':' + x.reason).join(', '));
  ok(/O \(9\) is greater than ML \(4\)/.test(rd.skipped.find(x => x.reason === 'range').detail), 'range skip names the activity and the broken bound');
  ok(readUncertaintyWorkbook(new Uint8Array([1, 2, 3]), P).reason === 'not-xlsx' && readUncertaintyWorkbook(writeXlsx([{ name: 'X', rows: [['a', 'b']] }]), P).reason === 'no-header', 'a non-workbook and a sheet without the template header are refused');
});

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
