// F38 narrative records in the Projects store (store.saveRecord / loadRecords, one row per version).
// Record kind 'narrative', id 'current', not carried into a new version: a narrative belongs to the update it describes.
//
// citation  { module, rev, ranAt, label, status }       label = the chip text as printed; module = the source ('DCMA', 'Risk', 'Slip attribution' …),
//                                                       rev = the revision it read, ranAt = ISO time of the run | null,
//                                                       status = the module's state when drafted: 'run' | 'stale' | 'not run' (US-AI01)
// finding   { id, section, text, citation, activityIds } id 'f1', 'f2' … in reading order; activityIds found in the text
// narrative { id: 'current', schema: 'narrative.v1', cid, rev, title, status: 'draft' | 'reviewed' | 'issued' | 'discarded',
//             sections: [label], findings: [finding], createdAt, reviewedAt, reviewedBy, issuedAt, issuedBy }

export type NarrativeStatus = 'draft' | 'reviewed' | 'issued' | 'discarded';
export type CitationStatus = 'run' | 'stale' | 'not run' | string;

export interface NarrativeCitation {
  module: string;
  rev: string;
  ranAt: string | null;
  label: string;
  status: CitationStatus;
}

export interface NarrativeFinding {
  id: string;
  section: string;
  text: string;
  citation: NarrativeCitation;
  activityIds: string[];
}

export interface NarrativeRecord {
  id: 'current';
  schema: 'narrative.v1';
  cid?: string;
  rev?: string;
  title: string;
  status: NarrativeStatus;
  sections: string[];
  findings: NarrativeFinding[];
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  issuedAt: string | null;
  issuedBy: string | null;
}

export interface NarrativeViewLine {
  text: string;
  cite: string;
  status?: CitationStatus;
}

export interface NarrativeViewSection {
  label: string;
  lines: NarrativeViewLine[];
}

export interface NarrativeView {
  title: string;
  sections: NarrativeViewSection[];
}

export interface NarrativeRecordMeta {
  cid?: string;
  rev?: string;
  now?: string;
  ranAt?: Record<string, string | null | undefined>;
}

export interface NarrativeStoreBackend {
  loadRecords: (cid: string, kind: string) => NarrativeRecord[];
  saveRecord: (cid: string, kind: string, rec: NarrativeRecord) => NarrativeRecord;
  deleteRecord: (cid: string, kind: string, id: string) => boolean;
}

export interface NarrativeStoreApi {
  read: () => NarrativeRecord | null;
  save: (rec: NarrativeRecord) => NarrativeRecord;
  review: (draft: NarrativeRecord, opts?: { by?: string; at?: string }) => NarrativeRecord;
  issue: (opts?: { by?: string; at?: string }) => NarrativeRecord;
  discard: (draft: NarrativeRecord) => NarrativeRecord;
  remove: () => boolean;
}

export type NarrativeBanner =
  | { kind: 'review' }
  | { kind: 'issued'; at: string | null; by: string | null }
  | { kind: 'stale'; sources: string[] };

export const NARRATIVE_KIND = 'narrative';
export const NARRATIVE_SCHEMA = 'narrative.v1';
export const STATUSES: readonly NarrativeStatus[] = ['draft', 'reviewed', 'issued', 'discarded'];
export const LOCKED = 'This narrative is issued and locked';

// "DCMA · rev 07" → { module: 'DCMA', rev: 'rev 07' }; the last part is the revision, the first the module.
export function citation(cite: unknown, ranAt: string | null = null, status: CitationStatus | null = null): NarrativeCitation {
  const parts = String(cite || '').split(' · ');
  return { module: parts[0] || '', rev: parts.length > 1 ? parts[parts.length - 1] : '', ranAt, label: String(cite || ''), status: status || (/ not run$/.test(String(cite || '')) ? 'not run' : 'run') };
}

const ACT_ID = /\b[A-Z]{1,4}\d{1,6}\b/g;
// narrative() output ({ title, sections: [{ label, lines: [{ text, cite }] }] }) → a draft record.
// ranAt: { [module]: ISO } from the findings collector; a module missing there cites ranAt null.
export function narrativeRecord(nar: NarrativeView, { cid, rev, now = new Date().toISOString(), ranAt = {} }: NarrativeRecordMeta = {}): NarrativeRecord {
  const findings: NarrativeFinding[] = [];
  for (const s of nar.sections) for (const l of s.lines) {
    const c = citation(l.cite, null, l.status ?? null);
    findings.push({ id: 'f' + (findings.length + 1), section: s.label, text: l.text, citation: { ...c, ranAt: ranAt[c.module] ?? null }, activityIds: [...new Set(l.text.match(ACT_ID) || [])] });
  }
  return { id: 'current', schema: NARRATIVE_SCHEMA, cid, rev, title: nar.title, status: 'draft', sections: nar.sections.map(s => s.label), findings, createdAt: now, reviewedAt: null, reviewedBy: null, issuedAt: null, issuedBy: null };
}

// Record → narrative() shape for the screens and the HTML export.
export const toNarrative = (rec: NarrativeRecord): NarrativeView => ({
  title: rec.title,
  sections: rec.sections.map(label => ({ label, lines: rec.findings.filter(f => f.section === label).map(f => ({ text: f.text, cite: f.citation.label || f.citation.module + ' · ' + f.citation.rev, status: f.citation.status })) })),
});

// → error text, or null when the record is well formed.
export function checkNarrative(rec: Partial<NarrativeRecord> | null | undefined): string | null {
  if (!rec || rec.schema !== NARRATIVE_SCHEMA) return 'not a narrative.v1 record';
  if (!rec.status || !STATUSES.includes(rec.status)) return 'status must be draft, reviewed, issued or discarded';
  if (!rec.rev || !Array.isArray(rec.sections) || !Array.isArray(rec.findings)) return 'revision, sections and findings are required';
  for (const f of rec.findings) {
    if (!f.text) return `finding ${f.id} has no text`;
    if (!f.citation || !f.citation.module || !f.citation.rev) return `finding ${f.id} has no citation`;
    if (!rec.sections.includes(f.section)) return `finding ${f.id} names an unknown section`;
  }
  if (rec.status === 'issued' && !rec.issuedAt) return 'an issued narrative needs its issue time';
  return null;
}

// Store access for one version (cid), kept in the store's localStorage. read → the record or null; save validates,
// then upserts the single row. Once issued the row is locked: save, review, discard and remove all throw LOCKED.
export function narrativeStore(store: NarrativeStoreBackend, cid: string): NarrativeStoreApi {
  const api: NarrativeStoreApi = {
    read() { try { return store.loadRecords(cid, NARRATIVE_KIND).find(r => r.id === 'current') || null; } catch { return null; } },
    save(rec) {
      const cur = api.read();
      if (cur && cur.status === 'issued') throw new Error(LOCKED);
      const err = checkNarrative(rec);
      if (err) throw new Error('Narrative not saved: ' + err);
      return store.saveRecord(cid, NARRATIVE_KIND, { ...rec, id: 'current', cid });
    },
    // draft: the record to mark reviewed (the live draft); by: who; at: ISO time
    review(draft, { by = 'planner', at = new Date().toISOString() } = {}) { return api.save({ ...draft, status: 'reviewed', reviewedAt: at, reviewedBy: by }); },
    issue({ by = 'planner', at = new Date().toISOString() } = {}) {
      const cur = api.read();
      if (!cur || cur.status !== 'reviewed') throw new Error(cur && cur.status === 'issued' ? LOCKED : 'Mark the narrative reviewed before issue');
      return store.saveRecord(cid, NARRATIVE_KIND, { ...cur, status: 'issued', issuedAt: at, issuedBy: by });
    },
    discard(draft) { return api.save({ ...draft, status: 'discarded' }); },
    remove() { const cur = api.read(); if (cur && cur.status === 'issued') throw new Error(LOCKED); return cur ? store.deleteRecord(cid, NARRATIVE_KIND, 'current') : false; },
  };
  return api;
}

// Banners over the narrative → [{ kind: 'review' | 'issued' | 'stale', at?, by?, sources? }].
// review: a live draft; issued: the locked row; stale: a reviewed or issued row whose sources moved on — a module
// whose saved result ran after the review (ranAt from the collector) or a live draft whose text differs ('schedule').
export function narrativeBanners(
  rec: NarrativeRecord | null | undefined,
  { ranAt = {}, live = null }: { ranAt?: Record<string, string | null | undefined>; live?: NarrativeView | null } = {},
): NarrativeBanner[] {
  if (!rec || rec.status === 'draft') return [{ kind: 'review' }];
  if (rec.status === 'discarded') return [];
  const since = rec.reviewedAt || rec.issuedAt || '';
  const sources = Object.entries(ranAt).filter(([, at]) => Boolean(at && at > since)).map(([m]) => m);
  // the text and citations are compared, not the status: a module going stale is its own banner (ranAt)
  const plain = (secs: NarrativeViewSection[]): string => JSON.stringify(secs.map(s => ({ label: s.label, lines: s.lines.map(l => ({ text: l.text, cite: l.cite })) })));
  if (live && plain(toNarrative(rec).sections) !== plain(live.sections)) sources.push('schedule');
  const out: NarrativeBanner[] = rec.status === 'issued' ? [{ kind: 'issued', at: rec.issuedAt, by: rec.issuedBy }] : [];
  if (sources.length) out.push({ kind: 'stale', sources });
  return out;
}
