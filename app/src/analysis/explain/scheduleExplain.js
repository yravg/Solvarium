import { outOfSequence } from '../forensics/oos.js';

const LINK_NAMES = {
  FS: 'Finish-to-Start',
  SS: 'Start-to-Start',
  FF: 'Finish-to-Finish',
  SF: 'Start-to-Finish',
};

const CONSTRAINT_LABELS = {
  SNET: 'Start No Earlier Than (SNET)',
  SNLT: 'Start No Later Than (SNLT)',
  FNET: 'Finish No Earlier Than (FNET)',
  FNLT: 'Finish No Later Than (FNLT)',
  MSO: 'Mandatory Start (MSO)',
  MFO: 'Mandatory Finish (MFO)',
  SO: 'Start On (SO)',
  FO: 'Finish On (FO)',
  ALAP: 'As Late As Possible (ALAP)',
};

function fmtLag(lag) {
  if (!lag) return '';
  return lag > 0 ? `+${lag}d lag` : `${lag}d lead`;
}

function fmtLink(type, lag) {
  const t = type || 'FS';
  const l = fmtLag(lag);
  return l ? `${t} ${l}` : t;
}

function parseNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = v.match(/-?\d+(?:\.\d+)?/);
    if (m) return Number(m[0]);
  }
  return null;
}

function fmtDay(fmtDate, d) {
  if (d == null) return '';
  if (typeof fmtDate === 'function') return fmtDate(d);
  return `Day ${d}`;
}

export function explainConstraint({ activity, whyConstraints, fmtDate }) {
  if (!activity) return [];
  const raw = [activity.cstr, activity.cstr2].filter(c => c && c.type);
  if (!raw.length) return [];
  const byType = new Map((whyConstraints || []).map(c => [c.type, c]));
  return raw.map(c => {
    const type = c.type;
    const label = CONSTRAINT_LABELS[type] || type;
    const dt = c.day != null ? fmtDay(fmtDate, c.day) : '';
    const info = byType.get(type);
    const binding = !!(info && info.binding);
    let summary = '';
    switch (type) {
      case 'SNET':
        summary = binding
          ? `Holds this activity from starting before ${dt}, pushing it later than predecessor logic alone.`
          : `Prevents starting before ${dt} (currently overridden by later predecessors or data date).`;
        break;
      case 'FNET':
        summary = binding
          ? `Holds this activity from finishing before ${dt}, pushing its dates later than logic alone.`
          : `Prevents finishing before ${dt} (currently not controlling because logic finishes later).`;
        break;
      case 'SNLT':
        summary = `Caps the late start on ${dt}. If early start slips past ${dt}, Total Float turns negative.`;
        break;
      case 'FNLT':
        summary = `Sets a deadline to finish on or before ${dt}. Slipping past ${dt} creates negative float.`;
        break;
      case 'MSO':
        summary = `Hard-locks the start date to ${dt}, overriding predecessor logic and breaking normal float calculation.`;
        break;
      case 'MFO':
        summary = `Hard-locks the finish date to ${dt}, overriding predecessor logic and breaking normal float calculation.`;
        break;
      case 'SO':
        summary = binding
          ? `Pins the start to ${dt} (currently controlling the start date).`
          : `Targets a start on ${dt} (currently overridden by later predecessor logic).`;
        break;
      case 'FO':
        summary = binding
          ? `Pins the finish to ${dt} (currently controlling the finish date).`
          : `Targets a finish on ${dt} (currently overridden by later predecessor logic).`;
        break;
      case 'ALAP':
        summary = 'Delays this activity as late as possible without pushing its successors (consumes Free Float).';
        break;
      default:
        summary = dt ? `${label} on ${dt}.` : `${label} applied.`;
    }
    return { type, label, date: dt, binding, summary };
  });
}

export function explainOutOfSequence({ project, activityId, fmtDate, oosRows } = {}) {
  if (!project || !Array.isArray(project.activities)) return [];
  let rows = Array.isArray(oosRows) ? oosRows : [];
  if (!Array.isArray(oosRows)) {
    try {
      rows = outOfSequence(project);
    } catch {
      return [];
    }
  }
  const filtered = activityId ? rows.filter(r => r.to === activityId) : rows;
  const byId = new Map(project.activities.map(a => [a.id, a]));
  return filtered.map(r => {
    const pred = byId.get(r.from);
    const succ = byId.get(r.to);
    const pName = pred ? `${pred.id} (${pred.name})` : r.from;
    const sName = succ ? `${succ.id} (${succ.name})` : r.to;
    const linkTxt = fmtLink(r.type, r.lag);
    let summary = '';
    let fix = '';
    if (r.reason === 'notFinished') {
      summary = `${sName} progressed before predecessor ${pName} finished (${linkTxt}).`;
      fix = `Update ${r.from}'s actual finish if work is done, change the link to SS with lag, or review Retained Logic vs Progress Override in F9 Scheduling Options.`;
    } else if (r.reason === 'notStarted') {
      summary = `${sName} progressed before predecessor ${pName} started (${linkTxt}).`;
      fix = `Record ${r.from}'s actual start, adjust the relationship logic, or check Retained Logic vs Progress Override in F9 Scheduling Options.`;
    } else {
      const earlyTxt = r.early != null ? `${r.early}d earlier` : 'earlier';
      const allowTxt = r.allowed != null ? ` (logic allows ${fmtDay(fmtDate, r.allowed)})` : '';
      summary = `${sName} progressed ${earlyTxt} than ${pName} (${linkTxt}) permits${allowTxt}.`;
      fix = `Verify actual dates on ${r.from} and ${r.to}, shorten the lag, or check Retained Logic vs Progress Override in F9 Scheduling Options.`;
    }
    return { from: r.from, to: r.to, type: r.type, lag: r.lag || 0, reason: r.reason, early: r.early, summary, fix };
  });
}

export function explainActivity({ project, cpm, activityId, whyModel, totalFloat, freeFloat, critical, fmtDate, oosRows } = {}) {
  if (!project || !activityId) return null;
  const a = (project.activities || []).find(x => x.id === activityId);
  if (!a) return null;
  const tfNum = parseNum(totalFloat !== undefined ? totalFloat : cpm && cpm.TF ? cpm.TF[activityId] : null);
  const ffNum = parseNum(freeFloat);
  const isCrit = critical !== undefined ? !!critical : (tfNum != null && tfNum <= 0);
  const drivingLinks = whyModel && Array.isArray(whyModel.links) ? whyModel.links.filter(l => l.drives) : [];
  const driver = drivingLinks[0] || null;

  let criticality = '';
  if (tfNum != null && tfNum < 0) {
    const behind = Math.abs(tfNum);
    criticality = `Behind target by ${behind} working day${behind === 1 ? '' : 's'} (Negative Total Float: ${tfNum}d). Any further slip pushes the project even further past its deadline.`;
  } else if (isCrit) {
    criticality = 'On the critical path (0d Total Float): any 1-day delay here directly pushes the project finish date.';
  } else if (tfNum != null) {
    criticality = `Not critical: has ${tfNum} working day${tfNum === 1 ? '' : 's'} of Total Float before delaying the project finish.`;
  } else {
    criticality = 'Run Schedule (F9) to calculate float and critical path status.';
  }

  let floatText = '';
  if (tfNum != null && tfNum < 0) {
    floatText = `Total Float is ${tfNum}d — this path is ${Math.abs(tfNum)}d over its deadline and needs recovery.`;
  } else if (tfNum === 0) {
    floatText = 'Total Float is 0d — no buffer left before pushing the project finish date.';
  } else if (tfNum != null) {
    floatText = `Total Float is ${tfNum}d — can slip up to ${tfNum} working day${tfNum === 1 ? '' : 's'} without delaying project finish.`;
  }

  let freeFloatText = '';
  if (ffNum != null) {
    if (ffNum <= 0) {
      freeFloatText = 'Free Float is 0d — slipping this activity immediately pushes a successor activity.';
    } else {
      freeFloatText = `Free Float is ${ffNum}d — can slip up to ${ffNum} working day${ffNum === 1 ? '' : 's'} without delaying any immediate successor.`;
    }
  }

  let driverText = '';
  if (whyModel && whyModel.reason === 'resource' && whyModel.resource) {
    const rName = whyModel.resource.name || whyModel.resource.resource || 'a resource';
    driverText = `Delayed by resource levelling: waiting on ${rName} availability.`;
  } else if (whyModel && whyModel.reason === 'constraint') {
    driverText = 'Start date is controlled by an early date constraint rather than predecessor logic.';
  } else if (driver) {
    const linkName = LINK_NAMES[driver.type || 'FS'] || driver.type || 'FS';
    const lagPart = driver.lag ? `, ${fmtLag(driver.lag)}` : '';
    driverText = `Driven by predecessor ${driver.id} (${driver.name}) via ${linkName}${lagPart}.`;
  } else if ((a.status || 'NotStart') !== 'NotStart') {
    driverText = 'Actual progress dates control this activity.';
  } else if ((a.preds || []).length === 0) {
    driverText = 'No predecessors — starts at the project start or data date (open start).';
  } else {
    driverText = 'Starts at the project start or data date.';
  }

  const constraints = explainConstraint({
    activity: a,
    whyConstraints: whyModel && whyModel.constraints,
    fmtDate,
  });
  const oosWarnings = explainOutOfSequence({ project, activityId, fmtDate, oosRows });

  const hoverParts = [];
  if (tfNum != null && tfNum < 0) hoverParts.push(`Negative float (${tfNum}d behind deadline)`);
  else if (isCrit) hoverParts.push('Critical path (0d float — delays project finish)');
  else if (tfNum != null) hoverParts.push(`${tfNum}d Total Float${ffNum != null ? `, ${ffNum}d Free Float` : ''}`);
  if (driver) hoverParts.push(`Driven by ${driver.id} (${fmtLink(driver.type, driver.lag)})`);
  if (constraints.length) hoverParts.push(`Constraint: ${constraints[0].type}${constraints[0].date ? ' ' + constraints[0].date : ''}`);
  if (oosWarnings.length) hoverParts.push(`Out-of-sequence (${oosWarnings.length})`);

  return {
    id: activityId,
    critical: isCrit,
    totalFloat: tfNum,
    freeFloat: ffNum,
    criticality,
    floatText,
    freeFloatText,
    driverText,
    driver,
    constraints,
    oosWarnings,
    hoverSummary: hoverParts.join(' · '),
  };
}

export function explainScheduleLogItem(rule, vals = {}) {
  const v = vals || {};
  const act = v.id ? `${v.id}${v.name ? ' (' + v.name + ')' : ''}` : 'an activity';
  switch (rule) {
    case 'linkCycle':
      return {
        title: 'Circular relationship loop (schedule aborted)',
        plain: `Activities link back to themselves in a loop: ${v.path || 'unknown path'}. CPM cannot calculate dates until the loop is broken.`,
        fix: 'Click one of the activities in the loop, open Predecessors/Successors, and remove or reverse the wrong relationship.',
      };
    case 'negDuration':
      return {
        title: 'Negative duration (schedule aborted)',
        plain: `${act} has a negative duration (${v.dur ?? '?'} ${v.unit || 'd'}). Activities must have a duration of 0 or greater.`,
        fix: `Open ${v.id || 'the activity'} and set Duration to 0 (for a milestone) or a positive number of working days.`,
      };
    case 'negVolume':
      return {
        title: 'Negative quantity or volume (schedule aborted)',
        plain: `${act} has a negative ${v.what || 'quantity'} (${v.value ?? '?'}).`,
        fix: `Open ${v.id || 'the activity'} and enter a zero or positive resource/volume quantity.`,
      };
    case 'negProductivity':
      return {
        title: 'Negative resource productivity (schedule aborted)',
        plain: `${act} has a negative productivity or load (${v.what || ''}: ${v.value ?? '?'}).`,
        fix: 'Edit the resource assignment and set a positive productivity/units rate.',
      };
    case 'prodNoProductivity':
      return {
        title: 'Productivity-driven activity missing input (schedule aborted)',
        plain: `${act} calculates its duration from volume and productivity, but has no ${v.why || 'productivity/volume'}.`,
        fix: 'Either assign a resource with productivity and a positive volume, or switch the activity type to fixed Duration.',
      };
    case 'hammockNoFinish':
      return {
        title: 'Hammock / Level-of-Effort missing finish driver (schedule aborted)',
        plain: `${act} is a hammock activity with no Finish-to-Finish (FF) or Start-to-Finish (SF) predecessor to define when it ends.`,
        fix: 'Add an FF (or SF) predecessor to anchor the hammock finish date, or change the activity type.',
      };
    case 'teamCalendar':
      return {
        title: 'Activity and resource calendars never overlap (schedule aborted)',
        plain: `${act} uses calendars (${v.calendars || 'activity & resource'}) that share zero common working hours, so work can never happen.`,
        fix: 'Align the activity calendar and assigned resource calendars so they share at least one common working shift.',
      };
    case 'skillNoProductivity':
      return {
        title: 'Skill pool has no productivity rate (schedule aborted)',
        plain: `Skill ${v.skill || ''} (${v.name || ''}) is productivity-based, but none of its member resources have a productivity value.`,
        fix: 'Enter a positive productivity rate on at least one member resource in the skill pool.',
      };
    case 'prevVersionMissing':
      return {
        title: 'Previous-version levelling baseline missing (schedule aborted)',
        plain: 'Levelling is set to follow a previous schedule version, but no previous version is loaded.',
        fix: 'Select a baseline/previous version or switch the levelling priority rule in Ctrl+F9 Options.',
      };
    case 'portfolioNoPortfolio':
      return {
        title: 'Portfolio link incomplete (schedule aborted)',
        plain: 'This project is marked as part of a portfolio, but no portfolio name is set.',
        fix: 'Open Project Properties (F23) and either name the portfolio or uncheck the portfolio flag.',
      };
    case 'overload':
      return {
        title: 'Resource overallocated',
        plain: `${v.res || ''} (${v.name || ''}) exceeds available capacity for ${v.days ?? '?'} day(s), peaking at ${v.peak ?? '?'} against a limit of ${v.cap ?? '?'}.`,
        fix: 'Run Resource Levelling (Ctrl+F9), stagger overlapping activities, or increase resource capacity.',
      };
    case 'overAssigned':
      return {
        title: 'Single activity exceeds resource limit',
        plain: `${act} demands ${v.need ?? '?'} units of ${v.res || 'resource'}, which is above total available capacity (${v.cap ?? '?'}). Levelling alone cannot resolve this.`,
        fix: `Reduce the units assigned on ${v.id || 'the activity'} to ${v.cap ?? 'capacity'} or below, or raise the resource's max capacity.`,
      };
    case 'constraintViolation':
      return {
        title: 'Constraint conflicts with predecessor logic',
        plain: v.msg ? `Constraint conflict on ${act}: ${v.msg}` : `A date constraint on ${act} conflicts with its predecessor relationships.`,
        fix: 'Relax the constraint (e.g. from Mandatory to SNET/FNLT), or shorten/re-sequence the driving predecessor chain.',
      };
    case 'negativeFloat':
      return {
        title: 'Negative Total Float (behind target deadline)',
        plain: `${v.n ?? '?'} activit${v.n === 1 ? 'y has' : 'ies have'} negative float (worst: ${v.worst ?? '?'}d), meaning the current logic finishes past a constraint or project deadline.`,
        fix: 'Filter by Total Float < 0, fast-track (overlap with SS/FF) or crash durations on the driving path, or review the target deadline constraint.',
      };
    case 'variableLoad':
      return {
        title: 'Variable resource load simplified',
        plain: `${v.activity || 'Activity'} / ${v.resource || 'Resource'} uses variable loading, which is modelled at constant Number × Load across its duration.`,
        fix: 'If exact time-phased loading is required, split the activity into stages or assign a resource curve.',
      };
    case 'materialOverrun':
      return {
        title: 'Material or budget limit exceeded',
        plain: `${v.limit || 'Limit'} draws ${v.used ?? '?'} against a cap of ${v.cap ?? '?'} between ${v.from || '?'} and ${v.to || '?'}.`,
        fix: 'Delay non-critical activities drawing this material/cost or increase the period cap in Levelling Limits.',
      };
    case 'workloadOver':
      return {
        title: 'Required productivity above 100%',
        plain: `${act} needs ${v.workload ?? '?'}% of normal crew productivity to finish ${v.vol ?? '?'} volume in ${v.hours ?? '?'}h.`,
        fix: 'Increase the activity duration, add more crew units, or verify the remaining volume.',
      };
    case 'spiderNote':
      return {
        title: 'Import / engine note',
        plain: String(v.text || 'Engine notice during schedule calculation.'),
        fix: 'Review the referenced activity or calendar setting if dates differ from your source file.',
      };
    case 'outOfSequence':
      return {
        title: 'Out-of-sequence progress',
        plain: v.summary || `${v.to || 'Successor'} progressed out of sequence relative to predecessor ${v.from || ''}.`,
        fix: v.fix || 'Update predecessor actuals, revise the relationship logic, or check Retained Logic vs Progress Override in F9 Options.',
      };
    default:
      return {
        title: String(rule || 'Schedule notice'),
        plain: v.msg || v.text || `Schedule check flagged ${act}.`,
        fix: 'Click the item to inspect the affected activity and its relationships.',
      };
  }
}

export { explainLevelling } from './levellingExplain.js';
