// Stakeholder matrix (TAM, PRD 18.3): Interest x Authority grid. Score = Interest x Authority, class by thresholds: >= 900 C, >= 300 S, >= 100 I, else M.
// The same rule is the nested-if formula of the F49 worked example (TAM_FIELDS); test-stakeholder-matrix.mjs holds the two equal in all 25 cells.
// Pure. The users are synthetic.
export type StakeholderClass = 1 | 2 | 3 | 4;
export type StakeholderRow = [string, string, string, string];

export interface MatrixGridRow {
  interest: string;
  cells: Array<{ authority: string; score: number; cls: StakeholderClass }>;
}

export const LEVELS: readonly string[] = ['30', '10', '05', '03', '01'];
export const CLASS_LETTER: Record<StakeholderClass, string> = { 1: 'M', 2: 'S', 3: 'C', 4: 'I' };
export const CLASS_COLOR: Record<StakeholderClass, string> = { 1: '#E0B000', 2: '#2F6B4F', 3: '#B4451F', 4: '#3E7CB1' };
export const classOf = (score: number): StakeholderClass => (score >= 900 ? 3 : score >= 300 ? 2 : score >= 100 ? 4 : 1);

// the worked example of the PRD on synthetic rows [id, name, interest, authority]
export const TAM_ROWS: StakeholderRow[] = [['U1', 'A. Okafor · Sponsor', '10', '30'], ['U2', 'M. Reyes · Site manager', '30', '30'], ['U3', 'P. Haldane · Consent officer', '05', '03'], ['U4', 'L. Tran · Package lead', '10', '10']];
const ENUM5 = LEVELS.map(v => ({ value: v, label: v }));
export const TAM_FIELDS = [
  { code: 'COD_US030', name: 'Interest', type: 'enum', options: ENUM5 }, { code: 'COD_US040', name: 'Authority', type: 'enum', options: ENUM5 },
  { code: 'COD_US050', name: 'Score', type: 'number', byFormula: true, formula: 'COD_US030 × COD_US040' },
  { code: 'COD_US060', name: 'Class', type: 'number', byFormula: true, formula: 'if(COD_US050 >= 900, 3, if(COD_US050 >= 300, 2, if(COD_US050 >= 100, 4, 1)))' },
  { code: 'COD_SIG01', name: 'Signal', type: 'signal', byFormula: true, formula: 'COD_US060', options: ([1, 2, 3, 4] as StakeholderClass[]).map(k => ({ value: String(k), label: CLASS_LETTER[k], color: CLASS_COLOR[k] })) },
];

/** 5 rows (interest) x 5 cells (authority): { interest, cells: [{ authority, score, cls }] } */
export const matrixGrid = (): MatrixGridRow[] => LEVELS.map(i => ({ interest: i, cells: LEVELS.map(a => ({ authority: a, score: +i * +a, cls: classOf(+i * +a) })) }));

/** users into cells: { cells: { 'interest|authority': [id] }, outside: [id] } (a level off the scale is listed, never dropped) */
export function place(rows: StakeholderRow[]): { cells: Record<string, string[]>; outside: string[] } {
  const cells: Record<string, string[]> = {}, outside: string[] = [];
  for (const [id, , i, a] of rows) { if (LEVELS.includes(i) && LEVELS.includes(a)) (cells[i + '|' + a] = cells[i + '|' + a] || []).push(id); else outside.push(id); }
  return { cells, outside };
}
/** users per class on the scale: { 1: n, 2: n, 3: n, 4: n } */
export function classCounts(rows: StakeholderRow[]): Record<StakeholderClass, number> {
  const c: Record<StakeholderClass, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const [, , i, a] of rows) if (LEVELS.includes(i) && LEVELS.includes(a)) c[classOf(+i * +a)]++;
  return c;
}
/** the open project's stakeholders: activities that carry a value in both the Interest (COD_US030) and Authority (COD_US040) user fields; values = ext.F49.values */
export const rowsFromValues = (activities: Array<{ id: string; name: string }> | null | undefined, values?: Record<string, { COD_US030?: unknown; COD_US040?: unknown }> | null): StakeholderRow[] => (activities || []).flatMap(a => { const v = (values || {})[a.id] || {}; return v.COD_US030 && v.COD_US040 ? [[a.id, a.name, String(v.COD_US030), String(v.COD_US040)]] : []; });
