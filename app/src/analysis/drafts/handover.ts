// WF-T20 (WORK-16) the hand-over note: a planner going on leave hands the schedule to a colleague. Written from the facts of the open schedule
// (facts.js draftFacts), the proposals still pending in the chat and the activity log (projects/auditLog.ts: who accepted what, when). Same rules
// as drafts.js: every number carries a citation [n] to where it came from (listed under "Sources"), what the app cannot know (what was agreed
// with the client, who to call) is a visible "[to fill: ...]", a fact the schedule does not hold is named under "Not in the schedule". Pure,
// deterministic (no clock: the dates come from the schedule, the log and the proposals), nothing is sent.
//
// Contract: HANDOVER_KIND = { id: 'handover', wf: 'WORK-16', title, formats }
// Contract: handoverIntent(text) -> 'handover' | null   (EN + ID wording: "write my handover for Sandra", "hand-over note", "serah terima")
// Contract: handoverTo(text) -> name | ''   the colleague the message names ("for Sandra"), '' when none
// Contract: handoverDraft(facts, opts) -> { ok: true, value: { kind, title, text, formats, toFill, sources } } | { ok: false, code, error }
//   facts = draftFacts(...).value; opts = { to?: name, pending?: [{ summary, edits, at: 'YYYY-MM-DD' | '', delta?: number, unit?: 'd' }],
//           log?: [{ at: ISO, user, message, before?, after? }] oldest first (normalizeRow shape), logMax? = 8 }
// Units: dates 'YYYY-MM-DD' printed as "7 Jan 2025"; float and finish moves in working days; a variance between two dates in calendar days.
// Refuses: { code: 'no-facts' } without facts (no open schedule).
import { MISSING } from './facts.ts';
import type { DraftFactsValue } from './facts.ts';

export interface HandoverKindSpec {
  id: 'handover';
  wf: string;
  title: string;
  formats: string[];
}

export interface HandoverPendingProposal {
  summary: string;
  edits?: number;
  at?: string;
  delta?: number | null;
  unit?: string;
}

export interface HandoverLogEntry {
  at?: string;
  user?: string;
  message?: string;
  subject?: string;
  action?: string;
  before?: unknown;
  after?: unknown;
}

export interface HandoverDraftOptions {
  to?: string;
  pending?: HandoverPendingProposal[];
  log?: HandoverLogEntry[];
  logMax?: number;
}

export interface HandoverDraftValue {
  kind: 'handover';
  title: string;
  text: string;
  formats: string[];
  toFill: string[];
  sources: string[];
}

export type HandoverDraftResult =
  | { ok: true; value: HandoverDraftValue }
  | { ok: false; code: 'no-facts'; error: string };

export const HANDOVER_KIND: HandoverKindSpec = { id: 'handover', wf: 'WORK-16', title: 'Hand-over note', formats: ['docx', 'pdf'] };

const ASK = /\bhand[- ]?over\b|\bhanding\s+(?:the\s+schedule\s+)?over\b|\btake[- ]?over\s+note\b|\bserah\s+terima\b/i;
const NOT = /\bhand[- ]?over\s+(?:milestone|date|activity|certificate)\b|\bwhen\b[^?.!]{0,30}\bhand[- ]?over\b|\bhand[- ]?over\b[^?.!]{0,20}\b(?:finish|date|planned|forecast)\b/i; // the Handover milestone of a schedule is a date question
const VERB = /\b(?:draft|write|prepare|make|create|give|generate|produce|need|buat|tulis|siapkan)\b|\bnote\b|\bcatatan\b/i;
export function handoverIntent(text: unknown): 'handover' | null {
  const t = String(text || '');
  return ASK.test(t) && VERB.test(t) && !NOT.test(t) ? 'handover' : null;
}
const NOT_NAME = new Set(['The', 'This', 'My', 'Our', 'Next', 'Two', 'Leave', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Skedy', 'Solvarium', 'Primavera', 'Spider', 'P6']);
export function handoverTo(text: unknown): string {
  const m = /\b(?:for|to|untuk|kepada)\s+([A-Z][a-zA-Z'-]{1,30})\b/.exec(String(text || ''));
  return m && !NOT_NAME.has(m[1]) ? m[1] : '';
}

const SRC: Record<string, string> = {
  pending: 'Pending proposals in this chat: Skedy cards not accepted or rejected yet, each with its finish impact measured by the engine CPM',
  log: 'Activity log (F160, projects/auditLog.ts): every accepted edit with who and when',
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso: string | null | undefined): string => (iso ? +iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : 'n/a'); // drafts.js fmtDate (drafts.js imports this file)
const plural = (n: number, one: string, many?: string): string => n + ' ' + (n === 1 ? one : many || one + 's');
const names = (xs: Array<{ id: string; name: string }>, n = 5): string => xs.slice(0, n).map(x => x.name + ' (' + x.id + ')').join(', ') + (xs.length > n ? ' and ' + (xs.length - n) + ' more' : '');
const sg = (n: number): string => (n > 0 ? '+' + n : String(n));

export function handoverDraft(f: DraftFactsValue | null | undefined, opts: HandoverDraftOptions = {}): HandoverDraftResult {
  if (!f || !f.src) return { ok: false, code: 'no-facts', error: 'Open a schedule first: there are no schedule facts to write from.' };
  const src: Record<string, string> = { ...f.src, ...SRC };
  const used: string[] = [], fills: string[] = [], miss: string[] = [], out: string[] = [];
  const c = (k: string): string => { let i = used.indexOf(k); if (i < 0) { used.push(k); i = used.length - 1; } return '[' + (i + 1) + ']'; };
  const fill = (w: string): string => { if (!fills.includes(w)) fills.push(w); return '[to fill: ' + w + ']'; };
  const missing = (k: string): void => { if ((f.missing || []).includes(k) && !miss.includes(k)) miss.push(k); };
  const to = opts.to || '', pending = opts.pending || [], log = (opts.log || []).slice(-(opts.logMax || 8));
  const title = 'Hand-over note: ' + f.name;

  out.push('# ' + title, '', 'For ' + (to || fill('colleague taking over')) + ', from ' + fill('your name') + '. Schedule ' + f.version + ', data date ' + fmtDate(f.ddIso) + ' ' + c('dd') + '.', '');

  out.push('## Where the schedule stands');
  const fin = 'Forecast finish ' + fmtDate(f.finish.iso) + ' (' + f.finish.name + ', ' + f.finish.id + ') ' + c('cpm');
  if (f.baseline) out.push('- ' + fin + ', ' + ((f.baseline.varCd ?? 0) === 0 ? 'on the baseline finish' : Math.abs(f.baseline.varCd!) + ' calendar days ' + (f.baseline.varCd! > 0 ? 'later' : 'earlier') + ' than the baseline ' + fmtDate(f.baseline.iso)) + ' ' + c('bl') + '.');
  else { out.push('- ' + fin + '.'); missing('bl'); }
  const k = f.counts;
  out.push('- ' + plural(k.total, 'activity', 'activities') + ': ' + k.complete + ' complete, ' + k.active + ' in progress, ' + k.notStarted + ' not started ' + c('status') + '.');
  out.push('- ' + plural(f.critical.length, 'open critical activity', 'open critical activities') + (f.critical.length ? ': ' + names(f.critical, 4) : '') + ' ' + c('cpm') + '.', '');

  out.push('## Last changes');
  if (f.changes && f.prevLabel) {
    const ch = f.changes;
    const parts = ([['added', ch.added], ['removed', ch.removed], ['with a new duration', ch.duration], ['with changed logic', ch.logic]] as Array<[string, Array<{ id: string; name: string }>]>).filter(x => x[1].length);
    out.push(parts.length ? '- Since ' + f.prevLabel + ' ' + c('changes') + ': ' + parts.map(([w, xs]) => plural(xs.length, 'activity', 'activities') + ' ' + w + ' (' + names(xs, 3) + ')').join('; ') + '.' : '- No activity, duration or link changed since ' + f.prevLabel + ' ' + c('changes') + '.');
    const periodFinish = f.period && (f.period.finish as { movePrev?: number } | undefined);
    if (periodFinish) { const m = periodFinish.movePrev || 0; out.push(m ? '- The forecast finish moved ' + plural(Math.abs(m), 'working day') + ' ' + (m > 0 ? 'later' : 'earlier') + ' since ' + f.prevLabel + ' ' + c('period') + '.' : '- The forecast finish is unchanged since ' + f.prevLabel + ' ' + c('period') + '.'); }
  } else missing('prev');
  if (log.length) {
    out.push('- Accepted edits in the activity log ' + c('log') + ':');
    for (const r of log) out.push('  - ' + String(r.at || '').slice(0, 10) + ' ' + (r.user || 'local user') + ': ' + (r.message || r.subject || r.action) + (r.before != null && r.after != null ? ' (' + r.before + ' to ' + r.after + ')' : ''));
  } else out.push('- The activity log holds no accepted edit for this schedule ' + c('log') + '.');
  out.push('');

  out.push('## Open issues');
  if (pending.length) {
    out.push('- ' + plural(pending.length, 'proposal', 'proposals') + ' still pending in the chat, not applied ' + c('pending') + ':');
    for (const p of pending) out.push('  - ' + p.summary + ' (' + plural((p.edits ?? 0) | 0, 'edit') + (p.delta != null ? ', finish ' + (p.delta ? sg(p.delta) + ' ' + (p.unit || 'd') : 'unchanged') + ' if accepted alone' : '') + (p.at ? ', proposed ' + p.at : '') + ')');
  } else out.push('- No proposal is pending in the chat ' + c('pending') + '.');
  if (f.health) out.push('- Schedule health: ' + (f.health.fails && f.health.fails.length ? plural(f.health.fails.length, 'check') + ' failing (' + f.health.fails.slice(0, 4).map(x => x.title).join(', ') + ')' : 'no check failing') + ' ' + c('health') + '.');
  else missing('health');
  if (f.lateStarts.length) out.push('- ' + plural(f.lateStarts.length, 'activity has', 'activities have') + ' not started although the baseline start has passed: ' + names(f.lateStarts, 4) + ' ' + c('bl') + '.');
  if (f.nearCritical.length) out.push('- ' + plural(f.nearCritical.length, 'activity is', 'activities are') + ' near critical: ' + names(f.nearCritical, 4) + ' ' + c('cpm') + '.');
  out.push('- Open questions and what was agreed with the client: ' + fill('agreements, open questions, who to call'), '');

  out.push('## Next steps and deadlines');
  const next = f.milestones.filter(m => !m.done).slice(0, 5);
  if (next.length) for (const m of next) out.push('- ' + m.name + ' (' + m.id + '): forecast ' + fmtDate(m.forecast) + ' ' + c('cpm') + (m.contract ? ', contract ' + fmtDate(m.contract) + ' ' + c('contract') : '') + '.');
  else out.push('- No open milestone in the schedule ' + c('cpm') + '.');
  if (!f.milestones.some(m => m.contract)) missing('contract');
  const L = f.lookahead;
  const laRows = L.rows as Array<{ id: string; name: string; critical?: boolean }>;
  out.push('- Next ' + L.weeks + ' weeks: ' + plural(laRows.length, 'activity', 'activities') + ' due ' + c('la') + (laRows.some(r => r.critical) ? ', critical: ' + names(laRows.filter(r => r.critical), 4) : '') + '.');
  out.push('- Next update: ' + fill('date of the next update and who sends the progress'), '');

  out.push('## Conventions in this schedule');
  if (f.calendars.length) out.push('- Calendars ' + c('cal') + ': ' + f.calendars.map(x => x.name + ' (' + x.days + ' working days a week, ' + plural(x.used, 'activity', 'activities') + ')').join('; ') + '.');
  out.push('- Durations, lags and float are whole working days of each activity\'s calendar; a finish date is the last working day ' + c('cpm') + '.');
  if (f.wbs.length) out.push('- ' + plural(f.wbs.length, 'top WBS node') + ': ' + f.wbs.slice(0, 8).join(', ') + (f.wbs.length > 8 ? ' and ' + (f.wbs.length - 8) + ' more' : '') + ' ' + c('status') + '.');
  out.push('- ' + (f.resources ? plural(f.resources, 'resource') + ' defined' : 'No resource defined') + ' ' + c('status') + '. Naming, codes and filters the team uses: ' + fill('conventions you keep by hand'));

  const body = [...out, ...(used.length ? ['', '## Sources', ...used.map((x, i) => '- [' + (i + 1) + '] ' + (src[x] || x))] : [])];
  const notes = [...miss.map(x => MISSING[x]).filter(Boolean), ...fills.map(x => 'To fill: ' + x + '.')];
  if (notes.length) body.push('', '## Not in the schedule', ...notes.map(x => '- ' + x));
  return { ok: true, value: { kind: 'handover', title, text: body.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', formats: HANDOVER_KIND.formats, toFill: fills.slice(), sources: used.map(x => src[x] || x) } };
}
