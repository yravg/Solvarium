// Chat: the first tab, left of File. Opens the app's full-page agent chat (the Agent screen of Assist), as New chat opens the main chat page in Milestone.
import React from 'react';
import { tr } from '../../i18n/index.js';

export default function ChatTab({ app, tabs }) {
  const go = tabs.agent;
  if (!go) return null;
  const open = () => {
    app.setState({ ribbonGrp: { g: 'assist', tab: 'agent' }, fuseMode: false, menu: null, exportOpen: false, twOpen: false });
    if (app.state.tab !== 'agent') { app._navPass = Date.now(); go.onClick(); }
  };
  return <button type="button" className="gtab grp rb-file rb-chat" data-gid="assist" data-testid="rb-chat" aria-current={app.state.tab === 'agent' ? 'page' : undefined} aria-label={tr('ws.rb.chat_tip')} title={tr('ws.rb.chat_tip')} onClick={open}>{tr('ws.rb.c_chat')}</button>;
}
