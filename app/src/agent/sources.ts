// Where each number of an agent reply comes from (AGT-010, NFR-011), and the check that none is invented (AST-013, NFR-012).
// Loaded on demand by state/agent.js after a reply is pushed; the reply then carries `nums` and the thread renders each as a link.
//
//   sourceReply(app, msg, request) -> { nums: [{ at, len, tip, id?, to?, v }], unsourced: [text], unknownIds: [id], total }
//     Reads the reply as written and matches every number to a value of the open schedule: the activity named on the same line
//     (duration, dates, float, crew, lag, the proposed value), a health metric, a resource, the scope asked for, the project
//     (duration, finish, counts), the proposal the reply carries, the planner's own request, or a count of the activities it lists.
//     A reply that carries an analysis record or knowledge-base sources is cited as a whole (v: false = not matched by value).
//     Dates and money are matched as printed, with the app's own formatters.
//   annotate(app, t) -> patches message t in the thread; a model's reply with a number or an activity ID that is in neither
//     the schedule nor the request gets a visible warning chip (the model can never state data the engine does not hold unseen).
//
// ponytail: matched by value after the fact, not carried from the answer code. A number equal to several values of the same
// activity lists them all; carry the source from the answer functions if one exact field ever matters.
import { chipsToFilter, collectChips, crashAdvice, filterActivities, filterIsEmpty } from './agent.js';
import { dcmaHealthScore } from './dcma.js';
import { detectParadePatterns, inferSoftCodes } from './projectSummary.ts';
import { finishDayOf, actFinishDay } from '../util/finishDay.js';

export interface SourcedNum {
  at: number;
  len: number;
  tip: string;
  v: boolean;
  id?: string;
  to?: string[];
}

export interface SourceReplyResult {
  nums: SourcedNum[];
  unsourced: string[];
  unknownIds: string[];
  total: number;
}

type FactMap = Map<string | number, string[]> & { over?: number };

const DATE = String.raw`\d{1,2}[-/ ](?:\d{1,2}|[A-Za-z]{3})[-/ ]\d{2,4}(?: \d{1,2}:\d{2})?`;
const TOKEN = new RegExp(String.raw`(?<![A-Za-z\d#.,:])(?:${DATE}|\d[\d,]*(?:\.\d+)?)(?!\d)`, 'g');
const WORD = /[A-Za-z0-9_][\w.-]*/g;
const EXAMPLE = /\b(?:Example|Say it like|Try(?: examples)?):/;
const num = (s: unknown): number => Number(String(s).replace(/,/g, ''));
const tokens = (s: unknown): RegExpExecArray[] => [...String(s == null ? '' : s).matchAll(TOKEN)] as RegExpExecArray[];
const add = (map: FactMap, key: unknown, field: string): void => {
  if (key == null || key === '' || (typeof key === 'number' && !Number.isFinite(key))) return;
  const k: string | number = typeof key === 'number' ? Math.abs(Math.round(key * 100) / 100) : String(key);
  const arr = map.get(k) || (map.set(k, []).get(k)!);
  arr.push(field);
};
// a printed value: the string itself (dates, money) and every number inside it ("8h (1d)", "£68k")
const addText = (map: FactMap, text: unknown, field: string): void => {
  if (text == null) return;
  add(map, String(text), field);
  for (const m of tokens(text)) add(map, /\D/.test(m[0].replace(/[.,]/g, '')) ? m[0] : num(m[0]), field);
};

function facts(app: Record<string, any>, msg: Record<string, any>, request: string) {
  const p = app.project, base = app.baseline || {}, cur = app.curSchedule ? app.curSchedule() : base, lev = cur !== base;
  const sv = app.agentSpider ? app.agentSpider() : null, engine = sv ? sv.view.label : 'CPM', plan = lev && !sv ? 'AIRL' : engine;
  const date = (t: number): string | null => (Number.isFinite(t) ? app.fmtDate(t) : null);
  // the proposal the reply carries, or the one this reply reports as accepted
  const P = msg.proposal || (msg.scenarioLine ? (app.state.agent.msgs.filter((m: any) => m.proposal && m.proposal.status === 'accepted').pop() || {}).proposal : null);
  const edits: Array<Record<string, any>> = P ? (P.edits || P.rows || []) : [];
  const succ = new Map<string, number>();
  for (const a of p.activities) for (const pr of a.preds || []) succ.set(pr.id, (succ.get(pr.id) || 0) + 1);
  const byId = new Map<string, Record<string, any>>(), actFacts = new Map<string, FactMap>(), anyStr = new Map<string, { id: string; fields: string[] }>(), text = String(msg.text);
  // drag and crash figures are worked out again, the way the answer did, only for a reply that states them
  const dragOn = /drag/i.test(text), drag = dragOn && !sv && app.dragTable ? new Map<string, any>(app.schedule().drag('cpm').rows.map((r: any) => [r.id, r])) : null;
  const crash = /crash/i.test(text) && app.schedule ? new Map<string, any>(crashAdvice(p, (id: string, cut: number) => app.schedule().crashWhatIf(id, cut)).map((r: any) => [r.actId, r])) : null;
  for (const a of p.activities) byId.set(a.id, a);
  const activity = (id: string): FactMap => {
    if (actFacts.has(id)) return actFacts.get(id)!;
    const a = byId.get(id)!, f: FactMap = new Map(); actFacts.set(id, f);
    add(f, a.dur, 'duration');
    for (const [res, tag] of (lev ? [[base, 'CPM'], [cur, plan]] : [[base, engine]]) as Array<[any, string]>) {
      if (!res.S) continue;
      add(f, res.S[id], tag + ' start day'); add(f, res.F[id], tag + ' finish day');
      add(f, date(res.S[id]), tag + ' start'); add(f, date(actFinishDay(a, res.F[id])), tag + ' finish'); add(f, date(res.F[id]), tag + ' finish');
    }
    if (base.TF) add(f, base.TF[id], 'total float'); if (base.LS) add(f, base.LS[id], 'late start day');
    for (const q of Object.values(a.req || {})) add(f, q, 'crew demand');
    for (const pr of a.preds || []) add(f, pr.lag, 'lag');
    add(f, (a.preds || []).length, 'predecessors'); add(f, succ.get(id) || 0, 'successors');
    if (a.cstr) add(f, a.cstr.day, 'constraint day');
    for (const [k, v] of Object.entries(a.crash || {})) if (typeof v === 'number') add(f, v, 'crash ' + k);
    const d = drag && drag.get(id), c = crash && crash.get(id);
    if (d) { add(f, d.drag, 'drag'); add(f, d.dragWd, 'drag'); addText(f, app.fmtMoney(d.dragCost), 'drag cost'); }
    if (c) { add(f, c.cut, 'crash cut'); add(f, c.savedWd, 'days saved by the crash'); addText(f, app.fmtMoney(c.timeSaving + c.penaltySaving), 'time and LD saving'); addText(f, app.fmtMoney(c.crashCost), 'crash cost'); addText(f, app.fmtMoney(c.net), 'net crash saving'); }
    if (sv) { const w = sv.view; addText(f, w.start(id), engine + ' start'); addText(f, w.finish(id), engine + ' finish'); addText(f, w.tf(id), 'total float'); addText(f, w.rc(id), 'resource-constrained float'); if (dragOn) addText(f, w.dragText(id), 'drag'); }
    for (const e of edits) if (e.activityId === id) { addText(f, e.before, 'value before the proposal'); addText(f, e.after, 'proposed value'); }
    return f;
  };
  // dates anywhere in the reply ("Superstructure: 22-Aug-24 → 27-Sep-24"): the activity that starts or finishes on that date
  const dateOwner = (dt: string) => {
    if (!anyStr.size) for (const a of p.activities) for (const [k, v] of activity(a.id)) if (typeof k === 'string') if (!anyStr.has(k)) anyStr.set(k, { id: a.id, fields: v });
    return anyStr.get(dt);
  };
  const project: FactMap = new Map();
  const head = (res: any, tag: string) => { if (!res || res.makespan == null) return; add(project, app.span(res), tag + ' project duration'); add(project, res.makespan, tag + ' elapsed days'); add(project, date(finishDayOf(res.makespan)), tag + ' finish'); };
  head(base, 'CPM'); if (lev) head(cur, plan);
  if (sv) { const h = sv.view.headline(); add(project, h.dur, engine + ' project duration'); add(project, h.durH, engine + ' project duration (hours)'); addText(project, h.finishText, engine + ' finish'); }
  add(project, p.activities.length, 'activities'); add(project, p.resources.length, 'resources');
  if (base.critical) add(project, base.critical.size, 'critical activities');
  if (base.TF) {
    const tf: number[] = p.activities.map((a: any) => base.TF[a.id]), n = (fn: (x: number) => boolean) => tf.filter(fn).length;
    add(project, n((x) => x === 0), 'activities with zero float'); add(project, n((x) => x < 0), 'activities with negative float');
    add(project, n((x) => x >= 1 && x <= 10), 'activities with 1 to 10 days of float'); add(project, n((x) => x > 10 && x <= 40), 'activities with 11 to 40 days of float'); add(project, n((x) => x > 40), 'activities with more than 40 days of float');
  }
  const wbs = new Map<string, number>();
  for (const a of p.activities) if (a.wbs) wbs.set(a.wbs, (wbs.get(a.wbs) || 0) + 1);
  add(project, wbs.size, 'WBS phases');
  if (lev && cur.events) add(project, cur.events.filter((e: any) => e.delayed > 0).length, 'activities pushed for capacity');
  const resource = (r: Record<string, any>): FactMap => {
    const f: FactMap = new Map(), u = cur.usage && cur.usage[r.id];
    add(f, r.cap, 'capacity'); addText(f, app.fmtMoney(r.rate || 0), 'rate'); add(f, p.activities.filter((a: any) => (a.req || {})[r.id] > 0).length, 'activities assigned');
    if (u) { let peak = 0, over = 0; for (let t = 0; t <= cur.makespan; t++) { peak = Math.max(peak, u[t] || 0); if (u[t] > r.cap) over++; } add(f, peak, 'peak demand'); add(f, over, 'over-capacity days'); add(project, over, r.name + ' over-capacity days'); f.over = over; }
    return f;
  };
  const resources = (p.resources as Array<Record<string, any>>).map((r) => ({ r, f: resource(r) }));
  const overs = resources.filter((x) => (x.f.over || 0) > 0);
  add(project, overs.reduce((s, x) => s + (x.f.over || 0), 0), 'overloaded resource-days'); add(project, overs.length, 'overloaded resources');
  const health: Array<Record<string, any>> = app.state.dcma || [];
  if (health.length) { add(project, dcmaHealthScore(health), 'health score'); for (const s of ['pass', 'warn', 'fail']) add(project, health.filter((f) => f.status === s).length, 'checks: ' + s); add(project, health.length, 'health checks'); add(project, 100, 'health score scale'); }
  // the scope the planner asked about, and what the reply itself carries
  const reply: FactMap = new Map(), ask: FactMap = new Map();
  for (const c of collectChips(p, request)) { const f = chipsToFilter([c]); if (!filterIsEmpty(f)) add(reply, filterActivities(p, f).length, 'activities matching ' + (c.label || c.id)); }
  for (const m of msg.matches || []) add(reply, m.count, 'activities matching ' + m.label);
  if (P) {
    const I = P.impact || {};
    add(reply, edits.filter((e) => e.field !== 'warning').length, 'edits proposed'); add(reply, P.editCount, 'edits proposed'); add(reply, new Set(edits.map((e) => e.activityId)).size, 'activities in the proposal');
    addText(reply, I.before, 'duration before'); addText(reply, I.after, 'duration with the proposal'); add(reply, I.delta, 'time impact'); add(reply, I.makespanAfter, 'elapsed days with the proposal'); addText(reply, I.finishLabel, 'finish with the proposal');
    for (const e of edits) { addText(reply, e.before, 'value before the proposal'); addText(reply, e.after, 'proposed value'); addText(reply, e.name, 'proposed activity'); }
    if (P.structural) for (const it of [P.structural, ...(P.structural.items || [])]) add(reply, it.dur, 'proposed duration');
  }
  if (app.changeBaseline) { const b = app.changeBaseline; add(reply, b.makespan, 'elapsed days before the change'); if (b.criticalIds) add(reply, b.criticalIds.length, 'critical activities before the change'); }
  for (const m of tokens(request)) add(ask, /\D/.test(m[0].replace(/[.,]/g, '')) ? m[0] : num(m[0]), 'your request');
  const pct = String(request).match(/(\d+(?:\.\d+)?)\s*%/); if (pct) { add(ask, 1 + Number(pct[1]) / 100, 'your request'); add(ask, 1 - Number(pct[1]) / 100, 'your request'); }
  for (const m of String(request).matchAll(/(\d+(?:\.\d+)?)\s*weeks?/gi)) add(ask, Number(m[1]) * 7, 'your request');
  // counts the project summary prints as text: an activity code with its count, a repeating name pattern
  const phrases: Array<[string, string]> = [...inferSoftCodes(p).map((c): [string, string] => [c.id + ' (' + c.count + ')', 'Activities with the code ' + c.id]), ...detectParadePatterns(p).map((t): [string, string] => [t, 'Repeating activity names'])];
  const names: string[] = [...p.activities.map((a: any) => a.name), ...p.resources.map((r: any) => r.name), ...wbs.keys(), p.name || '', app.state.dcmaScheme || ''].filter((n: string) => /\d/.test(n)); // the metric set name ("DCMA 14")
  return { p, byId, activity, dateOwner, project, resources, wbs, health, reply, ask, names, phrases, engine: plan, examples: new Set<string>(app.agentExamples ? app.agentExamples() : []) };
}

const tipOf = (who: string, fields: string[], how?: string): string => who + ' · ' + [...new Set(fields)].slice(0, 3).join(' / ') + (how ? ' (' + how + ')' : '');

export function sourceReply(app: Record<string, any>, msg: Record<string, any>, request = ''): SourceReplyResult {
  const text = String(msg.text || ''), out: SourceReplyResult = { nums: [], unsourced: [], unknownIds: [], total: 0 };
  if (!app.project || !text) return out;
  const F = facts(app, msg, request);
  // a reply cited as a whole: an analysis answer (module, version, data date) or a knowledge-base answer (its pages)
  const screen = (msg.refs || []).find((r: any) => r.kind === 'screen' && r.to);
  const cite = msg.record ? { tip: [msg.record.module, msg.record.rev, 'DD ' + msg.record.dataDate].join(' · '), to: screen && screen.to }
    : msg.sources && msg.sources.length ? { tip: 'Knowledge base · ' + msg.sources.map((s: any) => s.title || s.id || s).slice(0, 3).join(', '), to: undefined } : null;
  const idsAll = new Set([...text.matchAll(WORD)].map((w) => w[0]).filter((w) => F.byId.has(w)));
  let at = 0, tryList = false;
  for (const line of text.split('\n')) {
    const start = at; at += line.length + 1;
    const body = line.replace(/^\s*[-*•]\s+/, '');
    const ex = line.match(EXAMPLE), exFrom = ex ? (ex.index ?? 0) : F.examples.has(body.trim()) || (tryList && /^\s*-\s/.test(line)) ? 0 : -1;
    if (ex && /Try/.test(ex[0])) tryList = true; else if (!/^\s*-\s/.test(line) && line.trim()) tryList = false;
    const ids = [...line.matchAll(WORD)].filter((w) => F.byId.has(w[0])).map((w) => ({ id: w[0], at: w.index ?? 0 }));
    const finding = F.health.find((f) => f.title && line.includes(f.title));
    const res = F.resources.filter((x) => line.includes(x.r.name) || new RegExp('\\b' + x.r.id + '\\b').test(line));
    const inName: Array<[number, number]> = F.names.flatMap((n) => { const i = line.indexOf(n); return i < 0 ? [] : [[i, i + n.length] as [number, number]]; });
    const ordinal = line.match(/^\s*\d+[.)]\s/);
    for (const m of tokens(line)) {
      const i = m.index ?? 0, raw = m[0], isStr = /\D/.test(raw.replace(/[.,]/g, '')), val: string | number = isStr ? raw : Math.abs(Math.round(num(raw) * 100) / 100);
      if (ordinal && i < ordinal[0].length) continue;                       // the list number
      if (inName.some(([a, b]) => i >= a && i < b)) continue;                // part of a name ("Building 2")
      if (exFrom >= 0 && i >= exFrom) continue;                              // an example the planner can type
      if (/[–-]\d/.test(line.slice(i + raw.length, i + raw.length + 2)) || /\d[–-]$/.test(line.slice(Math.max(0, i - 2), i))) continue; // a band label ("1–10d", "5–30%")
      if (/[<>≤≥]\s*$/.test(line.slice(0, i))) continue;                   // a threshold ("> 40d")
      out.total++;
      const hit = (tip: string, go: { id?: string; to?: string[] } = {}, v = true) => { out.nums.push({ at: start + i, len: raw.length, tip, v, ...go }); };
      const get = (map: FactMap) => map.get(val);
      const ph = F.phrases.find(([t]) => { const k = line.indexOf(t); return k >= 0 && i >= k && i < k + t.length; }); if (ph) { hit(ph[1]); continue; }
      if (!isStr && line[i - 1] === '+' && /^ more/.test(line.slice(i + raw.length)) && (F.project.get((val as number) + ids.length) || F.reply.get((val as number) + ids.length))) { hit('The rest of the ' + ((val as number) + ids.length) + ' listed'); continue; }
      if (finding && (String(finding.message || '').includes(raw) || String(finding.value == null ? '' : finding.value).includes(raw))) { hit('Health check · ' + finding.title, { to: ['valid'] }); continue; }
      // the activity named before the number on this line, then the others on it
      const near = [...ids].sort((a, b) => (a.at <= i ? i - a.at : 1e6 + a.at) - (b.at <= i ? i - b.at : 1e6 + b.at)).find((x) => get(F.activity(x.id)));
      if (near) { hit(tipOf(near.id + ' ' + F.byId.get(near.id)!.name, get(F.activity(near.id))!, F.engine), { id: near.id }); continue; }
      if (get(F.ask)) { out.total--; continue; } // the planner's own number: no engine value to link
      if (get(F.reply)) { hit(tipOf('This reply', get(F.reply)!)); continue; }
      const r = res.find((x) => get(x.f)); if (r) { hit(tipOf(r.r.name, get(r.f)!, 'current schedule'), { to: ['gantt'] }); continue; }
      const w = [...F.wbs].find(([name, n]) => n === val && line.includes(name)); if (w) { hit(w[0] + ' · activities'); continue; }
      if (get(F.project)) { hit(tipOf(F.p.name || 'Project', get(F.project)!), { to: ['gantt'] }); continue; }
      const own = isStr ? F.dateOwner(raw) : null; if (own) { hit(tipOf(own.id + ' ' + F.byId.get(own.id)!.name, own.fields, F.engine), { id: own.id }); continue; }
      // a reply about one or two activities may state their values on a line of its own
      const any = !isStr && idsAll.size < 3 && [...idsAll].find((id) => get(F.activity(id))); if (any) { hit(tipOf(any + ' ' + F.byId.get(any)!.name, get(F.activity(any))!, F.engine), { id: any }); continue; }
      if (!isStr && (val === ids.length || val === idsAll.size)) { hit('Count of the activities listed here'); continue; }
      if (cite) { hit(cite.tip, cite.to ? { to: cite.to } : {}, false); continue; }
      out.total--; out.unsourced.push(raw);
    }
  }
  out.total += out.unsourced.length;
  // IDs shaped like this project's that it does not have ("A99" on a project of A1..A30); an activity the proposal adds is its own
  const shapes = new Set([...F.byId.keys()].map((id) => (String(id).match(/^[A-Za-z]+(?=\d+$)/) || [''])[0]).filter(Boolean)), proposed = JSON.stringify(msg.proposal || '');
  if (shapes.size) for (const w of text.matchAll(WORD)) { const s = (w[0].match(/^([A-Za-z]+)\d+$/) || [])[1]; if (s && shapes.has(s) && !F.byId.has(w[0]) && !proposed.includes('"' + w[0] + '"') && !new RegExp('\\b' + w[0] + '\\b').test(request) && !out.unknownIds.includes(w[0])) out.unknownIds.push(w[0]); }
  return out;
}

/** Called after a reply is pushed: the message gets its number links; a model's untraceable number or ID is shown as a warning. */
export function annotate(app: Record<string, any>, t: number): SourceReplyResult | null {
  const msgs: Array<Record<string, any>> = app.state.agent.msgs, i = msgs.findIndex((m) => m.t === t), msg = msgs[i];
  if (!msg || msg.role !== 'agent' || msg.nums) return null;
  let request = ''; for (let k = i - 1; k >= 0; k--) if (msgs[k].role === 'user') { request = msgs[k].text; break; }
  const r = sourceReply(app, msg, request), llm = String(msg.mode || '').startsWith('llm:');
  const bad = llm ? [...r.unsourced.map((x) => x), ...r.unknownIds] : [];
  const patch = { nums: r.nums, ...(bad.length ? { warn: true, refs: [...(msg.refs || []), { kind: 'untraced', label: 'Not in the schedule: ' + bad.slice(0, 6).join(', ') + '. Check before you rely on it.' }] } : {}) };
  app.setState((s: any) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((m: any) => (m.t === t ? { ...m, ...patch } : m)) } }));
  return r;
}
