// WF-T19 forensic delay and recovery from the chat (CLAIMS-06, CLAIMS-07, CLAIMS-10, CLAIMS-19, CLAIMS-12, CLAIMS-17). Pure part: the route
// tests, the readers of the question (anticipated events, recovery target) and the answer texts. Every number comes from the caller
// (agent/forensicApp.js) out of the existing analyses: update windows (analysis/forensics/windows.js, MIP 3.3), as-planned vs as-built
// (asBuilt.js, MIP 3.1 / 3.2), collapsed as-built (collapsed.js, MIP 3.8), measured mile (measuredMile.js), the recovery cuts (the open
// schedule's CPM, or crash to least cost with the Time-Cost slopes) and the what-if copies (the agent's own edit rules). No React, no storage.
//
// Contract
//   FORENSIC_ROUTES [{ key, tool, test(msg, refs) }]   windows | asbuilt | collapsed | measuredmile | recovery | whatif
//   whatIfEvents(msg) -> [{ text, subject, n, unit: 'day' | 'week' | 'month' }] | null   "if the steel is 3 weeks late vs the permit slips a month"
//     (null: not an anticipated-event question); both: the question asks for the events together too ("both", "all", "combined")
//   subjectActs(project, subject) -> [activity]   the open activities whose name holds the subject's words, the first of each chain only
//   targetIn(msg) -> { iso } | { days, unit } | null   "by 30/06/2025", "recover 10 days", "2 weeks"
//   capIn(msg) -> share 0..1 | null                 "up to 30%"
//   windowsText / asBuiltText / collapsedText / mileText / recoveryText / whatIfText -> markdown

export interface ForensicRouteSpec {
  key: 'collapsed' | 'asbuilt' | 'windows' | 'measuredmile' | 'recovery' | 'whatif';
  tool: string;
  test: (m: string, refs?: unknown[]) => boolean;
}

export interface WhatIfEventItem {
  text: string;
  subject: string;
  n: number;
  unit: 'day' | 'week' | 'month';
}

export type WhatIfEventList = WhatIfEventItem[] & { both?: boolean };

export type RecoveryTarget = { iso: string } | { days: number; unit: 'day' | 'week' | 'month' };

const ASK_FOR = /^\s*(?:where|how\s+(?:do|can|to)|which\s+(?:screen|tab|menu)|open)\b/i;
const T: Record<string, RegExp> = {
  windows: /\bwindows?\s+analys[ie]s\b|\bwindow\s+by\s+window\b|\b(?:per|each|every)\s+(?:update\s+)?window\b|\bwhich\s+(?:update\s+)?window\b|\bupdate\s+windows?\b|\bmip\s*3\.3\b|\bwindows?\b[^.?!]{0,40}\b(?:lost|slip\w*|delay)\b/i,
  collapsed: /\bcollaps\w*\b[^.?!]{0,50}\b(?:as[- ]built|events?|delays?|owner|employer|client)\b|\bbut[- ]for\b|\bmip\s*3\.[89]\b|\bsubtract\w*\b[^.?!]{0,40}\b(?:events?|delays?)\b/i,
  asbuilt: /\bas[- ]planned\b[^.?!]{0,40}\bas[- ]built\b|\bas[- ]built\b[^.?!]{0,40}\bas[- ]planned\b|\bplanned\s+(?:vs\.?|versus|against|and)\s+actual\b|\bmip\s*3\.[12]\b/i,
  measuredmile: /\bmeasured[- ]mile\b|\b(?:loss|lost)\s+(?:of\s+)?productivity\b|\bproductivity\s+loss\b|\bdisruption\s+(?:claim|analysis|loss)\b/i,
  recovery: /\brecovery\s+(?:schedule|programme|program|plan)\b|\b(?:accelerat\w*|recover\w*)\b[^.?!]{0,40}\b(?:hold|keep|meet|protect)\b[^.?!]{0,30}\b(?:finish|completion|handover|date|baseline)\b|\brecover\s+(?:the\s+)?(?:delay|slippage|lost\s+time|finish|\d+\s*(?:days?|weeks?))\b/i,
};
const NOT: Record<string, RegExp> = { recovery: /\b(?:lds?|liquidated|delay\s+damages|penalt\w*)\b/i, windows: /\bconcurren\w*/i };
export const FORENSIC_ROUTES: readonly ForensicRouteSpec[] = [
  ...(['collapsed', 'asbuilt', 'windows', 'measuredmile', 'recovery'] as const).map((key): ForensicRouteSpec => ({ key, tool: key === 'recovery' ? 'propose' : 'analysis', test: (m) => T[key].test(m) && !(NOT[key] && NOT[key].test(m)) })),
  { key: 'whatif', tool: 'scenarios', test: (m) => !/#/.test(m) && !!whatIfEvents(m) }, // "#A12 3 weeks late" keeps the chat's own scenario path
];
export const forensicRoute = (msg: string, refs: unknown[] = []): ForensicRouteSpec['key'] | null => { const m = String(msg || ''); if (ASK_FOR.test(m)) return null; return (FORENSIC_ROUTES.find((r) => r.test(m, refs)) || {} as Partial<ForensicRouteSpec>).key || null; };

// ------------------------------------------------------------------ question readers
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const QTY = String.raw`(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s*(days?|weeks?|wks?|months?)`;
const LATE = new RegExp(String.raw`^\s*(?:and\s+)?(?:what\s+if|if|compare:?|suppose)?\s*(?:the\s+)?(.+?)\s+(?:is|are|was|were|arrives?|comes?|gets?|runs?|goes|turns?\s+up)?\s*(?:delayed\s+|late\s+)?(?:by\s+)?${QTY}\s+(?:late|later|delay(?:ed)?|behind)\b|^\s*(?:and\s+)?(?:what\s+if|if|compare:?|suppose)?\s*(?:the\s+)?(.+?)\s+(?:slips?|is\s+delayed|are\s+delayed|delays?)\s+(?:by\s+)?${QTY}`, 'i');
const BOTH = /\b(?:both|all\s+(?:three|of\s+them|together)|combined|together|at\s+once)\b/i;
export function whatIfEvents(msg: string): WhatIfEventList | null {
  const s = String(msg || '').replace(/[?!.]+\s*$/, '');
  if (!/\b(?:if|compare|suppose)\b/i.test(s)) return null;
  const parts = s.split(/\s+(?:vs\.?|versus|or|against)\s+|\s*;\s*/i).map((x) => x.replace(BOTH, '').replace(/\s+(?:and\s+)?$/, '').trim()).filter(Boolean);
  const evs: WhatIfEventList = [];
  for (const p of parts) {
    const m = LATE.exec(p);
    if (!m) continue;
    const subject = (m[1] || m[4] || '').replace(/^(?:the|our|a|an)\s+/i, '').trim(), q = m[2] || m[5], u = (m[3] || m[6] || '').toLowerCase();
    if (!subject || /^(?:it|this|that|we|they|everything|the\s+project|project|the\s+job)$/i.test(subject)) continue;
    evs.push({ text: p.replace(/^\s*(?:what\s+if|if|compare:?|suppose)\s*/i, '').replace(/^(?:the|our)\s+/i, ''), subject, n: NUM[q.toLowerCase()] || +q, unit: /^m/.test(u) ? 'month' : /^w/.test(u) ? 'week' : 'day' });
  }
  if (!evs.length) return null;
  evs.both = evs.length > 1 && BOTH.test(s);
  return evs;
}
const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'for', 'on', 'in', 'and', 'delivery', 'arrival', 'works', 'work']);
export function subjectActs(project: Record<string, any>, subject: string): Array<Record<string, any>> {
  const open: Array<Record<string, any>> = (project.activities || []).filter((a: any) => a.status !== 'Complete' && a.kind !== 'LOE' && a.kind !== 'WBS');
  const words = String(subject || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return [];
  const stem = (w: string): string => w.replace(/(?:ies|es|s)$/, '');
  const hit = open.filter((a) => { const n = String(a.name || '').toLowerCase(); return words.every((w) => n.includes(stem(w))); });
  const ids = new Set(hit.map((a) => a.id));
  return hit.filter((a) => !(a.preds || []).some((l: any) => ids.has(l.id))); // the first of each matched chain: a late delivery holds what follows anyway
}
export function targetIn(msg: string): RecoveryTarget | null {
  const s = String(msg || ''), d = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(s);
  if (d) return { iso: `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` };
  const n = new RegExp(String.raw`\b(?:recover|gain|claw\s+back|pull\s+(?:in|back)|save|by)\s+(?:back\s+)?${QTY}`, 'i').exec(s);
  return n ? { days: NUM[n[1].toLowerCase()] || +n[1], unit: /^m/.test(n[2]) ? 'month' : /^w/i.test(n[2]) ? 'week' : 'day' } : null;
}
export const capIn = (msg: string): number | null => { const m = /\bup\s+to\s+(\d{1,2})\s*%|\b(?:max(?:imum)?|cap)\s+(?:of\s+)?(\d{1,2})\s*%/i.exec(String(msg || '')); return m ? +(m[1] || m[2]) / 100 : null; };

// ------------------------------------------------------------------ formatting
const sg = (n: number | null | undefined): string => (n == null ? '—' : n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const list = (xs: readonly string[], n = 6): string => xs.slice(0, n).join(', ') + (xs.length > n ? ` and ${xs.length - n} more` : '');
const chain = (ids: readonly string[]): string => (ids.length > 5 ? `${ids.slice(0, 2).join(' → ')} → … → ${ids.slice(-2).join(' → ')}` : ids.join(' → '));
const src = (what: string, f: Record<string, any>): string => `Source: ${what} · ${f.rev} · data date ${f.dataDate}.`;
const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '/');
const table = (cols: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string[] => ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |')];

// ------------------------------------------------------------------ CLAIMS-06 windows
/** w: [{ label, A, B, dd, fA, fB, dF, path: [ids] (driving path after, earliest first), entered: [ids], events: [{ id, title, onPath }] }], skipped: [label] */
export function windowsText(w: ReadonlyArray<Record<string, any>>, f: Record<string, any>, dmy: (iso: string) => string, skipped: readonly string[] = []): string {
  const worst = w.filter((x) => x.dF != null).sort((a, b) => b.dF - a.dF)[0], total = w.reduce((s, x) => s + (x.dF || 0), 0);
  const lines = [`**Windows analysis (MIP 3.3, observational)** · ${plural(w.length, 'window')} over ${plural(w.length + 1, 'saved version')} in data-date order · finish movement ${sg(total)} working days in all.`, '',
    ...table(['Window', 'Versions', 'Data date', 'Finish before → after', 'Movement (wd)', 'Driving path at the end of the window', 'Joined the path', 'Logged events in the window'],
      w.map((x) => [x.label, `${x.A} → ${x.B}`, dmy(x.dd), `${dmy(x.fA)} → ${dmy(x.fB)}`, sg(x.dF), x.path.length ? chain(x.path) : '—', x.entered.length ? list(x.entered, 4) : 'none',
        x.events.length ? x.events.map((e: any) => e.id + (e.onPath ? ' (on the path)' : '')).join(', ') : 'none'])), ''];
  if (worst && worst.dF > 0) lines.push(`- **Most days lost:** ${worst.label} (${worst.A} → ${worst.B}), ${sg(worst.dF)} working days; driving path at its end ${chain(worst.path)}${worst.events.some((e: any) => e.onPath) ? `; events on that path: ${worst.events.filter((e: any) => e.onPath).map((e: any) => `${e.id} ${e.title || ''}`.trim()).join(', ')}` : '; no logged delay event reaches that path, so the cause is not in the event log yet'}.`);
  else lines.push('- No window moved the finish later.');
  if (skipped.length) lines.push(`- Left out (the version does not schedule): ${skipped.join(', ')}.`);
  lines.push('- The movement is observed between consecutive updates; it does not assign responsibility. Say "is there concurrency in W2" for the concurrency reading, or open Forensics · Windows for the float-erosion chart.',
    '', src('Update windows (analysis/forensics/windows.js windowList, windowPaths, windowEvents) on the saved versions and the delay event log', f));
  return lines.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-07 as-planned vs as-built
/** v: asBuilt.js result; base: label + why; events: [{ id, title, ids: [activity ids it names that slipped] }] */
export function asBuiltText(v: Record<string, any>, base: string, events: ReadonlyArray<{ id: string; title: string; ids: string[] }>, f: Record<string, any>, dmy: (iso: string) => string, max = 10): string {
  const c = v.completion, s: Array<Record<string, any>> = v.slipped, st: Record<string, string> = { actual: 'actual', started: 'started, forecast finish', forecast: 'forecast' };
  const byAct = new Map<string, string[]>();
  for (const e of events) for (const id of e.ids) byAct.set(id, [...(byAct.get(id) || []), e.id]);
  const lines = [`**As-planned vs as-built** (AACE 29R-03 MIP 3.1 / 3.2, observational): ${base} → ${v.cur}`,
    `- Completion ${dmy(c.before)} → ${dmy(c.after)}: ${sg(c.wd)} working days (${sg(c.cd)} calendar days).`,
    `- ${s.length} of ${v.rows.length} activities finish later than planned; ${plural(v.rows.filter((r: any) => r.state === 'actual').length, 'is', 'are')} complete (actual dates), the rest use the update's forecast.`];
  if (s.length) lines.push('', ...table(['Activity', 'Planned finish', 'As-built finish', 'Finish variance (wd)', 'Duration planned → as-built (wd)', 'State', 'Logged events'],
    s.slice(0, max).map((r) => [`${r.id} ${r.name}`, dmy(r.plannedFinish), dmy(r.builtFinish), sg(r.finishVar), `${r.plannedDur} → ${r.builtDur}`, st[r.state], (byAct.get(r.id) || []).join(', ') || '—'])));
  if (s.length > max) lines.push(`- … ${s.length - max} more in As-planned vs as-built (F112), with the Excel export.`);
  lines.push('', events.length ? `- **Causes in the event log:** ${events.map((e) => `${e.id} ${e.title} (${list(e.ids, 4)})`).join('; ')}.` : '- **Causes:** no logged delay event names a slipped activity, so the variances are not linked to a cause yet (log them in Forensics · TIA, or attach the letters and ask "log these delay events").');
  lines.push('- Observational: it shows where the dates moved, not why or who is responsible.', '', src('As-planned vs as-built (analysis/forensics/asBuilt.js) on the saved versions, and the delay event log', f));
  return lines.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-10 collapsed as-built
export function collapsedText(r: Record<string, any>, who: string, f: Record<string, any>, dmy: (iso: string) => string): string {
  const lines = [`**Collapsed as-built (but-for)** · ${r.method} · events taken out: ${who}.`,
    `- As-built model of ${f.rev}: actual durations of the completed work, done + remaining for work in progress, logic kept. Its finish ${dmy(r.model.finish)} against the update's ${dmy(r.actual.finish)}${r.fidelityWd ? ` (${sg(r.fidelityWd)} working days: the model does not fully reproduce the as-built, so read the result with that gap in mind)` : ' (the model reproduces the as-built finish)'}.`,
    `- **But for** ${r.removed.map((e: any) => e.id).join(', ')}: finish ${dmy(r.butFor.finish)}, **${Math.abs(r.deltaWd)} working days earlier** than the model.`,
    ...r.each.map((e: any) => `  - ${e.id} ${e.title} (${e.tag}) alone: ${e.deltaWd == null ? 'does not schedule' : Math.abs(e.deltaWd) + ' working days'}.`),
    '- Removing an activity bridges its logic: its predecessors drive its successors directly with their own link type and lag.'];
  if (r.missing.length) lines.push(`- Not in the as-built as activities, so not subtracted: ${r.missing.map((e: any) => `${e.id} ${e.title}`.trim()).join(', ')}. Insert its fragnet into the update first (Forensics · TIA, Insert into an update), then ask again.`);
  lines.push(`- ${r.note}`, `- For the prospective figure beside it, ask the TIA (MIP 3.6 / 3.7): "what EoT do we get for ${r.removed[0].id}?"`, '- Read-only: the collapse runs on a copy; the open schedule is not changed.', '', src('Collapsed as-built (analysis/forensics/collapsed.js) on the open update and the delay event log', f));
  return lines.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-19 measured mile
export function mileText(m: Record<string, any>, file: string, f: Record<string, any>, rateNote: string): string {
  const imp = m.rows.filter((r: any) => r.impacted);
  return [`**Measured mile: ${file}** · sheet ${m.sheet} · columns ${m.cols.period} (period), ${m.cols.qty} (quantity), ${m.cols.hours} (hours)${m.cols.flag ? `, ${m.cols.flag} (impacted)` : ''}.`,
    `- **Unimpacted reference** (${m.basis === 'flag' ? `the ${m.cols.flag} column` : 'the periods you named'}): ${list(m.ref.periods, 8)}: ${m.ref.qty} ${m.unit} in ${m.ref.hours} h = **${m.ref.rate} per hour**.`, '',
    ...table(['Period', 'Quantity', 'Hours', 'Per hour', 'Impacted', 'Lost hours'], m.rows.map((r: any) => [r.period, r.qty, r.hours, r.rate, r.impacted ? 'yes' : 'no', r.impacted ? r.lostH : '—'])), '',
    `- **Lost hours** over ${plural(imp.length, 'impacted period')}: **${m.lostH} h** (hours worked minus the hours the quantity takes at the reference rate; a period at or above the reference loses nothing).`,
    m.cost != null ? `- **Cost:** ${m.lostH} h x ${rateNote} = **${m.cost.toLocaleString('en-GB')}**.` : '- **Cost:** no labour rate is given; say the rate ("at 45 per hour") to price the lost hours.',
    '- Assumptions: the reference periods did the same kind of work under normal conditions; the loss is not linked to an event until you name it (the event log gives the dates).',
    '', `Source: ${file} (sheet ${m.sheet}, rows read as they are), measured mile (analysis/forensics/measuredMile.js) · ${f.rev} · data date ${f.dataDate}.`].join('\n');
}
export function mileNeeds(r: Record<string, any> | null | undefined, file: string): string {
  if (r && r.reason === 'no-reference') return `**${file}** holds periods, quantities and hours (${r.cols.period}, ${r.cols.qty}, ${r.cols.hours}) but nothing says which periods were unimpacted. Name them, for example "measured mile with reference periods ${r.periods[0]} to ${r.periods[Math.min(3, r.periods.length - 1)]}", or add an Impacted column (yes / no) and attach it again.`;
  if (r && r.reason === 'no-impacted') return `Every period of **${file}** is marked unimpacted, so there is no loss to measure. Mark the disrupted periods (Impacted = yes) or name the reference periods.`;
  return 'A measured mile needs a sheet with one row per period: the period (week or month), the quantity installed and the hours worked, plus which periods were impacted (a yes / no column, or say the reference periods). Attach it with the question; the labour rate prices the lost hours ("at 45 per hour").';
}

// ------------------------------------------------------------------ CLAIMS-12 recovery
/** x: { target: { iso, why }, finish, needWd, cuts: [{ id, name, before, after, days, cost? }], gainedWd, residualWd, cap, by: 'crash' | 'cpm', cost } */
export function recoveryText(x: Record<string, any>, f: Record<string, any>, dmy: (iso: string) => string): string {
  const lines = [`**Recovery schedule to ${x.target.why}** · target finish ${dmy(x.target.iso)}, forecast ${dmy(x.finish)}: ${x.needWd > 0 ? `${x.needWd} working days to recover` : 'already on or before the target'}.`];
  if (x.needWd <= 0) { lines.push('', 'Nothing to recover, so nothing is proposed.', '', src('CPM of the open schedule', f)); return lines.join('\n'); }
  if (!x.cuts.length) lines.push(`- No open critical activity can be shortened within the limit (${x.by === 'crash' ? 'the crash limits of Time–Cost' : `up to ${Math.round(x.cap * 100)}% of its duration, at least 1 working day kept`}).`);
  else {
    lines.push(`- ${x.by === 'crash' ? 'Crash to least cost with the Time–Cost slopes and limits, cheapest day first' : `Shortest-first cuts of open critical work, each capped at ${Math.round(x.cap * 100)}% of its duration (overtime or an extra crew; set your own cap with "up to 30%")`}:`, '',
      ...table(['Activity', 'Duration (wd)', 'Shortened by', ...(x.by === 'crash' ? ['Cost', 'Cost per day'] : [])],
        x.cuts.map((c: any) => [`${c.id} ${c.name}`, `${c.before} → ${c.after}`, c.days, ...(x.by === 'crash' ? [c.cost, c.days ? Math.round((c.cost / c.days) * 100) / 100 : '—'] : [])])), '',
      `- Recovered **${x.gainedWd} working days**${x.residualWd > 0 ? `; ${x.residualWd} still short of the target: the critical path has no more cut within the limit (raise the cap, resequence, or accept the residual)` : ': the target is met'}.${x.by === 'crash' ? ` Crash cost ${x.cost}.` : ' No cost: no crash slopes are set in Time–Cost, so the price of each day is not known.'}`);
    if (x.by !== 'crash') lines.push('- Check each cut against the crews and the method before you submit it: the rules know the logic and durations, not the site.');
    lines.push('', 'Accept saves these cuts as a **recovery scenario** (a copy; the open schedule is not changed). Compare it in Scenarios and save it as a version there when it is agreed.');
  }
  lines.push('', src(x.by === 'crash' ? 'Crash to least cost (analysis/timecost crashLeastCost) with the Time–Cost slopes' : 'CPM of the open schedule, cuts re-solved one at a time', f));
  return lines.join('\n');
}

// ------------------------------------------------------------------ CLAIMS-17 what-if for anticipated events
/** rows: [{ name, finish, deltaWd, path: [ids], via?: [delayed ids on that path], edits: [text] }] (row 0 = the open schedule); notes: [text]; events: how many rows are single events */
export function whatIfText(rows: ReadonlyArray<Record<string, any>>, notes: readonly string[], f: Record<string, any>, dmy: (iso: string) => string, events = rows.length - 1): string {
  return [`**What-if: ${plural(events, 'anticipated event')} compared side by side${rows.length - 1 > events ? ', and together' : ''}** (on copies; the open schedule is not changed).`, '',
    ...table(['Case', 'Finish', 'vs now (wd)', 'Driving path to the finish', 'Change made'], rows.map((r, i) => [r.name, dmy(r.finish), i ? sg(r.deltaWd) : '—', r.path.length ? chain(r.path) + (r.via && r.via.length ? ` (through ${r.via.join(', ')})` : '') : '—', r.edits.length ? r.edits.join('; ') : '—'])), '',
    ...notes.map((n) => '- ' + n),
    '- Each event delays the start of the activities it names (the first of each chain), through the agent\'s own edit rules; units as the rules read them.',
    'Accept saves each case as a scenario (Scenarios, compare and export there). Nothing touches the live plan.',
    '', src('CPM of the open schedule and of each what-if copy', f)].join('\n');
}
