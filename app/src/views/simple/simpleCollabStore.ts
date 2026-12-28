import { OPEN } from '../../alerts/store.js';
import { current, nextStep } from '../../analysis/review/workflow.js';
import { targetOf } from '../../workspace/logic/collab.js';

import type { WatchdogLogEntry } from './triggerTypes.ts';

export interface PresenceMember {
  userId: string | number;
  name: string;
  focus: string | null;
}

export interface OrgMember {
  id: string | number;
  email: string;
  name?: string;
  role?: string;
  active?: boolean;
}

export interface CollabComment {
  id: number;
  project: string;
  target: string;
  parentId: number | null;
  author: string;
  userId?: string | number;
  body: string;
  mentions: Array<string | number>;
  at: string;
  localOnly?: boolean;
}

export interface CommentThread extends CollabComment {
  replies: CollabComment[];
}

export interface FeedItem {
  kind: 'comment' | 'audit';
  at: string;
  who: string;
  text: string;
  target?: string;
  mentionsYou?: boolean;
  id: number;
}

export interface SavedByOtherInfo {
  updatedAt: string;
  updatedBy?: string | number | null;
  by?: string;
  recordId?: string;
}

export type AckStatus = 'reviewed' | 'approved';

export interface InboxAckRecord {
  id: string;
  status: AckStatus;
  at: string;
  by?: string;
}

export type InboxItemKind =
  | 'Mention'
  | 'Issue'
  | 'Review'
  | 'Skedy'
  | 'Schedule check'
  | 'Watchdog'
  | 'Comment'
  | 'Activity';

export interface InboxItem {
  id: string;
  kind: InboxItemKind;
  title: string;
  detail: string;
  to: string;
  props?: Record<string, unknown>;
  target?: string;
  mentionsYou?: boolean;
  approvable?: boolean;
  proposalId?: string;
  proposalPlan?: unknown;
  at?: string;
  who?: string;
  source: 'local' | 'feed';
}

export interface CoordDecisionChange {
  id: string;
  name?: string;
  source?: string;
  contractor?: string;
  from?: number;
  days?: number;
}

export interface CoordDecisionLink {
  pred: string;
  succ: string;
}

export interface CoordDecisionConflict {
  band: string;
  a: string;
  b: string;
  start: number;
  end: number;
}

export interface CoordDecisionRecord {
  id: string;
  projectKey: string;
  projectName: string;
  savedAt: string;
  savedBy: string;
  start: string;
  hold: boolean;
  ends: [string, string, string];
  beforeCount: number;
  afterCount: number;
  linksCount: number;
  changesCount: number;
  exceptionsCount: number;
  scenarioId?: string;
  summary: string;
  note?: string;
  changes: CoordDecisionChange[];
  links: CoordDecisionLink[];
  conflicts: CoordDecisionConflict[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

const ACK_PREFIX = 'solv.simpleInboxAck.v1:';
const DEC_PREFIX = 'solv.coordDecisions.v1:';
const COM_PREFIX = 'solv.coordLocalComments.v1:';
const MAX_DECISIONS = 25;
const MAX_LOCAL_COMMENTS = 200;

export function safeRecordSlug(scope: string): string {
  const cleaned = String(scope || 'schedule')
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'schedule';
}

export function inboxRecordId(scope: string): string {
  return 'simple.inbox.' + safeRecordSlug(scope);
}

export function decisionsRecordId(scope: string): string {
  return 'simple.coord.' + safeRecordSlug(scope);
}

export function clashTargetId(band: string, a: string, b: string): string {
  return targetOf('thread', `clash-${band}-${a}-${b}`);
}

export function defaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function readJson<T>(storage: StorageLike | null, key: string, fallback: T): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(storage: StorageLike | null, key: string, value: unknown): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalAcks(scope: string, storage: StorageLike | null = defaultStorage()): Record<string, InboxAckRecord> {
  const parsed = readJson<Record<string, InboxAckRecord>>(storage, ACK_PREFIX + safeRecordSlug(scope), {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: Record<string, InboxAckRecord> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (v && typeof v === 'object' && typeof v.id === 'string' && (v.status === 'reviewed' || v.status === 'approved')) {
      out[k] = { id: v.id, status: v.status, at: String(v.at || ''), by: v.by ? String(v.by) : undefined };
    }
  }
  return out;
}

export function saveLocalAcks(
  scope: string,
  acks: Record<string, InboxAckRecord>,
  storage: StorageLike | null = defaultStorage()
): boolean {
  return writeJson(storage, ACK_PREFIX + safeRecordSlug(scope), acks);
}

export function mergeAcks(
  local: Record<string, InboxAckRecord>,
  remote: Record<string, InboxAckRecord> | null | undefined
): Record<string, InboxAckRecord> {
  const out: Record<string, InboxAckRecord> = { ...local };
  if (!remote || typeof remote !== 'object') return out;
  for (const [k, rv] of Object.entries(remote)) {
    if (!rv || typeof rv !== 'object' || typeof rv.id !== 'string') continue;
    const lv = out[k];
    if (!lv || String(rv.at || '') >= String(lv.at || '')) {
      out[k] = rv;
    }
  }
  return out;
}

export function loadLocalDecisions(scope: string, storage: StorageLike | null = defaultStorage()): CoordDecisionRecord[] {
  const parsed = readJson<CoordDecisionRecord[]>(storage, DEC_PREFIX + safeRecordSlug(scope), []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((d) => d && typeof d === 'object' && typeof d.id === 'string').slice(0, MAX_DECISIONS);
}

export function saveLocalDecisions(
  scope: string,
  decisions: CoordDecisionRecord[],
  storage: StorageLike | null = defaultStorage()
): boolean {
  return writeJson(storage, DEC_PREFIX + safeRecordSlug(scope), decisions.slice(0, MAX_DECISIONS));
}

export function mergeDecisions(
  local: CoordDecisionRecord[],
  remote: CoordDecisionRecord[] | null | undefined
): CoordDecisionRecord[] {
  const byId = new Map<string, CoordDecisionRecord>();
  for (const item of [...(Array.isArray(remote) ? remote : []), ...local]) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = byId.get(item.id);
    if (!prev || String(item.savedAt || '') >= String(prev.savedAt || '')) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()]
    .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')))
    .slice(0, MAX_DECISIONS);
}

export function loadLocalComments(scope: string, storage: StorageLike | null = defaultStorage()): CollabComment[] {
  const parsed = readJson<CollabComment[]>(storage, COM_PREFIX + safeRecordSlug(scope), []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((c) => c && typeof c === 'object' && typeof c.id === 'number' && typeof c.target === 'string');
}

export function saveLocalComments(
  scope: string,
  comments: CollabComment[],
  storage: StorageLike | null = defaultStorage()
): boolean {
  return writeJson(storage, COM_PREFIX + safeRecordSlug(scope), comments.slice(-MAX_LOCAL_COMMENTS));
}

export function extractMentionHandles(text: string): string[] {
  const handles = new Set<string>();
  for (const m of String(text || '').matchAll(/@([\w.+-]+(?:@[\w.-]+\.[a-z]{2,})?)/gi)) {
    const clean = m[1].toLowerCase().replace(/[.]+$/, '');
    if (clean) handles.add(clean);
  }
  return [...handles];
}

export function memberHandle(member: OrgMember): string {
  const email = String(member.email || '').trim();
  if (email.includes('@')) return email.split('@')[0];
  return String(member.name || member.id || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.');
}

export function filterMentionCandidates(members: OrgMember[], query: string): OrgMember[] {
  const q = String(query || '').trim().toLowerCase();
  return members
    .filter((m) => m && m.active !== false)
    .filter((m) => {
      if (!q) return true;
      const h = memberHandle(m).toLowerCase();
      const e = String(m.email || '').toLowerCase();
      const n = String(m.name || '').toLowerCase();
      return h.includes(q) || e.includes(q) || n.includes(q);
    })
    .slice(0, 6);
}

export function buildMentionToken(text: string, cursorPos: number): { start: number; query: string } | null {
  const safePos = Math.max(0, Math.min(cursorPos, text.length));
  const slice = text.slice(0, safePos);
  const m = /(?:^|[\s(])@([\w.+-]*)$/.exec(slice);
  if (!m) return null;
  const start = safePos - m[1].length - 1;
  return { start, query: m[1] };
}

export function insertMention(text: string, cursorPos: number, handle: string): { nextText: string; nextCursor: number } {
  const tok = buildMentionToken(text, cursorPos);
  const cleanHandle = handle.replace(/^@+/, '');
  if (!tok) {
    const sep = text.length > 0 && !/\s$/.test(text) ? ' ' : '';
    const nextText = text + sep + '@' + cleanHandle + ' ';
    return { nextText, nextCursor: nextText.length };
  }
  const before = text.slice(0, tok.start);
  const after = text.slice(cursorPos);
  const insertion = '@' + cleanHandle + ' ';
  return { nextText: before + insertion + after, nextCursor: before.length + insertion.length };
}

export interface BuildInboxInput {
  project: Record<string, any> | null | undefined;
  health: Array<Record<string, any>> | null | undefined;
  msgs: Array<Record<string, any>> | null | undefined;
  feed?: FeedItem[] | null;
  watchdogs?: WatchdogLogEntry[] | null;
}

export function buildInboxItems({ project, health, msgs, feed = [], watchdogs = [] }: BuildInboxInput): InboxItem[] {
  const rows: InboxItem[] = [];
  const seenIds = new Set<string>();
  const push = (item: InboxItem) => {
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    rows.push(item);
  };

  for (const f of Array.isArray(feed) ? feed : []) {
    if (!f || f.kind !== 'comment' || !f.mentionsYou) continue;
    const tgt = f.target || 'schedule';
    push({
      id: 'feed:comment:' + f.id,
      kind: 'Mention',
      title: `${f.who || 'Teammate'} mentioned you`,
      detail: f.text,
      to: 'coord',
      target: tgt,
      mentionsYou: true,
      at: f.at,
      who: f.who,
      source: 'feed',
    });
  }

  const alerts = project?.ext?.F76?.alerts;
  for (const a of Array.isArray(alerts) ? alerts : []) {
    if (a && OPEN.includes(a.status)) {
      push({
        id: 'alert:' + a.id,
        kind: 'Issue',
        title: String(a.title || a.id),
        detail: String(a.status || ''),
        to: 'F76',
        props: { tab: 'alerts', alert: a.id },
        source: 'local',
      });
    }
  }

  const docs = project?.ext?.F200?.items;
  for (const d of Array.isArray(docs) ? docs : []) {
    if (!d || !Array.isArray(d.cycles) || !Array.isArray(current(d)?.steps)) continue;
    const step = nextStep(current(d));
    if (step) {
      push({
        id: 'doc:' + d.id,
        kind: 'Review',
        title: String(d.title || d.docNo || d.id),
        detail: [step.label, d.due].filter(Boolean).join(' · '),
        to: 'F200',
        props: { tab: 'register', id: d.id },
        approvable: true,
        source: 'local',
      });
    }
  }

  for (const m of Array.isArray(msgs) ? msgs : []) {
    if (m && m.proposal?.applyPlan && m.status === 'pending') {
      push({
        id: 'proposal:' + m.id,
        kind: 'Skedy',
        title: String(m.title || 'Pending proposal'),
        detail: String(m.text || ''),
        to: 'chat',
        approvable: true,
        proposalId: String(m.id),
        proposalPlan: m.proposal.applyPlan,
        source: 'local',
      });
    }
  }

  for (const w of Array.isArray(watchdogs) ? watchdogs : []) {
    if (!w || !w.id) continue;
    push({
      id: 'watchdog:' + w.id,
      kind: 'Watchdog',
      title: `${w.bpLabel || w.bpId} · ${w.triggerLabel || w.triggerKind}`,
      detail: [w.summary, w.detail].filter(Boolean).join(' — '),
      to: 'workflows',
      at: w.at,
      source: 'local',
    });
  }

  for (const h of Array.isArray(health) ? health : []) {
    if (h && (h.status === 'fail' || h.status === 'warn')) {
      push({
        id: 'check:' + h.id,
        kind: 'Schedule check',
        title: String(h.title || h.id),
        detail: String(h.text || h.message || ''),
        to: 'checks',
        source: 'local',
      });
    }
  }

  for (const f of Array.isArray(feed) ? feed : []) {
    if (!f) continue;
    if (f.kind === 'comment' && !f.mentionsYou) {
      push({
        id: 'feed:comment:' + f.id,
        kind: 'Comment',
        title: `${f.who || 'Teammate'} · ${(f.target || 'schedule').replace(':', ' ')}`,
        detail: f.text,
        to: 'coord',
        target: f.target || 'schedule',
        at: f.at,
        who: f.who,
        source: 'feed',
      });
    } else if (f.kind === 'audit') {
      push({
        id: 'feed:audit:' + f.id,
        kind: 'Activity',
        title: f.who || 'Team activity',
        detail: f.text,
        to: 'work',
        at: f.at,
        who: f.who,
        source: 'feed',
      });
    }
  }

  return rows;
}

export function inboxStats(items: InboxItem[], acks: Record<string, InboxAckRecord>) {
  const open = items.filter((item) => !acks[item.id]);
  const reviewed = items.filter((item) => !!acks[item.id]);
  const mentions = open.filter((item) => !!item.mentionsYou);
  const approvals = open.filter((item) => !!item.approvable);
  const alertsAndChecks = open.filter(
    (item) => item.kind === 'Issue' || item.kind === 'Schedule check' || item.kind === 'Watchdog'
  );
  return {
    total: items.length,
    openCount: open.length,
    reviewedCount: reviewed.length,
    mentionCount: mentions.length,
    approvalCount: approvals.length,
    alertCount: alertsAndChecks.length,
    open,
    reviewed,
  };
}
