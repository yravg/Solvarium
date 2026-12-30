import {
  auditModelToWbs, autoLinkElementsToActivities, compute4dFrameState, evaluateProjectScheduleCompleteness,
} from '../analysis/quality/model4dFlowEngine.ts';
import type {
  AutoLinkResult, FourDActivityInput, FourDFrameResult, FourDGroupByMode, FourDOverlayMode,
  ModelElementInput, ModelExclusionInput, ScheduleCompletenessInput, SolvariumCpmLike,
  SolvariumProjectLike,
} from '../analysis/quality/model4dFlowEngine.ts';
import { effectivePct } from '../analysis/progress/progressModel.ts';
import { fnv1a } from '../analysis/risk/fingerprint.ts';
import book from '../workspace/logic/epccRulebook.json' with { type: 'json' };

type SourceInputs = Pick<ScheduleCompletenessInput,
  'contractMilestones' | 'mdrVendorData' | 'boqMtoQuantities' |
  'vendorLeadTimes' | 'executionPlan' | 'commissioningSystems'>;
export type EvidenceKey = keyof SourceInputs;
export type PlannerEvidence = { [K in EvidenceKey]?: { reference: string; values: NonNullable<SourceInputs[K]> } };

export interface PlannerSettings {
  exclusions?: ModelExclusionInput[];
  expectedParentCount?: number;
  scopeReference?: string;
  evidence?: PlannerEvidence;
  overlay?: FourDOverlayMode;
  groupBy?: FourDGroupByMode;
  udfField?: string;
  assignments?: Record<string, { discipline?: string; areaModule?: string; commissioningSystem?: string }>;
}

export interface PlannerModelIndexEntry {
  id: number;
  guid?: string;
  cls?: string;
  name?: string;
  family?: string;
  systems?: ReadonlyArray<{ name?: string }>;
}

export interface PlannerModelMetadata extends Partial<ModelElementInput> {
  guid?: string;
  cls?: string;
  storey?: string;
  bindingKey?: string;
  family?: string;
}

export interface PlannerElement extends ModelElementInput {
  meshId: number;
  guid?: string;
  sourceId?: string;
  bindingKey?: string;
  component?: string;
}

export interface PlannerRiskRun {
  key: string;
  iterations: number;
  crit: Record<string, number>;
}

const field = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.trim() || undefined : undefined;

function disciplineOf(cls: string | undefined) {
  switch (cls?.replace(/StandardCase$/i, '').toLowerCase()) {
    case 'ifcbeam': case 'ifccolumn': case 'ifcmember': case 'ifcplate': return 'Structure';
    case 'ifcfooting': case 'ifcpile': return 'Civil';
    case 'ifcpipefitting': case 'ifcpipesegment': case 'ifcvalve': return 'Piping';
    case 'ifccablecarriersegment': case 'ifccablesegment': case 'ifcelectricdistributionboard': return 'Electrical';
    case 'ifcsensor': case 'ifccontroller': return 'Instrumentation';
    case 'ifcpump': case 'ifctank': case 'ifccompressor': return 'Equipment';
    default: return undefined;
  }
}

function activityField(udf: unknown, name: string) {
  return field((udf as Record<string, unknown> | undefined)?.[name]);
}

export function plannerElements(
  index: ReadonlyArray<PlannerModelIndexEntry>,
  levels: ReadonlyMap<number, string>,
  metadata: ReadonlyArray<PlannerModelMetadata>,
  exclusions: ReadonlyArray<ModelExclusionInput> = [],
  facility?: string,
  assignments: PlannerSettings['assignments'] = {},
): PlannerElement[] {
  const records = new Map<string, PlannerModelMetadata>();
  for (const item of metadata) {
    if (item.guid) records.set(item.guid, { ...records.get(item.guid), ...item });
  }
  const excluded = new Set(exclusions.map(item => item.elementId));
  return index.map(item => {
    const guid = field(item.guid), detail = guid ? records.get(guid) : undefined;
    const id = guid ?? '#' + item.id;
    const local = guid && Object.hasOwn(assignments, guid) ? assignments[guid] : undefined;
    const systems = new Set(item.systems?.flatMap(system => field(system.name) ?? []) ?? []);
    const level = levels.get(item.id) || field(detail?.storey);
    return {
      id,
      guid,
      sourceId: field(detail?.id),
      meshId: item.id,
      name: field(detail?.name) ?? field(item.name),
      ifcClass: detail?.ifcClass ?? detail?.cls ?? item.cls,
      areaModule: field(local?.areaModule) ?? field(detail?.areaModule) ?? level,
      deck: field(detail?.deck) ?? level,
      discipline: field(local?.discipline) ?? field(detail?.discipline) ?? disciplineOf(item.cls),
      facility: field(detail?.facility) ?? facility,
      commissioningSystem: field(local?.commissioningSystem) ?? field(detail?.commissioningSystem) ?? (systems.size === 1 ? [...systems][0] : undefined),
      component: field(detail?.family) ?? field(item.family),
      bindingKey: field(detail?.bindingKey) ?? (detail?.id !== guid ? field(detail?.id) : undefined) ?? field(item.name),
      excluded: Boolean(detail?.excluded || excluded.has(id)),
      exclusionCategory: detail?.exclusionCategory,
      exclusionReason: detail?.exclusionReason,
    };
  });
}

export function plannerAudit(project: SolvariumProjectLike, elements: PlannerElement[], settings: PlannerSettings) {
  const templates = (project.ext?.F48?.books ?? []).flatMap(template => {
    const code = template.code;
    const label = (template as { name?: string }).name || code;
    return template.kind === 'phases' && code && label ? [{ code, name: label }] : [];
  });
  const ids = new Set(elements.map(element => element.id));
  return auditModelToWbs(elements, settings.exclusions?.filter(exclusion => ids.has(exclusion.elementId)), templates, settings.expectedParentCount);
}

export function plannerCompleteness(
  project: SolvariumProjectLike, elements: PlannerElement[], settings: PlannerSettings, links: ReadonlyMap<number, string>,
) {
  const source = settings.evidence;
  const review: ScheduleCompletenessInput = {
    contractMilestones: source?.contractMilestones?.reference ? source.contractMilestones.values : undefined,
    mdrVendorData: source?.mdrVendorData?.reference ? source.mdrVendorData.values : undefined,
    boqMtoQuantities: source?.boqMtoQuantities?.reference ? source.boqMtoQuantities.values : undefined,
    vendorLeadTimes: source?.vendorLeadTimes?.reference ? source.vendorLeadTimes.values : undefined,
    executionPlan: source?.executionPlan?.reference ? source.executionPlan.values : undefined,
    commissioningSystems: source?.commissioningSystems?.reference ? source.commissioningSystems.values : undefined,
  };
  const work = elements.filter(element => !element.excluded);
  return evaluateProjectScheduleCompleteness(project, {
    ...review,
    has3dModel: work.length > 0,
    modelElementCount: new Set(work.map(element => element.id)).size,
    linked3dActivityCount: new Set(work.flatMap(element => links.get(element.meshId) ?? [])).size,
  });
}

export function plannerLinkReview(
  project: SolvariumProjectLike, elements: PlannerElement[], links: ReadonlyMap<number, string>, udfField = '3D Element ID',
) {
  const existing = elements.flatMap(element => {
    const activityId = links.get(element.meshId);
    return activityId ? [{ elementId: element.id, activityId }] : [];
  });
  const aliases = new Map<string, Set<string>>();
  for (const element of elements) {
    for (const key of [element.id, element.sourceId]) {
      if (!key) continue;
      const name = key.toUpperCase();
      const ids = aliases.get(name) ?? new Set<string>();
      ids.add(element.id);
      aliases.set(name, ids);
    }
  }
  const resolveAlias = (value: unknown) => {
    const key = field(value);
    const matches = key && aliases.get(key.toUpperCase());
    return matches && matches.size === 1 ? [...matches][0] : undefined;
  };
  const actInputs = (project.activities ?? []).map(activity => {
    const udf = activity.udf as Record<string, unknown> | undefined;
    const kind = field(activity.phaseKind);
    return {
      id: activity.id,
      name: activity.name ?? activity.id,
      wbsCode: field(activity.wbsCode) ?? field(activity.wbs) ?? field(activity.phase),
      elementId: resolveAlias(field(udf?.[udfField]) ?? field(activity.udf_3d_element_id) ?? field(activity.elementId) ?? activity.id),
      elementIds: activity.elementIds?.flatMap(value => resolveAlias(value) ?? []),
      bindingKey: field(activity.bindingKey) ?? field(udf?.['4D Binding Key']),
      areaModule: field(activity.areaModule) ?? field(activity.areaDeck),
      deck: field(activity.deck),
      discipline: field(activity.discipline),
      component: field(activity.component),
      phaseKind: kind,
      isPhysical: activity.milestone === true || activity.dur === 0 ? false : undefined,
    };
  });
  const loadedCodes = new Set(project.ext?.F48?.books?.map(b => b.code));
  return autoLinkElementsToActivities(
    elements, actInputs, existing, book.fourDFiveDHooks.bindingKeyConventions.filter(p => loadedCodes.has(p.templateId)),
  );
}

export function acceptedPlannerLinks(
  review: AutoLinkResult, elements: PlannerElement[], existing: Record<string, string>, selected?: ReadonlySet<string>,
) {
  const guids = new Map(elements.flatMap(element => element.guid ? [[element.id, element.guid] as const] : []));
  const next = new Map(Object.entries(existing));
  for (const link of review.links) {
    const guid = guids.get(link.elementId);
    if (!guid || link.method === 'existing_explicit') continue;
    if (selected ? selected.has(link.elementId) : !link.isHeuristic) next.set(guid, link.activityId);
  }
  return Object.fromEntries(next);
}

export function plannerRiskKey(project: SolvariumProjectLike) {
  const { runs: _runs, trends: _trends, plannerCriticality: _criticality, ...setup } =
    (project.ext?.F66 ?? {}) as Record<string, unknown>;
  const calendars = Object.fromEntries(Object.entries(
    (project.calendars ?? {}) as Record<string, Record<string, unknown>>,
  ).map(([id, calendar]) => [id, [
    calendar.week, calendar.day0, calendar.exceptions ?? [], calendar.workExceptions ?? [],
  ]]));
  const value = JSON.stringify(
    [project.activities, project.startDate, project.dataDate ?? 0, calendars, project.defaultCal,
      project.resources ?? [], project.links, project.scenarios, project.spiderSource, setup],
    (_key, item: unknown) => item instanceof Set ? [...item].sort()
      : item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item,
  );
  return fnv1a(value);
}

export function plannerRunCriticality(project: SolvariumProjectLike, run?: PlannerRiskRun) {
  if (!run || run.key !== plannerRiskKey(project) || !(run.iterations > 0) || !run.crit) return undefined;
  return Object.fromEntries(Object.entries(run.crit)
    .filter(([, share]) => Number.isFinite(share) && share >= 0 && share <= 1)
    .map(([id, share]) => [id, share * 100]));
}

export function plannerFrame(
  project: SolvariumProjectLike, cpm: SolvariumCpmLike, elements: PlannerElement[],
  links: ReadonlyMap<number, string>, day: number, overlayMode: FourDOverlayMode,
  groupBy: FourDGroupByMode, criticality?: Record<string, number>,
) {
  const cpmCritical = cpm.critical instanceof Set ? cpm.critical : new Set(cpm.critical);
  const activities: FourDActivityInput[] = (project.activities ?? []).flatMap(activity => {
    const id = activity.id;
    const earlyStart = cpm.S?.[id] ?? cpm.ES?.[id];
    const earlyFinish = cpm.F?.[id] ?? cpm.EF?.[id];
    const totalFloat = cpm.TF?.[id];
    if (earlyStart == null || earlyFinish == null || totalFloat == null) return [];
    return [{
      id, name: activity.name ?? id, earlyStart, earlyFinish, totalFloat,
      isCritical: cpm.critical ? cpmCritical.has(id) : undefined,
      actualStart: typeof activity.actStart === 'number' ? activity.actStart : activity.actualStart,
      actualFinish: typeof activity.actFinish === 'number' ? activity.actFinish : activity.actualFinish,
      baselineStart: activity.blStart, baselineFinish: activity.blFinish,
      pctComplete: effectivePct(activity),
      criticalityIndex: criticality?.[id],
      areaDeck: field(activity.areaDeck) ?? activityField(activity.udf, 'Area / Deck'),
      commissioningSystem: field(activity.commissioningSystem) ?? activityField(activity.udf, 'Commissioning System'),
    }];
  });
  return compute4dFrameState({
    activities, overlayMode, groupBy, playbackDate: day,
    dataDate: typeof project.dataDate === 'number' ? project.dataDate : 0,
    elements: elements.map(element => ({
      ...element,
      areaDeck: [...new Set([element.areaModule, element.deck].filter(Boolean))].join(' / '),
    })),
    links: elements.flatMap(element => {
      const activityId = links.get(element.meshId);
      return activityId ? [{ elementId: element.id, activityId }] : [];
    }),
  });
}

const VISUAL_COLOURS: Record<string, string> = {
  critical_highlight: '#ad2167', context_muted: '#8a95a5',
  late_red: '#d72735', ahead_blue: '#1675b7', on_track_green: '#35865f', no_baseline: '#8a95a5',
  low: '#35865f', moderate: '#d8ab31', elevated: '#de742b', hotspot: '#d72735',
  no_mc_data: '#8a95a5', unlinked: '#8a95a5',
};

export function plannerPaint(frame: FourDFrameResult, elements: PlannerElement[]) {
  const meshIds = new Map(elements.map(element => [element.id, element.meshId]));
  const colours = new Map(frame.elements.flatMap(visual => {
    const meshId = meshIds.get(visual.elementId), color = VISUAL_COLOURS[visual.visualClass];
    return meshId != null && color ? [[meshId, color] as const] : [];
  }));
  return { colours, only: false };
}

const ANIMATION_STATUS: Record<string, 'done' | 'progress' | 'notstarted' | 'unlinked'> = {
  complete: 'done', in_progress: 'progress', not_started: 'notstarted', unlinked: 'unlinked',
};

export function plannerAnimation(frame: FourDFrameResult, elements: PlannerElement[], meshIds: number[]) {
  const visual = new Map(frame.elements.map(element => [element.elementId, element]));
  const byMesh = new Map(elements.map(element => [element.meshId, visual.get(element.id)]));
  const states = new Map<number, string>(), activityStates = new Map<string, string>();
  const counts = { done: 0, progress: 0, notstarted: 0, unlinked: 0 };
  for (const id of meshIds) {
    const state = byMesh.get(id);
    const status = ANIMATION_STATUS[state?.status ?? 'unlinked'];
    states.set(id, status);
    counts[status]++;
    if (state?.activityId) activityStates.set(state.activityId, status);
  }
  return { states, counts, activityStates };
}
