// Team Chat page (ADR 0010, ADR 0011). Sprint S0 is the empty shell of the tenth header group.
// Input: none. The page does not read a project, a channel or a message.
// Output: the title and the empty line, both from i18n (ws.tc.*). Nothing is sent.
// Later sprints fill this page. This file stays out of server/chat/ (the AI ledger) and out of the billing plan id "team".
import React from 'react';
import { tr } from '../../i18n/index.js';

export default function TeamChatWindow() {
  return (
    <div data-testid="teamchat-page" role="region" aria-label={tr('ws.tc.page')}>
      <h1 data-testid="teamchat-title" style={{ font: '600 18px/1.3 var(--font-sans)', color: 'var(--text)', margin: '8px 0' }}>{tr('ws.tc.title')}</h1>
      <p data-testid="teamchat-empty" style={{ margin: 0, maxWidth: 460, color: 'var(--muted)', font: '400 13px/1.5 var(--font-sans)' }}>{tr('ws.tc.empty')}</p>
    </div>
  );
}
