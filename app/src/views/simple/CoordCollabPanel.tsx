import React, { useEffect, useMemo, useRef, useState } from 'react';
import { commentStamp, targetOf, threads } from '../../workspace/logic/collab.ts';
import {
  buildMentionToken,
  clashTargetId,
  filterMentionCandidates,
  insertMention,
  memberHandle,
} from './simpleCollabStore.ts';
import type { CollabComment, CommentThread, CoordDecisionRecord } from './simpleCollabStore.ts';
import type { SimpleCollabController } from './useSimpleCollab.ts';
import './collab-simple.css';

export interface SavedByOtherBannerProps {
  collab: SimpleCollabController | null | undefined;
  onRefresh: () => void;
}

export function SavedByOtherBanner({ collab, onRefresh }: SavedByOtherBannerProps) {
  const info = collab?.savedByOtherInfo;
  if (!info || !collab) return null;
  return (
    <div className="sc-stale-banner" role="alert" data-testid="coord-saved-by-other">
      <div className="sc-stale-text">
        <strong>Master schedule changed</strong>
        <span>
          {info.by
            ? `${info.by} saved a new master revision at ${commentStamp(info.updatedAt)}. Refresh updates before saving.`
            : `Another collaborator saved the master schedule at ${commentStamp(info.updatedAt)}. Refresh updates before saving.`}
        </span>
      </div>
      <div className="pd-actions">
        <button
          type="button"
          className="smw-btn pri"
          data-testid="coord-refresh-master"
          onClick={() => {
            collab.dismissSavedByOther();
            onRefresh();
          }}
        >
          Refresh updates
        </button>
        <button type="button" className="smw-btn" onClick={() => collab.dismissSavedByOther()}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

export interface CoordCommentsPanelProps {
  collab: SimpleCollabController;
  open: boolean;
  onClose: () => void;
  target: string;
  onTargetChange: (target: string) => void;
  activities: Array<{ id: string; name?: string }>;
  clashes: Array<{ band: string; a: string; b: string }>;
}

function renderBodyWithMentions(body: string) {
  const parts = String(body || '').split(/(@[\w.+-]+(?:@[\w.-]+\.[a-z]{2,})?)/gi);
  return parts.map((part, idx) =>
    part.startsWith('@') ? (
      <mark key={idx} className="sc-mention-chip">{part}</mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function CoordCommentsPanel({
  collab,
  open,
  onClose,
  target,
  onTargetChange,
  activities,
  clashes,
}: CoordCommentsPanelProps) {
  const [body, setBody] = useState('');
  const [cursor, setCursor] = useState(0);
  const [replyTo, setReplyTo] = useState<CollabComment | null>(null);
  const [localErr, setLocalErr] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const kind: 'schedule' | 'activity' | 'thread' = target.startsWith('activity:')
    ? 'activity'
    : target.startsWith('thread:')
      ? 'thread'
      : 'schedule';

  useEffect(() => {
    if (!open) return;
    collab.setFocus(target);
    collab.loadComments(target);
  }, [open, target, collab.loadComments, collab.setFocus]);

  const rows = collab.commentsByTarget[target] || [];
  const grouped = useMemo(() => threads(rows) as CommentThread[], [rows]);

  const mentionPool = useMemo(() => {
    if (collab.members.length > 0) return collab.members;
    return collab.present.map((u) => ({
      id: u.userId,
      name: u.name,
      email: u.name.includes('@') ? u.name : u.name.toLowerCase().replace(/\s+/g, '.') + '@team.local',
      active: true,
    }));
  }, [collab.members, collab.present]);

  const activeMentionToken = useMemo(() => buildMentionToken(body, cursor), [body, cursor]);
  const mentionSuggestions = useMemo(
    () => (activeMentionToken ? filterMentionCandidates(mentionPool, activeMentionToken.query) : []),
    [activeMentionToken, mentionPool]
  );

  if (!open) return null;

  const pickKind = (nextKind: 'schedule' | 'activity' | 'thread') => {
    setReplyTo(null);
    if (nextKind === 'schedule') {
      onTargetChange('schedule');
    } else if (nextKind === 'activity') {
      const firstAct = activities[0]?.id;
      onTargetChange(firstAct ? targetOf('activity', firstAct) : 'schedule');
    } else {
      const firstClash = clashes[0];
      onTargetChange(firstClash ? clashTargetId(firstClash.band, firstClash.a, firstClash.b) : targetOf('thread', 'coordination'));
    }
  };

  const applyMention = (handle: string) => {
    const res = insertMention(body, cursor, handle);
    setBody(res.nextText);
    setCursor(res.nextCursor);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(res.nextCursor, res.nextCursor);
      }
    }, 0);
  };

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setLocalErr('');
    const res = await collab.postComment({
      target,
      body: trimmed,
      parentId: replyTo ? replyTo.id : null,
    });
    if (res.ok) {
      setBody('');
      setCursor(0);
      setReplyTo(null);
    } else if (res.error) {
      setLocalErr(res.error);
    }
  };

  const renderComment = (c: CollabComment, isReply: boolean) => (
    <div
      key={c.id}
      className={'sc-comment-card' + (isReply ? ' is-reply' : '')}
      data-testid={'coord-comment-' + c.id}
    >
      <div className="sc-comment-meta">
        <strong>{c.author}</strong>
        <span>{commentStamp(c.at)}</span>
        {c.mentions && c.mentions.length > 0 ? (
          <span className="sc-tag is-mention">@{c.mentions.length}</span>
        ) : null}
        {c.localOnly ? <span className="sc-tag">Local</span> : null}
      </div>
      <div className="sc-comment-body">{renderBodyWithMentions(c.body)}</div>
      <div className="sc-comment-actions">
        {!isReply ? (
          <button
            type="button"
            className="smw-btn sm"
            data-testid={'coord-comment-reply-' + c.id}
            onClick={() => setReplyTo(c)}
          >
            Reply
          </button>
        ) : null}
        <button
          type="button"
          className="smw-btn sm"
          data-testid={'coord-comment-del-' + c.id}
          onClick={() => collab.deleteComment(c.id, target)}
        >
          Delete
        </button>
      </div>
    </div>
  );

  return (
    <aside className="sc-comments-panel" data-testid="coord-comments-panel" aria-label="Coordination comments">
      <div className="sc-panel-head">
        <div>
          <h3>Discussion &amp; @mentions</h3>
          <span className="sc-sync-pill" data-testid="coord-comments-mode">
            {collab.hosted ? 'Synced team thread' : 'Local thread · saved in browser'}
          </span>
        </div>
        <button type="button" className="smw-btn sm" data-testid="coord-comments-close" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="sc-target-row">
        <label className="sc-field-label">
          Scope
          <select
            className="smw-input"
            data-testid="coord-comment-kind"
            value={kind}
            onChange={(e) => pickKind(e.target.value as 'schedule' | 'activity' | 'thread')}
          >
            <option value="schedule">Whole schedule</option>
            <option value="activity" disabled={activities.length === 0}>Activity</option>
            <option value="thread">Clash thread</option>
          </select>
        </label>

        {kind === 'activity' && activities.length > 0 ? (
          <label className="sc-field-label">
            Activity
            <select
              className="smw-input"
              data-testid="coord-comment-activity"
              value={target}
              onChange={(e) => {
                setReplyTo(null);
                onTargetChange(e.target.value);
              }}
            >
              {activities.map((a) => {
                const val = targetOf('activity', a.id);
                return (
                  <option key={val} value={val}>
                    {a.id}{a.name ? ' · ' + a.name : ''}
                  </option>
                );
              })}
            </select>
          </label>
        ) : null}

        {kind === 'thread' ? (
          <label className="sc-field-label">
            Clash / submission thread
            <select
              className="smw-input"
              data-testid="coord-comment-thread"
              value={target}
              onChange={(e) => {
                setReplyTo(null);
                onTargetChange(e.target.value);
              }}
            >
              <option value={targetOf('thread', 'coordination')}>General coordination</option>
              {clashes.map((c) => {
                const val = clashTargetId(c.band, c.a, c.b);
                return (
                  <option key={val} value={val}>
                    {`${c.band}: ${c.a} / ${c.b}`}
                  </option>
                );
              })}
              {!clashes.some((c) => clashTargetId(c.band, c.a, c.b) === target) &&
              target !== targetOf('thread', 'coordination') ? (
                <option value={target}>{target}</option>
              ) : null}
            </select>
          </label>
        ) : null}
      </div>

      {(localErr || collab.commentError) ? (
        <p className="sc-err" role="alert" data-testid="coord-comment-error">
          {localErr || collab.commentError}
        </p>
      ) : null}

      <div className="sc-thread-list" data-testid="coord-comment-list">
        {grouped.length === 0 ? (
          <p className="sc-empty" data-testid="coord-comment-empty">
            No comments on {target.replace(':', ' ')} yet. Tag a teammate with @name.
          </p>
        ) : (
          grouped.map((root) => (
            <div key={root.id} className="sc-thread-group">
              {renderComment(root, false)}
              {root.replies.map((rep) => renderComment(rep, true))}
            </div>
          ))
        )}
      </div>

      <form className="sc-comment-form" onSubmit={submit}>
        {replyTo ? (
          <div className="sc-reply-bar" data-testid="coord-reply-bar">
            <span>Replying to {replyTo.author}</span>
            <button type="button" className="smw-btn sm" onClick={() => setReplyTo(null)}>Cancel</button>
          </div>
        ) : null}

        {mentionSuggestions.length > 0 ? (
          <div className="sc-mention-picker" role="listbox" aria-label="Mention a teammate" data-testid="coord-mention-picker">
            {mentionSuggestions.map((m) => {
              const handle = memberHandle(m);
              return (
                <button
                  type="button"
                  key={String(m.id)}
                  className="smw-btn sm"
                  data-testid={'coord-mention-opt-' + handle}
                  onClick={() => applyMention(handle)}
                >
                  @{handle} {m.name ? `(${m.name})` : ''}
                </button>
              );
            })}
          </div>
        ) : mentionPool.length > 0 ? (
          <div className="sc-mention-quick">
            <span>Mention:</span>
            {mentionPool.slice(0, 4).map((m) => {
              const handle = memberHandle(m);
              return (
                <button
                  type="button"
                  key={String(m.id)}
                  className="smw-btn sm"
                  onClick={() => applyMention(handle)}
                >
                  @{handle}
                </button>
              );
            })}
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="sc-comment-input"
          rows={2}
          maxLength={4000}
          placeholder="Add a comment or @mention a teammate..."
          aria-label="Coordination comment"
          data-testid="coord-comment-input"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setCursor(e.target.selectionStart || e.target.value.length);
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart || 0)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="pd-actions">
          <button
            type="submit"
            className="smw-btn pri"
            disabled={!body.trim() || collab.commentBusy}
            data-testid="coord-comment-post"
          >
            {replyTo ? 'Post reply' : 'Post comment'}
          </button>
        </div>
      </form>
    </aside>
  );
}

export interface CoordDecisionsPanelProps {
  decisions: CoordDecisionRecord[];
  hosted: boolean;
  onRemove: (id: string) => void;
  onExport: (record: CoordDecisionRecord) => void;
}

export function CoordDecisionsPanel({ decisions, hosted, onRemove, onExport }: CoordDecisionsPanelProps) {
  return (
    <section className="sc-decisions-panel" data-testid="coord-decisions-panel">
      <div className="sc-panel-head">
        <h3>Saved decision records ({decisions.length})</h3>
        <span className="sc-sync-pill">
          {hosted ? 'Synced to org records' : 'Persisted in browser storage'}
        </span>
      </div>
      {decisions.length === 0 ? (
        <p className="sc-empty" data-testid="coord-decisions-empty">
          No recorded decisions yet. Record a decision or save a scenario to keep it across reloads.
        </p>
      ) : (
        <div className="sc-decisions-list">
          {decisions.map((d) => (
            <article key={d.id} className="sc-decision-card" data-testid="coord-decision-item">
              <div className="sc-decision-main">
                <div className="sc-decision-head">
                  <strong>{d.hold ? 'Protected dates' : 'Flexible dates'} · {d.ends[2]}</strong>
                  <span className="sc-item-time">{commentStamp(d.savedAt)} · {d.savedBy}</span>
                </div>
                <div className="sc-decision-metrics">
                  <span>Master {d.ends[0]} → Proposed {d.ends[2]}</span>
                  <span>Overlaps {d.beforeCount} → {d.afterCount}</span>
                  <span>Links +{d.linksCount}</span>
                  <span>Changes {d.changesCount}</span>
                  {d.scenarioId ? <span className="sc-tag is-ack">Saved F80</span> : null}
                </div>
                {d.note ? <p className="sc-decision-note">{d.note}</p> : null}
              </div>
              <div className="pd-actions">
                <button type="button" className="smw-btn sm" onClick={() => onExport(d)}>
                  Export JSON
                </button>
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid={'coord-decision-remove-' + d.id}
                  onClick={() => onRemove(d.id)}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
