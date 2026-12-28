import React from 'react';
import { hereChip } from '../../workspace/logic/collab.js';
import type { SimpleCollabController } from './useSimpleCollab.ts';
import './collab-simple.css';

export interface CollabPresenceBarProps {
  collab: SimpleCollabController | null | undefined;
  focus?: string | null;
  compact?: boolean;
}

function initialsOf(name: string): string {
  const parts = String(name || '?').trim().split(/[\s@._-]+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '?') + (parts.length > 1 ? parts[1][0] || '' : '')).toUpperCase();
}

export default function CollabPresenceBar({ collab, focus = null, compact = false }: CollabPresenceBarProps) {
  if (!collab || !collab.hosted) return null;
  const visible = collab.present.slice(0, compact ? 3 : 6);
  const overflow = Math.max(0, collab.present.length - visible.length);
  const isPush = collab.channelMode === 'push';

  return (
    <div
      className={'sc-presence' + (compact ? ' is-compact' : '')}
      data-testid="collab-presence-bar"
      aria-label="Collaborators here now"
    >
      <span
        className={'sc-live-badge ' + (isPush ? 'is-push' : 'is-poll')}
        data-testid="collab-live-mode"
        title={isPush ? 'Live SSE stream connected' : 'Syncing via fallback poll'}
      >
        <i className="sc-live-dot" aria-hidden="true" />
        {isPush ? 'Live' : 'Syncing'}
      </span>
      <span className="sc-here-label">Here now</span>
      {visible.length === 0 ? (
        <span className="sc-here-empty" data-testid="collab-here-empty">Just you</span>
      ) : (
        visible.map((u) => (
          <span
            key={String(u.userId)}
            className={'sc-here-chip' + (focus && u.focus === focus ? ' is-same' : '')}
            data-testid={'collab-here-' + u.userId}
            title={hereChip(u, focus)}
          >
            <span className="sc-here-avatar" aria-hidden="true">{initialsOf(u.name)}</span>
            <span className="sc-here-name">{hereChip(u, focus)}</span>
          </span>
        ))
      )}
      {overflow > 0 ? <span className="sc-here-more">+{overflow}</span> : null}
    </div>
  );
}
