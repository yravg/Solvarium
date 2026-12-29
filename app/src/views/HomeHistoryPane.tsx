import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../i18n/index.js';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { Select } from '../design/ui/index.jsx';
import ChatList from './chat/ChatList.tsx';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface ProjRow {
  id: string;
  name: string;
}

interface SessionSummary {
  model?: string;
  provider?: string;
}

export interface HomeHistoryPaneProps {
  app: {
    state: {
      projRows?: ProjRow[];
      datasetKey?: string;
      agent?: { sessRev?: number; msgs?: unknown[] };
    };
    project?: { name?: string } | null;
    projActive?: () => ProjRow | null;
    projOpen?: (p: ProjRow) => void;
    projGo?: (p: ProjRow) => void;
    sessions?: { list: () => SessionSummary[] };
  };
  v: {
    switchLabel?: string;
    agBusy?: boolean;
    onAgSessionNew?: () => void;
  };
  defaultOpen: boolean;
  onToggleDefault: () => void;
  onClose: () => void;
  onChat: () => void;
  onNewChat: () => void;
}

export default function HomeHistoryPane({ app, v, defaultOpen, onToggleDefault, onClose, onChat, onNewChat }: HomeHistoryPaneProps) {
  const projs = app.state.projRows || [];
  const activeProj = app.projActive && app.projActive();
  const curName = (activeProj && activeProj.name) || (app.project && app.project.name) || (v && v.switchLabel) || '';
  const activeId = (activeProj && activeProj.id) || '__cur__';
  const [scope, setScope] = useState(activeId);
  const [model, setModel] = useState('');
  const sessions = useMemo(() => (app.sessions ? app.sessions.list() : []), [app.sessions, (app.state.agent || {}).sessRev, ((app.state.agent || {}).msgs || []).length]);
  const models = useMemo(() => [...new Set(sessions.map(s => s.model || s.provider).filter((x): x is string => Boolean(x)))], [sessions]);
  useEffect(() => { setScope(activeId); }, [activeId, app.state.datasetKey, curName]);
  const onScope = (id: string) => {
    setScope(id);
    if (id !== '__all__' && id !== '__cur__' && id !== activeId) {
      const p = projs.find(x => x.id === id);
      const opener = app.projOpen || app.projGo;
      if (p && opener) opener.call(app, p);
    }
  };
  return (
    <aside className="home-hist" id="home-history-pane" aria-label={tr('ws.home.od.hist_title')} data-testid="home-history-pane"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="home-hist-hd">
        <b>{tr('ws.home.od.hist_title')}</b>
        <button type="button" className={'home-hist-ib' + (defaultOpen ? ' on' : '')} data-testid="home-hist-pin"
          aria-pressed={defaultOpen} aria-label={tr(defaultOpen ? 'ws.home.od.hist_pin_on' : 'ws.home.od.hist_pin_off')}
          title={tr(defaultOpen ? 'ws.home.od.hist_pin_on' : 'ws.home.od.hist_pin_off')} onClick={onToggleDefault}>
          <G n="pin" s={13} />
        </button>
        <button type="button" className="home-hist-ib" data-testid="home-hist-close"
          aria-label={tr('ws.home.od.hist_close')} title={tr('ws.home.od.hist_close')} onClick={onClose}>
          <G n="x" s={13} />
        </button>
      </div>
      <div className="home-hist-body">
        <div className="hh-row">
          <label className="hh-scope">
            <span className="hh-k">{tr('ws.home.od.hist_project')}</span>
            <Select data-testid="home-hist-project" aria-label={tr('ws.home.od.hist_project')} value={scope} onChange={(e: ChangeEvent<HTMLSelectElement>) => onScope(e.target.value)}>
              {activeProj ? <option value={activeProj.id}>{tr('ws.home.od.hist_this_proj', { name: activeProj.name })}</option> : <option value="__cur__">{curName ? tr('ws.home.od.hist_this_proj', { name: curName }) : tr('ws.home.no_schedule')}</option>}
              {projs.filter(p => !activeProj || p.id !== activeProj.id).slice(0, 12).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="__all__">{tr('ws.home.od.hist_all_proj')}</option>
            </Select>
          </label>
          <button type="button" className="home-strip-btn" data-testid="home-hist-new" disabled={!!v.agBusy} onClick={() => { if (v.onAgSessionNew) v.onAgSessionNew(); onNewChat(); }}>{tr('ws.home.od.hist_new')}</button>
        </div>
        {models.length > 0 ? (
          <div className="hh-row">
            <Select quiet className="hh-chip" data-testid="home-hist-model" aria-label={tr('ws.home.od.hist_model')} value={model} onChange={(e: ChangeEvent<HTMLSelectElement>) => setModel(e.target.value)}>
              <option value="">{tr('ws.home.od.hist_any_model')}</option>
              {models.map(m => <option key={m} value={m}>{m}</option>)}
            </Select>
          </div>
        ) : null}
        <div className="hh-sec">
          <span>{tr('ws.chat.side_chats')}</span>
          <span className="hh-count" data-testid="home-hist-count">{sessions.length}</span>
        </div>
        <ChatList app={app as never} v={v as never} onOpen={onChat} onNew={onNewChat} modelFilter={model} />
      </div>
    </aside>
  );
}
