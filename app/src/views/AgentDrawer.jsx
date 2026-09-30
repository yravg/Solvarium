import React from 'react';
import AgentTab from './AgentTab.jsx';
import { tr } from '../i18n/index.js';

// Floating agent button + docked drawer; shown on every tab that has no agent panel of its own.
export default function AgentDrawer({ v }) {
  if (!v.agFabVisible && !v.agFabInline) return null;
  return (
    <>
      {v.agFabVisible ? <button type="button" className="fab" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title={tr('agentdrawer.schedule_agent')}>{tr('agentdrawer.agent')}</button> : null}
      {v.agDrawerOpen ? (
        <div className="drawer" data-testid="agent-drawer" role="dialog" aria-label={tr('agentdrawer.schedule_agent')}>
          <button type="button" className="drawer-x" aria-label={tr('agentdrawer.close_agent')} onClick={v.onAgDrawer}>×</button>
          <AgentTab v={v} compact />
        </div>
      ) : null}
    </>
  );
}
