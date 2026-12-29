import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collabClient,
  liveChannel,
  orgRequest,
  savedByOther,
  scheduleKey,
} from '../../workspace/logic/collab.js';
import { auditOrg, auditUser } from '../../projects/auditLog.ts';
import { isDemoSandbox } from '../../projects/account.ts';
import {
  decisionsRecordId,
  extractMentionHandles,
  inboxRecordId,
  loadLocalAcks,
  loadLocalComments,
  loadLocalDecisions,
  mergeAcks,
  mergeDecisions,
  saveLocalAcks,
  saveLocalComments,
  saveLocalDecisions,
} from './simpleCollabStore.ts';
import type {
  AckStatus,
  CollabComment,
  CoordDecisionRecord,
  FeedItem,
  InboxAckRecord,
  OrgMember,
  PresenceMember,
  SavedByOtherInfo,
} from './simpleCollabStore.ts';

export interface SimpleCollabController {
  hosted: boolean;
  org: string | number | null;
  schedule: string;
  projectScope: string;
  meName: string;
  meUserId: string | number | null;
  channelMode: 'push' | 'poll' | 'local';
  present: PresenceMember[];
  members: OrgMember[];
  feed: FeedItem[];
  savedByOtherInfo: SavedByOtherInfo | null;
  acks: Record<string, InboxAckRecord>;
  decisions: CoordDecisionRecord[];
  commentsByTarget: Record<string, CollabComment[]>;
  commentError: string;
  commentBusy: boolean;
  setFocus: (focus: string | null) => void;
  dismissSavedByOther: () => void;
  acknowledgeItem: (id: string, status?: AckStatus) => Promise<void>;
  reopenItem: (id: string) => Promise<void>;
  saveDecision: (record: CoordDecisionRecord) => Promise<void>;
  removeDecision: (id: string) => Promise<void>;
  loadComments: (target: string) => Promise<CollabComment[]>;
  postComment: (input: { target: string; body: string; parentId?: number | null }) => Promise<{ ok: boolean; error?: string }>;
  deleteComment: (id: number, target: string) => Promise<{ ok: boolean; error?: string }>;
  refreshFeed: () => Promise<void>;
}

export interface UseSimpleCollabOptions {
  app: any;
  orgOverride?: string | number | null;
  fetchImpl?: typeof fetch;
  EventSourceImpl?: typeof EventSource;
  pollMs?: number;
}

function activeVersionIds(app: any): string[] {
  const active = app && typeof app.projActive === 'function' ? app.projActive() : null;
  const ids: string[] = [];
  if (active?.cutoff?.id != null) ids.push(String(active.cutoff.id));
  if (active?.project?.cutoffId != null) ids.push(String(active.project.cutoffId));
  if (active?.project?.id != null) ids.push(String(active.project.id));
  return [...new Set(ids)];
}

export function useSimpleCollab({
  app,
  orgOverride,
  fetchImpl,
  EventSourceImpl,
  pollMs = 20000,
}: UseSimpleCollabOptions): SimpleCollabController {
  const sessRev = app?.state?.agent?.sessRev ?? 0;
  const projRev = app?.state?.projRev ?? 0;
  const rawOrg = useMemo(
    () => (orgOverride !== undefined ? orgOverride : auditOrg()),
    [orgOverride, sessRev, projRev]
  );
  const org = rawOrg != null && rawOrg !== '' && (!isDemoSandbox() || orgOverride !== undefined) ? rawOrg : null;
  const hosted = org != null;
  const schedule = scheduleKey(app);
  const active = app && typeof app.projActive === 'function' ? app.projActive() : null;
  const versionIds = activeVersionIds(app);
  const primaryVersionId = versionIds[0] || '';
  const projectScope = String(
    (active && active.project && (active.project.code || active.project.id)) ||
    (app && app.project && app.project.name) ||
    schedule
  );
  const meName = auditUser();

  const request = useMemo(() => orgRequest(fetchImpl || globalThis.fetch), [fetchImpl]);
  const client = useMemo(() => (hosted ? collabClient(request, org) : null), [hosted, request, org]);

  const [channelMode, setChannelMode] = useState<'push' | 'poll' | 'local'>(hosted ? 'poll' : 'local');
  const [present, setPresent] = useState<PresenceMember[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [savedByOtherInfo, setSavedByOtherInfo] = useState<SavedByOtherInfo | null>(null);
  const [meUserId, setMeUserId] = useState<string | number | null>(null);
  const [acks, setAcks] = useState<Record<string, InboxAckRecord>>(() => loadLocalAcks(projectScope));
  const [decisions, setDecisions] = useState<CoordDecisionRecord[]>(() => loadLocalDecisions(projectScope));
  const [commentsByTarget, setCommentsByTarget] = useState<Record<string, CollabComment[]>>({});
  const [commentError, setCommentError] = useState<string>('');
  const [commentBusy, setCommentBusy] = useState<boolean>(false);

  const focusRef = useRef<string | null>('schedule');
  const meUserIdRef = useRef<string | number | null>(null);
  const watchedTargetsRef = useRef<Set<string>>(new Set());
  const versionIdsRef = useRef<string[]>(versionIds);
  versionIdsRef.current = versionIds;

  useEffect(() => {
    setAcks(loadLocalAcks(projectScope));
    setDecisions(loadLocalDecisions(projectScope));
    setSavedByOtherInfo(null);
    setCommentError('');
    if (!hosted) {
      const localRows = loadLocalComments(projectScope);
      const grouped: Record<string, CollabComment[]> = {};
      for (const row of localRows) {
        if (!grouped[row.target]) grouped[row.target] = [];
        grouped[row.target].push(row);
      }
      setCommentsByTarget(grouped);
      setPresent([]);
      setMembers([]);
      setFeed([]);
      setChannelMode('local');
    } else {
      setCommentsByTarget({});
    }
  }, [projectScope, hosted]);

  const readSetting = useCallback(async (recordId: string): Promise<any> => {
    if (!hosted || org == null) return null;
    const r = await request('GET', `/api/orgs/${encodeURIComponent(String(org))}/records/setting/${encodeURIComponent(recordId)}?optional=1`);
    if (r.status === 200 && r.body && !r.body.missing && r.body.data != null) {
      return typeof r.body.data === 'string' ? JSON.parse(r.body.data) : r.body.data;
    }
    return null;
  }, [hosted, org, request]);

  const writeSetting = useCallback(async (recordId: string, data: unknown): Promise<boolean> => {
    if (!hosted || org == null) return false;
    const r = await request('PUT', `/api/orgs/${encodeURIComponent(String(org))}/records/setting/${encodeURIComponent(recordId)}`, {
      project: schedule,
      data,
    });
    return r.status === 200;
  }, [hosted, org, request, schedule]);

  const refreshFeed = useCallback(async () => {
    if (!hosted || org == null) return;
    const qs = new URLSearchParams({ project: schedule, limit: '80' });
    const r = await request('GET', `/api/orgs/${encodeURIComponent(String(org))}/feed?${qs.toString()}`);
    if (r.status === 200 && r.body && Array.isArray(r.body.items)) {
      setFeed(r.body.items as FeedItem[]);
    }
  }, [hosted, org, request, schedule]);

  const loadComments = useCallback(async (target: string): Promise<CollabComment[]> => {
    watchedTargetsRef.current.add(target);
    if (!hosted || !client) {
      const rows = loadLocalComments(projectScope).filter((c) => c.target === target);
      setCommentsByTarget((prev) => ({ ...prev, [target]: rows }));
      setCommentError('');
      return rows;
    }
    const r = await client.comments(schedule, target);
    if (r.ok && Array.isArray(r.rows)) {
      const rows = r.rows as CollabComment[];
      setCommentsByTarget((prev) => ({ ...prev, [target]: rows }));
      setCommentError('');
      return rows;
    }
    setCommentError(String(r.error || 'Could not load comments.'));
    return [];
  }, [hosted, client, projectScope, schedule]);

  useEffect(() => {
    if (!hosted || !client || org == null) return undefined;
    let cancelled = false;
    let initialVersionStamp: string | null = null;

    const loadRemoteState = async () => {
      const [remoteInbox, remoteCoord, membersResp] = await Promise.all([
        readSetting(inboxRecordId(projectScope)).catch(() => null),
        readSetting(decisionsRecordId(projectScope)).catch(() => null),
        request('GET', `/api/orgs/${encodeURIComponent(String(org))}/members`),
      ]);
      if (cancelled) return;
      if (remoteInbox && remoteInbox.acks) {
        setAcks((prev) => {
          const merged = mergeAcks(prev, remoteInbox.acks);
          saveLocalAcks(projectScope, merged);
          return merged;
        });
      }
      if (remoteCoord && Array.isArray(remoteCoord.decisions)) {
        setDecisions((prev) => {
          const merged = mergeDecisions(prev, remoteCoord.decisions);
          saveLocalDecisions(projectScope, merged);
          return merged;
        });
      }
      if (membersResp.status === 200 && membersResp.body && Array.isArray(membersResp.body.members)) {
        setMembers(membersResp.body.members as OrgMember[]);
      }
    };
    loadRemoteState();

    const poll = async () => {
      if (cancelled) return;
      const b = await client.beat(schedule, focusRef.current);
      if (cancelled) return;
      if (b.ok && Array.isArray(b.present)) setPresent(b.present as PresenceMember[]);
      await refreshFeed();
      if (cancelled) return;
      for (const t of watchedTargetsRef.current) {
        await loadComments(t);
        if (cancelled) return;
      }
      if (primaryVersionId) {
        const rev = await client.revision('version', primaryVersionId);
        if (cancelled || !rev.ok || !rev.updatedAt) return;
        if (initialVersionStamp == null) {
          initialVersionStamp = String(rev.updatedAt);
        } else if (String(rev.updatedAt) !== initialVersionStamp && rev.updatedBy !== meUserIdRef.current) {
          initialVersionStamp = String(rev.updatedAt);
          setSavedByOtherInfo({
            updatedAt: String(rev.updatedAt),
            updatedBy: rev.updatedBy,
            recordId: primaryVersionId,
          });
        }
      }
    };

    const ch = liveChannel({
      url: client.streamUrl(schedule),
      poll,
      pollMs,
      EventSourceImpl: EventSourceImpl || globalThis.EventSource,
      onMode: ((mode: 'push' | 'poll') => {
        if (!cancelled) setChannelMode(mode);
      }) as () => void,
      on: (type: string, data: any) => {
        if (cancelled) return;
        if (type === 'hello' && data && data.userId != null) {
          meUserIdRef.current = data.userId;
          setMeUserId(data.userId);
        } else if (type === 'presence' && data && Array.isArray(data.present)) {
          setPresent(data.present as PresenceMember[]);
        } else if (type === 'comment') {
          refreshFeed();
          const tgt = data && data.target ? String(data.target) : null;
          if (tgt && watchedTargetsRef.current.has(tgt)) {
            loadComments(tgt);
          } else {
            for (const t of watchedTargetsRef.current) loadComments(t);
          }
        } else if (type === 'audit') {
          refreshFeed();
        } else if (type === 'record' && data) {
          const matchesVersion =
            versionIdsRef.current.some((vid) => savedByOther(data, vid, meUserIdRef.current)) ||
            (data.kind === 'version' && !data.deleted && data.project === schedule && data.updatedBy !== meUserIdRef.current);
          if (matchesVersion) {
            initialVersionStamp = String(data.updatedAt || '');
            setSavedByOtherInfo({
              updatedAt: String(data.updatedAt || new Date().toISOString()),
              updatedBy: data.updatedBy,
              by: data.by ? String(data.by) : undefined,
              recordId: data.id != null ? String(data.id) : undefined,
            });
          } else if (data.kind === 'setting' && data.id === inboxRecordId(projectScope)) {
            readSetting(inboxRecordId(projectScope)).then((remoteInbox) => {
              if (!cancelled && remoteInbox && remoteInbox.acks) {
                setAcks((prev) => {
                  const merged = mergeAcks(prev, remoteInbox.acks);
                  saveLocalAcks(projectScope, merged);
                  return merged;
                });
              }
            }).catch(() => {});
          } else if (data.kind === 'setting' && data.id === decisionsRecordId(projectScope)) {
            readSetting(decisionsRecordId(projectScope)).then((remoteCoord) => {
              if (!cancelled && remoteCoord && Array.isArray(remoteCoord.decisions)) {
                setDecisions((prev) => {
                  const merged = mergeDecisions(prev, remoteCoord.decisions);
                  saveLocalDecisions(projectScope, merged);
                  return merged;
                });
              }
            }).catch(() => {});
          }
        }
      },
    });

    return () => {
      cancelled = true;
      ch.close();
    };
  }, [hosted, client, org, schedule, projectScope, primaryVersionId, pollMs, EventSourceImpl, request, readSetting, refreshFeed, loadComments]);

  const setFocus = useCallback((focus: string | null) => {
    const next = focus || 'schedule';
    if (focusRef.current === next) return;
    focusRef.current = next;
    if (hosted && client) {
      client.beat(schedule, next).then((b: any) => {
        if (b && b.ok && Array.isArray(b.present)) setPresent(b.present as PresenceMember[]);
      }).catch(() => {});
    }
  }, [hosted, client, schedule]);

  const dismissSavedByOther = useCallback(() => {
    setSavedByOtherInfo(null);
  }, []);

  const acknowledgeItem = useCallback(async (id: string, status: AckStatus = 'reviewed') => {
    const entry: InboxAckRecord = {
      id,
      status,
      at: new Date().toISOString(),
      by: meName,
    };
    let nextAcks: Record<string, InboxAckRecord> = {};
    setAcks((prev) => {
      nextAcks = { ...prev, [id]: entry };
      saveLocalAcks(projectScope, nextAcks);
      return nextAcks;
    });
    if (hosted) {
      await writeSetting(inboxRecordId(projectScope), { acks: nextAcks, updatedAt: entry.at });
    }
  }, [hosted, meName, projectScope, writeSetting]);

  const reopenItem = useCallback(async (id: string) => {
    let nextAcks: Record<string, InboxAckRecord> = {};
    setAcks((prev) => {
      nextAcks = { ...prev };
      delete nextAcks[id];
      saveLocalAcks(projectScope, nextAcks);
      return nextAcks;
    });
    if (hosted) {
      await writeSetting(inboxRecordId(projectScope), { acks: nextAcks, updatedAt: new Date().toISOString() });
    }
  }, [hosted, projectScope, writeSetting]);

  const saveDecision = useCallback(async (record: CoordDecisionRecord) => {
    let nextList: CoordDecisionRecord[] = [];
    setDecisions((prev) => {
      nextList = mergeDecisions([record, ...prev], []);
      saveLocalDecisions(projectScope, nextList);
      return nextList;
    });
    if (hosted) {
      await writeSetting(decisionsRecordId(projectScope), { decisions: nextList, updatedAt: record.savedAt });
    }
  }, [hosted, projectScope, writeSetting]);

  const removeDecision = useCallback(async (id: string) => {
    let nextList: CoordDecisionRecord[] = [];
    setDecisions((prev) => {
      nextList = prev.filter((d) => d.id !== id);
      saveLocalDecisions(projectScope, nextList);
      return nextList;
    });
    if (hosted) {
      await writeSetting(decisionsRecordId(projectScope), { decisions: nextList, updatedAt: new Date().toISOString() });
    }
  }, [hosted, projectScope, writeSetting]);

  const postComment = useCallback(async ({ target, body, parentId }: { target: string; body: string; parentId?: number | null }) => {
    const clean = String(body || '').trim();
    if (!clean) return { ok: false, error: 'Write a comment first.' };
    watchedTargetsRef.current.add(target);
    setCommentBusy(true);
    try {
      if (!hosted || !client) {
        const all = loadLocalComments(projectScope);
        const nextId = all.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        const created: CollabComment = {
          id: nextId,
          project: schedule,
          target,
          parentId: parentId == null ? null : parentId,
          author: meName,
          body: clean,
          mentions: extractMentionHandles(clean),
          at: new Date().toISOString(),
          localOnly: true,
        };
        const updated = [...all, created];
        saveLocalComments(projectScope, updated);
        setCommentsByTarget((prev) => ({
          ...prev,
          [target]: updated.filter((c) => c.target === target),
        }));
        setCommentError('');
        return { ok: true };
      }
      const r = await client.post({
        project: schedule,
        target,
        body: clean,
        parentId: parentId == null ? undefined : parentId,
      });
      if (!r.ok) {
        const msg = String(r.error || 'Could not post comment.');
        setCommentError(msg);
        return { ok: false, error: msg };
      }
      setCommentError('');
      await loadComments(target);
      await refreshFeed();
      return { ok: true };
    } finally {
      setCommentBusy(false);
    }
  }, [hosted, client, projectScope, schedule, meName, loadComments, refreshFeed]);

  const deleteComment = useCallback(async (id: number, target: string) => {
    if (!hosted || !client) {
      const updated = loadLocalComments(projectScope).filter((c) => c.id !== id && c.parentId !== id);
      saveLocalComments(projectScope, updated);
      setCommentsByTarget((prev) => ({
        ...prev,
        [target]: updated.filter((c) => c.target === target),
      }));
      return { ok: true };
    }
    const r = await client.removeComment(id);
    if (!r.ok) {
      const msg = String(r.error || 'Could not delete comment.');
      setCommentError(msg);
      return { ok: false, error: msg };
    }
    setCommentError('');
    await loadComments(target);
    await refreshFeed();
    return { ok: true };
  }, [hosted, client, projectScope, loadComments, refreshFeed]);

  return {
    hosted,
    org,
    schedule,
    projectScope,
    meName,
    meUserId,
    channelMode,
    present,
    members,
    feed,
    savedByOtherInfo,
    acks,
    decisions,
    commentsByTarget,
    commentError,
    commentBusy,
    setFocus,
    dismissSavedByOther,
    acknowledgeItem,
    reopenItem,
    saveDecision,
    removeDecision,
    loadComments,
    postComment,
    deleteComment,
    refreshFeed,
  };
}
