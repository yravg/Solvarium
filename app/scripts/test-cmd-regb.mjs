// Script commands N..Z that were unsupported (parity/w4-regB): the General Report ("spend report") family and the commands bound over logic the app already has.
// Spend report ground truth: Spider GUI exports of probe MAT01 (scripts/fixtures/regb-mat01: raw tables in, spendrep_wbs_day(.cum).txt out).
// Hand-computed expectations elsewhere on small synthetic projects. No client data. Usage: node scripts/test-cmd-regb.mjs
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';
import { docTable } from '../src/workspace/logic/docSheets.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

const FIX = fileURLToPath(new URL('./fixtures/regb-mat01/', import.meta.url));
const raw = () => Object.fromEntries(readdirSync(FIX + 'raw').map(f => ['in/' + f, readFileSync(FIX + 'raw/' + f)]));
const tsv = (f) => { const L = readFileSync(FIX + f, 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t')); return { cols: L[0], rows: L.slice(1) }; };
const sameNum = (a, b) => (a === '' || a == null || b === '' || b == null) ? (a === '' || a == null) && (b === '' || b == null) : Math.abs(+a - +b) <= 1e-9 * Math.max(1, Math.abs(+b));
const sameTable = (got, want) => got.cols.length === want.cols.length && got.cols.every((c, i) => c === want.cols[i]) && got.rows.length === want.rows.length
  && got.rows.every((r, i) => r.every((v, j) => (j < 2 ? String(v) === want.rows[i][j] : sameNum(v, want.rows[i][j] === undefined ? '' : want.rows[i][j]))));
const SETUP = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\nPROJCALCSCHED ();\n';
const REP = (cum) => 'PROJSETSPENDREPRESET ();\nPROJSETSPENDREPMATALL ();\nPROJSETSPENDREPCOSTALL ();\nPROJSETSPENDREPCOMMONALL ();\nPROJSETSPENDREPRESALL (WorkLoadSum);\n'
  + `PROJSETSPENDREP (PERIOD : DAY, CUMULATIVE : ${cum});\nPROJMAKESPENDREPWBS (struct_main);\n`;
const sess = () => createSession({ E, fs: memFs(raw()), now: () => Date.UTC(2026, 0, 19, 9, 0) });
const curDoc = (s) => { const c = s.state.c07; return c && c.docs[c.cur]; };

await t('spend report (General Report by WBS): MAT01 day / cumulative against the Spider export', () => {
  for (const [cum, file] of [['N', 'spendrep_wbs_day.txt'], ['Y', 'spendrep_wbs_day_cum.txt']]) {
    const s = sess(), r = s.run(SETUP + REP(cum));
    ok(r.exit === 0, 'script exits 0 (' + file + ')' + (r.exit ? ' ' + JSON.stringify(r.log.filter(l => l.status !== 'ok').map(l => l.command + ': ' + l.message)) : ''));
    const d = curDoc(s);
    ok(!!d, 'the report is the current document');
    if (d) { const got = docTable(d); ok(sameTable(got, tsv(file)), 'cells equal ' + file + (sameTable(got, tsv(file)) ? '' : '\n' + JSON.stringify(got.cols) + '\n' + JSON.stringify(got.rows))); }
  }
});

await t('spend report commands are bound, not unsupported', () => {
  for (const n of ['PROJSETSPENDREP', 'PROJSETSPENDREPRESET', 'PROJSETSPENDREPMATALL', 'PROJSETSPENDREPCOSTALL', 'PROJSETSPENDREPCOMMONALL', 'PROJSETSPENDREPRESALL', 'PROJMAKESPENDREPWBS'])
    ok(entryOf(n).status !== 'unsupported', n + ' status ' + entryOf(n).status);
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
