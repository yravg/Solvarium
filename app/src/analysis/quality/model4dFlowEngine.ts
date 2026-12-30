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

export interface TunableAssumption {
  key: string;
  label: string;
  value: number;
  unit: string;
  sourceKind: 'tunable_default' | 'user_override';
  note: string;
}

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
  parentCountSource: 'expected_scope' | 'observed_elements';
  uniqueWorkElementCount: number;
  workElementDelta: number;
  duplicateElementCount: number;
  duplicateElementIds: string[];
  sumChildrenByArea: number;
  sumChildrenByDiscipline: number;
  areaDelta: number;
  disciplineDelta: number;
  disciplineDeltaByArea: Record<string, number>;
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
  modelBaselinePctOverride?: number;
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
  subChecks: Record<string, CompletenessStatus>;
  summary: string;
  rulebookSuggestions: string[];
}

export interface ScheduleCompletenessResult {
  /** Configured model scope estimate in percent. */
  modelBaselinePct: number;
  modelEvidenceVerified: boolean;
  modelBaselineAppliedPct: number;
  checkedInputsPct: number;
  /** Composite readiness estimate combining model weight and control scores. */
  scorePct: number;
  presentCount: number;
  partialCount: number;
  missingCount: number;
  readinessBand: 'unverified_missing_evidence' | 'no_model_partial_controls' |
    'model_only' | 'partial_controls' | 'controls_ready' | 'execution_grade';
  assumptions: TunableAssumption[];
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
  isHeuristic: boolean;
  matchedPattern: string | null;
}

export interface AmbiguousLinkCandidate {
  elementId: string;
  method: string;
  topScore: number;
  candidateActivityIds: string[];
  reason: string;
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
  ambiguousLinks: AmbiguousLinkCandidate[];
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

export interface McThresholdsInput {
  moderateCiPct?: number;
  elevatedCiPct?: number;
  hotspotCiPct?: number;
  floatNotSafeCiPct?: number;
}

export interface FourDFrameInput {
  playbackDate: ScheduleDayValue;
  dataDate: ScheduleDayValue;
  activities: FourDActivityInput[];
  elements: FourDElementInput[];
  links: ElementActivityLinkInput[];
  overlayMode: FourDOverlayMode;
  groupBy: FourDGroupByMode;
  mcThresholds?: McThresholdsInput;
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
  assumptions: TunableAssumption[];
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
  expectedParentCount?: number,
): ModelToWbsAuditResult {
  return callModel4dWasm<ModelToWbsAuditResult>('model4d_audit_model_to_wbs', {
    elements,
    exclusions,
    wbsTemplates,
    expectedParentCount,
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
  expectedParentCount?: number,
): ModelToWbsAuditResult {
  const elements = elementsOverride ?? extractModelElementsFromProject(project);
  const exclusions = exclusionsOverride ?? project.ext?.F187?.exclusions ?? [];
  return auditModelToWbs(elements, exclusions, wbsTemplates, expectedParentCount);
}

/**
 * Uses observable project records for the model, schedule milestones and
 * quantities. Pass checked source evidence for the remaining controls. Activity
 * labels, generic baselines and saved links alone cannot establish that evidence.
 */
export function evaluateProjectScheduleCompleteness(
  project: SolvariumProjectLike,
  overrides: Partial<ScheduleCompletenessInput> = {},
): ScheduleCompletenessResult {
  const acts = project.activities ?? [];
  const exclusions = new Set((project.ext?.F187?.exclusions ?? []).map((e) => e.elementId.trim()));
  const elements = extractModelElementsFromProject(project);
  const workElements = new Map<string, number>();
  for (const e of elements) {
    const id = e.id.trim();
    if (id && !e.excluded && !exclusions.has(id) && !workElements.has(id)) {
      workElements.set(id, e.elementCount ?? 1);
    }
  }
  const modelElementCount = Array.from(workElements.values()).reduce((sum, count) => sum + count, 0);
  const activityIds = new Set(acts.map((a) => a.id));
  const linkedActIds = new Set(extractExistingLinksFromProject(project)
    .filter((l) => workElements.has(l.elementId) && activityIds.has(l.activityId))
    .map((l) => l.activityId));

  const milestones = acts.filter((a) => a.milestone === true || a.dur === 0);
  const bookKeys = new Set((project.ext?.F48?.books ?? [])
    .filter((book) => book.kind === 'productivity')
    .flatMap((book) => (book.rows ?? []).flatMap((row) => {
      if (row == null || typeof row !== 'object' || !('key' in row)) return [];
      const key = asString(row.key)?.toUpperCase();
      const rate = 'ratePerDay' in row ? row.ratePerDay : 'value' in row ? row.value : null;
      return key && typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? [key] : [];
    })));
  const quantityActivities = acts.filter((a) => typeof a.qty === 'number' && Number.isFinite(a.qty) && a.qty > 0);

  return evaluateScheduleCompleteness({
    has3dModel: modelElementCount > 0,
    modelElementCount,
    activityCount: acts.length,
    linked3dActivityCount: linkedActIds.size,
    ...overrides,
    contractMilestones: {
      milestoneCount: milestones.length,
      constrainedMilestoneCount: milestones.filter((a) => asString(a.constraint)).length,
      ...overrides.contractMilestones,
    },
    boqMtoQuantities: {
      quantityActivityCount: quantityActivities.length,
      normLinkedActivityCount: quantityActivities.filter((a) => bookKeys.has(asString(a.normKey)?.toUpperCase() ?? '')).length,
      hasProductivityNorms: bookKeys.size > 0,
      ...overrides.boqMtoQuantities,
    },
  });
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
    mcThresholds?: McThresholdsInput;
  },
): FourDFrameResult {
  const critSet = new Set<string>(
    Array.isArray(cpm?.critical) ? cpm.critical : cpm?.critical ? Array.from(cpm.critical) : [],
  );
  const percentCi = options.criticalityByActivity ?? project.ext?.risk?.criticalityIndex;
  const riskCrit = percentCi ?? project.ext?.risk?.crit ?? {};

  const activities: FourDActivityInput[] = (project.activities ?? []).map((a) => {
    const es = cpm?.ES?.[a.id] ?? cpm?.S?.[a.id] ?? 0;
    const ef = cpm?.EF?.[a.id] ?? cpm?.F?.[a.id] ?? es + (a.dur ?? 0);
    const tf = cpm?.TF?.[a.id] ?? 0;
    const rawCi = riskCrit[a.id];
    const normalizedCi =
      typeof rawCi === 'number' && Number.isFinite(rawCi)
        ? percentCi == null && rawCi > 0 && rawCi <= 1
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
    mcThresholds: options.mcThresholds,
  });
}
