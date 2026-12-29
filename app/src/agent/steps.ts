// PlanLab-style processing log for each agent turn: the greyed, indented
// step list ("Processing query · Classifying · Interpreted query as "x" ·
// Filtering schedule (#chips) · Generating edits…") with per-step elapsed
// times. Pure data; AgentTab renders it progressively while busy and
// collapsed above the reply afterwards.
import { classifyQuery, QUERY_TEMPLATES } from './templates.js';
import { workerFor, rosterById } from './roster.ts';
import { extractMentions } from './agent.js';
import { pillText } from './mentions.ts';

export interface ProcessingStep {
  id: string;
  label: string;
  mono?: boolean;
  detail?: string;
  team?: string;
  merge?: boolean;
  elapsedMs: number;
}

export interface BuildProcessingStepsOptions {
  templateId?: string;
  chips?: Array<{ id?: string; label?: string }>;
  hasProposal?: boolean;
  elapsedMs?: number;
  structural?: boolean;
  queryType?: string;
  mode?: string;
  [key: string]: any;
}

export interface MatchGroupItem {
  id: string;
  label: string;
  detail: string;
}

export interface MatchGroup {
  key: string;
  label: string;
  count: number;
  items: MatchGroupItem[];
}

export type ChatMode = 'ask' | 'plan' | 'agent';

const STEP_GAP = 260; // ms between steps in the optimistic (busy) log

function chipLabels(message: string, chips?: Array<{ id?: string; label?: string }>): string[] {
  const fromText = extractMentions(message).map(pillText);
  if (fromText.length) return fromText;
  return (chips || []).map((c) => pillText(String(c.label || c.id)));
}

/**
 * Build the step list for one turn.
 * opts: { templateId, chips, hasProposal, elapsedMs, structural, queryType }
 * When elapsedMs is known (reply done) steps are spread over it; otherwise
 * they carry the optimistic cadence.
 */
export function buildProcessingSteps(message: string, opts: BuildProcessingStepsOptions = {}): ProcessingStep[] {
  const cls = opts.templateId ? null : classifyQuery(message, opts);
  const templateId = opts.templateId || cls!.templateId;
  const isEdit = opts.hasProposal || (cls ? cls.isEdit : false);
  const labels = chipLabels(message, opts.chips);
  const filterDetail = labels.length ? labels.join(', ') : 'whole schedule';
  const steps: Array<Omit<ProcessingStep, 'elapsedMs'>> = [
    { id: 'pq', label: 'Processing query' },
    { id: 'cls', label: 'Classifying your request' },
    { id: 'int', label: `Interpreted query as "${templateId}"`, mono: true },
    { id: 'search', label: 'Searching through schedule' },
    { id: 'filter', label: 'Filtering schedule', detail: filterDetail },
    { id: 'analyze', label: 'Analyzing' },
  ];
  if (opts.structural) steps.push({ id: 'struct', label: 'Building activity links' });
  if (isEdit) steps.push({ id: 'gen', label: 'Generating edits' });
  if (opts.mode && String(opts.mode).startsWith('llm:')) steps.splice(3, 0, { id: 'llm', label: 'Asking local model', detail: String(opts.mode).slice(4) });
  // S24: the specialist behind a finished reply. A reply of a called agent carries its own label.
  const worker = opts.templateId && !String(opts.mode || '').startsWith('agent:') ? workerFor(message, QUERY_TEMPLATES.find((t: any) => t.id === templateId)) : null;
  if (worker) steps.push({ id: 'team', team: worker, label: (rosterById(worker)?.name || worker) + ' worked on this' });
  if (opts.templateId && opts.hasProposal) steps.push({ id: 'merge', merge: true, label: 'Agents propose, Skedy merges, you accept' });
  const total = opts.elapsedMs && opts.elapsedMs > 0 ? opts.elapsedMs : STEP_GAP * steps.length;
  const n = steps.length;
  return steps.map((s, i) => ({ ...s, elapsedMs: Math.max(60, Math.round(total * (i + 1) / n)) }));
}

/** Collapsible match groups: one row per chip with the ids that matched. */
export function buildMatchGroups(matches: Array<{ label?: string; count?: number; ids?: string[] }> | null | undefined, project: any): MatchGroup[] {
  if (!matches || !matches.length) return [];
  const byId = new Map<string, any>((project?.activities || []).map((a: any) => [a.id, a]));
  return (matches || []).map((m, i) => {
    const ids = Array.isArray(m.ids) ? m.ids : [];
    const items: MatchGroupItem[] = ids.map((id) => {
      const a = byId.get(id);
      return { id, label: a ? `${a.id} ${a.name}` : String(id), detail: a ? `${a.dur}d${a.wbs ? ' · ' + a.wbs : ''}` : '' };
    });
    return { key: 'mg' + i, label: String(m.label || ''), count: (m.count || 0) | 0, items };
  });
}

export function formatElapsed(ms: number | null | undefined): string {
  if (ms == null) return '';
  if (ms < 1000) return `${Math.max(1, Math.round(ms / 100) * 100)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatAgentTime(t: number | string | Date | null | undefined, elapsedMs?: number | null): string {
  let clock = '';
  try {
    const d = t ? new Date(t) : new Date();
    clock = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch { clock = ''; }
  if (elapsedMs != null && elapsedMs > 0) {
    const secs = Math.max(1, Math.round(elapsedMs / 1000));
    return clock ? `${clock} (${secs}s)` : `${secs}s`;
  }
  return clock;
}

/** Chat → Markdown export (PlanLab "Save" button). */
export function chatToMarkdown(messages: any[] | null | undefined, opts: { title?: string; project?: string } = {}): string {
  const lines = [`# ${opts.title || 'Skedy chat'}`, '', `Exported: ${new Date().toLocaleString()}`];
  if (opts.project) lines.push(`Project: ${opts.project}`);
  lines.push('', '---', '');
  for (const m of messages || []) {
    const role = m.role === 'user' ? 'You' : 'Agent';
    const when = m.t ? new Date(m.t).toLocaleString() : '';
    lines.push(`## ${role}${when ? ` · ${when}` : ''}`, '', String(m.text || '').trim() || '_(empty)_', '');
    if (m.template) lines.push(`_Interpreted as "${m.template}"_`, '');
    if (m.warn) lines.push('> Warning: this reply flagged a problem.', '');
    if (m.refs && m.refs.length) lines.push(`**References:** ${m.refs.map((r: any) => r.label).join(' · ')}`, '');
    if (m.chips && m.chips.length) lines.push(`**Mentions:** ${m.chips.map((c: any) => `${c.kind} \`${c.label || c.id}\``).join(', ')}`, '');
    if (m.proposal) {
      const p = m.proposal;
      const edits = p.structural ? (p.rows || []).filter((r: any) => r.field !== 'warning') : (p.edits || []);
      lines.push('### Proposal', '', `- Status: **${p.status}**`, `- Summary: ${p.summary || ''}`, `- Edits: ${edits.length}`);
      if (p.scenarioName) lines.push(`- Scenario: ${p.scenarioName}`);
      if (edits.length) {
        lines.push('');
        for (const e of edits.slice(0, 40)) {
          const name = e.activityName || e.name || e.activityId || '';
          lines.push(`- \`${name}\` (${e.field}): ${e.before} → ${e.after}`);
        }
        if (edits.length > 40) lines.push(`- …and ${edits.length - 40} more`);
      }
      lines.push('');
    }
    lines.push('---', '');
  }
  return lines.join('\n');
}

// AGT-003 chat modes. Ask answers and never proposes; Plan proposes for review only (Accept is off);
// Agent (the default, also when no mode is set) proposes and the planner accepts.
export const CHAT_MODES: ChatMode[] = ['ask', 'plan', 'agent'];
export function modeReply<T extends Record<string, any>>(msg: T, mode?: string): T {
  if (!msg.proposal || (mode !== 'ask' && mode !== 'plan')) return msg;
  if (mode === 'plan') return { ...msg, proposal: { ...msg.proposal, planOnly: true } };
  const { proposal, ...rest } = msg;
  return { ...rest, matches: msg.matches || proposal.matches, text: (msg.text || proposal.summary || '') + '\n\nAsk mode: no change is proposed. Switch to Plan or Agent to propose it.' } as unknown as T;
}
