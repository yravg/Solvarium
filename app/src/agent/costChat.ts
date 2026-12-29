// WF-T08 app glue: a cost report attached to the chat on Home (a chat reference whose sheet agent/costActuals.js costSheet reads) and a message
// that asks to load it ("bring in actual cost", "use this cost report", "what is the CPI?") -> the mapping, the unmatched rows, CPI / EAC
// before -> after (workspace/logic/eva.js evaCompute, the Earned value window's maths, on the same baseline the chat's CPI answer uses) and a
// proposal; the planner's Accept applies it (state/agentChat.ts agentDecide -> costActuals.applyCostFix, one undo step). Rules only, no model.
//
// Contract
//   costChatTurn(app, { msg, refs }, deps?) -> Promise<null | { tool, reply }>   deps.revs: the saved versions, oldest first (tests)
//     null: no schedule open, no cost report among refs, the message does not ask to load it, or the schedule already holds its figures
//     (then the CPI question is the answer route's, agent/answers.js). reply.proposal: { kind: 'cost', fix, edits, ... } through
//     app.schedule().propose, without its project copy.
//   Every number is read from the file or computed by eva.js / costActuals.js, and the reply says which.
import { mapCostReport, costChanges, applyCostFix } from './costActuals.ts';
import { evaCompute } from '../workspace/logic/eva.js';
import { baselineRev } from './answersApp.ts';
import { bestEffort } from '../util/safe.js';

export interface CostChatInput {
  msg?: string;
  refs?: Array<Record<string, any>>;
}

export interface CostChatDeps {
  revs?: Array<Record<string, any>>;
}

export interface CostChatResult {
  tool: 'propose';
  reply: Record<string, any>;
}

const LOAD = /\b(?:actual\s+costs?|actuals?|acwp|cost\s+report|costs?\s+to\s+date|spend|spent|cpi|eac)\b|\b(?:bring|load|import|apply|use|post|enter|update)\b[^.?!]{0,30}\b(?:this|these|it|them|file|report|workbook|sheet)\b/i;
const rowsOf = (s: Record<string, any> | null | undefined): unknown[][] => (s && (s.rows || s.grid)) || [];
const n3 = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(3));

// the baseline the chat's CPI answer reads (agent/answersApp.js evm): the version F05 designates, else the first saved one; none with fewer than two
async function basisOf(app: Record<string, any>, deps: CostChatDeps): Promise<{ project: Record<string, any> | null; label: string }> {
  let revs = deps.revs;
  if (!revs) {
    try {
      const { loadRevisions } = await import('../analysis/forensics/revisions.ts'), c = app._custom, tag = app.agentProjectTag ? app.agentProjectTag() : {};
      revs = (await loadRevisions({ E: app.E, project: app.project, meta: { rev: (c && c.proj && c.proj.label) || tag.version || 'open schedule', name: (c && c.name) || app.project.name || '' }, startDate: app.state.startDate })).filter((r: Record<string, any>) => !r.tia);
    } catch (e) { bestEffort('cost report: saved versions')(e); revs = []; }
  }
  const b = baselineRev(app, revs);
  return b ? { project: b.rev.project, label: `${b.rev.label} (${b.why})` } : { project: null, label: 'the open schedule itself (no second version saved)' };
}

function eva(project: Record<string, any>, baseline: Record<string, any> | null, startDate: string): Record<string, any> | null {
  try { const r = evaCompute({ project, baseline, startDate }); return r.ok ? (r.project ?? null) : null; } catch (e) { bestEffort('cost report: earned value')(e); return null; }
}

export async function costChatTurn(app: Record<string, any>, { msg = '', refs = [] }: CostChatInput = {}, deps: CostChatDeps = {}): Promise<CostChatResult | null> {
  const p = app.project;
  if (!p || !Array.isArray(p.activities) || !p.activities.length || !LOAD.test(msg)) return null;
  let found: { ref: Record<string, any>; s: Record<string, any>; m: Record<string, any> } | null = null;
  for (const ref of refs || []) for (const s of (ref && ref.sheets) || []) { const m = mapCostReport(p, rowsOf(s)); if (m.ok) { found = { ref, s, m }; break; } }
  if (!found) return null;
  const { ref, s, m } = found, changes: Array<Record<string, any>> = costChanges(p, m.perAct);
  if (!changes.length) return null; // already loaded: the CPI question goes to the answer route
  const cur = p.currency ? p.currency + ' ' : '', money = (v: unknown): string => (v == null || !Number.isFinite(+v) ? '—' : cur + (+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fix = { kind: 'cost', acts: changes.map(c => [c.id, c.after]), source: { file: ref.name, sheet: s.name, rows: m.rows.filter((x: Record<string, any>) => x.status === 'mapped').length, total: m.mappedTotal } };
  const after = applyCostFix(p, fix), basis = await basisOf(app, deps), before = eva(p, basis.project, app.state.startDate), then = eva(after, basis.project, app.state.startDate);
  const h = m.sheet.headers, col = (j: number | null | undefined, what: string): string | null => (j == null ? null : `${h[j]} → ${what}`);
  const cols = [...m.sheet.keys.map((j: number) => col(j, 'code')), ...m.sheet.names.map((j: number) => col(j, 'name')), col(m.sheet.actual, 'actual cost (ACWP)'), col(m.sheet.committed, 'committed (read, not loaded)'), col(m.sheet.budget, 'budget (read, not loaded)')].filter(Boolean);
  const who = (x: Record<string, any>): string => `${x.code} ${x.label}`.trim();
  const target = (x: Record<string, any>): string => (x.target.kind === 'activity' ? `${x.target.id} (${x.target.by})` : `WBS ${x.target.path}${x.target.label && x.target.label !== x.target.path ? ' ' + x.target.label : ''} (${x.target.by}), shared over ${x.spread.acts.length} activit${x.spread.acts.length === 1 ? 'y' : 'ies'} by ${x.spread.basis}${x.spread.acts.length <= 6 ? ': ' + x.spread.acts.map(([id, v]: [string, number]) => `${id} ${money(v)}`).join(', ') : ''}`);
  const mapped: Array<Record<string, any>> = m.rows.filter((x: Record<string, any>) => x.status === 'mapped'), unmatched: Array<Record<string, any>> = m.rows.filter((x: Record<string, any>) => x.status === 'unmatched'), other: Array<Record<string, any>> = m.rows.filter((x: Record<string, any>) => x.status === 'subtotal' || x.status === 'kept');
  const out = [`**Cost report: ${ref.name}** · sheet ${s.name} · ${m.rows.length} cost row${m.rows.length === 1 ? '' : 's'}, actual cost ${money(m.total)} in the file. Columns: ${cols.join(', ')}.`];
  out.push(`\n**Mapped** (${mapped.length} row${mapped.length === 1 ? '' : 's'}, ${money(m.mappedTotal)})\n` + mapped.slice(0, 15).map(x => `- ${who(x)} · ${money(x.amount)} → ${target(x)}`).join('\n') + (mapped.length > 15 ? `\n- … ${mapped.length - 15} more` : ''));
  if (unmatched.length) out.push(`\n**Not matched** (${unmatched.length} row${unmatched.length === 1 ? '' : 's'}, ${money(m.unmatchedTotal)}: not loaded)\n` + unmatched.slice(0, 15).map(x => `- ${who(x)} · ${money(x.amount)}: ${x.why}`).join('\n') + '\nGive the activity id in the report\'s code column (or rename the row to the activity or WBS name) and attach it again to load these.');
  if (other.length) out.push('\n**Not added**\n' + other.map(x => `- ${who(x)} · ${money(x.amount)}: ${x.why}`).join('\n'));
  if (m.committedTotal) out.push(`\nCommitted ${money(m.committedTotal)} is read, not loaded: ACWP is the cost actually incurred.`);
  const ev = (k: string, f: (v: any) => string): string => `${f(before && before[k])} → **${f(then && then[k])}**`;
  out.push(before || then
    ? `\n**Earned value at the data date** (eva.js, the Earned value window's maths · baseline: ${basis.label}): ACWP ${ev('acwp', money)} · CPI ${ev('cpi', n3)} · EAC ${ev('eac', money)}.`
    : '\nEarned value cannot be computed on this schedule (no activity carries a budget), so CPI and EAC are not shown.');
  const kept = p.activities.filter((a: Record<string, any>) => +a.actCost > 0 && !m.perAct.has(a.id)).length;
  out.push(`\nAccept writes the actual cost of ${changes.length} activit${changes.length === 1 ? 'y' : 'ies'} as one step (Undo takes it back as a unit)${kept ? `; ${kept} other activit${kept === 1 ? 'y keeps its' : 'ies keep their'} actual cost` : ''}. Reject leaves the schedule as it is.`);
  const ids = changes.map(c => c.id), matches = [{ label: 'actual cost', count: ids.length, ids }];
  const edits = changes.map(c => ({ raw: true, activityId: c.id, activityName: c.name, field: 'actual cost', before: c.before ? money(c.before) : '—', after: money(c.after) }));
  const summary = `Actual cost from ${ref.name}`;
  const { project: _drop, ...proposal } = app.schedule().propose({ id: 'ac' + Date.now(), status: 'pending', kind: 'cost', summary, edits, fix, project: after, matches, chips: [], scenarioName: summary, editCount: edits.length });
  return { tool: 'propose', reply: { role: 'agent', text: out.join('\n'), chips: [], matches, mode: 'rules', proposal } };
}
