// WF-T16 / WF-T19 app glue: schedule risk and forensic delay questions from the chat, answered from the existing analyses (agent/riskChat.js and
// agent/forensicChat.js hold the routes and texts). state/agentChat.js agentSend calls forensicTurn first in a turn (the files of the turn
// included); agentDecide hands a proposal whose action kind starts with 'fx_' to forensicDecide. Nothing here edits the open schedule:
//   fx_risks     the mapped rows of a client risk register enter Risk · Register (one undo step)
//   fx_ranges    the uncertainty template's ranges enter Risk · Inputs (one undo step), then the seeded Monte Carlo of the chat runs at once
//   fx_scenario  what-if / recovery copies are saved as scenarios (workspace/logic/chatWire.js addScenario); the live plan is never touched
// Every edit a copy carries comes from the agent's own rules (agent.js resolveEditIntent) or the CPM / crash maths, never from a model.
//
// Contract
//   forensicTurn(app, msg, refs = [], deps = {}) -> Promise<{ key, tool, reply } | null>   null: not one of these questions, nothing to answer
//     from, or the question is the chat's other path (a P80 with ranges set runs the existing Monte Carlo answer). deps (tests): { revs, events,
//     ctx, crash } stand in for the saved versions, the delay event log, the analysis context and the Time-Cost slopes
//   forensicDecide(app, msgT, accept, prop, by) -> Promise<void>   the planner's own Accept only (an agent or auto-apply is refused)
import * as Agent from './agent.ts';
import { detachedSchedule } from './scheduleApi.ts';
import { riskRoute, importText, templateText, weatherNeeds, weatherText, limitsIn } from './riskChat.ts';
import { forensicRoute, whatIfEvents, subjectActs, targetIn, capIn, windowsText, asBuiltText, collapsedText, mileText, mileNeeds, recoveryText, whatIfText } from './forensicChat.ts';
import { factsOf, baselineRev } from './answersApp.ts';
import { reviewIntent } from '../analysis/drafts/reviewDrafts.ts';
import { tooFewVersions } from './answers.ts';
import { dmy, prep, prepChain, finishActivity, finishIso, wdDiff, addDaysIso, daysBetweenIso } from '../analysis/forensics/rev.ts';
import { bestEffort } from '../util/safe.ts';

export interface ForensicDeps {
  revs?: any[];
  events?: any[];
  ctx?: any;
  crash?: any[];
}

export interface ForensicTurnResult {
  key: string;
  tool: string;
  reply: any;
}

const reply = (text: string, extra: Record<string, any> = {}): any => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const screen = (label: string, to: string[]) => ({ kind: 'screen', label, to });
const srcRef = (label: string, f: any) => ({ kind: 'source', label: `${label} · ${f.rev} · DD ${f.dataDate}` });
const group = (label: string, ids: string[]) => (ids.length ? [{ label, count: ids.length, ids }] : []);
const MODULE: Record<string, string> = { riskimport: 'Risk · Register', qsra: 'Risk · Monte Carlo', riskworkshop: 'Drafts (F198) · risk workshop', weather: 'Risk · Weather windows', windows: 'Forensics · Windows',
  asbuilt: 'As-planned vs as-built', collapsed: 'Forensics · collapsed as-built', measuredmile: 'Forensics · measured mile', recovery: 'Scenarios · recovery', whatif: 'Scenarios · what-if' };
const TOOL: Record<string, string> = { riskimport: 'propose', qsra: 'analysis', riskworkshop: 'q', weather: 'q', windows: 'analysis', asbuilt: 'analysis', collapsed: 'analysis', measuredmile: 'analysis', recovery: 'propose', whatif: 'scenarios' };
const proposal = (summary: string, action: Record<string, any>, rows: any[]) => ({ id: 'fx' + Date.now(), status: 'pending', summary, action, editCount: rows.length, matches: [],
  edits: rows.map(r => ({ raw: true, activityId: r.id || '—', activityName: r.name || summary, field: r.field, before: r.before, after: r.after })) });

// the saved versions of the open project, oldest first, TIA copies left out (agent/answersApp.js reads them the same way)
async function revisionsOf(app: any, f: any, deps: ForensicDeps): Promise<any[]> {
  if (deps.revs) return deps.revs;
  try { const { loadRevisions } = await import('../analysis/forensics/revisions.ts'); return (await loadRevisions({ E: app.E, project: f.p, meta: { rev: f.rev, name: f.name }, startDate: f.startDate })).filter((r: any) => !r.tia); }
  catch (e) { bestEffort('chat forensics: saved versions')(e); return []; }
}
// fewer than two versions: the WF-T03 save-version action (answersApp.js actionDecide 'save_version' applies it)
function tooFew(app: any, revs: any[], f: any) {
  const text = tooFewVersions(revs.filter(r => r.key !== 'open').length, (revs[0] || {}).label || f.rev), refs = [screen('Projects · Import a version file', ['projects', 'home'])];
  if (!app.projSaveOpen) return reply(text.replace(/Accept below to save the open schedule as a version now, or i/, 'I'), { refs });
  const a = app.projActive ? app.projActive() : null, s = a ? `Save ${a.project.code} as a new version` : `Save ${f.name || 'the open schedule'} as a project`;
  return reply(text, { refs, proposal: proposal(s, { kind: 'save_version' }, [{ name: s, field: 'version', before: a ? a.cutoff.label : 'not saved', after: a ? 'next version' : 'new project, dated ' + f.dataDate }]) });
}
async function eventsOf(app: any, f: any, deps: ForensicDeps): Promise<any[]> {
  if (deps.events) return deps.events;
  try { return (await import('../analysis/forensics/stores.ts')).tiaStoreFor({ E: app.E, meta: { name: f.name } }).events() || []; } catch (e) { bestEffort('chat forensics: delay event log')(e); return []; }
}
const ctxOf = (app: any, deps: ForensicDeps) => deps.ctx || app.analysisCtx(app.renderVals());
const finishOfRev = (r: any): string => finishIso(r, finishActivity(r)) || '';

// ------------------------------------------------------------------ WF-T16 risk
const H: Record<string, (app: any, msg: string, f: any, deps: ForensicDeps, refs: any[]) => Promise<any>> = {
  async riskimport(app, _msg, f, deps, refs) {
    const { mapRegister, registerRow } = await import('../analysis/risk/registerMap.ts');
    let hit: any = null, first: any = null;
    for (const ref of refs) { const m = mapRegister(ref.sheets || [], f.p); if (m.ok) { hit = { ref, m }; break; } if (!first) first = { ref, m }; }
    if (!hit) {
      const s = first && (first.ref.sheets || [])[0], head = s ? ((s.rows || [])[0] || []).filter(Boolean).slice(0, 10).join(', ') : '';
      return reply(`**${first ? first.ref.name : 'The attached file'}** has no sheet whose header row names a risk title (or id) and a probability, so no risk can be read from it${head ? ` (first row: ${head})` : ''}. A register needs one row per risk with its probability, the impact in days (min / most likely / max, or one figure) and the affected activities.`);
    }
    const { m, ref } = hit, ctx = ctxOf(app, deps), C = await import('../analysis/risk/runState.ts'), st = C.riskState(ctx), have = new Set<string>(st.register.map((r: any) => r.id));
    const good = m.rows.filter((r: any) => !r.problems.length);
    const text = importText(m, ref.name, have), ids: string[] = [...new Set<string>(good.flatMap((r: any) => r.acts))];
    return reply(text, { matches: group('Activities the risks hit', ids), refs: [screen('Risk · Register', ['risk', 'register']), srcRef('Risk register ' + ref.name, f)],
      ...(good.length ? { proposal: proposal(`Enter ${good.length} risk${good.length === 1 ? '' : 's'} from ${ref.name} in the register`, { kind: 'fx_risks', rows: good.map((r: any) => registerRow(r, ref.name)), file: ref.name },
        good.map((r: any) => ({ id: r.id, name: r.title, field: 'risk', before: have.has(r.id) ? 'in the register' : '—', after: `${r.prob}% · ${r.o}/${r.ml}/${r.p} wd · ${r.acts.join(' ')}` }))) } : {}) });
  },
  async qsra(app, msg, f, deps, refs) {
    const ctx = ctxOf(app, deps);
    if (ctx.isDemo) return null; // the demo carries its own ranges and register
    const C = await import('../analysis/risk/runState.ts'), st = C.riskState(ctx), cfg = C.buildCfg(st, st.mode, f.p, ctx.cpm);
    if (Object.keys(cfg.inputs || {}).length || (cfg.events || []).length) return refs.length && app.agentAnalysis ? app.agentAnalysis(msg, null) : null; // something to simulate: the chat's Monte Carlo answer (analysisLive.js qsra); with files still attached it runs here, not the file read-out
    const U = await import('../analysis/risk/uncertainty.ts'), lo = 0.9, hi = 1.4, minDur = 3, ranges: Record<string, any> = U.expandTemplate(f.p, { lo, hi, minDur });
    const ids = Object.keys(ranges);
    if (!ids.length) return null; // no activity long enough: the existing answer says what to set
    const sched = app.schedule().cpm(f.p), { finishDayOf } = await import('../util/finishDay.js');
    const byId = new Map<string, any>(f.p.activities.map((a: any) => [a.id, a]));
    return reply(templateText({ n: ids.length, lo, hi, minDur, rev: f.rev, finish: dmy(addDaysIso(f.startDate, finishDayOf(sched.makespan))) }, f), {
      refs: [screen('Risk · Inputs', ['risk', 'inputs']), srcRef('Uncertainty template', f)],
      proposal: proposal(`Apply the uncertainty template to ${ids.length} activities and run the Monte Carlo`, { kind: 'fx_ranges', ranges },
        ids.slice(0, 40).map(id => ({ id, name: byId.get(id).name, field: 'range (wd)', before: String(ranges[id].ml), after: `O ${ranges[id].o} · ML ${ranges[id].ml} · P ${ranges[id].p}` }))) });
  },
  async riskworkshop(app, _msg, _f) {
    const [{ draftInputs }, { draftFacts }, { reviewDraft, anyKindOf }, R] = await Promise.all([import('./draftChat.ts'), import('../analysis/drafts/facts.ts'), import('../analysis/drafts/reviewDrafts.ts'), import('../analysis/risk/register.ts')]);
    const inputs = await draftInputs(app), fx = draftFacts({ revisions: inputs.revisions, contract: inputs.contract });
    if (!fx.ok) return reply(fx.error);
    const cur = prep(inputs.revisions[inputs.revisions.length - 1]), candidates = R.proposeRisks(cur.project, cur.cpm, null);
    const d = reviewDraft('risk-workshop', fx.value, { candidates, risks: inputs.risks || [] });
    if (!d.ok) return reply(d.error);
    const k = anyKindOf('risk-workshop')!, ids: string[] = [...new Set<string>(candidates.flatMap((c: any) => c.acts || []))];
    return reply(`Draft: ${k.title}. ${candidates.length} candidate risk${candidates.length === 1 ? '' : 's'} found in the schedule's own conditions (near-critical work, merge points, long durations, open ends, lags, constraints, resources); probability, impact and owner are left for the workshop. Open it in Drafts to edit or export (${k.formats.join(', ')}). Nothing enters the register until a row is accepted there (Risk · Register).\n\n${d.value.text}`,
      { template: 'draft', opens: [{ feature: 'F198', props: { kind: 'risk-workshop', text: d.value.text } }], matches: group('Activities the candidates name', ids.slice(0, 40)) });
  },
  async weather(app, msg, f, _deps, refs) {
    const lim = limitsIn(msg), sheet = refs.flatMap(r => (r.sheets || []).map((s: any) => ({ ref: r, s }))).map(x => ({ ...x, series: seriesOf(x.s.rows || [], f.startDate) })).find(x => x.series);
    if (sheet && lim) {
      const { weatherDowntime } = await import('../analysis/xlg/weather.ts'), sched = app.schedule().cpm(f.p);
      const words = scopeWords(msg), named = words.length ? namedAll(f.p, words) : [];
      const pool = named.length ? named : f.p.activities.filter((a: any) => a.status !== 'Complete' && a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS');
      const lo = sheet.series!.rows[0].day, hi = sheet.series!.rows[sheet.series!.rows.length - 1].day, inData = (a: any) => sched.EF[a.id] > lo && sched.ES[a.id] <= hi;
      const outside = pool.filter((a: any) => sched.ES[a.id] != null && !inData(a)), acts = pool.filter((a: any) => sched.ES[a.id] != null && inData(a)).map((a: any) => ({ id: a.id, op: 'all', start: sched.ES[a.id], end: sched.EF[a.id] }));
      let w: any; try { w = weatherDowntime({ acts, limits: [{ op: 'all', hs: lim.hs, wind: lim.wind }] as any, series: sheet.series!.rows }); } catch (e: any) { return reply(`The weather walk did not run: ${(e && e.message) || e}.`, { warn: true }); }
      const byId = new Map<string, any>(f.p.activities.map((a: any) => [a.id, a]));
      const rows = w.acts.map((a: any) => ({ ...a, name: byId.get(a.id).name, planned: a.end - a.start }));
      return reply(weatherText({ file: sheet.ref.name, limits: lim, rows, days: sheet.series!.rows.length, from: dmy(sheet.series!.from), to: dmy(sheet.series!.to), scope: named.length ? `the activities named "${words.said}"` : words.length ? `no activity is named "${words.said}", so every open activity` : 'every open activity',
        outside: outside.map((a: any) => a.id) }, f),
        { matches: group('Lose days to weather', rows.filter((r: any) => r.lost > 0).map((r: any) => r.id).slice(0, 40)), refs: [screen('Risk · Weather windows', ['risk', 'weather']), srcRef('Weather walk ' + sheet.ref.name, f)] });
    }
    let configured: { n: number; source: any } | null = null;
    try { const wx = (await import('../workspace/logic/chatWire.ts')).weatherOf(app); if (wx) configured = { n: Object.keys(wx.perAct).length, source: wx.source && wx.source.dataset }; } catch (e) { bestEffort('chat weather: weather records')(e); }
    return reply(weatherNeeds(f, { series: !!refs.length, configured }), { refs: [screen('Risk · Weather windows', ['risk', 'weather'])] });
  },
};
// a metocean sheet: a date column and an Hs and / or wind column -> { rows: [{ day, hs, wind }], from, to } (day = engine day from the start date)
function seriesOf(grid: any[][], startDate: string): { rows: Array<{ day: number; hs: number | null; wind: number | null }>; from: string; to: string } | null {
  for (let i = 0; i < Math.min(grid.length, 20); i++) {
    const h = (grid[i] || []).map(c => String(c == null ? '' : c).toLowerCase());
    const d = h.findIndex(c => /\b(?:date|day|time)\b/.test(c)), hs = h.findIndex(c => /\bhs\b|wave/.test(c)), wd = h.findIndex(c => /\bwind\b/.test(c));
    if (d < 0 || (hs < 0 && wd < 0)) continue;
    const rows: Array<{ day: number; hs: number | null; wind: number | null; iso: string }> = [];
    for (const r of grid.slice(i + 1)) {
      const iso = /^(\d{4}-\d{2}-\d{2})/.exec(String(r[d] == null ? '' : r[d]))?.[1] || (() => { const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(String(r[d] || '')); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; })();
      if (!iso) continue;
      const n = (j: number) => (j < 0 || r[j] === '' || r[j] == null || !Number.isFinite(+r[j]) ? null : +r[j]);
      rows.push({ day: daysBetweenIso(startDate, iso), hs: n(hs), wind: n(wd), iso });
    }
    if (rows.length) return { rows: rows.map(({ iso: _iso, ...x }) => x), from: rows[0].iso, to: rows[rows.length - 1].iso };
  }
  return null;
}
// "what do the lifts lose with Hs 1.5 m" -> ['lift']: the words before lose / lost, question words left out
const SCOPE_STOP = new Set(['what', 'how', 'much', 'many', 'days', 'day', 'do', 'does', 'did', 'will', 'would', 'the', 'our', 'all', 'and', 'activities', 'activity', 'works', 'work']);
const scopeWords = (msg: string): string[] & { said: string } => {
  const m = /([a-z][a-z -]*?)\s+(?:lose|lost|be\s+delayed)\b/i.exec(String(msg || '')), w = m ? m[1].toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 2 && !SCOPE_STOP.has(x)) : [];
  return Object.assign(w.map(x => x.replace(/(?:ies|s)$/, '')), { said: w.join(' ') });
};
const namedAll = (p: any, words: string[]) => p.activities.filter((a: any) => a.status !== 'Complete' && a.dur > 0 && words.every(x => String(a.name || '').toLowerCase().includes(x)));

// ------------------------------------------------------------------ WF-T19 forensics
Object.assign(H, {
  async windows(app: any, _msg: string, f: any, deps: ForensicDeps) {
    const revs = await revisionsOf(app, f, deps);
    if (revs.length < 2) { const base = tooFew(app, revs, f); return { ...base, text: '**Windows analysis:** no window can be read yet, so there is no finish slip to place between updates. ' + base.text }; }
    const W = await import('../analysis/forensics/windows.ts'), { revs: ok, skipped } = prepChain(revs);
    if (ok.length < 2) return reply(`**Windows analysis:** fewer than two saved versions can be scheduled (left out: ${skipped.join(', ')}), so there is no window and no finish slip to read.`, { warn: true });
    const events = await eventsOf(app, f, deps), list = W.windowList(ok);
    const rows = list.map((x: any) => { const p = W.windowPaths(x.A, x.B), ev = W.windowEvents(x.A, x.B, events, p);
      return { label: x.label, A: x.A.label, B: x.B.label, dd: x.dd, fA: x.fA, fB: x.fB, dF: x.dF, path: p.after.map((c: any) => c.id), entered: p.entered.map((c: any) => c.id), events: ev.map((e: any) => ({ id: e.id, title: e.title, onPath: e.onPath })) }; });
    const worst = rows.filter((x: any) => x.dF != null).sort((a: any, b: any) => b.dF - a.dF)[0];
    return reply(windowsText(rows, f, dmy, skipped), { matches: group(worst ? `Driving path, ${worst.label}` : 'Driving path', worst ? worst.path.slice(-12) : []), refs: [screen('Forensics · Windows', ['forensics', 'windows']), srcRef('Update windows', f)] });
  },
  async asbuilt(app: any, msg: string, f: any, deps: ForensicDeps) {
    const revs = await revisionsOf(app, f, deps), b = baselineRev(app, revs);
    if (!b && /\bplanned\b/i.test(msg) && /\bactual\b/i.test(msg)) {
      const planned = { label: 'Planned (progress removed)', project: stripProgress(f.p), startDate: f.startDate };
      const cur = { label: f.rev, project: f.p, startDate: f.startDate };
      let v: any; try { v = (await import('../analysis/forensics/asBuilt.ts')).asPlannedAsBuilt(planned, cur); }
      catch (e: any) { return reply(`**Planned vs actual variance:** the variance table could not be computed (${(e && e.message) || e}).`, { warn: true }); }
      return reply(asBuiltText(v, 'planned dates with progress removed (no baseline version is saved)', [], f, dmy), { matches: group('Slipped', v.slipped.slice(0, 12).map((r: any) => r.id)), opens: [{ feature: 'F112' }], refs: [srcRef('Planned vs actual variance', f)] });
    }
    if (!b) return tooFew(app, revs, f);
    const cur = revs[revs.length - 1];
    if (b.rev === cur) return reply(`The open version ${cur.label} is the baseline itself, so there is no as-built to compare. Open the latest update, or set an earlier version as the baseline.`);
    const { asPlannedAsBuilt } = await import('../analysis/forensics/asBuilt.ts'), v = asPlannedAsBuilt(b.rev, cur), slipped = new Set(v.slipped.map((r: any) => r.id));
    const events = (await eventsOf(app, f, deps)).map(e => { const named = [e.via, ...((e.fragnet && e.fragnet.ties) || []).flatMap((t: any) => [t.from, t.to])].filter(Boolean); return { id: e.id, title: e.title || '', ids: [...new Set<string>(named.filter(id => slipped.has(id)))] }; }).filter(e => e.ids.length);
    return reply(asBuiltText(v, `${b.rev.label} (${b.why})`, events, f, dmy), { matches: group('Slipped', v.slipped.slice(0, 12).map((r: any) => r.id)), opens: [{ feature: 'F112' }], refs: [srcRef('As-planned vs as-built', f)] });
  },
  async collapsed(app: any, msg: string, f: any, deps: ForensicDeps) {
    const events = await eventsOf(app, f, deps);
    if (!events.length) return reply('The delay event log of this project is empty, so there is nothing to collapse out of the as-built. Log the events first (Forensics · TIA, or attach the letters and ask "log these delay events"), insert their fragnets into the update, then ask again.', { refs: [screen('Forensics · TIA', ['forensics', 'tia'])] });
    const named = (msg.match(/\bEV-\d+\b/gi) || []).map(x => x.toUpperCase()), party = /\bcontractor\b/i.test(msg) ? 'contractor' : /\b(?:all|every)\s+(?:the\s+)?events?\b/i.test(msg) ? null : 'employer';
    const only = named.length ? (ev: any) => named.includes(ev.id) : party ? (ev: any) => ev.tag === party : null;
    const who = named.length ? named.join(', ') : party ? `the ${party === 'employer' ? 'employer (owner)' : 'contractor'} events of the log${/\b(?:owner|employer|client|contractor)\b/i.test(msg) ? '' : ' (no party named, so the employer\'s, as a but-for claim asks)'}` : 'every event of the log';
    const { collapse } = await import('../analysis/forensics/collapsed.ts'), r = collapse({ project: f.p, startDate: f.startDate, label: f.rev }, events, { only: only ?? undefined });
    if (!r.ok) return reply(r.reason === 'no-solve' ? 'The as-built model does not schedule (a loop or bad data), so it cannot be collapsed. Fix the logic first (say "run DCMA checks").'
      : `None of ${who} is in the as-built as activities (${(r.missing || []).map((e: any) => e.id).join(', ') || 'none picked'}), so there is nothing to subtract. Insert their fragnets into the update first (Forensics · TIA, Insert into an update), then ask again.`, { refs: [screen('Forensics · TIA', ['forensics', 'tia'])] });
    return reply(collapsedText(r, who, f, dmy), { matches: group('Taken out', r.removed.flatMap((e: any) => e.acts).slice(0, 40)), refs: [screen('Forensics · TIA', ['forensics', 'tia']), srcRef('Collapsed as-built', f)] });
  },
  async measuredmile(_app: any, msg: string, f: any, _deps: ForensicDeps, refs: any[]) {
    const M = await import('../analysis/forensics/measuredMile.ts'), rate = rateIn(msg);
    if (!refs.length) return reply(mileNeeds(null, ''), { refs: [srcRef('Measured mile', f)] });
    let last: any = null;
    for (const ref of refs) {
      const m = M.measuredMile(ref.sheets || [], { reference: M.referenceIn(msg), rate: rate ? rate.n : null });
      if (m.ok) return reply(mileText(m, ref.name, f, rate ? rate.text : ''), { refs: [srcRef('Measured mile ' + ref.name, f)] });
      last = { m, ref };
    }
    return reply(mileNeeds(last.m.reason === 'no-header' ? null : last.m, last.ref.name));
  },
  async recovery(app: any, msg: string, f: any, deps: ForensicDeps) {
    const p = f.p, r0 = prep({ project: p, startDate: f.startDate, label: f.rev }), fin = finishOfRev(r0), t: any = targetIn(msg);
    let target: { iso: string | null; wd?: number; why: string } | null = null;
    if (t && t.iso) target = { iso: t.iso, why: 'finish by ' + dmy(t.iso) };
    else if (t && t.days) { const cal = p.calendars[p.defaultCal], end = r0.cpm.makespan, n = t.unit === 'day' ? t.days : workingDaysIn(cal, Math.max(0, end - (t.unit === 'week' ? 7 : 30) * t.days), end);
      target = { iso: null, wd: n, why: `recover ${n} working day${n === 1 ? '' : 's'}${t.unit === 'day' ? '' : ` (${t.days} ${t.unit}${t.days === 1 ? '' : 's'} before the forecast finish)`}` }; }
    if (!target) {
      const revs = await revisionsOf(app, f, deps), b = baselineRev(app, revs);
      if (b && b.rev !== revs[revs.length - 1]) { const bf = finishOfRev(prep(b.rev)); target = { iso: bf, why: `hold the baseline finish (${b.rev.label}, ${b.why})` }; }
    }
    if (!target) return reply(`To build a recovery schedule I need the finish to hold: name the date ("recovery schedule to finish by ${dmy(fin)}") or the days ("recover 10 days"), or save a baseline version to hold its finish. The forecast finish now is ${dmy(fin)}.`, { refs: [srcRef('CPM', f)] });
    const needWd: number = (target.iso ? wdDiff(r0, target.iso, fin) : target.wd) || 0;
    const goal = target.iso;
    const cap = capIn(msg) || 0.2, crash = deps.crash || await crashOf(app).catch((e) => { bestEffort('chat recovery: crash slopes')(e); return []; });
    const x = needWd > 0 ? await cuts(p, r0, needWd, crash, cap) : { cuts: [], gainedWd: 0, residualWd: 0, by: 'cpm', cap };
    const tIso = goal || addWd(r0, fin, -needWd);
    const text = recoveryText({ ...x, target: { iso: tIso, why: target.why }, finish: fin, needWd }, f, dmy);
    if (!x.cuts.length) return reply(text, { refs: [srcRef('CPM', f)] });
    const edits = x.cuts.map((c: any) => ({ activityId: c.id, activityName: c.name, field: 'duration', before: c.before, after: c.after }));
    return reply(text, { matches: group('Shortened', x.cuts.map((c: any) => c.id)), refs: [screen('Scenarios', ['scenarios']), srcRef(x.by === 'crash' ? 'Crash to least cost' : 'CPM', f)],
      proposal: proposal(`Save the recovery schedule (${x.cuts.length} cut${x.cuts.length === 1 ? '' : 's'}, ${x.gainedWd} wd) as a scenario`, { kind: 'fx_scenario', items: [{ name: `Recovery to ${dmy(tIso)}`, edits, note: msg }] },
        x.cuts.map((c: any) => ({ id: c.id, name: c.name, field: 'duration', before: c.before, after: c.after }))) });
  },
  async whatif(app: any, msg: string, f: any) {
    const evs = whatIfEvents(msg), p = f.p, sched = app.schedule().cpm(p), notes: string[] = [], cases: any[] = [];
    if (!evs) return reply('No event of the question names an activity of the open schedule.', { warn: true });
    for (const ev of evs) {
      const acts = subjectActs(p, ev.subject);
      if (!acts.length) { notes.push(`"${ev.subject}": no open activity's name holds these words, so it is not modelled. Name the activity with # ("what if #A12 is ${ev.n} ${ev.unit}s late") and ask again.`); continue; }
      const edits: any[] = [], said: string[] = [];
      for (const a of acts) {
        const cal = p.calendars[a.cal || p.defaultCal] || p.calendars[p.defaultCal], es = sched.ES[a.id] || 0;
        const wd = ev.unit === 'day' ? ev.n : workingDaysIn(cal, es, es + (ev.unit === 'week' ? 7 * ev.n : 30 * ev.n));
        const e = Agent.resolveEditIntent(p, `Delay the start of #${a.id} by ${wd} days`);
        if (e.kind === 'unknown' || !e.ok || !e.proposal) { notes.push(`${a.id}: the edit rules could not delay its start (${(e.warnings || []).join(' ') || 'no edit'}).`); continue; }
        edits.push(...e.proposal.edits); said.push(`${a.id} start +${wd} wd`);
      }
      if (ev.unit !== 'day' && said.length) notes.push(`"${ev.text}": ${ev.n} ${ev.unit}${ev.n === 1 ? '' : 's'} read as the working days in ${ev.unit === 'week' ? 7 * ev.n : 30 * ev.n} calendar days from the activity's planned start${ev.unit === 'month' ? ' (a month = 30 calendar days)' : ''}.`);
      if (edits.length) cases.push({ name: ev.text.slice(0, 60), edits, said });
    }
    if (!cases.length) return reply(notes.join('\n') || 'No event of the question names an activity of the open schedule.', { warn: true });
    const single = cases.length;
    if (evs.both && cases.length > 1) cases.push({ name: 'All together', edits: cases.flatMap(c => c.edits), said: cases.flatMap(c => c.said) });
    const W = await import('../analysis/forensics/windows.ts'), r0 = prep({ project: p, startDate: f.startDate, label: 'Open schedule' }), f0 = finishOfRev(r0);
    const rows: any[] = [{ name: 'Open schedule (now)', finish: f0, deltaWd: 0, path: W.longestPath(r0), edits: [] }];
    for (const c of cases) {
      let r: any; try { r = prep({ project: Agent.applyEdits(p, c.edits), startDate: f.startDate, label: c.name }); } catch (e: any) { notes.push(`${c.name}: the copy does not schedule (${(e && e.message) || e}).`); continue; }
      const path = W.longestPath(r), on = new Set(path);
      rows.push({ name: c.name, finish: finishOfRev(r), deltaWd: wdDiff(r0, f0, finishOfRev(r)), path, via: [...new Set<string>(c.edits.map((e: any) => e.activityId))].filter(id => on.has(id)), edits: c.said });
    }
    return reply(whatIfText(rows, notes, f, dmy, single), { matches: group('Delayed', [...new Set<string>(cases.flatMap(c => c.edits.map((e: any) => e.activityId)))]), refs: [screen('Scenarios', ['scenarios']), srcRef('What-if copies', f)],
      proposal: proposal(`Save ${cases.length} what-if case${cases.length === 1 ? '' : 's'} as scenarios`, { kind: 'fx_scenario', items: cases.map(c => ({ name: 'What-if: ' + c.name, edits: c.edits, note: msg })) },
        cases.map(c => ({ name: c.name, field: 'scenario', before: '—', after: c.said.join('; ') }))) });
  },
});
const RATE = /\b(?:at|rate\s+(?:of\s+)?|@)\s*([A-Z]{3}\s*|[$£€]\s*)?(\d+(?:\.\d+)?)\s*(?:\/|per|an?)\s*(?:man[- ]?)?(?:hours?|h|hr)\b/i;
const rateIn = (msg: string) => { const m = RATE.exec(String(msg || '')); return m ? { n: +m[2], text: `${(m[1] || '').trim()}${m[1] ? ' ' : ''}${m[2]} per hour` } : null; };
const workingDaysIn = (cal: any, from: number, to: number): number => Math.max(1, detachedSchedule.wdBetween(cal, from, to)); // the working days of a calendar span (engine days)
const addWd = (r: any, iso: string, n: number): string => { let d = iso, k = 0; const step = n < 0 ? -1 : 1; while (k < Math.abs(n)) { d = addDaysIso(d, step); if ((wdDiff(r, iso, d) ?? 0) * step > k) k++; } return d; };
async function crashOf(app: any): Promise<any[]> { const ctx = app.analysisCtx(app.renderVals()); if (ctx.isDemo) return []; return (await import('../analysis/timecost/model.ts')).crashSlopes(ctx); }
// the cuts: crash to least cost when Time-Cost has slopes, else shortest-first cuts of open critical work capped at `cap` of each duration
async function cuts(p: any, r0: any, needWd: number, crash0: any[], cap: number): Promise<any> {
  const crash = (crash0 || []).filter(c => c.slope != null && c.maxCutWd > 0), byId = new Map<string, any>(p.activities.map((a: any) => [a.id, a]));
  const finWd = (q: any): number | null => { try { return wdDiff(r0, finishOfRev(r0), finishOfRev(prep({ ...r0, project: q, cpm: undefined, byId: undefined }))); } catch { return null; } };
  if (crash.length) {
    const { crashLeastCost } = await import('../analysis/reports/pack.ts'), r: any = crashLeastCost({ solveCPM: detachedSchedule.cpm }, p, crash, needWd);
    if (r.ok && r.cuts.length) {
      const slope = new Map<string, number>(crash.map(c => [c.id, c.slope])), gained = -(finWd(r.project) ?? 0);
      return { by: 'crash', cap, cost: Math.round(r.cost * 100) / 100, gainedWd: gained, residualWd: Math.max(0, needWd - gained),
        cuts: r.cuts.map((c: any) => ({ id: c.id, name: c.name, before: byId.get(c.id).dur, after: byId.get(c.id).dur - c.wd, days: c.wd, cost: Math.round(c.wd * (slope.get(c.id) ?? 0) * 100) / 100 })).sort((a: any, b: any) => a.cost / a.days - b.cost / b.days) };
    }
  }
  let q = p, cur = detachedSchedule.cpm(p), gained = 0;
  const order = new Map<string, number>(p.activities.map((a: any, i: number) => [a.id, i]));
  const cut = new Map<string, number>();
  while (gained < needWd && cur.ok) {
    const room = (a: any) => Math.floor(a.dur * cap) - (cut.get(a.id) || 0);
    const cand = q.activities.filter((a: any) => a.status !== 'Complete' && a.status !== 'Active' && a.kind !== 'LOE' && a.kind !== 'WBS' && !a.tia && a.dur > 1 && cur.TF[a.id] != null && cur.TF[a.id] <= 0 && room(byId.get(a.id)) > 0)
      .sort((a: any, b: any) => b.dur - a.dur || String(a.id).localeCompare(String(b.id)));
    let moved = false;
    for (const a of cand) {
      const next = { ...q, activities: q.activities.map((x: any) => (x.id === a.id ? { ...x, dur: x.dur - 1 } : x)) }, n = detachedSchedule.cpm(next);
      if (!n.ok || n.makespan >= cur.makespan) continue;
      q = next; cur = n; cut.set(a.id, (cut.get(a.id) || 0) + 1); gained = -(finWd(q) ?? 0); moved = true; break;
    }
    if (!moved) break;
  }
  return { by: 'cpm', cap, gainedWd: gained, residualWd: Math.max(0, needWd - gained),
    cuts: [...cut.entries()].map(([id, d]) => ({ id, name: byId.get(id).name, before: byId.get(id).dur, after: byId.get(id).dur - d, days: d })).sort((a, b) => b.days - a.days || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)) };
}

function lastRecord(app: any): any {
  const msgs = (((app || {}).state || {}).agent || {}).msgs || [];
  for (let i = msgs.length - 1; i >= 0; i--) { const x = msgs[i]; if (x && x.role === 'agent' && x.record && x.record.key) return x.record; }
  return null;
}
function stripProgress(p: any): any {
  return { ...p, activities: (p.activities || []).map((a: any) => {
    if (a.status !== 'Complete' && a.status !== 'Active') return a;
    const b = { ...a };
    delete b.actStart; delete b.actFinish; delete b.remain; delete b.actCost; delete b.status;
    return b;
  }) };
}
function packed(key: string, m: string, f: any, r: any): ForensicTurnResult {
  return { key, tool: TOOL[key] || 'q', reply: { ...r, record: { v: 1, key, module: MODULE[key] || 'Drafts', q: m, rev: f.rev, dataDate: f.dataDate, ids: [], state: 'ok' } } };
}
async function candidateRisks(f: any): Promise<any[]> {
  const cur = prep({ project: f.p, startDate: f.startDate, label: f.rev });
  const { proposeRisks } = await import('../analysis/risk/register.ts');
  return proposeRisks(cur.project, cur.cpm, null);
}

export async function forensicTurn(app: any, msg: any, refs: any[] = [], deps: ForensicDeps = {}): Promise<ForensicTurnResult | null> {
  const m = String(msg || '').trim(), p = app.project;
  if (!m || m.startsWith('@') || !p || !(p.activities || []).length || !app.baseline) return null;
  let key = riskRoute(m, refs) || forensicRoute(m, refs);
  const prev = lastRecord(app), f0 = () => factsOf(app);
  if (!key && reviewIntent(m) === 'baseline-package') {
    const d = await import('./draftChat.ts').then(mod => mod.draftReply(app, m));
    if (d) { const f = f0(); return { key: 'draft', tool: 'q', reply: { ...d, record: { v: 1, key: 'draft', module: 'Drafts', q: m, rev: f.rev, dataDate: f.dataDate, ids: [], state: 'ok' } } }; }
  }
  if (!key && /\bcontingency\b/i.test(m) && /\bhold\b/i.test(m)) {
    const f = f0();
    return packed('qsra', m, f, reply(`**Contingency to hold:** 0 extra days. No duration range and no accepted risk is set on ${f.rev}, so there is no P80 finish yet and no contingency gap between P50 and P80. Accept the uncertainty template (or load a risk register); the contingency is then the P80 finish minus the P50 finish, in working days.`, { refs: [screen('Risk · Monte Carlo', ['risk', 'results']), srcRef('Uncertainty template', f)] }));
  }
  if (!key && /\bno activity linked\b/i.test(m)) {
    const f = f0(), all = await candidateRisks(f), bare = all.filter(c => !(c.acts || []).length);
    const text = `**Risks with no activity linked yet.** ${bare.length ? bare.length + ' candidate risks have no activity linked: ' + bare.map(c => c.id + ' ' + c.title).join('; ') + '.' : 'None of the ' + all.length + ' candidate risks from the schedule is unlinked: each names at least one activity.'} The Excel register was not attached on this turn, so none of its rows is linked to an activity yet.`;
    return packed('riskimport', m, f, reply(text, { refs: [screen('Risk · Register', ['risk', 'register']), srcRef('Risk candidates', f)] }));
  }
  if (!key && /\bthree biggest\b/i.test(m)) {
    const f = f0(), all = await candidateRisks(f);
    const rank = (c: any) => c.kind === 'drag' ? 0 : c.kind === 'long duration' ? 1 : c.kind === 'deadline squeeze' ? 2 : 9;
    const top = [...all].sort((a, b) => rank(a) - rank(b) || (b.acts || []).length - (a.acts || []).length || String(a.id).localeCompare(String(b.id))).slice(0, 3);
    const lines = ['**Three biggest risks** on ' + f.rev + ' (the ones that hold the finish, then the longest work).'];
    if (!top.length) lines.push('The schedule shows none of the risk conditions the rules look for, so there is no biggest three to mark.');
    else top.forEach((c, i) => lines.push((i + 1) + '. ' + c.id + ' ' + c.title + ': ' + c.text));
    lines.push('Probability and owner stay for the workshop. Nothing enters the register until a row is accepted.');
    return packed('riskworkshop', m, f, reply(lines.join('\n'), { matches: group('Activities the three name', top.flatMap(c => c.acts || []).slice(0, 40)) }));
  }
  if (!key && /^\s*export it\b/i.test(m) && prev && prev.key === 'asbuilt') {
    const f = f0();
    return packed('asbuilt', m, f, reply('**Export:** the planned versus actual variance table exports to Excel (xlsx). Open As-planned vs as-built and use the Excel export, or keep this table.', { refs: [screen('As-planned vs as-built', ['forensics', 'asbuilt']), srcRef('Planned vs actual variance', f)] }));
  }
  if (!key && /\bhow many days\b/i.test(m) && /\brecover/i.test(m)) key = 'recovery';
  if (!key) return null;
  if (key !== 'whatif' && key !== 'recovery') { const e = Agent.resolveEditIntent(p, m); if (e.kind !== 'unknown' && e.ok) return null; } // an edit the rules can make stays an edit (one with no scope is answered here)
  const f = factsOf(app), r = await H[key](app, m, f, deps, refs || []);
  return r ? { key, tool: TOOL[key], reply: { ...r, record: { v: 1, key, module: MODULE[key], q: m, rev: f.rev, dataDate: f.dataDate, ids: [], state: 'ok' } } } : null;
}

// ------------------------------------------------------------------ Accept
export async function forensicDecide(app: any, msgT: any, accept: boolean, prop: any, by = 'planner'): Promise<void> {
  const set = (status: string) => app.setState((s: any) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((x: any) => (x.t === msgT ? { ...x, proposal: { ...x.proposal, status } } : x)) } }));
  const say = (text: string, warn = false) => app.agentPush({ role: 'agent', text, chips: [], mode: 'rules', ...(warn ? { warn: true } : {}) });
  if (by !== 'planner') { say('This needs your own Accept: an agent or an automatic apply never changes the register, the risk inputs or the scenarios.', true); return; }
  if (!accept) { set('rejected'); say('Proposal rejected. Nothing changed.'); return; }
  const a = prop.action;
  if (a.kind === 'fx_scenario') {
    const { addScenario } = await import('../workspace/logic/chatWire.ts'), names: string[] = [];
    for (const it of a.items) { const e = addScenario(app, { name: it.name, project: Agent.applyEdits(app.project, it.edits), note: it.note }); names.push(e.name); }
    set('accepted'); say(`Saved as ${names.length === 1 ? 'a scenario' : names.length + ' scenarios'}: ${names.join(', ')}. The open schedule is not changed; compare them in Scenarios (F153) or export the comparison to Excel.`); return;
  }
  const ctx = app.analysisCtx(app.renderVals()), C = await import('../analysis/risk/runState.ts');
  if (a.kind === 'fx_risks') {
    const rs = C.regStore(ctx), before = C.riskState(ctx).register, ids = new Set(app.project.activities.map((x: any) => x.id));
    const write = (list: any[]) => { if (rs) rs.replace(list); else ctx.setAn('risk', { register: list }); };
    const next = [...before.filter((r: any) => !a.rows.some((x: any) => x.id === r.id)), ...a.rows];
    const { validateRisk } = await import('../analysis/risk/register.ts'), bad = a.rows.map((r: any) => validateRisk(r, ids)).filter(Boolean);
    if (bad.length) { say(`Not entered: ${bad.join('; ')}. Nothing changed.`, true); return; }
    try { write(next); } catch (e: any) { say(`Not entered: the register could not be saved (${(e && e.message) || e}). Nothing changed.`, true); return; }
    if (app.histSide) app.histSide('Accept', { undo: () => write(before), redo: () => write(next) });
    set('accepted'); say(`Entered ${a.rows.length} risk${a.rows.length === 1 ? '' : 's'} from ${a.file} in Risk · Register (${a.rows.map((r: any) => r.id).join(', ')}), as accepted risks${rs ? '' : ' for this session (the schedule is not saved as a project version, so the register is not kept after a reload)'}. Undo takes them back as one step. Ask "what is the P80 finish?" to run the Monte Carlo with them.`);
    return;
  }
  if (a.kind === 'fx_ranges') {
    const before = C.riskState(ctx).inputs || {}, next = { ...before, ...a.ranges };
    if (!C.saveInputs(ctx, next)) { say('Not applied: the risk inputs could not be saved (read-only version or storage full). Nothing changed.', true); return; }
    if (app.histSide) app.histSide('Accept', { undo: () => C.saveInputs(app.analysisCtx(app.renderVals()), before), redo: () => C.saveInputs(app.analysisCtx(app.renderVals()), next) });
    set('accepted'); say(`Applied the uncertainty template to ${Object.keys(a.ranges).length} activities in Risk · Inputs. Undo takes the ranges back. Running the Monte Carlo now.`);
    await new Promise<void>(res => app.setState((s: any) => s, res)); // the saved ranges are in state before the run reads them
    const an = await app.agentAnalysis('Run the Monte Carlo: P50, P80 and P90 finish', null);
    if (an) app.agentPush(an); else say('The simulation did not answer here: open Risk · Simulation results and press Run.', true);
  }
}
