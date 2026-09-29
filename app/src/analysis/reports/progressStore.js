// F36 progress rounds in the Projects store. Records live on the round's base version (cid) and are not carried
// into later versions; accepting a round writes a new version and never touches the base.
//   'progress-round'    { id, v: 1, dataDate 'yyyy-mm-dd', createdAt, status 'open'|'accepted', acceptedCid, leads: [lead] }
//     lead              { id, discipline, name, wbs: [WBS prefix], status: LEAD_STATUS, dueDate, sentAt, returnedAt, file }
//   'progress-proposal' { id, v: 1, roundId, leadId, actId, name, now, prop, var, state 'staged'|'accepted'|'rejected', file, at }
//   'progress-chase'    { id, v: 1, roundId, leadId, at, note }
export const ROUND_KIND = 'progress-round', PROPOSAL_KIND = 'progress-proposal', CHASE_KIND = 'progress-chase';
export const LEAD_STATUS = ['not-sent', 'awaiting', 'returned', 'accepted'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Leads from a WBS → discipline map ({ 'A.1': 'Civils', … }); one lead per discipline, holding its WBS prefixes.
export function assignLeads(map, { dueDate = '', names = {} } = {}) {
  const by = new Map();
  for (const [wbs, disc] of Object.entries(map || {})) {
    const d = String(disc || '').trim(); if (!d) continue;
    if (!by.has(d)) by.set(d, []);
    by.get(d).push(String(wbs));
  }
  return [...by].map(([discipline, wbs], i) => ({ id: i + 1, discipline, name: names[discipline] || '', wbs, status: 'not-sent', dueDate, sentAt: null, returnedAt: null, file: null }));
}
// The lead whose WBS prefix is the longest match for an activity's WBS (null when none).
export function leadOf(round, act) {
  const w = String((act && act.wbs) || '');
  let best = null, len = -1;
  for (const l of round.leads) for (const p of l.wbs) if ((w === p || w.startsWith(p + '.')) && p.length > len) { best = l; len = p.length; }
  return best;
}
export function roundRecord({ dataDate, leads, at = new Date().toISOString() }) {
  if (!ISO.test(String(dataDate || ''))) throw new Error('Data date must be yyyy-mm-dd');
  if (!leads || !leads.length) throw new Error('Assign at least one discipline lead');
  return { v: 1, dataDate, createdAt: at, status: 'open', acceptedCid: null, leads: leads.map(l => ({ ...l, wbs: [...l.wbs] })) };
}
export const proposalRecord = (roundId, leadId, p, file = null, at = new Date().toISOString()) =>
  ({ v: 1, roundId, leadId, actId: p.id, name: p.name, now: p.now, prop: p.prop, var: p.var, state: 'staged', file, at });
