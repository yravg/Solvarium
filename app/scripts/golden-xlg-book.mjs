// RS-XLG.24 golden cases of the Sync and Workbook pane cores (analysis/xlg/xlgBook.js ripplePreview, writebackDiff, revisionCompare;
// io/xlsxNtp.js traceNtp, ntpDependents) for engine-rs/golden/xlg-book.json (gen-engine-golden.mjs): { name, fn, input, out } per call,
// a refusal as { error }. The hand-computed cases of test-xlg-book.mjs, the synthetic vessel book (xlg-synth.mjs: push PFAA JKT +5 and
// the shared save), and seeded synthetic calls (seed 2330). Synthetic names only.
import * as E from '../src/engine/engine.js';
import { ripplePreview, writebackDiff, revisionCompare } from '../src/analysis/xlg/xlgBook.js';
import { traceNtp, ntpDependents } from '../src/io/xlsxNtp.js';
import { writeBook, bookFacts, rowsOf } from '../src/workspace/logic/xlgBook.js';
import { pushBar } from '../src/workspace/logic/xlgSync.js';
import { readGanttWorkbook, ganttToProject } from '../src/io/xlsxGantt.js';
import { synthBook } from './xlg-synth.mjs';

const FNS = { ripplePreview, writebackDiff, revisionCompare, traceNtp, ntpDependents };
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const rt = (x) => JSON.parse(JSON.stringify(x));
const colName = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function xlgBookGolden() {
  const cases = [];
  const c = (name, fn, input) => {
    const i = rt(input);
    try { cases.push({ name, fn, input: i, out: rt(FNS[fn](i)) }); } catch (e) { cases.push({ name, fn, input: i, error: e.message }); }
  };

  // ---- hand-computed (test-xlg-book.mjs)
  const before = [{ id: 'a', label: 'A', vessel: 'V1', start: 0, end: 4 }, { id: 'b', label: 'B', vessel: 'V1', start: 4, end: 6 }, { id: 'c', label: 'C', vessel: 'V2', start: 2, end: 9 }, { id: 'd', label: 'D', vessel: 'V2', start: 9, end: 10 }];
  const after = [{ id: 'a', label: 'A', vessel: 'V1', start: 3, end: 7 }, { id: 'b', label: 'B', vessel: 'V1', start: 7, end: 9 }, { id: 'c', label: 'C', vessel: 'V2', start: 2, end: 9 }, { id: 'd', label: 'D', vessel: 'V2', start: 9, end: 12 }];
  c('ripple/unit', 'ripplePreview', { before, after });
  c('ripple/same', 'ripplePreview', { before, after: before });
  c('ripple/vessel-moved', 'ripplePreview', { before, after: [{ id: 'a', label: 'A', vessel: 'V9', start: 1, end: 4 }] });
  c('ripple/bad-start', 'ripplePreview', { before: [{ id: 'a', label: 'A', vessel: 'V', start: 0.5, end: 1 }], after: [] });
  c('ripple/bad-label', 'ripplePreview', { before: [], after: [{ id: 'a', label: 7, vessel: 'V', start: 0, end: 1 }] });
  c('ripple/no-label', 'ripplePreview', { before: [{ id: 'a', vessel: 'V', start: 0, end: 1 }], after: [] });
  c('writeback/unit', 'writebackDiff', {
    sheet: 'G',
    before: { merges: [{ ref: 'C8:E8', label: 'X' }, { ref: 'H8:I8', label: 'X' }, { ref: 'C9:D9', label: 'Y' }, { ref: 'F9:F9', label: 'Z' }], names: [{ name: 'NX1', ref: "'G'!$D$8" }, { name: 'NX2', ref: 'G!$H$8' }, { name: 'NY', ref: "'G'!$C$9" }, { name: 'NZ', ref: "'G'!$F$9" }, { name: 'K', ref: '"txt"' }, { name: 'O', ref: "'Other'!$C$8" }] },
    after: { merges: [{ ref: 'J8:K8', label: 'X' }, { ref: 'D8:F8', label: 'X' }, { ref: 'C9:D9', label: 'Y' }, { ref: 'M9:N9', label: 'W' }], names: [{ name: 'NX1', ref: "'G'!$D$8" }, { name: 'NX2', ref: 'G!$J$8' }, { name: 'NY', ref: "'G'!$C$9" }, { name: 'NZ', ref: "'G'!$F$9" }, { name: 'K', ref: '"txt"' }, { name: 'O', ref: "'Other'!$C$8" }] },
    ntp: [{ sheet: 'NTP', ref: 'B2', f: 'GetFirstColumnOfMerge(NX1)+nx2', before: 1, after: 2 }, { sheet: 'NTP', ref: 'B3', f: 'B2', before: { err: '#REF!' }, after: { err: '#REF!' } }, { sheet: 'NTP', ref: 'B4', f: '"NY"&1', before: 'a', after: 'b' }],
  });
  c('writeback/quotes', 'writebackDiff', {
    sheet: "it's",
    before: { merges: [{ ref: 'B5:D5', label: 'Q' }, { ref: 'bad', label: 'R' }], names: [{ name: 'N1', ref: "='it''s'!$C$5" }, { name: 'N2', ref: "'IT''S'!C5:D5" }, { name: 'N3', ref: "'it''s'!$C$5x" }, { name: 'N4', ref: "='it''s'!" }, { name: 'N5', ref: "'a'!b'!C5" }] },
    after: { merges: [{ ref: 'C5:E5', label: 'Q' }], names: [{ name: 'N1', ref: "='it''s'!$D$5" }, { name: 'N2', ref: "'it''s'!$A$1" }] },
    ntp: [{ sheet: 'S', ref: 'A1', f: "N1+'N2'!A1+\"n1\"+n1+N1.x+_N1", before: 1, after: 1 }, { sheet: 'S', ref: 'A2', f: 'N2+N1', before: true, after: 0 }, { sheet: 'S', ref: 'A3', f: null, before: null, after: 0 }, { sheet: 'S', ref: 'A4', f: '"a""N1"&N2', after: 3 }, { sheet: 'S', ref: 'A5', f: '"N1', before: [1], after: [2] }],
  });
  c('writeback/bad-ref', 'writebackDiff', { sheet: 'G', before: { merges: [], names: [{ name: 'X', ref: 5 }] }, after: { merges: [], names: [] }, ntp: [] });
  const base = { bars: [{ label: 'J1', vessel: 'H', start: 100, end: 109 }, { label: 'S', vessel: 'H', start: 110, end: 115 }, { label: 'S', vessel: 'H', start: 120, end: 121 }, { label: 'Call', vessel: 'H', start: 130, end: 130 }],
    ntp: [{ sheet: 'NTP', ref: 'D9', label: 'J1', value: 100 }, { sheet: 'NTP', ref: 'D10', label: 'x', value: 'TBA' }, { sheet: 'NTP', ref: 'D11', label: 'y', value: 7 }] };
  const compare = { bars: [{ label: 'J1', vessel: 'H', start: 105, end: 114 }, { label: 'S', vessel: 'H', start: 115, end: 115 }, { label: 'S', vessel: 'H', start: 125, end: 126 }, { label: 'Tow', vessel: 'A', start: 140, end: 142 }],
    ntp: [{ sheet: 'NTP', ref: 'D9', label: 'J1', value: 105 }, { sheet: 'NTP', ref: 'D10', label: 'x', value: 'TBC' }, { sheet: 'NTP', ref: 'D11', label: 'y', value: 7 }, { sheet: 'NTP', ref: 'D12', label: 'new', value: 1 }] };
  c('revision/unit', 'revisionCompare', { base, compare });
  c('revision/errors', 'revisionCompare', { base: { bars: [], ntp: [{ sheet: 'N', ref: 'A1', value: { err: '#N/A' } }, { sheet: 'N', ref: 'A2', value: { err: '#N/A' } }, { sheet: 'N', ref: 'A3', value: null }, { sheet: 'N', ref: 'A4' }] },
    compare: { bars: [], ntp: [{ sheet: 'N', ref: 'A1', value: { err: '#N/A' } }, { sheet: 'N', ref: 'A2', value: { err: '#REF!' } }, { sheet: 'N', ref: 'A3', value: 0 }, { sheet: 'N', ref: 'A4', label: 'l', value: 1 }] } });
  c('revision/bad-vessel', 'revisionCompare', { base: { bars: [{ label: 'a', vessel: null, start: 1, end: 2 }], ntp: [] }, compare: { bars: [], ntp: [] } });

  // ---- the synthetic vessel book
  const { book } = synthBook();
  const { project, meta } = ganttToProject(readGanttWorkbook(book));
  const cpm = E.solveCPM(project), jkt = project.activities.find(a => a.name === 'PFAA JKT').id;
  const pushed = pushBar(project, jkt, 5).project, cpm5 = E.solveCPM(pushed);
  c('ripple/book', 'ripplePreview', { before: rowsOf(project, cpm, meta), after: rowsOf(pushed, cpm5, meta) });
  const w = writeBook({ project: pushed, res: cpm5, meta, raw: book, base: 'synthetic' });
  const a = bookFacts(book), b = bookFacts(w.bytes), now = new Map(b.ntp.map(x => [x.sheet + '!' + x.ref, x.v]));
  c('writeback/book', 'writebackDiff', { sheet: a.sheet, before: { merges: a.merges, names: a.names }, after: { merges: b.merges, names: b.names },
    ntp: a.ntp.map(x => ({ sheet: x.sheet, ref: x.ref, f: x.f, before: x.v, after: now.has(x.sheet + '!' + x.ref) ? now.get(x.sheet + '!' + x.ref) : x.v })) });
  const side = (f) => ({ bars: f.bars, ntp: f.ntp.map(x => ({ sheet: x.sheet, ref: x.ref, label: x.label, value: x.v })) });
  c('revision/book', 'revisionCompare', { base: side(a), compare: side(b) });
  for (const [tag, f] of [['linked', a], ['written', b]]) {
    const input = f.inputs[0];
    for (const x of [...input.cells.map(x => x.ref), 'Z99']) c(`trace/book-${tag}-${x}`, 'traceNtp', { ...input, ref: x });
    for (const x of input.cells.map(x => x.ref)) c(`deps/book-${tag}-${x}`, 'ntpDependents', { ...input, ref: x });
    input.gantt.merges.forEach((m, i) => c(`deps/book-${tag}-bar${i}`, 'ntpDependents', { ...input, bar: m }));
  }

  // ---- seeded synthetic calls
  const r = rng(2330), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (xs) => xs[int(0, xs.length - 1)];
  const VS = ['HLV', 'CSV', 'DSV', 'PLV'], LB = ['JKT', 'TS', 'Hook Up', 'Paint', 'Tow', 'Call'];
  for (let k = 0; k < 20; k++) {
    const n = int(0, 14), bs = [];
    for (let i = 0; i < n; i++) { const s = int(-5, 60); bs.push({ id: 'b' + int(0, 12), label: pick(LB), vessel: pick(VS), start: s, end: s + int(0, 9) }); }
    const as = bs.filter(() => r() < 0.85).map(x => (r() < 0.5 ? { ...x, start: x.start + int(-3, 6), end: x.end + int(-2, 8), vessel: r() < 0.1 ? pick(VS) : x.vessel } : x));
    if (r() < 0.3) as.push({ id: 'n' + k, label: 'New', vessel: pick(VS), start: 3, end: 5 });
    c('ripple/seed-' + k, 'ripplePreview', { before: bs, after: as });
  }
  for (let k = 0; k < 20; k++) {
    const sheet = pick(['G', 'Gantt', "Rev's"]), q = (s) => (r() < 0.5 ? "'" + s.replace(/'/g, "''") + "'" : s);
    const ms = [], ma = [];
    for (let i = 0; i < int(0, 10); i++) {
      const row = int(6, 14), c1 = int(3, 30), len = int(0, 8), label = pick(LB);
      ms.push({ ref: colName(c1) + row + ':' + colName(c1 + len) + row, label });
      if (r() < 0.85) { const d = int(-4, 6); ma.push({ ref: colName(Math.max(1, c1 + d)) + row + ':' + colName(Math.max(1, c1 + d + len + int(-1, 2))) + row, label }); }
    }
    if (r() < 0.4) ma.push({ ref: 'AH' + int(6, 14) + ':AK' + int(6, 14), label: 'New' });
    const nb = [], na = [];
    for (let i = 0; i < int(0, 8); i++) {
      const m = ms.length && r() < 0.7 ? pick(ms) : null, name = 'N' + i;
      const ref = m ? '=' + q(sheet) + '!$' + m.ref.match(/^[A-Z]+/)[0] + '$' + m.ref.match(/\d+/)[0] : pick(["'Other'!$C$8", '"text"', 'NTP!B2', q(sheet) + '!$A$1']);
      nb.push({ name, ref });
      if (r() < 0.8) { const j = ms.indexOf(m), t = j >= 0 && ma[j] && r() < 0.7 ? ma[j] : null; na.push({ name, ref: t ? '=' + q(sheet) + '!$' + t.ref.match(/^[A-Z]+/)[0] + '$' + t.ref.match(/\d+/)[0] : ref }); }
    }
    if (r() < 0.2) ms.push({ ref: 'zz', label: 'odd' });
    const vals = [1, 2, 46400, 'TBA', true, null, { err: '#REF!' }, { err: '#N/A' }];
    const ntp = [];
    for (let i = 0; i < int(0, 6); i++) ntp.push({ sheet: 'NTP', ref: 'B' + (i + 2), f: pick(['N0+1', 'GetFirstColumnOfMerge(n1)', '"N2"&N3', "'N4'!A1+N4", null, 'MAX(N0,N1,N0)']), before: pick(vals), after: pick(vals) });
    c('writeback/seed-' + k, 'writebackDiff', { sheet, before: { merges: ms, names: nb }, after: { merges: ma, names: na }, ntp });
  }
  for (let k = 0; k < 20; k++) {
    const side2 = () => {
      const bars = [];
      for (let i = 0; i < int(0, 12); i++) { const s = int(46000, 46060); bars.push({ label: pick(LB), vessel: pick(VS.slice(0, 2)), start: s, end: s + int(0, 9) }); }
      const ntp = [];
      for (let i = 0; i < int(0, 6); i++) ntp.push({ sheet: pick(['NTP', 'MS']), ref: 'C' + int(2, 6), label: pick(['', 'x', 'y']), value: pick([46400, 46401, 'TBA', 0, { err: '#N/A' }, true]) });
      return { bars, ntp };
    };
    c('revision/seed-' + k, 'revisionCompare', { base: side2(), compare: side2() });
  }
  for (let k = 0; k < 12; k++) {
    const names = [{ name: 'Bar1', ref: "='G'!$D$9" }, { name: 'bar2', ref: 'G!$K$9' }, { name: 'Here', ref: '=$A$1' }, { name: 'Gone', ref: '#REF!' }, { name: 'sn', ref: "='G'!$A$1" }];
    const gantt = { sheet: 'G', cells: [{ ref: 'A1', v: 'G' }, ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(col => ({ ref: colName(col) + '2', v: 46390 + col }))], merges: [{ r1: 9, c1: 3, r2: 9, c2: 7 }, { r1: 9, c1: 10, r2: 9, c2: 12 }] };
    const F = ['GetFirstColumnOfMerge(Bar1)', 'GetLastColumnOfMerge(bar2)', 'INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(Bar1),1,TRUE,sn))', 'A1+1', 'MAX(A1:B2)', 'IF(A2>0,B1,C1)', 'FOO(1)', 'A3', 'B3', 'Here*2', 'Gone', 'GetFirstColumnOfMerge(INDIRECT("G!E9"))', 'SUM(A1,B1)-A2', 'IFERROR(1/0,7)', 'Missing+1', "'G'!C2+0", 'Other!A1'];
    const cells = [];
    for (const ref of ['A1', 'B1', 'C1', 'A2', 'B2', 'A3', 'B3']) cells.push(r() < 0.75 ? { ref, f: pick(F), v: int(0, 9) } : { ref, f: null, v: pick([3, 'x', null]) });
    const input = { sheet: 'S', cells, names, gantt };
    for (const ref of ['A1', 'B1', 'C1', 'A2', 'B2', 'A3', 'B3', 'C9']) c(`trace/seed-${k}-${ref}`, 'traceNtp', { ...input, ref });
    for (const ref of ['A1', 'B1', 'A2', 'B3']) c(`deps/seed-${k}-${ref}`, 'ntpDependents', { ...input, ref });
    for (const [i, bar] of gantt.merges.entries()) c(`deps/seed-${k}-bar${i}`, 'ntpDependents', { ...input, bar });
  }
  return { cases };
}
