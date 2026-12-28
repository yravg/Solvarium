// FEAT-25 chat: "3-week lookahead for HLV", "look-ahead 3 minggu". A read-only answer (no proposal, nothing to Accept) from the plan on screen:
// the levelled plan when one exists, else the CPM. Hook point (coordinator): in state/agentChat.js agentSend, before Agent.matchQuery:
//   const la = lookaheadReply(this, msg); if (la) { await this.agentReply(la); return; }
import { lookahead, parseLookahead, lookaheadMarkdown } from '../analysis/lookahead/lookahead.js';

export interface LookaheadAppLike {
  project?: {
    resources?: ReadonlyArray<{ id: string; name?: string | null }>;
    [key: string]: unknown;
  } | null;
  leveled?: { S?: Record<string, number>; F?: Record<string, number> } | null;
  baseline?: {
    ES?: Record<string, number>;
    EF?: Record<string, number>;
    S?: Record<string, number>;
    F?: Record<string, number>;
    critical?: unknown;
    TF?: Record<string, number>;
  } | null;
  state?: { startDate?: string | null } | null;
}

export interface LookaheadChatReply {
  role: 'agent';
  text: string;
  chips: unknown[];
  matches: string[];
  mode: 'rules';
  template: 'lookahead';
}

export function lookaheadReply(app: LookaheadAppLike, msg: string): LookaheadChatReply | null {
  const q = parseLookahead(msg) as { weeks?: number; resource?: string | null } | null;
  if (!q) return null;
  const p = app.project, lev = app.leveled, cpm = app.baseline;
  if (!p || !cpm) return null;
  const sched = lev && lev.S ? { S: lev.S, F: lev.F, critical: cpm.critical, TF: cpm.TF } : { S: cpm.ES || cpm.S, F: cpm.EF || cpm.F, critical: cpm.critical, TF: cpm.TF };
  const la = lookahead(p, sched, { weeks: q.weeks, resource: q.resource, startISO: (app.state && app.state.startDate) || undefined }) as { rows: Array<{ id: string }> };
  const unknown = Boolean(q.resource && !la.rows.length && !(p.resources || []).some(r => [r.id, r.name].some(x => String(x || '').toLowerCase() === q.resource!.toLowerCase())));
  const text = unknown ? `No resource named ${q.resource} is in this project. Resources: ${(p.resources || []).map(r => r.id).join(', ') || 'none'}.`
    : lookaheadMarkdown(la) + `\n\nRead from the ${lev && lev.S ? 'levelled plan' : 'CPM plan'} on screen. Filters and sort (F24) keeps it as a saved filter and exports the Excel sheet.`;
  return { role: 'agent', text, chips: [], matches: la.rows.map(r => r.id), mode: 'rules', template: 'lookahead' };
}
