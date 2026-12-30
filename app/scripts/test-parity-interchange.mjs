// Real-World File Interchange & Lossless Round-Trip Parity Gate (Track 3).
// Boots the Rust WASM engine in Node, runs full export -> re-import -> F9 CPM parity across
// .slv, .xer, P6 XML, MS Project XML, IFC 4.3, Universal .xlsx, .csv, plus Rust .sprj binary round-trip
// and malformed-file safety checks.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineApi } from '../src/engine/engineApi.js';
import { runInterchangeParityAudit } from '../src/io/parityInterchangeAudit.ts';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');

let pass = 0;
let fail = 0;
const check = (ok, msg) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
};

// Boot Rust WASM so IFC 4.3, SLV, XER, MSPDI, and SPRJ run through the real compiled Rust WASM binary.
const wasmMod = await import(join(pkgDir, 'solvarium_wasm.js'));
const wasmBytes = readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm'));
await wasmMod.default({ module_or_path: wasmBytes });
await engineApi.load(wasmMod);

const report = runInterchangeParityAudit();
console.log(
  `Fixture: "${report.fixtureSummary.name}" — ${report.fixtureSummary.activities} acts, `
  + `${report.fixtureSummary.wbsCount} WBS, ${report.fixtureSummary.links} links (${report.fixtureSummary.negativeLags} neg), `
  + `${report.fixtureSummary.constraints} constraints, ${report.fixtureSummary.milestones} milestones, `
  + `${report.fixtureSummary.calendars} cals, ${report.fixtureSummary.resources} resources, makespan=${report.fixtureSummary.makespan}d`,
);

for (const r of report.rows) {
  const detail = `acts=${r.activitiesAfter}/${r.activitiesBefore} links=${r.linksAfter}/${r.linksBefore} `
    + `types=[${r.linkTypesPreserved.join(',')}] negLag=${r.negativeLagsPreserved} cstr=${r.constraintsPreserved} `
    + `ms=${r.milestonesPreserved} split=${r.splitsPreserved} cals=${r.calendarsPreserved} hol=${r.holidaysPreserved} `
    + `res=${r.resourcesPreserved} rate=${r.ratesPreserved} exp=${r.expensesPreserved} bl=${r.baselinesPreserved} `
    + `act=${r.actualsPreserved} codes=${r.codesPreserved} notes=${r.notesPreserved} utf8=${r.utf8Preserved} `
    + `F9=${r.cpmMakespanAfter}d (ref ${r.cpmMakespanBefore}d) bytes=${r.byteLength}`;
  check(r.ok, `${r.label}: ${detail}${r.issues.length ? ' | ISSUES: ' + r.issues.join('; ') : ''}`);
}

for (const m of report.malformedCases) {
  check(m.handledSafely, `Malformed [${m.format}] ${m.name} -> "${m.headline}" (${m.stepsCount} steps)`);
}

// Verify Rust WASM slv_detect_format recognizes both JS .slv, Rust .slv, and .ifc bytes
{
  const detIfc = JSON.parse(wasmMod.slv_detect_format(new TextEncoder().encode('ISO-10303-21;\nHEADER;\n')));
  check(detIfc.ok && detIfc.detected.format === 'ifc', `WASM slv_detect_format detects IFC 4.3 (${detIfc.detected?.format})`);

  const sprjBytes = (() => {
    const out = [];
    const pushU32 = (n) => out.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255);
    const pushU16 = (n) => out.push(n & 255, (n >>> 8) & 255);
    const pushStr = (s) => { const b = [...new TextEncoder().encode(s)]; pushU32(b.length); out.push(...b); };
    const pushTagStr = (tag, s) => { const b = [...new TextEncoder().encode(s)]; pushU16(tag); pushU16(5); pushU16(b.length); out.push(...b); };
    // SPRJ magic 0x2E539A16 LE
    out.push(0x16, 0x9a, 0x53, 0x2e);
    pushStr('Spider Project');
    pushU32(14);
    pushStr('DemoSprj');
    pushU32(24);
    pushTagStr(0x47, 'DEMO');
    pushTagStr(0x02, 'Demo Sprj');
    out.push(111, 0x00, 0x0a);
    pushU32(4);
    out.push(0x04);
    pushU16(0);
    // Single minimal record
    const rec = [];
    const rU16 = (n) => rec.push(n & 255, (n >>> 8) & 255);
    const rTag = (tag, s) => { const b = [...new TextEncoder().encode(s)]; rU16(tag); rU16(5); rU16(b.length); rec.push(...b); };
    rec.push(0x28, 0, 0, 0, 0, 111, 0);
    rTag(1, 'S1');
    rTag(2, 'Spider Activity');
    rec.push(0, 0, 0, 0, 1, 2, 3, 4);
    out.push(...rec, 0, 0, 0, 0, 0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0a);
    return new Uint8Array(out);
  })();
  const detSprj = JSON.parse(wasmMod.slv_detect_format(sprjBytes));
  check(detSprj.ok && detSprj.detected.format === 'sprj', `WASM slv_detect_format detects .sprj (${detSprj.detected?.format})`);
  const impSprj = JSON.parse(wasmMod.slv_import_foreign('sprj', sprjBytes, 'sample.sprj'));
  check(impSprj.ok && impSprj.format === 'sprj', 'WASM slv_import_foreign decodes .sprj into SlvDocument with SourceEnvelope');
  const expSprj = JSON.parse(wasmMod.slv_export_foreign(JSON.stringify(impSprj.document), 'sprj'));
  const roundBytes = Uint8Array.from(Buffer.from(expSprj.base64 || '', 'base64'));
  check(expSprj.ok && roundBytes.length === sprjBytes.length && roundBytes.every((v, i) => v === sprjBytes[i]), `WASM .sprj byte-exact SourceEnvelope round-trip (${roundBytes.length} bytes)`);
}

console.log(`\nSUMMARY: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
