// F33 Spider discrepancy and gap register: structured data and pure helpers.
//   GAPS (G-01..G-20 of the Spider PRD section 21: gap, impact and plan are the PRD's; status, owner, closing story and review date are ours and editable),
//   DISCREPANCIES (book vs Spider vs asserted value, PRD 20.3 plus two open points found while computing), EVIDENCE_RUNS (G-18, DOC-only semantics),
//   PARITY (what HANDOFF.md 'Spider resource-constrained scheduling' settled and what it did not).
//   The editable part lives in project.ext.F33 = { gaps: { 'G-18': { status, owner, story, reviewed } }, evidence: { id: status }, log: [{ date, title, text, by }] }.
//   mergeGaps(ext) / setGap(ext, id, patch, today, by) / setEvidence(ext, id, status, today, by) / addLog(ext, entry) are pure (return a new ext slice).
//   verifyDiscrepancies() recomputes every number of the discrepancy table that can be computed (working-day counts, deltas, shares) so a row never rests on a typed figure alone.
//   gapsMarkdown(...) exports the register; testComment(row) is the comment a test carries for a discrepancy.

export const STATUS = ['built', 'partial', 'missing', 'na'];

const G = (id?: any, gap?: any, impact?: any, plan?: any, status?: any, owner?: any, story?: any, note?: any) => ({ id, gap, impact, plan, status, owner, story, note: note || '' });
export const GAPS = [
  G('G-01', 'Portfolio view not captured in the demo session', 'Portfolio UI designed from docs only', 'Design ours; verify with PP4 sample', 'partial', 'Product', 'SP-16-05'),
  G('G-02', 'Import wizards (MSP XML, XER, text) not captured', 'Import UX is ours', 'IMP-005', 'partial', 'Import/Export', 'SP-14-05'),
  G('G-03', 'WEB/API endpoints undocumented', 'No wire compatibility', 'Publish own OpenAPI (WEB-001)', 'partial', 'Server', 'SP-16-07'),
  G('G-04', 'RCS / Optimization algorithms proprietary', 'Only tolerance-based parity', 'AT-040 to AT-046 tolerances', 'partial', 'Engine', 'SP-19-02'),
  G('G-05', 'Three-scenario curve shapes unpublished', 'SDPM targets may differ slightly', 'RSK-008 calibration vs AT-082', 'missing', 'Risk', 'none yet'),
  G('G-06', 'Success probability values GUI-only', 'Book values only for AT-083', 'RSK-009 makes them exportable', 'partial', 'Risk', 'none yet'),
  G('G-07', 'Variance-trend report produced no document', 'None stated', 'CMP-003', 'partial', 'Forensics', 'SP-AA-13'),
  G('G-08', 'P6 XML not documented, fidelity unknown', 'Unknown fidelity', 'EXP-004', 'partial', 'Import/Export', 'SP-14-09'),
  G('G-09', 'Demo Lite switch location not verified', 'Edition gating details', 'EDN-001', 'na', 'Product', 'plan gate', 'Solvarium gates by plan (free = 2 active projects); there is no demo switch.'),
  G('G-10', 'Time-location animation seen only in docs', 'Motion spec is ours', 'LOB-002, LOB-003', 'partial', 'Product', 'none yet'),
  G('G-11', 'Signal colours not visibly rendered in table', 'Unclear if a setting is needed', 'SIG-001', 'built', 'Gantt', 'gantt-layers'),
  G('G-12', 'Bar drag left an empty undo list', 'Drag semantics unknown', 'Section 17.4 defines ours', 'partial', 'Gantt', 'gantt parity'),
  G('G-13', 'English help older than the 26.10 tables', 'Minor', 'RU manual for details', 'na', '-', 'not applicable', 'Not a Solvarium item: concerns Spider\'s English help file.'),
  G('G-14', 'MSP XML label "minutes/year 2400" vs minutes/week', 'Cosmetic', 'Confirm in the dialog', 'built', 'Import/Export', 'mspxml.js'),
  G('G-15', 'Do milestones count against the 40-activity cap', 'Free-tier rule', 'We count them (EDN-002)', 'na', 'Product', 'SP-21-05', 'No activity cap exists; the counted unit is active projects. Decision pending in SP-21-05.'),
  G('G-16', 'GUI rejects dotted codes, TSV import accepts them', 'Migration friction', 'ACT-003 allows dotted codes', 'built', 'Import/Export', 'SP-21-03'),
  G('G-17', 'Currency semantics of CostCur fields', 'None stated', 'FIN-006', 'partial', 'Cost', 'none yet'),
  G('G-18', 'Much of section 6 is DOC only, not measured', 'Risk of misreading help text', 'Targeted RUN tests before v1', 'partial', 'Engine', 'SP-21-02'),
  G('G-19', 'Book data partly unreadable, assumptions in rebuild', 'Checkpoints depend on assumptions', 'Marked in AT-050/051; re-verify', 'na', '-', 'not applicable', 'Not a Solvarium item: concerns the Spider training-book data.'),
  G('G-20', 'Reference-book matching rules not exercised', 'REF-002 behaviour inferred', 'Build tests from the RU manual', 'missing', 'Product', 'none yet'),
];

const D = (id?: any, item?: any, book?: any, spider?: any, asserted?: any, basis?: any, note?: any, story?: any) => ({ id, item, book, spider, asserted, basis, note, story: story || '' });
export const DISCREPANCIES = [
  D('D-01', 'CF s2 (levelling)', '16/11/2009 · 115 d · R$556,252', '19/11/2009 · 124 d · R$579,234.40', 'feasible · duration <= 124 d · cost reported', 'asserted',
    'Book row is inconsistent: 01/06 to 16/11/2009 is 121 working days, 01/06 to 19/11 is 124. The test asserts the Spider run, not the book.', 'SP-20-39'),
  D('D-02', 'CF s3 cost', 'R$543,560', 'R$551,768.00', 'R$551,768.00', 'asserted', 'Delta 8,208 = 192 h x R$42.75. Optimization Plus (AT-043).', 'SP-20-40'),
  D('D-03', 'Management share', '33.15 %', '33.16 %', '33.16 % (two decimals)', 'asserted', '166,478.40 / 502,094.40 = 33.157 %: rounds to 33.16, truncates to 33.15. The book is OCR or rounding.', 'SP-20-41'),
  D('D-04', 'Floor double link', 'about 63.5 d', '60 d', '60 d (7 activities, double links)', 'asserted', 'Book lags are unreadable, so 63.5 d is not computable. The test comment records this.', 'SP-20-42'),
  D('D-05', 'River dates', 'July in the text', 'June in screenshots and engine', 'starts 15/06, 21/06, 24/06, 22/07 · finish 27/07/2011 12:00', 'asserted', 'AT-033. Screenshots and engine win; the July text is informational.', 'SP-20-43'),
  D('D-06', 'Financial cost', '14,768.92', '14,786.92', '14,786.92', 'asserted', 'Book digit transposition. 1,091.20 + 3,242.72 + 4,878.19 + 5,574.81 = 14,786.92.'),
  D('D-07', 'EUR funding', '"R$55,000 = EUR 27,368.58"', 'formula total mixes currencies', '27,368.58 and -55,000.00 both shown', 'informational', 'Shown side by side, never as a conversion (AT-045).'),
  D('D-08', 'A19 control cost', 'R$271,414', 'not reproducible', 'not tested', 'excluded', 'Excluded: not reproducible. Listed by the harness with the PRD reference (SP-20-38).', 'SP-20-46'),
  D('D-09', 'BL2 duration', 'AT-072: 92 d, finish 14/10/2009', '98 working days (Mon-Fri) from 01/06', 'not asserted yet', 'informational', 'Open point: define "92 d" before the test is fixed.'),
  D('D-10', 'SDPM probability', '71.6 % at 17/08; 70 % at 18/08 08:22', 'a distribution cannot fall with time', 'not asserted yet', 'informational', 'Define the target curve (AT-082 / AT-083).'),
];

const E = (id?: any, sem?: any, tag?: any, fixture?: any, build?: any, tol?: any, status?: any) => ({ id, semantics: sem, tag, fixture, build, tolerance: tol, status });
export const EVIDENCE_RUNS = [
  E('EV-01', 'Skills (resource skill levels)', 'DOC', 'FX-SKL-01', '23.08.006', 'cost 0.5 %', 'needs run'),
  E('EV-02', 'Teams (multi-resource crews)', 'DOC', 'FX-TEA-01', '23.08.006', 'cost 0.5 %', 'needs run'),
  E('EV-03', 'Variable load', 'DOC', 'FX-VLO-01', '23.08.006', 'peak +/-0.1 h', 'needs run'),
  E('EV-04', 'Material levelling', 'DOC', 'FX-MAT-01', '23.08.006', 'stock +/-0.5 unit', 'needs run'),
  E('EV-05', 'Solvarium skills, windows', 'Own', 'test:arcl', '-', 'n/a (own semantics)', 'built'),
];
export const EVIDENCE_STATUS = ['needs run', 'run', 'built'];

// HANDOFF.md 'Spider resource-constrained scheduling': what the data settled (each pinned by test:spider-rsc) and what it did not
const P = (id?: any, state?: any, text?: any, evidence?: any) => ({ id, state, text, evidence });
export const PARITY = [
  P('P-01', 'settled', 'Serial priority list, earliest resource-feasible start; not a time-driven scheme.', 'test:spider-rsc'),
  P('P-02', 'settled', 'Start search is event driven: jump to the blocker\'s finish, the start rolls to the next shift, the finish stays at shift end.', 'test:spider-rsc'),
  P('P-03', 'settled', 'Resource calendars in levelling are the effective calendar of the CPM step (activity AND resource calendars).', 'test:spider-rsc'),
  P('P-04', 'settled', 'Demand = Number x Load / 100; capacity = resource Number; a crew expands to its members; a skill pool takes the first member that fits.', 'test:spider-rsc'),
  P('P-05', 'settled', 'Priority key = [priority field, -Prior, shorter duration, total float, order]; Prior is not propagated to predecessors.', 'test:spider-rsc'),
  P('P-06', 'settled', 'Field values come from the CPM plus the resource dependencies the file already carries.', 'test:spider-rsc'),
  P('P-07', 'settled', 'A hammock takes no resource and never drives; the delay reason names the binding jump.', 'test:spider-rsc'),
  P('P-08', 'settled', 'Optimization Plus equals Advance on 4 of 5 comparable projects; no search beyond the kernel is visible in an export.', 'test:spider-rsc'),
  P('P-09', 'open', 'The priority field is a Spider run option stored in no export; the default `start` is a choice.', 'needs an export that records run options'),
  P('P-10', 'open', 'Bridge 5 export is 36/36 only with the file\'s exported AlapStart (state of an earlier levelling).', 'needs the same project before and after one levelling'),
  P('P-11', 'open', 'Tie order after field and Prior: shorter duration chosen; the data discriminates only on one project.', 'one sample'),
  P('P-12', 'open', 'Duration Adjustment (f_Adjusted): the rule that chose 24 h is not derivable from one sample.', 'one sample'),
  P('P-13', 'open', 'RSC drag equals Spider on 7/7 and 2/2 samples but only 5/13 and 16/29 on the road and bridge.', 'no priority variant reproduces it'),
  P('P-14', 'open', 'Optimization / Optimization Plus search and Standard / Previous version: nothing in an export separates them.', 'exports'),
  P('P-15', 'open', 'Not modelled: workload / productivity durations, variable load, split activities, teams, materials, Switch / Trigger.', 'G-18'),
];

// ---- editable layer (project.ext.F33)
const slice = (ext?: any) => ({ gaps: {}, evidence: {}, log: [], ...(ext || {}) });
export function mergeGaps(ext?: any) {
  const o = slice(ext).gaps;
  return GAPS.map((g?: any) => ({ ...g, ...(o[g.id] || {}), reviewed: (o[g.id] || {}).reviewed || null }));
}
export function mergeEvidence(ext?: any) {
  const o = slice(ext).evidence;
  return EVIDENCE_RUNS.map((e?: any) => ({ ...e, status: o[e.id] || e.status }));
}
const label = { built: 'Built', partial: 'Partial', missing: 'Missing', na: 'Not applicable' };
export const statusLabel = (s?: any) => (label as Record<string, any>)[s] || s;
const MAXLOG = 200;
export function addLog(ext?: any, entry?: any) { const s = slice(ext); return { ...s, log: [{ by: '', text: '', ...entry }, ...s.log].slice(0, MAXLOG) }; }
/** change status / owner / story of one gap: stamps the review date and logs what changed (returns the new ext slice) */
export function setGap(ext?: any, id?: any, patch?: any, today?: any, by = '') {
  const base = GAPS.find((g?: any) => g.id === id); if (!base) return slice(ext);
  const s = slice(ext), before = { ...base, ...(s.gaps[id] || {}) };
  const clean: Record<string, any> = {}; for (const k of ['status', 'owner', 'story']) if (patch[k] != null && patch[k] !== before[k]) clean[k] = patch[k];
  if (clean.status && !STATUS.includes(clean.status)) return s;
  if (!Object.keys(clean).length) return s;
  const next = { ...s, gaps: { ...s.gaps, [id]: { ...(s.gaps[id] || {}), ...clean, reviewed: today } } };
  const what = Object.keys(clean).map((k?: any) => k + ' ' + (k === 'status' ? statusLabel(before[k]) + ' -> ' + statusLabel(clean[k]) : (before[k] || '-') + ' -> ' + clean[k])).join(', ');
  return addLog(next, { date: today, title: id + ' changed', text: what, by });
}
export function setEvidence(ext?: any, id?: any, status?: any, today?: any, by = '') {
  if (!EVIDENCE_RUNS.some((e?: any) => e.id === id) || !EVIDENCE_STATUS.includes(status)) return slice(ext);
  const s = slice(ext), prev = (mergeEvidence(s).find((e?: any) => e.id === id) || {}).status;
  if (prev === status) return s;
  return addLog({ ...s, evidence: { ...s.evidence, [id]: status } }, { date: today, title: id + ' evidence run', text: prev + ' -> ' + status, by });
}
export function counts(rows?: any) { const c = { built: 0, partial: 0, missing: 0, na: 0 }; rows.forEach((r?: any) => { (c as Record<string, any>)[r.status]++; }); return c; }
export function basisCounts(rows = DISCREPANCIES) { const c = { all: rows.length, asserted: 0, informational: 0, excluded: 0 }; rows.forEach((r?: any) => { (c as Record<string, any>)[r.basis]++; }); return c; }

// ---- numbers that can be recomputed
// working days Mon-Fri from a to b inclusive (UTC dates), by a plain loop
export function weekdays(a?: any, b?: any) { let n = 0; for (let t = a; t <= b; t += 86400000) { const d = new Date(t).getUTCDay(); if (d > 0 && d < 6) n++; } return n; }
const c2 = (x?: any) => Math.round(x * 100) / 100;
const f2 = (x?: any) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function verifyDiscrepancies() {
  const s = Date.UTC(2009, 5, 1), out: any[] = [];
  const add = (id?: any, ok?: any, detail?: any) => out.push({ id, ok, detail });
  const w1 = weekdays(s, Date.UTC(2009, 10, 16)), w2 = weekdays(s, Date.UTC(2009, 10, 19));
  add('D-01', w1 === 121 && w2 === 124, `01/06 to 16/11/2009 = ${w1} wd, to 19/11 = ${w2} wd`);
  add('D-02', 551768 - 543560 === 8208 && 192 * 42.75 === 8208, `551,768.00 - 543,560 = ${f2(551768 - 543560)} = 192 h x 42.75`);
  const sh = 166478.4 / 502094.4 * 100;
  add('D-03', c2(sh) === 33.16 && Math.floor(sh * 100) / 100 === 33.15, `${sh.toFixed(3)} %: rounds to ${c2(sh).toFixed(2)}, truncates to ${(Math.floor(sh * 100) / 100).toFixed(2)}`);
  const fin: number = [1091.2, 3242.72, 4878.19, 5574.81].reduce((a?: any, b?: any) => a + Math.round(b * 100), 0) / 100;
  add('D-06', fin === 14786.92 && (fin as number) !== 14768.92, `components add to ${f2(fin)}`);
  const w3 = weekdays(s, Date.UTC(2009, 9, 14));
  add('D-09', w3 === 98, `01/06 to 14/10/2009 = ${w3} wd (the book says 92 d)`);
  return out;
}

/** the comment a test carries for a discrepancy row (what is asserted and why), ready to paste */
export function testComment(r?: any) {
  return ['// ' + r.id + ' ' + r.item + ' [' + r.basis.toUpperCase() + (r.story ? ', ' + r.story : '') + ']',
    '// book: ' + r.book, '// Spider: ' + r.spider, '// asserted: ' + r.asserted, '// ' + r.note].join('\n');
}

export function gapsMarkdown({ gaps = mergeGaps(), disc = DISCREPANCIES, evidence = mergeEvidence(), log = [], parity = PARITY }: any = {}) {
  const t = (rows?: any) => rows.map((r?: any) => '| ' + r.map((x?: any) => String(x == null ? '' : x).replace(/\|/g, '/')).join(' | ') + ' |').join('\n');
  const c = counts(gaps);
  return [
    '# Spider discrepancy and gap register', '', `${gaps.length} gaps: ${c.built} built, ${c.partial} partial, ${c.missing} missing, ${c.na} not applicable. ${disc.length} discrepancy rows.`, '',
    '## Gap register G-01 to G-20', '', '| # | Gap | Impact | Plan | Solvarium | Owner | Closing story | Reviewed |', '|---|---|---|---|---|---|---|---|',
    t(gaps.map((g?: any) => [g.id, g.gap, g.impact, g.plan, statusLabel(g.status), g.owner, g.story, g.reviewed || '-'])), '',
    '## Discrepancies (book vs Spider vs asserted)', '', '| Item | Book | Spider | Asserted | Basis | Note |', '|---|---|---|---|---|---|',
    t(disc.map((d?: any) => [d.item, d.book, d.spider, d.asserted, d.basis, d.note])), '',
    '## Evidence runs (G-18)', '', '| Semantics | Tag | Fixture | Build | Tolerance | Status |', '|---|---|---|---|---|---|',
    t(evidence.map((e?: any) => [e.semantics, e.tag, e.fixture, e.build, e.tolerance, e.status])), '',
    '## Engine parity: settled and open', '', '| # | State | Item | Evidence |', '|---|---|---|---|', t(parity.map((p?: any) => [p.id, p.state, p.text, p.evidence])), '',
    '## Release-review log', '', log.length ? t(log.map((l?: any) => [l.date, l.title, l.text, l.by])) : 'No entries yet.',
  ].join('\n');
}

// ---- W-71: a status derived from the audit tables, so the hand-set one cannot drift unseen
/** { 'EXP-004': 'partial' | 'missing' | 'done' } from docs/prds/spider-project-gap-audit.md: the "not done" rows carry the status, a row of the done table is done */
export function auditStatuses(md?: any) {
  const out: Record<string, any> = {};
  for (const line of String(md).split('\n')) {
    const c = line.split('|').map((s?: any) => s.trim());
    if (!/^[A-Z]{2,4}-\d{3}$/.test(c[1] || '')) continue;
    out[c[1]] = c[3] === 'partial' || c[3] === 'missing' ? c[3] : 'done';
  }
  return out;
}
/** built when every requirement the plan names is done, missing when none has been started, partial otherwise; null when the plan names no audited requirement */
export function derivedStatus(gap?: any, audit?: any) {
  const st = (gap.plan.match(/\b[A-Z]{2,4}-\d{3}\b/g) || []).map((id?: any) => audit[id]).filter(Boolean);
  if (!st.length) return null;
  return st.every((s?: any) => s === 'done') ? 'built' : st.every((s?: any) => s === 'missing') ? 'missing' : 'partial';
}
/** register rows whose (merged) status differs from the derived one; `na` rows are not Solvarium items and are skipped */
export const gapDrift = (rows?: any, audit?: any) => rows.map((g?: any) => ({ id: g.id, status: g.status, derived: derivedStatus(g, audit) })).filter((r?: any) => r.derived && r.status !== 'na' && r.status !== r.derived);
