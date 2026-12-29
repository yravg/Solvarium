// AGT-003 Agent auto-apply: the per-user setting `agent.apply` and the one decision "may this proposal be applied without Accept?".
// Owner decision 2026-10-05: an Agent mode that applies without Accept is allowed, switchable back to Accept-mandatory at any time;
// the default is Accept (today's behaviour). Pure: no state, no engine; state/agentChat.js `agentAutoApply` calls agentDecide on `auto`.
//
//   readApplyMode() / writeApplyMode(v)   'accept' | 'auto', localStorage airl.ws.agent.apply (the api.prefs pattern, per user, not per project)
//   autoApplyVerdict(x) -> { auto: true } | { auto: false, reason: string | null }   reason = the one-line "Held for Accept" text, null in accept mode
import { checkAccess } from '../workspace/logic/access.js';

export type ApplyMode = 'accept' | 'auto';

export interface AutoApplyVerdict {
  auto: boolean;
  reason?: string | null;
}

export interface AutoApplyInput {
  applyMode: ApplyMode | string;
  chatMode?: string;
  proposal?: Record<string, any> | null;
  card?: unknown;
  role?: string;
  access?: string | null;
  bigLeveled?: boolean;
}

export const APPLY_MODES: readonly ApplyMode[] = ['accept', 'auto'];
export const APPLY_KEY = 'airl.ws.agent.apply';
// A proposal touching more activities than this stays on Accept even in auto mode: a bulk edit the planner did not see coming is the one
// surprise auto-apply must never give. 50 = the largest set the proposal card shows without scrolling on the demo project.
export const AUTO_APPLY_MAX = 50;

export const readApplyMode = (): ApplyMode => {
  try {
    const raw = localStorage.getItem(APPLY_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return APPLY_MODES.includes(v as ApplyMode) ? (v as ApplyMode) : 'accept';
  } catch { return 'accept'; }
};
export const writeApplyMode = (v: string): void => {
  try { localStorage.setItem(APPLY_KEY, JSON.stringify(APPLY_MODES.includes(v as ApplyMode) ? v : 'accept')); } catch { /* quota / private mode */ }
};

const activityCount = (p: Record<string, any>): number => new Set((p.structural ? (p.rows || []).filter((r: any) => r.field !== 'warning') : (p.edits || [])).map((e: any) => e.activityId || e.id || e.name)).size;

/** F74 access rights (workspace/logic/access.js) for the acting user on every activity the proposal edits: null when every one is writable,
 *  else the first refusal's reason. No organisation on the project or no acting user -> null (the same as Accept today). */
export function accessReason(project: Record<string, any> | null | undefined, proposal: Record<string, any>, userId: string | null | undefined): string | null {
  const org = project && project.ext && project.ext.F74 && project.ext.F74.org;
  if (!org || !userId) return null;
  const ids = [...new Set<string>((proposal.structural ? proposal.rows || [] : proposal.edits || []).map((e: any) => e.activityId).filter(Boolean))];
  for (const id of ids) {
    const r = checkAccess(org, userId, project, { activityId: id, group: 'schedule', write: true });
    if (!r.ok) return r.status === 404 ? 'no access to ' + id + ' for the acting user' : (r.reason ?? null);
  }
  return null;
}

/** x = { applyMode, chatMode, proposal, card?, role, access?, bigLeveled? } */
export function autoApplyVerdict(x: AutoApplyInput): AutoApplyVerdict {
  const p = x.proposal;
  if (!p || p.status !== 'pending' || x.applyMode !== 'auto') return { auto: false, reason: null };
  const mode = x.chatMode || 'agent';
  if (mode !== 'agent' || p.planOnly) return { auto: false, reason: null }; // Ask never proposes, Plan is review only: the card says so already
  if (x.role === 'viewer') return { auto: false, reason: 'viewer role (read only)' };
  if (x.access) return { auto: false, reason: x.access };
  if (x.card) return { auto: false, reason: 'clarification pending' };
  const n = activityCount(p);
  if (n > AUTO_APPLY_MAX) return { auto: false, reason: n + ' activities' };
  if (p.structural && (p.rows || []).some((r: any) => r.field === 'warning')) return { auto: false, reason: 'warnings to review' };
  if (!p.impact) return { auto: false, reason: 'no impact estimate yet' };
  if (x.bigLeveled) return { auto: false, reason: 'the levelled schedule of 2,000+ activities is re-planned off the page' };
  return { auto: true };
}
