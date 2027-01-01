// WF-T06 hand-in drafts: the nine documents a planner hands in every week or month, written from the facts of the open schedule
// (facts.js draftFacts). Every number carries a citation [n] to the calculation it came from (listed under "Sources"); what the schedule
// cannot know is a visible "[to fill: ...]" and is listed under "Not in the schedule". Pure, deterministic (no clock: dates come from the
// schedule; a letter's own date is left to fill). Nothing is sent anywhere: the draft is text for the planner to edit, copy or export.
//
// Contract: draft(kind, facts, opts?) -> { ok: true, value: { kind, title, text, formats, toFill: [text], sources: [label] } } | { ok: false, code, error }
//   kind  one of KINDS ids; facts = draftFacts(...).value; opts (eot-letter) = { event: tia event, row: tiaRun row of that event, mip };
//         opts (steering-deck) = { trend: analysis/reports/controlKpis.js trendOverUpdates value }, with facts.src.trend its source label
//   text  the editable draft: '# ' title, '## ' headings, '- ' bullets, '| a | b |' tables, any other line a paragraph
// Contract: toModel(text, target, fallbackTitle?) -> report model for workspace/logic/reportFormats.js (docx, pdf, xlsx) and io/pptxWrite.js (pptx)
//   target 'doc' (Word / PDF: blocks in reading order) | 'pptx' (one slide per heading) | 'xlsx' (one sheet per table plus a Text sheet)
// Contract: draftIntent(text) -> kind id | null   (EN + ID wording of a chat request for one of the drafts)
// WF-T20: draft('handover', facts, { to, pending, log }) is the hand-over note of handover.js (HANDOVER_KIND, not in KINDS: the F198 list and its
//   i18n titles come with reviewDrafts.js ALL_KINDS); draftIntent answers 'handover' for "write my handover for Sandra".
// Refuses: { code: 'unknown-kind' } for a kind not in KINDS; { code: 'no-facts' } without facts.
import { MISSING } from './facts.ts';
import { dcmaTally } from '../../agent/dcma.js';
import { CLAIM_PACK_KIND, CLAIM_PACK_INTENT, claimPackDraft } from './claimPack.ts';
import { handoverDraft, handoverIntent } from './handover.ts';

export interface DraftKindSpec {
  id: string;
  wf: string;
  title: string;
  formats: string[];
}

export const KINDS: DraftKindSpec[] = [
  { id: 'weekly-email', wf: 'WORK-07', title: 'Weekly status email', formats: ['docx'] },
  { id: 'monthly-narrative', wf: 'UPDATE-04', title: 'Monthly update narrative (basis of update)', formats: ['docx', 'pdf'] },
  { id: 'basis-of-schedule', wf: 'PLAN-16', title: 'Basis of schedule', formats: ['docx', 'pdf'] },
  { id: 'eot-letter', wf: 'CLAIMS-05', title: 'Extension of time notice', formats: ['docx', 'pdf'] },
  { id: 'milestone-table', wf: 'UPDATE-08', title: 'Milestone forecast table', formats: ['xlsx', 'docx'] },
  { id: 'lookahead-sheet', wf: 'UPDATE-03', title: 'Three-week look-ahead', formats: ['xlsx', 'docx', 'pdf'] },
  { id: 'weekly-onepager', wf: 'UPDATE-20', title: 'Weekly status one-pager', formats: ['docx', 'pdf'] },
  { id: 'mpr-section', wf: 'CONTROL-02', title: 'Monthly progress report: schedule section', formats: ['docx', 'pdf', 'pptx'] },
  { id: 'meeting-slides', wf: 'WORK-08', title: 'Progress meeting slides', formats: ['pptx', 'docx'] },
  { id: 'steering-deck', wf: 'CONTROL-16', title: 'Steering committee deck', formats: ['pptx', 'docx', 'pdf'] },
  CLAIM_PACK_KIND, // WF-T11 (CLAIMS-20): claim chronology and evidence pack index (analysis/drafts/claimPack.js)
];
export const kindOf = (id: string): DraftKindSpec | null => KINDS.find(k => k.id === id) || null;

// ---------------------------------------------------------------- formatting (deterministic, English)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (iso: string | null | undefined): string => (iso ? +iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : 'n/a');
const sg = (n: number | null | undefined): string => (n == null ? 'n/a' : n > 0 ? '+' + n : String(n));
const plural = (n: number, one: string, many?: string): string => n + ' ' + (n === 1 ? one : many || one + 's');
const cd = (n: number): string => plural(Math.abs(n), 'calendar day');
const wd = (n: number): string => plural(Math.abs(n), 'working day');
const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '/').replace(/\r?\n/g, ' ');
const tableMd = (cols: string[], rows: unknown[][]): string[] => ['| ' + cols.map(cell).join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + cols.map((_, i) => cell(r[i])).join(' | ') + ' |')];
const names = (xs: Array<{ id: string; name: string }>, n = 5): string => xs.slice(0, n).map(x => x.name + ' (' + x.id + ')').join(', ') + (xs.length > n ? ' and ' + (xs.length - n) + ' more' : '');
const pct = (x: number | null | undefined): string => (x == null ? 'n/a' : Math.round(x * 100) / 100 + '');
const money = (x: number | null | undefined): string => (x == null ? 'n/a' : (Math.round(x * 100) / 100).toLocaleString('en-US'));

// one draft being written: citations numbered by first use, the "to fill" list, and the missing facts it touched
function writer(f: any) {
  const used: string[] = [], fills: string[] = [], miss: string[] = [], lines: string[] = [];
  return {
    lines,
    c: (k: string): string => { let i = used.indexOf(k); if (i < 0) { used.push(k); i = used.length - 1; } return '[' + (i + 1) + ']'; },
    fill: (what: string): string => { if (!fills.includes(what)) fills.push(what); return '[to fill: ' + what + ']'; },
    miss: (k: string): void => { if (!miss.includes(k) && (f.missing || []).includes(k)) miss.push(k); },
    out: (...xs: string[]): void => { lines.push(...xs); },
    end(kind: string, title: string) {
      const H = kind === 'weekly-email' ? (x: string) => x + ':' : (x: string) => '## ' + x; // an email stays plain text when pasted into mail
      const out = [...lines, ...(used.length ? ['', H('Sources'), ...used.map((k, i) => '- [' + (i + 1) + '] ' + (f.src[k] || k))] : [])];
      const unsolved = (f.missing || []).filter((k: string) => k.startsWith('unsolved:')).map((k: string) => 'Version ' + k.slice(9) + ' does not calculate and is left out of the comparison.');
      const notes = [...unsolved, ...miss.map(k => MISSING[k]).filter(Boolean), ...fills.map(x => 'To fill: ' + x + '.')];
      if (notes.length) out.push('', H('Not in the schedule'), ...notes.map(x => '- ' + x));
      const k = kindOf(kind);
      return { ok: true as const, value: { kind, title, text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', formats: k ? k.formats : [], toFill: fills.slice(), sources: used.map(x => f.src[x] || x) } };
    },
  };
}

type DraftWriter = ReturnType<typeof writer>;

// ---------------------------------------------------------------- shared sentences
function finishSentence(w: DraftWriter, f: any): string {
  let s = 'Forecast completion is ' + fmtDate(f.finish.iso) + ' (' + f.finish.name + ') ' + w.c('cpm');
  if (f.baseline) s += f.baseline.varCd === 0 ? ', on the baseline finish ' + w.c('bl') : ', ' + cd(f.baseline.varCd) + (f.baseline.varCd > 0 ? ' later' : ' earlier') + ' than the baseline finish of ' + fmtDate(f.baseline.iso) + ' ' + w.c('bl');
  else if (f.period && f.baseLabel) { const m = f.period.finish.moveBase; s += m ? ', ' + wd(m) + (m > 0 ? ' later' : ' earlier') + ' than in the first saved version ' + f.baseLabel + ' ' + w.c('period') : ', as in the first saved version ' + f.baseLabel + ' ' + w.c('period'); w.miss('bl'); }
  else w.miss('bl');
  return s + '.';
}
function periodSentence(w: DraftWriter, f: any): string | null {
  if (!f.period) { w.miss('prev'); return null; }
  const m = f.period.finish.movePrev;
  return m ? 'Since ' + f.prevLabel + ' the forecast finish moved ' + wd(m) + ' ' + (m > 0 ? 'later' : 'earlier') + ' ' + w.c('period') + '.'
    : 'The forecast finish is unchanged since ' + f.prevLabel + ' ' + w.c('period') + '.';
}
function progressSentence(w: DraftWriter, f: any): string {
  const c = f.counts;
  let s = 'Activities: ' + c.complete + ' of ' + c.total + ' complete, ' + c.active + ' in progress ' + w.c('status');
  if (f.period && f.period.progress.planPct != null) s += '; duration-weighted progress at the data date is ' + f.period.progress.actualPct + '% actual against ' + f.period.progress.planPct + '% planned ' + w.c('period');
  return s + '.';
}
function criticalSentence(w: DraftWriter, f: any, n = 5): string {
  if (!f.critical.length) return 'No open activity has zero or negative total float ' + w.c('cpm') + '.';
  return plural(f.critical.length, 'open activity', 'open activities') + ' drive the finish (total float 0 or less) ' + w.c('cpm') + ': ' + names(f.critical, n) + '.';
}
function nearSentence(w: DraftWriter, f: any): string | null {
  return f.nearCritical.length ? plural(f.nearCritical.length, 'activity is', 'activities are') + ' near-critical (1 to 5 working days of float) ' + w.c('cpm') + ': ' + names(f.nearCritical) + '.' : null;
}
function lateSentence(w: DraftWriter, f: any): string | null {
  if (!f.baseline) return null;
  return f.lateStarts.length ? plural(f.lateStarts.length, 'activity', 'activities') + ' should have started by the data date under the baseline and have not ' + w.c('bl') + ': ' + names(f.lateStarts) + '.'
    : 'Every activity the baseline planned to start by the data date has started ' + w.c('bl') + '.';
}
const milestoneRows = (f: any): string[][] => f.milestones.map((m: any) => [m.id, m.name, m.contract ? fmtDate(m.contract) : '', m.baseline ? fmtDate(m.baseline) : '', m.previous ? fmtDate(m.previous) : '',
  fmtDate(m.forecast) + (m.done ? ' (actual)' : ''), m.varBlCd == null ? '' : sg(m.varBlCd), m.movePrevCd == null ? '' : sg(m.movePrevCd), m.varConCd == null ? '' : sg(m.varConCd)]);
const MS_COLS = (f: any): string[] => ['ID', 'Milestone', 'Contract', 'Baseline', 'Previous' + (f.prevLabel ? ' (' + f.prevLabel + ')' : ''), 'Forecast', 'vs baseline (cd)', 'vs previous (cd)', 'vs contract (cd)'];
function milestoneTable(w: DraftWriter, f: any): string[] {
  if (!f.milestones.length) return ['No milestones (zero-duration activities) in this schedule ' + w.c('cpm') + '.'];
  const cites = [w.c('cpm')]; if (f.baseline) cites.push(w.c('bl')); else w.miss('bl');
  if (f.prevLabel) cites.push(w.c('prev')); else w.miss('prev');
  if (f.milestones.some((m: any) => m.contract)) cites.push(w.c('contract')); else w.miss('contract');
  return ['Forecast against contract, baseline and the previous version, variances in calendar days (+ = later) ' + cites.join(' ') + '.', '', ...tableMd(MS_COLS(f), milestoneRows(f))];
}
const LA_COLS = ['ID', 'Activity', 'WBS', 'Start', 'Finish', 'Status', 'Float (wd)', 'Flag', 'Resources'];
const laRows = (f: any, max: number): unknown[][] => [...f.lookahead.rows].sort((x: any, y: any) => String(x.wbs).localeCompare(String(y.wbs)) || x.s - y.s || String(x.id).localeCompare(String(y.id))).slice(0, max)
  .map((r: any) => [r.id, r.name, r.wbs, fmtDate(r.start), fmtDate(r.finish), r.status, r.float == null ? '' : r.float, r.critical ? 'critical' : r.near ? 'near-critical' : '', r.resources]);
function lookaheadLines(w: DraftWriter, f: any, max = 1e9): string[] {
  const L = f.lookahead, n = L.rows.length, cr = L.rows.filter((r: any) => r.critical).length, nc = L.rows.filter((r: any) => r.near).length;
  const head = n + ' ' + (n === 1 ? 'activity starts, runs or finishes' : 'activities start, run or finish') + ' between ' + fmtDate(L.fromIso) + ' and ' + fmtDate(L.toIso) + ' ' + w.c('la') + '; ' + cr + ' critical, ' + nc + ' near-critical.';
  if (!n) return [head];
  return [head, '', ...tableMd(LA_COLS, laRows(f, max)), ...(n > max ? ['', (n - max) + ' more in the full look-ahead sheet ' + w.c('la') + '.'] : [])];
}
function healthSentence(w: DraftWriter, f: any): string | null {
  if (!f.health) { w.miss('health'); return null; }
  const h = f.health, fails = h.fails.map((x: any) => x.title + (x.n ? ' (' + x.n + ')' : ''));
  // UX-003 tally family: the one canonical clause every surface quotes - it lists every bucket and states the true total,
  // so no sentence can hide N/A or informational checks behind a smaller denominator. The same unscored-set guard as the
  // narrative applies: an unscoreable set is said plainly, never "0 of 0" or "score null".
  const head = (h.pass || 0) + (h.warn || 0) + (h.fail || 0) > 0
    ? 'Schedule health: ' + dcmaTally(h) + '; score ' + h.score + ' of 100'
    : 'Schedule health: no DCMA check could be scored on this version';
  return head + ' ' + w.c('health') + (fails.length ? '. Failing: ' + fails.join(', ') : '') + '.';
}
const recentList = (xs: Array<{ id: string; name: string; date?: string | null }>): string => xs.map(x => x.name + ' (' + x.id + (x.date ? ', ' + fmtDate(x.date) : '') + ')').join(', ');
const lately = (f: any): string => (f.recent.since ? 'since ' + f.recent.since : 'in the last ' + f.recent.days + ' days');

// ---------------------------------------------------------------- the nine drafts
const GEN: Record<string, (w: DraftWriter, f: any, o?: any) => string> = {
  'claim-pack': (w, f, o) => claimPackDraft(w, f, o),
  'weekly-email'(w, f, o = {}) {
    if (o.short) {
      w.out('Subject: ' + f.name + ': weekly status (shorter, for the client) at ' + fmtDate(f.ddIso), '', 'Hello ' + w.fill('recipient') + ',', '',
        'Shorter note for the client. ' + finishSentence(w, f), progressSentence(w, f), '', 'Regards,', w.fill('your name'));
      return 'Weekly status email';
    }
    w.out('Subject: ' + f.name + ': weekly schedule status at ' + fmtDate(f.ddIso), '', 'Hello ' + w.fill('recipient') + ',', '',
      'Here is the schedule status of ' + f.name + ' at the data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + ' (' + f.version + ').', '',
      '- ' + finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out('- ' + p);
    w.out('- ' + progressSentence(w, f), '- ' + criticalSentence(w, f, 3));
    if (f.recent.finished.length) w.out('- Finished ' + lately(f) + ' ' + w.c('status') + ': ' + recentList(f.recent.finished) + '.');
    if (f.recent.started.length) w.out('- Started ' + lately(f) + ' ' + w.c('status') + ': ' + recentList(f.recent.started) + '.');
    const late = lateSentence(w, f); if (late) w.out('- ' + late);
    const L = f.lookahead;
    w.out('- Next ' + L.weeks + ' weeks: ' + L.rows.length + ' activities ' + w.c('la') + (L.rows.some((r: any) => r.critical) ? ', critical ones: ' + names(L.rows.filter((r: any) => r.critical), 4) : '') + '.',
      '', 'Decisions or support we need: ' + w.fill('open decisions and requests'), '', 'Regards,', w.fill('your name'));
    return 'Weekly status email';
  },
  'monthly-narrative'(w, f) {
    w.out('# ' + f.name + ': update narrative, data date ' + fmtDate(f.ddIso), '', '## 1. Purpose',
      'This narrative explains ' + f.version + ' of the schedule, statused to the data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + (f.prevLabel ? ', against the previous update ' + f.prevLabel + ' ' + w.c('period') : '') + '.',
      '', '## 2. Progress this period', progressSentence(w, f));
    if (f.recent.finished.length) w.out('Completed ' + lately(f) + ' ' + w.c('status') + ': ' + recentList(f.recent.finished) + '.');
    if (f.recent.started.length) w.out('Started ' + lately(f) + ' ' + w.c('status') + ': ' + recentList(f.recent.started) + '.');
    if (!f.recent.finished.length && !f.recent.started.length) w.out('No activity started or finished ' + lately(f) + ' ' + w.c('status') + '.');
    w.out('', '## 3. Forecast completion and critical path', finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out(p);
    w.out(criticalSentence(w, f));
    if (f.period) {
      const c = f.period.critical;
      if (c.added.length) w.out('Newly critical this period: ' + c.added.join(', ') + ' ' + w.c('period') + '.');
      if (c.dropped.length) w.out('No longer critical this period: ' + c.dropped.join(', ') + ' ' + w.c('period') + '.');
      if (f.period.floatErosion.length) w.out('Float lost this period ' + w.c('period') + ': ' + f.period.floatErosion.slice(0, 5).map((e: any) => e.name + ' ' + e.from + ' to ' + e.to + ' wd').join(', ') + '.');
    }
    const nr = nearSentence(w, f); if (nr) w.out(nr);
    w.out('', '## 4. Variances against the baseline');
    const late = lateSentence(w, f); w.out(late || 'No baseline dates on the activities, so variances against the baseline cannot be stated here.');
    if (f.period && f.period.startedLate.length) w.out('Started later than the baseline this period: ' + f.period.startedLate.join(', ') + ' ' + w.c('period') + '.');
    if (f.period && f.period.outOfSequence.length) w.out('Started out of sequence: ' + f.period.outOfSequence.join(', ') + ' ' + w.c('period') + '.');
    w.out('', '## 5. Delays and their causes', 'Cause of each slip named above: ' + w.fill('cause, responsible party and notice reference of each delay') + '.',
      '', '## 6. Changes to logic and durations');
    if (f.changes) {
      const ch = f.changes, parts: string[] = [];
      if (ch.added.length) parts.push('added ' + names(ch.added)); if (ch.removed.length) parts.push('removed ' + names(ch.removed));
      if (ch.duration.length) parts.push('duration changed on ' + ch.duration.slice(0, 5).map((d: any) => d.name + ' (' + d.from + ' to ' + d.to + ' d)').join(', '));
      if (ch.logic.length) parts.push('links changed on ' + names(ch.logic));
      w.out((parts.length ? 'Since ' + f.prevLabel + ': ' + parts.join('; ') : 'No activity was added or removed and no open duration or link changed since ' + f.prevLabel) + ' ' + w.c('changes') + '.');
      if (parts.length) w.out('Reason for each change: ' + w.fill('reason for each logic or duration change') + '.');
    } else { w.miss('prev'); w.out('Changes since the previous update cannot be listed: there is no earlier saved version.'); }
    w.out('', '## 7. Look-ahead', ...lookaheadLines(w, f, 15), '', '## 8. Schedule quality');
    const h = healthSentence(w, f); if (h) w.out(h);
    return 'Monthly update narrative';
  },
  'basis-of-schedule'(w, f, o = {}) {
    const c = f.counts;
    w.out('# ' + f.name + ': basis of schedule', '', '## 1. Scope and structure',
      'The schedule holds ' + plural(c.total, 'activity', 'activities') + ', of which ' + c.milestones + (c.milestones === 1 ? ' is a milestone ' : ' are milestones ') + w.c('cpm') + (f.wbs.length ? ', in ' + plural(f.wbs.length, 'top-level WBS group') + ': ' + f.wbs.slice(0, 12).join(', ') : '') + '.',
      f.resources ? plural(f.resources, 'resource is', 'resources are') + ' defined ' + w.c('cpm') + '.' : 'No resources are loaded ' + w.c('cpm') + '.',
      'Scope included and excluded: ' + w.fill('scope inclusions and exclusions from the contract') + '.', '', '## 2. Calendars');
    for (const k of f.calendars) w.out('- ' + k.name + ': ' + k.days + ' working days a week, used by ' + plural(k.used, 'activity', 'activities') + ' ' + w.c('cal') + '.');
    w.out('Public holidays and weather allowance: ' + w.fill('holiday list and weather allowance basis') + '.', '', '## 3. Key dates',
      'Project start ' + fmtDate(f.startIso) + ', data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + '. ' + finishSentence(w, f), '', ...milestoneTable(w, f),
      '', '## 4. Critical path', criticalSentence(w, f, 12));
    const nr = nearSentence(w, f); if (nr) w.out(nr);
    w.out('', '## 5. Method', 'Critical path method, finish-to-start logic unless stated on the link, durations in working days, progress with retained logic ' + w.c('cpm') + '.',
      'Duration basis (norms, productivity, quantities): ' + w.fill('duration estimating basis') + '.', '', '## 6. Schedule quality');
    const h = healthSentence(w, f); if (h) w.out(h);
    w.out('', '## 7. Assumptions, risks and exclusions', '- Assumptions: ' + (o.confirm ? 'Questions to confirm with the client. ' : '') + w.fill('assumptions'), '- Key risks and allowances: ' + w.fill('risks and contingency'), '- Exclusions: ' + w.fill('exclusions'));
    return 'Basis of schedule';
  },
  'eot-letter'(w, f, o = {}) {
    const ev = o.event || null, row = o.row || null, fin = row && !row.error ? row.finish : null;
    w.out(w.fill('letterhead and reference number'), 'Date: ' + w.fill('date of issue'), 'To: ' + w.fill('Employer\'s representative'), '',
      '# ' + f.name + ': notice of delay and claim for extension of time' + (ev ? ', ' + ev.id + (ev.title ? ' ' + ev.title : '') : ''), '',
      'Dear ' + w.fill('addressee') + ',', '', '## 1. Notice');
    if (ev) w.out('In accordance with ' + w.fill('contract clause for notice') + ', we give notice of the delay event ' + ev.id + (ev.title ? ' "' + ev.title + '"' : '') + ', which occurred on ' + fmtDate(ev.date) + ' ' + w.c('event') + (ev.source ? '. Record: ' + ev.source : '') + '.');
    else w.out('In accordance with ' + w.fill('contract clause for notice') + ', we give notice of the delay event ' + w.fill('event, date and record') + '.');
    w.out('', '## 2. Effect on the Works');
    if (fin) {
      const n = (ev.fragnet && ev.fragnet.acts || []).length;
      w.out('A time impact analysis inserted the event as a fragnet of ' + plural(n, 'activity', 'activities') + ' into ' + (row.into ? row.into.label : f.version) + ' ' + w.c('tia') + '.',
        'Completion moves from ' + fmtDate(fin.before) + ' to ' + fmtDate(fin.after) + ': ' + sg(fin.days) + ' working days' + (fin.cd != null ? ' (' + sg(fin.cd) + ' calendar days)' : '') + ' ' + w.c('tia') + '.');
      const ms = (row.rows || []).filter((r: any) => r.id !== fin.id);
      if (ms.length) w.out('', ...tableMd(['ID', 'Milestone', 'Before', 'After', 'Impact (wd)'], ms.map((r: any) => [r.id, r.name, fmtDate(r.before), fmtDate(r.after), sg(r.days)])));
      if (row.crit && row.crit.became.length) w.out('Activities that became critical: ' + row.crit.became.map((x: any) => x.id).join(', ') + ' ' + w.c('tia') + '.');
    } else w.out('Impact on completion: ' + w.fill('working days of delay from the time impact analysis') + '.');
    w.out('', '## 3. Entitlement');
    if (ev && ev.tag === 'employer') w.out('The event is recorded as an Employer risk event ' + w.c('event') + ', for which ' + w.fill('contract clause for extension of time') + ' entitles the Contractor to an extension of time.');
    else w.out('Entitlement: ' + w.fill('the risk allocation and contract clause for this event') + '.');
    w.out('', '## 4. Extension of time requested',
      fin ? 'We request an extension of the Time for Completion of ' + wd(fin.days) + ', subject to further particulars as the event continues ' + w.c('tia') + '.' : 'Extension requested: ' + w.fill('working days requested') + '.',
      '', '## 5. Mitigation', 'Measures taken to reduce the delay: ' + w.fill('mitigation measures') + '.',
      '', '## 6. Reservation of rights', 'We reserve our right to submit further particulars, to revise the extension requested as the effect of the event becomes known, and to claim the associated costs separately.',
      '', 'Yours faithfully,', w.fill('name and position'));
    w.out('', 'Method: ' + (o.mip ? 'AACE 29R-03 ' + o.mip + ' (modelled, additive)' : 'time impact analysis') + (fin ? ' ' + w.c('tia') : '') + '. Days are schedule-proven working days; no money in this letter.');
    if (!ev) w.out('', 'No delay event chosen: log the event with its fragnet under Forensics, TIA, then pick it here.');
    else if (!fin) w.out('', 'The event has no analysed impact yet' + (row && row.error ? ' (' + row.error + ')' : '') + ': check its fragnet under Forensics, TIA.');
    return 'Extension of time notice';
  },
  'milestone-table'(w, f) {
    w.out('# ' + f.name + ': milestone forecast at ' + fmtDate(f.ddIso), '', finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out(p);
    w.out('', ...milestoneTable(w, f));
    const late = f.milestones.filter((m: any) => !m.done && m.varConCd != null && m.varConCd > 0);
    if (late.length) w.out('', 'Forecast after the contract date ' + w.c('contract') + ': ' + late.map((m: any) => m.name + ' (' + sg(m.varConCd) + ' cd)').join(', ') + '. Driver of each: ' + w.fill('driver of each late milestone') + '.');
    return 'Milestone forecast table';
  },
  'lookahead-sheet'(w, f) {
    w.out('# ' + f.name + ': ' + f.lookahead.weeks + '-week look-ahead from ' + fmtDate(f.ddIso), '', ...lookaheadLines(w, f), '',
      'Read from the engine CPM of ' + f.version + ' ' + w.c('cpm') + '; critical = total float 0 or less, near-critical = 1 to 5 working days.');
    return 'Three-week look-ahead';
  },
  'weekly-onepager'(w, f) {
    w.out('# ' + f.name + ': weekly status, ' + fmtDate(f.ddIso), '', '## Headline', '- ' + finishSentence(w, f).replace('Forecast completion', 'Forecast finish'));
    const p = periodSentence(w, f); if (p) w.out('- ' + p);
    w.out('- ' + progressSentence(w, f), '', '## Done last week');
    const wk = (xs: any[]) => xs.filter(x => x.date > isoMinus(f.ddIso, 7));
    const d = wk(f.recent.finished), s = wk(f.recent.started);
    w.out(d.length ? '- Finished ' + w.c('status') + ': ' + recentList(d) : '- Nothing finished in the last 7 days ' + w.c('status') + '.');
    if (s.length) w.out('- Started ' + w.c('status') + ': ' + recentList(s));
    const next = f.lookahead.rows.filter((r: any) => r.status === 'Not started' && r.start <= isoMinus(f.ddIso, -6));
    w.out('', '## Starting this week', next.length ? '- ' + names(next, 8) + ' ' + w.c('la') : '- No planned start in the next 7 days ' + w.c('la') + '.', '', '## Late starts');
    const late = lateSentence(w, f); w.out('- ' + (late || 'No baseline: late starts cannot be stated.'));
    w.out('', '## Top concerns');
    const concerns: string[] = [];
    if (f.period && f.period.finish.movePrev > 0) concerns.push('The finish slipped ' + wd(f.period.finish.movePrev) + ' this period ' + w.c('period') + '.');
    const neg = f.critical.filter((x: any) => x.tf != null && x.tf < 0); if (neg.length) concerns.push(plural(neg.length, 'activity has', 'activities have') + ' negative float ' + w.c('cpm') + ': ' + names(neg, 3) + '.');
    const lateCrit = f.lateStarts.filter((x: any) => x.tf != null && x.tf <= 0); if (lateCrit.length) concerns.push('Critical activities not yet started though due under the baseline ' + w.c('bl') + ': ' + names(lateCrit, 3) + '.');
    if (f.period && f.period.floatErosion.length) { const e = f.period.floatErosion[0]; concerns.push('Most float lost: ' + e.name + ', ' + e.from + ' to ' + e.to + ' wd ' + w.c('period') + '.'); }
    w.out(...(concerns.length ? concerns.slice(0, 3).map(x => '- ' + x) : ['- No slip, negative float or late critical start in the schedule facts ' + w.c('cpm') + '.']), '- Site concerns: ' + w.fill('site issues, weather, access, supply'));
    return 'Weekly status one-pager';
  },
  'mpr-section'(w, f) {
    w.out('# ' + f.name + ': schedule section of the monthly progress report, ' + fmtDate(f.ddIso), '', '## 1. Overall status', finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out(p);
    w.out(progressSentence(w, f), '', '## 2. Earned value');
    if (f.evm) {
      const e = f.evm;
      w.out('Earned value at the data date ' + w.c('evm') + (e.baseOwn ? ' (planned value from this version itself: no earlier saved version)' : '') + ':', '',
        ...tableMd(['BAC', 'Planned (BCWS)', 'Earned (BCWP)', 'Actual (ACWP)', 'SPI', 'CPI', 'EAC'], [[money(e.bac), money(e.bcws), money(e.bcwp), money(e.acwp), pct(e.spi), pct(e.cpi), money(e.eac)]]));
      if (e.acwp == null || !(e.acwp > 0)) w.out('No actual cost is recorded, so CPI and EAC are not stated.');
    } else { w.miss('evm'); w.out('Earned value is not stated: the activities carry no cost.'); }
    w.out('', '## 3. Key milestones', ...milestoneTable(w, f), '', '## 4. Critical path', criticalSentence(w, f));
    const nr = nearSentence(w, f); if (nr) w.out(nr);
    w.out('', '## 5. Look-ahead', ...lookaheadLines(w, f, 10), '', '## 6. Schedule quality');
    const h = healthSentence(w, f); if (h) w.out(h);
    w.out('', '## 7. Issues and actions', w.fill('issues, actions, owners and dates'));
    return 'MPR schedule section';
  },
  'meeting-slides'(w, f) {
    w.out('# ' + f.name + ': progress meeting, data date ' + fmtDate(f.ddIso), '', '## Status at a glance', '- ' + finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out('- ' + p);
    w.out('- ' + progressSentence(w, f), '', '## Key milestones', ...milestoneTable(w, f), '', '## Critical path', '- ' + criticalSentence(w, f, 6));
    const nr = nearSentence(w, f); if (nr) w.out('- ' + nr);
    w.out('', '## Next ' + f.lookahead.weeks + ' weeks', ...lookaheadLines(w, f, 12), '', '## Issues and decisions', '- ' + w.fill('issues for the meeting'), '- ' + w.fill('decisions needed'));
    return 'Progress meeting slides';
  },
  // CONTROL-16 (WF-T15): opts.trend = analysis/reports/controlKpis.js trendOverUpdates value (the caller adds f.src.trend); without it the trend
  // slide says what is missing. Risks and decisions are not in the schedule: left to fill.
  'steering-deck'(w, f, o = {}) {
    w.out('# ' + f.name + ': steering committee, data date ' + fmtDate(f.ddIso), '', '## Status', '- ' + finishSentence(w, f));
    const p = periodSentence(w, f); if (p) w.out('- ' + p);
    w.out('- ' + progressSentence(w, f), '- ' + criticalSentence(w, f, 4), '', '## Earned value');
    if (f.evm) {
      const e = f.evm;
      w.out('Earned value at the data date ' + w.c('evm') + ':', '', ...tableMd(['BAC', 'Planned', 'Earned', 'Actual', 'SPI', 'CPI', 'EAC'], [[money(e.bac), money(e.bcws), money(e.bcwp), money(e.acwp), pct(e.spi), pct(e.cpi), money(e.eac)]]));
    } else { w.miss('evm'); w.out('- Earned value is not stated: the activities carry no cost.'); }
    w.out('', '## Trend over the updates');
    const t = o.trend;
    if (t && t.rows && t.rows.length > 1) w.out('Forecast finish, BEI and SPI(t) per saved version, in data-date order, baseline ' + t.baseline + ' ' + w.c('trend') + ':', '',
      ...tableMd(['Version', 'Data date', 'Finish', 'vs previous (wd)', 'BEI', 'SPI(t)', 'Float eroded'], t.rows.slice(-6).map((r: any) => [r.label, fmtDate(r.dd), fmtDate(r.finish), sg(r.movePrev), pct(r.bei), pct(r.spit), r.eroded == null ? '' : r.eroded])));
    else if (f.period) { const pr = periodSentence(w, f), er = f.period.floatErosion; w.out('- ' + pr, '- ' + (er.length ? plural(er.length, 'activity', 'activities') + ' lost float since ' + f.prevLabel + ' ' + w.c('period') + '; most ' + er[0].name + ', ' + er[0].from + ' to ' + er[0].to + ' wd.' : 'No open activity lost float since ' + f.prevLabel + ' ' + w.c('period') + '.')); }
    else { w.miss('prev'); w.out('- No trend yet: it needs at least two saved versions of this project.'); }
    w.out('', '## Key milestones', ...milestoneTable(w, f), '', '## Top risks', '- ' + w.fill('top risks from the risk register, with owner and response'),
      '', '## Decisions needed', '- ' + w.fill('decisions the committee is asked to take'));
    return 'Steering committee deck';
  },
};
const isoMinus = (iso: string, n: number): string => new Date(Date.parse(iso + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);

export function draft(kind: string, facts: any, opts: any = {}): any {
  if (kind === 'handover') return handoverDraft(facts, opts); // WF-T20 (WORK-16): handover.js, opts { to, pending, log }
  const k = kindOf(kind);
  if (!k) return { ok: false, code: 'unknown-kind', error: 'Unknown draft: ' + kind + '. Drafts: ' + KINDS.map(x => x.id).join(', ') + '.' };
  if (!facts || !facts.src) return { ok: false, code: 'no-facts', error: 'Open a schedule first: there are no schedule facts to write from.' };
  const w = writer(facts);
  const title = GEN[kind](w, facts, opts);
  return w.end(kind, title);
}

export type DraftBlock =
  | { t: 'title' | 'h' | 'p' | 'li'; text: string }
  | { t: 'table'; cols: string[]; rows: string[][] };

// ---------------------------------------------------------------- the editable text back to a report model
/** Blocks of a draft text in reading order: { t: 'title' | 'h' | 'p' | 'li' | 'table', text?, cols?, rows? } */
export function blocks(text: unknown): DraftBlock[] {
  const out: DraftBlock[] = [], lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const cells = (l: string): string[] => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(x => x.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], s = l.trim();
    if (!s) continue;
    if (s.startsWith('|')) {
      const tab: string[] = []; while (i < lines.length && lines[i].trim().startsWith('|')) { tab.push(lines[i]); i++; } i--;
      const rows = tab.filter(x => !/^\|?\s*:?-{2,}/.test(x.trim())).map(cells);
      out.push({ t: 'table', cols: rows[0] || [], rows: rows.slice(1) });
    } else if (/^# /.test(s) && !out.some(b => b.t === 'title')) out.push({ t: 'title', text: s.slice(2).trim() });
    else if (/^#{1,3} /.test(s)) out.push({ t: 'h', text: s.replace(/^#{1,3} /, '').trim() });
    else if (/^[-*] /.test(s)) out.push({ t: 'li', text: s.slice(2).trim() });
    else out.push({ t: 'p', text: s });
  }
  return out;
}

export function toModel(text: unknown, target = 'doc', fallbackTitle = 'Draft'): Record<string, any> {
  const bs = blocks(text), t = bs.find(b => b.t === 'title'), title = t && t.t !== 'table' ? t.text : fallbackTitle, body = bs.filter(b => b.t !== 'title');
  if (target === 'xlsx') {
    const sections: Array<Record<string, any>> = [], head = { h: '' };
    for (const b of body) { if (b.t === 'h') head.h = b.text; else if (b.t === 'table') sections.push({ heading: head.h || 'Table', cols: b.cols, rows: b.rows }); }
    sections.push({ heading: 'Text', cols: ['Text'], rows: body.filter((b): b is Exclude<DraftBlock, { t: 'table' }> => b.t !== 'table').map(b => [b.t === 'h' ? b.text.toUpperCase() : b.t === 'li' ? '- ' + b.text : b.text]) });
    return { title, sections };
  }
  if (target === 'pptx') {
    const sections: Array<Record<string, any>> = [], pre: string[] = [];
    let cur: { heading: string; bullets: string[]; cols?: string[]; rows?: string[][] } | null = null;
    const push = (s: { heading: string; bullets: string[]; cols?: string[]; rows?: string[][] }) => { // a slide holds at most 8 lines; the rest continue on the next slide
      if (s.bullets.length <= 8) { sections.push(s); return; }
      for (let i = 0; i < s.bullets.length; i += 8) sections.push({ heading: s.heading + (i ? ' (cont.)' : ''), bullets: s.bullets.slice(i, i + 8), ...(i ? {} : s.cols ? { cols: s.cols, rows: s.rows } : {}) });
    };
    for (const b of body) {
      if (b.t === 'h') { if (cur) push(cur); cur = { heading: b.text, bullets: [] }; continue; }
      if (!cur) { if (b.t !== 'table') { pre.push(b.text); continue; } cur = { heading: title, bullets: [] }; }
      if (b.t === 'table' && !cur.cols) { cur.cols = b.cols; cur.rows = b.rows; } else if (b.t === 'table') { push(cur); cur = { heading: cur.heading + ' (cont.)', bullets: [], cols: b.cols, rows: b.rows }; } else cur.bullets.push(b.text);
    }
    if (cur) push(cur);
    return { title, subtitle: pre.join(' '), sections: sections.map(s => (s.bullets.length ? s : { ...s, bullets: undefined })) };
  }
  // Word / PDF: each block keeps its place; a heading opens the next block's section; consecutive bullets share one section
  const sections: Array<Record<string, any>> = [];
  let heading = '';
  for (const b of body) {
    if (b.t === 'h') { if (heading) sections.push({ heading }); heading = b.text; continue; }
    const last = sections[sections.length - 1];
    if (b.t === 'li' && last && last.bullets && !heading) { last.bullets.push(b.text); continue; }
    const s: Record<string, any> = b.t === 'table' ? { cols: b.cols, rows: b.rows } : b.t === 'li' ? { bullets: [b.text] } : { note: b.text };
    if (heading) { s.heading = heading; heading = ''; }
    sections.push(s);
  }
  if (heading) sections.push({ heading });
  return { title, sections };
}

// ---------------------------------------------------------------- chat wording
const INTENTS: Array<[string, { test: (t: string) => boolean }]> = [
  CLAIM_PACK_INTENT, // before the EoT letter: "draft the EoT claim chronology" is the pack
  ['eot-letter', /\b(eot|extension of time|claim letter|notice letter|delay notice|notice of delay)\b|\bsurat (klaim|pemberitahuan|perpanjangan)/i],
  ['basis-of-schedule', /\bbasis of (the )?schedule\b|\bschedule (basis|narrative)\b|\bbos\b|\bdasar (penjadwalan|jadwal)\b/i],
  ['monthly-narrative', /\b(basis of (the )?update|(monthly )?update narrative|monthly narrative|narasi (bulanan|update))\b/i],
  ['milestone-table', /\bmilestones?\b.*\b(table|forecast|report)\b|\btabel milestone\b/i],
  ['mpr-section', /\b(mpr|monthly progress report|monthly report)\b|\blaporan (kemajuan )?bulanan\b/i],
  ['steering-deck', /\bsteer(?:ing|co)\b.*\b(deck|slides?|pack|presentation|pptx|powerpoint)\b|\b(deck|slides?|pack|presentation)\b.*\bsteer(?:ing|co)\b|\bsteerco\b|\brapat (pengarah|steering)\b/i],
  ['meeting-slides', /\b(slides?|deck|powerpoint|pptx)\b.*\b(meeting|progress|weekly|monthly|status)\b|\b(meeting|progress)\b.*\b(slides?|deck)\b|\bslide (rapat|meeting)\b/i],
  ['weekly-onepager', /\bone[- ]?pager\b|\bone[- ]page(?:\s+\w+){0,5}\s+(?:summary|status|weekly)\b|\bweekly\s+status\b[^.?!]{0,40}\bone[- ]page\b|\bringkasan satu halaman\b/i],
  ['lookahead-sheet', /\blook[\s-]?ahead\b.*\b(sheet|print|export|excel|draft|meeting)\b|\b(print|export|draft)\b.*\blook[\s-]?ahead\b/i],
  ['weekly-email', /\b(e-?mail|surel)\b.*\b(status|weekly|update|progress|client|pm|mingguan)\b|\b(weekly|status|mingguan)\b.*\b(e-?mail|surel)\b/i],
  ['handover', { test: (t: string) => !!handoverIntent(t) }], // WF-T20: "write my handover for Sandra" (handover.js); last, so a named draft ("weekly email for the handover meeting") keeps its own kind
];
const FOLLOW: Array<[string, RegExp]> = [
  ['monthly-narrative', /\blook[\s-]?ahead\s+section\b|\bnarrative\s+part\b/i],
  ['weekly-email', /\b(?:make|keep)\s+it\s+shorter\b/i],
  ['basis-of-schedule', /\bassumptions?\b[^.?!]{0,50}\bconfirm\b/i],
  ['meeting-slides', /\bcritical\s+path\s+slide\b/i],
  ['weekly-onepager', /\bthose\s+concerns\b|\bmost\s+urgent\b/i],
];
/** The draft a chat message asks for, or null. A bare look-ahead question ("3-week look-ahead") stays with the look-ahead answer. */
export function draftIntent(text: unknown): string | null {
  const t = String(text || '');
  for (const [id, re] of FOLLOW) if (re.test(t)) return id;
  if (!/\b(draft|write|prepare|make|create|give|generate|produce|send|print|export|need|buat|tulis|siapkan)\b/i.test(t) && !/\b(one[- ]?pager|mpr|basis of|narrative|letter|surat|table|sheet|slides?|deck|tabel)\b/i.test(t)) return null;
  for (const [id, re] of INTENTS) if (re.test(t)) return id;
  return null;
}
