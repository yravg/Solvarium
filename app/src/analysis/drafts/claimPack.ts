// WF-T11 (CLAIMS-20) the claim chronology and evidence pack index as a Drafts (F198) kind: one more generator of analysis/drafts/drafts.js
// (same writer: citations [n], "[to fill: ...]", Sources, Not in the schedule). Pure, deterministic, no clock.
//
// Contract
//   CLAIM_PACK_KIND  the KINDS row: { id: 'claim-pack', wf: 'CLAIMS-20', title, formats: ['docx', 'pdf'] }
//   CLAIM_PACK_INTENT [id, regex]   the chat wording ("draft the claim chronology", "evidence pack for EV-01")
//   claimPackDraft(w, f, o = {}) -> title   GEN entry: w = drafts.js writer, f = draftFacts value, o = { pack, eventId }
//     pack = agent/claimsApp.js claimPackInputs result { events, notices, claims, tia, revisions }; without a pack (or with no events) the draft
//     says what to log first, and every place a record is missing is a "[to fill]" line.
import { chronology, evidenceIndex } from '../../agent/claims.ts';

export interface ClaimPackKindSpec {
  id: 'claim-pack';
  wf: string;
  title: string;
  formats: string[];
}

export interface ClaimPackWriter {
  out: (...lines: string[]) => void;
  c: (key: string) => string;
  fill: (label: string) => string;
}

export interface ClaimPackEventSource {
  file?: string;
  page?: number | string;
}

export interface ClaimPackEvent {
  id: string;
  title?: string;
  date?: string;
  tag?: string;
  from?: ClaimPackEventSource | null;
  [key: string]: unknown;
}

export interface ClaimPackTiaEntry {
  days: number;
  into: string;
  [key: string]: unknown;
}

export interface ClaimPackInput {
  events: ClaimPackEvent[];
  notices: unknown[];
  claims: unknown[];
  tia: Record<string, ClaimPackTiaEntry>;
  revisions: unknown[];
}

export interface ClaimPackFacts {
  name: string;
  version: string;
  ddIso: string;
  src: Record<string, string>;
  [key: string]: unknown;
}

export interface ClaimPackDraftOptions {
  pack?: ClaimPackInput;
  eventId?: string | null;
}

interface ChronologyRow {
  iso?: string | null;
  what: string;
  source: string;
}

interface EvidenceIndexRow {
  ref: string;
  item: string;
  of: string;
  source: string;
}

export const CLAIM_PACK_KIND: ClaimPackKindSpec = { id: 'claim-pack', wf: 'CLAIMS-20', title: 'Claim chronology and evidence pack', formats: ['docx', 'pdf'] };
export const CLAIM_PACK_INTENT: [string, RegExp] = ['claim-pack', /\bchronolog\w*|\b(?:evidence|claim)\s+(?:pack|bundle|index)\b|\bkronologi\b/i];

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso: string | null | undefined): string => (iso ? +iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : 'n/a'); // drafts.js fmtDate (not imported: drafts.js imports this file)
const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '/').replace(/\r?\n/g, ' ');
const table = (cols: string[], rows: unknown[][]): string[] => ['| ' + cols.join(' | ') + ' |', '|' + cols.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.map(cell).join(' | ') + ' |')];

export function claimPackDraft(w: ClaimPackWriter, f: ClaimPackFacts, o: ClaimPackDraftOptions = {}): string {
  const pack: ClaimPackInput = o.pack || { events: [], notices: [], claims: [], tia: {}, revisions: [] };
  const only = o.eventId || null;
  const evs = pack.events.filter(e => !only || e.id === only);
  if (pack.events.length) f.src = { ...f.src, log: 'Delay event log (Forensics · TIA): events, their records and attachments', notices: 'Contract · Notices (analysis/contract/notices.ts noticeRows)', tia: 'Time impact analysis into ' + f.version + ' (analysis/forensics/tia.js tiaRun, MIP 3.6)' };
  w.out('# ' + f.name + ': claim chronology and evidence pack' + (only ? ', ' + only : ''), '', 'Prepared from the records in the app as at the data date ' + fmtDate(f.ddIso) + ' ' + w.c('dd') + '. ' + w.fill('claim reference and recipient') + '.', '', '## 1. Events');
  if (!evs.length) w.out('No delay event is logged' + (only ? ' as ' + only : '') + ': log the events under Forensics, TIA (or read them from the letters in the chat), then open this draft again.');
  else w.out(...table(['Event', 'Date', 'Party', 'Record'], evs.map(e => [e.id + ' ' + (e.title || ''), fmtDate(e.date), e.tag || 'neutral', e.from && e.from.file ? e.from.file + (e.from.page ? ' p. ' + e.from.page : '') : w.fill('record of ' + e.id)])), '', 'Read from the delay event log ' + w.c('log') + '.');
  w.out('', '## 2. Chronology');
  const rows = chronology({ ...pack, only }) as ChronologyRow[];
  if (rows.length) w.out(...table(['Date', 'What', 'Source'], rows.map(r => [r.iso ? fmtDate(r.iso) : 'no date', r.what, r.source])), '',
    (pack.notices.length ? 'Notice dates: event date plus the contract notice period ' + w.c('notices') + '. ' : 'Notice dates: ' + w.fill('notice and claim dates (no notice period is recorded in Contract, Notices)') + '. ') + w.fill('correspondence not held in the app') + '.');
  else w.out(w.fill('chronology of events, notices and correspondence') + '.');
  w.out('', '## 3. Effect on completion');
  const hit = evs.filter(e => pack.tia[e.id]);
  if (hit.length) w.out(...hit.map(e => '- ' + e.id + ': completion ' + (pack.tia[e.id].days > 0 ? '+' : '') + pack.tia[e.id].days + ' working days into ' + pack.tia[e.id].into + ' ' + w.c('tia') + '.'));
  else w.out('Impact per event: ' + w.fill('working days from the time impact analysis') + '.');
  w.out('', '## 4. Evidence index');
  const idx = evidenceIndex(pack.events, { ...pack, only }) as EvidenceIndexRow[];
  w.out(...table(['Ref', 'Item', 'Event', 'Source'], idx.map(i => [i.ref, i.item, i.of, i.source])), '', 'Correspondence, photographs and minutes not attached to an event: ' + w.fill('further evidence items') + '.');
  return CLAIM_PACK_KIND.title;
}
