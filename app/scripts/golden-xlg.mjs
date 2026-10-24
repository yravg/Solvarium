// RS-XLG.1..3 and .7 (EDATE) golden cases of the Excel Gantt Studio cores for engine-rs/golden/xlg.json (gen-engine-golden.mjs):
// sequence.js (phaseOf, platformOf, sequenceCheck), xlsxNames.js (remapNames) and xlsxNtp.js (evalNtp). Synthetic only, never client data.
import { phaseOf, platformOf, sequenceCheck, DEFAULT_RULES } from '../src/analysis/xlg/sequence.js';
import { remapNames } from '../src/io/xlsxNames.js';
import { evalNtp } from '../src/io/xlsxNtp.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const colName = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

const PF = [{ code: 'PFA', donor: null }, { code: 'PFAA', donor: 'DNAA' }, { code: 'PFAB', donor: 'DNAB' }, { code: 'QX7', donor: null }, { code: 'PFAC', donor: null }];
const WORDS = ['JKT', 'TS', 'Hook Up', 'HKP', 'hookup', 'Touch Up Paint', 'Tie-in @', 'tie in', 'Hydrotest', 'Pipelay', 'pipe lay', 'Remove TS & JKT', 'Removal of', 'topside',
  'Jacket', 'Transit', 'TSR Prep', 'Field move', 'WOW', 'Loadout JACKET', 'its', 'ts', 'hkpx', 'Ä TS', '日本 JKT'];

function labels(seed, n) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], out = [];
  for (let i = 0; i < n; i++) {
    const p = pick(PF), tok = r() < 0.2 && p.donor ? p.donor : r() < 0.1 ? 'ZZZ' : p.code, w = pick(WORDS);
    const glue = r() < 0.15 ? '' : r() < 0.5 ? ' ' : r() < 0.5 ? '(' : 'x';
    out.push(r() < 0.5 ? tok + glue + w : w + ' ' + (r() < 0.3 ? '(' + tok + ')' : tok) + (r() < 0.1 ? 'a' : ''));
  }
  return out;
}

function seqCases() {
  const cases = [];
  for (let c = 0; c < 30; c++) {
    const r = rng(100 + c), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    const ls = labels(200 + c, int(0, 40));
    const acts = ls.map((label, i) => { const start = int(-5, 80); return { id: 'a' + String(int(0, 60)).padStart(2, '0') + '-' + i, label, start, end: start + int(0, 12) }; });
    const rules = r() < 0.2 ? [{ before: 'TS', after: 'JKT' }, { before: 'PAINT', after: 'REMOVE' }, { before: 'HYDRO', after: 'TIEIN' }] : DEFAULT_RULES;
    const platforms = r() < 0.1 ? [] : PF.slice(0, int(1, PF.length));
    cases.push({ name: 'seq/' + c, input: { acts, platforms, rules }, ...ex(() => sequenceCheck({ acts, platforms, rules })) });
  }
  for (let c = 0; c < 12; c++) { // F145 min gaps and per-platform exceptions
    const r = rng(500 + c), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    const ls = labels(600 + c, int(4, 40));
    const acts = ls.map((label, i) => { const start = int(-5, 80); return { id: 'g' + String(int(0, 60)).padStart(2, '0') + '-' + i, label, start, end: start + int(0, 12) }; });
    const rules = DEFAULT_RULES.map(x => (r() < 0.5 ? { ...x, gap: int(0, 6) } : x));
    const exceptions = PF.slice(0, int(0, 3)).map(code => { const x = DEFAULT_RULES[int(0, DEFAULT_RULES.length - 1)]; return r() < 0.5 ? { platform: code, ...x, skip: true } : { platform: code, ...x, gap: int(0, 9) }; });
    const input = { acts, platforms: PF, rules, exceptions };
    cases.push({ name: 'seq/gap-' + c, input, ...ex(() => sequenceCheck(input)) });
  }
  for (const [n, rule] of [['bad-gap', { before: 'JKT', after: 'TS', gap: 1.5 }], ['neg-gap', { before: 'JKT', after: 'TS', gap: -1 }], ['str-gap', { before: 'JKT', after: 'TS', gap: '2' }]]) {
    const input = { acts: [], platforms: PF, rules: DEFAULT_RULES, exceptions: [{ platform: PF[0].code, ...rule }] };
    cases.push({ name: 'seq/' + n, input, ...ex(() => sequenceCheck(input)) });
  }
  cases.push({ name: 'seq/bad-rule', input: { acts: [], platforms: PF, rules: [{ before: 'JKT', after: 'NOPE' }] }, ...ex(() => sequenceCheck({ acts: [], platforms: PF, rules: [{ before: 'JKT', after: 'NOPE' }] })) });
  const bad = [{ id: 'a', label: 'PFAA TS', start: 1.5, end: 3 }];
  cases.push({ name: 'seq/bad-act', input: { acts: bad, platforms: PF, rules: DEFAULT_RULES }, ...ex(() => sequenceCheck({ acts: bad, platforms: PF, rules: DEFAULT_RULES })) });
  return cases;
}

function nameCases() {
  const cases = [];
  for (let c = 0; c < 20; c++) {
    const r = rng(500 + c), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[Math.floor(r() * a.length)];
    const oldSpans = [], newSpans = [];
    for (let row = 8; row < 8 + int(1, 5); row++) {
      let col = int(3, 6);
      for (let k = 0; k < int(1, 6); k++) {
        const len = int(0, 6), key = `r${row}-${k}`;
        oldSpans.push({ key, row, col, colEnd: col + len });
        if (r() > 0.25) { const nc = Math.max(3, col + int(-4, 9)); newSpans.push({ key, row: r() < 0.1 ? row + 1 : row, col: nc, colEnd: nc + len + int(-1, 2) }); }
        col += len + int(1, 5);
      }
    }
    const sheet = pick(['REV 1', 'Gantt', "Bob's plan", 'a!b', 'Plan Ä']), q = "'" + sheet.replace(/'/g, "''") + "'";
    const names = [];
    for (let i = 0; i < int(0, 25); i++) {
      const pre = pick([q, q.toLowerCase(), sheet.includes(' ') || sheet.includes("'") ? q : sheet, 'Other', "'Other sheet'"]);
      const sp = r() < 0.6 && oldSpans.length ? pick(oldSpans) : null;
      const cell = (r() < 0.5 ? '$' : '') + colName(sp ? int(sp.col, sp.colEnd) : int(1, 40)) + (r() < 0.5 ? '$' : '') + (sp ? sp.row : int(1, 14));
      names.push({ name: 'N' + i, ref: r() < 0.1 ? pre + '!' + cell + ':$Z$9' : r() < 0.05 ? '#REF!' : r() < 0.05 ? '"txt"' : pre + '!' + cell });
    }
    cases.push({ name: 'names/' + c, input: { names, sheet, oldSpans, newSpans }, ...ex(() => remapNames({ names, sheet, oldSpans, newSpans })) });
  }
  return cases;
}

// one NTP-like sheet: bar dates through the VBA functions, roll-ups, every operator and function, refusals that keep the cached value
function ntpCases() {
  const gantt = { sheet: 'REV 1', cells: [{ ref: 'A6', v: 'REV 1' }, { ref: 'B6', v: 'Rev 1' }], merges: [] };
  for (let c = 3; c <= 60; c++) gantt.cells.push({ ref: colName(c) + '2', v: 46000 + c });
  for (let i = 0; i < 12; i++) gantt.merges.push({ r1: 8 + i, c1: 3 + i * 4, r2: 8 + i, c2: 5 + i * 4 });
  const names = [{ name: 'sheet_name', ref: "'REV 1'!$A$6" }, { name: 'other_name', ref: "'REV 1'!$B$6" }, { name: 'broken', ref: '#REF!' }, { name: 'away', ref: 'Away!$C$9' },
    { name: 'own', ref: 'NTP!$B$1' }, { name: 'Dup', ref: "'REV 1'!$D$8" }, { name: 'dup', ref: "'REV 1'!$H$9" }];
  for (let i = 0; i < 12; i++) names.push({ name: 'BAR_' + i, ref: `'REV 1'!$${colName(3 + i * 4 + (i % 3))}$${8 + i}` });
  names.push({ name: 'LONE', ref: "'REV 1'!$BZ$30" });
  const F = [];
  for (let i = 0; i < 12; i++) {
    F.push(`INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(BAR_${i}),,,sheet_name))`, `INDIRECT(ADDRESS(2,GetLastColumnOfMerge(BAR_${i}),,,sheet_name))`);
  }
  F.push('MAX(A1:X1)', 'MIN(A1:X1,5)', 'SUM(A1:D1)+1', 'A1-B1', 'Y1+2', 'IF(Z1>0,"late","ok")', 'IF(Z1<0,1)', 'IF(0,1)', 'IF("x",1,2)', 'IFERROR(1/0,"bad")', 'IFERROR(A1,0)',
    'IFNA(C2,"na")', 'IFNA(1/0,0)', 'IFNA(D2,1)', '"a"&"b"&1&TRUE&C3', 'A1&"x"', '1.5&"x"', '(1+2)*3-4/8', '-(2-5)', '+3', '1/0+A1', 'A1+1/0', '"3"+2', '" 4 "*2', '"x"+1', 'TRUE+TRUE',
    'C3+1', 'C3=""', 'C3=0', 'C3<C4', '"abc"="ABC"', '"b">"A"', '1<"a"', '"a"<TRUE', 'FALSE<1', '1<>1', '2>=2', '2<=1', 'GetFirstColumnOfMerge(LONE)', 'GetLastColumnOfMerge(LONE)',
    "GetFirstColumnOfMerge('REV 1'!K10)", 'GetFirstColumnOfMerge(INDIRECT("\'REV 1\'!H9"))', 'GetFirstColumnOfMerge(broken)', 'GetFirstColumnOfMerge(missing)', 'GetFirstColumnOfMerge(1)',
    'GetFirstColumnOfMerge(own)', 'GetFirstColumnOfMerge(away)', 'INDIRECT("C2")', 'INDIRECT("\'rev 1\'!$E$2")', 'INDIRECT("nonsense")', 'INDIRECT(ADDRESS(2,5,1,TRUE,other_name))',
    'ADDRESS(2,3)', 'ADDRESS(1,28,,,"It\'s")', 'ADDRESS(0,3)', 'ADDRESS(2,3,4)', 'ADDRESS(2,3,1,FALSE)', 'INDIRECT("A1",FALSE)', 'Dup', 'DUP+0', 'sheet_name', 'missing', 'broken',
    'away', 'NOW()', 'A1:B1', 'A1^2', 'A1%', 'SUM()', 'MAX(C3:C5)', 'MAX(C2,C3)', 'MIN(B9)', 'SUM(C4:C6)', 'C5', 'C6*2', 'D2', 'E1', 'E1+1', 'F1', '1E3+0.25', '"un"terminated',
    'MAX(1,', 'IF(1,,2)', 'IF(0,1,)', 'A1 + B1', 'sum(a1:b1)', 'Away!C9', "'REV 1'!D2", "'REV 1'!D2:E2", 'IFERROR(Away!C9,1)');
  const cells = F.map((f, i) => ({ ref: colName(1 + (i % 24)) + (1 + Math.floor(i / 24)), f, v: i % 7 === 0 ? 'old' : i % 5 === 0 ? null : 46000 + i }));
  // plain values the formulas read; C3:C6 blanks / text / error / number, B9 text, the self and mutual cycles
  const taken = new Set(cells.map((c) => c.ref));
  const put = (ref, f, v) => { if (taken.has(ref)) { const k = cells.findIndex((c) => c.ref === ref); cells[k] = { ref, f, v }; } else cells.push({ ref, f, v }); };
  put('C3', null, null); put('C4', null, 'txt'); put('C5', null, { err: '#N/A' }); put('C6', null, true); put('B9', null, 'text');
  put('E1', 'F1+1', 3); put('F1', 'E1+1', 4); put('D2', 'C2', 9);
  const two = { sheet: 'Plan', cells: [{ ref: 'A1', f: 'B1*2', v: 0 }, { ref: 'B1', f: null, v: 21 }, { ref: 'C1', f: "INDIRECT(ADDRESS(1,2,,,\"Plan\"))", v: 0 }], names: [], gantt: { sheet: 'G', cells: [], merges: [] } };
  // RS-XLG.7 EDATE: month-end clamp (31 Jan + 1 m), leap years, negative and fractional months, non-number arguments, #NUM! range
  const ser = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000) + 25569;
  const ed = { sheet: 'CD', names: [], gantt: { sheet: 'G', cells: [], merges: [] }, cells: [
    { ref: 'A1', v: ser('2024-01-31') }, { ref: 'A2', v: ser('2025-01-31') }, { ref: 'A3', v: ser('2024-02-29') }, { ref: 'A4', v: ser('2024-03-31') },
    { ref: 'A5', v: 'x' }, { ref: 'A6', v: { err: '#N/A' } }, { ref: 'A7', v: ser('2024-03-08') + 0.75 }, { ref: 'A8', v: '14' },
    ...['EDATE(A1,1)', 'EDATE(A2,1)', 'EDATE(A3,12)', 'EDATE(A3,48)', 'EDATE(A4,-1)', 'EDATE(A4,-13)', 'EDATE(A1,1.9)', 'EDATE(A1,-1.9)', 'EDATE(A7,A8)',
      'EDATE(A2,1)+5', 'EDATE(A5,1)', 'EDATE(A1,A5)', 'EDATE(A6,1)', 'EDATE(A1,"2")', 'EDATE(A1)', 'EDATE(TRUE,1)', 'EDATE(0,1)', 'EDATE(1,-1)', 'EDATE(61,0)',
      'EDATE(3000000,1)', 'EDATE(A1,-1500000)', 'EDATE(A1,1E300)', 'EDATE(A1,1/0)', 'EDATE("2024-01-31",1)', 'EDATE(A3,-24)', 'IFERROR(EDATE(0,1),"bad")', 'EDATE(B30,1)', 'MAX(EDATE(A1,1),A2)',
    ].map((f, i) => ({ ref: 'B' + (i + 1), f, v: 0 })),
    { ref: 'B30', f: 'A1+0', v: 0 },
  ] };
  return [
    { name: 'ntp/sheet', input: { sheet: 'NTP', cells, names, gantt }, ...ex(() => evalNtp({ sheet: 'NTP', cells, names, gantt })) },
    { name: 'ntp/own-sheet', input: two, ...ex(() => evalNtp(two)) },
    { name: 'ntp/edate', input: ed, ...ex(() => evalNtp(ed)) },
  ];
}

export function xlgGolden() {
  const all = [...labels(1, 120), ...labels(2, 60).map((l) => l.toUpperCase()), 'PFAAJKT', 'Remove TS (DNAB)', 'PFAAx JKT', ''];
  return {
    labels: all.map((label) => ({ label, phase: phaseOf(label), platform: platformOf(label, PF) })),
    platforms: PF,
    sequence: seqCases(),
    names: nameCases(),
    ntp: ntpCases(),
  };
}
