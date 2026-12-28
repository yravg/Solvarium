import React from 'react';
import { tr } from '../../i18n/index.js';
import { EmptyState, StatusPill } from '../../design/ui';

export interface TeamChatWindowProps {
  onOpenChat?: () => void;
  onOpenCommunity?: () => void;
}

export default function TeamChatWindow({ onOpenChat, onOpenCommunity }: TeamChatWindowProps = {}) {
  const openChat = onOpenChat || (() => { if (typeof window !== 'undefined') window.location.hash = '#tab=home&r=F217'; });
  const openCommunity = onOpenCommunity || (() => { if (typeof window !== 'undefined') window.location.hash = '#tab=community'; });
  return (
    <div data-testid="teamchat-page" role="region" aria-label={tr('ws.tc.page')} style={{ display: 'grid', gap: 12, padding: 16, maxWidth: 680 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h1 data-testid="teamchat-title" style={{ margin: 0, color: 'var(--text)', fontFamily: 'var(--font-sans)', fontWeight: 600 }}>{tr('ws.tc.title')}</h1>
        <StatusPill tone="info" dot={false} testid="teamchat-coming-soon">{tr('ws.tc.coming_soon')}</StatusPill>
      </div>
      <EmptyState title={tr('ws.tc.coming_soon_title')} body={tr('ws.tc.empty')} testid="teamchat-empty">
        <div style={{ color: 'var(--muted)', maxWidth: 460 }}>{tr('ws.tc.planned')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn ink" data-testid="teamchat-open-skedy" onClick={openChat}>{tr('ws.tc.open_skedy')}</button>
          <button type="button" className="btn" data-testid="teamchat-open-community" onClick={openCommunity}>{tr('ws.tc.open_community')}</button>
        </div>
      </EmptyState>
    </div>
  );
}
