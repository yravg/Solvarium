import React, { useEffect, useRef, useState } from 'react'; // Simple mode chat: Skedy's thread over the app's own agent (v.agMsgs, agentSend), source chips open the references panel
import { tr } from '../../i18n/index.js';
import { Markdown, AgentAvatar } from '../AgentBits.jsx';

const sourcesOf = (m) => (m.refs || []).length + (m.chips || []).length;

export default function SimpleChat({ app, v }) {
  const [text, setText] = useState('');
  const end = useRef(null);
  const msgs = v.agMsgs || [], busy = !!v.agBusy, refs = app.state.simple.refs;
  useEffect(() => { if (end.current && end.current.scrollIntoView) end.current.scrollIntoView({ block: 'end' }); }, [msgs.length, busy]);
  const send = (e) => { if (e) e.preventDefault(); const q = text.trim(); if (!q || busy) return; setText(''); app.agentSend(q); };
  return (
    <section className="sm-chat" aria-label={tr('ws.simple.chat')} data-testid="simple-chat">
      <div className="sm-chat-head"><AgentAvatar size={18} /><span>{tr('ws.simple.chat')}</span></div>
      <div className="sm-thread" role="log" aria-live="polite" data-testid="simple-thread">
        <div className="sm-msg agent"><p>{tr('ws.simple.hello')}</p></div>
        {msgs.map(m => {
          const n = sourcesOf(m), p = m.proposal, pending = p && p.status === 'pending' && !p.expired;
          return (
            <div key={m.key} className={'sm-msg ' + (m.role === 'user' ? 'user' : 'agent')} data-testid={'simple-msg-' + m.role}>
              {m.role === 'user' ? <p>{m.text}</p> : <Markdown text={m.text || ''} />}
              {n ? <button type="button" className={'sm-chip' + (refs === m.key ? ' on' : '')} aria-pressed={refs === m.key} data-testid="simple-sources" onClick={() => app.simpleRefs(m.key)}>{tr('ws.simple.sources', { n })}</button> : null}
              {pending ? (
                <div className="sm-row">
                  <button type="button" className="sm-btn primary" data-testid="simple-msg-accept" onClick={() => v.onAgentDecide(p.t, true)}>{tr('ws.simple.apply')}</button>
                  <button type="button" className="sm-btn" data-testid="simple-msg-reject" onClick={() => v.onAgentDecide(p.t, false)}>{tr('ws.simple.reject')}</button>
                </div>
              ) : null}
            </div>
          );
        })}
        {busy ? <div className="sm-msg agent sm-busy" data-testid="simple-busy">{tr('ws.simple.thinking')}</div> : null}
        <div ref={end} />
      </div>
      <form className="sm-composer" onSubmit={send}>
        <textarea rows={2} value={text} placeholder={tr('ws.simple.ask')} aria-label={tr('ws.simple.ask')} data-testid="simple-input" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} />
        {busy ? <button type="button" className="sm-btn" data-testid="simple-stop" onClick={() => app.agentStop()}>{tr('ws.simple.stop')}</button>
          : <button type="submit" className="sm-btn primary" data-testid="simple-send" disabled={!text.trim()}>{tr('ws.simple.send')}</button>}
      </form>
    </section>
  );
}

export function SimpleRefs({ app, v }) {
  const key = app.state.simple.refs;
  if (key == null) return null;
  const m = (v.agMsgs || []).find(x => x.key === key);
  const refs = m ? m.refs || [] : [], chips = m ? m.chips || [] : [];
  return (
    <aside className="sm-refs" aria-label={tr('ws.simple.refs')} data-testid="simple-refs">
      <div className="sm-refs-head"><span>{tr('ws.simple.refs')}</span><button type="button" className="sm-x" aria-label={tr('ws.simple.refs_close')} data-testid="simple-refs-close" onClick={() => app.simpleRefs(key)}>×</button></div>
      {!refs.length && !chips.length ? <p className="sm-muted">{tr('ws.simple.refs_empty')}</p> : null}
      <ul className="sm-refs-list">
        {refs.map(r => <li key={r.key}>{r.onClick ? <button type="button" className="sm-ref" data-testid="simple-ref" onClick={r.onClick}>{r.label}</button> : <span className="sm-ref" data-testid="simple-ref">{r.label}</span>}</li>)}
        {chips.map(c => <li key={c.key}><span className="sm-ref" data-testid="simple-ref">{c.label}</span></li>)}
      </ul>
    </aside>
  );
}
