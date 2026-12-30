import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { engineApi } from '../../engine/engineApi.js';
import {
  acceptedPlannerLinks, plannerAudit, plannerCompleteness, plannerFrame, plannerLinkReview, plannerRunCriticality,
} from '../../bim/plannerFlow.ts';
import type { EvidenceKey, PlannerElement, PlannerEvidence, PlannerRiskRun, PlannerSettings } from '../../bim/plannerFlow.ts';
import type {
  ElementVisualState, FourDFrameResult, FourDGroupByMode, FourDOverlayMode,
  SolvariumCpmLike, SolvariumProjectLike,
} from '../../analysis/quality/model4dFlowEngine.ts';
import type { WinApi } from './winApi.ts';
import './bimPlannerFlow.css';

interface PlannerProps {
  api: WinApi;
  project: SolvariumProjectLike;
  elements: PlannerElement[];
  settings: PlannerSettings;
  frame: FourDFrameResult | null;
  links: ReadonlyMap<number, string>;
  linkStore: Record<string, string>;
  selected: number[];
  onSelect: (ids: number[]) => void;
  initiallyOpen?: boolean;
  engineReady: boolean;
  frameError?: string;
  modelAttachment?: { busy: boolean; retained: boolean; save: () => void };
}

const tabs = ['Model inventory & WBS', 'Schedule completeness', 'Auto-link review', '4D overlays'] as const;
const overlays: Record<FourDOverlayMode, string> = {
  status: 'Schedule status', critical_path: 'Critical path', baseline_variance: 'Baseline variance', mc_criticality: 'Monte Carlo criticality',
};
const groups: Record<FourDGroupByMode, string> = {
  area_deck: 'Construction area / deck', commissioning_system: 'Commissioning system',
};

export function usePlannerEngine(on: boolean) {
  const [ready, setReady] = useState(() => engineApi.enabled() && engineApi.isIoLoaded());
  useEffect(() => {
    if (!on || ready || !engineApi.enabled()) return;
    let live = true;
    void engineApi.load().then(() => { if (live) setReady(engineApi.isIoLoaded()); });
    return () => { live = false; };
  }, [on, ready]);
  return ready;
}

export function usePlannerFrame(
  ready: boolean, project: SolvariumProjectLike | null, cpm: SolvariumCpmLike | null,
  elements: PlannerElement[], links: ReadonlyMap<number, string>, day: number | null,
  settings: PlannerSettings, riskRun?: PlannerRiskRun,
): { frame: FourDFrameResult | null; error?: string } {
  const criticality = useMemo(() => project && settings.overlay === 'mc_criticality'
    ? plannerRunCriticality(project, riskRun) : undefined, [project, riskRun, settings.overlay]);
  const overlay = settings.overlay ?? 'status', grouping = settings.groupBy ?? 'area_deck';
  return useMemo(() => {
    if (!ready || !project || !cpm || day == null || !elements.length) return { frame: null };
    try {
      return { frame: plannerFrame(project, cpm, elements, links, day, overlay, grouping, criticality) };
    } catch (error) {
      return { frame: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [ready, project, cpm, elements, links, day, overlay, grouping, criticality]);
}

function Inventory({ api, project, settings, elements, selected, onSelect, save, readOnly }:
  PlannerProps & { save: SavePlanner; readOnly: boolean }) {
  const result = useMemo(() => readPlanner(() => plannerAudit(project, elements, settings)), [project, elements, settings]);
  const [elementId, setElementId] = useState('');
  const [formError, setFormError] = useState('');
  if ('error' in result) return <p role="alert">{result.error}</p>;
  const element = elements.find(item => item.id === elementId) ?? elements.find(item => selected.includes(item.meshId)) ?? elements[0];
  const { reconciliation } = result;
  const exclusion = settings.exclusions?.find(item => item.elementId === element?.id);
  const activeAssignments = element?.guid ? settings.assignments?.[element.guid] : undefined;
  const editScope = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const count = String(data.get('count') ?? '').trim(), scopeReference = String(data.get('reference') ?? '').trim();
    if (count && !scopeReference) { setFormError('Enter the source of the expected scope count.'); return; }
    setFormError('');
    save({ expectedParentCount: count ? Number(count) : undefined, scopeReference: count ? scopeReference : undefined }, 'Record model scope total');
  };
  const editElement = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!element?.guid) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim() || undefined;
    const reason = value('reason'), category = value('category');
    if (Boolean(reason) !== Boolean(category)) { setFormError('Enter both an exclusion category and a reason.'); return; }
    setFormError('');
    const exclusions = (settings.exclusions ?? []).filter(item => item.elementId !== element.id);
    if (reason && category) exclusions.push({ elementId: element.id, category, reason });
    save({
      exclusions,
      assignments: { ...settings.assignments, [element.guid]: {
        areaModule: value('area'), discipline: value('discipline'), commissioningSystem: value('system'),
      } },
    }, 'Update model element scope');
  };
  return <>
    <p data-testid="bim-planner-audit">{result.totalModelElements} model elements · {result.workElementCount} work elements · {result.excludedElementCount} excluded</p>
    <p data-testid="bim-planner-reconciliation">
      100% rule {reconciliation.passed ? 'passed' : 'requires review'} · Parent {reconciliation.parentCount}
      {' · '}Area children {reconciliation.sumChildrenByArea} (Δ {reconciliation.areaDelta})
      {' · '}Discipline children {reconciliation.sumChildrenByDiscipline} (Δ {reconciliation.disciplineDelta})
    </p>
    <p>{reconciliation.parentCountSource === 'expected_scope'
      ? settings.scopeReference || 'Recorded scope count' : 'Parent based on observed elements. Enter a scope total to check coverage against a source.'}</p>
    <div className="bim-planner-fields">
      <ul aria-label="Discipline totals">{result.byDiscipline.map(group => <li key={group.name}>{group.name} · {group.count}</li>)}</ul>
      <ul aria-label="Area totals">{result.byArea.map(group => <li key={group.name}>{group.name} · {group.count}</li>)}</ul>
    </div>
    {reconciliation.unassignedElementIds.length > 0 &&
      <button type="button" onClick={() => {
        const missing = new Set(reconciliation.unassignedElementIds);
        onSelect(elements.filter(item => missing.has(item.id)).map(item => item.meshId));
      }}>{reconciliation.unassignedElementIds.length} unassigned elements</button>}
    {reconciliation.duplicateElementCount > 0 && <p>Duplicate IDs · {reconciliation.duplicateElementIds.join(', ')}</p>}
    {result.excludedElements.length > 0 && <details><summary>Excluded elements and reasons</summary>
      <ul>{result.excludedElements.map(item => <li key={item.elementId}>{item.elementId} · {item.category} · {item.reason}</li>)}</ul>
    </details>}
    <form className="bim-planner-fields" onSubmit={editScope} key={`${settings.expectedParentCount}|${settings.scopeReference}`}>
      <label>Expected scope count<input name="count" type="number" min="0" step="1" defaultValue={settings.expectedParentCount} disabled={readOnly} /></label>
      <label>Scope reference<input name="reference" defaultValue={settings.scopeReference} disabled={readOnly} /></label>
      <button type="submit" disabled={readOnly}>Save scope total</button>
    </form>
    {element && <details>
      <summary>Element assignments and exclusions</summary>
      <label>Element<select value={element.id} onChange={event => {
        setElementId(event.target.value);
        const picked = elements.find(item => item.id === event.target.value);
        if (picked) onSelect([picked.meshId]);
      }}>{elements.map(item => <option key={item.meshId} value={item.id}>{item.name || item.id} · {item.id}</option>)}</select></label>
      <form className="bim-planner-fields" key={JSON.stringify([element.id, activeAssignments, exclusion])} onSubmit={editElement}>
        <label>Discipline<input name="discipline" defaultValue={activeAssignments?.discipline} placeholder={element.discipline || 'Unassigned'} disabled={readOnly || !element.guid} /></label>
        <label>Area<input name="area" defaultValue={activeAssignments?.areaModule} placeholder={element.areaModule || 'Unassigned'} disabled={readOnly || !element.guid} /></label>
        <label>Commissioning system<input name="system" defaultValue={activeAssignments?.commissioningSystem} placeholder={element.commissioningSystem || 'Unassigned'} disabled={readOnly || !element.guid} /></label>
        <label>Exclusion category<input name="category" defaultValue={exclusion?.category} disabled={readOnly || !element.guid} /></label>
        <label>Exclusion reason<input name="reason" defaultValue={exclusion?.reason} disabled={readOnly || !element.guid} /></label>
        <button type="submit" disabled={readOnly || !element.guid}>Save element changes</button>
      </form>
    </details>}
    <button type="button" onClick={() => api.open('F48', { tab: 'books' })}>Rule Book WBS templates</button>
    {result.proposedWbs.map(match => <details key={match.templateCode}>
      <summary>{match.templateName} · {match.templateCode}</summary>
      <ul>{match.proposedLevels.map(level => <li key={level.code}>Level {level.level} · {level.name} · {level.elementCount} elements</li>)}</ul>
    </details>)}
    {formError && <p role="alert">{formError}</p>}
  </>;
}

type SourceField = [name: string, label: string, type: 'count' | 'checked' | 'stages'];
const evidenceForms: Record<string, [EvidenceKey, SourceField[]]> = {
  contract_milestones: ['contractMilestones', [
    ['hasScopeBaseline', 'Contract scope checked', 'checked'], ['hasContractDates', 'Contract dates checked', 'checked'],
  ]],
  mdr_vendor_data: ['mdrVendorData', [
    ['hasEngineeringRegister', 'Engineering register checked', 'checked'], ['mdrDeliverableCount', 'MDR deliverables', 'count'],
    ['vendorDataCount', 'Vendor data items', 'count'],
  ]],
  boq_mto_quantities: ['boqMtoQuantities', [['boqItemCount', 'BOQ / MTO items checked', 'count']]],
  vendor_lead_times: ['vendorLeadTimes', [
    ['procurementActivityCount', 'Procurement activities checked', 'count'], ['longLeadCount', 'Long-lead items', 'count'],
    ['hasVendorDurations', 'Vendor durations checked', 'checked'],
  ]],
  execution_plan: ['executionPlan', [
    ['stagesPresent', 'Execution stages (comma-separated)', 'stages'], ['logicLinkCount', 'Execution links checked', 'count'],
  ]],
  commissioning_systems: ['commissioningSystems', [
    ['commissioningActivityCount', 'Commissioning activities checked', 'count'], ['distinctSystemCount', 'Commissioning systems', 'count'],
    ['hasSystemBreakdown', 'System breakdown checked', 'checked'],
  ]],
};

type SavePlanner = (patch: Partial<PlannerSettings>, label: string) => void;

function EvidenceForm({ keyName, fields, settings, readOnly, save }:
  { keyName: EvidenceKey; fields: SourceField[]; settings: PlannerSettings; readOnly: boolean; save: SavePlanner }) {
  const stored = settings.evidence?.[keyName];
  const values = stored?.values as Record<string, unknown> | undefined;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const reference = String(data.get('reference') ?? '').trim();
    if (!reference) return;
    const values = Object.fromEntries(fields.map(([name, , type]) => {
      const v = String(data.get(name) ?? '').trim();
      return [name, type === 'checked' ? data.has(name) : type === 'count' ? Number(v) : [...new Set(v.split(',').map(x => x.trim()).filter(Boolean))]];
    }));
    const evidence: PlannerEvidence = { ...settings.evidence, [keyName]: { reference, values } };
    save({ evidence }, 'Record schedule input evidence');
  };
  return <form onSubmit={submit} className="bim-planner-fields" data-testid={`bim-planner-evidence-${keyName}`}>
    <label>Checked source reference<input name="reference" required defaultValue={stored?.reference} disabled={readOnly} /></label>
    {fields.map(([name, label, type]) => <label key={name}>{label}
      {type === 'checked' ? <input name={name} type="checkbox" defaultChecked={values?.[name] === true} disabled={readOnly} />
        : <input name={name} type={type === 'count' ? 'number' : 'text'} min={type === 'count' ? 0 : undefined}
          defaultValue={Array.isArray(values?.[name]) ? String(values?.[name]).replaceAll(',', ', ') : String(values?.[name] ?? '')} disabled={readOnly} />}
    </label>)}
    <button type="submit" disabled={readOnly}>Save evidence</button>
    {stored && <button type="button" disabled={readOnly} onClick={() => {
      const evidence = { ...settings.evidence };
      delete evidence[keyName];
      save({ evidence }, 'Clear schedule input evidence');
    }}>Clear evidence</button>}
  </form>;
}

function Completeness({ project, elements, settings, links, readOnly, save }:
  PlannerProps & { readOnly: boolean; save: SavePlanner }) {
  const result = useMemo(() => readPlanner(() => plannerCompleteness(project, elements, settings, links)), [project, elements, settings, links]);
  if ('error' in result) return <p role="alert">{result.error}</p>;
  return <>
    <p data-testid="bim-planner-completeness">
      Checked inputs {result.checkedInputsPct}% · Readiness estimate {result.scorePct}% · Model allowance {result.modelBaselineAppliedPct}%
    </p>
    {result.inputs.map(input => {
      const [keyName, fields] = evidenceForms[input.key];
      return <details key={input.key} data-testid={`bim-planner-check-${input.key}`} data-status={input.status}>
        <summary>{input.label} · {input.status}</summary>
        <p>{input.summary}</p>
        <EvidenceForm key={JSON.stringify(settings.evidence?.[keyName])} keyName={keyName} fields={fields} settings={settings} readOnly={readOnly} save={save} />
      </details>;
    })}
  </>;
}

function LinkReview({ api, project, elements, settings, links, linkStore, onSelect, readOnly, save, saveLinks }:
  PlannerProps & { readOnly: boolean; save: SavePlanner; saveLinks: (links: Record<string, string>) => void }) {
  const result = useMemo(() => readPlanner(() => plannerLinkReview(project, elements, links, settings.udfField)), [project, elements, links, settings.udfField]);
  const byElement = useMemo(() => new Map(elements.map(element => [element.id, element])), [elements]);
  const byActivity = useMemo(() => new Map(project.activities?.map(activity => [activity.id, activity])), [project]);
  if ('error' in result) return <p role="alert">{result.error}</p>;
  const proposals = result.links.filter(link => link.method !== 'existing_explicit');
  const exact = proposals.filter(link => !link.isHeuristic && byElement.get(link.elementId)?.guid);
  const label = (id: string) => byElement.get(id)?.name || id;
  const select = (id: string) => {
    const element = byElement.get(id);
    if (element) onSelect([element.meshId]);
  };
  const apply = (id: string) => saveLinks(acceptedPlannerLinks(result, elements, linkStore, new Set([id])));
  return <>
    <form className="bim-planner-fields" onSubmit={event => {
      event.preventDefault();
      const udfField = String(new FormData(event.currentTarget).get('udf') ?? '').trim();
      save({ udfField: udfField || undefined }, 'Set activity element ID field');
    }}>
      <label>Schedule element ID field<input key={settings.udfField} name="udf" defaultValue={settings.udfField ?? '3D Element ID'} disabled={readOnly} /></label>
      <button type="submit" disabled={readOnly}>Use field</button>
    </form>
    <p data-testid="bim-planner-link-totals">
      {elements.filter(element => !element.excluded && links.has(element.meshId)).length} saved links · {proposals.length} proposed · {result.ambiguousLinks.length} ambiguous
    </p>
    <button type="button" disabled={readOnly || exact.length === 0} onClick={() => saveLinks(acceptedPlannerLinks(result, elements, linkStore))}>
      Save {exact.length} exact links
    </button>
    <ReviewList label="Proposed links" records={proposals} render={link =>
      <><button type="button" onClick={() => select(link.elementId)}>{label(link.elementId)}</button>
        {' → '}{link.activityId}{link.isHeuristic ? ' · Suggested' : ' · Exact'}
        {' '}<button type="button" disabled={readOnly || !byElement.get(link.elementId)?.guid} onClick={() => apply(link.elementId)}>Save link</button></>} />
    <ReviewList label="Ambiguous elements" records={result.ambiguousLinks} render={item =>
      <><button type="button" onClick={() => select(item.elementId)}>{label(item.elementId)}</button> · {item.reason}
        <form className="bim-planner-fields" onSubmit={event => {
          event.preventDefault();
          const guid = byElement.get(item.elementId)?.guid;
          const activity = String(new FormData(event.currentTarget).get('activity') ?? '');
          if (guid && item.candidateActivityIds.includes(activity)) saveLinks({ ...linkStore, [guid]: activity });
        }}>
          <label>Candidate activity<select name="activity" required defaultValue="" disabled={readOnly}>
            <option value="">Choose a match</option>
            {item.candidateActivityIds.map(id => <option key={id} value={id}>{id} · {byActivity.get(id)?.name}</option>)}
          </select></label>
          <button type="submit" disabled={readOnly || !byElement.get(item.elementId)?.guid}>Save match</button>
        </form>
      </>} />
    <ReviewList label="Unmatched elements" records={result.unmatchedElements} render={item =>
      <><button type="button" onClick={() => select(item.elementId)}>{label(item.elementId)}</button> · {item.reason}</>} />
    <details><summary>Unmatched activities · {result.unmatchedActivities.length}</summary>
      <ul>{result.unmatchedActivities.map(activity => <li key={activity.activityId}>{activity.activityId} · {activity.name}</li>)}</ul>
    </details>
    <button type="button" onClick={() => api.open('F187', { tab: 'link' })}>Open Schedule Editor</button>
  </>;
}

function ReviewList<T extends { elementId: string }>({ label, records, render }:
  { label: string; records: T[]; render: (item: T) => ReactNode }) {
  return <details><summary>{label} · {records.length}</summary>
    <ul>{records.map((item, i) => <li key={`${item.elementId}:${i}`}>{render(item)}</li>)}</ul>
  </details>;
}

function Playback({ api, elements, settings, frame, selected, onSelect, readOnly, save }:
  PlannerProps & { readOnly: boolean; save: SavePlanner }) {
  const mode = settings.overlay ?? 'status';
  const ids = useMemo(() => new Map(elements.map(element => [element.id, element])), [elements]);
  const picked = new Set(selected);
  const details = frame?.elements.filter(element => picked.has(ids.get(element.elementId)?.meshId ?? -1)) ?? [];
  const isMonteCarlo = mode === 'mc_criticality';
  return <>
    <div className="bim-planner-fields">
      <label>Model colour<select value={mode} disabled={readOnly} onChange={event =>
        save({ overlay: event.target.value as FourDOverlayMode }, 'Set 4D overlay')}>
        {Object.entries(overlays).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Group model by<select value={settings.groupBy ?? 'area_deck'} disabled={readOnly} onChange={event =>
        save({ groupBy: event.target.value as FourDGroupByMode }, 'Set 4D grouping')}>
        {Object.entries(groups).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {isMonteCarlo && <button type="button" onClick={() => api.open('F66', { tab: 'setup' })}>Monte Carlo setup</button>}
    </div>
    {mode === 'baseline_variance' && <p>Red · late / Blue · early / Green · on baseline / Grey · no baseline</p>}
    {mode === 'critical_path' && <p>Purple · critical path / Grey · other elements</p>}
    {isMonteCarlo && <p>{frame?.elements.some(element => element.criticalityIndex != null)
      ? 'Green · low / Yellow · moderate / Orange · elevated / Red · hotspot / Grey · no result'
      : 'Run Monte Carlo on the current schedule in F66 to colour the linked elements.'}</p>}
    {frame && mode === 'baseline_variance' && <p data-testid="bim-planner-late-count">{frame.totals.lateRedCount} linked elements late</p>}
    {frame && mode === 'critical_path' && <p>{frame.totals.criticalCount} elements on the critical path</p>}
    {frame && isMonteCarlo && <p>{frame.totals.hotspotCount} hotspots · {frame.totals.floatNotSafeCount} elements with positive float and elevated risk</p>}
    <div className="bim-planner-fields" data-testid="bim-planner-groups">
      {frame?.groups.map(group => <button type="button" key={group.groupKey} onClick={() => onSelect(group.elementIds.flatMap(id => ids.get(id)?.meshId ?? []))}>
        {group.groupKey} · {group.linkedElements}/{group.totalElements} linked · {group.completeCount} complete
      </button>)}
    </div>
    {details.length > 0 && <ul data-testid="bim-planner-selection">{details.map(visual =>
      <li key={visual.elementId}>{ids.get(visual.elementId)?.name || visual.elementId} · {visual.activityId || 'Unlinked'} {visualDetail(visual, mode)}</li>)}</ul>}
  </>;
}

function visualDetail(visual: ElementVisualState, mode: FourDOverlayMode) {
  const float = visual.totalFloat == null ? '' : `· Float ${visual.totalFloat} days`;
  if (mode === 'baseline_variance' && visual.varianceDays != null) {
    return visual.isLateRed ? `· ${-visual.varianceDays} days late`
      : visual.varianceDays === 0 ? '· On baseline' : `· ${visual.varianceDays} days ahead of baseline`;
  }
  if (mode === 'mc_criticality' && visual.criticalityIndex != null) {
    return `${float} · Criticality ${visual.criticalityIndex}%${visual.floatNotSafe ? ' · Positive float with elevated risk' : ''}`;
  }
  return float;
}

function readPlanner<T>(read: () => T): T | { error: string } {
  try {
    return read();
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export default function BimPlannerFlow(props: PlannerProps) {
  const { api, initiallyOpen, elements, engineReady, frameError, modelAttachment } = props;
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState('');
  const readOnly = api.role() === 'viewer';
  useEffect(() => { if (initiallyOpen) setOpen(true); }, [initiallyOpen]);
  const store = (patch: object, label: string) => {
    if (readOnly) return;
    const ext = api.ext('F187') || {};
    const result = api.setExt('F187', { ...ext, ...patch }, label) as { ok?: boolean; error?: unknown } | undefined;
    setFeedback(result?.ok === false ? String(result.error || 'Unable to save project changes.') : label + ' saved.');
  };
  const save: SavePlanner = (patch, label) => {
    const ext = api.ext('F187');
    store({ planner: { ...ext?.planner, ...patch } }, label);
  };
  const saveLinks = (links: Record<string, string>) => store({ links }, 'Model links');
  return <div className="bim-planner" data-testid="bim-planner" data-open={open}>
    <button type="button" className="bim-ib wide" aria-expanded={open} onClick={() => setOpen(value => !value)}>4D planner</button>
    {open && <div className="bim-planner-body">
      {!elements.length ? <p>Open a model to use the 4D planner.</p> : !engineReady ? <p>Waiting for the Rust schedule engine.</p> : <>
        {modelAttachment && (modelAttachment.retained ? <p>Model is saved with this project.</p> :
          <button type="button" disabled={readOnly || modelAttachment.busy} onClick={modelAttachment.save}>Keep model in project</button>)}
        <div role="group" aria-label="4D planner steps" className="bim-planner-fields">
          {tabs.map((title, i) => <button type="button" key={title} aria-pressed={step === i} onClick={() => { setStep(i); setFeedback(''); }}>{title}</button>)}
        </div>
        {step === 0 ? <Inventory {...props} readOnly={readOnly} save={save} />
          : step === 1 ? <Completeness {...props} readOnly={readOnly} save={save} />
            : step === 2 ? <LinkReview {...props} readOnly={readOnly} save={save} saveLinks={saveLinks} />
              : <Playback {...props} readOnly={readOnly} save={save} />}
        {frameError && <p role="alert">{frameError}</p>}
        {feedback && <p role="status">{feedback}</p>}
      </>}
    </div>}
  </div>;
}
