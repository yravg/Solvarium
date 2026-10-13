// W-71: the F33 gap register status is derived from the audit tables (docs/prds/spider-project-gap-audit.md) and compared with the hand-set one.
// A new drift fails here. The rows in ACKNOWLEDGED differ on purpose until the owner reviews them: the register gap (Spider data unknown, a book
// value) is not the same thing as the feature the plan names, which the audit scores. Usage: node scripts/test-gap-status.mjs
import { readFileSync } from 'node:fs';
import { GAPS, mergeGaps, setGap, auditStatuses, derivedStatus, gapDrift } from '../src/workspace/logic/gaps.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const md = `| EXP-004 | P1 | partial | x | y |\n| CMP-003 | P1 | missing | x | y |\n| SIG-001 | file.js evidence |\n| ABC-001 | P1 | partial | x | y |`;
const au = auditStatuses(md);
eq(au, { 'EXP-004': 'partial', 'CMP-003': 'missing', 'SIG-001': 'done', 'ABC-001': 'partial' }, 'not-done rows carry their status, a row of the done table is done');
eq([derivedStatus({ plan: 'SIG-001' }, au), derivedStatus({ plan: 'CMP-003' }, au), derivedStatus({ plan: 'SIG-001, EXP-004' }, au), derivedStatus({ plan: 'no ids here' }, au), derivedStatus({ plan: 'ZZZ-999' }, au)], ['built', 'missing', 'partial', null, null], 'built when all done, missing when none started, partial when mixed, null without an audited requirement');
eq(gapDrift([{ id: 'a', plan: 'SIG-001', status: 'missing' }, { id: 'b', plan: 'SIG-001', status: 'built' }, { id: 'c', plan: 'SIG-001', status: 'na' }, { id: 'd', plan: 'x', status: 'partial' }], au).map(r => r.id), ['a'], 'drift = merged status differs from the derived one; na and unaudited rows are skipped');
const g11 = GAPS.find(g => g.id === 'G-11'), changed = mergeGaps(setGap({}, 'G-11', { status: 'missing' }, '2026-10-12'));
ok(gapDrift(changed, { 'SIG-001': 'done' }).some(r => r.id === 'G-11') && g11.status === 'built', 'a hand edit of the status in the register shows up as drift');

const real = auditStatuses(readFileSync(new URL('../../docs/prds/spider-project-gap-audit.md', import.meta.url), 'utf8'));
ok(Object.keys(real).length >= 200, 'the audit file gives its requirement rows (' + Object.keys(real).length + ')');
const ACKNOWLEDGED = ['G-02', 'G-05', 'G-06', 'G-08', 'G-10']; // G-16 no longer drifts; G-10: LOB-002 / LOB-003 are done in the audit (audit2), the register row is the owner's call
eq(gapDrift(mergeGaps({}), real).map(r => r.id), ACKNOWLEDGED, 'no register status drifts from the audit beyond the acknowledged rows');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
