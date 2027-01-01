import { outOfSequence } from '../forensics/oos.ts';
import { tr } from '../../i18n/index.ts';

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
  return lag > 0 ? tr('ws.ph.exp_lag_pos', { lag }) : tr('ws.ph.exp_lag_neg', { lag });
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
  return tr('ws.ph.exp_day_num', { d });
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

export function explainOutOfSequence({ project, activityId, fmtDate, oosRows, activitiesById } = {}) {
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
  if (!filtered.length) return [];
  const byId = activitiesById || new Map(project.activities.map(a => [a.id, a]));
  return filtered.map(r => {
    const pred = byId.get(r.from);
    const succ = byId.get(r.to);
    const pName = pred ? `${pred.id} (${pred.name})` : r.from;
    const sName = succ ? `${succ.id} (${succ.name})` : r.to;
    const linkTxt = fmtLink(r.type, r.lag);
    let summary = '';
    let fix = '';
    if (r.reason === 'notFinished') {
      summary = tr('ws.ph.exp_oos_not_finished', { succ: sName, pred: pName, link: linkTxt });
      fix = tr('ws.ph.exp_oos_not_finished_fix', { id: r.from });
    } else if (r.reason === 'notStarted') {
      summary = tr('ws.ph.exp_oos_not_started', { succ: sName, pred: pName, link: linkTxt });
      fix = tr('ws.ph.exp_oos_not_started_fix', { id: r.from });
    } else {
      const allowTxt = r.allowed != null ? ` (${fmtDay(fmtDate, r.allowed)})` : '';
      summary = tr('ws.ph.exp_oos_early', { succ: sName, pred: pName, link: linkTxt, allow: allowTxt });
      fix = tr('ws.ph.exp_oos_early_fix', { from: r.from, to: r.to });
    }
    return { from: r.from, to: r.to, type: r.type, lag: r.lag || 0, reason: r.reason, early: r.early, summary, fix };
  });
}

export function explainActivity({ project, cpm, activityId, whyModel, totalFloat, freeFloat, critical, fmtDate, oosRows, activitiesById } = {}) {
  if (!project || !activityId) return null;
  const a = activitiesById ? activitiesById.get(activityId) : (project.activities || []).find(x => x.id === activityId);
  if (!a) return null;
  const tfNum = parseNum(totalFloat !== undefined ? totalFloat : cpm && cpm.TF ? cpm.TF[activityId] : null);
  const ffNum = parseNum(freeFloat);
  const isCrit = critical !== undefined ? !!critical : (tfNum != null && tfNum <= 0);
  const drivingLinks = whyModel && Array.isArray(whyModel.links) ? whyModel.links.filter(l => l.drives) : [];
  const driver = drivingLinks[0] || null;

  const wdays = (n) => tr(n === 1 ? 'ws.ph.exp_wday_one' : 'ws.ph.exp_wday_many', { n });
  let criticality = '';
  if (tfNum != null && tfNum < 0) {
    const behind = Math.abs(tfNum);
    criticality = tr('ws.ph.exp_crit_neg', { days: wdays(behind), tf: tfNum });
  } else if (isCrit) {
    criticality = tr('ws.ph.exp_crit_zero');
  } else if (tfNum != null) {
    criticality = tr('ws.ph.exp_crit_pos', { days: wdays(tfNum) });
  } else {
    criticality = tr('ws.ph.exp_crit_run_f9');
  }

  let floatText = '';
  if (tfNum != null && tfNum < 0) {
    floatText = tr('ws.ph.exp_tf_neg', { tf: tfNum, behind: Math.abs(tfNum) });
  } else if (tfNum === 0) {
    floatText = tr('ws.ph.exp_tf_zero');
  } else if (tfNum != null) {
    floatText = tr('ws.ph.exp_tf_pos', { tf: tfNum, days: wdays(tfNum) });
  }

  let freeFloatText = '';
  if (ffNum != null) {
    if (ffNum <= 0) {
      freeFloatText = tr('ws.ph.exp_ff_zero');
    } else {
      freeFloatText = tr('ws.ph.exp_ff_pos', { ff: ffNum, days: wdays(ffNum) });
    }
  }

  let driverText = '';
  if (whyModel && whyModel.reason === 'resource' && whyModel.resource) {
    const rName = whyModel.resource.name || whyModel.resource.resource || 'resource';
    driverText = tr('ws.ph.exp_drv_resource', { res: rName });
  } else if (whyModel && whyModel.reason === 'constraint') {
    driverText = tr('ws.ph.exp_drv_constraint');
  } else if (driver) {
    const linkName = LINK_NAMES[driver.type || 'FS'] || driver.type || 'FS';
    const lagPart = driver.lag ? `, ${fmtLag(driver.lag)}` : '';
    driverText = tr('ws.ph.exp_drv_pred', { id: driver.id, name: driver.name, link: linkName, lag: lagPart });
  } else if ((a.status || 'NotStart') !== 'NotStart') {
    driverText = tr('ws.ph.exp_drv_actual');
  } else if ((a.preds || []).length === 0) {
    driverText = tr('ws.ph.exp_drv_open');
  } else {
    driverText = tr('ws.ph.exp_drv_start');
  }

  const constraints = explainConstraint({
    activity: a,
    whyConstraints: whyModel && whyModel.constraints,
    fmtDate,
  });
  const oosWarnings = explainOutOfSequence({ project, activityId, fmtDate, oosRows, activitiesById });

  const hoverParts = [];
  if (tfNum != null && tfNum < 0) hoverParts.push(tr('ws.ph.exp_hov_neg', { tf: tfNum }));
  else if (isCrit) hoverParts.push(tr('ws.ph.exp_hov_crit'));
  else if (tfNum != null) hoverParts.push(tr('ws.ph.exp_hov_tf', { tf: tfNum }) + (ffNum != null ? `, ${tr('ws.ph.exp_hov_ff', { ff: ffNum })}` : ''));
  if (driver) hoverParts.push(tr('ws.ph.exp_hov_drv', { id: driver.id, link: fmtLink(driver.type, driver.lag) }));
  if (constraints.length) hoverParts.push(tr('ws.ph.exp_hov_cstr', { val: constraints[0].type + (constraints[0].date ? ' ' + constraints[0].date : '') }));
  if (oosWarnings.length) hoverParts.push(tr('ws.ph.exp_hov_oos', { n: oosWarnings.length }));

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
        title: tr('ws.ph.exp_log_linkCycle_title'),
        plain: tr('ws.ph.exp_log_linkCycle_plain', { path: v.path || 'unknown path' }),
        fix: tr('ws.ph.exp_log_linkCycle_fix'),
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
        title: tr('ws.ph.exp_log_overload_title'),
        plain: tr('ws.ph.exp_log_overload_plain', { res: v.res || '', name: v.name || '', days: v.days ?? '?', peak: v.peak ?? '?', cap: v.cap ?? '?' }),
        fix: tr('ws.ph.exp_log_overload_fix'),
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
        title: tr('ws.ph.exp_log_negFloat_title'),
        plain: tr('ws.ph.exp_log_negFloat_plain', { n: v.n ?? '?', worst: v.worst ?? '?' }),
        fix: tr('ws.ph.exp_log_negFloat_fix'),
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
        plain: v.msg || v.text || tr('ws.ph.exp_log_default_plain', { act }),
        fix: tr('ws.ph.exp_log_default_fix'),
      };
  }
}

export { explainLevelling } from './levellingExplain.ts';
