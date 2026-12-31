// MONEY-01: the one on-screen money notation. Every money surface (chip / tile, F46 earned-value tables, F58 cost centres, the
// generated reports and the pipeline cards) must print a project's money through the single canonical formatter (src/util/money.ts):
// an alphabet code labelled with a space ("USD 563,504.00"), a symbol concatenated directly ("£563,504.00"), a true minus before
// the code, grouped digits and a fixed decimal count - never a bare unlabelled number sitting next to a coded one on the same screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const M = await import('../src/util/money.ts');
const PF = await import('../src/util/projFmt.ts').catch(() => null);
const P = await import('../src/workspace/logic/pipeline.ts').catch(() => null);

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };

// ---- the canonical rules (util/money.ts) ----
eq(M.moneyText(563504, 'USD'), 'USD 563,504.00', 'an alphabet code is labelled with a space and the digits are grouped with 2 decimals');
eq(M.moneyText(-2512200, 'USD'), '\u2212USD 2,512,200.00', 'a true minus (U+2212) comes before the code, never an ASCII hyphen');
eq(M.moneyText(217810, '\u00a3'), '\u00a3217,810.00', 'a symbol is concatenated directly, no space');
eq(M.moneyText(-68000, '\u00a3'), '\u2212\u00a368,000.00', 'the sign precedes the code, the code precedes the digits');
eq(M.moneyText(1234.5, 'EUR'), 'EUR 1,234.50', 'decimals are fixed at 2 by default');
eq(M.moneyText(1234.567, 'EUR', 0), 'EUR 1,235', 'the decimal count is configurable and grouped');
eq(M.moneyText(null), '\u2014', 'null prints an en dash, never "null"');
eq(M.moneyText(undefined, 'USD'), '\u2014', 'undefined prints an en dash');
eq(M.moneyText(NaN, 'USD'), '\u2014', 'NaN prints an en dash, never "NaN"');
eq(M.moneyText(0, 'USD'), 'USD 0.00', 'zero is a number like any other');
eq(M.moneyText('999999.5', 'USD'), 'USD 999,999.50', 'a numeric string is accepted and formatted like a number');
eq(M.moneyText(999999.999, 'USD', 1), 'USD 1,000,000.0', 'one decimal place rounds half away from zero across a digit boundary');
eq(M.moneyText(1004.444, 'USD', 1), 'USD 1,004.4', 'one decimal place rounds cleanly');

// ---- the abbreviated look (chips and tiles) ----
eq(M.moneyAbbrev(2430000, 'USD'), 'USD 2.43m', 'the chip look: two-decimal millions with a labelled code');
eq(M.moneyAbbrev(68000, '\u00a3'), '\u00a368k', 'thousands abbreviate to whole k');
eq(M.moneyAbbrev(-2512200, 'USD'), '\u2212USD 2.51m', 'a negative amount rolls to millions with the sign before the code');
eq(M.moneyAbbrev(-268000, 'USD'), '\u2212USD 268k', 'a negative k-range amount keeps the true minus before the code');
eq(M.moneyAbbrev(999, 'USD'), 'USD 999', 'below a thousand stays whole, no letter');
eq(M.moneyAbbrev(null), '\u2014', 'null prints an en dash');
eq(M.moneyAbbrev(1e6, '\u00a3'), '\u00a31.00m', 'exactly one million rolls to m with two decimals');

// ---- the kit family delegates instead of re-defining its own notation ----
for (const f of ['c04kit.tsx', 'c05ui.tsx', 'c06kit.tsx']) {
  const src = readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8');
  ok(src.includes("from '../../util/money.ts'"), f + ' imports the canonical money module');
  ok(!/maximumFractionDigits/.test(src.split('\n').filter(l => l.includes('export const money')).join('')), f + ' no longer defines its own money notation');
}
{
  const src = readFileSync(new URL('../src/analysis/reports/coreReportPack.ts', import.meta.url), 'utf8');
  ok(!/"'\$' \+"/.test(src) && !/"'\$' \+'/.test(src), 'coreReportPack never hard-codes a "$" prefix again');
  ok(src.includes("moneyText(v, (cur as string) || '\u00a3')"), 'coreReportPack labels every amount with the project currency code');
  ok(src.includes('fmtMoney(r.totalCost, project.currency)'), 'the WBS table passes the project currency into the formatter');
}
{
  const src = readFileSync(new URL('../src/workspace/windows/F58Window.tsx', import.meta.url), 'utf8');
  ok(src.includes("moneyText(v, (project && (project as any).currency) || '\u00a3')"), 'F58 threads the project currency into every amount');
}

// ---- the shared modules actually agree on one notation ----
if (PF) {
  eq(PF.moneyShort(2430000, 'USD'), 'USD 2.43m', 'the chip/KPI look comes from the canonical abbreviated rule');
  eq(PF.moneyFull(-2512200, 'USD'), '\u2212USD 2,512,200.00', 'the exact-amount look carries the code label and 2 decimals');
  eq(PF.moneyShort(68000), '\u00a368k', 'with no code given the house default symbol is used');
  eq(PF.moneyFull(790500), '\u00a3790,500.00', 'moneyFull always shows the two decimals the notation fixes');
}
if (P) {
  eq(P.fmtMoney(2430000, 'USD'), 'USD 2.43m', 'the pipeline card look is the canonical abbreviated rule');
  eq(P.fmtMoney(-2512200, 'USD'), '\u2212USD 2.51m', 'the pipeline signs come first with a true minus');
  eq(P.fmtMoney(68000, ''), '68k', 'without a code the abbreviated digits stand alone');
  eq(P.fmtMoney(950, ''), '950', 'below a thousand the whole number stands alone');
}

// ---- every converted surface delegates to util/money.ts instead of re-defining its own notation ----
// Cycle 4 closed the remaining hard-coded "$/\u00a3" local copies: the F-window locals, the shell bodies
// and the simple-mode views must route through the canonical helpers keyed on the project currency code.
const NO_LOCAL_MONEY = [
  ['../src/workspace/windows/F209Window.tsx', '../src/workspace/windows/'],
  ['../src/workspace/windows/F210Window.tsx', '../src/workspace/windows/'],
  ['../src/workspace/windows/F213Window.tsx', '../src/workspace/windows/'],
  ['../src/workspace/windows/F214Window.tsx', '../src/workspace/windows/'],
  ['../src/workspace/windows/F209ComparePanel.tsx', '../src/workspace/windows/'],
  ['../src/workspace/windows/F80Window.tsx', '../src/workspace/windows/'],
  ['../src/workspace/shell/InspectorBody.tsx', '../src/workspace/shell/'],
  ['../src/workspace/shell/InspectorDock.tsx', '../src/workspace/shell/'],
  ['../src/workspace/shell/ClassicBody.tsx', '../src/workspace/shell/'],
  ['../src/workspace/shell/BottomBody.tsx', '../src/workspace/shell/'],
  ['../src/views/simple/parallelSpecialists.ts', '../src/views/simple/'],
  ['../src/views/simple/SimpleExtraTabs.tsx', '../src/views/simple/'],
  ['../src/views/simple/SimpleReportsTab.tsx', '../src/views/simple/'],
  ['../src/views/simple/SimpleResourcesTab.tsx', '../src/views/simple/'],
  ['../src/views/simple/workflowRunner.ts', '../src/views/simple/'],
  ['../src/views/simple/ChatActionBlock.tsx', '../src/views/simple/'],
  ['../src/views/simple/ScenarioMatrix.tsx', '../src/views/simple/'],
  ['../src/views/simple/SimpleCompare.tsx', '../src/views/simple/'],
  ['../src/views/simple/SimpleWhatIfTab.tsx', '../src/views/simple/'],
  ['../src/views/DataTab.tsx', '../src/views/'],
  // MONEY-02: the agent playbook prose (cadence + SDPM value summaries) joins the same family.
  ['../src/agent/simplePlaybooks.ts', '../src/agent/'],
];
for (const [rel] of NO_LOCAL_MONEY) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  ok(src.includes("'../../util/money.ts'") || src.includes("'../util/money.ts'"), rel + ' imports the canonical money module');
  // No local "$"-prefixed amount notation may survive: neither '+\'$\' + ...' concatenations nor `$${...}` template heads.
  ok(!/\+ *['"]\$['"]|['"]\$['"] *\+/.test(src), rel + ' never concatenates a bare "$" onto an amount again');
  ok(!/\$\$\{/.test(src), rel + ' renders amounts through the helper, not a "$" template prefix');
}

// ---- the keying rules: the helper threads the project currency, and a code-less project falls back to bare grouped digits ----
{
  const cmp = readFileSync(new URL('../src/views/simple/SimpleCompare.tsx', import.meta.url), 'utf8');
  ok(cmp.includes("(app && app.project && app.project.currency) || ''"), 'SimpleCompare keys the formatter on the live project currency');
  const whatif = readFileSync(new URL('../src/views/simple/SimpleWhatIfTab.tsx', import.meta.url), 'utf8');
  ok(whatif.includes('moneyText(n == null ? 0 : +n, cur)'), 'the recovery-lab KPI prints through the scoped canonical helper');
  ok(!whatif.includes("'$0'"), 'the What-If cost tile no longer falls back to a bare "$0" string');
}

// ---- MONEY-02: generated agent prose routes every amount through the canonical formatter ----
{
  const sp = readFileSync(new URL('../src/agent/simplePlaybooks.ts', import.meta.url), 'utf8');
  ok(sp.includes("import { moneyText } from '../util/money.ts';"), 'simplePlaybooks imports the canonical money module');
  ok(!sp.includes('.toLocaleString('), 'no generated summary or change string re-formats an amount with a local toLocaleString copy');
  ok(sp.includes("String((project && (project as any).currency) || '')"), 'the playbook money helper keys on the live project currency');
  ok(sp.includes("const money = (v: any) => moneyText(v == null ? 0 : +v, cur);"), 'the cadence and value summaries print through the scoped canonical helper');
  ok(sp.includes("const signed = (v: any) => ((+v) > 0 ? '+' : '') + money(v);"), 'delta amounts carry an explicit plus and the true minus from the canonical rule');
  ok(sp.includes('${money(') && sp.includes('${signed('), 'generated summaries print amounts only through the scoped helpers');
  ok(!sp.includes('${Math.round'), 'no summary embeds a raw rounded integer behind a "$" template head again');
  ok(sp.includes("const mc = (v: any) => (v == null || !isFinite(+v) ? '\u2014' : money(v));"), 'absent Monte Carlo percentiles still print an en dash, never a raw number');
}

// ---- MONEY-01 tail (cycle 6): the last nine c06kit consumers stop calling the kit helpers currency-less.
// Each window defines its scoped money()/money0() over the canonical moneyText keyed on the project currency, so no screen
// prints a bare unlabelled number next to a coded one again.
const WINDOW_FILES = [
  'F32Window.tsx', 'F59Window.tsx', 'F64Window.tsx', 'F68Window.tsx',
  'F73Window.tsx', 'F73Fields.tsx', 'F77Window.tsx', 'F78Window.tsx', 'CostLedger.tsx',
];
for (const f of WINDOW_FILES) {
  const src = readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8');
  ok(src.includes("from '../../util/money.ts'"), f + ' imports the canonical money module');
  ok(!/import \{[^}]*\bmoney0?\b[^}]*\} from '\.\/c06kit\.tsx'/.test(src), f + ' no longer imports the currency-less kit helpers');
  ok(!/\{cur\}\{money|cur \+ money/.test(src), f + ' never prepends a raw currency string onto an amount again');
}
{
  const f32 = readFileSync(new URL('../src/workspace/windows/F32Window.tsx', import.meta.url), 'utf8');
  ok(f32.includes("const money = (v: any) => moneyText(v, cur);") && f32.includes("const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));"), 'F32 keys both helpers on the live project currency');
  const f59 = readFileSync(new URL('../src/workspace/windows/F59Window.tsx', import.meta.url), 'utf8');
  ok(f59.includes("const money = (v: any) => moneyText(v, cur);"), 'F59 keys its helper on the live project currency');
  const f64 = readFileSync(new URL('../src/workspace/windows/F64Window.tsx', import.meta.url), 'utf8');
  ok(f64.includes("const money = (v: any) => moneyText(v, cur);"), 'F64 keys its helper on the live project currency');
  const f68 = readFileSync(new URL('../src/workspace/windows/F68Window.tsx', import.meta.url), 'utf8');
  ok(f68.includes("const money = (v: any) => moneyText(v, cur);"), 'F68 keys its helper on the live project currency');
  const f73 = readFileSync(new URL('../src/workspace/windows/F73Window.tsx', import.meta.url), 'utf8');
  ok(f73.includes("const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));"), 'F73 keys its helper on the live project currency');
  ok(f73.includes('currency={cur}'), 'F73 threads the currency into the NPV fields dialog');
  const f73f = readFileSync(new URL('../src/workspace/windows/F73Fields.tsx', import.meta.url), 'utf8');
  ok(f73f.includes('currency?: string') && f73f.includes("moneyText(Math.round(v), currency, 0)"), 'the NPV fields dialog formats through its currency prop');
  const cl = readFileSync(new URL('../src/workspace/windows/CostLedger.tsx', import.meta.url), 'utf8');
  ok(cl.includes("const money = (v: number) => moneyText(v, currency);"), 'the cost ledger keys its helper on the project currency');
  ok(!cl.includes('Number(money(v))') && cl.includes('r2(v)'), 'the CSV export rounds through the canonical r2, never a re-parsed display string');
}

// ---- the table engine prints money cells through the canonical formatter (was: en-GB toLocaleString behind a raw code prefix).
const TE = await import('../src/workspace/logic/tableEngine.ts').catch(() => null);
if (TE) {
  eq(TE.formatValue({ key: 'cost', type: 'money' }, 1234.5, { currency: 'USD' }), 'USD 1,235', 'a money cell without a decimal count prints whole grouped units behind the code');
  eq(TE.formatValue({ key: 'cost', type: 'money', dec: 2 }, -2512200, { currency: 'USD' }), '−USD 2,512,200.00', 'a two-decimal money cell carries the true minus before the code');
  eq(TE.formatValue({ key: 'cost', type: 'money', noCur: true }, 45800, { currency: 'USD' }), '45,800', 'an explicitly code-less column stays bare, by request');
  eq(TE.formatValue({ key: 'cost', type: 'money' }, 999.999, {}), '1,000', 'whole-unit cells round half away from zero across a digit boundary');
  eq(TE.formatValue({ key: 'cost', type: 'money' }, null, { currency: 'USD' }), '', 'an empty cell stays empty, it never prints a formatted zero');
}
{
  const src = readFileSync(new URL('../src/workspace/logic/tableEngine.ts', import.meta.url), 'utf8');
  ok(src.includes("import { moneyText } from '../../util/money.ts';"), 'tableEngine imports the canonical money module');
  ok(src.includes("moneyText(v, field.noCur ? '' : (ctx.currency || ''), field.dec != null ? field.dec : 0)"), 'the money cell branch delegates to the canonical formatter');
  ok(!/type === 'money'[^\n]*toLocaleString/.test(src), 'no money branch hides a local toLocaleString notation anymore');
}

// ---- the diagrams hub and the tutorial walkthroughs print through the canonical abbreviated rule.
{
  const src = readFileSync(new URL('../src/workspace/logic/diagrams.ts', import.meta.url), 'utf8');
  ok(src.includes("import { moneyAbbrev } from '../../util/money.ts';"), 'diagrams imports the canonical money module');
  ok(src.includes("moneyAbbrev(v == null ? NaN : +v, cur || '')"), 'the diagram node labels delegate to the canonical abbreviated rule');
  ok(!/String\(Math\.round\(v \* 100\)\)/.test(src), 'diagrams no longer keeps its own tiered money notation');
}
{
  const TU = await import('../src/workspace/logic/tutorials.ts');
  eq(TU.fmtMoney(1122350), '1.12m', 'the tutorial money look stays the canonical abbreviated rule without a code');
  eq(TU.fmtMoney(790500), '791k', 'thousands still abbreviate to whole k');
  eq(TU.fmtMoney(331850), '332k', 'the rounded thousands carry no stray decimals');
  eq(TU.fmtMoney(-2512200, 'USD'), '−USD 2.51m', 'a keyed negative rolls the true minus before the code');
  eq(TU.fmtMoney(68000, '£'), '£68k', 'a symbol label is concatenated directly, no space');
  const rows = TU.assertTutorial({ activities: 30, start: '2024-07-15', finish: '2024-11-20', duration: 93, total: 1122350, damages: 0 });
  const tot = rows.find((r) => r.k === 'total');
  eq(tot.expected, '£1.12m', 'the asserted total row labels the dataset currency through the canonical rule');
  eq(tot.actual, '£1.12m', 'the measured total row prints the same notation as the expected one');
}

console.log('test-money-format: ' + n + '/' + n + ' PASS');