import React, { useMemo, useState } from 'react';
import { commentStamp } from '../../workspace/logic/collab.js';
import { buildInboxItems, inboxStats } from './simpleCollabStore.ts';
import type { InboxItem } from './simpleCollabStore.ts';
import type { WatchdogLogEntry } from './triggerTypes.ts';
import type { SimpleCollabController } from './useSimpleCollab.ts';
import CollabPresenceBar from './CollabPresenceBar.tsx';
import './collab-simple.css';

export interface CollabInboxProps {
  project: Record<string, any> | null | undefined;
  health: Array<Record<string, any>>;
  msgs: Array<Record<string, any>>;
  watchdogs?: WatchdogLogEntry[];
  collab: SimpleCollabController;
  onBack: () => void;
  onReviewItem: (item: InboxItem) => void;
  onApproveProposal?: (msgId: string, plan: unknown) => void;
}

type CategoryFilter = 'all' | 'mentions' | 'approvals' | 'alerts';

export default function CollabInbox({
  project,
  health,
  msgs,
  watchdogs = [],
  collab,
  onBack,
  onReviewItem,
  onApproveProposal,
}: CollabInboxProps) {
  const [showReviewed, setShowReviewed] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>('all');

  const items = useMemo(
    () => buildInboxItems({ project, health, msgs, feed: collab.feed, watchdogs }),
    [project, health, msgs, collab.feed, watchdogs]
  );
  const stats = useMemo(() => inboxStats(items, collab.acks), [items, collab.acks]);

  const visibleItems = useMemo(() => {
    const base = showReviewed ? stats.reviewed : stats.open;
    if (showReviewed || category === 'all') return base;
    if (category === 'mentions') return base.filter((r) => !!r.mentionsYou);
    if (category === 'approvals') return base.filter((r) => !!r.approvable);
    return base.filter((r) => r.kind === 'Issue' || r.kind === 'Schedule check' || r.kind === 'Watchdog');
  }, [showReviewed, category, stats]);

  const handleApprove = async (item: InboxItem) => {
    if (item.proposalId && item.proposalPlan && onApproveProposal) {
      onApproveProposal(item.proposalId, item.proposalPlan);
    }
    await collab.acknowledgeItem(item.id, 'approved');
  };

  return (
    <section className="pd-page sc-inbox" data-testid="collab-inbox">
      <header className="sc-inbox-head">
        <div className="sc-inbox-title-wrap">
          <h2>Inbox</h2>
          <CollabPresenceBar collab={collab} focus="inbox" />
        </div>
        <div className="pd-actions">
          {collab.hosted ? (
            <button type="button" className="smw-btn" data-testid="inbox-refresh-btn" onClick={() => collab.refreshFeed()}>
              Refresh feed
            </button>
          ) : null}
          <button type="button" className="smw-btn" onClick={onBack}>Back to work area</button>
        </div>
      </header>

      <div className="sc-inbox-meta">
        <span>{project?.name || collab.schedule}</span>
        <span className="sc-sync-pill" data-testid="inbox-sync-mode">
          {collab.hosted ? 'Synced to workspace' : 'Saved locally across reloads'}
        </span>
        {stats.mentionCount > 0 ? (
          <span className="sc-count-pill is-mention" data-testid="inbox-mentions-count">
            {stats.mentionCount} @mention{stats.mentionCount === 1 ? '' : 's'}
          </span>
        ) : null}
        {stats.approvalCount > 0 ? (
          <span className="sc-count-pill is-approval" data-testid="inbox-approvals-count">
            {stats.approvalCount} approval{stats.approvalCount === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      <div className="pd-actions sc-inbox-filters">
        <button
          type="button"
          className="smw-btn"
          aria-pressed={!showReviewed}
          onClick={() => setShowReviewed(false)}
        >
          {`Open items (${stats.openCount})`}
        </button>
        <button
          type="button"
          className="smw-btn"
          aria-pressed={showReviewed}
          onClick={() => setShowReviewed(true)}
        >
          {`Reviewed (${stats.reviewedCount})`}
        </button>

        {!showReviewed ? (
          <div className="sc-cat-pills" role="group" aria-label="Inbox category filter">
            <button
              type="button"
              className="smw-btn sm"
              aria-pressed={category === 'all'}
              data-testid="inbox-cat-all"
              onClick={() => setCategory('all')}
            >
              {`All (${stats.openCount})`}
            </button>
            <button
              type="button"
              className="smw-btn sm"
              aria-pressed={category === 'mentions'}
              data-testid="inbox-cat-mentions"
              onClick={() => setCategory('mentions')}
            >
              {`@Mentions (${stats.mentionCount})`}
            </button>
            <button
              type="button"
              className="smw-btn sm"
              aria-pressed={category === 'approvals'}
              data-testid="inbox-cat-approvals"
              onClick={() => setCategory('approvals')}
            >
              {`Approvals (${stats.approvalCount})`}
            </button>
            <button
              type="button"
              className="smw-btn sm"
              aria-pressed={category === 'alerts'}
              data-testid="inbox-cat-alerts"
              onClick={() => setCategory('alerts')}
            >
              {`Alerts & Checks (${stats.alertCount})`}
            </button>
          </div>
        ) : null}
      </div>

      <p className="sc-inbox-help">
        {collab.hosted
          ? 'Reviewed and approved items persist across reloads and sync to your organisation workspace.'
          : 'Reviewed and approved items persist on this browser across reloads.'}
      </p>

      {visibleItems.map((r) => {
        const ack = collab.acks[r.id];
        return (
          <article
            key={r.id}
            data-testid="desk-item"
            data-item-id={r.id}
            data-mention={r.mentionsYou ? 'true' : undefined}
            className={'sc-inbox-item' + (r.mentionsYou ? ' is-mention' : '') + (r.approvable ? ' is-approval' : '')}
          >
            <div className="sc-inbox-item-body">
              <div className="sc-inbox-badges">
                <small>{r.kind}</small>
                {r.mentionsYou ? <span className="sc-tag is-mention">@You</span> : null}
                {r.approvable && !ack ? <span className="sc-tag is-approval">Approval</span> : null}
                {ack ? (
                  <span className="sc-tag is-ack" data-testid="inbox-item-ack">
                    {ack.status === 'approved' ? 'Approved' : 'Reviewed'}
                    {ack.at ? ` · ${commentStamp(ack.at)}` : ''}
                  </span>
                ) : null}
                {r.at ? <span className="sc-item-time">{commentStamp(r.at)}</span> : null}
              </div>
              <h3>{r.title}</h3>
              <p>{r.detail}</p>
            </div>
            <div className="pd-actions">
              <button type="button" className="smw-btn" onClick={() => onReviewItem(r)}>
                Review
              </button>
              {!showReviewed && r.approvable ? (
                <button
                  type="button"
                  className="smw-btn pri"
                  data-testid="inbox-approve-btn"
                  onClick={() => handleApprove(r)}
                >
                  Approve
                </button>
              ) : null}
              <button
                type="button"
                className="smw-btn"
                onClick={() => (showReviewed ? collab.reopenItem(r.id) : collab.acknowledgeItem(r.id, 'reviewed'))}
              >
                {showReviewed ? 'Reopen' : 'Mark reviewed'}
              </button>
            </div>
          </article>
        );
      })}

      {visibleItems.length === 0 ? <p data-testid="inbox-empty">No items in this view.</p> : null}
    </section>
  );
}
