// Two Gantt table columns from the organisation (Spider help 671-672 messages per activity, 616 managers of a phase). Pure; display only.
//   messageCounts(project)  Map activityId -> number of chat messages in that activity's own thread (ext.F74.org.chat)
//   managerTexts(project)   Map activityId -> 'Ann, Bo': the managers of the activity's top phase (ext.F75.prog.managers, names from ext.F74.org.users)
import { phaseOf } from './measure.js';
import { managersOf } from './groupWork.js';

export function messageCounts(project) {
  const out = new Map(), org = project.ext && project.ext.F74 && project.ext.F74.org;
  for (const t of (org && org.chat && org.chat.threads) || []) if ((t.scope || 'activity') === 'activity' && t.activityId != null && t.messages.length) out.set(t.activityId, (out.get(t.activityId) || 0) + t.messages.length);
  return out;
}

export function managerTexts(project) {
  const out = new Map(), x = project.ext || {}, prog = x.F75 && x.F75.prog;
  if (!prog || !prog.managers) return out;
  const org = x.F74 && x.F74.org, byPhase = new Map();
  for (const a of project.activities || []) {
    const ph = phaseOf(a); if (!ph) continue;
    if (!byPhase.has(ph)) byPhase.set(ph, managersOf(prog, org, ph).map(u => u.name).join(', '));
    if (byPhase.get(ph)) out.set(a.id, byPhase.get(ph));
  }
  return out;
}
