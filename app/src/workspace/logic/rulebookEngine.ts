import epccRulebookData from './epccRulebook.json' with { type: 'json' };
import { engineApi } from '../../engine/engineApi.js';
import * as RM from './resModel.js';
import * as ST from './structures.ts';
import * as NB from './normBooks.ts';
import * as FG from './fragnets.ts';
import type { CreditStep } from '../../analysis/progress/credit.ts';
import { rulesOf, withCreditRule } from '../../analysis/progress/credit.ts';

export type RulebookSourceKind = 'benchmark' | 'benchmark_assumption' | 'default';

export const SOURCE_LABELS: Record<RulebookSourceKind, string> = {
  benchmark: 'Benchmark',
  benchmark_assumption: 'Benchmark (assumption)',
  default: 'Tunable default',
};

export function sourceLabelOf(kind: string | null | undefined): string {
  if (kind === 'benchmark' || kind === 'benchmark_assumption' || kind === 'default') {
    return SOURCE_LABELS[kind];
  }
  return SOURCE_LABELS.default;
}

export interface NormDurationInput {
  quantity: number;
  ratePerDay: number | null;
  crews?: number;
  hoursPerDay?: number | null;
  crewSize?: number | null;
}

export interface NormDurationResult {
  status: 'computed' | 'open_norm' | 'zero_quantity';
  quantity: number;
  ratePerDay: number | null;
  crews: number;
  rawDays: number | null;
  durationDays: number | null;
  hoursPerDay: number | null;
  crewSize: number | null;
  manhours: number | null;
}

export interface RulebookActivityInput {
  id: string;
  duration: number;
  quantity?: number | null;
  normKey?: string | null;
  crews?: number | null;
  hoursPerDay?: number | null;
  crewSize?: number | null;
  unit?: string | null;
}

export interface NormRowInput {
  key: string;
  ratePerDay?: number | null;
  unit?: string | null;
  crews?: number | null;
  crewSize?: number | null;
  hoursPerDay?: number | null;
  sourceKind?: string | null;
}

export interface ActivityNormDelta {
  id: string;
  normKey: string | null;
  status: 'computed' | 'open_norm' | 'zero_quantity' | 'skipped';
  beforeDuration: number;
  afterDuration: number;
  manhours: number | null;
  changed: boolean;
  reason: string | null;
}

export interface ApplyNormDurationsResult {
  updatedCount: number;
  openNormCount: number;
  skippedCount: number;
  activities: ActivityNormDelta[];
}

export interface WbsPhaseNode {
  code: string;
  name: string;
  parent?: string | null;
  path?: string;
  level?: number;
}

export interface WbsTemplateRow {
  code: string;
  name: string;
  parent?: string | null;
}

export interface WbsTemplateOptions {
  mode?: 'replace' | 'branch';
  parentCode?: string | null;
  codePrefix?: string | null;
}

export interface ApplyWbsTemplateResult {
  ok: boolean;
  mode: string;
  phases: WbsPhaseNode[];
  addedCount: number;
  codeMap: Record<string, string>;
  pathCodes: Record<string, string>;
  errors: string[];
}

export interface CreditRuleDef {
  key: string;
  name?: string;
  steps: CreditStep[];
  sourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
}

export interface RiskDurationRangeDef {
  bucket: string;
  wbs: string;
  minPct: number;
  maxPct: number;
  sourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
}

export interface RiskEventDef {
  id: string;
  name: string;
  probabilityPct: number;
  impactMinWd: number;
  impactMlWd?: number;
  impactMaxWd: number;
  wbs?: string;
  sourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
}

export interface RiskTemplateDef {
  iterations?: number;
  distribution?: string;
  sourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
  durationRanges: RiskDurationRangeDef[];
  riskEvents: RiskEventDef[];
}

export interface RulebookBookDef {
  code: string;
  name?: string;
  kind: string;
  version?: number;
  organisation?: string;
  sourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
  rows: Array<Record<string, unknown>>;
}

export interface RulebookFragnetDef {
  id: string;
  name: string;
  version?: number;
  phase?: string;
  sourceKind?: RulebookSourceKind | string;
  durationSourceKind?: RulebookSourceKind | string;
  sourceNote?: string;
  items: Array<Record<string, unknown>>;
  resources?: Array<Record<string, unknown>>;
  tieIn?: { after?: string; before?: string };
}

export interface RulebookState {
  books: RulebookBookDef[];
  fragnets: RulebookFragnetDef[];
  creditRules: Record<string, CreditStep[]>;
  riskTemplate: RiskTemplateDef | null;
}

export interface RulebookBundle {
  format?: string;
  v?: number;
  code?: string;
  name?: string;
  version?: number;
  sourceLabels?: Record<string, string>;
  wbsTemplates?: Array<Record<string, unknown>>;
  productivityNorms?: Array<Record<string, unknown>>;
  crews?: Array<Record<string, unknown>>;
  calendars?: Array<Record<string, unknown>>;
  formulas?: Array<Record<string, unknown>>;
  books: RulebookBookDef[];
  fragnets: RulebookFragnetDef[];
  rulesOfCredit: CreditRuleDef[];
  riskTemplate?: RiskTemplateDef | null;
}

export interface RulebookMergeStats {
  booksAdded: number;
  booksUpdated: number;
  fragnetsAdded: number;
  fragnetsUpdated: number;
  creditRulesMerged: number;
  riskRangesMerged: number;
  riskEventsMerged: number;
}

export interface RulebookMergeResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  state: RulebookState;
  stats: RulebookMergeStats;
}

interface EngineIoDoor {
  ioRawCall: (fnName: string, args: unknown[]) => { ok: boolean; fallback: boolean; value: unknown };
}

const ioDoor: EngineIoDoor = engineApi as unknown as EngineIoDoor;

function callRulebookWasm<T>(fnName: string, payload: unknown): T {
  const res = ioDoor.ioRawCall(fnName, [JSON.stringify(payload)]);
  if (!res.ok || typeof res.value !== 'string') {
    throw new Error(`[rulebookEngine] ${fnName} requires solvarium-wasm (run: node app/scripts/build-engine-wasm.mjs)`);
  }
  const parsed = JSON.parse(res.value) as Record<string, unknown>;
  if (parsed && parsed.unsupported === true && typeof parsed.error === 'string') {
    throw new Error(`[rulebookEngine] ${fnName}: ${parsed.error}`);
  }
  return parsed as T;
}

export function getEpccRulebook(): RulebookBundle {
  return structuredClone(epccRulebookData as unknown as RulebookBundle);
}

export function computeNormDuration(input: NormDurationInput): NormDurationResult {
  return callRulebookWasm<NormDurationResult>('rulebook_compute_norm_duration', {
    quantity: input.quantity,
    ratePerDay: input.ratePerDay,
    crews: input.crews ?? 1,
    hoursPerDay: input.hoursPerDay ?? null,
    crewSize: input.crewSize ?? null,
  });
}

export function applyNormDurationsToActivities(
  activities: RulebookActivityInput[],
  normRows: NormRowInput[],
): ApplyNormDurationsResult {
  return callRulebookWasm<ApplyNormDurationsResult>('rulebook_apply_norm_durations', {
    activities,
    normRows,
  });
}

function extractNormRows(project: Record<string, any>, normBookOrRows?: RulebookBookDef | NormRowInput[] | null): NormRowInput[] {
  const rawRows: Array<Record<string, any>> = Array.isArray(normBookOrRows)
    ? normBookOrRows
    : normBookOrRows && Array.isArray(normBookOrRows.rows)
      ? (normBookOrRows.rows as Array<Record<string, any>>)
      : (((project.ext || {}).F48 || {}).books || [])
          .filter((b: Record<string, any>) => b && b.kind === 'productivity')
          .flatMap((b: Record<string, any>) => (Array.isArray(b.rows) ? b.rows : []));

  return rawRows.map((r) => {
    const hpd = r.hoursPerDay != null && Number.isFinite(Number(r.hoursPerDay)) ? Number(r.hoursPerDay) : null;
    const explicitDaily = 'ratePerDay' in r
      ? (r.ratePerDay === null || r.ratePerDay === '' ? null : Number(r.ratePerDay))
      : (r.value != null && Number.isFinite(Number(r.value)) && Number(r.value) > 0 && hpd ? Number(r.value) * hpd : null);
    return {
      key: String(r.key || '').trim().toUpperCase(),
      ratePerDay: explicitDaily != null && Number.isFinite(explicitDaily) ? explicitDaily : null,
      unit: r.unit != null ? String(r.unit) : null,
      crews: r.crews != null && Number.isFinite(Number(r.crews)) ? Number(r.crews) : null,
      crewSize: r.crewSize != null && Number.isFinite(Number(r.crewSize)) ? Number(r.crewSize) : null,
      hoursPerDay: hpd,
      sourceKind: r.sourceKind != null ? String(r.sourceKind) : null,
    };
  });
}

export function recalcProjectNormDurations<T extends Record<string, any>>(
  project: T,
  normBookOrRows?: RulebookBookDef | NormRowInput[] | null,
): ApplyNormDurationsResult & { project: T } {
  const normRows = extractNormRows(project, normBookOrRows);
  const assignments = RM.readAssignments(project);
  const actInputs: RulebookActivityInput[] = (project.activities || []).map((a: Record<string, any>) => {
    const actAssigns = (assignments.byAct.get(a.id) || []) as Array<Record<string, any>>;
    const firstKeyed = actAssigns.find((x) => x.typeKey);
    const vol = RM.volumeOf(project, a.id);
    const qty = a.qty != null && Number.isFinite(Number(a.qty))
      ? Number(a.qty)
      : (vol && Number.isFinite(Number(vol.vol)) ? Number(vol.vol) : null);
    const normKey = a.normKey
      ? String(a.normKey)
      : (firstKeyed ? String(firstKeyed.typeKey) : null);
    const crews = a.crews != null && Number.isFinite(Number(a.crews))
      ? Number(a.crews)
      : (firstKeyed && Number.isFinite(Number(firstKeyed.number)) ? Number(firstKeyed.number) : null);
    return {
      id: String(a.id),
      duration: Math.max(0, Math.round(Number(a.dur) || 0)),
      quantity: qty,
      normKey,
      crews,
      hoursPerDay: a.hoursPerDay != null && Number.isFinite(Number(a.hoursPerDay)) ? Number(a.hoursPerDay) : null,
      crewSize: a.crewSize != null && Number.isFinite(Number(a.crewSize)) ? Number(a.crewSize) : null,
      unit: a.unit != null ? String(a.unit) : (vol && vol.unit ? String(vol.unit) : null),
    };
  });

  const result = applyNormDurationsToActivities(actInputs, normRows);
  const byId = new Map(result.activities.map((d) => [d.id, d]));
  const nextActivities = (project.activities || []).map((a: Record<string, any>) => {
    const delta = byId.get(String(a.id));
    if (!delta || delta.status !== 'computed') return a;
    return {
      ...a,
      dur: delta.afterDuration,
      ...(delta.manhours != null ? { manhours: delta.manhours } : {}),
    };
  });

  return {
    ...result,
    project: { ...project, activities: nextActivities },
  };
}

function templateRowsFrom(templateOrBook: RulebookBookDef | WbsTemplateRow[] | Record<string, any>): WbsTemplateRow[] {
  if (Array.isArray(templateOrBook)) return templateOrBook;
  if (Array.isArray(templateOrBook.rows)) {
    return (templateOrBook.rows as Array<Record<string, any>>).map((r) => {
      const cells = (r.cells || r) as Record<string, any>;
      return {
        code: String(cells.CODE ?? cells.code ?? r.key ?? '').trim(),
        name: String(cells.NAME ?? cells.name ?? cells.CODE ?? r.key ?? '').trim(),
        parent: cells.PARENT != null && String(cells.PARENT).trim() !== ''
          ? String(cells.PARENT).trim()
          : (cells.parent != null && String(cells.parent).trim() !== '' ? String(cells.parent).trim() : null),
      };
    });
  }
  if ('tree' in templateOrBook && templateOrBook.tree && typeof templateOrBook.tree === 'object') {
    const out: WbsTemplateRow[] = [];
    const walk = (node: Record<string, any>, parentCode: string | null) => {
      const code = String(node.code || '').trim();
      out.push({ code, name: String(node.name || code).trim(), parent: parentCode });
      for (const child of (node.children || []) as Array<Record<string, any>>) walk(child, code);
    };
    walk(templateOrBook.tree as Record<string, any>, null);
    return out;
  }
  return [];
}

export function applyWbsTemplate(
  existingPhases: WbsPhaseNode[],
  templateRows: WbsTemplateRow[],
  options: WbsTemplateOptions = {},
): ApplyWbsTemplateResult {
  return callRulebookWasm<ApplyWbsTemplateResult>('rulebook_apply_wbs_template', {
    existingPhases,
    templateRows,
    options: {
      mode: options.mode || 'replace',
      parentCode: options.parentCode ?? null,
      codePrefix: options.codePrefix ?? null,
    },
  });
}

export function applyWbsTemplateToProject<T extends Record<string, any>>(
  project: T,
  templateOrBook: RulebookBookDef | WbsTemplateRow[] | Record<string, any>,
  options: WbsTemplateOptions = {},
): ApplyWbsTemplateResult & { project: T } {
  const mode = options.mode === 'branch' ? 'branch' : 'replace';
  const existingNodes: WbsPhaseNode[] = mode === 'branch'
    ? ST.mainTree(project).nodes.map((n: Record<string, any>) => ({
        code: String(n.code),
        name: String(n.name),
        parent: n.parent ? String(n.parent) : null,
        path: String(n.path),
        level: Number(n.level) || 1,
      }))
    : [];

  const templateRows = templateRowsFrom(templateOrBook);
  const res = applyWbsTemplate(existingNodes, templateRows, { ...options, mode });
  if (!res.ok) return { ...res, project };

  const f21 = { ...((project.ext && project.ext.F21) || {}) };
  const nextCodes = mode === 'replace'
    ? { ...res.pathCodes }
    : { ...(f21.codes || {}), ...res.pathCodes };
  const allPaths = res.phases.map((p) => p.path).filter((x): x is string => Boolean(x));
  const nextEmpty = mode === 'replace'
    ? allPaths
    : Array.from(new Set([...(f21.empty || []), ...allPaths]));

  const nextProject: T = {
    ...project,
    ext: {
      ...(project.ext || {}),
      F21: {
        ...f21,
        codes: nextCodes,
        empty: nextEmpty,
      },
    },
  };
  return { ...res, project: nextProject };
}

export function createProjectFromWbsTemplate(
  templateOrBook: RulebookBookDef | WbsTemplateRow[] | Record<string, any>,
  opts: { name?: string; startDate?: string; baseProject?: Record<string, any> } = {},
): ApplyWbsTemplateResult & { project: Record<string, any> } {
  const base = opts.baseProject
    ? structuredClone(opts.baseProject)
    : {
        key: 'custom',
        name: opts.name || String((templateOrBook as Record<string, any>).name || 'Rule Book WBS Project'),
        startDate: opts.startDate || '2027-01-04',
        defaultCal: 'wd5',
        calendars: { wd5: { name: '5-day standard', workdays: [1, 2, 3, 4, 5], hoursPerDay: 8 } },
        resources: [],
        activities: [],
        ext: {},
      };
  if (opts.name) base.name = opts.name;
  if (opts.startDate) base.startDate = opts.startDate;
  return applyWbsTemplateToProject(base, templateOrBook, { mode: 'replace' });
}

export function validateAndMergeRulebook(
  existingState: Partial<RulebookState>,
  bundle: RulebookBundle,
): RulebookMergeResult {
  return callRulebookWasm<RulebookMergeResult>('rulebook_validate_and_merge', {
    existingState: {
      books: existingState.books || [],
      fragnets: existingState.fragnets || [],
      creditRules: existingState.creditRules || {},
      riskTemplate: existingState.riskTemplate ?? null,
    },
    bundle: {
      code: bundle.code ?? null,
      name: bundle.name ?? null,
      books: bundle.books || [],
      fragnets: bundle.fragnets || [],
      rulesOfCredit: bundle.rulesOfCredit || [],
      riskTemplate: bundle.riskTemplate ?? null,
    },
  });
}

export function loadRuleBookIntoProject<T extends Record<string, any>>(
  project: T,
  bundle: RulebookBundle = getEpccRulebook(),
): RulebookMergeResult & { project: T } {
  const f48 = ((project.ext || {}).F48 || {}) as Record<string, any>;
  const f66 = ((project.ext || {}).F66 || {}) as Record<string, any>;
  const existingState: RulebookState = {
    books: Array.isArray(f48.books) ? (f48.books as RulebookBookDef[]) : [],
    fragnets: Array.isArray(f48.fragnets) ? (f48.fragnets as RulebookFragnetDef[]) : [],
    creditRules: rulesOf(project),
    riskTemplate: (f66.rulebookRiskTemplate as RiskTemplateDef | null) ?? null,
  };

  const merged = validateAndMergeRulebook(existingState, bundle);
  if (!merged.ok) return { ...merged, project };

  let nextProject: Record<string, any> = {
    ...project,
    ext: {
      ...(project.ext || {}),
      F48: {
        ...f48,
        books: merged.state.books,
        fragnets: merged.state.fragnets,
        loadedRulebook: {
          code: bundle.code || 'SOLV-EPCC-RB',
          name: bundle.name || 'EPCC & Offshore Reference Rule Book',
          version: bundle.version || 1,
        },
      },
    },
  };

  for (const [key, steps] of Object.entries(merged.state.creditRules)) {
    nextProject = withCreditRule(nextProject, key, steps);
  }

  if (merged.state.riskTemplate) {
    const rt = merged.state.riskTemplate;
    const existingEvents = Array.isArray(f66.events) ? (f66.events as Array<Record<string, any>>) : [];
    const byEvId = new Map<string, Record<string, any>>(existingEvents.map((e) => [String(e.id), e]));
    for (const ev of rt.riskEvents || []) {
      const prev = byEvId.get(ev.id) || {};
      byEvId.set(ev.id, {
        ...prev,
        id: ev.id,
        name: ev.name,
        prob: ev.probabilityPct,
        o: ev.impactMinWd,
        ml: ev.impactMlWd ?? Math.round((ev.impactMinWd + ev.impactMaxWd) / 2),
        p: ev.impactMaxWd,
        acts: Array.isArray(prev.acts) ? prev.acts : [],
        sourceKind: ev.sourceKind || 'benchmark_assumption',
      });
    }
    nextProject = {
      ...nextProject,
      ext: {
        ...(nextProject.ext || {}),
        F66: {
          ...f66,
          iterations: rt.iterations || f66.iterations || 3000,
          dist: rt.distribution || f66.dist || 'tri',
          events: [...byEvId.values()],
          rulebookRiskTemplate: rt,
        },
      },
    };
  }

  return { ...merged, project: nextProject as T };
}

export function importRuleBookJson(jsonText: string | Record<string, unknown>): {
  ok: boolean;
  format: 'solvarium-rulebook' | 'schedmate-reference-books' | 'schedmate-fragnets' | 'unknown';
  bundle: RulebookBundle | null;
  errors: string[];
} {
  let parsed: Record<string, any>;
  try {
    parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : (jsonText as Record<string, any>);
  } catch (e: unknown) {
    const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message?: unknown }).message) : String(e);
    return { ok: false, format: 'unknown', bundle: null, errors: [`invalid JSON: ${msg}`] };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, format: 'unknown', bundle: null, errors: ['payload must be a JSON object'] };
  }

  if (parsed.format === 'schedmate-reference-books' || (Array.isArray(parsed.books) && !Array.isArray(parsed.fragnets) && !Array.isArray(parsed.rulesOfCredit))) {
    const r = NB.parseBooks(parsed);
    if (r.problems.length) {
      return { ok: false, format: 'schedmate-reference-books', bundle: null, errors: r.problems.map((p: any) => `${p.code}: ${p.detail}`) };
    }
    return {
      ok: true,
      format: 'schedmate-reference-books',
      bundle: {
        format: 'solvarium-rulebook',
        v: 1,
        books: r.books as RulebookBookDef[],
        fragnets: [],
        rulesOfCredit: [],
        riskTemplate: null,
      },
      errors: [],
    };
  }

  if (parsed.format === 'schedmate-fragnets' || (Array.isArray(parsed.fragnets) && !Array.isArray(parsed.books) && !Array.isArray(parsed.rulesOfCredit))) {
    const r = FG.parseLibrary(parsed);
    if (r.problems.length) {
      return { ok: false, format: 'schedmate-fragnets', bundle: null, errors: r.problems.map((p) => `${p.code}: ${p.detail}`) };
    }
    const fragnets: RulebookFragnetDef[] = r.fragnets.map((f) => ({
      ...f,
      sourceKind: f.sourceKind || 'default',
    }));
    return {
      ok: true,
      format: 'schedmate-fragnets',
      bundle: {
        format: 'solvarium-rulebook',
        v: 1,
        books: [],
        fragnets,
        rulesOfCredit: [],
        riskTemplate: null,
      },
      errors: [],
    };
  }

  const candidate: RulebookBundle = {
    format: 'solvarium-rulebook',
    v: Number(parsed.v) || 1,
    code: parsed.code ? String(parsed.code) : undefined,
    name: parsed.name ? String(parsed.name) : undefined,
    version: parsed.version ? Number(parsed.version) : 1,
    books: Array.isArray(parsed.books) ? (parsed.books as RulebookBookDef[]) : [],
    fragnets: Array.isArray(parsed.fragnets) ? (parsed.fragnets as RulebookFragnetDef[]) : [],
    rulesOfCredit: Array.isArray(parsed.rulesOfCredit) ? (parsed.rulesOfCredit as CreditRuleDef[]) : [],
    riskTemplate: (parsed.riskTemplate as RiskTemplateDef | null) ?? null,
  };

  const check = validateAndMergeRulebook({}, candidate);
  if (!check.ok) {
    return { ok: false, format: 'solvarium-rulebook', bundle: null, errors: check.errors };
  }
  return { ok: true, format: 'solvarium-rulebook', bundle: candidate, errors: [] };
}

export function exportRuleBookJson(
  project: Record<string, any>,
  opts: { code?: string; name?: string } = {},
): string {
  const f48 = ((project.ext || {}).F48 || {}) as Record<string, any>;
  const f66 = ((project.ext || {}).F66 || {}) as Record<string, any>;
  const creditMap = rulesOf(project);
  const loaded = (f48.loadedRulebook || {}) as Record<string, any>;

  const rulesOfCredit: CreditRuleDef[] = Object.entries(creditMap).map(([key, steps]) => ({
    key,
    name: key,
    steps,
    sourceKind: 'default',
  }));

  const bundle: RulebookBundle = {
    format: 'solvarium-rulebook',
    v: 1,
    code: opts.code || loaded.code || 'SOLV-RULEBOOK',
    name: opts.name || loaded.name || `${project.name || 'Project'} Rule Book`,
    version: Number(loaded.version) || 1,
    sourceLabels: { ...SOURCE_LABELS },
    books: Array.isArray(f48.books) ? (f48.books as RulebookBookDef[]) : [],
    fragnets: Array.isArray(f48.fragnets) ? (f48.fragnets as RulebookFragnetDef[]) : [],
    rulesOfCredit,
    riskTemplate: (f66.rulebookRiskTemplate as RiskTemplateDef | null) ?? null,
  };
  return JSON.stringify(bundle, null, 2);
}
