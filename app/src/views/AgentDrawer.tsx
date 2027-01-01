import React from 'react';
import { createPortal } from 'react-dom';
import { ScheduleChatPanel } from '../workspace/windows/F217Window.tsx';
import { AgentAvatar } from './AgentBits.tsx';
import { tr } from '../i18n/index.js';
import PageAgentPanel, { PageAgentMode } from './PageAgentCursor.tsx';
import { pageAgentOn } from '../agent/pageAgent.ts';

export interface AgentDrawerProps {
  v: any;
  pa?: any;
  app?: any;
}

export default function AgentDrawer({ v, pa = null, app = null }: AgentDrawerProps) {
  const [slot, setSlot] = React.useState<Element | null>(null);
  const [mode, setMode] = React.useState<'ask' | 'doit'>('ask');
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const doit = !!pa && pageAgentOn();
  React.useEffect(() => { const s = document.querySelector('[data-testid="insp-fab-slot"]'); if (s !== slot) setSlot(s); });
  React.useEffect(() => {
    const onAbout = () => setAboutOpen(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAboutOpen(false); };
    window.addEventListener('solv:agents-about', onAbout);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('solv:agents-about', onAbout);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const aboutModal = aboutOpen ? createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('ws.ai.about_title')}
      data-testid="ai-about-modal"
      data-feature="AHR22"
      style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={(e) => { if (e.target === e.currentTarget) setAboutOpen(false); }}
    >
      <div style={{ width: 'min(540px, 100%)', background: 'var(--panel)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 8, padding: 16, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>{tr('ws.ai.about_title')}</h3>
          <button type="button" className="btn sm" data-testid="ai-about-close" onClick={() => setAboutOpen(false)}>{tr('ws.ai.close')}</button>
        </div>
        <div><b>{tr('ws.ai.about_1_t')}</b> {tr('ws.ai.about_1_d')}</div>
        <div><b>{tr('ws.ai.about_2_t')}</b> {tr('ws.ai.about_2_d')}</div>
        <div><b>{tr('ws.ai.about_3_t')}</b> {tr('ws.ai.about_3_d')}</div>
        <div><b>{tr('ws.ai.about_4_t')}</b> {tr('ws.ai.about_4_d')}</div>
      </div>
    </div>,
    document.body,
  ) : null;
  if (!v.agFabVisible && !v.agFabInline && !v.agDrawerOpen) return aboutModal;
  const fab = slot
    ? <button type="button" className="ib fab docked" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title={tr('agentdrawer.schedule_agent') + ' ' + tr('ws.chat.q_fab')} aria-label={tr('agentdrawer.schedule_agent') + ' ' + tr('ws.chat.q_fab')}><AgentAvatar size={18} /></button>
    : <button type="button" className="fab" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title={tr('agentdrawer.schedule_agent') + ' ' + tr('ws.chat.q_fab')} aria-label={tr('agentdrawer.schedule_agent') + ' ' + tr('ws.chat.q_fab')}>{tr('agentdrawer.agent')}</button>;
  const openFloat = () => {
    if (v.agDrawerOpen && typeof v.onAgDrawer === 'function') v.onAgDrawer();
    if (pa && typeof pa.openScreen === 'function') pa.openScreen('F217');
    else if (app && typeof app.wsOpen === 'function') app.wsOpen('F217');
  };
  const chatApi = {
    open: (id: string, p?: any) => {
      if (pa && typeof pa.openScreen === 'function') pa.openScreen(id, p);
      else if (app && typeof app.wsOpen === 'function') app.wsOpen(id, p);
    },
    toast: (msg: string) => { if (app && typeof app.wsToast === 'function') app.wsToast(msg); },
  };
  return (
    <>
      {v.agFabVisible ? (slot ? createPortal(fab, slot) : fab) : null}
      {v.agDrawerOpen ? (
        <div className="drawer" data-testid="agent-drawer" data-feature="AHR35" role="dialog" aria-label={tr('agentdrawer.schedule_agent')}>
          <button type="button" className="drawer-x" aria-label={tr('agentdrawer.close_agent')} onClick={v.onAgDrawer}>×</button>
          {doit ? <PageAgentMode mode={mode} onMode={setMode} /> : null}
          {doit && mode === 'doit' ? <PageAgentPanel pa={pa} /> : <ScheduleChatPanel app={app} api={chatApi} floating={false} onFloat={openFloat} onDock={null} />}
        </div>
      ) : null}
      {aboutModal}
    </>
  );
}
