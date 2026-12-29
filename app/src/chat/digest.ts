// The schedule digest a server-model or Compare turn carries (docs/architecture/chat-contract.md v1.1 `context`, WF-T05): the numbers the
// app shows for the open schedule, so a credits / own-key / Compare answer about "this schedule" can be right. Nothing is recomputed in a
// new way: the CPM is the one on screen (app.cpmForView), the finish is the header's finish text (App._finishKpi), DCMA is runHealth with
// the active metric set and profile (as runDcmaChecks), SPI / CPI are the Dashboard tiles (workspace/logic/indicators.js), activity dates
// follow the plugin host's cpmRows (start = day ES, finish = day EF - 1). Deterministic: the same input gives the same context.
//
// Contract
//   buildDigest({ project, cpm, startDate, dataDate, unit, finish, finishNote, findings, dcmaSet, dcmaBlocked, evm, question, refs }) -> Context
//       unit: the app's duration / float unit (app.unit(): 'wd' on a working-day calendar, else 'd'), as the chat's own answers say it
//       pure, no DOM; project / cpm may be missing (then only refs, or null when there is nothing at all)
//   namedIds(project, question)  -> [id]   the activities the question names (#ids, ids, names), the chat's own mention parser (collectChips)
//   refsOf(refs)                 -> [{ name, kind, text }]   chat references as the contract carries them; accepts that shape or the
//       Home composer's { name, size, sheets: [{ name, rows }] } (workspace/logic/chatRefs.js); at most REFS_MAX, text cut at REF_TEXT_MAX
//   capContext(ctx, cap)         -> ctx    shrinks refs text, named, critical path and failing checks until the UTF-8 JSON fits `cap`
//   contextBytes(ctx)            -> n      UTF-8 JSON bytes (what the server measures)
//   chatContext(app, question)   -> Promise<Context | null>   the adapter: reads the open schedule from the App; never throws (null)
// Context = { schedule?: { name, dataDate, startDate, unit, activities, links, finish, finishNote, criticalPath, criticalCount, dcma, evm?, named },
//             refs?: [{ name, kind, text }] }; it never carries keys or credentials.
import { collectChips } from '../agent/agent.js';
import { runHealth, dcmaHealthScore, dcmaSummary, schemeLabel } from '../agent/dcma.js';
import { loopBlock } from '../analysis/quality/integrity.ts';
import { isoAddDays } from '../util/dates.ts';
import { bestEffort } from '../util/safe.ts';

import { actFinishDay, actStartDay } from '../util/finishDay.js';
export const CONTEXT_CAP = 24 * 1024;
export const NAMED_MAX = 20, CRIT_MAX = 200, FAILING_MAX = 8, REFS_MAX = 5, REF_TEXT_MAX = 4000;

export interface DigestRef {
  name: string;
  kind: string;
  text: string;
}

export interface DigestContext {
  schedule?: Record<string, any>;
  refs?: DigestRef[];
}

export const contextBytes = (ctx: unknown): number => new TextEncoder().encode(JSON.stringify(ctx)).length;
const isCrit = (c: any, id: string): boolean => !!(c && (c.critical ? (c.critical.has ? c.critical.has(id) : c.critical[id]) : c.TF && c.TF[id] === 0));
const solved = (c: any): boolean => !!(c && c.ok !== false && c.ES && c.EF);

export function namedIds(project: any, question?: string | null): string[] {
  if (!project || !Array.isArray(project.activities) || !String(question || '').trim()) return [];
  const p = project.resources ? project : { ...project, resources: [] };
  const ids = collectChips(p, String(question)).filter((c: any) => c.kind === 'activity').map((c: any) => String(c.id));
  return [...new Set(ids)].slice(0, NAMED_MAX);
}

function activityRow(a: any, cpm: any, startDate: string | null) {
  const has = solved(cpm) && cpm.ES[a.id] != null, day = (n: number | null | undefined) => (n == null || !startDate ? null : isoAddDays(startDate, n));
  return { id: a.id, name: a.name || '', dur: a.dur || 0,
    start: has ? day(actStartDay(a, cpm.ES[a.id])) : null, finish: has ? day(actFinishDay(a, cpm.EF[a.id])) : null,
    totalFloat: has && cpm.TF && Number.isFinite(cpm.TF[a.id]) ? cpm.TF[a.id] : null, critical: has ? isCrit(cpm, a.id) : null,
    preds: (a.preds || []).map((p: any) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })) };
}

function dcmaOf(findings: any, set: string | null, blocked: string | null) {
  if (blocked) return { blocked: String(blocked) };
  if (!Array.isArray(findings)) return null;
  const c = dcmaSummary(findings);
  const failing = findings.filter((f: any) => f.status === 'fail').map((f: any) => ({ no: f.no ?? null, title: f.title || '', text: f.message || f.text || '' }));
  return { score: dcmaHealthScore(findings), pass: c.pass || 0, warn: c.warn || 0, fail: c.fail || 0, set: set || null, failing: failing.slice(0, FAILING_MAX) };
}

const sheetText = (s: any): string => '## ' + (s.name || '') + ' (' + (s.rows || []).length + ' rows)\n' + (s.rows || []).map((r: any) => (r || []).join(' | ')).join('\n');
export function refsOf(refs: any): DigestRef[] {
  return (Array.isArray(refs) ? refs : []).filter((r: any) => r && r.name).slice(0, REFS_MAX).map((r: any) => {
    const text = typeof r.text === 'string' ? r.text : (r.sheets || []).map(sheetText).join('\n\n');
    const cut = text.length > REF_TEXT_MAX;
    return { name: String(r.name), kind: r.kind ? String(r.kind) : r.sheets ? 'table' : 'text', text: cut ? text.slice(0, REF_TEXT_MAX) + '\n[cut: ' + (text.length - REF_TEXT_MAX) + ' more characters not sent]' : text };
  }).filter(r => r.text.trim());
}

export function buildDigest({ project, cpm, startDate = null, dataDate = null, unit = 'd', finish = null, finishNote = null, findings = null, dcmaSet = null, dcmaBlocked = null, evm = null, question = '', refs = [] }: Record<string, any> = {}): DigestContext | null {
  const out: DigestContext = {};
  const acts = project && Array.isArray(project.activities) ? project.activities : null;
  if (acts && acts.length) {
    const crit = solved(cpm) ? acts.filter((a: any) => isCrit(cpm, a.id)).map((a: any) => a.id) : [];
    const byId = new Map<string, any>(acts.map((a: any) => [a.id, a]));
    out.schedule = {
      name: project.name || '', dataDate: dataDate || null, startDate: startDate || null, unit: unit === 'wd' ? 'wd' : 'd',
      activities: acts.length, links: acts.reduce((n: number, a: any) => n + (a.preds || []).length, 0),
      finish: finish || (solved(cpm) && startDate ? isoAddDays(startDate, cpm.makespan > 0 ? Math.ceil(cpm.makespan) - 1 : 0) : null), finishNote: finishNote || null,
      criticalPath: crit.slice(0, CRIT_MAX), criticalCount: crit.length,
      dcma: dcmaOf(findings, dcmaSet, dcmaBlocked),
      ...(evm ? { evm: { spi: evm.spi ?? null, cpi: evm.cpi ?? null, note: evm.note || null } } : {}),
      named: namedIds(project, question).map(id => activityRow(byId.get(id), cpm, startDate)),
    };
  }
  const r = refsOf(refs);
  if (r.length) out.refs = r;
  return out.schedule || out.refs ? capContext(out) : null;
}

const SHRINK: Array<(c: DigestContext) => DigestContext> = [
  (c) => (c.refs ? { ...c, refs: c.refs.map(r => ({ ...r, text: r.text.slice(0, 1000) })) } : c),
  (c) => (c.schedule ? { ...c, schedule: { ...c.schedule, named: c.schedule.named.slice(0, 5), criticalPath: c.schedule.criticalPath.slice(0, 50) } } : c),
  (c) => { const { refs, ...rest } = c; return refs ? rest : c; },
  (c) => (c.schedule ? { ...c, schedule: { ...c.schedule, named: c.schedule.named.slice(0, 1), criticalPath: c.schedule.criticalPath.slice(0, 10), dcma: c.schedule.dcma && c.schedule.dcma.failing ? { ...c.schedule.dcma, failing: c.schedule.dcma.failing.slice(0, 3) } : c.schedule.dcma } } : c),
  (c) => (c.schedule ? { schedule: { ...c.schedule, name: String(c.schedule.name).slice(0, 120), named: [], criticalPath: [] } } : c),
];
export function capContext(ctx: DigestContext, cap = CONTEXT_CAP): DigestContext | null {
  let c = ctx;
  for (const s of SHRINK) { if (contextBytes(c) <= cap) return c; c = s(c); }
  return contextBytes(c) <= cap ? c : null;
}

const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
async function evmOf(app: any) {
  const inp = app.indicatorInputs ? app.indicatorInputs() : null;
  if (!inp) return null;
  const { indicatorTiles } = await import('../workspace/logic/indicators.js');
  const tiles = indicatorTiles(inp), t = (k: string) => tiles.find((x: any) => x.key === k);
  const spi = t('spi'), cpi = t('cpi'), val = (x: any) => (x && x.state === 'ok' ? Number(x.value) : null);
  const notes = [spi, cpi].filter((x: any) => x && x.state !== 'ok').map((x: any) => x.label + ': ' + x.note);
  return { spi: val(spi), cpi: val(cpi), note: notes.length ? notes.join('; ') : null };
}

export async function chatContext(app: any, question?: string): Promise<DigestContext | null> {
  try {
    const p = app && app.project, refs = (app && app.state && app.state.homeRefs) || [];
    if (!p || !Array.isArray(p.activities) || !p.activities.length) return buildDigest({ refs });
    const cpm = app.cpmForView ? app.cpmForView() : app.baseline;
    const active = app.projActive ? app.projActive() : null;
    let findings = null, dcmaSet = null, dcmaBlocked = null;
    const blocked = loopBlock(p);
    if (blocked) dcmaBlocked = blocked.text;
    else if (solved(cpm)) { // as runDcmaChecks (state/scenarios.js), without its side effects; a check that cannot run leaves DCMA out, not the facts
      try { const scheme = app.activeScheme ? app.activeScheme() : undefined; dcmaSet = scheme ? schemeLabel(scheme) : null; findings = runHealth(p, cpm, scheme, app.healthOpts ? app.healthOpts() : {}); }
      catch (e) { findings = bestEffort('chat context: DCMA left out of the facts')(e) || null; }
    }
    const kpi = app._finishKpi || null;
    return buildDigest({ project: p, cpm, startDate: app.startUTC ? isoOf(app.startUTC()) : null, unit: app.unit ? app.unit() : 'd',
      dataDate: (active && active.cutoff && active.cutoff.cutoff_date) || null,
      finish: kpi ? String(kpi.value || '') || null : null, finishNote: kpi && kpi.sub ? String(kpi.sub) : null,
      findings, dcmaSet, dcmaBlocked, evm: await evmOf(app), question, refs });
  } catch (e) {
    return bestEffort('chat context: the turn goes without schedule facts; the model then says "not in the schedule"')(e) || null;
  }
}
