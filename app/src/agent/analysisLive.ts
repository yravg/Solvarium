// Live analysis answers of the chat agent (QSR-012, TIA-001, PRG-001): a Monte Carlo run, a fragnet impact and a progress preview on the OPEN
// project, through the same modules the analysis screens use. Loaded on demand by state/agentChat.js (`live`), so none of it is in the entry
// chunk. Everything above `live` is pure: it answers from the project and the request, writes nothing, and asks when the request does not say
// enough (AST-013: nothing is assumed). An answer is { text, meta?, ref?, ids?, state? } as analysisTools.js `answerCore` returns it.
import { simFacts } from '../analysis/reports/pack.js';
import { convergence } from '../analysis/risk/sensitivity.ts';
import { runFingerprint } from '../analysis/risk/fingerprint.ts';
import { impact, validateFragnet, nextEventId, floatPaths, overlayRows, MIP_TIA } from '../analysis/forensics/tia.js';
import { recoveryPlan, recoveryByOptimiser, recoveryAsync } from '../analysis/forensics/recovery.ts';
import { BIG as BIG_RECOVERY } from '../workspace/logic/offPage.js';
import { tfWd, dmy, sgn, addDaysIso, daysBetweenIso, milestoneIds } from '../analysis/forensics/rev.ts';
import { statusUpdate } from '../analysis/progress/status.ts';
import { parseProgressCsv } from '../analysis/progress/pulls.ts';
import { canEditNow, cannotEditReason } from '../workspace/logic/appOps.js';

export type RichPart = string | { b: string };

export interface LiveScreenRef {
  to: string[];
  label: string;
}

export interface AnalysisLiveAnswer {
  state?: string;
  text: RichPart[];
  meta?: string;
  ref?: LiveScreenRef;
  ids?: string[];
  visual?: Record<string, any>;
  report?: QsraReportSections;
  commit?: { label: string; project: Record<string, any> };
}

export interface QsraReportSections {
  changed: string[];
  impact: string[];
  assumptions: string[];
  actions: string[];
}

export interface ParsedProgressResult {
  rows: Array<Record<string, any>>;
  bad: string[];
  statusDay: number | null;
}

const esc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ask = (text: RichPart[], ref: LiveScreenRef): AnalysisLiveAnswer => ({ state: 'unavailable', text, ref });
const DATE = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/;
const isoOf = (m: RegExpExecArray): string => { const [d, mo, y] = m.slice(-3); return `${y.length === 2 ? '20' + y : y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`; }; // m: a DATE match
// The activity a text names: the first word that is an Activity ID (any case), else the one activity whose full name is in the text.
// after ('of|for'): only the word following one of these counts as an ID, so a numeric ID is never read out of another number of the sentence.
const actIn = (text: string, project: Record<string, any>, after?: string): Record<string, any> | null => {
  const lo = String(text).toLowerCase(), by = new Map<string, Record<string, any>>(project.activities.map((a: any) => [String(a.id).toLowerCase(), a]));
  const words = after ? [...lo.matchAll(new RegExp('\\b(?:' + after + ')\\s+([a-z0-9._-]+)', 'g'))].map((m) => m[1]) : lo.split(/[^a-z0-9._-]+/);
  const w = words.map((x) => x.replace(/[.-]+$/, '')).find((x) => by.has(x));
  if (w) return by.get(w)!;
  const n = project.activities.filter((a: any) => a.name && a.name.length > 3 && lo.includes(a.name.toLowerCase()));
  return n.length === 1 ? n[0] : null;
};

// ------------------------------------------------------------------ QSRA
const RISK_REF: LiveScreenRef = { to: ['risk', 'results'], label: 'Risk · Simulation results' };
/** What-if edits of the risk register a question asks for ("R-03 probability 40%", "without R-05"). The stored register is never changed.
 *  -> { register, changes: [text], unknown: [id named but not in the register] } */
export function registerEdit(q: string, register: ReadonlyArray<Record<string, any>>): { register: Array<Record<string, any>>; changes: string[]; unknown: string[] } {
  const changes: string[] = [], out = register.map((r) => {
    const id = esc(r.id);
    if (new RegExp('\\b(?:remove|close|without|drop)\\s+(?:risk\\s+)?' + id + '\\b', 'i').test(q)) { changes.push(`${r.id} removed`); return { ...r, status: 'closed' }; }
    const m = new RegExp('\\b' + id + '\\b[^.;]*?\\b(\\d{1,3})\\s*%', 'i').exec(q);
    if (m && +m[1] <= 100 && +m[1] !== r.prob) { changes.push(`${r.id} probability ${r.prob}% → ${+m[1]}%`); return { ...r, prob: +m[1] }; }
    return r;
  });
  const have = new Set(register.map((r) => String(r.id).toLowerCase()));
  return { register: out, changes, unknown: [...new Set((String(q).match(/\bR-\d+\b/gi) || []).filter((x) => !have.has(x.toLowerCase())))] };
}
/** P-date answer from a Monte Carlo run made in this turn. mk(register) -> the mc.js cfg; run({ project, cfg, opts }) -> the result (async).
 *  saved: the facts of the run the Risk screen holds. -> null when that saved run answers the question, else { sim, live } (live = the answer). */
const REPORT_PARTS: ReadonlyArray<readonly [string, keyof QsraReportSections]> = [['What changed', 'changed'], ['Impact on the decision', 'impact'], ['Assumptions to check', 'assumptions'], ['Follow-up actions', 'actions']];
/** QSR-013: the agent's report on one run, four lists of sentences { changed, impact, assumptions, actions }. Every figure is read from the run
 *  (sim = its facts, res), its configuration (cfg), the what-if (changes) and the earlier assessment (prev = the facts of the saved run, or null).
 *  contract: simFacts().contract of this run, or null. Days are days of the schedule grid, as the P-dates are. */
export function qsraReport({ sim, res, cfg, cv, changes = [], prev = null, project, contract = null }: {
  sim: Record<string, any>;
  res: Record<string, any>;
  cfg: Record<string, any>;
  cv: Record<string, any>;
  changes?: readonly string[];
  prev?: Record<string, any> | null;
  project: Record<string, any>;
  contract?: Record<string, any> | null;
}): QsraReportSections {
  const d = (n: number) => `${Math.abs(n)} d ${n < 0 ? 'earlier' : 'later'}`, pc = (x: number) => Math.round(x * 100);
  const gap = sim.raw[80] - res.det.EF[res.tracked[0]], move = prev && prev.raw ? sim.raw[80] - prev.raw[80] : null;
  const ranges = Object.keys(cfg.inputs || {}).length, fixed = project.activities.filter((a: any) => a.status !== 'Complete' && a.dur > 0 && !(cfg.inputs || {})[a.id]).length;
  const events: Array<Record<string, any>> = cfg.events || [], top = sim.crit.slice(0, 3).filter((c: any) => c[1] > 0), worst = events.slice().sort((a, b) => b.prob * b.ml - a.prob * a.ml)[0];
  return {
    changed: [
      changes.length ? `Risk register (what-if): ${changes.join(', ')}.` : prev ? 'No change to the risk register since the earlier assessment.' : 'This is the first assessment of this revision: there is no earlier run to compare with.',
      ...(move == null ? [] : [move ? `P80 moves from ${prev!.p80} to ${sim.p80}, ${d(move)}.` : `P80 stays the same: ${sim.p80}.`]),
    ],
    impact: [
      `P80 finish ${sim.p80}, ${gap ? d(gap) + ' than' : 'equal to'} the deterministic finish; P50 ${sim.p50}, P90 ${sim.p90}.`,
      contract && contract.pContract != null ? `Chance of meeting the contract date ${dmy(contract.contract)}: ${pc(contract.pContract)} %.` : 'No contract date is set, so the chance of meeting a target cannot be stated.',
      ...(contract && contract.pLd != null ? [`Chance of finishing by the LD date ${dmy(contract.ld)}: ${pc(contract.pLd)} %.`] : []),
    ],
    assumptions: [
      `${ranges} duration range${ranges === 1 ? '' : 's'} sampled; ${fixed} open activit${fixed === 1 ? 'y' : 'ies'} without a range keep${fixed === 1 ? 's' : ''} the planned duration.`,
      events.length ? `Risk figures are the planner's estimates: ${events.map((e) => `${e.id} ${pc(e.prob)}%`).join(', ')}.` : 'No risk event is in the run: duration uncertainty only.',
      (cfg.groups || []).length ? `${cfg.groups.length} correlation group${cfg.groups.length === 1 ? '' : 's'}: check the coefficients.` : 'No correlation between durations: the draws are independent, which narrows the spread.',
      `P80 is stable to ± ${Math.round(cv.delta * 10) / 10} wd over the last ${(cv.window || 0).toLocaleString('en-GB')} iterations${cv.converged ? '' : ' (not converged)'}.`,
    ],
    actions: [
      ...(top.length ? [`Review ${top.map(([id, s]: [string, number]) => `${id} (critical in ${pc(s)} % of iterations)`).join(', ')}: these decide the finish.`] : []),
      ...(worst ? [`Mitigate ${worst.id} first: the largest expected delay (${pc(worst.prob)}% × ${worst.ml} wd most likely).`] : []),
      ...(cv.converged ? [] : ['Run again with more iterations before deciding.']),
      changes.length ? 'This what-if is not saved: enter the change in Risk · Register and run there to make it the assessment of record.' : 'Ask for this report again after the next register or schedule change: it reruns and compares with this run.',
    ],
  };
}
export async function qsra(
  q: string,
  env: Record<string, any>,
  { register = [], mk, opts, run, saved = null, contract = null, now = Date.now }: {
    register?: ReadonlyArray<Record<string, any>>;
    mk: (reg: Array<Record<string, any>>) => Record<string, any>;
    opts?: Record<string, any>;
    run: (x: { project: Record<string, any>; cfg: Record<string, any>; opts?: Record<string, any> }) => Promise<any>;
    saved?: Record<string, any> | null;
    contract?: Record<string, any> | null;
    now?: () => number;
  },
): Promise<{ sim?: Record<string, any>; live: AnalysisLiveAnswer } | null> {
  const p = env.project, ed = registerEdit(q, register);
  if (ed.unknown.length) return { live: ask([{ b: ed.unknown.join(', ') }, ' is not in the risk register of this project. Name a risk of the register, or add it in Risk · Register.'], { to: ['risk', 'register'], label: 'Risk · Register' }) };
  const subject = actIn(q, p, 'of|for|at');
  if (saved && !ed.changes.length && !subject && !/\b(re-?run|run|simulate|report)\b/i.test(q)) return null;
  const cfg = mk(ed.register);
  if (!Object.keys(cfg.inputs || {}).length && !(cfg.events || []).length) return { live: ask(['No duration ranges and no accepted risk are set on ', { b: env.meta.rev }, ', so there is nothing to simulate. Set ranges in Risk · Inputs or accept a risk in the register.'], { to: ['risk', 'inputs'], label: 'Risk · Inputs' }) };
  if (subject) cfg.tracked = [subject.id];
  const t0 = now(), res = await run({ project: p, cfg, opts });
  if (!res || !res.ok) return { live: { text: ['The simulation did not run: ' + ((res && res.error) || 'no result') + '.'], ref: RISK_REF } };
  const sim: any = simFacts({ ...res, stamp: { mode: cfg.mode } }, env.meta.startDate), secs = Math.round((now() - t0) / 100) / 10, cv = convergence(res);
  const lv = [...new Set((q.match(/\bp\s?(10|50|80|90)\b/gi) || ['p80']).map((x) => +x.replace(/\D/g, '')))];
  const cost = /\bcost\b/i.test(q) && sim && sim.costP, val = (l: number) => (cost ? Math.round(sim.costP[l]).toLocaleString('en-GB') : sim['p' + l]);
  const what = (cost ? 'cost' : 'finish') + (subject ? ` of ${subject.id} ${subject.name}` : '');
  const text: RichPart[] = lv.length === 1 ? [`The P${lv[0]} ${what} is `, { b: val(lv[0]) }, '.'] : [`The ${what} is `, { b: lv.map((l) => `P${l} ${val(l)}`).join(' · ') }, '.'];
  if (ed.changes.length) text.push(` What-if: ${ed.changes.join(', ')}${saved ? ` (the saved run gives P80 ${saved.p80})` : ''}. The register itself is not changed.`);
  if (/\bcost\b/i.test(q) && !cost) text.push(' No cost is loaded on this project, so the answer is the finish date.');
  // QSR-013: "report" in the question adds the four-part report of this run; with a saved run it is the revision against that assessment
  const report = /\breport\b/i.test(q) ? qsraReport({ sim, res, cfg, cv, changes: ed.changes, prev: saved, project: p, contract: contract ? (simFacts(res, env.meta.startDate, null, { contract }) as any)?.contract ?? null : null }) : null;
  if (report) for (const [h, k] of REPORT_PARTS) text.push('\n\n', { b: h }, '\n' + report[k].map((l) => '- ' + l).join('\n'));
  return {
    sim: sim || undefined,
    live: {
      ...(report ? { report } : {}),
      text, ids: subject ? [subject.id] : [], ref: { ...RISK_REF, label: RISK_REF.label + ' · ' + env.meta.rev },
      meta: `Monte Carlo run in this turn (not saved) · ${res.iterations.toLocaleString('en-GB')} iterations · seed ${res.seed} · ${secs} s · P80 ± ${Math.round(cv.delta * 10) / 10} wd over the last ${(cv.window || 0).toLocaleString('en-GB')} iterations${cv.converged ? ' (converged)' : ''} · ${cfg.events.length} risk${cfg.events.length === 1 ? '' : 's'}, ${Object.keys(cfg.inputs || {}).length} ranges · run ${runFingerprint(res)} · ${env.meta.rev}`,
    },
  };
}

// ------------------------------------------------------------------ TIA fragnet
const TIA_REF: LiveScreenRef = { to: ['forensics', 'tia'], label: 'Forensics · TIA' };
/** A one-activity fragnet from a sentence: "fragnet: late steel delivery, 8 days before A1120 on 14/10/2024". "before X" puts the delay between
 *  X and its predecessors; "after X" between X and its successors. -> { ev } or { need: [what the sentence does not say] } */
export function draftFragnet(q: string, project: Record<string, any>, startDate: string): { host?: Record<string, any>; after?: boolean; ev?: Record<string, any>; need?: string[] } {
  const s = q.replace(DATE, ' '), dur = /(\d+)\s*(?:wd|working days?|days?|d)\b/i.exec(s);
  // WF-T03: "steel for A1120 arrives 8 days late" names the activity without before / after: the one it holds up (before it)
  const host = actIn(s, project, 'before|after') || actIn(dur ? s.replace(dur[0], ' ') : s, project);
  const need = [...(dur ? [] : ['the delay in working days']), ...(host ? [] : ['the activity it holds up'])];
  if (need.length) return { need };
  const after = new RegExp('\\bafter\\s+' + esc(host!.id) + '\\b', 'i').test(s), d = DATE.exec(q);
  const title = ((/fragnet\s*(?:for|:)?\s*(.+?)\s*(?:,|\d+\s*(?:wd|working|days?|d)\b|$)/i.exec(s) || [])[1] || '').replace(/^(?:a|an|the)\s+/i, '') || 'Delay event';
  const ties = after
    ? [{ from: host!.id, to: 'F1', type: 'FS', lag: 0 }, ...project.activities.filter((a: any) => (a.preds || []).some((l: any) => l.id === host!.id)).map((a: any) => ({ from: 'F1', to: a.id, type: 'FS', lag: 0 }))]
    : [...(host!.preds || []).map((l: any) => ({ from: l.id, to: 'F1', type: 'FS', lag: 0 })), { from: 'F1', to: host!.id, type: 'FS', lag: 0 }];
  return { host: host!, after, ev: { id: 'DRAFT', title, date: d ? isoOf(d) : addDaysIso(startDate, project.dataDate | 0), tag: 'neutral', fragnet: { acts: [{ id: 'F1', name: title, dur: +dur![1] }], links: [], ties } } };
}
/** Impact of one delay event on the open project: an event of the TIA store named in the question, else a draft from the sentence.
 *  A draft whose request says "save" is stored through `save(ev)` as the next free event of the TIA library (TIA-001).
 *  NFR-003: with `offPage: true` the recovery search of a project of 2,000 activities or more runs in a worker (recoveryAsync) and the answer
 *  is a promise; without it (and under 2,000 activities) the answer is synchronous, as before. */
export function fragnetAnswer(
  q: string,
  env: Record<string, any>,
  { events = [], save = null, offPage = false }: { events?: ReadonlyArray<Record<string, any>>; save?: ((ev: Record<string, any>) => boolean) | null; offPage?: boolean } = {},
): AnalysisLiveAnswer | Promise<AnalysisLiveAnswer> {
  const p = env.project, meta = env.meta, r0 = { label: meta.rev, startDate: meta.startDate, project: p };
  const named = events.find((e) => new RegExp('\\b' + esc(e.id) + '\\b', 'i').test(q)) || (/\b(latest|last)\b/i.test(q) && events.length ? [...events].sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() : null);
  const dr = named ? { ev: named } : draftFragnet(q, p, meta.startDate);
  if (dr.need) return ask(['A fragnet needs ', { b: dr.need.join(' and ') }, `. Say it in one line, for example "fragnet: late steel delivery, 8 days before ${(p.activities.find((a: any) => a.dur > 0) || {}).id || 'A1'}"` + (events.length ? `, or name a saved event (${events.map((e) => e.id).slice(0, 5).join(', ')}).` : '.') + ' Nothing is assumed.'], { ...TIA_REF, label: TIA_REF.label + ' · add an event' });
  const keep = !named && /\bsave\b/i.test(q), ev = keep ? { ...dr.ev!, id: nextEventId(events), source: 'Agent draft' } : dr.ev!, v = validateFragnet(r0, ev);
  if (!v.ok) return ask([`The fragnet of ${named ? ev.id : 'this draft'} cannot be inserted: `, { b: v.errors.map((e: any) => e.msg).join(' ') }], TIA_REF);
  let im: Record<string, any>; try { im = impact(r0, ev, milestoneIds({ project: p })); } catch (e) { return { text: ['The impacted schedule does not solve: ' + (e instanceof Error ? e.message : String(e))], ref: TIA_REF }; }
  const { base, impacted, finish } = im, open: Array<Record<string, any>> = p.activities.filter((a: any) => tfWd(base, a.id) != null);
  // float consumption: every open activity whose total float fell, most consumed first; the critical set before and after
  const used = open.map((a) => ({ id: a.id as string, name: a.name as string, before: tfWd(base, a.id) as number, after: tfWd(impacted, a.id) as number | null })).filter((x) => x.after != null && x.after < x.before).sort((x, y) => (y.before - y.after!) - (x.before - x.after!));
  const crit = (r: any): string[] => open.filter((a) => tfWd(r, a.id) === 0).map((a) => a.id), c0 = crit(base), c1 = crit(impacted), joined = c1.filter((id) => !c0.includes(id));
  const moved = im.rows.filter((x: any) => x.id !== finish.id && x.days), paths = floatPaths(base, impacted);
  const chain = (ids: string[]) => (ids.length > 4 ? `${ids[0]} → … → ${ids[ids.length - 1]} (${ids.length} activities)` : ids.join(' → '));
  const rec = finish.days > 0 ? recoveryPlan(r0, [ev]) : null;
  const RO: any = { budgetMs: 2000 }, later = rec && offPage && p.activities.length >= BIG_RECOVERY;
  if (later) return recoveryAsync(r0, [ev], RO).then((ro: any) => fragnetText(ro), () => fragnetText(null));
  let ro: any = null; if (rec) try { ro = recoveryByOptimiser(r0, [ev], RO); } catch { ro = null; } // TIA-006: the search never fails the answer
  return fragnetText(ro);
  function fragnetText(roVal: any): AnalysisLiveAnswer {
    const acts = ev.fragnet.acts.map((a: any) => `${a.name} ${a.dur} wd`).join(', '), ties = ev.fragnet.ties.map((t: any) => `${t.from} → ${t.to}`).join(', ');
    const lines = [
      `\n\n**Fragnet** ${named || keep ? ev.id + ' ' + (ev.title || '') : 'draft'} (${dmy(ev.date)}): ${acts}; tie-ins ${ties}.`,
      moved.length ? `\n**Milestones** ${moved.slice(0, 5).map((x: any) => `${x.id} ${sgn(x.days)} wd`).join(' · ')}.` : '',
      `\n**Float used** ${used.length ? used.slice(0, 5).map((x) => `${x.id} ${x.before} → ${x.after} wd`).join(' · ') + (used.length > 5 ? ` · ${used.length - 5} more` : '') : 'none'}.`,
      paths.length ? `\n**Float per path** ${paths.slice(0, 4).map((x: any) => `${chain(x.ids)}: ${x.before} → ${x.after} wd (${x.used} used)`).join(' · ')}${paths.length > 4 ? ` · ${paths.length - 4} more` : ''}.` : '',
      `\n**Critical path** ${c0.length} activities before, ${c1.length} after${joined.length ? ` (now critical: ${joined.slice(0, 6).join(', ')})` : ''}.`,
      `\n**Entitlement** ${Math.max(0, finish.days)} wd by prospective TIA (${MIP_TIA}) on ${meta.rev}. Assumptions to check: the fragnet durations and tie-ins are as stated; liability is not assessed (event tagged ${ev.tag || 'neutral'}); concurrent delay is not netted off; no mitigation is applied.`,
      rec ? `\n**Recovery** ${rec.edits.length ? rec.edits.map((e: any) => `${e.activityId} ${e.before} → ${e.after} wd`).join(' · ') + ` recovers ${rec.recoveredWd} of ${rec.delayWd} wd` + (rec.residualWd ? `, ${rec.residualWd} wd remain` : '') : 'no open driving activity can be shortened'}.` : '',
      !roVal ? '' : !roVal.ok ? '\n**Recovery by optimiser** not run: the schedule has no resource limits, so re-sequencing recovers nothing.'
        : `\n**Recovery by optimiser** levelled finish ${roVal.beforeWd} → ${roVal.afterWd} wd (${roVal.recoveredWd} wd recovered, levelled delay ${roVal.delayWd} wd)${roVal.rows.length ? ': ' + roVal.rows.slice(0, 5).map((x: any) => `${x.id} ${sgn(-x.days)} d`).join(' · ') : ''}. ${roVal.caveats[0] || ''}`,
      named ? '' : !keep ? '\nDraft only: nothing is saved. Say "save fragnet: …" with the same sentence to keep it as a delay event.'
        : save && save(ev) ? `\nSaved as ${ev.id} in Forensics · TIA: edit it there, attach the documents, insert it into an update.` : '\nThe event could not be saved (read-only version or storage full): nothing is kept.',
    ];
    return {
      ids: [...new Set<string>([...ev.fragnet.ties.flatMap((t: any) => [t.from, t.to]).filter((id: string) => base.byId.has(id)), ...used.slice(0, 5).map((x) => x.id)])],
      text: [`Completion ${dmy(finish.before)} → `, { b: `${dmy(finish.after)} (${sgn(finish.days)} wd)` }, '.', ...lines.filter(Boolean)],
      visual: { ...overlayRows(im, 8), ev: daysBetweenIso(meta.startDate, ev.date), evIso: ev.date }, // TIA-004: the split bars the reply draws
      meta: `TIA prospective · ${MIP_TIA} · ${meta.rev}`, ref: { ...TIA_REF, label: TIA_REF.label + ' · ' + meta.rev },
    };
  }
}

// ------------------------------------------------------------------ progress
const PROGRESS_REF: LiveScreenRef = { to: ['projects', 'portfolio'], label: 'Projects · Portfolio · progress round' };
/** Reported progress out of a pasted table (tab, |, ; or comma separated, with a header naming the id column) or free text
 *  ("A1190 75%", "A1220 started 14/10/2024", "Bulk excavation finished 02/08/2024", "A7 3 days remaining"). Dates become day indices
 *  of startDate (a finish is exclusive). The status date is the one the text states ("as of …"), else the latest date reported,
 *  else the project's data date. -> { rows, bad: [text not understood], statusDay } */
export function parseProgress(text: string, project: Record<string, any>, startDate: string): ParsedProgressResult {
  const day = (m: RegExpExecArray): number => daysBetweenIso(startDate, isoOf(m));
  const sd = new RegExp('(?:as of|as at|status date|data date)\\s*:?\\s*' + DATE.source, 'i').exec(text);
  const body = String(text).replace(sd ? sd[0] : '', ' ').replace(/^[^:\n]*progress[^:\n]*:/i, ' ');
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), cells = (l: string) => l.replace(/^\||\|$/g, '').split(/\t|\||;|,/).map((c) => c.trim());
  const h = lines.findIndex((l) => /\t|\||;|,/.test(l) && cells(l).some((c) => /^(id|activity|task|activity id)$/i.test(c)));
  let rows: Array<Record<string, any>> = [], bad: string[] = [];
  if (h >= 0) {
    const head = cells(lines[h]).map((c) => c.toLowerCase()), fin = head.findIndex((c) => /finish/.test(c));
    const csv = [head.join(','), ...lines.slice(h + 1).filter((l) => !/^[\s|:-]+$/.test(l)).map((l) => cells(l).map((c, k) => { const d = DATE.exec(c); return d ? String(day(d) + (k === fin ? 1 : 0)) : c.replace(/%$/, ''); }).join(','))].join('\n');
    const r = parseProgressCsv(csv);
    rows = r.rows.map((x: any) => ({ ...x, id: (actIn(x.id, project) || x).id })); bad = r.bad.map((b: any) => b.text);
  } else {
    for (const seg of body.split(/\n|;|,(?!\d)|\.\s/).map((x) => x.trim()).filter((x) => /\d|\b(start|finish|complete)/i.test(x))) {
      const a = actIn(seg, project), s = a ? seg.replace(new RegExp('\\b' + esc(a.id) + '\\b', 'i'), ' ') : seg;
      if (!a) { bad.push(seg); continue; }
      const row: Record<string, any> = { id: a.id, source: 'user' };
      const st = new RegExp('start(?:ed|s)?\\s*(?:on)?\\s*' + DATE.source, 'i').exec(s), fi = new RegExp('(?:finish(?:ed|es)?|complete[ds]?)\\s*(?:on)?\\s*' + DATE.source, 'i').exec(s);
      const pc = /(\d{1,3}(?:\.\d+)?)\s*%/.exec(s), rm = /(\d+)\s*(?:wd|working days?|days?|d)\s*(?:remain|left|to go)|remain(?:ing)?\s*:?\s*(\d+)/i.exec(s);
      if (st) row.actStart = day(st);
      if (fi) row.actFinish = day(fi) + 1;
      if (pc) row.pct = +pc[1]; else if (fi || /\b(finished|complete[d]?)\b/i.test(s)) row.pct = 100;
      if (rm) row.remain = +(rm[1] || rm[2]);
      if (Object.keys(row).length > 2) rows.push(row); else bad.push(seg);
    }
  }
  const last = Math.max(-1, ...rows.flatMap((r) => [r.actStart ?? -1, r.actFinish != null ? r.actFinish - 1 : -1]));
  return { rows, bad, statusDay: sd ? day(sd) : last >= 0 ? last : project.dataDate > 0 ? project.dataDate : null };
}
/** Preview of a progress update on the open project (statusUpdate; partial unless the request says full or auto). Nothing is committed here:
 *  when the request says commit or apply and the update changes something, `commit` = { label, project } is what `progressLive` commits. */
export function progressAnswer(q: string, env: Record<string, any>): AnalysisLiveAnswer {
  const p = env.project, meta = env.meta, pr = parseProgress(q, p, meta.startDate), eg = (p.activities.find((a: any) => a.dur > 0) || {}).id || 'A1';
  if (!pr.rows.length) return ask([pr.bad.length ? 'No activity of this project matches ' : 'No progress rows are in the request', pr.bad.length ? { b: pr.bad.slice(0, 3).join('; ') } : '', `. Paste the table (id, pct, start, finish, remain) or write it out, for example "record progress as of ${dmy(addDaysIso(meta.startDate, 30))}: ${eg} 50%". Nothing is assumed.`], PROGRESS_REF);
  if (pr.statusDay == null || pr.statusDay < 0) return ask(['The status date is missing: add ', { b: 'as of dd/mm/yyyy' }, ' to the request.'], PROGRESS_REF);
  const mode = /\bfull\b/i.test(q) ? 'full' : /\bauto\b/i.test(q) ? 'auto' : 'partial';
  const r: any = statusUpdate(p, pr.rows, { mode, statusDay: pr.statusDay } as any);
  if (!r.ok) return { text: ['The update cannot be previewed: ' + r.error + '.'], ref: PROGRESS_REF };
  const d = (t: number) => dmy(addDaysIso(meta.startDate, t)), fin = (x: any): number | null => { const c = env.schedule.cpm(x); return c.ok ? c.makespan : null; }, f0 = fin(p), f1 = fin(r.project);
  const val = (c: any, v: unknown) => (v == null ? '—' : c.field === 'actStart' || c.field === 'progDate' ? d(v as number) : c.field === 'actFinish' ? d((v as number) - 1) : String(v));
  const ids = [...new Set<string>(r.changes.map((c: any) => c.id))];
  const lines = [
    r.changes.length ? '\n' + r.changes.slice(0, 12).map((c: any) => `\n- ${c.id} ${c.field}: ${val(c, c.from)} → ${val(c, c.to)}`).join('') + (r.changes.length > 12 ? `\n- … ${r.changes.length - 12} more` : '') : '',
    r.refused.length ? `\n\nRefused: ${r.refused.map((x: any) => `${x.row.id} (${x.reason})`).join(', ')}.` : '',
    pr.bad.length ? `\n\nNot understood: ${pr.bad.slice(0, 5).join('; ')}.` : '',
    r.missing.length ? `\n\nNot reported but due: ${r.missing.slice(0, 6).map((m: any) => `${m.id} (${m.why})`).join(', ')}${r.missing.length > 6 ? ` and ${r.missing.length - 6} more` : ''}.` : '',
    f0 != null && f1 != null ? `\n\nFinish ${d(Math.max(0, f0 - 1))} → ${d(Math.max(0, f1 - 1))} (${sgn(f1 - f0)} d).` : '',
  ];
  const label = 'Progress as of ' + d(pr.statusDay), want = /\b(commit|apply)\b/i.test(q);
  lines.push(!want ? '\n\nPreview only: nothing is changed in the schedule. Say "commit progress …" with the same rows to apply it as one step.' : r.changes.length ? '' : '\n\nNothing to commit: the schedule already holds this update.');
  return {
    ...(want && r.changes.length ? { commit: { label, project: r.project } } : {}), ids, text: [`Progress as of ${d(pr.statusDay)} (${mode}): `, { b: `${r.changes.length} change${r.changes.length === 1 ? '' : 's'} on ${ids.length} activit${ids.length === 1 ? 'y' : 'ies'}` }, '.', ...lines.filter(Boolean)],
    meta: `Progress · status date ${d(pr.statusDay)} · data date ${d(r.dataDate.from)} → ${d(r.dataDate.to)} · ${meta.rev}`, ref: PROGRESS_REF,
  };
}

/** Progress from the chat on the open App (PRG-006): the preview, or the commit as ONE named step of the undo list through the one commit path
 *  (wsCommit), or the undo of that step as a unit. Undo only when the progress update is the newest step: the chat never takes back another edit. */
export function progressLive(app: Record<string, any>, q: string, env: Record<string, any>): AnalysisLiveAnswer {
  if (/\bundo\b/i.test(q)) {
    const h = app.histInfo();
    if (!h.canUndo) return ask(['No progress update is on the undo list.'], PROGRESS_REF);
    if (!h.label.startsWith('Progress as of ')) return ask(['The newest step is ', { b: h.label }, ', not a progress update. Use the undo list to go back further.'], PROGRESS_REF);
    app.undo();
    return { text: ['Undone as a unit: ', { b: h.label }, '. The schedule is back to the state before the update; Redo re-applies it.'], ref: PROGRESS_REF };
  }
  const { commit, ...a } = progressAnswer(q, env);
  if (!commit) return a;
  const res = canEditNow(app) ? app.wsCommit(commit.project, commit.label) : { ok: false, error: cannotEditReason() };
  return { ...a, text: [...a.text, res.ok ? `\n\nCommitted as one step: "${commit.label}". Say "undo the progress update" to take it back as a unit.` : `\n\nNot committed: ${res.error}. Nothing is changed in the schedule.`] };
}

// ------------------------------------------------------------------ glue (browser): fills env.sim / env.live for answerAnalysis
export async function live(app: Record<string, any>, key: string, msg: string, env: Record<string, any>, ctx: Record<string, any>): Promise<void> {
  if (key === 'fragnet') {
    let events: Array<Record<string, any>> = [], st: Record<string, any> | null = null; try { st = (await import('../analysis/forensics/stores.ts')).tiaStoreFor(ctx); events = st!.events() || []; } catch { events = []; }
    env.live = await fragnetAnswer(msg, env, { events, save: canEditNow(app) && st ? (ev) => st!.saveEvent(ev) : null, offPage: true });
  } else if (key === 'progress') env.live = progressLive(app, msg, env);
  else {
    const [C, { startSimulation }] = await Promise.all([import('../analysis/risk/runState.ts'), import('../analysis/risk/mcPool.ts')]);
    const st = C.riskState(ctx), p = env.project;
    const r = await qsra(msg, env, {
      register: st.register, saved: env.sim, contract: st.contract, mk: (register) => C.buildCfg({ ...st, register }, st.mode, p, ctx.cpm),
      opts: { iterations: st.iterations, seed: st.seed, rc: st.rc, hours: true, startDate: ctx.startDate },
      run: ({ cfg, opts }) => new Promise((res, rej) => startSimulation({ project: { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost }, cfg, opts }, { onDone: res, onError: (e: unknown) => rej(new Error(String(e))) })),
    });
    if (!r) return;
    if (r.sim) env.sim = r.sim;
    if (key === 'pdate' || !r.sim) env.live = r.live;
  }
}
