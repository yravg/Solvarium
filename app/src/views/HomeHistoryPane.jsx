import React from 'react';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { Select } from '../design/ui/index.jsx';
import ChatList from './chat/ChatList.jsx';

export default function HomeHistoryPane({ app, v, defaultOpen, onToggleDefault, onClose, onChat, onNewChat }) {
  const projs = app.state.projRows || [];
  const activeProj = app.projActive && app.projActive();
  const curName = (activeProj && activeProj.name) || (app.project && app.project.name) || (v && v.switchLabel) || '';
  const activeId = (activeProj && activeProj.id) || '__cur__';
  const [scope, setScope] = React.useState(activeId);
  const [model, setModel] = React.useState('');
  const sessions = React.useMemo(() => (app.sessions ? app.sessions.list() : []), [app.sessions, (app.state.agent || {}).sessRev, ((app.state.agent || {}).msgs || []).length]);
  const models = React.useMemo(() => [...new Set(sessions.map(s => s.model || s.provider).filter(Boolean))], [sessions]);
  React.useEffect(() => { setScope(activeId); }, [activeId, app.state.datasetKey, curName]);
  const onScope = (id) => {
    setScope(id);
    if (id !== '__all__' && id !== '__cur__' && id !== activeId) {
      const p = projs.find(x => x.id === id);
      if (p && (app.projOpen || app.projGo)) (app.projOpen || app.projGo).call(app, p);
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
            <Select data-testid="home-hist-project" aria-label={tr('ws.home.od.hist_project')} value={scope} onChange={e => onScope(e.target.value)}>
              {activeProj ? <option value={activeProj.id}>{tr('ws.home.od.hist_this_proj', { name: activeProj.name })}</option> : <option value="__cur__">{curName ? tr('ws.home.od.hist_this_proj', { name: curName }) : tr('ws.home.no_schedule')}</option>}
              {projs.filter(p => !activeProj || p.id !== activeProj.id).slice(0, 12).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="__all__">{tr('ws.home.od.hist_all_proj')}</option>
            </Select>
          </label>
          <button type="button" className="home-strip-btn" data-testid="home-hist-new" disabled={!!v.agBusy} onClick={() => { if (v.onAgSessionNew) v.onAgSessionNew(); onNewChat(); }}>{tr('ws.home.od.hist_new')}</button>
        </div>
        {models.length > 0 ? (
          <div className="hh-row">
            <Select quiet className="hh-chip" data-testid="home-hist-model" aria-label={tr('ws.home.od.hist_model')} value={model} onChange={e => setModel(e.target.value)}>
              <option value="">{tr('ws.home.od.hist_any_model')}</option>
              {models.map(m => <option key={m} value={m}>{m}</option>)}
            </Select>
          </div>
        ) : null}
        <div className="hh-sec">
          <span>{tr('ws.chat.side_chats')}</span>
          <span className="hh-count" data-testid="home-hist-count">{sessions.length}</span>
        </div>
        <ChatList app={app} v={v} onOpen={onChat} onNew={onNewChat} modelFilter={model} />
      </div>
    </aside>
  );
}
