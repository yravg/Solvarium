/**
 * Strict-TS bridge for Solvarium's 6 connected 4D & schedule-controls Rust/WASM workflows
 * (`solvarium_core::model4d_flow` via `solvarium-wasm`).
 *
 * Exposes typed low-level WASM wrappers plus convenience adapters reading Solvarium's
 * native project schema (`project.activities`, `project.phases`, `project.ext.F187.links`,
 * `project.ext.F12.ifc`, `project.ext.F48`, `project.ext.F66`, `project.ext.risk`).
 */
import { engineApi } from '../../engine/engineApi.js';

export type ScheduleDayValue = number | string;
export type CompletenessStatus = 'present' | 'partial' | 'missing';
export type FourDOverlayMode = 'status' | 'critical_path' | 'baseline_variance' | 'mc_criticality';
export type FourDGroupByMode = 'area_deck' | 'commissioning_system';

// ---------------------------------------------------------------------------
// Feature 1: Model-to-WBS Assistant
// ---------------------------------------------------------------------------

export interface ModelElementInput {
  id: string;
  name?: string | null;
  discipline?: string | null;
  areaModule?: string | null;
  deck?: string | null;
  facility?: string | null;
  ifcClass?: string | null;
  commissioningSystem?: string | null;
  excluded?: boolean;
  exclusionCategory?: string | null;
  exclusionReason?: string | null;
  elementCount?: number | null;
}

export interface ModelExclusionInput {
  elementId: string;
  category: string;
  reason: string;
  count?: number | null;
}

export interface WbsTemplateHint {
  code: string;
  name: string;
  facilityKeywords?: string[];
  sampleLevels?: string[];
}

export interface GroupCount {
  name: string;
  count: number;
  pct: number;
}

export interface ExclusionCategorySummary {
  category: string;
  count: number;
  reasons: string[];
}

export interface ExcludedElementRecord {
  elementId: string;
  category: string;
  reason: string;
  count: number;
}

export interface Reconciliation100Rule {
  parentCount: number;
  sumChildrenByArea: number;
  sumChildrenByDiscipline: number;
  areaDelta: number;
  disciplineDelta: number;
  passed: boolean;
  unassignedElementIds: string[];
  unassignedAreaIds: string[];
  unassignedDisciplineIds: string[];
}

export interface ProposedWbsNode {
  code: string;
  name: string;
  level: number;
  parent: string | null;
  elementCount: number;
}

export interface ProposedWbsMatch {
  templateCode: string;
  templateName: string;
  matchScore: number;
  matchedSignals: string[];
  proposedLevels: ProposedWbsNode[];
}

export interface ModelToWbsAuditResult {
  totalModelElements: number;
  workElementCount: number;
  excludedElementCount: number;
  byDiscipline: GroupCount[];
  byArea: GroupCount[];
  excludedByCategory: ExclusionCategorySummary[];
  excludedElements: ExcludedElementRecord[];
  reconciliation: Reconciliation100Rule;
  proposedWbs: ProposedWbsMatch[];
}

// ---------------------------------------------------------------------------
// Feature 2: Schedule Input Completeness Check
// ---------------------------------------------------------------------------

export interface ContractMilestonesEvidence {
  milestoneCount?: number;
  hasContractDates?: boolean;
  hasScopeBaseline?: boolean;
  constrainedMilestoneCount?: number;
}

export interface MdrVendorDataEvidence {
  mdrDeliverableCount?: number;
  vendorDataCount?: number;
  hasEngineeringRegister?: boolean;
}

export interface BoqMtoQuantitiesEvidence {
  quantityActivityCount?: number;
  normLinkedActivityCount?: number;
  hasProductivityNorms?: boolean;
  boqItemCount?: number;
}

export interface VendorLeadTimesEvidence {
  procurementActivityCount?: number;
  longLeadCount?: number;
  hasVendorDurations?: boolean;
}

export interface ExecutionPlanEvidence {
  executionStageCount?: number;
  stagesPresent?: string[];
  logicLinkCount?: number;
}

export interface CommissioningSystemsEvidence {
  commissioningActivityCount?: number;
  distinctSystemCount?: number;
  hasSystemBreakdown?: boolean;
}

export interface ScheduleCompletenessInput {
  has3dModel?: boolean;
  modelElementCount?: number;
  activityCount?: number;
  linked3dActivityCount?: number;
  contractMilestones?: ContractMilestonesEvidence;
  mdrVendorData?: MdrVendorDataEvidence;
  boqMtoQuantities?: BoqMtoQuantitiesEvidence;
  vendorLeadTimes?: VendorLeadTimesEvidence;
  executionPlan?: ExecutionPlanEvidence;
  commissioningSystems?: CommissioningSystemsEvidence;
}

export interface CompletenessInputAssessment {
  key: string;
  label: string;
  status: CompletenessStatus;
  weightPct: number;
  earnedPct: number;
  evidenceCounts: Record<string, number>;
  summary: string;
  rulebookSuggestions: string[];
}

export interface ScheduleCompletenessResult {
  modelBaselinePct: number;
  scorePct: number;
  presentCount: number;
  partialCount: number;
  missingCount: number;
  readinessBand: 'model_only' | 'partial_controls' | 'controls_ready' | 'execution_grade';
  inputs: CompletenessInputAssessment[];
}

// ---------------------------------------------------------------------------
// Feature 3: Automatic 3D Element-to-Activity Linking
// ---------------------------------------------------------------------------

export interface LinkableElementInput {
  id: string;
  bindingKey?: string | null;
  name?: string | null;
  areaModule?: string | null;
  deck?: string | null;
  discipline?: string | null;
  component?: string | null;
  ifcClass?: string | null;
  excluded?: boolean;
}

export interface LinkableActivityInput {
  id: string;
  name: string;
  wbsCode?: string | null;
  elementId?: string | null;
  elementIds?: string[];
  bindingKey?: string | null;
  areaModule?: string | null;
  deck?: string | null;
  discipline?: string | null;
  component?: string | null;
  phaseKind?: string | null;
  isPhysical?: boolean | null;
}

export interface ExistingLinkInput {
  elementId: string;
  activityId: string;
  source?: string | null;
}

export interface BindingPatternInput {
  templateId: string;
  pattern: string;
  example?: string | null;
}

export interface AutoLinkRecord {
  elementId: string;
  activityId: string;
  method: 'existing_explicit' | 'exact_element_id' | 'binding_pattern' | 'structured_tokens' | string;
  confidence: number;
  matchedPattern: string | null;
}

export interface UnmatchedElement {
  elementId: string;
  name: string | null;
  areaModule: string | null;
  discipline: string | null;
  reason: string;
}

export interface UnmatchedActivity {
  activityId: string;
  name: string;
  wbsCode: string | null;
  phaseKind: string | null;
  reason: string;
}

export interface AutoLinkResult {
  links: AutoLinkRecord[];
  totalWorkElements: number;
  excludedElementsSkipped: number;
  linkedElementsCount: number;
  linkedElementsPct: number;
  totalPhysicalActivities: number;
  linkedActivitiesCount: number;
  linkedActivitiesPct: number;
  methodCounts: Record<string, number>;
  unmatchedElements: UnmatchedElement[];
  unmatchedActivities: UnmatchedActivity[];
}

// ---------------------------------------------------------------------------
// Features 4, 5 & 6: 4D Playback + Overlays + View Switch
// ---------------------------------------------------------------------------

export interface FourDActivityInput {
  id: string;
  name: string;
  earlyStart: ScheduleDayValue;
  earlyFinish: ScheduleDayValue;
  lateStart?: ScheduleDayValue | null;
  lateFinish?: ScheduleDayValue | null;
  baselineStart?: ScheduleDayValue | null;
  baselineFinish?: ScheduleDayValue | null;
  actualStart?: ScheduleDayValue | null;
  actualFinish?: ScheduleDayValue | null;
  pctComplete?: number | null;
  totalFloat: number;
  isCritical?: boolean | null;
  criticalityIndex?: number | null;
  areaDeck?: string | null;
  commissioningSystem?: string | null;
  phaseKind?: string | null;
}

export interface FourDElementInput {
  id: string;
  name?: string | null;
  areaDeck?: string | null;
  commissioningSystem?: string | null;
  discipline?: string | null;
  excluded?: boolean;
}

export interface ElementActivityLinkInput {
  elementId: string;
  activityId: string;
}

export interface FourDFrameInput {
  playbackDate: ScheduleDayValue;
  dataDate: ScheduleDayValue;
  activities: FourDActivityInput[];
  elements: FourDElementInput[];
  links: ElementActivityLinkInput[];
  overlayMode: FourDOverlayMode;
  groupBy: FourDGroupByMode;
}

export interface ElementVisualState {
  elementId: string;
  activityId: string | null;
  groupKey: string;
  status: 'not_started' | 'in_progress' | 'complete' | 'unlinked' | string;
  visualClass: string;
  isCritical: boolean;
  totalFloat: number | null;
  varianceDays: number | null;
  isLateRed: boolean;
  criticalityIndex: number | null;
  mcHeatTier: 'low' | 'moderate' | 'elevated' | 'hotspot' | null;
  floatNotSafe: boolean;
}

export interface GroupFrameSummary {
  groupKey: string;
  groupBy: FourDGroupByMode;
  totalElements: number;
  linkedElements: number;
  notStartedCount: number;
  inProgressCount: number;
  completeCount: number;
  criticalCount: number;
  lateRedCount: number;
  hotspotCount: number;
  floatNotSafeCount: number;
  avgCriticalityIndex: number | null;
  minVarianceDays: number | null;
  elementIds: string[];
  activityIds: string[];
}

export interface FrameTotals {
  totalElements: number;
  linkedElements: number;
  unlinkedElements: number;
  notStartedCount: number;
  inProgressCount: number;
  completeCount: number;
  criticalCount: number;
  lateRedCount: number;
  hotspotCount: number;
  floatNotSafeCount: number;
  overallPctComplete: number;
}

export interface FourDFrameResult {
  playbackDay: number;
  dataDay: number;
  overlayMode: FourDOverlayMode;
  groupBy: FourDGroupByMode;
  elements: ElementVisualState[];
  groups: GroupFrameSummary[];
  totals: FrameTotals;
}

// ---------------------------------------------------------------------------
// WASM bridge
// ---------------------------------------------------------------------------

interface EngineIoDoor {
  ioRawCall: (fnName: string, args: unknown[]) => { ok: boolean; fallback: boolean; value: unknown };
}

const ioDoor: EngineIoDoor = engineApi as unknown as EngineIoDoor;

function callModel4dWasm<T>(fnName: string, payload: unknown): T {
  const res = ioDoor.ioRawCall(fnName, [JSON.stringify(payload)]);
  if (!res.ok || typeof res.value !== 'string') {
    throw new Error(`[model4dFlowEngine] ${fnName} requires solvarium-wasm (run: node app/scripts/build-engine-wasm.mjs)`);
  }
  const parsed = JSON.parse(res.value) as Record<string, unknown>;
  if (parsed && parsed.unsupported === true && typeof parsed.error === 'string') {
    throw new Error(`[model4dFlowEngine] ${fnName}: ${parsed.error}`);
  }
  return parsed as T;
}

export function auditModelToWbs(
  elements: ModelElementInput[],
  exclusions: ModelExclusionInput[] = [],
  wbsTemplates: WbsTemplateHint[] = [],
): ModelToWbsAuditResult {
  return callModel4dWasm<ModelToWbsAuditResult>('model4d_audit_model_to_wbs', {
    elements,
    exclusions,
    wbsTemplates,
  });
}

export function evaluateScheduleCompleteness(
  projectSummary: ScheduleCompletenessInput,
): ScheduleCompletenessResult {
  return callModel4dWasm<ScheduleCompletenessResult>(
    'model4d_evaluate_schedule_completeness',
    projectSummary,
  );
}

export function autoLinkElementsToActivities(
  elements: LinkableElementInput[],
  activities: LinkableActivityInput[],
  existingLinks: ExistingLinkInput[] = [],
  bindingPatterns: BindingPatternInput[] = [],
): AutoLinkResult {
  return callModel4dWasm<AutoLinkResult>('model4d_auto_link_elements_to_activities', {
    elements,
    activities,
    existingLinks,
    bindingPatterns,
  });
}

export function compute4dFrameState(input: FourDFrameInput): FourDFrameResult {
  return callModel4dWasm<FourDFrameResult>('model4d_compute_4d_frame_state', input);
}

// ---------------------------------------------------------------------------
// Convenience adapters reading Solvarium's real project schema
// ---------------------------------------------------------------------------

export interface SolvariumProjectActivity {
  id: string;
  name?: string;
  dur?: number;
  wbs?: string;
  wbsCode?: string;
  phase?: string;
  preds?: unknown[];
  qty?: number | null;
  normKey?: string | null;
  blStart?: number | null;
  blFinish?: number | null;
  actualStart?: number | null;
  actualFinish?: number | null;
  pct?: number | null;
  constraint?: string | null;
  milestone?: boolean;
  areaDeck?: string | null;
  commissioningSystem?: string | null;
  discipline?: string | null;
  phaseKind?: string | null;
  udf_3d_element_id?: string | null;
  elementId?: string | null;
  elementIds?: string[];
  bindingKey?: string | null;
  [k: string]: unknown;
}

export interface SolvariumProjectLike {
  name?: string;
  activities?: SolvariumProjectActivity[];
  phases?: Array<Record<string, unknown>>;
  ext?: {
    F187?: {
      links?: Record<string, string>;
      elements?: Array<
        ModelElementInput & {
          guid?: string;
          cls?: string;
          storey?: string;
          activityId?: string;
        }
      >;
      exclusions?: ModelExclusionInput[];
    };
    F12?: {
      ifc?: {
        bind?: Record<string, string>;
        groups?: Array<{ key: string; n?: number; cls?: string; name?: string }>;
      };
    };
    F48?: {
      books?: Array<{ code?: string; kind?: string; rows?: unknown[] }>;
    };
    F66?: {
      events?: unknown[];
    };
    risk?: {
      crit?: Record<string, number>;
      criticalityIndex?: Record<string, number>;
    };
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface SolvariumCpmLike {
  S?: Record<string, number>;
  F?: Record<string, number>;
  ES?: Record<string, number>;
  EF?: Record<string, number>;
  LS?: Record<string, number>;
  LF?: Record<string, number>;
  TF?: Record<string, number>;
  critical?: string[] | Set<string>;
}

function asString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

export function extractExistingLinksFromProject(project: SolvariumProjectLike): ExistingLinkInput[] {
  const out: ExistingLinkInput[] = [];
  const f187Links = project.ext?.F187?.links;
  if (f187Links && typeof f187Links === 'object') {
    for (const [elementId, activityId] of Object.entries(f187Links)) {
      if (elementId && activityId) {
        out.push({ elementId, activityId, source: 'F187' });
      }
    }
  }
  const f12Bind = project.ext?.F12?.ifc?.bind;
  if (f12Bind && typeof f12Bind === 'object') {
    const seen = new Set(out.map((l) => l.elementId));
    for (const [groupKey, activityId] of Object.entries(f12Bind)) {
      if (groupKey && activityId && !seen.has(groupKey)) {
        out.push({ elementId: groupKey, activityId, source: 'F12' });
      }
    }
  }
  return out;
}

export function extractModelElementsFromProject(project: SolvariumProjectLike): ModelElementInput[] {
  const f187Els = project.ext?.F187?.elements;
  if (Array.isArray(f187Els) && f187Els.length > 0) {
    return f187Els.map((e) => ({
      ...e,
      id: asString(e.guid) ?? e.id,
      areaModule: e.areaModule ?? asString(e.storey),
      ifcClass: e.ifcClass ?? asString(e.cls),
    }));
  }
  const f12Groups = project.ext?.F12?.ifc?.groups;
  if (Array.isArray(f12Groups) && f12Groups.length > 0) {
    return f12Groups.map((g) => ({
      id: g.key,
      name: g.name ?? g.key,
      ifcClass: g.cls ?? null,
      elementCount: typeof g.n === 'number' && g.n > 0 ? g.n : 1,
    }));
  }
  return [];
}

export function auditProjectModelToWbs(
  project: SolvariumProjectLike,
  elementsOverride?: ModelElementInput[],
  exclusionsOverride?: ModelExclusionInput[],
  wbsTemplates: WbsTemplateHint[] = [],
): ModelToWbsAuditResult {
  const elements = elementsOverride ?? extractModelElementsFromProject(project);
  const exclusions = exclusionsOverride ?? project.ext?.F187?.exclusions ?? [];
  return auditModelToWbs(elements, exclusions, wbsTemplates);
}

export function evaluateProjectScheduleCompleteness(
  project: SolvariumProjectLike,
  overrides: Partial<ScheduleCompletenessInput> = {},
): ScheduleCompletenessResult {
  const acts = project.activities ?? [];
  const existingLinks = extractExistingLinksFromProject(project);
  const linkedActIds = new Set(existingLinks.map((l) => l.activityId));
  const elements = extractModelElementsFromProject(project);
  const totalModelCount = elements.reduce((acc, e) => acc + (e.elementCount ?? 1), 0);

  let milestoneCount = 0;
  let constrainedMilestoneCount = 0;
  let mdrDeliverableCount = 0;
  let vendorDataCount = 0;
  let quantityActivityCount = 0;
  let normLinkedActivityCount = 0;
  let procurementActivityCount = 0;
  let longLeadCount = 0;
  let logicLinkCount = 0;
  let commissioningActivityCount = 0;
  const stages = new Set<string>();
  const systems = new Set<string>();

  for (const a of acts) {
    const label = `${a.name ?? ''} ${a.wbs ?? ''} ${a.phase ?? ''} ${a.phaseKind ?? ''}`.toLowerCase();
    const isMs = a.milestone === true || a.dur === 0;
    if (isMs) {
      milestoneCount++;
      if (a.constraint) constrainedMilestoneCount++;
    }
    if (/\b(mdr|ifr|ifa|ifc|afc|drawing|engineering|deliverable|datasheet)\b/.test(label)) {
      mdrDeliverableCount++;
    }
    if (/\b(vendor\s*data|vdr|vendor\s*dwg|supplier\s*doc)\b/.test(label)) {
      vendorDataCount++;
    }
    if (typeof a.qty === 'number' && a.qty > 0) quantityActivityCount++;
    if (asString(a.normKey)) normLinkedActivityCount++;
    if (/\b(procure|po\b|rfq|manufactur|fat\b|deliver|shipping|vendor)\b/.test(label)) {
      procurementActivityCount++;
    }
    if (/\b(long[\s-]*lead|lli\b|compressor|turbine|vessel|pump|transformer)\b/.test(label)) {
      longLeadCount++;
    }
    if (Array.isArray(a.preds)) logicLinkCount += a.preds.length;
    for (const stage of ['fabricat', 'lift', 'load-out', 'loadout', 'tow', 'marine', 'yard', 'install', 'erect']) {
      if (label.includes(stage)) stages.add(stage);
    }
    if (/\b(comm|pre-comm|hydrotest|loop\s*check|energiz|handover|rfs|turnover)\b/.test(label) || a.phaseKind === 'commissioning') {
      commissioningActivityCount++;
    }
    const sys = asString(a.commissioningSystem);
    if (sys) systems.add(sys);
  }

  const prodBooks = (project.ext?.F48?.books ?? []).filter((b) => b.kind === 'productivity');
  const hasProductivityNorms = prodBooks.some((b) => Array.isArray(b.rows) && b.rows.length > 0);
  const hasBaseline = acts.some((a) => a.blFinish != null || a.blStart != null);

  const summary: ScheduleCompletenessInput = {
    has3dModel: totalModelCount > 0 || existingLinks.length > 0,
    modelElementCount: totalModelCount || existingLinks.length,
    activityCount: acts.length,
    linked3dActivityCount: linkedActIds.size,
    contractMilestones: {
      milestoneCount,
      hasContractDates: constrainedMilestoneCount > 0 || milestoneCount >= 2,
      hasScopeBaseline: hasBaseline,
      constrainedMilestoneCount,
      ...overrides.contractMilestones,
    },
    mdrVendorData: {
      mdrDeliverableCount,
      vendorDataCount,
      hasEngineeringRegister: mdrDeliverableCount >= 3,
      ...overrides.mdrVendorData,
    },
    boqMtoQuantities: {
      quantityActivityCount,
      normLinkedActivityCount,
      hasProductivityNorms,
      boqItemCount: quantityActivityCount,
      ...overrides.boqMtoQuantities,
    },
    vendorLeadTimes: {
      procurementActivityCount,
      longLeadCount,
      hasVendorDurations: procurementActivityCount >= 2,
      ...overrides.vendorLeadTimes,
    },
    executionPlan: {
      executionStageCount: stages.size,
      stagesPresent: Array.from(stages).sort(),
      logicLinkCount,
      ...overrides.executionPlan,
    },
    commissioningSystems: {
      commissioningActivityCount,
      distinctSystemCount: systems.size,
      hasSystemBreakdown: systems.size >= 2,
      ...overrides.commissioningSystems,
    },
  };

  return evaluateScheduleCompleteness(summary);
}

export function autoLinkProjectElements(
  project: SolvariumProjectLike,
  elements: LinkableElementInput[],
  bindingPatterns: BindingPatternInput[] = [],
): AutoLinkResult {
  const existingLinks = extractExistingLinksFromProject(project);
  const activities: LinkableActivityInput[] = (project.activities ?? []).map((a) => ({
    id: a.id,
    name: a.name ?? a.id,
    wbsCode: asString(a.wbsCode) ?? asString(a.wbs) ?? asString(a.phase),
    elementId: asString(a.udf_3d_element_id) ?? asString(a.elementId),
    elementIds: Array.isArray(a.elementIds) ? a.elementIds.filter((x): x is string => typeof x === 'string') : [],
    bindingKey: asString(a.bindingKey),
    areaModule: asString(a.areaDeck),
    discipline: asString(a.discipline),
    phaseKind: asString(a.phaseKind),
  }));
  return autoLinkElementsToActivities(elements, activities, existingLinks, bindingPatterns);
}

export function computeProject4dFrameState(
  project: SolvariumProjectLike,
  cpm: SolvariumCpmLike | null | undefined,
  options: {
    playbackDate: ScheduleDayValue;
    dataDate: ScheduleDayValue;
    overlayMode: FourDOverlayMode;
    groupBy: FourDGroupByMode;
    elements?: FourDElementInput[];
    links?: ElementActivityLinkInput[];
    criticalityByActivity?: Record<string, number>;
  },
): FourDFrameResult {
  const critSet = new Set<string>(
    Array.isArray(cpm?.critical) ? cpm.critical : cpm?.critical ? Array.from(cpm.critical) : [],
  );
  const riskCrit =
    options.criticalityByActivity ??
    project.ext?.risk?.criticalityIndex ??
    project.ext?.risk?.crit ??
    {};

  const activities: FourDActivityInput[] = (project.activities ?? []).map((a) => {
    const es = cpm?.ES?.[a.id] ?? cpm?.S?.[a.id] ?? 0;
    const ef = cpm?.EF?.[a.id] ?? cpm?.F?.[a.id] ?? es + (a.dur ?? 0);
    const tf = cpm?.TF?.[a.id] ?? 0;
    const rawCi = riskCrit[a.id];
    const normalizedCi =
      typeof rawCi === 'number' && Number.isFinite(rawCi)
        ? rawCi <= 1 && rawCi > 0 && !options.criticalityByActivity && project.ext?.risk?.crit
          ? rawCi * 100
          : rawCi
        : null;

    return {
      id: a.id,
      name: a.name ?? a.id,
      earlyStart: es,
      earlyFinish: ef,
      lateStart: cpm?.LS?.[a.id] ?? null,
      lateFinish: cpm?.LF?.[a.id] ?? null,
      baselineStart: a.blStart ?? null,
      baselineFinish: a.blFinish ?? null,
      actualStart: a.actualStart ?? null,
      actualFinish: a.actualFinish ?? null,
      pctComplete: a.pct ?? null,
      totalFloat: tf,
      isCritical: critSet.size > 0 ? critSet.has(a.id) : tf <= 0,
      criticalityIndex: normalizedCi,
      areaDeck: asString(a.areaDeck) ?? asString(a.phase),
      commissioningSystem: asString(a.commissioningSystem),
      phaseKind: asString(a.phaseKind),
    };
  });

  const links: ElementActivityLinkInput[] =
    options.links ??
    extractExistingLinksFromProject(project).map((l) => ({
      elementId: l.elementId,
      activityId: l.activityId,
    }));

  const elements: FourDElementInput[] =
    options.elements ??
    extractModelElementsFromProject(project).map((e) => ({
      id: e.id,
      name: e.name ?? null,
      areaDeck: e.areaModule ?? null,
      commissioningSystem: e.commissioningSystem ?? null,
      discipline: e.discipline ?? null,
      excluded: e.excluded,
    }));

  return compute4dFrameState({
    playbackDate: options.playbackDate,
    dataDate: options.dataDate,
    activities,
    elements,
    links,
    overlayMode: options.overlayMode,
    groupBy: options.groupBy,
  });
}
