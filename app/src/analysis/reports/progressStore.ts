// F36 progress rounds in the Projects store. Records live on the round's base version (cid) and are not carried
// into later versions; accepting a round writes a new version and never touches the base.
//   'progress-round'    { id, v: 1, dataDate 'yyyy-mm-dd', createdAt, status 'open'|'accepted', acceptedCid, leads: [lead] }
//     lead              { id, discipline, name, wbs: [WBS prefix], status: LEAD_STATUS, dueDate, sentAt, returnedAt, file }
//   'progress-proposal' { id, v: 1, roundId, leadId, actId, name, now, prop, var, state 'staged'|'accepted'|'rejected', file, at }
//   'progress-chase'    { id, v: 1, roundId, leadId, at, note }
export type LeadStatus = 'not-sent' | 'awaiting' | 'returned' | 'accepted';
export type ProposalState = 'staged' | 'accepted' | 'rejected';

export interface ProgressLead {
  id: any;
  discipline: string;
  name: string;
  wbs: string[];
  status: LeadStatus | string;
  dueDate: string;
  sentAt: string | null;
  returnedAt: string | null;
  file: any;
}

export interface ProgressRoundRecord {
  id?: any;
  v: 1;
  dataDate: string;
  createdAt: string;
  status: 'open' | 'accepted' | string;
  acceptedCid: string | null;
  leads: ProgressLead[];
}

export interface ProgressProposalInput {
  id: string;
  name: string;
  now: number;
  prop: number;
  var: number;
}

export interface ProgressProposalRecord {
  id?: string | number;
  v: 1;
  roundId: string | number;
  leadId: number;
  actId: string;
  name: string;
  now: number;
  prop: number;
  var: number;
  state: ProposalState;
  file: string | null;
  at: string;
}

export interface ProgressChaseRecord {
  id?: string | number;
  v: 1;
  roundId: string | number;
  leadId: number;
  at: string;
  note: string;
}

export interface ProgressStoreCutoff {
  id: any;
  label: string;
  cutoff_date: string;
  [k: string]: unknown;
}

export interface ProgressStoreLike {
  loadRecords: (cid: unknown, kind: string) => any[];
  saveRecord: (cid: unknown, kind: string, rec: Record<string, any>) => any;
  deleteRecord: (cid: unknown, kind: string, id: unknown) => unknown;
  projects?: () => Promise<Array<{ cutoffs: ProgressStoreCutoff[]; [k: string]: unknown }>>;
  loadVersion?: (cid: any) => Promise<{ project: unknown; startDate: string }>;
  saveVersion?: (cid: any, payload: Record<string, unknown>) => Promise<ProgressStoreCutoff>;
}

export const ROUND_KIND = 'progress-round', PROPOSAL_KIND = 'progress-proposal', CHASE_KIND = 'progress-chase';
export const LEAD_STATUS: readonly LeadStatus[] = ['not-sent', 'awaiting', 'returned', 'accepted'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Leads from a WBS → discipline map ({ 'A.1': 'Civils', … }); one lead per discipline, holding its WBS prefixes.
export function assignLeads(map: Record<string, string> | null | undefined, { dueDate = '', names = {} }: { dueDate?: string; names?: Record<string, string> } = {}): ProgressLead[] {
  const by = new Map<string, string[]>();
  for (const [wbs, disc] of Object.entries(map || {})) {
    const d = String(disc || '').trim(); if (!d) continue;
    if (!by.has(d)) by.set(d, []);
    by.get(d)!.push(String(wbs));
  }
  return [...by].map(([discipline, wbs], i) => ({ id: i + 1, discipline, name: names[discipline] || '', wbs, status: 'not-sent', dueDate, sentAt: null, returnedAt: null, file: null }));
}
// The lead whose WBS prefix is the longest match for an activity's WBS (null when none).
export function leadOf(round: { leads: ProgressLead[] }, act: { wbs?: string | null } | null | undefined): ProgressLead | null {
  const w = String((act && act.wbs) || '');
  let best: ProgressLead | null = null, len = -1;
  for (const l of round.leads) for (const p of l.wbs) if ((p === '' || w === p || w.startsWith(p + '.') || w.startsWith(p + ' / ')) && p.length > len) { best = l; len = p.length; }
  return best;
}
export function roundRecord({ dataDate, leads, at = new Date().toISOString() }: { dataDate: string; leads: ProgressLead[]; at?: string }): ProgressRoundRecord {
  if (!ISO.test(String(dataDate || ''))) throw new Error('Data date must be yyyy-mm-dd');
  if (!leads || !leads.length) throw new Error('Assign at least one discipline lead');
  return { v: 1, dataDate, createdAt: at, status: 'open', acceptedCid: null, leads: leads.map((l) => ({ ...l, wbs: [...l.wbs] })) };
}
export const proposalRecord = (roundId: string | number, leadId: number, p: ProgressProposalInput, file: string | null = null, at: string = new Date().toISOString()): ProgressProposalRecord =>
  ({ v: 1, roundId, leadId, actId: p.id, name: p.name, now: p.now, prop: p.prop, var: p.var, state: 'staged', file, at });

// ---------- T-58-06 progress store API (store = Projects store; record calls are sync, version calls async) ----------
const getRound = (store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number): ProgressRoundRecord & { id: any } => {
  const found = (store ? store.loadRecords(cid, ROUND_KIND) : []).find((r: any) => r.id === roundId);
  if (!found) throw new Error('Progress round not found');
  return found;
};
const putLead = (store: ProgressStoreLike | null | undefined, cid: unknown, round: ProgressRoundRecord & { id: any }, leadId: number, patch: Partial<ProgressLead>): ProgressRoundRecord & { id: any } => {
  if (!round.leads.some((l) => l.id === leadId)) throw new Error('Lead not found in this round');
  return store!.saveRecord(cid, ROUND_KIND, { ...round, leads: round.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)) });
};
const open = <T extends ProgressRoundRecord>(round: T): T => { if (round.status !== 'open') throw new Error('This round is already accepted'); return round; };

export const listRounds = (store: ProgressStoreLike | null | undefined, cid: unknown): Array<ProgressRoundRecord & { id: any }> =>
  (store ? store.loadRecords(cid, ROUND_KIND) : []).sort((a: ProgressRoundRecord, b: ProgressRoundRecord) => b.dataDate.localeCompare(a.dataDate));

export function openRound(store: ProgressStoreLike | null | undefined, cid: unknown, { dataDate, leads, at }: { dataDate: string; leads: ProgressLead[]; at?: string }): ProgressRoundRecord & { id: any } {
  const rec = roundRecord({ dataDate, leads, at });
  if (listRounds(store, cid).some((r) => r.dataDate === dataDate)) throw new Error('A round already exists for ' + dataDate);
  return store!.saveRecord(cid, ROUND_KIND, rec);
}
export const markSent = (store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number, leadId: number, at: string = new Date().toISOString()): ProgressRoundRecord & { id: any } =>
  putLead(store, cid, open(getRound(store, cid, roundId)), leadId, { status: 'awaiting', sentAt: at });

// A lead's return: replaces that lead's still-staged proposals, marks the lead Returned. → staged rows
export function stageReturn(
  store: ProgressStoreLike | null | undefined,
  cid: unknown,
  roundId: string | number,
  leadId: number | string | null | undefined,
  proposals: Array<ProgressProposalInput | Record<string, any>>,
  { file = null, at = new Date().toISOString() }: { file?: string | null; at?: string } = {},
): Array<ProgressProposalRecord & { id: any }> {
  const lid = Number(leadId);
  const round = open(getRound(store, cid, roundId));
  for (const p of store!.loadRecords(cid, PROPOSAL_KIND)) if (p.roundId === roundId && p.leadId === lid && p.state === 'staged') store!.deleteRecord(cid, PROPOSAL_KIND, p.id);
  const rows = proposals.map((p) => store!.saveRecord(cid, PROPOSAL_KIND, proposalRecord(roundId, lid, p as ProgressProposalInput, file, at)));
  putLead(store, cid, round, lid, { status: 'returned', returnedAt: at, file });
  return rows;
}
export const proposalsOf = (store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number, state: ProposalState | null = null): Array<ProgressProposalRecord & { id: any }> =>
  (store ? store.loadRecords(cid, PROPOSAL_KIND) : []).filter((p: any) => p.roundId === roundId && (!state || p.state === state));

export function rejectProposals(store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number, ids: Array<string | number>): Array<ProgressProposalRecord & { id: any }> {
  open(getRound(store, cid, roundId));
  return proposalsOf(store, cid, roundId, 'staged').filter((p) => ids.includes(p.id)).map((p) => store!.saveRecord(cid, PROPOSAL_KIND, { ...p, state: 'rejected' }));
}
export const chase = (store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number, leadId: number, { note = '', at = new Date().toISOString() }: { note?: string; at?: string } = {}): ProgressChaseRecord & { id: any } => {
  const round = getRound(store, cid, roundId);
  if (!round.leads.some((l) => l.id === leadId)) throw new Error('Lead not found in this round');
  return store!.saveRecord(cid, CHASE_KIND, { v: 1, roundId, leadId, at, note });
};
export const chaseLog = (store: ProgressStoreLike | null | undefined, cid: unknown, roundId: string | number): Array<ProgressChaseRecord & { id: any }> =>
  (store ? store.loadRecords(cid, CHASE_KIND) : []).filter((c: any) => c.roundId === roundId).sort((a: ProgressChaseRecord, b: ProgressChaseRecord) => a.at.localeCompare(b.at));

// Leads still owing a return after their due date (today = yyyy-mm-dd) → [{ lead, days }]
export const overdue = (round: { leads: ProgressLead[] }, today: string): Array<{ lead: ProgressLead; days: number }> =>
  round.leads.filter((l) => (l.status === 'not-sent' || l.status === 'awaiting') && l.dueDate && l.dueDate < today)
    .map((l) => ({ lead: l, days: Math.round((Date.parse(today) - Date.parse(l.dueDate)) / 864e5) }));

// Accept staged proposals (ids) into a new version at the round's data date. Refused when the base version is no
// longer the project's latest (stale). The base version is never written. apply(project, proposals) → project.
// feed = pushUpdate(kind, title, detail) | null. → the new cutoff row.
export async function acceptProposals(
  store: ProgressStoreLike | null | undefined,
  cid: unknown,
  roundId: string | number,
  ids: Array<string | number>,
  apply: (project: unknown, proposals: ProgressProposalInput[]) => unknown,
  { feed = null, label, at = new Date().toISOString() }: { feed?: ((kind: string, title: string, detail: string) => void) | null; label?: string; at?: string } = {},
): Promise<ProgressStoreCutoff> {
  void at;
  const s = store!;
  const round = open(getRound(s, cid, roundId));
  const chosen = proposalsOf(s, cid, roundId, 'staged').filter((p) => ids.includes(p.id));
  if (!chosen.length) throw new Error('Select at least one staged proposal');
  const proj = (await s.projects!()).find((p) => p.cutoffs.some((c) => c.id === cid))!;
  const latest = proj.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b));
  if (latest.id !== cid) throw new Error('Stale version: ' + latest.label + ' is newer than this round\'s version; open a new round from ' + latest.label);
  const { project, startDate } = await s.loadVersion!(cid);
  const next = apply(project, chosen.map((p) => ({ id: p.actId, name: p.name, now: p.now, prop: p.prop, var: p.var })));
  const c = await s.saveVersion!(cid, { project: next, startDate, cutoff_date: round.dataDate, ...(label ? { label } : {}), notes: 'progress round ' + round.dataDate + ': ' + chosen.map((p) => `${p.actId} ${p.now}→${p.prop}%`).join(', ') });
  for (const p of chosen) s.saveRecord(cid, PROPOSAL_KIND, { ...p, state: 'accepted' });
  const left = proposalsOf(s, cid, roundId, 'staged');
  const leads = round.leads.map((l) => (l.status === 'returned' && !left.some((p) => p.leadId === l.id) ? { ...l, status: 'accepted' as LeadStatus } : l));
  s.saveRecord(cid, ROUND_KIND, { ...round, leads, acceptedCid: c.id, status: 'accepted' }); // the base is no longer latest: the round closes
  if (feed) feed('accepted', 'Progress · ' + round.dataDate, chosen.length + ' update' + (chosen.length === 1 ? '' : 's') + ' accepted · ' + c.label);
  return c;
}
