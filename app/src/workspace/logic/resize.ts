// Variable assignments between NumberMin and Number (SP-07-09): what the plan would gain if a variable assignment shrank to its minimum while another
// activity needs the same resource ("Minimize parallel activities"). A PREVIEW over the plan on screen: the Spider levelling books Number x Load for the
// whole duration (spiderVariableLoad warns), so nothing here moves a date. Pure.
//
//   resizePreview(rows, delays, caps) -> [{ act, resource, blocker, demand, blockerUnits, blockerMin, cap, fits, frees }]
//     rows    readAssignments(project).rows
//     delays  Map(activity -> { resource, blocker }) the resource delays of the plan on screen
//     caps    Map(resource -> capacity)
// An item says: the activity `act` waits for `blocker` on `resource`; the blocker's assignment is variable with NumberMin < Number; `fits` = at the
// minimum the two fit together (blockerMin + demand <= cap), `frees` = the units the blocker would release.
export interface ResizeAssignmentRow {
  key: string;
  act: string;
  code: string;
  kind: string;
  number: number;
  load?: number | null;
  variable?: boolean;
  numberMin?: number | null;
}

export interface ResizeDelayInfo {
  resource?: string;
  blocker?: string;
}

export interface ResizePreviewItem {
  act: string;
  resource: string;
  blocker: string;
  demand: number;
  blockerUnits: number;
  blockerMin: number;
  cap: number | undefined;
  fits: boolean;
  frees: number;
}

export interface VariableRowSummary {
  key: string;
  act: string;
  code: string;
  number: number;
  numberMin: number;
  frees: number;
}

const units = (r: ResizeAssignmentRow): number => r.number * (r.load == null ? 100 : r.load) / 100;
export function resizePreview(rows: ResizeAssignmentRow[], delays: Map<string, ResizeDelayInfo>, caps: Map<string, number>): ResizePreviewItem[] {
  const out: ResizePreviewItem[] = [];
  for (const [act, d] of delays) {
    if (!d || !d.resource || !d.blocker) continue;
    const mine = rows.find(r => r.act === act && r.code === d.resource && r.kind === 'res');
    const theirs = rows.find(r => r.act === d.blocker && r.code === d.resource && r.kind === 'res');
    if (!mine || !theirs || !theirs.variable || !(theirs.numberMin != null && theirs.numberMin < theirs.number)) continue;
    const demand = units(mine), full = units(theirs), min = theirs.numberMin * (theirs.load == null ? 100 : theirs.load) / 100, cap = caps.get(d.resource);
    out.push({ act, resource: d.resource, blocker: d.blocker, demand, blockerUnits: full, blockerMin: min, cap, fits: cap != null && min + demand <= cap + 1e-9, frees: full - min });
  }
  return out;
}
/** every variable assignment with room to shrink: [{ key, number, numberMin, frees }] */
export function variableRows(rows: ResizeAssignmentRow[]): VariableRowSummary[] {
  return rows.filter((r): r is ResizeAssignmentRow & { numberMin: number } => Boolean(r.variable) && r.numberMin != null && r.numberMin < r.number).map(r => ({ key: r.key, act: r.act, code: r.code, number: r.number, numberMin: r.numberMin, frees: r.number - r.numberMin }));
}
