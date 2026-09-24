import React from 'react';
import AgentTab from './AgentTab.jsx';

// Floating agent button + docked drawer; shown on every tab that has no agent panel of its own.
export default function AgentDrawer({ v }) {
  if (!v.agFabVisible) return null;
  return (
    <>
      <button type="button" className="fab" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title="Schedule agent">✦ Agent</button>
      {v.agDrawerOpen ? (
        <div className="drawer" data-testid="agent-drawer" role="dialog" aria-label="Schedule agent">
          <button type="button" className="drawer-x" aria-label="Close agent" onClick={v.onAgDrawer}>×</button>
          <AgentTab v={v} compact />
        </div>
      ) : null}
    </>
  );
}
