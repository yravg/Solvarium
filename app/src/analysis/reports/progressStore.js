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
  for (const l of round.leads) for (const p of l.wbs) if ((p === '' || w === p || w.startsWith(p + '.') || w.startsWith(p + ' / ')) && p.length > len) { best = l; len = p.length; }
  return best;
}
export function roundRecord({ dataDate, leads, at = new Date().toISOString() }) {
  if (!ISO.test(String(dataDate || ''))) throw new Error('Data date must be yyyy-mm-dd');
  if (!leads || !leads.length) throw new Error('Assign at least one discipline lead');
  return { v: 1, dataDate, createdAt: at, status: 'open', acceptedCid: null, leads: leads.map(l => ({ ...l, wbs: [...l.wbs] })) };
}
export const proposalRecord = (roundId, leadId, p, file = null, at = new Date().toISOString()) =>
  ({ v: 1, roundId, leadId, actId: p.id, name: p.name, now: p.now, prop: p.prop, var: p.var, state: 'staged', file, at });

// ---------- T-58-06 progress store API (store = Projects store; record calls are sync, version calls async) ----------
const getRound = (store, cid, roundId) => store.loadRecords(cid, ROUND_KIND).find(r => r.id === roundId) || (() => { throw new Error('Progress round not found'); })();
const putLead = (store, cid, round, leadId, patch) => {
  if (!round.leads.some(l => l.id === leadId)) throw new Error('Lead not found in this round');
  return store.saveRecord(cid, ROUND_KIND, { ...round, leads: round.leads.map(l => (l.id === leadId ? { ...l, ...patch } : l)) });
};
const open = (round) => { if (round.status !== 'open') throw new Error('This round is already accepted'); return round; };

export const listRounds = (store, cid) => store.loadRecords(cid, ROUND_KIND).sort((a, b) => b.dataDate.localeCompare(a.dataDate));
export function openRound(store, cid, { dataDate, leads, at }) {
  const rec = roundRecord({ dataDate, leads, at });
  if (listRounds(store, cid).some(r => r.dataDate === dataDate)) throw new Error('A round already exists for ' + dataDate);
  return store.saveRecord(cid, ROUND_KIND, rec);
}
export const markSent = (store, cid, roundId, leadId, at = new Date().toISOString()) =>
  putLead(store, cid, open(getRound(store, cid, roundId)), leadId, { status: 'awaiting', sentAt: at });

// A lead's return: replaces that lead's still-staged proposals, marks the lead Returned. → staged rows
export function stageReturn(store, cid, roundId, leadId, proposals, { file = null, at = new Date().toISOString() } = {}) {
  const round = open(getRound(store, cid, roundId));
  for (const p of store.loadRecords(cid, PROPOSAL_KIND)) if (p.roundId === roundId && p.leadId === leadId && p.state === 'staged') store.deleteRecord(cid, PROPOSAL_KIND, p.id);
  const rows = proposals.map(p => store.saveRecord(cid, PROPOSAL_KIND, proposalRecord(roundId, leadId, p, file, at)));
  putLead(store, cid, round, leadId, { status: 'returned', returnedAt: at, file });
  return rows;
}
export const proposalsOf = (store, cid, roundId, state = null) => store.loadRecords(cid, PROPOSAL_KIND).filter(p => p.roundId === roundId && (!state || p.state === state));
export function rejectProposals(store, cid, roundId, ids) {
  open(getRound(store, cid, roundId));
  return proposalsOf(store, cid, roundId, 'staged').filter(p => ids.includes(p.id)).map(p => store.saveRecord(cid, PROPOSAL_KIND, { ...p, state: 'rejected' }));
}
export const chase = (store, cid, roundId, leadId, { note = '', at = new Date().toISOString() } = {}) => {
  const round = getRound(store, cid, roundId);
  if (!round.leads.some(l => l.id === leadId)) throw new Error('Lead not found in this round');
  return store.saveRecord(cid, CHASE_KIND, { v: 1, roundId, leadId, at, note });
};
export const chaseLog = (store, cid, roundId) => store.loadRecords(cid, CHASE_KIND).filter(c => c.roundId === roundId).sort((a, b) => a.at.localeCompare(b.at));
// Leads still owing a return after their due date (today = yyyy-mm-dd) → [{ lead, days }]
export const overdue = (round, today) => round.leads.filter(l => (l.status === 'not-sent' || l.status === 'awaiting') && l.dueDate && l.dueDate < today)
  .map(l => ({ lead: l, days: Math.round((Date.parse(today) - Date.parse(l.dueDate)) / 864e5) }));

// Accept staged proposals (ids) into a new version at the round's data date. Refused when the base version is no
// longer the project's latest (stale). The base version is never written. apply(project, proposals) → project.
// feed = pushUpdate(kind, title, detail) | null. → the new cutoff row.
export async function acceptProposals(store, cid, roundId, ids, apply, { feed = null, label, at = new Date().toISOString() } = {}) {
  const round = open(getRound(store, cid, roundId));
  const chosen = proposalsOf(store, cid, roundId, 'staged').filter(p => ids.includes(p.id));
  if (!chosen.length) throw new Error('Select at least one staged proposal');
  const proj = (await store.projects()).find(p => p.cutoffs.some(c => c.id === cid));
  const latest = proj.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b));
  if (latest.id !== cid) throw new Error('Stale version: ' + latest.label + ' is newer than this round\'s version; open a new round from ' + latest.label);
  const { project, startDate } = await store.loadVersion(cid);
  const next = apply(project, chosen.map(p => ({ id: p.actId, name: p.name, now: p.now, prop: p.prop, var: p.var })));
  const c = await store.saveVersion(cid, { project: next, startDate, cutoff_date: round.dataDate, ...(label ? { label } : {}), notes: 'progress round ' + round.dataDate + ': ' + chosen.map(p => `${p.actId} ${p.now}→${p.prop}%`).join(', ') });
  for (const p of chosen) store.saveRecord(cid, PROPOSAL_KIND, { ...p, state: 'accepted' });
  const left = proposalsOf(store, cid, roundId, 'staged');
  const leads = round.leads.map(l => (l.status === 'returned' && !left.some(p => p.leadId === l.id) ? { ...l, status: 'accepted' } : l));
  store.saveRecord(cid, ROUND_KIND, { ...round, leads, acceptedCid: c.id, status: 'accepted' }); // the base is no longer latest: the round closes
  if (feed) feed('accepted', 'Progress · ' + round.dataDate, chosen.length + ' update' + (chosen.length === 1 ? '' : 's') + ' accepted · ' + c.label);
  return c;
}
