import React from 'react';
import { createPortal } from 'react-dom';
import AgentTab from './AgentTab.jsx';
import { AgentAvatar } from './AgentBits.jsx';
import { tr } from '../i18n/index.js';

// Floating agent button + docked drawer; shown on every tab that has no agent panel of its own.
// T-UI-AUDIT F06: where the right panel's icon rail is on screen the button docks in its slot, so it never covers a table cell or a date.
export default function AgentDrawer({ v }) {
  const [slot, setSlot] = React.useState(null);
  React.useEffect(() => { const s = document.querySelector('[data-testid="insp-fab-slot"]'); if (s !== slot) setSlot(s); });
  if (!v.agFabVisible && !v.agFabInline) return null;
  const fab = slot
    ? <button type="button" className="ib fab docked" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title={tr('agentdrawer.schedule_agent')} aria-label={tr('agentdrawer.schedule_agent')}><AgentAvatar size={18} /></button>
    : <button type="button" className="fab" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title={tr('agentdrawer.schedule_agent')}>{tr('agentdrawer.agent')}</button>;
  return (
    <>
      {v.agFabVisible ? (slot ? createPortal(fab, slot) : fab) : null}
      {v.agDrawerOpen ? (
        <div className="drawer" data-testid="agent-drawer" role="dialog" aria-label={tr('agentdrawer.schedule_agent')}>
          <button type="button" className="drawer-x" aria-label={tr('agentdrawer.close_agent')} onClick={v.onAgDrawer}>×</button>
          <AgentTab v={v} compact />
        </div>
      ) : null}
    </>
  );
}
