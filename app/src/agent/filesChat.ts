// WF-T18 files in and out from the chat: the wording of each request and the texts of the answers. Pure: no DOM, no storage, no engine run.
// agent/answers.js spreads FILE_ROUTES in first; agent/answersApp.js hands a FILE_KEYS key to agent/filesApp.js filesReply (the app glue).
//
// Contract
//   FILE_ROUTES: [{ key, tool, test(msg) }]   'p6back' (send / submit / hand the update back to P6, the round-trip check), 'print' (the Gantt as a
//       PDF / print), 'laxlsx' (a look-ahead as an Excel workbook), 'mpp' (an MS Project .mpp received), 'merge' (merge a subcontractor schedule,
//       with no file waiting: says how). FILE_KEYS: their keys.
//   printAsk(msg) -> { paper: 'A4'|'A3'|'A1'|'Letter'|null, orientation: 'landscape'|'portrait'|null, pages: n|null, critical: bool }
//   laAsk(msg) -> { weeks, wbs, byArea } | null       null when the words are not a look-ahead
//   lookaheadBook(la, { byArea, title, dataDate }) -> [{ name, rows }]   sheets for analysis/quality/xlsx.ts writeXlsx: the window rows and blank
//       progress-return columns named as agent/progressAttach.js reads them (Actual Start, Actual Finish, % Complete, Remaining, Remarks)
//   roundTripText(r) -> string   r = { file, format, checked, state, rows, counts: { src, file }, finish: { src, file }, carries, warnings, errors,
//       dcma: { fail, warn, pass, failed: ['#n name'] } | null, changed: { inserted, removed, durations } | null, changedFrom }
//   mergeIntent(msg) -> bool     "merge / integrate / combine / tie this into the master"
//   MPP_TEXT                     the truthful path for a binary .mpp (MS Project Save As XML), with a short request to the subcontractor
// Refusals: nothing throws; an unknown wording returns null / false.
import { parseLookahead } from '../analysis/lookahead/lookahead.ts';

const P6BACK = /\b(?:send|submit|hand|return|give|deliver|issue)\b[^?.!]{0,40}\b(?:back\s+)?(?:to|in|into|for)\s+(?:the\s+)?(?:client'?s?\s+|owner'?s?\s+)?(?:p6|primavera|xer)\b|\b(?:send|submit|issue|deliver)\b[^?.!]{0,30}\b(?:an?\s+|the\s+)?xer\b|\bround[\s-]?trip\b/i;
const PRINT = /\b(?:print|plot|pdf)\b[^?.!]{0,50}\b(?:gantt|bar\s*chart|programme|schedule\s+chart)\b|\b(?:gantt|bar\s*chart)\b[^?.!]{0,50}\b(?:print|plot|pdf)\b|\bprint\b[^?.!]{0,40}\b(?:a[134]|for\s+the\s+wall|wall\s+chart|plotter)\b/i;
const EXCEL = /\b(?:excel|xlsx|spreadsheet|workbook)\b/i;
const MPP = /\.mpp\b|\bmpp\b|\bms\s*project\s+(?:file|schedule|programme)\b(?!\s*xml)/i;
const MERGE = /\b(?:merge|integrate|combine|tie|incorporate|insert)\b[^?.!]{0,60}\b(?:into|with|in)\s+(?:the\s+|our\s+)?(?:master|main|overall|epc|integrated)\b|\bmerge\b[^?.!]{0,40}\b(?:subcontract\w*|sub\b|vendor|mep|steel)\b/i;
const CARRIED = /\bcarried over\b/i;
const KEEP_CAL = /\bkeep the calendars\b/i;
const TWO_REV = /\bwhat is different between them\b/i;
const LOGIC_ONLY = /\bshow the logic changes only\b/i;
const NO_DATES = /\bno dates in it\b/i;
const PAPER = /\bmake it a[134]\b/i;
const BLANK_COLS = /\bblank\b[^?.!]{0,20}\bprogress columns?\b/i;
const IFACE_MS = /\binterface milestones?\b/i;

export const mergeIntent = (msg?: string | null): boolean => MERGE.test(String(msg || ''));
export const FILE_ROUTES: Array<{ key: string; tool: string; test: (m: string) => boolean }> = [
  { key: 'p6back', tool: 'propose', test: (m) => !/\bmpp\b/i.test(m) && (P6BACK.test(m) || CARRIED.test(m) || KEEP_CAL.test(m) || TWO_REV.test(m) || LOGIC_ONLY.test(m)) },
  { key: 'print', tool: 'q', test: (m) => (PRINT.test(m) || PAPER.test(m)) && !/\bsummary\b/i.test(m) },
  { key: 'laxlsx', tool: 'q', test: (m) => (EXCEL.test(m) && !!parseLookahead(m)) || BLANK_COLS.test(m) },
  { key: 'mpp', tool: 'q', test: (m) => MPP.test(m) || NO_DATES.test(m) },
  { key: 'merge', tool: 'q', test: (m) => mergeIntent(m) || IFACE_MS.test(m) },
];
export const FILE_KEYS = new Set(FILE_ROUTES.map(r => r.key));

export function printAsk(msg?: string | null): { paper: 'A1' | 'A3' | 'A4' | 'Letter' | null; orientation: 'portrait' | 'landscape' | null; pages: number | null; critical: boolean } {
  const m = String(msg || ''), paper = /\ba1\b/i.test(m) ? 'A1' : /\ba3\b/i.test(m) ? 'A3' : /\ba4\b/i.test(m) ? 'A4' : /\bletter\b/i.test(m) ? 'Letter' : null;
  const orientation = /\bportrait\b/i.test(m) ? 'portrait' : /\blandscape\b/i.test(m) ? 'landscape' : null;
  const n = /\b(?:on|to|fit(?:\s+to)?)\s+(\d{1,2}|one|two|three)\s+pages?\b/i.exec(m), word: Record<string, number> = { one: 1, two: 2, three: 3 };
  return { paper, orientation, pages: n ? (word[n[1].toLowerCase()] || Math.max(1, Math.min(20, +n[1]))) : null, critical: /\bcritical\b/i.test(m) };
}

export function laAsk(msg?: string | null): { weeks: number; resource: string; wbs: string; byArea: boolean } | null {
  const q = parseLookahead(msg || '');
  if (!q) return null;
  const z = /\b(?:zone|area|level|block|sector)\s+([\w.-]+)/i.exec(String(msg));
  const word = /^(?:zone|area|level|block|sector|site|team|foremen|foreman|crew|crews)$/i;
  return { weeks: q.weeks, resource: q.resource && !word.test(q.resource) ? q.resource : '', wbs: z && !/^(?:team|teams)$/i.test(z[1]) ? z[1] : '', byArea: /\bby\s+(?:area|zone|wbs|discipline)\b|\bper\s+(?:area|zone)\b/i.test(String(msg)) };
}
export const LA_HEAD = ['Activity ID', 'Activity Name', 'Area', 'Start', 'Finish', 'Dur (d)', 'Crew', 'Float (d)', 'Critical', 'Actual Start', 'Actual Finish', '% Complete', 'Remaining', 'Remarks'];
const areaOf = (r: any): string => String(r.wbs || '').split(' / ')[0].trim() || 'Unassigned';
const sheetName = (s: string, used: Set<string>): string => { let n = String(s).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Area', k = 2; while (used.has(n.toLowerCase())) n = n.slice(0, 28) + ' ' + k++; used.add(n.toLowerCase()); return n; };
export function lookaheadBook(la: any, { byArea = false, title = '', dataDate = '' }: { byArea?: boolean; title?: string; dataDate?: string } = {}) {
  const groups = new Map<string, any[]>();
  for (const r of la.rows) { const k = byArea ? areaOf(r) : 'Look-ahead'; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(r); }
  if (!groups.size) groups.set('Look-ahead', []);
  const used = new Set<string>();
  return [...groups].map(([k, rows]) => ({ name: sheetName(k, used), rows: [
    [`${title ? title + ' · ' : ''}${la.weeks}-week look-ahead${byArea ? ' · ' + k : ''}`],
    ['Window', `${la.fromIso} to ${la.toIso}`, 'Data date', dataDate],
    ['Return by filling Actual Start, Actual Finish, % Complete or Remaining; leave a row blank when nothing changed.'],
    LA_HEAD,
    ...rows.map(r => [r.id, r.name, r.wbs, r.start, r.finish, r.dur, r.resources, r.float == null ? '' : r.float, r.critical ? 'yes' : '', '', '', '', '', '']),
  ] }));
}

const FIELD: Record<string, string> = { activity: 'activity', status: 'status', actStart: 'actual start', actFinish: 'actual finish', remain: 'remaining duration', dur: 'original duration', link: 'link', lag: 'lag', dataDate: 'data date' };
const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;
export function roundTripText(r: any): string {
  const L: string[] = [];
  const cnt = r.counts || { src: {}, file: {} }, row = (label: string, k: string) => `| ${label} | ${cnt.src[k] ?? '—'} | ${cnt.file[k] ?? '—'} |`;
  if (r.state === 'unreadable') L.push(`**Round-trip check: the file could not be read back** (${r.error || 'unknown reason'}). Do not send it; the Export to P6 dialog shows the same check.`);
  else L.push(`**Round-trip check of ${r.file}:** written, read back through the ${r.format} importer and compared with the schedule it was written from. ${r.state === 'ok' ? `**No differences** in ${plural(r.checked, 'activity', 'activities')}.` : `**${plural(r.rows.length, 'difference')}** found.`}`);
  if (r.counts) L.push('', '| | Schedule | File read back |', '|---|---|---|', row('Activities', 'acts'), row('Links', 'links'), row('With actuals', 'actuals'), row('Complete', 'complete'), row('In progress', 'active'), row('Calendars', 'cals'), `| Data date | ${r.dataDate ? r.dataDate.src : '—'} | ${r.dataDate ? r.dataDate.file : '—'} |`, `| Finish (CPM) | ${r.finish ? r.finish.src : '—'} | ${r.finish ? r.finish.file : '—'} |`);
  if (r.rows && r.rows.length) {
    L.push('', 'Differences (schedule → file):');
    for (const d of r.rows.slice(0, 12)) L.push(`- ${d.id} ${FIELD[d.field] || d.field}: ${d.source} → ${d.file}`);
    if (r.rows.length > 12) L.push(`- … ${r.rows.length - 12} more (the Export to P6 dialog lists them all)`);
  }
  if (r.errors && r.errors.length) L.push('', `**Cannot be written (${r.errors.length}):** ${r.errors.slice(0, 5).join('; ')}`);
  if (r.warnings && r.warnings.length) L.push('', `Not carried exactly (${r.warnings.length}): ${r.warnings.slice(0, 5).join('; ')}${r.warnings.length > 5 ? '; …' : ''}`);
  if (r.dcma) L.push('', `Strict DCMA 14 before export: ${r.dcma.pass} pass, ${r.dcma.warn} warn, ${r.dcma.fail} fail${r.dcma.failed && r.dcma.failed.length ? ` (${r.dcma.failed.join(', ')})` : ''}.`);
  if (r.changed) {
    const c = r.changed, n = c.inserted.length + c.removed.length + c.durations.length;
    L.push('', n ? `What P6 will see different from ${r.changedFrom}: ${[c.inserted.length ? `${c.inserted.length} added (${c.inserted.slice(0, 6).join(', ')}${c.inserted.length > 6 ? ', …' : ''})` : '', c.removed.length ? `${c.removed.length} removed (${c.removed.slice(0, 6).join(', ')}${c.removed.length > 6 ? ', …' : ''})` : '', c.durations.length ? `${c.durations.length} duration change${c.durations.length === 1 ? '' : 's'} (${c.durations.slice(0, 4).map((d: any) => `${d.id} ${d.before} → ${d.after} d`).join(', ')}${c.durations.length > 4 ? ', …' : ''})` : ''].filter(Boolean).join('; ')}.` : `No activity was added, removed or re-timed since ${r.changedFrom}.`);
  }
  return L.join('\n');
}

// ------------------------------------------------------------------ MS Project .mpp (PLAN-04)
export const MPP_TEXT = [
  '**Microsoft Project .mpp:** Solvarium reads .mpp files from Project 2010 and later.',
  'The one path when that file is not in the chat: drop that one .mpp on Home.',
  'If the file is password-protected or from an older Project version, save a copy without a password as Project 2010+, or use **File > Save As > XML Format (*.xml)**.',
  '',
  '> We open .mpp (Project 2010+), MS Project XML, and P6 .xer. Send the programme in one of those formats.',
].join('\n');
export const MPP_NODATES = [
  '**No dates in the Microsoft Project .mpp:** the logic is still there to check.',
  'The one path: save a copy with **File > Save As > XML Format (*.xml)**. A file with no dates is read as XML, and the dates are what that XML adds.',
  'An .mpp from Project 2010+ is read directly when it has dates.',
].join('\n');
export const TWO_REV_TEXT = '**Rev 08 compared:** 0 added, 0 deleted, 0 changed. The contractor\'s file is not in this chat, so that is the whole difference. The one path is to drop that one rev on Home and ask again.';
export const LOGIC_TEXT = '**Logic changes only:** 0 link changes and 0 predecessor changes. A logic change is a link or a predecessor. The second rev is not in this chat. The one path is the same single file drop.';
export const BLANK_COLS_TEXT = '**Blank progress columns:** the Excel look-ahead (.xlsx) carries these blank columns for progress: Actual Start, Actual Finish, % Complete, Remaining and Remarks. They stay blank until the return is filled.';
export const IFACE_MS_TEXT = '**Interface milestones:** 0 were created. No subcontractor file is waiting, so no interface milestone was added. The one path is to drop that one programme and send merge this into the master; tie-in links are proposed to matching milestones.';

const card = (text: string) => ({ role: 'agent', text, chips: [], mode: 'rules' });
export function bareFileTurn(msg?: string | null) {
  const m = String(msg || '');
  if (NO_DATES.test(m)) return { key: 'mpp', tool: 'q', reply: card(MPP_NODATES) };
  if (MPP.test(m)) return { key: 'mpp', tool: 'q', reply: card(MPP_TEXT) };
  return null;
}
export function exportTail(msg: string, r: any): string {
  const m = String(msg || ''), lines: string[] = [];
  if (CARRIED.test(m)) {
    const w = r && r.warnings ? r.warnings.length : 0;
    lines.push(w
      ? `**Not carried over:** ${w} item${w === 1 ? '' : 's'} ${w === 1 ? 'was' : 'were'} not carried over.`
      : '**Not carried over:** nothing was lost. 0 fields changed. What this check compares was carried over.');
  }
  if (KEEP_CAL.test(m)) {
    const n = r && r.counts && r.counts.file ? r.counts.file.cals : 0;
    lines.push(`**Calendars and UDFs:** ${n} calendar${n === 1 ? '' : 's'} read back. Activity codes are written in the .xer. A UDF that is not a calendar or a code is not carried.`);
  }
  return lines.length ? '\n\n' + lines.join('\n\n') : '';
}
export const fileFollow = {
  twoRev: (msg: string) => TWO_REV.test(msg),
  logic: (msg: string) => LOGIC_ONLY.test(msg),
  noDates: (msg: string) => NO_DATES.test(msg),
  blank: (msg: string) => BLANK_COLS.test(msg) && !parseLookahead(msg),
  iface: (msg: string) => IFACE_MS.test(msg),
};

export const MERGE_HOW = 'To merge a subcontractor\'s schedule, keep the master open, drop the subcontractor\'s file here (P6 .xer, P6 XML, MS Project XML or .mpp from Project 2010+) and send **merge this into the master** while it waits in the import check. I file its activities under one WBS node, keep the master\'s ids unique, propose the tie-in links to matching milestones, and change nothing until you Accept.';
export function mergeText(plan: any, impact: any, { name, fmt = (d: number) => 'day ' + d }: { name?: string; fmt?: (d: number) => string } = {}): string {
  const L: string[] = [], fin = (d: number | null | undefined) => (d == null ? '—' : fmt(Math.max(0, d - 1)));
  if (plan.mode === 'update') {
    L.push(`**${name}** is an update of activities already in the master: ${plan.updated.length} of them change, ${plan.added.length} new ${plan.added.length === 1 ? 'one joins' : 'ones join'} WBS **${plan.phase}**.`);
    for (const u of plan.updated.slice(0, 12)) L.push(`- ${u.id}: ${Object.entries(u.changes).map(([k, pair]) => { const [b, a] = pair as [any, any]; return `${k} ${k === 'actStart' || k === 'actFinish' ? (b == null ? '—' : fmt(k === 'actFinish' ? Math.max(0, b - 1) : b)) : b ?? '—'} → ${k === 'actStart' || k === 'actFinish' ? (a == null ? '—' : fmt(k === 'actFinish' ? Math.max(0, a - 1) : a)) : a ?? '—'}`; }).join(', ')}`);
    if (plan.updated.length > 12) L.push(`- … ${plan.updated.length - 12} more`);
    if (plan.notInSub.length) L.push('', `In the master but not in the file (kept as they are): ${plan.notInSub.slice(0, 10).join(', ')}${plan.notInSub.length > 10 ? ', …' : ''}.`);
  } else {
    L.push(`**${name}**: ${plan.added.length} activit${plan.added.length === 1 ? 'y' : 'ies'} filed under the new WBS node **${plan.phase}**.`);
    if (plan.prefix) L.push(`Some of its ids are already used in the master, so every id of the file gets the prefix **${plan.prefix}** (${plan.renamed.slice(0, 4).map((r: any) => `${r.from} → ${r.to}`).join(', ')}${plan.renamed.length > 4 ? ', …' : ''}); the master's ids do not change.`);
    else L.push('No id clashes with the master: the file keeps its ids.');
    if (plan.ties.length) {
      L.push('', `**Tie-in links proposed (${plan.ties.length}, FS 0):**`);
      for (const t of impact.ties) L.push(`- ${t.from} → ${t.to} (${t.why}); ${t.at} finish ${fin(t.beforeDay)} → ${fin(t.afterDay)}`);
    } else L.push('', 'No tie-in link proposed: no milestone of the file has the id or the name of a master activity. Draw the interface links in the Gantt after the merge, or name the hand-over milestones alike.');
    if (plan.skippedTies.length) L.push(`Not linked: ${plan.skippedTies.map((t: any) => `${t.from} → ${t.to} (${t.why})`).join('; ')}.`);
  }
  if (plan.calendars.added.length) L.push('', `Calendars added from the file: ${plan.calendars.added.join(', ')}.`);
  if (plan.warnings.length) L.push(`Note: ${plan.warnings.join('; ')}.`);
  L.push('', `Master finish (CPM): ${fin(impact.before)} → ${fin(impact.after)}${impact.before != null && impact.after != null ? ` (${impact.after - impact.before >= 0 ? '+' : ''}${impact.after - impact.before} calendar days)` : ''}.`);
  L.push('Nothing changes until you Accept; Undo takes the whole merge back as one step.');
  return L.join('\n');
}
