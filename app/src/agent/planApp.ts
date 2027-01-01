// WF-T17 app glue of the planning turns (agent/planChat.js holds the routes, readers and texts). agent/answersApp.js answerTurn hands the
// PLAN_KEYS routes to planReply; agent/contextAnswer.js contextChatTurn hands attached files to planDocTurn first (a PDF Gantt, a scope / ITB
// PDF, a BoQ, a coding dictionary, a holiday list). Every number comes from the app's own calculation (the Validation checks dcma.js runHealth,
// the cleanse rules, the CPM of the open schedule, the builder's checkSpec); nothing here edits the open schedule: each change is a proposal
// that only the planner's Accept applies (agentDecide; a calendar or codes fix through answersApp.js actionDecide 'plan_fix' and app.wsCommit),
// and a new schedule opens as a new project only on Accept or Import.
//
// Contract
//   planReply(app, key, msg, f) -> Promise<reply | null>     f = answersApp.js factsOf(app)
//   planDocTurn(app, msg, refs) -> Promise<{ tool, reply } | null>   null when no attached file is a planning input for this message
//   openTemplate(app, action) -> Promise<string>             the Accept of a template preview (answersApp.js actionDecide 'open_template')
// Refusals: a route with nothing to read answers why (no code types, no matching template, no rows in the PDF text); nothing throws.
import { cpmWithHostEngine } from './scheduleApi.ts';
import * as Agent from './agent.ts';
import { runHealth, dcmaSummary, dcmaHealthScore, schemeLabel } from './dcma.js';
import { proposeCleanse, applyProposals } from '../analysis/quality/cleanse.ts';
import { sourceLine } from './answers.ts';
import { calendarPlan, calendarAsk, pathReview, pathReviewText, uncoded, codeMatch, boqRows, boqPlan, templateAsk, templateName, crewAsk, newschedWording, PLAN_ROUTES } from './planChat.ts';
import { listAsk } from '../io/activityList.ts';
import { usage } from '../analysis/gen/levelRange.ts';
import { isoOf } from '../workspace/logic/projectProps.ts';
import { finishDayOf } from '../util/finishDay.js';
import { dmy } from '../analysis/forensics/rev.ts';
import { bestEffort } from '../util/safe.ts';

interface CleanseGroup {
  label: string;
  say: string;
  rules: string[];
  note: string;
}

const reply = (text: string, extra: Record<string, any> = {}): any => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const src = (label: string, f: any) => ({ kind: 'source', label: `${label} · ${f.rev} · DD ${f.dataDate}` });
const group = (label: string, ids: string[]) => (ids.length ? [{ label, count: ids.length, ids }] : []);
const plural = (n: number, one: string, many: string = one + 's'): string => `${n} ${n === 1 ? one : many}`;
const cpmOf = (app: any) => (app.cpmForView ? app.cpmForView() : app.baseline);
const solver = (app: any) => (x: any) => app.schedule().cpm(x);
const finishOf = (_app: any, f: any, sched: any): string => dmy(isoOf(finishDayOf(sched.makespan), f.startDate));

// ------------------------------------------------------------------ cleanse groups (PLAN-02, PLAN-12): the "Fix open ends" Accept path
const GROUPS: CleanseGroup[] = [
  { label: 'Open ends and leads', say: 'Fix open ends', rules: ['open', 'leads'], note: 'Accept links each open end to the first candidate listed; pick another one in Assurance · Cleanse' },
  { label: 'Lags', say: 'Fix lags', rules: ['lags'], note: 'each lag becomes an explicit Wait activity of the same working days, so no date moves' },
  { label: 'Hard constraints', say: 'Fix hard constraints', rules: ['hard'], note: 'Must start on / Must finish on become Start / Finish no earlier than; contract milestones keep theirs' },
];
const propsOf = (p: any, cpm: any, f: any, g: CleanseGroup): any[] => proposeCleanse(p, cpm, { startDate: f.startDate, rules: new Set(g.rules), lagWd: 0 } as any).props;
function cleanseProposal(app: any, p: any, props: any[], title: string) {
  const np = applyProposals(p, props).project;
  const edits = props.map(x => { const id = x.title.split(' ')[0]; return { raw: true, activityId: id, activityName: x.title.startsWith(id) ? x.title.slice(id.length).trim() : x.title, field: x.tag, before: '—', after: x.detail }; });
  const ids = [...new Set(edits.map(e => e.activityId))];
  const { project: _drop, ...prop } = app.schedule().propose({ id: 'cl' + Date.now(), status: 'pending', summary: title, kind: 'cleanse', edits, fix: { kind: 'cleanse', props }, project: np, chips: [], matches: group(title.toLowerCase(), ids), scenarioName: title, editCount: edits.length });
  return prop;
}
const fixLines = (props: any[]): string => props.slice(0, 10).map(x => `- ${x.title}: ${x.detail}`).join('\n') + (props.length > 10 ? `\n- … ${props.length - 10} more` : '');

// a planning fix (calendar, codes): an action proposal; Accept (answersApp.js actionDecide 'plan_fix') commits planChat.applyPlanOp through
// app.wsCommit, the one commit path (re-solve with the new calendar, one undo step)
const planProposal = (summary: string, edits: any[], fix: any, ids: string[]) => ({ id: 'pl' + Date.now(), status: 'pending', summary, action: { kind: 'plan_fix', fix }, editCount: edits.length, matches: group(summary.toLowerCase(), ids), edits });

const HANDLERS: Record<string, (app: any, msg: string, f: any) => any> = {
  // PLAN-02: the 14 checks as the compliance table, the fixes grouped, the first group as a proposal
  subqa(app, msg, f) {
    if (/\bfix\s+the\s+open\s+ends\b/i.test(msg)) return openEndsReply(app, f);
    const p = f.p, cpm = cpmOf(app), scheme = app.activeScheme ? app.activeScheme() : undefined, findings = runHealth(p, cpm, scheme, app.healthOpts ? app.healthOpts() : undefined), c = dcmaSummary(findings);
    const rows = findings.map((x: any) => `| ${x.title} | ${x.text} | ${x.status.toUpperCase()} |`);
    const groups = GROUPS.map(g => ({ ...g, props: propsOf(p, cpm, f, g) })), first = groups.find(g => g.props.length);
    const fixable = /missing logic|leads|lags|hard constraints/i, other = findings.filter((x: any) => x.status === 'fail' && !fixable.test(x.title));
    // NULLG-01: an unscored set renders "not scored", never a raw "score null/100".
    const subScore = dcmaHealthScore(findings);
    const text = [`**Pre-submission check** (${schemeLabel(scheme)}${subScore == null ? ', not scored' : `, score ${subScore}/100`}): ${c.pass} pass · ${c.warn} warn · ${c.fail} fail.`, '',
      '| Check | Result | Status |', '|---|---|---|', ...rows, '',
      '**Fixes, one proposal per group** (Accept each, then ask again to re-run the checks):',
      ...groups.map(g => `- ${g.label}: ${g.props.length ? `${plural(g.props.length, 'fix', 'fixes')}; say "${g.say}" (${g.note})` : 'nothing to fix'}${g === first ? ' · **the proposal below**' : ''}.`),
      ...(other.length ? [`- Not fixed from the chat: ${other.map((x: any) => x.title).join(', ')}; the Validation tab lists the activities.`] : []),
      '', sourceLine('Validation checks (dcma.js runHealth) and the cleanse rules (analysis/quality/cleanse.js) on the open schedule', f)].join('\n');
    const ids: string[] = [...new Set<string>(findings.filter((x: any) => x.status === 'fail').flatMap((x: any) => x.ids || []))].slice(0, 12);
    return reply(first ? text + '\n\n' + first.say + ':\n' + fixLines(first.props) : text, { matches: group('Failing checks', ids), refs: [screen('Validation · DCMA', ['valid']), src('Validation + Cleanse', f)], ...(first ? { proposal: cleanseProposal(app, p, first.props, first.say) } : {}) });
  },
  fixlags(app, _msg, f) { return groupReply(app, f, GROUPS[1]); },
  fixhard(app, _msg, f) { return groupReply(app, f, GROUPS[2]); },
  // PLAN-12: walk the driving path, question what a reviewer would; the lags and hard constraints on it as one proposal
  cpreview(app, _msg, f) {
    const p = f.p, cpm = cpmOf(app), r = pathReview(p, cpm), sched = app.curSchedule();
    const props = [GROUPS[1], GROUPS[2]].flatMap(g => propsOf(p, cpm, f, g)).filter(x => r.fixIds.has(x.change.to || x.change.id));
    const text = pathReviewText(r, { span: app.span(sched), unit: app.unit(), finish: finishOf(app, f, sched) }) + (props.length ? `\n**Proposal below:** ${plural(props.length, 'fix', 'fixes')} on the path (lags to Wait activities, hard constraints to soft):\n${fixLines(props)}\n` : '\n') +
      'Ask "why is <activity> late" or "show the driving path" for one activity; the Logic review window (F191) shows soft and hard logic on the Gantt.\n\n' + sourceLine('CPM of the open schedule (critical = total float 0, not complete)', f);
    return reply(text, { matches: group('Driving path', r.path.slice(0, 30)), opens: [{ feature: 'F191' }], refs: [src('CPM · driving path', f)], ...(props.length ? { proposal: cleanseProposal(app, p, props, 'Fix the driving-path findings') } : {}) });
  },
  // PLAN-10: work week and holidays from the words
  calendar(app, msg, f) {
    if (/\bconvert\b/i.test(msg) && /\bdurations?\b/i.test(msg)) {
      const p = f.p, id = p.defaultCal, c = (p.calendars || {})[id], n = (p.activities || []).filter((a: any) => a && a.dur > 0).length;
      return reply(`**Durations** on calendar **${(c && c.name) || id || 'default'}**: ${n} activities keep their duration in working days. Converting them to a new calendar moves the dates; the duration numbers stay. Nothing was converted.\n\n` + sourceLine('Calendar of the open schedule', f));
    }
    return calendarReply(app, f, msg, []);
  },
  // PLAN-11: which activities carry no value for a code type
  uncoded(app, msg, f) {
    const t = /\b(?:no|without|missing|lack(?:s|ing)?)\s+(?:an?\s+)?([a-z][\w-]*)\s+(?:activity\s+)?codes?\b/i.exec(msg), ask = t && !/^(?:activity|any|still)$/i.test(t[1]) ? t[1] : null;
    const u = uncoded(f.p, ask);
    if (!u.types.length) return reply(`**Uncoded** This schedule carries no activity codes (P6 activity codes come in with an XER import and are kept per activity), so all ${u.total} work activities are uncoded${ask ? ' for ' + ask : ''}. Attach your coding dictionary (a sheet with the code and its description) and say "code the schedule to this": Skedy proposes a code per activity for you to Accept.\n\n` + sourceLine('Activity codes of the open schedule', f), { refs: [src('Activity codes', f)] });
    if (ask && !u.types.some(x => x === u.type)) return reply(`**Uncoded** No code type called "${ask}" in this schedule. Its code types: ${u.types.join(', ')}.\n\n` + sourceLine('Activity codes of the open schedule', f));
    return reply(`**Uncoded** ${plural(u.ids.length, 'work activity', 'work activities')} of ${u.total} ${u.ids.length === 1 ? 'has' : 'have'} no ${u.type ? '**' + u.type + '** code' : 'activity code at all'}${u.ids.length ? ': ' + u.ids.slice(0, 20).join(', ') + (u.ids.length > 20 ? ` and ${u.ids.length - 20} more` : '') : ''}.${u.type ? '' : ' Code types: ' + u.types.join(', ') + '.'}\n\n` + sourceLine('Activity codes of the open schedule (as imported from P6, or set in the chat)', f), { matches: group('Uncoded', u.ids.slice(0, 50)), refs: [src('Activity codes', f)] });
  },
  // PLAN-13: crews from plain words, through the rule parser (set_resource) and Accept
  resload(app, msg, f) {
    if (/\bhistogram\b/i.test(msg)) return histogramReply(app, f);
    if (/\bfinish\b/i.test(msg) && /\blevell/i.test(msg)) return levelFinishReply(app, f);
    const p = f.p, words = crewAsk(msg);
    if (words) {
      const r = Agent.resolveEditIntent(p, words, null, null, { startDate: f.startDate });
      if (r.kind !== 'unknown' && r.ok) return reply(`${r.summary}\n\nRead as: "${words}".`, { chips: r.chips, matches: r.matches, proposal: app.schedule().propose(r.proposal) });
      if (r.kind !== 'unknown') return reply(`I need a clearer scope. ${(r.warnings || []).join(' ')} Read as: "${words}".`, { warn: true });
      const w = words.replace(/^Assign \d+ /, '').replace(/ to .*$/, ''), stem = w.toLowerCase().replace(/s$/, '');
      if ((p.resources || []).some((x: any) => [x.id, x.name].some(n => String(n || '').toLowerCase().replace(/s$/, '') === stem))) return reply(`I could not read "${words}" as an edit of this schedule. Name the activities with # ("load 4 ${w} on #A7").`, { warn: true });
      return reply(`No resource of this schedule matches "${w}". Its resources: ${(p.resources || []).map((x: any) => `${x.id} ${x.name}`).join(', ') || 'none'}. Add it in Resources (F17) first, or name one of these ("load 4 laborers on all Piling activities").`, { warn: true, opens: [{ feature: 'F17' }] });
    }
    return null; // not a crew sentence: the resource peaks and the histogram are the control answers' (agent/controlAnswers.js)
  },
  // PLAN-06 / PLAN-07: a template named by the sentence -> preview, Accept opens it as a new project
  async template(app, msg, f) { return templateReply(app, msg, f, true); },
  async newsched(app, msg, f) { const k = newschedWording(msg); if (k && k !== 'office') return wordingReply(app, msg, f, k); return templateReply(app, msg, f, false); },
  // T-GEN-01: SchedGen (schedgen/): a realistic generated project opens as a new project on Accept; "make this schedule realistic" proposes the missing fields
  async schedgen(app, msg) {
    const [{ schedgenIntent }, SG] = await Promise.all([import('../schedgen/intent.ts'), import('../schedgen/index.ts')]), it: any = schedgenIntent(msg), library = await SG.loadLibrary();
    if (it.kind === 'enrich') {
      const p = app.project;
      if (!p || !(p.activities || []).length) return reply('Open a schedule first: I propose what it is missing (work types, quantities, crews, costs, three-point ranges, user fields, formulas, filters and scripts).', { warn: true });
      const pr: any = SG.enrich(p, { library } as any), take = pr.rows.filter((r: any) => r.apply), lines = take.slice(0, 8).map((r: any) => `- ${r.id} ${r.name}: ${r.field} -> ${typeof r.after === 'object' ? JSON.stringify(r.after) : r.after} (${r.reason})`);
      const links = pr.rows.filter((r: any) => r.field === 'link');
      return reply([`**Make this schedule realistic** (${pr.industry}): ${pr.summary}.`, ...lines, take.length > 8 ? `- and ${take.length - 8} more` : '', links.length ? `- Missing logic is only flagged: ${links.slice(0, 5).map((r: any) => r.id).join(', ')}${links.length > 5 ? ' …' : ''} (add the links you agree with in the network).` : '',
        '', 'Nothing you entered is overwritten: a crew lands only on an activity with none. Accept applies it as one step (Undo takes it back); Reject leaves everything as it is.', '', 'Source: SchedGen pattern library (' + library.sources.length + ' corpus projects).'].filter(x => x !== '').join('\n'),
      { proposal: planProposal('Make the schedule realistic', take.map((r: any) => ({ raw: true, activityId: r.id, activityName: r.name, field: r.field, before: '—', after: typeof r.after === 'object' ? JSON.stringify(r.after).slice(0, 60) : String(r.after) })), { op: 'plan:schedgen', proposal: { rows: pr.rows, resources: pr.resources, ext: pr.ext } }, take.map((r: any) => r.id)) });
    }
    const g: any = SG.generate(it.spec, { library, iterations: 200 } as any);
    if (!g.project) return reply('I could not generate it: ' + g.problems.join('; ') + '. Nothing was created.', { warn: true });
    const s = g.spec, R = g.realism, fin = (d: number) => dmy(isoOf(finishDayOf(d), s.start)), cpm = app.E ? cpmWithHostEngine(app.E, g.project) : null;
    const action = { kind: 'open_template', name: s.name, schedgen: { ...it.spec, size: s.size } };
    return reply([`**${s.name}**, generated by SchedGen (${s.detail} detail, seed ${s.seed}, read from your words: ${it.quote}).`,
      `- ${plural(g.project.activities.length, 'activity', 'activities')}, ${plural(g.project.resources.length, 'resource')}, ${Object.keys(g.project.ext.SG.materials).length} materials, cost centres ${Object.keys(g.project.ext.SG.costCentres).join(', ')}; calendar ${g.project.calendars.SG1.name}.`,
      `- Start ${dmy(s.start)} · finish **${cpm ? fin(cpm.makespan) : '—'}**${g.risk ? ` · P50 ${fin(g.risk.pct[50])} · P80 ${fin(g.risk.pct[80])}` : ''}.`,
      `- ${g.versions.length} progress versions with actuals, optimistic / expected / pessimistic siblings, ${g.project.ext.F49.fields.length} user fields, ${g.project.ext.F108.rows.length} formulas, ${g.project.ext.F24.saved.length} filters, ${g.project.ext.F71.scripts.length} scripts.`,
      `- Realism ${R.score} / 100 against ${library.sources.length} corpus projects; DCMA 14 health ${R.dcma.score}.`,
      '', 'Nothing is created yet. Accept opens it as a new project (Undo removes it); Reject leaves everything as it is.'].join('\n'),
    { proposal: { id: 'sg' + Date.now(), status: 'pending', summary: 'Open ' + s.name + ' as a new project', action, editCount: 1, matches: [], edits: [{ raw: true, activityId: '—', activityName: s.name, field: 'new project', before: '—', after: `${g.project.activities.length} activities, finish ${cpm ? fin(cpm.makespan) : '—'}` }] } });
  },
};

function openEndsReply(app: any, f: any) {
  const p = f.p, g = GROUPS[0], props = propsOf(p, cpmOf(app), f, g);
  const head = '**Open ends**';
  if (!props.length) return reply(`${head}\n\nNo open ends to fix on the open schedule.\n\n` + sourceLine('Cleanse rules (analysis/quality/cleanse.js)', f));
  return reply(`${head}\n\n${g.say}: ${plural(props.length, 'fix', 'fixes')}. Accept the proposal; nothing changes until you Accept.\n${fixLines(props)}\n\n` + sourceLine('Cleanse rules (analysis/quality/cleanse.js)', f), { refs: [screen('Assurance · Cleanse', ['assurance', 'cleanse']), src('Cleanse', f)], proposal: cleanseProposal(app, p, props, g.say) });
}
function histogramReply(app: any, f: any) {
  const p = f.p, cpm = cpmOf(app), end = Math.max(0, (cpm && cpm.makespan) || 0), rows = (p.resources || []).map((r: any) => { let peak = 0; for (let t = 0; t < end; t++) peak = Math.max(peak, usage(p, cpm, r.id, t)); return `- ${r.name || r.id}: peak ${peak}` + (r.cap != null ? ` (cap ${r.cap})` : ''); });
  const fin = finishOf(app, f, app.curSchedule());
  return reply([`**Resource histogram** (CPM, not levelled)`, rows.length ? rows.join('\n') : '- No resource is loaded (peak 0).', `- Levelled finish: not run. CPM finish ${fin}. A question does not level the schedule.`, '', sourceLine('Resource assignments and the CPM of the open schedule', f)].join('\n'));
}
function levelFinishReply(app: any, f: any) {
  const fin = finishOf(app, f, app.curSchedule());
  return reply(`**Finish** ${fin}. The finish has not moved: levelling was not run. The levelled finish stays the CPM finish until a level is accepted.\n\n` + sourceLine('CPM of the open schedule', f));
}
function wordingReply(_app: any, msg: string, f: any, k: string) {
  if (k === 'rows') return reply(`**Rows**\n\nNo activity list is attached, so no row was refused. Refused rows: none.\n\n` + sourceLine('No activity-list file on this turn', f));
  if (k === 'list') { const a = listAsk(msg, f.startDate); return reply([`**Activity list**`, 'A schedule is built from an Excel activity list by column mapping: Activity ID, Activity Name, Duration, Predecessors.', a && a.start ? `- Start read from your words: ${dmy(a.start)}.` : '- No start date in the words.', '- No file is attached, so no activities were created and no row was refused.', '', sourceLine('Activity-list column mapping (io/activityList.js); no file on this turn', f)].join('\n')); }
  if (k === 'basis') return reply(`**Basis**\n\nNo BoQ is attached, so there is no quantity and no productivity norm on any activity, and no basis to show.\n\n` + sourceLine('No BoQ file on this turn', f));
  if (k === 'boq') return reply([`**Durations from the BoQ**`, 'Duration = quantity ÷ (productivity norm per day × crews), in whole working days.', '- No BoQ file is attached, so no duration was changed.', '- The sheet needs quantity, unit and the norm (cubic metres per day when that is the unit).', '', sourceLine('BoQ duration rule; no file on this turn', f)].join('\n'));
  return reply(`**Commissioning phase**\n\nThe level 2 office programme already ends with a commissioning activity (Testing and commissioning, then Handover). It is not written onto the open schedule until you Accept that programme. This question does not add another activity.\n\n` + sourceLine('Multi-storey building template', f));
}
function groupReply(app: any, f: any, g: CleanseGroup) {
  const p = f.p, props = propsOf(p, cpmOf(app), f, g);
  if (!props.length) return reply(`No ${g.label.toLowerCase()} to fix on the open schedule.\n\n` + sourceLine('Cleanse rules (analysis/quality/cleanse.js)', f));
  return reply(`${g.say}: ${plural(props.length, 'fix', 'fixes')} (${g.note}):\n${fixLines(props)}\n\nNothing changes until you Accept; Undo takes it back. Ask "make this schedule DCMA-clean" afterwards to re-run the checks.\n\n` + sourceLine('Cleanse rules (analysis/quality/cleanse.js)', f), { refs: [screen('Assurance · Cleanse', ['assurance', 'cleanse']), src('Cleanse', f)], proposal: cleanseProposal(app, p, props, g.say) });
}

function calendarReply(app: any, f: any, msg: string, lines: Array<{ text: string; src: string }>) {
  const c = calendarPlan(f.p, { startDate: f.startDate, msg, lines, solve: solver(app) });
  const tail = '\n\n' + sourceLine('Calendar of the open schedule and its CPM before / after', f);
  if (!c.fix) return reply(c.text + tail, { opens: [{ feature: 'F03' }] });
  return reply(c.text + tail, { matches: group('Moves', (c.ids || []).slice(0, 30)), refs: [src('Calendars', f)], proposal: planProposal('Change calendar ' + c.fix.cal, c.edits || [], c.fix, c.ids || []) });
}

async function templateReply(app: any, msg: string, _f: any, named: boolean) {
  const [{ listTemplates, buildTemplate }, NS] = await Promise.all([import('../workspace/logic/templateLib.ts'), import('../analysis/newschedule/intent.ts')]);
  let store: any = null; try { store = globalThis.localStorage || null; } catch (e) { bestEffort('chat: template library (browser storage)')(e); }
  const all = store ? listTemplates(store) : listTemplates({ getItem: () => null });
  const w = NS.newScheduleIntent(msg);
  const openWizard = !named && w?.wizard && app.wsOpen;
  const t = openWizard ? null : templateAsk(msg, all), today = new Date().toISOString().slice(0, 10);
  if (t) {
    const res = buildTemplate(app.E, t.template, t.params, t.start ? { start: t.start } : {}, today), name = templateName(t.template, t.params), p: any = res.project;
    const action = { kind: 'open_template', name: t.template.name, params: t.params, start: res.startDate };
    const head = `**${name}** from the template "${t.template.name}"${t.why.length ? ' (read from your words: ' + t.why.join(', ') + ')' : ''}${t.start ? '' : '; no start date given, so it starts today (say "starting 5 January 2027" to move it)'}.`;
    if (res.problems.length) return reply(`${head}\n\nThe template does not build cleanly: ${res.problems.slice(0, 5).map((x: any) => x.kind + ' ' + x.id).join(', ')}. Nothing was created.`, { warn: true });
    const links = p.activities.reduce((n: number, a: any) => n + a.preds.length, 0);
    return reply([head, `- ${plural(p.activities.length, 'activity', 'activities')}, ${plural(links, 'link')}, ${plural(p.resources.length, 'resource')}, calendar ${p.calendars[p.defaultCal].name}.`,
      `- Parameters: ${Object.entries(t.params).map(([k, v]) => k + ' ' + v).join(', ')}.`, `- Start ${dmy(res.startDate)} · finish **${dmy(res.finish)}** (engine CPM, checked: no open ends, no loops).`,
      '', 'Nothing is created yet. Accept opens it as a new project (Undo removes it); Reject leaves everything as it is.', '', `Source: template library (built-in and this browser's own), engine CPM of the preview.`].join('\n'),
    { proposal: { id: 'tp' + Date.now(), status: 'pending', summary: 'Open ' + name + ' as a new project', action, editCount: 1, matches: [], edits: [{ raw: true, activityId: '—', activityName: name, field: 'new project', before: '—', after: `${p.activities.length} activities, finish ${dmy(res.finish)}` }] } });
  }
  if (!named && w && app.wsOpen) { app.wsOpen('F190', { prefill: w }); return NS.prefillReply(w); } // NS-09: the wizard prefilled from the sentence
  const own = all.slice(2), built = all.slice(0, 2);
  const asks = /^\s*(?:which|what|list|show)\b|\bavailable\b/i.test(msg);
  return reply([asks ? '**Templates you can start from:**' : `No template matches "${msg.trim().slice(0, 80)}".`, `- Built in: ${built.map((x: any) => x.name.replace(/\{(\w+)\}/g, '<$1>')).join('; ')}.`,
    `- Your own (kept in this browser only, not shared with the team): ${own.length ? own.map((x: any) => x.name).join('; ') : 'none saved'}.`,
    '- A team template library on the server is not built yet; a P6 template opens as a project (import it, then save it as a version).',
    'Say "new schedule for a <type> starting <date>" to open the New schedule wizard with the industry packs, or name a template above ("start the multi-storey building template for 8 floors, start 1 April 2027").'].join('\n'), { refs: [screen('Plan · New schedule', ['home'])] });
}

export async function openTemplate(app: any, a: any): Promise<string> {
  if (a.schedgen) { // T-GEN-01: the same spec regenerates the same project (deterministic)
    const SG = await import('../schedgen/index.ts'), g: any = SG.generate(a.schedgen, { library: await SG.loadLibrary(), mc: false } as any);
    if (!g.project) return 'The generated schedule does not build any more. Nothing was created.';
    await app.builderOpen({ project: g.project, problems: [], startDate: g.spec.start }, 'new');
    return `Opened **${g.project.name}** as a new project. Undo removes it.`;
  }
  const { listTemplates, buildTemplate } = await import('../workspace/logic/templateLib.ts');
  let store: any = null; try { store = globalThis.localStorage || null; } catch (e) { bestEffort('chat: template library (browser storage)')(e); }
  const t = (store ? listTemplates(store) : listTemplates({ getItem: () => null })).find((x: any) => x.name === a.name);
  if (!t) return 'The template is no longer in the library. Nothing was created.';
  const res = buildTemplate(app.E, t, a.params, { start: a.start }, new Date().toISOString().slice(0, 10));
  if (res.problems.length) return 'The template does not build cleanly any more. Nothing was created.';
  await app.builderOpen({ project: res.project, problems: [], startDate: res.startDate }, 'new');
  return `Opened **${res.project.name}** as a new project. Undo removes it.`;
}

export function planReply(app: any, key: string, msg: string, f: any): any { return HANDLERS[key] ? HANDLERS[key](app, msg, f) : null; }

// ------------------------------------------------------------------ attached files
const PDF_SCHED = /\b(?:schedule|programme|program|gantt|activities|activity\s+(?:list|table)|rebuild|import|turn|convert|data|add\s+up)\b/i;
const ITB = /\btender\s+(?:programme|schedule|program)\b|\b(?:draft|build|make|create|prepare)\b[^?.!]{0,30}\b(?:schedule|programme)\b|\bschedule\s+from\s+(?:this|the)\s+(?:scope|itb|pdf|document|invitation)\b/i;
const BOQ = /\b(?:boq|bill\s+of\s+quantit\w*|quantit\w*|norms?|productivit\w*)\b/i, CODE = /\bcod(?:e|es|ing)\b[^?.!]{0,40}\b(?:schedule|activities|this|these|dictionary|structure)\b|\bcoding\s+dictionary\b/i;
export async function planDocTurn(app: any, msg: string, refs: any[]): Promise<{ tool: string; reply: any } | null> {
  const p = app.project, list = (refs || []).filter(r => r && r.name), docs = list.filter(r => r.kind === 'document'), tables = list.filter(r => r.kind === 'table');
  if (!list.length || !p) return null;
  const { factsOf } = await import('./answersApp.ts'), f = factsOf(app), calRoute = PLAN_ROUTES.find(r => r.key === 'calendar')!, calAsk = calRoute.test(msg) || (calendarAsk(msg) && /\bcalendar|holiday/i.test(msg));
  // PLAN-10: a holiday list (letter, PDF, sheet) with calendar words: each date keeps its line
  if (calAsk && (docs.length || tables.length)) {
    const lines = [...docs.flatMap(r => String(r.text || '').split(/\n|(?=\[page \d+\])/).map(t => ({ text: t, src: r.name }))), ...tables.flatMap(r => (r.sheets || []).flatMap((s: any) => s.rows.map((row: any[]) => ({ text: row.join(' '), src: r.name + ' · ' + s.name }))))];
    return { tool: 'propose', reply: calendarReply(app, f, msg, lines) };
  }
  const pdfs = docs.filter(r => /\.pdf$/i.test(r.name));
  if (pdfs.length && (PDF_SCHED.test(msg) || ITB.test(msg))) {
    const G = await import('../io/pdfGantt.ts'), withRows = pdfs.map(r => ({ r, g: G.ganttRows(r.text) })), gantt = withRows.find(x => x.g.rows.length >= 3);
    if (gantt && !/\btender|itb|invitation|scope\b/i.test(msg)) return { tool: 'read', reply: await pdfGanttReply(app, gantt.r, gantt.g, G) }; // PLAN-05
    if (ITB.test(msg)) return { tool: 'read', reply: await itbReply(app, pdfs[0]) }; // PLAN-09
    if (/\bgantt|print/i.test(msg)) return { tool: 'read', reply: reply(`I found no activity rows in the text of **${pdfs[0].name}** (a row reads "ID  Name  Duration  Start  Finish"). Only the PDF text layer is read: a scanned or image-only print has no text and needs OCR, which Solvarium does not have. Export the layout from P6 as .xer or Excel instead, or paste the rows into the chat.`, { warn: true }) };
  }
  const sheets = tables.flatMap(r => (r.sheets || []).map((s: any) => ({ ...s, file: r.name })));
  // PLAN-08: quantities x norms -> durations, each through the rule parser ("set the duration of #ID to N days")
  if (sheets.length && BOQ.test(msg) && /\bdurations?\b/i.test(msg)) { const b = boqRows(sheets); if (b) return { tool: 'propose', reply: boqReply(app, f, msg, b, sheets) }; }
  // PLAN-11: a coding dictionary -> a code per activity
  if (sheets.length && CODE.test(msg)) { const d = dictOf(sheets, msg); if (d) return { tool: 'propose', reply: codesReply(app, f, d) }; }
  return null;
}

async function pdfGanttReply(app: any, r: any, g: any, G: any) {
  const bad = g.rows.map((x: any) => ({ x, why: G.dateCheck(x) })).filter((y: any) => y.why), pages = [...new Set(g.rows.map((x: any) => x.page))];
  const name = r.name.replace(/\.pdf$/i, '') + ' (from PDF).csv';
  if (app.importFile) Promise.resolve(app.importFile(new File([G.ganttCsv(g.rows)], name, { type: 'text/csv' }), { preview: true })).catch(bestEffort('chat: PDF Gantt to the import check'));
  return reply([`I read **${plural(g.rows.length, 'activity row')}** from the text layer of **${r.name}** (page${pages.length > 1 ? 's' : ''} ${pages.join(', ')}): ${g.rows.slice(0, 6).map((x: any) => `${x.id} ${x.name} (p. ${x.page})`).join(', ')}${g.rows.length > 6 ? ' …' : ''}.`,
    bad.length ? `- **Dates that do not follow from the printed duration** (${bad.length}):\n${bad.slice(0, 10).map((y: any) => `  - ${y.x.id} ${y.x.name} (p. ${y.x.page}): ${y.why}`).join('\n')}` : '- Every printed start and finish fits its printed duration on a 5-, 6- or 7-day week.',
    '- A print carries no logic: each activity keeps its printed start as a start-no-earlier-than, so the dates match the print until you add the links.',
    `- Only the PDF text layer is read: a scanned page has no text and needs OCR, which Solvarium does not have${r.truncated ? '; the text was cut at the reading limit, so later pages are missing' : ''}.`,
    '', `Nothing is created yet. The import check in the composer shows it as **${name}**: **Import** creates it as a new project (read-only reference until you change it), **Cancel** leaves everything as it is.`].join('\n'), { refs: [{ kind: 'source', label: 'PDF text layer · ' + r.name }] });
}

async function itbReply(app: any, r: any) {
  const [{ pdfToAnswers }, { detectIndustry }] = await Promise.all([import('../analysis/newschedule/pdf.ts'), import('./industry/index.ts')]);
  const a: any = pdfToAnswers(r.text, { name: r.name });
  if (a.status === 'unreadable') return reply(`**${r.name}** has no text I can read (a scan needs OCR, which Solvarium does not have). Copy the scope text into the chat instead.`, { warn: true });
  const items = a.items || [], pack = detectIndustry(r.text), start = a.partial && a.partial.dates && a.partial.dates.start;
  if (app.wsOpen) app.wsOpen('F190', { prefill: { pack, start: start || null, km: null, quote: r.name }, drop: { ok: true, kind: 'PDF', name: r.name, source: 'pdf', rows: 0, project: null, partial: a.partial, cites: a.cites, unmapped: [], warnings: a.warnings || [], items } });
  const ph = (a.found && a.found.phases) || [], ex = (a.found && a.found.exclusions) || [];
  return reply([`I read **${r.name}** and opened **New schedule** with what it states${pack ? ' (industry pack ' + pack + ')' : ''}:`,
    ...(items.length ? items.slice(0, 10).map((x: any) => `- ${x.kind && x.kind !== x.key ? x.key + ' (' + x.kind + ')' : x.key}: ${typeof x.value === 'object' ? JSON.stringify(x.value) : /^\d{4}-\d{2}-\d{2}$/.test(x.value) ? dmy(x.value) : x.value} (page ${x.cite.page}: "${String(x.cite.quote).slice(0, 80)}")`) : ['- no date, resource or contract term in the text']),
    ...(ph.length ? [`- Phases named: ${ph.slice(0, 8).map((x: any) => x.value).join(', ')}.`] : []), ...(ex.length ? [`- Exclusions: ${ex.slice(0, 5).map((x: any) => String(x.value).replace(/^exclusions?:\s*/i, '').replace(/\.$/, '')).join('; ')}.`] : []),
    `${r.truncated ? '- The text was cut at the reading limit (a few pages of a long ITB): later pages are not read.\n' : ''}`,
    'The wizard shows them with their pages: **Use this file** fills them in, then answer only the gaps and Build; the result opens as a new project on Accept. Nothing is written before that. Rules read English text only; a scanned PDF needs OCR, which is not built.'].join('\n'), { opens: [{ feature: 'F190' }] });
}

function boqReply(app: any, f: any, msg: string, b: any, sheets: any[]) {
  const k = /\b(\d+)\s+(?:crews?|gangs?|teams?)\b/i.exec(msg), plan = boqPlan(f.p, b, { crews: k ? +k[1] : null }), edits: any[] = [], said: any[] = [];
  for (const r of plan.rows) {
    if (r.dur === r.before) continue;
    const words = `Set the duration of #${r.id} to ${r.dur} days`, e = Agent.resolveEditIntent(f.p, words, null, null, { startDate: f.startDate }); // the rule parser, as a typed edit
    if (e.ok && e.proposal) { edits.push(...e.proposal.edits); said.push(r); }
  }
  const head = `I read **${plural(b.rows.length, 'BoQ line')}** from ${sheets[0].file} (sheet ${b.sheet}). Duration = quantity ÷ (norm per day × crews), rounded up to whole working days:`;
  const rows = plan.rows.map(r => `- ${r.id} ${r.name}: ${r.qty} ${r.unit} ÷ (${r.norm}/day × ${r.crews}) = **${r.dur} d** (now ${r.before} d; ${r.line})`);
  const tail = [...(plan.noNorm.length ? [`- **No norm** (left as they are): ${plan.noNorm.map(r => `row ${r.row} ${r.ref || r.text} → ${r.id}`).join(', ')}.`] : []),
    ...(plan.unmatched.length ? [`- **No activity matched** (by id or name): ${plan.unmatched.slice(0, 8).map(r => `row ${r.row} ${r.ref || r.text}`).join(', ')}${plan.unmatched.length > 8 ? ' …' : ''}.`] : [])];
  const text = [head, ...rows, ...tail, '', edits.length ? 'Nothing changes until you Accept; the basis of each duration is the line above (copy it into the basis of schedule).' : 'Every matched duration already equals the quantity-driven one: nothing to change.', '', sourceLine('BoQ quantities and norms of the attached sheet, durations of the open schedule', f)].join('\n');
  if (!edits.length) return reply(text);
  const S = app.schedule(), ids = said.map(r => r.id);
  return reply(text, { matches: group('Quantity-driven durations', ids), proposal: S.propose({ id: 'bq' + Date.now(), status: 'pending', summary: `Set ${plural(edits.length, 'duration')} from the BoQ`, kind: 'set_duration', edits, chips: [], matches: group('Quantity-driven durations', ids), scenarioName: 'Durations from the BoQ', editCount: edits.length }) });
}

const CODE_COL = /^(?:code|value|code value|activity code|wbs code|discipline code|area code)$/, DESC_COL = /^(?:description|desc|name|title|meaning|code description|keywords?)$/;
function dictOf(sheets: any[], msg: string) {
  for (const s of sheets) {
    const g = s.rows || [];
    for (let i = 0; i < Math.min(g.length, 20); i++) {
      const h = (g[i] || []).map((x: any) => String(x || '').toLowerCase().trim()), c = h.findIndex((x: string) => CODE_COL.test(x) || /\bcode\b/.test(x)), d = h.findIndex((x: string, j: number) => j !== c && DESC_COL.test(x));
      if (c < 0 || d < 0) continue;
      const dict = g.slice(i + 1).map((r: any[]) => ({ value: String(r[c] || '').trim(), text: String(r[d] || '').trim() })).filter((x: any) => x.value && x.text);
      const t = /\b([a-z]+)\s+codes?\b/i.exec(msg), type = (t && !/^(?:the|this|activity|a)$/i.test(t[1]) ? t[1] : (/^(.+?)\s+code$/.exec(h[c]) || [])[1]) || s.name;
      if (dict.length) return { dict, type: type.charAt(0).toUpperCase() + type.slice(1), file: s.file, sheet: s.name };
    }
  }
  return null;
}
function codesReply(_app: any, f: any, d: { dict: Array<{ value: string; text: string }>; type: string; file: string; sheet: string }) {
  const m = codeMatch(f.p, d.dict, d.type), set = Object.fromEntries(m.rows.map(r => [r.id, r.value]));
  const text = [`I read **${plural(d.dict.length, 'code')}** of ${d.type} from ${d.file} (sheet ${d.sheet}) and matched them to the activity names:`,
    ...m.rows.slice(0, 15).map(r => `- ${r.id} ${r.name} → **${r.value}** (confidence ${r.conf}: ${r.why})`), ...(m.rows.length > 15 ? [`- … ${m.rows.length - 15} more`] : []),
    m.low.length ? `- **To review, not proposed** (${m.low.length}, low confidence): ${m.low.slice(0, 10).map(r => `${r.id} ${r.name}${r.value ? ' (' + r.value + '?)' : ''}`).join(', ')}${m.low.length > 10 ? ' …' : ''}.` : '- Every work activity matched with confidence 0.5 or more.',
    '', m.rows.length ? `Accept writes the ${d.type} code on ${plural(m.rows.length, 'activity', 'activities')} (kept with the activity codes, exported to P6); Undo takes it back. Ask "which activities have no ${d.type.toLowerCase()} code" afterwards.` : 'Nothing to propose.',
    '', sourceLine('Coding dictionary of the attached sheet, activity names of the open schedule', f)].join('\n');
  if (!m.rows.length) return reply(text);
  const fix = { op: 'plan:codes', type: d.type, set };
  const edits = m.rows.map(r => ({ raw: true, activityId: r.id, activityName: r.name, field: d.type + ' code', before: '—', after: r.value }));
  return reply(text, { matches: group('Coded', m.rows.map(r => r.id)), proposal: planProposal(`Code ${plural(m.rows.length, 'activity', 'activities')} (${d.type})`, edits, fix, m.rows.map(r => r.id)) });
}
