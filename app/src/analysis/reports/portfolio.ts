// F34 portfolio rows, F35 submittal gate, F36 progress proposals (accept-then-write).
// Plain JS: node tests import it; screens call it with the engine module E.
import { runHealth, dcmaHealthScore, CHECK_ID, CAT_KEY } from '../../agent/dcma.js';
import { makeSnapshot, failedSnapshot } from '../../portfolio/schema.ts';
import { bandText } from '../quality/metrics.js';
import { score as riskScore } from '../risk/register.js';
import { isoAddDays as isoAdd } from '../../util/dates.ts'; // CODE-17
import { wasmReportsPortfolioScoreSub, wasmReportsPortfolioTopRisks } from '../../engine/analysisWasmBridge.ts';

export type RagStatus = 'red' | 'amber' | 'green';
export type SubmittalDisposition = 'Pass' | 'Conditional' | 'Return';
export type RouteDecision = 'approved' | 'returned' | 'rejected';

export interface ScoreVersionResult {
  ok: boolean;
  error?: string;
  cpm?: any;
  findings?: any[];
  score?: number | null;
  finish?: number;
  cal?: any;
  next?: { id: string; name: string; date: string | null; tf: number | null } | null;
}

export interface HardStopRule {
  check: string;
  label: string;
}

export interface SubmittalGates {
  name: string;
  minScore: number;
  hardStops: HardStopRule[];
  categoryMin: Record<string, number>;
}

export interface SubmittalDeficiency {
  check: string;
  status: string;
  message: string;
  threshold: string | null;
  value: string | null;
  ids: string[];
  more: number;
  hardStop: boolean;
}

export interface SubmittalScoreResult {
  score: number;
  categories: Record<string, number | null>;
  hard: Array<HardStopRule & { f: any }>;
  lowCats: Array<{ k: string; v: number; min: number }>;
  disposition: SubmittalDisposition;
  deciding: string;
  deficiencies: SubmittalDeficiency[];
}

export interface RouteStep {
  role: string;
  name: string;
  decision: RouteDecision | null;
  at: string | null;
}

export interface SubmittalRecord {
  id: string;
  rev: string;
  file: string | null;
  scheme: string;
  received: string;
  party: string;
  receivedBy: string;
  route: RouteStep[];
  score: number;
  categories: Record<string, number | null>;
  disposition: SubmittalDisposition;
  deciding: string;
  res: SubmittalScoreResult;
}

export interface ProgressProposal {
  id: string;
  name: string;
  now: number;
  prop: number;
  var: number;
  from: string;
  notDue: boolean;
}

export type ProposalsWithSkipped = ProgressProposal[] & {
  skipped: Array<{ id: string; reason: 'unknown' | 'percent' }>;
};

const DAY = 86400000;
export { isoAdd };
// a version saved without a start date opens on the app's default start (App.jsx state.startDate)
export const DEFAULT_START = '2024-07-15';
export const dmy = (iso: string | null | undefined): string => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—');

// ---------- quality of one version ----------
export function scoreVersion(E: any, project: any, startDate?: string | Date | null): ScoreVersionResult {
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return { ok: false, error: cpm.error };
  const findings = runHealth(project, cpm);
  const acts = project.activities;
  const cal = project.calendars[project.defaultCal] || Object.values(project.calendars)[0];
  const first = acts.find((a: any) => !(a.preds || []).length);
  const ms = acts.filter((a: any) => a.dur === 0 && a !== first && a.status !== 'Complete' && cpm.ES[a.id] != null)
    .sort((a: any, b: any) => cpm.ES[a.id] - cpm.ES[b.id]);
  const next = ms[0] || null;
  return {
    ok: true, cpm, findings, score: dcmaHealthScore(findings), finish: cpm.makespan, cal,
    next: next ? { id: next.id, name: next.name, date: startDate ? isoAdd(typeof startDate === 'string' ? startDate : startDate.toISOString().slice(0, 10), cpm.ES[next.id]) : null, tf: cpm.TF ? cpm.TF[next.id] : null } : null,
  };
}

// US-PD01 · risk and milestone columns of the portfolio table.
// An open risk (register status not 'closed') whose score (probability band × impact band, register.js score, 1–25) reaches
// TOP_RISK_SCORE counts as a top risk: 15 is where the heat map turns red.
export const TOP_RISK_SCORE = 15;
// records: the register rows of one version (kind 'risk'). post: score the post-mitigation values.
export function topRiskCount(records: any[] | null | undefined, threshold = TOP_RISK_SCORE, post = false): { top: number; open: number; threshold: number } {
  const list = records || [];
  if (list.length > 0) {
    const isClosed = new Uint8Array(list.length);
    const scores = new Float64Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || r.status === 'closed') { isClosed[i] = 1; } else { scores[i] = riskScore(r, post); }
    }
    const raw = wasmReportsPortfolioTopRisks(isClosed, scores, threshold);
    if (raw) return { top: raw[0], open: raw[1], threshold };
  }
  const open = list.filter(r => r && r.status !== 'closed');
  return { top: open.filter(r => riskScore(r, post) >= threshold).length, open: open.length, threshold };
}
// Days from the version's data date to the next open milestone (calendar days; negative = already past the data date); null without either.
export function daysToNext(snap: any): number | null {
  const d = snap && snap.next && snap.next.date, dd = snap && snap.version && snap.version.dataDate;
  if (!d || !dd) return null;
  return Math.round((Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(dd).slice(0, 10) + 'T00:00:00Z')) / DAY);
}

export function rag(score: number | null | undefined, slipWd: number): RagStatus {
  if (score == null) return 'amber';
  if (score < 70 || slipWd > 10) return 'red';
  if (score < 80 || slipWd > 0) return 'amber';
  return 'green';
}

// row: store project row; versions: [{ cutoff, project, startDate }] oldest → newest; sim: { p80, exposure } or null.
export function portfolioRow(E: any, row: any, versions: any[], sim?: { p80?: any; exposure?: any } | null): any {
  const scored = versions.map(v => ({ v, s: scoreVersion(E, v.project, v.startDate || DEFAULT_START) })).filter(x => x.s.ok);
  if (!scored.length) return { ...failedSnapshot(row, 'no version solves'), id: row.id, row };
  const last = scored[scored.length - 1], base = scored[0];
  const lFin = last.s.finish ?? 0, bFin = base.s.finish ?? 0;
  const slipWd = E.wdBetween ? E.wdBetween(last.s.cal, Math.min(bFin, lFin), Math.max(bFin, lFin)) * Math.sign(lFin - bFin) : lFin - bFin;
  // Snapshot shape: src/portfolio/schema.js; id, row and from are kept for the screen.
  return {
    ...makeSnapshot({
      projectId: row.id, code: row.code, name: row.name, sub: last.v.project.activities.length + ' activities · ' + (row.kind === 'demo' ? 'demo' : row.industry || 'project'),
      status: row.archived_at ? 'archived' : 'active', version: { id: last.v.cutoff.id, label: last.v.cutoff.label, dataDate: last.v.cutoff.cutoff_date },
      score: last.s.score, trend: scored.map(x => x.s.score), slipWd, next: last.s.next,
      p80: sim ? sim.p80 : null, exposure: sim ? sim.exposure ?? null : null, updatedAt: row.updated_at, rag: rag(last.s.score, slipWd),
    }),
    id: row.id, row, from: { rev: last.v.cutoff.label, at: last.v.cutoff.cutoff_date },
  };
}
const RAG_ORDER: Record<string, number> = { red: 0, amber: 1, green: 2 };
export const sortRows = <T extends Record<string, any>>(rows: T[]): T[] => [...rows].sort((a, b) => (RAG_ORDER[a.rag] - RAG_ORDER[b.rag]) || ((b.slipWd || 0) - (a.slipWd || 0)));

// Column sort (T-56-03): each key reads a comparable value off a display row; unreadable rows and missing values go last.
const num = (x: unknown): number | null => { const v = parseFloat(String(x ?? '').replace('−', '-')); return isFinite(v) ? v : null; };
const ymd = (d: unknown): string | null => (d ? String(d).replace(/^(\d\d)\/(\d\d)\/(\d{4})(.*)$/, '$3$2$1$4') : null);
const SORTS: Record<string, (r: any) => string | number | null> = { name: r => String(r.name).toLowerCase(), score: r => num(r.score), slip: r => num(r.slip), p80: r => ymd(r.p80), at: r => ymd(r.at), rag: r => RAG_ORDER[r.rag] ?? null };
export const sortBy = <T extends { error?: any }>(rows: T[], key: string, dir: number): T[] => (key === 'rag' && dir === 1 ? rows : [...rows].sort((a, b) => {
  if (!!a.error !== !!b.error) return a.error ? 1 : -1;
  const x = SORTS[key](a), y = SORTS[key](b);
  if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
  return (x < y ? -1 : x > y ? 1 : 0) * dir;
}));

// ---------- F35 submittal gate ----------
export const CATEGORIES: Record<string, string[]> = {
  logic: ['dcma-missing-logic', 'dcma-missing-successors', 'dcma-leads', 'dcma-lag-presence', 'dcma-fs-only'],
  float: ['dcma-high-float', 'dcma-negative-float', 'dcma-critical-density', 'dcma-critical-path-test'],
  durations: ['dcma-long-duration', 'dcma-short-duration'],
  resources: ['dcma-unassigned-work', 'dcma-schedule-density'],
};
export const DEFAULT_GATES: SubmittalGates = {
  name: 'set A', minScore: 70,
  hardStops: [{ check: 'dcma-missing-logic', label: 'missing logic' }, { check: 'dcma-negative-float', label: 'negative float' }, { check: 'dcma-leads', label: 'leads' }],
  categoryMin: { logic: 75, float: 60, durations: 60 },
};
const pts = (fs: any[]): number | null => (fs.length ? Math.round(fs.reduce((s, f) => s + (f.status === 'pass' ? 1 : f.status === 'warn' ? 0.5 : 0), 0) / fs.length * 100) : null);

export function scoreSubmission(findings: any[], gates: SubmittalGates = DEFAULT_GATES, score: number = dcmaHealthScore(findings) ?? 0): SubmittalScoreResult {
  const byId = new Map(findings.map(f => [f.id, f]));
  const catKeys = ['logic', 'float', 'durations', 'resources'] as const;
  let categories: Record<string, number | null>;
  const hardSet = new Set(gates.hardStops.map(h => h.check));
  const findStatus = new Uint8Array(findings.length);
  const findCatMask = new Uint8Array(findings.length);
  const findIsHard = new Uint8Array(findings.length);
  for (let i = 0; i < findings.length; i++) {
    const f = findings[i];
    findStatus[i] = f.status === 'pass' ? 0 : f.status === 'warn' ? 1 : 2;
    let m = 0;
    for (let c = 0; c < 4; c++) {
      const k = catKeys[c];
      if (CATEGORIES[k].includes(f.id) || f.cat === k) m |= 1 << c;
    }
    findCatMask[i] = m;
    findIsHard[i] = hardSet.has(f.id) ? 1 : 0;
  }
  const catMins = Float64Array.from(catKeys.map(k => (gates.categoryMin && gates.categoryMin[k] != null ? gates.categoryMin[k] : NaN)));
  const raw = wasmReportsPortfolioScoreSub(findStatus, findCatMask, findIsHard, catMins, gates.minScore, score);
  if (raw) {
    categories = {
      logic: Number.isNaN(raw[0]) ? null : raw[0],
      float: Number.isNaN(raw[1]) ? null : raw[1],
      durations: Number.isNaN(raw[2]) ? null : raw[2],
      resources: Number.isNaN(raw[3]) ? null : raw[3],
    };
  } else {
    categories = Object.fromEntries(Object.entries(CATEGORIES).map(([k, ids]) => [k, pts(findings.filter(f => ids.includes(f.id) || f.cat === k))]));
  }
  const hard = gates.hardStops.map(h => ({ ...h, f: byId.get(h.check) })).filter(h => h.f && h.f.status === 'fail');
  const lowCats = Object.entries(gates.categoryMin || {}).filter(([k, min]) => categories[k] != null && (categories[k] as number) < min).map(([k, min]) => ({ k, v: categories[k] as number, min }));
  let disposition: SubmittalDisposition, deciding: string;
  if (hard.length) { disposition = 'Return'; deciding = 'hard-stop · ' + hard.map(h => h.label).join(', '); }
  else if (score < gates.minScore) { disposition = 'Return'; deciding = `minimum score ${score} < ${gates.minScore}`; }
  else if (lowCats.length) { disposition = 'Conditional'; deciding = lowCats.map(c => `${c.k} ${c.v} < ${c.min}`).join(' · '); }
  else { disposition = 'Pass'; deciding = 'all gates met'; }
  // Hard stops first, then fails, then warnings; each line keeps the threshold, the measured value and at most 10 example IDs.
  const deficiencies: SubmittalDeficiency[] = findings.filter(f => f.status !== 'pass').map(f => ({ check: f.title, status: f.status, message: f.message, threshold: f.threshold ?? null, value: f.metric ?? null, ids: (f.ids || []).slice(0, 10), more: Math.max(0, (f.ids || []).length - 10), hardStop: hard.some(h => h.check === f.id) }))
    .sort((x, y) => (Number(y.hardStop) - Number(x.hardStop)) || ((x.status === 'fail' ? 0 : 1) - (y.status === 'fail' ? 0 : 1)));
  return { score, categories, hard, lowCats, disposition, deciding, deficiencies };
}
// T-57-07: a scheme run (quality/metrics.js runScheme) as submittal findings, so the gate rules (hard stops by check,
// category minimums) apply whatever scheme scored the file. Library and Validation-tab codes that measure a gate check
// carry that check's id; the rest count toward their category.
const GATE_ID: Record<string, string> = { ...CHECK_ID, LG1: 'dcma-missing-logic', LG2: 'dcma-leads', LG3: 'dcma-lag-presence', LG4: 'dcma-fs-only', FL1: 'dcma-high-float', FL2: 'dcma-negative-float', DU1: 'dcma-long-duration', RC1: 'dcma-unassigned-work', CP1: 'dcma-critical-path-test' };
export const schemeFindings = (run: { rows: any[] }): any[] => run.rows.filter(r => ['pass', 'warn', 'fail'].includes(r.result)).map(r => ({
  id: GATE_ID[r.def.code] || r.def.code, title: r.def.name, status: r.result, message: r.def.formula || '', threshold: bandText(r.def).split(' · ')[0], metric: r.text, ids: r.ids || [], cat: GATE_ID[r.def.code] ? null : (CAT_KEY as Record<string, string>)[r.def.cat] || null,
}));
/** Score a received schedule against a scheme run: overall = the scheme composite, gates as for DCMA findings. Null when nothing could be scored. */
export function scoreScheme(run: { rows: any[]; composite: number | null }, gates: SubmittalGates = DEFAULT_GATES): SubmittalScoreResult | null {
  if (run.composite == null) return null;
  return scoreSubmission(schemeFindings(run), gates, Math.round(run.composite));
}
const idList = (d: SubmittalDeficiency): string => d.ids.join(' ') + (d.more ? ` +${d.more}` : '');
export function deficiencyCsv(sub: SubmittalScoreResult, meta: { name: string; rev: string }): string {
  const q = (x: unknown) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  return [`# ${meta.name} · ${meta.rev} · score ${sub.score} · ${sub.disposition} (${sub.deciding})`, 'Check,Status,Hard-stop,Threshold,Measured,Activity IDs,Message',
    ...sub.deficiencies.map(d => [d.check, d.status, d.hardStop ? 'yes' : '', d.threshold, d.value, idList(d), d.message].map(q).join(','))].join('\n');
}
export function deficiencyMd(sub: SubmittalScoreResult, meta: { name: string; rev: string }): string {
  return [`# Deficiencies · ${meta.name} · ${meta.rev}`, '', `Score ${sub.score}/100 · **${sub.disposition}** (${sub.deciding})`, '',
    '| Check | Status | Threshold | Measured | Activity IDs |', '|---|---|---|---|---|',
    ...sub.deficiencies.map(d => `| ${d.hardStop ? '**Hard stop** · ' : ''}${d.check} | ${d.status} | ${d.threshold ?? '—'} | ${d.value ?? '—'} | ${idList(d) || '—'} |`)].join('\n');
}

// Compare with previous (T-57-03): what a resubmission fixed, what it broke and what is still open, by check name.
// cur/prev: submittal records (newest first in the register) → null when there is no previous one.
export function compareSubmittals(cur: Record<string, any> | null | undefined, prev: Record<string, any> | null | undefined): { from: string; to: string; scoreDelta: number; was: SubmittalDisposition; now: SubmittalDisposition; fixed: string[]; added: string[]; still: string[] } | null {
  if (!cur || !prev) return null;
  const names = (s: Record<string, any>) => new Set<string>(((s.res && s.res.deficiencies) || []).map((d: any) => d.check));
  const a = names(prev), b = names(cur);
  return { from: prev.rev, to: cur.rev, scoreDelta: cur.score - prev.score, was: prev.disposition, now: cur.disposition,
    fixed: [...a].filter(x => !b.has(x)), added: [...b].filter(x => !a.has(x)), still: [...b].filter(x => a.has(x)) };
}
// Register search and disposition filter over submittal records.
export const filterSubmittals = (list: Array<Record<string, any>>, text: string, disp: string): Array<Record<string, any>> => {
  const q = String(text || '').trim().toLowerCase();
  return list.filter(h => (disp === 'all' || h.disposition === disp) && (!q || [h.rev, h.file, h.deciding, h.scheme, h.party, h.receivedBy].some(x => String(x || '').toLowerCase().includes(q))));
};

// Plain-text list for the clipboard (T-57-09): one block per deficiency, hard stops first.
export function deficiencyText(sub: SubmittalScoreResult, meta: { name: string; rev: string }): string {
  return [`Deficiencies · ${meta.name} · ${meta.rev}`, `Score ${sub.score}/100 · ${sub.disposition} (${sub.deciding})`, '',
    ...sub.deficiencies.map(d => `${d.hardStop ? '[Hard stop] ' : ''}${d.check} · ${d.status} · threshold ${d.threshold ?? '-'} · measured ${d.value ?? '-'}${d.ids.length ? '\n  IDs: ' + idList(d) : ''}`)].join('\n');
}

// ---------- F36 progress proposals ----------
export const pctOf = (a: { status?: string; dur: number; remain?: number | null }): number => (a.status === 'Complete' ? 100 : a.status === 'Active' && a.dur > 0 ? Math.round((1 - (a.remain ?? a.dur) / a.dur) * 100) : 0);
// Return sheet. The "# project:" and "# round:" lines tie a return to one project and one progress round (data date).
export function returnTemplateCsv(project: { activities: any[] }, { projectCode = '', round = '' }: { projectCode?: string; round?: string } = {}): string {
  return [...(projectCode ? ['# project: ' + projectCode] : []), ...(round ? ['# round: ' + round] : []),
    'Activity ID,Activity,WBS,Current %,Proposed %,Lead', ...project.activities.filter(a => a.status !== 'Complete' && a.dur > 0)
    .map(a => [a.id, '"' + a.name.replace(/"/g, '""') + '"', '"' + (a.wbs || '') + '"', pctOf(a), '', ''].join(','))].join('\n');
}
// A refused return: err.code names the problem, err.args fills the message; nothing is staged.
export const RETURN_ERRORS: Record<string, string> = { unreadable: 'The file is not a CSV return sheet', columns: 'Return needs "Activity ID" and "Proposed %" columns', project: 'This return is for project {got}, not {want}', round: 'This return is for round {got}, not {want}', 'no-known': 'The return lists no activities of this project' };
const refuse = (code: string, args: Record<string, string> = {}): Error & { code: string; args: Record<string, string> } => Object.assign(new Error(RETURN_ERRORS[code].replace(/\{(\w+)\}/g, (_, k: string) => args[k])), { code, args });
// CSV return (Activity ID, Proposed %, Lead columns by header name) → proposals; nothing is written.
// Checks project and round when both sides name one; rows with an unknown ID or a % outside 0–100 go to .skipped.
export function proposalsFromCsv(text: unknown, project: { activities: any[] }, { projectCode = '', round = '' }: { projectCode?: string; round?: string } = {}): ProposalsWithSkipped {
  const raw = String(text ?? '');
  if (!raw.trim() || /\u0000/.test(raw) || raw.startsWith('PK')) throw refuse('unreadable');
  const all = raw.split(/\r?\n/).filter(l => l.trim());
  const tag = (k: string): string => { const l = all.find(x => new RegExp('^#\\s*' + k + ':', 'i').test(x)); return l ? l.replace(/^#[^:]*:/, '').trim() : ''; };
  const fp = tag('project'), fr = tag('round');
  if (fp && projectCode && fp.toUpperCase() !== String(projectCode).toUpperCase()) throw refuse('project', { got: fp, want: projectCode });
  if (fr && round && fr !== round) throw refuse('round', { got: fr, want: round });
  const lines = all.filter(l => !l.startsWith('#'));
  const split = (l: string): string[] => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
  const head = split(lines.shift() || '').map(h => h.toLowerCase());
  const col = (re: RegExp): number => head.findIndex(h => re.test(h));
  const ci = col(/activity id|^id$|task code/), pi = col(/proposed/), li = col(/lead|from|discipline/);
  if (ci < 0 || pi < 0) throw refuse('columns');
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const out = [] as unknown as ProposalsWithSkipped;
  const skipped: Array<{ id: string; reason: 'unknown' | 'percent' }> = [];
  let known = 0;
  for (const l of lines) {
    const c = split(l); const a = byId.get(c[ci]);
    if (!a) { skipped.push({ id: c[ci], reason: 'unknown' }); continue; }
    known++;
    if (c[pi] === '' || c[pi] == null) continue;
    const v = Number(c[pi]);
    if (!isFinite(v) || v < 0 || v > 100) { skipped.push({ id: a.id, reason: 'percent' }); continue; }
    const now = pctOf(a), prop = Math.round(v);
    if (prop === now) continue;
    out.push({ id: a.id, name: a.name, now, prop, var: prop - now, from: (li >= 0 && c[li]) || a.wbs || '', notDue: false });
  }
  if (!known) throw refuse('no-known');
  out.skipped = skipped;
  return out;
}
// Accept selected proposals into a copy of the project (the caller saves it as a new revision).
export function applyProposals(project: any, proposals: Array<Record<string, any>>, dataDate: number = (project.dataDate ?? 0) | 0): any {
  const byId = new Map(proposals.map(p => [p.id, p]));
  const acts = project.activities.map((a: any) => {
    const p = byId.get(a.id); if (!p) return a;
    if (p.prop >= 100) return { ...a, status: 'Complete', actStart: a.actStart ?? dataDate, actFinish: dataDate, remain: 0 };
    if (p.prop <= 0) return { ...a, status: 'NotStart', remain: undefined };
    return { ...a, status: 'Active', actStart: a.actStart ?? dataDate, remain: Math.max(1, Math.round(a.dur * (1 - p.prop / 100))) };
  });
  return { ...project, activities: acts };
}
// Review table (T-58-03): rows whose |variance| reaches FLAG_VAR points are flagged; filter by lead, flag and text.
export const FLAG_VAR = 25;
export const flagged = (r: Record<string, any>): boolean => Math.abs(r.var) >= FLAG_VAR;
export const filterProposals = (rows: Array<Record<string, any>>, { from = 'all', flag = false, text = '' }: { from?: string; flag?: boolean; text?: string } = {}): Array<Record<string, any>> => {
  const q = String(text).trim().toLowerCase();
  return rows.filter(r => (from === 'all' || r.from === from) && (!flag || flagged(r)) && (!q || (r.id + ' ' + r.name).toLowerCase().includes(q)));
};
// Finish if the chosen proposals were accepted, beside today's CPM finish. Reads only. → { now, next, delta } (days
// from startDate; dates as yyyy-mm-dd) or null when either schedule does not solve.
export function finishPreview(E: any, project: any, chosen: Array<Record<string, any>>, startDate?: string | null): { now: string | null; next: string | null; delta: number } | null {
  const a = E.solveCPM(project), b = E.solveCPM(applyProposals(project, chosen));
  if (!a.ok || !b.ok) return null;
  const at = (t: number): string | null => (startDate ? isoAdd(startDate, Math.max(0, t - 1)) : null);
  return { now: at(a.makespan), next: at(b.makespan), delta: b.makespan - a.makespan };
}
export const acceptNote = (proposals: Array<Record<string, any>>, at: string): string => 'Progress accepted ' + at + ': ' + proposals.map(p => `${p.id} ${p.now}→${p.prop}%`).join(', ');

// ---------- F35 submittal records (localStorage, beside the Projects store) ----------
// airl.submittals.v1      { [projKey]: [submittal, …] } newest first, SUBMITTAL_CAP kept per project
//   submittal   { id, rev, file, scheme, received, party, receivedBy, route: [{ role, name, decision, at }], score, categories, disposition, deciding, res }
//               res = scoreSubmission() output; res.deficiencies is the deficiency record list:
//   deficiency  { check, status 'fail'|'warn', message, threshold, value, ids (≤ 10), more, hardStop }
// airl.submittal-gates.v1 { [projKey]: gate rule set } — gate rule set { name, minScore 0–100,
//               hardStops: [{ check, label }], categoryMin: { logic|float|durations|resources: 0–100 } }
export const SUBMITTAL_KEY = 'airl.submittals.v1', GATES_KEY = 'airl.submittal-gates.v1', SUBMITTAL_CAP = 30;
export function checkGates(g: SubmittalGates | null | undefined): string | null {
  if (!g || !g.name || !String(g.name).trim()) return 'the rule set needs a name';
  if (!(g.minScore >= 0 && g.minScore <= 100)) return 'minimum score must be 0 to 100';
  const bad = (g.hardStops || []).find(h => !Object.values(CATEGORIES).flat().includes(h.check));
  if (bad) return `unknown hard-stop check: ${bad.check}`;
  const cat = Object.entries(g.categoryMin || {}).find(([k, v]) => !(k in CATEGORIES) || !(v >= 0 && v <= 100));
  return cat ? `category minimum for ${cat[0]} must be a known category, 0 to 100` : null;
}
// US-TS01 · approval route. Owner decision pending on the role list, so it is one constant: change it here and every
// register, form and export follows. A route is one step per role: { role, name, decision, at }.
export const APPROVAL_ROLES: string[] = ['Submitter', 'Planner', 'Reviewer', 'Approver'];
export const ROUTE_DECISIONS: RouteDecision[] = ['approved', 'returned', 'rejected'];
export const defaultRoute = (roles: string[] = APPROVAL_ROLES): RouteStep[] => roles.map(role => ({ role, name: '', decision: null, at: null }));
// → error text or null. A decision needs a name (who) and a time (when).
export function checkRoute(route: RouteStep[] | unknown): string | null {
  if (!Array.isArray(route)) return 'the approval route must be a list of steps';
  for (const st of route) {
    if (!st || !st.role) return 'every route step needs a role';
    if (st.decision != null && !ROUTE_DECISIONS.includes(st.decision)) return `${st.role}: decision must be ${ROUTE_DECISIONS.join(', ')}`;
    if (st.decision && !String(st.name || '').trim()) return `${st.role}: name who ${st.decision}`;
    if (st.decision && !st.at) return `${st.role}: a decision needs its time`;
  }
  return null;
}
// One step of a record's route set (pure): patch = { name?, decision? }; a decision stamps `at`, clearing it removes the stamp.
// → the updated record, or { error } when the step is unknown or the result is invalid.
export function setRouteStep(rec: Record<string, any>, role: string, patch: { name?: string; decision?: RouteDecision | null }, at: string = new Date().toISOString()): Record<string, any> & { error?: string } {
  const route = (rec.route && rec.route.length ? rec.route : defaultRoute()).map((s: any) => ({ ...s }));
  const st = route.find((s: any) => s.role === role);
  if (!st) return { error: 'unknown route role ' + role };
  if ('name' in patch) st.name = String(patch.name || '').trim();
  if ('decision' in patch) { st.decision = patch.decision || null; st.at = st.decision ? at : null; }
  const err = checkRoute(route);
  return err ? { error: err } : { ...rec, route };
}
// Where the route stands: 'not started' | 'in route' | 'approved' | 'returned' | 'rejected' and who is next.
export function routeStatus(route?: RouteStep[] | null): { state: string; by: string | null; role: string | null; at: string | null; next: string | null } {
  const r = route && route.length ? route : defaultRoute();
  const stop = r.find(s => s.decision === 'returned' || s.decision === 'rejected');
  if (stop) return { state: stop.decision as string, by: stop.name, role: stop.role, at: stop.at, next: null };
  const next = r.find(s => !s.decision) || null;
  if (!next) return { state: 'approved', by: r[r.length - 1].name, role: r[r.length - 1].role, at: r[r.length - 1].at, next: null };
  return { state: r.some(s => s.decision) ? 'in route' : 'not started', by: null, role: null, at: null, next: next.role };
}
// party: who submitted (company or team); receivedBy: who in the client team received it; route: [{ role, name, decision, at }].
export function submittalRecord({ rev, file = null, scheme, received, res, party = '', receivedBy = '', route = null }: { rev: string; file?: string | null; scheme?: string; received: string; res: Record<string, any>; party?: string; receivedBy?: string; route?: RouteStep[] | null }): SubmittalRecord {
  return { id: 'SUB' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), rev, file, scheme: scheme || DEFAULT_GATES.name, received,
    party: String(party || '').trim(), receivedBy: String(receivedBy || '').trim(), route: route || defaultRoute(),
    score: res.score, categories: res.categories, disposition: res.disposition, deciding: res.deciding, res: res as SubmittalScoreResult };
}
// Register columns (US-TS01): submission, party, received, auto-score, failed gates, disposition, approval route. Records saved before the
// party and route existed read as blank party and an unstarted route.
export function registerRow(h: Record<string, any>): { id: string; submission: string; party: string; receivedBy: string; received: string; score: number; failedGates: number; disposition: SubmittalDisposition; route: string } {
  const failed = ((h.res && h.res.deficiencies) || []).filter((d: any) => d.status === 'fail').length, rs = routeStatus(h.route);
  return { id: h.id, submission: h.rev + (h.file ? ' · ' + h.file : ''), party: h.party || '', receivedBy: h.receivedBy || '', received: h.received, score: h.score, failedGates: failed, disposition: h.disposition,
    route: rs.state + (rs.next ? ' · next ' + rs.next : rs.by ? ' · ' + rs.by : '') };
}
export function submittalCsv(list: Array<Record<string, any>>): string {
  const q = (x: unknown) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  return ['Submission,Party,Received by,Received,Score,Failed gates,Disposition,Deciding gate,Route', ...list.map(h => { const r = registerRow(h); return [r.submission, r.party, r.receivedBy, r.received, r.score, r.failedGates, r.disposition, h.deciding, r.route].map(q).join(','); })].join('\n');
}
export function submittalStore(storage: Storage = globalThis.localStorage): {
  all: () => Record<string, SubmittalRecord[]>;
  list: (p: string) => SubmittalRecord[];
  add: (p: string, rec: Record<string, any>) => Record<string, SubmittalRecord[]> | null;
  update: (p: string, rec: Record<string, any>) => Record<string, SubmittalRecord[]> | null;
  gates: (p: string) => SubmittalGates;
  saveGates: (p: string, g: SubmittalGates) => { ok?: true; error?: string };
} {
  const read = (k: string): Record<string, any> => { try { return JSON.parse(storage.getItem(k) || '{}'); } catch { return {}; } };
  const write = (k: string, v: unknown): boolean => { try { storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  return {
    all: () => read(SUBMITTAL_KEY),
    list: p => read(SUBMITTAL_KEY)[p] || [],
    add(p, rec) { const all = read(SUBMITTAL_KEY); all[p] = [rec, ...(all[p] || [])].slice(0, SUBMITTAL_CAP); return write(SUBMITTAL_KEY, all) ? all : null; },
    // replace the record with the same id (party, received-by and route edits); a missing id is added
    update(p, rec) { const all = read(SUBMITTAL_KEY), l: SubmittalRecord[] = all[p] || []; all[p] = l.some(x => x.id === rec.id) ? l.map(x => (x.id === rec.id ? rec : x)) : [rec, ...l].slice(0, SUBMITTAL_CAP); return write(SUBMITTAL_KEY, all) ? all : null; },
    gates: p => read(GATES_KEY)[p] || DEFAULT_GATES,
    // → { ok: true } or { error } naming the problem; nothing is stored on an error
    saveGates(p, g) { const e = checkGates(g); if (e) return { error: e }; const all = read(GATES_KEY); all[p] = g; return write(GATES_KEY, all) ? { ok: true } : { error: 'browser storage is full or blocked' }; },
  };
}
// T-57-05: the same calls on the Projects store records API (api = createStore(), cid = the project's latest
// version). Both kinds carry into every new version, so a project's register and rule set follow it.
export const SUBMITTAL_KIND = 'submittal', GATES_KIND = 'submittal-gates';
export function submittalRecords(api: any, cid: any): {
  list: () => SubmittalRecord[];
  add: (rec: Record<string, any>) => any;
  gates: () => SubmittalGates;
  saveGates: (g: SubmittalGates) => { ok?: true; error?: string };
} {
  const list = (): SubmittalRecord[] => api.loadRecords(cid, SUBMITTAL_KIND).reverse(); // newest first
  return {
    list,
    // → the list with rec first, or { error }; a record without a score is refused and nothing is written
    add(rec) {
      if (!rec || !rec.id || rec.score == null || !rec.disposition) return { error: 'a submittal needs a scored result' };
      try {
        api.saveRecord(cid, SUBMITTAL_KIND, rec, { carry: true });
        for (const old of list().slice(SUBMITTAL_CAP)) api.deleteRecord(cid, SUBMITTAL_KIND, old.id);
      } catch (e: any) { return { error: e.message }; }
      return list();
    },
    gates() { const g = api.loadRecords(cid, GATES_KIND)[0]; if (!g) return DEFAULT_GATES; const { id, ...rest } = g; return rest; },
    saveGates(g) {
      const e = checkGates(g); if (e) return { error: e };
      try { api.saveRecord(cid, GATES_KIND, { ...g, id: 'gates' }, { carry: true }); } catch (err: any) { return { error: err.message }; }
      return { ok: true };
    },
  };
}
