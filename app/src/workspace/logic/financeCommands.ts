// Financial calculation commands (F73: SP-AB-06): PROJSETCOST, PROJSETNPV, PROJSETPAYBACK set the options; PROJCALCIRR, PROJCALCMIRR and
// PROJCALCPAYBACK calculate. They run over the same settings object the Investment analysis dialog edits, so a command and a click give the
// same result. The PRD gives the signatures and the 11 PROJSETCOST keys, not the value domains; the readings below are SchedMate's and are
// stated in the dialog:
//   PROJSETCOST (PERIOD : M|Q|Y, USEDISCOUNT : Y|N, SIMPLE : Y|N, END : Y|N, PF, CODEEVA, TYPEEVA, CALCEVA, DEFPF, CODEMIRR, TYPEMIRR)
//        PERIOD month / quarter / year; USEDISCOUNT N = no discounting (rate 0); SIMPLE Y = simple interest; END Y = at end of period.
//        PF, CODEEVA, TYPEEVA, CALCEVA, DEFPF are the earned-value options: stored and echoed, applied by the earned-value screen, not here.
//        CODEMIRR / TYPEMIRR: the cash-flow field whose capitalisation rate (else its rate) is the MIRR reinvestment rate.
//   PROJSETNPV (code, type)            adds one field to the cash flow the NPV is calculated on. The PRD says "type - type parameter. Allowed values of
//        type: COMMON - general field ..." and the list is cut off there; the same code / type pair opens PROJSETPAYBACK and CODEMIRR / TYPEMIRR.
//        ASSUMED: type is a field family as in the PROJSETEVAREP* / PROJSETCOMPARE* commands (COMMON general field, COST cost component, COSTCENT, MAT, MATCENT,
//        MATSET); this cash-flow model has cost components only, so COST selects the component by code (name also matches) and the others are accepted,
//        kept and reported as not applied. Several PROJSETNPV add up; with none (or none of type COST) every component is analysed.
//        F-04 option settings.applyTypes (default off = the paragraph above; the window's "Apply all field types" switch, not a Spider key): COSTCENT, MAT, MATCENT and MATSET then select
//        the cash flow of a cost centre / material / material centre / material set (npvTypes.js), COMMON a component by code or '*' for every component. With several fields the flows are the fields chosen.
//   PROJSETPAYBACK (code, type, moment) moment Y = first date the cumulative flow reaches zero, N = last date. ASSUMED: code / type name the field the payback
//        runs on (COST: that component's own flows); '*' or no code = the net of all components.
//   PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ()    print the result with the options in force; a result that does not exist says why (npvIrr.js statuses)
//   rateBasis (period | annual) is not a Spider key: it is the window's switch for rates that are annual (ASSUMED conversion, npvIrr.periodRate).
import * as FN from './finance.js';
import * as C from './costModel.js';
import * as M from './materials.js';
import * as FA from './fundingActs.ts';
import * as P from './payments.ts';
import { normalizeCentres } from './costCentres.ts';
import { dayToIso, isoToDay, makeCtx } from './ctx.js';
import { describe, paybackSolve } from './npvIrr.ts';
import { typeFields } from './npvTypes.ts';
const { analyse } = FN;

export type FinancePeriod = 'month' | 'quarter' | 'year';
export type FinanceMethod = 'simple' | 'complex';
export type FinanceAt = 'start' | 'end';
export type FinancePayback = 'first' | 'last';
export type FinanceRateBasis = 'period' | 'annual';
export type NpvFieldType = 'COMMON' | 'COST' | 'COSTCENT' | 'MAT' | 'MATCENT' | 'MATSET';

export interface NpvFieldRef {
  code: string;
  type: NpvFieldType | string;
}

export interface FinanceSettings {
  period: FinancePeriod;
  method: FinanceMethod;
  at: FinanceAt;
  payback: FinancePayback;
  useDiscount: boolean;
  rateBasis: FinanceRateBasis;
  npv: NpvFieldRef[];
  paybackOf: NpvFieldRef | null;
  extra: Record<string, string>;
  applyTypes?: boolean;
  [k: string]: unknown;
}

export interface FinanceComponentLike {
  name: string;
  code: string;
  rate?: number;
  capitalise?: boolean;
  capRate?: number | string | null;
  flows?: number[];
  fieldType?: string;
}

export interface ParsedFinanceCommand {
  name?: string;
  args?: string;
  raw?: string;
  error?: string;
}

export interface FinanceCommandOutcome {
  settings: FinanceSettings;
  output: string[];
  errors: string[];
}

export interface InvestmentExtState {
  settings: FinanceSettings;
  src: 'textbook' | 'project' | 'typed' | string;
  comps: FinanceComponentLike[];
  typed: string[];
  pay: ReturnType<typeof P.defaultOptions>;
  generated: Array<{ id?: string; due: string; amount: number; [k: string]: unknown }>;
}

export interface ActivityCashFlowItem {
  date: string;
  amount: number;
  rec: boolean;
}

export interface ActivityFinanceInput {
  period: FinancePeriod;
  method: FinanceMethod;
  at: FinanceAt;
  payback: FinancePayback;
  rateBasis: FinanceRateBasis;
  inv: { rate: number; capitalise: boolean; capRate: number | null };
  rec: { rate: number; capitalise: boolean; capRate: number | null };
  startIso: string;
  ddIso: string;
  acts: Array<[string, ActivityCashFlowItem[]]>;
}

export interface ActivityFinanceSummary {
  npv: number;
  irr: number | null;
  mirr: number | null;
  npvPlan: number;
  irrPlan: number | null;
  payback: string | null;
}

export const COST_KEYS = ['PERIOD', 'USEDISCOUNT', 'SIMPLE', 'END', 'PF', 'CODEEVA', 'TYPEEVA', 'CALCEVA', 'DEFPF', 'CODEMIRR', 'TYPEMIRR'] as const;
const PERIOD_OF: Record<string, FinancePeriod> = { M: 'month', MON: 'month', Q: 'quarter', QUAR: 'quarter', Y: 'year', YEAR: 'year' }; // M / Q / Y of the NPV script commands, MON / QUAR / YEAR of Spider PROJSETCOST
const yn = (v: unknown): boolean | null => { const s = String(v).trim().toUpperCase(); return s === 'Y' || s === 'YES' || s === 'TRUE' ? true : s === 'N' || s === 'NO' || s === 'FALSE' ? false : null; };

// ASSUMED: the families of the code / type pair (the PRD lists only COMMON); see the header
export const NPV_TYPES: NpvFieldType[] = ['COMMON', 'COST', 'COSTCENT', 'MAT', 'MATCENT', 'MATSET'];

export const defaultSettings = (): FinanceSettings => ({ period: 'year', method: 'complex', at: 'end', payback: 'first', useDiscount: true, rateBasis: 'period', npv: [], paybackOf: null, extra: {} });

/** Split `NAME (args);` statements. */
export function parseCommands(text: unknown): ParsedFinanceCommand[] {
  const out: ParsedFinanceCommand[] = [];
  for (const raw of String(text || '').replace(/\/\/[^\n]*/g, '').split(';')) {
    const s = raw.trim(); if (!s) continue;
    const m = /^([A-Za-z_]+)\s*(?:\(([\s\S]*)\))?$/.exec(s);
    if (!m) { out.push({ error: 'cannot read: ' + s }); continue; }
    out.push({ name: m[1].toUpperCase(), args: m[2] == null ? '' : m[2].trim(), raw: s });
  }
  return out;
}
/** `a, b, KEY : v` -> { pos: ['a', 'b'], opts: { KEY: 'v' } } (the shape the session parser gives, so one handler serves both) */
const splitArgs = (args: string): { pos: string[]; opts: Record<string, string> } => {
  const pos: string[] = [], opts: Record<string, string> = {};
  for (const p of args.split(',')) { const m = /^\s*([A-Za-z]\w*)\s*:\s*([\s\S]*)$/.exec(p); if (m) opts[m[1].toUpperCase()] = m[2].trim(); else if (p.trim()) pos.push(p.trim()); }
  return { pos, opts };
};
const isCost = (f?: { code?: string; type?: string } | null): boolean => !!(f && f.code && f.code !== '*' && (!f.type || f.type === 'COST'));
/** The analyse() options the settings carry: period, method, at, payback, rateBasis and the components that payback / MIRR run on. */
export const optsOf = (s: Partial<FinanceSettings>) => ({
  period: s.period || 'year', method: s.method || 'complex', at: s.at || 'end', payback: s.payback || 'first', rateBasis: s.rateBasis || 'period',
  paybackComp: isCost(s.paybackOf) ? s.paybackOf!.code : null,
  mirrComp: isCost({ code: s.extra && s.extra.CODEMIRR, type: s.extra && (s.extra.TYPEMIRR || '').toUpperCase() }) ? s.extra!.CODEMIRR : null,
});
const isAllCommon = (f?: NpvFieldRef | null): boolean => !!(f && f.type === 'COMMON' && /^(\*|ALL)$/i.test(f.code));
const hasComp = (components: FinanceComponentLike[], code: string): boolean => components.some(c => c.code === code || c.name === code);
/** The reason a selection (PROJSETNPV, PROJSETPAYBACK, CODEMIRR) names a component the analysis does not have, or null. components = what applyRules returned. */
export function checkSelection(components: unknown, s: Partial<FinanceSettings>): string | null {
  const comps = (Array.isArray(components) ? components : []) as FinanceComponentLike[];
  const o = optsOf(s), want: Array<[string, string | null]> = [...(s.npv || []).filter(isCost).map(f => ['PROJSETNPV', f.code] as [string, string]), ['PROJSETPAYBACK', o.paybackComp], ['PROJSETCOST CODEMIRR', o.mirrComp]];
  const miss = want.find(([, code]) => code && !hasComp(comps, code));
  if (miss) return miss[0] === 'PROJSETNPV' ? 'PROJSETNPV ' + miss[1] + ', COST: no cost component with code ' + miss[1] + '.' : miss[0] + ': no cost component ' + miss[1]; // F-04 board wording for the NPV dialog
  const typed = s.applyTypes === true ? (s.npv || []).filter(f => f && f.code && f.type && f.type !== 'COST' && !isAllCommon(f)) : [];
  const gone = typed.find(f => (f.type === 'COMMON' ? !hasComp(comps, f.code) : !comps.some(c => c.fieldType === f.type && c.code === f.code)));
  return gone ? 'PROJSETNPV ' + gone.code + ', ' + gone.type + ': no ' + gone.type + ' field with code ' + gone.code + '.' : null;
}

/**
 * One set command (PROJSETCOST / PROJSETNPV / PROJSETPAYBACK) on parsed arguments: pos = positional values, opts = KEY -> value (keys upper case).
 * -> { settings, output: [string], errors: [string] }; on an error the settings are unchanged.
 */
export function applySet(name: string, pos: string[], opts: Record<string, string>, s: FinanceSettings): FinanceCommandOutcome {
  const fail = (...errors: string[]): FinanceCommandOutcome => ({ settings: s, output: [], errors });
  if (name === 'PROJSETCOST') {
    const bad = Object.keys(opts).filter(key => !(COST_KEYS as readonly string[]).includes(key)); if (bad.length) return fail(...bad.map(key => 'PROJSETCOST: unknown key ' + key + ' (keys: ' + COST_KEYS.join(', ') + ')'));
    const next: FinanceSettings = { ...s, extra: { ...s.extra } };
    if ('PERIOD' in opts) { const p = PERIOD_OF[opts.PERIOD.toUpperCase()]; if (!p) return fail('PROJSETCOST: PERIOD must be M, Q or Y'); next.period = p; }
    if ('USEDISCOUNT' in opts) { const v = yn(opts.USEDISCOUNT); if (v == null) return fail('PROJSETCOST: USEDISCOUNT must be Y or N'); next.useDiscount = v; }
    if ('SIMPLE' in opts) { const v = yn(opts.SIMPLE); if (v == null) return fail('PROJSETCOST: SIMPLE must be Y or N'); next.method = v ? 'simple' : 'complex'; }
    if ('END' in opts) { const v = yn(opts.END); if (v == null) return fail('PROJSETCOST: END must be Y or N'); next.at = v ? 'end' : 'start'; }
    if (opts.TYPEMIRR && !NPV_TYPES.includes(opts.TYPEMIRR.toUpperCase() as NpvFieldType)) return fail('PROJSETCOST: TYPEMIRR must be one of ' + NPV_TYPES.join(', '));
    for (const key of ['PF', 'CODEEVA', 'TYPEEVA', 'CALCEVA', 'DEFPF', 'CODEMIRR', 'TYPEMIRR']) if (key in opts) next.extra[key] = opts[key];
    const line = 'PROJSETCOST: ' + next.period + ' · ' + next.method + ' · ' + (next.at === 'end' ? 'end of period' : 'start of period') + (next.useDiscount ? '' : ' · no discounting');
    return { settings: next, output: [line + (next.extra.CODEMIRR && !optsOf(next).mirrComp ? ' · CODEMIRR ' + next.extra.CODEMIRR + ' kept, not applied (only type COST names a component)' : '')], errors: [] };
  }
  if (name === 'PROJSETNPV') {
    const [code, type] = pos; if (!code || !type) return fail('PROJSETNPV needs (code, type)');
    const T = type.toUpperCase(); if (!NPV_TYPES.includes(T as NpvFieldType)) return fail('PROJSETNPV: type must be one of ' + NPV_TYPES.join(', '));
    const npv = (s.npv || []).some(f => f.code === code && f.type === T) ? s.npv : [...(s.npv || []), { code, type: T }];
    return { settings: { ...s, npv }, output: ['PROJSETNPV: ' + T + ' ' + code + (T === 'COST' ? ' is part of the NPV cash flow' : (s.applyTypes === true ? ' is part of the NPV cash flow' : ' kept, not applied: this cash-flow model has cost components only'))], errors: [] };
  }
  // PROJSETPAYBACK
  const mom = yn(opts.MOMENT != null ? opts.MOMENT : pos[2] == null ? '' : pos[2]); if (mom == null) return fail('PROJSETPAYBACK needs (code, type, moment : Y|N)');
  const T = (pos[1] || '').toUpperCase(); if (T && !NPV_TYPES.includes(T as NpvFieldType)) return fail('PROJSETPAYBACK: type must be one of ' + NPV_TYPES.join(', '));
  const paybackOf = pos[0] && pos[0] !== '*' ? { code: pos[0], type: T || 'COST' } : null;
  return { settings: { ...s, payback: mom ? 'first' : 'last', paybackOf }, output: ['PROJSETPAYBACK: ' + (mom ? 'first' : 'last') + ' date the cumulative flow reaches zero'
    + (paybackOf ? (isCost(paybackOf) ? ' on ' + paybackOf.code : ' · field ' + paybackOf.code + ' kept, not applied: only type COST names a component') : '')], errors: [] };
}

const pct = (v: number): string => v.toFixed(2) + ' %';
/** The line a PROJCALC command prints for an analyse() result: the value with the options in force, or why there is none. */
export function resultLine(name: string, r: Record<string, unknown>, s: FinanceSettings): string {
  const opt = s.period + ' · ' + s.method + ' · ' + (s.at === 'end' ? 'end of period' : 'start of period');
  if (name === 'PROJCALCIRR') {
    const irrInfo = r.irrInfo as { status: string; roots?: number[] };
    return 'IRR = ' + (r.irr == null ? describe('irr', irrInfo.status, irrInfo) : pct(r.irr as number)) + '  (' + opt + (r.irrAnnual == null ? '' : ' · ' + pct(r.irrAnnual as number) + ' a year') + ')';
  }
  if (name === 'PROJCALCMIRR') {
    const mirrInfo = r.mirrInfo as { status: string };
    return 'MIRR = ' + (r.mirr == null ? describe('mirr', mirrInfo.status) : pct(r.mirr as number)) + '  (finance ' + r.financeRate + ' %, reinvest ' + r.reinvestRate + ' %)';
  }
  if (name === 'PROJCALCNPV') return 'NPV = ' + (r.npv as number).toFixed(2) + '  (' + opt + ')';
  const pb = (v: number | null, info: { status: string }) => (v == null ? describe('payback', info.status) : v.toFixed(2) + ' periods');
  return 'Payback = ' + pb(r.payback as number | null, r.paybackInfo as { status: string }) + '  (' + r.paybackText + ')  discounted payback = ' + pb(r.discountedPayback as number | null, r.discountedPaybackInfo as { status: string });
}

/**
 * Run a script. settings = defaultSettings() shape; flows(settings) returns the analyse() input components for the current source.
 * Returns { settings, output: [string], errors: [string] }; a failing line is reported and the next one still runs.
 */
export function runCommands(text: string, settings: Partial<FinanceSettings> | null | undefined, getInput: (s: FinanceSettings) => { components?: FinanceComponentLike[]; [k: string]: unknown }): FinanceCommandOutcome {
  let s: FinanceSettings = { ...defaultSettings(), ...settings, extra: { ...(settings && settings.extra) } };
  const output: string[] = [], errors: string[] = [];
  const result = () => { const inp = getInput(s), bad = checkSelection(inp.components || [], s); if (bad) throw new Error(bad); return analyse({ ...inp, ...optsOf(s) }); };
  for (const c of parseCommands(text)) {
    if (c.error) { errors.push(c.error); continue; }
    if (c.name === 'PROJSETCOST' || c.name === 'PROJSETNPV' || c.name === 'PROJSETPAYBACK') {
      const { pos, opts } = splitArgs(c.args || ''), r = applySet(c.name, pos, opts, s);
      s = r.settings; output.push(...r.output); errors.push(...r.errors);
    } else if (c.name === 'PROJCALCIRR' || c.name === 'PROJCALCMIRR' || c.name === 'PROJCALCPAYBACK' || c.name === 'PROJCALCNPV') {
      let r: Record<string, unknown>; try { r = result(); } catch (e: unknown) { errors.push(c.name + ': ' + (e instanceof Error ? e.message : String(e))); continue; }
      output.push(resultLine(c.name, r, s));
    } else errors.push('unknown command ' + c.name);
  }
  return { settings: s, output, errors };
}

/** The commands that reproduce the options in force (the "Copy commands" box). */
export function commandsFor(settings: Partial<FinanceSettings> | null | undefined, components: Array<string | { code: string }> = []): string {
  const s: FinanceSettings = { ...defaultSettings(), ...settings }, L: Record<FinancePeriod, string> = { month: 'M', quarter: 'Q', year: 'Y' };
  const lines = ['PROJSETCOST (PERIOD : ' + L[s.period] + ', USEDISCOUNT : ' + (s.useDiscount ? 'Y' : 'N') + ', SIMPLE : ' + (s.method === 'simple' ? 'Y' : 'N') + ', END : ' + (s.at === 'end' ? 'Y' : 'N') + ');'];
  // the selection in force, else every component (components: codes, or { code }): selecting them all changes nothing
  for (const f of s.npv && s.npv.length ? s.npv : components.map(c => ({ code: typeof c === 'string' ? c : c.code, type: 'COST' }))) lines.push('PROJSETNPV (' + f.code + ', ' + f.type + ');');
  lines.push('PROJSETPAYBACK (' + (s.paybackOf ? s.paybackOf.code + ', ' + s.paybackOf.type : '*, COMMON') + ', moment : ' + (s.payback === 'first' ? 'Y' : 'N') + ');');
  lines.push('PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ();');
  return lines.join('\n');
}

/** The component list analyse() gets: the components PROJSETNPV selected (type COST; all when none is, or none matches: checkSelection says so), USEDISCOUNT N -> rate 0.
 *  Fields built by investmentComponents (`fieldType` set) are chosen only with settings.applyTypes. */
export function applyRules(components: unknown, s: Partial<FinanceSettings>): FinanceComponentLike[] {
  const list = (Array.isArray(components) ? components : []) as FinanceComponentLike[];
  const base = list.filter(c => !c.fieldType), all = s.applyTypes === true, f0 = s.npv || [];
  const sel = f0.filter(f => isCost(f) || (all && f.type === 'COMMON')).map(f => f.code), whole = all && f0.some(isAllCommon);
  const typed = all ? list.filter(c => c.fieldType && f0.some(f => f.type === c.fieldType && f.code === c.code)) : [];
  const picked = [...(whole ? base : base.filter(c => sel.includes(c.code) || sel.includes(c.name))), ...typed];
  return (picked.length ? picked : base).map(c => (s.useDiscount ? c : { ...c, rate: 0 }));
}

// ---------------------------------------------------------------- the cash flows of the project (shared by the F73 window and the headless commands)
export const defaultComps = (): FinanceComponentLike[] => (FN.textbookComponents() as Array<FinanceComponentLike & { flows: number[] }>).map(({ flows: _flows, ...c }) => c);
export const parseFlows = (txt: unknown): number[] => String(txt || '').split(/[\s,;]+/).filter(x => x !== '').map(x => +x.replace(/,/g, '')).map(x => (isFinite(x) ? x : 0));

/** project.ext.F73 with its defaults: the options, the source (textbook | project | typed), the components, the typed flows, the payment generator and its rows. */
export function normalizeInvestment(raw: unknown, project?: unknown): InvestmentExtState {
  const r = (raw || {}) as Partial<InvestmentExtState>;
  const demo = !!(project && (project as { key?: string }).key === 'construction');
  return {
    settings: { ...defaultSettings(), period: 'year', ...(r.settings || {}) },
    src: r.src || 'textbook',
    comps: r.comps || defaultComps(),
    typed: r.typed || (FN.textbookComponents() as Array<{ flows: number[] }>).map(c => c.flows.join(', ')),
    pay: { ...P.defaultOptions(demo ? 3100000 : 0), ...(r.pay || {}) },
    generated: r.generated || [],
  };
}

const periodFlows = FN.periodFlows as unknown as (items: Array<{ date: string; amount: number }>, period: string, from: string) => number[];

/** The analyse() components of the source in force. From the project: receipts = the payment milestones (generated rows, else the plan), investment = the cost expense, by period from the first date. */
export function investmentComponents(
  ext: InvestmentExtState,
  st: FinanceSettings,
  { expense, rows, plan, byComp, fields }: { project?: unknown; expense: Array<{ date: string; amount: number }>; rows: Array<{ due: string; amount: number }>; plan?: { rows: Array<{ due: string; amount: number }> } | null; byComp?: Array<{ name: string; code: string; rate: number; capitalise: boolean; costs: Array<{ date: string; amount: number }> }> | null; fields?: Array<{ name: string; code: string; type: string; items: Array<{ date: string; amount: number }> }> | null },
): FinanceComponentLike[] {
  const comps = ext.comps;
  if (ext.src === 'textbook') return (FN.textbookComponents() as FinanceComponentLike[]).map((c, i) => ({ ...c, ...(comps[i] ? { rate: comps[i].rate, capitalise: comps[i].capitalise, capRate: comps[i].capRate } : {}) }));
  if (ext.src === 'typed') return comps.map((c, i) => ({ ...c, flows: parseFlows(ext.typed[i]) }));
  const pay = (rows.length ? rows : plan ? plan.rows.map(r => ({ due: r.due, amount: r.amount })) : []).map(r => ({ date: r.due, amount: +r.amount || 0 }));
  const costs = expense.map(e => ({ date: e.date, amount: -e.amount }));
  const from = [...pay, ...costs].map(x => x.date).sort()[0];
  const i0 = comps[0] || ({} as FinanceComponentLike), i1 = comps[1] || ({} as FinanceComponentLike);
  // byComp (a Spider file that carries a Discount / f_Capital per cost component): one investment line per component, at its own rate and flag
  const inv: FinanceComponentLike[] = byComp ? byComp.map(c => ({ name: c.name, code: c.code, rate: c.rate, capitalise: c.capitalise, capRate: null, flows: from ? periodFlows(c.costs, st.period, from) : [] }))
    : [{ name: i0.name || 'Investment', code: i0.code || 'INV', rate: i0.rate ?? 8, capitalise: !!i0.capitalise, capRate: i0.capRate, flows: from ? periodFlows(costs, st.period, from) : [] }];
  // F-04: the fields of the other types, at the investment line's rate; applyRules chooses them only with settings.applyTypes
  const typed: FinanceComponentLike[] = (fields || []).map(f => ({ name: f.name, code: f.code, fieldType: f.type, rate: i0.rate ?? 8, capitalise: false, capRate: null, flows: from ? periodFlows(f.items, st.period, from) : [] }));
  return [...inv,
    { name: i1.name || 'Receipts', code: i1.code || 'REC', rate: i1.rate ?? 8, capitalise: !!i1.capitalise, capRate: i1.capRate, flows: from ? periodFlows(pay, st.period, from) : [] }, ...typed];
}

/**
 * The analysis of an open project without a window (the headless PROJCALCIRR / MIRR / PAYBACK): the F32 cost model, F59 materials, F64 funding and F73
 * settings stored on the project, over the CPM of the day grid. `settings` (what PROJSETCOST / PROJSETNPV / PROJSETPAYBACK set) replaces the stored ones;
 * a project that never opened F73 reads its own cash flows (source 'project'), not the textbook sample.
 */
export function analyseProject(project: { key?: string; dataDate?: number; ext?: Record<string, unknown>; [k: string]: unknown }, cpm: unknown, startIso: string, settings?: FinanceSettings) {
  const x = project.ext || {}, ext = normalizeInvestment((x.F73 as Partial<InvestmentExtState>) || { src: 'project' }, project), st = settings || ext.settings;
  const ctx = makeCtx(project, cpm, startIso);
  const cost = C.normalizeModel(x.F32, project), calc = C.calcModel(cost, ctx, { materials: M.normalizeMaterials(x.F59) });
  const expense = FA.fundingExpense(calc, cost, FN.normalizeFunding(x.F64), dayToIso, startIso).expense;
  const phaseCost = Object.fromEntries(Object.entries(calc.byPhase as Record<string, { total: number }>).filter(([k]) => !/^\(/.test(k)).map(([k, v]) => [k, v.total]));
  const rows = P.classify(project as Parameters<typeof P.classify>[0], ext.generated as Parameters<typeof P.classify>[1], startIso), plan = P.planPayments(ctx, ext.pay, phaseCost);
  // ASSUMED: with no saved F73 record, a Spider cost component's Discount (npvRate) is its rate per analysis period and f_Capital its capitalisation flag; the
  // receipts line keeps the 8 % default (no Spider column feeds it) and a capitalised cost line is the MIRR reinvestment line unless CODEMIRR names another
  const costComps = cost.components as Array<{ id: string; name: string; code: string; npvRate?: number; capital?: boolean; funding?: boolean }>;
  const calcLines = calc.lines as Array<{ comp: string; daily: Map<number, number>; act?: string | null }>;
  const byComp = !x.F73 && costComps.some(c => c.npvRate || c.capital)
    ? costComps.map(c => ({ name: c.name, code: c.code, rate: +(c.npvRate ?? 0) || 0, capitalise: !!c.capital,
      costs: calcLines.filter(l => l.comp === c.id && !c.funding).flatMap(l => [...l.daily].filter(([, v]) => v > 0).map(([t, v]) => ({ date: dayToIso(startIso, t), amount: -v }))) })).filter(c => c.costs.length) : null;
  const fields = st.applyTypes === true ? Object.values(typeFields({ calc, cmodel: cost, centres: normalizeCentres(x.F58) as unknown as Parameters<typeof typeFields>[0]['centres'], mats: M.normalizeMaterials(x.F59), ctx })).flat() : null;
  const comps = applyRules(investmentComponents(ext, st, { project, expense, rows, plan, byComp, fields }), st);
  const bad = checkSelection(comps, st); if (bad) throw new Error(bad);
  return { settings: st, result: analyse({ components: comps, ...optsOf(st) }) };
}

/**
 * T-03: NPV, IRR and MIRR of every activity from its own cash flow: the cost lines it carries (spread by day, actuals included, funding components excluded) as outflows and
 * the payment milestones the F73 generator made on it (ext.F73.generated) as inflows, by analysis period from its first dated amount. -> Map(activity id -> { npv, irr, mirr, npvPlan, irrPlan, payback });
 * an activity with no dated amount is absent, and irr / mirr are null when the flows have no sign change or no unique rate (analyse says why).
 * ASSUMED: the rates are the project analysis' (investment line for the costs, receipts line for the payments, settings.useDiscount off = 0), each activity discounted to the
 * period of its own first amount (not the project's first period), and the F73 field selection does not apply (an activity has no components to pick).
 */
export function analyseActivities(project: { key?: string; dataDate?: number; ext?: Record<string, unknown>; [k: string]: unknown }, cpm: unknown, startIso: string, settings?: FinanceSettings): Map<string, ActivityFinanceSummary> {
  return activityFinance(activityCashFlows(project, cpm, startIso, settings));
}

/** The input of activityFinance: the options, the two rates, the dates and per activity its dated amounts { date, amount, rec } (rec = a payment). Plain data (the Rust port's input). */
export function activityCashFlows(project: { key?: string; dataDate?: number; ext?: Record<string, unknown>; [k: string]: unknown }, cpm: unknown, startIso: string, settings?: FinanceSettings): ActivityFinanceInput {
  const x = project.ext || {}, ext = normalizeInvestment((x.F73 as Partial<InvestmentExtState>) || { src: 'project' }, project), st = settings || ext.settings;
  const ctx = makeCtx(project, cpm, startIso);
  const cost = C.normalizeModel(x.F32, project), calc = C.calcModel(cost, ctx, { materials: M.normalizeMaterials(x.F59) });
  const funding = new Set((cost.components as Array<{ id: string; funding?: boolean }>).filter(c => c.funding).map(c => c.id)), by = new Map<string, ActivityCashFlowItem[]>();
  const add = (id: string, item: ActivityCashFlowItem): void => { const arr = by.get(id); if (arr) arr.push(item); else by.set(id, [item]); };
  for (const l of calc.lines as Array<{ act?: string | null; comp: string; daily: Map<number, number> }>) if (l.act != null && !funding.has(l.comp)) for (const [t, v] of l.daily) if (v > 0) add(l.act, { date: dayToIso(startIso, t), amount: -v, rec: false });
  for (const r of ext.generated) if (r.id != null) add(r.id, { date: r.due, amount: +r.amount || 0, rec: true });
  // the rates as analyse() reads them (+rate || 0; a blank capitalisation rate is none)
  const i0 = ext.comps[0] || ({} as FinanceComponentLike), i1 = ext.comps[1] || ({} as FinanceComponentLike);
  const line = (c: FinanceComponentLike) => ({ rate: +(st.useDiscount ? c.rate ?? 8 : 0) || 0, capitalise: !!c.capitalise, capRate: c.capRate != null && c.capRate !== '' ? +c.capRate : null });
  return { period: st.period, method: st.method, at: st.at, payback: st.payback, rateBasis: st.rateBasis, inv: line(i0), rec: line(i1), startIso, ddIso: dayToIso(startIso, (project.dataDate ?? 0) | 0), acts: [...by] };
}

/** activityCashFlows -> Map(activity id -> { npv, irr, mirr, npvPlan, irrPlan, payback }). Pure (the reference of engine-rs solvarium-fields finance.rs). */
export function activityFinance({ period, method, at, payback, rateBasis, inv, rec, startIso, ddIso, acts }: ActivityFinanceInput): Map<string, ActivityFinanceSummary> {
  const out = new Map<string, ActivityFinanceSummary>();
  const run = (items: ActivityCashFlowItem[]) => {
    const from = items.map(i => i.date).sort()[0], flows = (r: boolean) => periodFlows(items.filter(i => i.rec === r), period, from);
    return analyse({ components: [{ name: 'Investment', code: 'INV', ...inv, flows: flows(false) }, { name: 'Receipts', code: 'REC', ...rec, flows: flows(true) }], period, method, at, rateBasis });
  };
  // RS-FLD.2: [Remaining] = the same analysis on the amounts dated on or after the data date (help idh_setupcalccost: the remaining scheduled part; all of it without actuals).
  // Payback period (help idh_calceconeffect: the date income equals the funds invested) = the day the cumulative undiscounted flow of the activity reaches zero, first or
  // last crossing per the settings. ASSUMED (no export carries them): remaining amounts discounted to their own first period (none left: NPV 0), payback counted by day, not by analysis period.
  const dayOf = (iso: string): number => isoToDay(startIso, iso);
  for (const [id, items] of acts) {
    const r = run(items), rest = items.filter(i => i.date >= ddIso), q = rest.length ? run(rest) : null;
    const d0 = Math.min(...items.map(i => dayOf(i.date))), daily: number[] = []; for (const i of items) { const k = dayOf(i.date) - d0; daily[k] = (daily[k] || 0) + i.amount; }
    const pb = paybackSolve(Array.from(daily, x => x || 0), { which: payback }).at;
    out.set(id, { npv: r.npv, irr: r.irr, mirr: r.mirr, npvPlan: q ? q.npv : 0, irrPlan: q ? q.irr : null, payback: pb == null ? null : dayToIso(startIso, d0 + Math.ceil(pb - 1e-9)) });
  }
  return out;
}
