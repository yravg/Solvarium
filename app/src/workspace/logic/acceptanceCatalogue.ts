// F08: the rest of the numbered acceptance catalogue AT-001..AT-110 (SP-20-38), the ids the board names with their requirement, title and group.
// An id with a `test` is covered by an existing test script: [script in app/scripts, marker string that must appear in that script]; test:acceptance
// runs the script and the status follows its exit code. An id with no `test` is "not yet automated": it never shows PASS. Ids are never reused.
// The board names a title for the ids below; a number the board leaves unassigned is kept as "Reserved" so the range AT-001..AT-110 is complete.
// Rows that have a runner of their own live in acceptance.js (AT-001..005, 003b, 010, 011, 040, the S rows and the three workflow rows AT-W01..W03).
//   [id, req, check, source, expected, cls, basis, test?]
export interface AcceptanceTestRef {
  script: string;
  marker: string;
}

export interface AcceptanceCatalogueRow {
  id: string;
  req: string;
  check: string;
  source: string;
  expected: string;
  cls: string;
  basis: string;
  test: AcceptanceTestRef | null;
}

type CatalogueTuple = readonly [string, string, string, string, string, string, string, AcceptanceTestRef?];

const C = (script: string, marker: string): AcceptanceTestRef => ({ script, marker });
const RES = 'Reserved: number not assigned on the board';
const RAW: CatalogueTuple[] = [
  ['AT-006', 'SP-20-04', 'Peaks, overloads and package roll-ups', '20.1 House A s1, Ctrl+F8 standard levelling', 'package roll-ups R$ 166,478.40 / 78,354 / 104,492 ...', 'exact', 'RUN', C('test-ws-c05.mjs', 'AT-006')],
  ['AT-007', 'none yet', RES, 'House A s1 fixture AT-001..006', '-', 'exact', 'RUN'],
  ['AT-008', 'none yet', RES, 'House A s1 fixture AT-001..006', '-', 'exact', 'RUN'],
  ['AT-009', 'none yet', RES, 'House A s1 fixture AT-001..006', '-', 'exact', 'RUN'],
  ['AT-012', 'SP-20-07', 'sw001 v9 switch true', 'sw001 switch AT-010..013', 'formula input re-solves, branch taken', 'exact', 'RUN'],
  ['AT-013', 'SP-20-07', 'sw001 v9 switch false', 'sw001 switch AT-010..013', 'formula input re-solves, branch cancelled', 'exact', 'RUN'],
  ['AT-014', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'], ['AT-015', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'], ['AT-016', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'],
  ['AT-017', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'], ['AT-018', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'], ['AT-019', 'none yet', RES, 'sw001', '-', 'exact', 'RUN'],
  ['AT-020', 'SP-20-08', 'Link lag test: painting', 'Annex examples AT-020..023', '7 h of work + 16 h of gaps, 13/09/2011 07:00', 'exact', 'RUN', C('test-ws-c02.mjs', 'painting on a 24 h calendar with FS + 4 h gaps (AT-020)')],
  ['AT-021', 'SP-20-08', 'Link lag test: road', 'Annex examples AT-020..023', 'lag in hours on the road example', 'exact', 'RUN'],
  ['AT-022', 'SP-20-08', 'Link lag test: floor, double links', 'Annex examples AT-020..023', 'double link keeps both constraints', 'exact', 'RUN'],
  ['AT-023', 'SP-20-09', 'Import of a percentage volume lag', 'Annex examples AT-020..023', '25 % of volume = 20 h: successor starts Wed 13:00', 'exact', 'RUN', C('test-ws-c02.mjs', 'AT-023): Mon 8 + Tue 8 + Wed 4')],
  ['AT-024', 'none yet', RES, 'Annex examples', '-', 'exact', 'RUN'], ['AT-025', 'none yet', RES, 'Annex examples', '-', 'exact', 'RUN'], ['AT-026', 'none yet', RES, 'Annex examples', '-', 'exact', 'RUN'],
  ['AT-027', 'SP-20-xx', 'Retired requirement (the id is kept, never reused)', 'retired', 'RETIRED', 'exact', 'DOC'],
  ['AT-028', 'none yet', RES, 'Annex examples', '-', 'exact', 'RUN'], ['AT-029', 'none yet', RES, 'Annex examples', '-', 'exact', 'RUN'],
  ['AT-030', 'SP-20-10', 'Fragnet copy and insert with multiplier', 'Fragnet scaling AT-030', 'durations scale by the multiplier', 'exact', 'RUN'],
  ['AT-031', 'SP-20-11', 'Holiday exception, NET, NLT and Friday-only hammock', 'Spider calendar examples', 'dates move past the holiday, NET / NLT held', 'exact', 'RUN'],
  ['AT-032', 'SP-20-12', 'River scenes: transport', 'River scenes AT-032 / AT-033', 'transport durations of the river scene', 'exact', 'RUN'],
  ['AT-033', 'SP-20-12', 'River scenes: painting', 'River scenes AT-032 / AT-033', 'screenshots and engine win; the July text is informational', 'exact', 'RUN'],
  ['AT-034', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'], ['AT-035', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'], ['AT-036', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'],
  ['AT-037', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'], ['AT-038', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'], ['AT-039', 'none yet', RES, 'River scenes', '-', 'exact', 'RUN'],
  ['AT-041', 'SP-20-13', 'Levelling feasibility and bounds', 'RCS levelling AT-040..046', 'tolerance, not an exact match', 'tolerance', 'BOOK'],
  ['AT-042', 'SP-20-14', 'Optimization bound: 110 working days', 'RCS levelling AT-040..046', 'Mon-Fri 01/06 to 30/10/2009 (verified)', 'tolerance', 'BOOK'],
  ['AT-043', 'SP-20-14', 'Optimization bound: delta 8,208 = 192 h x R$ 42.75', 'RCS levelling AT-040..046', 'Optimization Plus bound', 'tolerance', 'BOOK'],
  ['AT-044', 'none yet', 'Levelling bound, book table versus the engine run', 'book, informational', 'within book rounding', 'tolerance', 'BOOK'],
  ['AT-045', 'SP-20-13', 'Levelling: shown side by side, never as a conversion', 'RCS levelling AT-040..046', 'tolerance', 'tolerance', 'BOOK'],
  ['AT-046', 'SP-20-13', 'Levelling feasibility and bounds', 'RCS levelling AT-040..046', 'tolerance', 'tolerance', 'BOOK'],
  ['AT-047', 'none yet', RES, 'RCS levelling', '-', 'tolerance', 'BOOK'], ['AT-048', 'none yet', RES, 'RCS levelling', '-', 'tolerance', 'BOOK'], ['AT-049', 'none yet', RES, 'RCS levelling', '-', 'tolerance', 'BOOK'],
  ['AT-050', 'SP-20-15', 'Overtime pay tiers: 16-22 +20 %, 22-24 +50 %, weekend +100 %', 'Cost model AT-050..056', 'pay breakdown per tier', 'exact', 'RUN', C('test-ws-c05.mjs', 'PR.OT_PRESET')],
  ['AT-051', 'SP-20-16', 'Pools: production and SEG consumption', 'Cost model AT-050..056', 'A12 draws 96 L and 19.2 pcs', 'exact', 'RUN', C('test-ws-c05.mjs', 'AT-051)')],
  ['AT-052', 'SP-20-17', 'Allocation: productivity, workload, split', 'Cost model AT-050..056', 'each unit 3.75 m2/h, the set 7.5 m2/h', 'exact', 'RUN', C('test-ws-c05.mjs', 'AT-052)')],
  ['AT-053', 'SP-20-18', 'Allocation: materials', 'Cost model AT-050..056', 'material quantities per allocation', 'exact', 'RUN'],
  ['AT-054', 'SP-20-19', 'Cost components and centres, formula total', 'Cost model AT-050..056', 'formula total of the components', 'exact', 'RUN'],
  ['AT-055', 'SP-20-20', 'Funding on seven weekly NETs', 'Cost model AT-050..056', 'funding against expense by week', 'exact', 'RUN', C('test-ws-c06-finance.mjs', 'houseAFunding')],
  ['AT-056', 'SP-20-21', 'Financial cost at 10 % per month', 'Cost model AT-050..056', 'financial cost of deferred expense', 'exact', 'RUN'],
  ['AT-057', 'none yet', RES, 'Cost model', '-', 'exact', 'RUN'], ['AT-058', 'none yet', RES, 'Cost model', '-', 'exact', 'RUN'], ['AT-059', 'none yet', RES, 'Cost model', '-', 'exact', 'RUN'],
  ['AT-060', 'SP-20-22', 'Control m1: finish (period to 01/08/2009, F9 gives 25/09/2009 09:35)', 'Control AT-060..072', 'finish 25/09/2009 09:35', 'exact', 'RUN'],
  ['AT-061', 'SP-20-22', 'Control m2: cost', 'Control AT-060..072', 'cost of the control moment', 'exact', 'RUN'],
  ['AT-062', 'SP-20-22', 'Control m3: SPI', 'Control AT-060..072', 'SPI of the control moment', 'exact', 'RUN'],
  ['AT-063', 'SP-20-22', 'Control m4: CPI', 'Control AT-060..072', 'CPI of the control moment', 'exact', 'RUN'],
  ['AT-064', 'SP-20-23', 'Performance Input with DurDone is ignored and flagged', 'Control AT-060..072', 'ignored inputs named, progress from volume', 'exact', 'RUN', C('test-ws-c08.mjs', 'AT-064: the ignored inputs are named')],
  ['AT-065', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-066', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-067', 'none yet', RES, 'Control', '-', 'exact', 'RUN'],
  ['AT-068', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-069', 'none yet', RES, 'Control', '-', 'exact', 'RUN'],
  ['AT-070', 'SP-20-24', 'Events and change', 'Control AT-060..072', 'event applied, change logged', 'exact', 'RUN'],
  ['AT-071', 'SP-20-24', 'Change and new baseline', 'Control AT-060..072', 'baseline stored', 'exact', 'RUN'],
  ['AT-072', 'SP-20-24', 'New baseline: 92 d, finish 14/10/2009', 'Control AT-060..072', '92 d, finish 14/10/2009', 'exact', 'RUN'],
  ['AT-073', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-074', 'none yet', RES, 'Control', '-', 'exact', 'RUN'],
  ['AT-075', 'SP-20-25', 'LOB setup render check', 'Line of balance', 'LOB setup renders', 'render', 'APP'],
  ['AT-076', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-077', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-078', 'none yet', RES, 'Control', '-', 'exact', 'RUN'], ['AT-079', 'none yet', RES, 'Control', '-', 'exact', 'RUN'],
  ['AT-080', 'SP-20-26', 'SDPM versions: optimistic', 'SDPM AT-080..083', 'opt durations A1 3, A3 4, A2 4, A4 1, A5 1', 'exact', 'RUN', C('test-ws-c09.mjs', 'F60 scenario versions on A20 (hand computed)')],
  ['AT-081', 'SP-20-26', 'SDPM versions: pessimistic', 'SDPM AT-080..083', 'pessimistic version of the A20 example', 'exact', 'RUN', C('test-ws-c09.mjs', 'F60 scenario versions on A20 (hand computed)')],
  ['AT-082', 'SP-20-27', 'SDPM targets: the P70 target of the A20 example', 'SDPM AT-080..083', 'Spider-calibrated P70 = 23.046 d', 'exact', 'RUN', C('test-ws-c09.mjs', 'Spider-calibrated P70 = 23.046')],
  ['AT-083', 'none yet', 'SDPM success probability: book values only', 'book, RCS example', 'not worse than Spider by 5 %', 'tolerance', 'BOOK'],
  ['AT-084', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'], ['AT-085', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'], ['AT-086', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'],
  ['AT-087', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'], ['AT-088', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'], ['AT-089', 'none yet', RES, 'SDPM', '-', 'exact', 'RUN'],
  ['AT-090', 'SP-20-28', 'TSV round trip of CF-s1', 'Interchange AT-090..094', '0 differing cells', 'exact', 'RUN'],
  ['AT-091', 'SP-20-29', 'Import a TSV set exported by Spider v26.10', 'Interchange AT-090..094', '12 core tables imported', 'exact', 'RUN'],
  ['AT-092', 'SP-20-30', 'MSP XML export of CF-s1', 'Interchange AT-090..094', 'MSP XML round trip', 'exact', 'RUN'],
  ['AT-093', 'SP-20-31', 'XER export of CF-s1 with codes up to 40 characters', 'Interchange AT-090..094', 'codes kept to 40 characters', 'exact', 'RUN'],
  ['AT-094', 'SP-20-32', 'Text import with D-M-Y and M-D-Y date order', 'Interchange AT-090..094', 'both orders read to the same dates', 'exact', 'RUN'],
  ['AT-095', 'none yet', RES, 'Interchange', '-', 'exact', 'RUN'], ['AT-096', 'none yet', RES, 'Interchange', '-', 'exact', 'RUN'], ['AT-097', 'none yet', RES, 'Interchange', '-', 'exact', 'RUN'],
  ['AT-098', 'none yet', RES, 'Interchange', '-', 'exact', 'RUN'], ['AT-099', 'none yet', RES, 'Interchange', '-', 'exact', 'RUN'],
  ['AT-100', 'SP-20-33', 'Plan limit behaviour instead of the 41st activity cap', 'Plans and limits', 'a refusal code, no cap on Free', 'behaviour', 'APP'],
  ['AT-101', 'SP-20-34', 'Keyboard shortcuts F9, Ctrl+F9, Ctrl+F8, F8, Alt+1..9', 'Hotkey sheet', 'each key bound and runs', 'behaviour', 'APP'],
  ['AT-102', 'SP-20-35', 'Drag a bar to set NET', 'Gantt interactions', 'NET constraint set by the drag', 'behaviour', 'APP'],
  ['AT-103', 'SP-20-36', 'Headless run of the scripts via CLI --quiet', 'Automation', 'equals a GUI run of the same steps', 'behaviour', 'DOC'],
  ['AT-104', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'], ['AT-105', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'], ['AT-106', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'],
  ['AT-107', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'], ['AT-108', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'], ['AT-109', 'none yet', RES, 'NFR', '-', 'behaviour', 'OURS'],
  ['AT-110', 'SP-20-37', 'CPM on a synthetic 10,000-activity project', 'NFR timing', 'inside the NFR time budget', 'behaviour', 'OURS'],
];
export const CATALOGUE: AcceptanceCatalogueRow[] = RAW.map(([id, req, check, source, expected, cls, basis, test]) => ({ id, req, check, source, expected, cls, basis, test: test || null }));
