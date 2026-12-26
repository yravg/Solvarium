import React, { useState } from 'react';
import { SIMPLE_PLAYBOOKS, CADENCE_PLAYBOOKS } from '../../agent/simplePlaybooks.js';
import { L } from './simpleLabels.js';

const HomeThread = React.lazy(() => import('../HomeThread.jsx'));
const icons = {
  add: 'M5 12h14M12 5v14', folder: 'M3 6h7l2 2h9v11H3z', down: 'M6 9l6 6 6-6',
  safe: 'M12 3l8 3v6q0 6-8 9-8-3-8-9V6z M8 12l3 3 5-6',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v3',
  send: 'M12 20V4M5 11l7-7 7 7', stop: 'M6 6h12v12H6z', check: 'M4 12l5 5L20 6', open: 'M6 18L18 6M7 6h11v11',
};
import { scenarioLabels } from './simpleLabels.js';
const Icon = ({ name }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;

const fmtSignedVal = (n, suffix = '') => {
  const v = Number(n) || 0;
  const rounded = Math.round(v * 100) / 100;
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
};

const fmtSignedUsd = (n) => {
  const v = Math.round(Number(n) || 0);
  const sign = v > 0 ? '+' : (v < 0 ? '-' : '');
  return `${sign}$${Math.abs(v).toLocaleString('en-US')}`;
};

export default function SimpleChatPane({
  app, v, width, collapsed, onToggleCollapse, onResizeStart,
  messages, busy, holdAgent, onTakeOver, onHandBack,
  onRunPlaybook, onRunCadence, onSendQuestion, onApplyProposal, onUndoProposal,
  onForkWhatIf, onPreviewDiff, onOpenSources,
}) {
  const [input, setInput] = useState('');

  const [menu, setMenu] = useState('');
  const [filter, setFilter] = useState('');
  const [provider, setProvider] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const caret = React.useRef(null);
  const box = React.useRef(null), foot = React.useRef(null), log = React.useRef(null), speech = React.useRef(null);
  const chat = v.agChat;
  const choices = chat.options.filter(o => o.ok && o.id !== 'rules');
  const model = provider ? chat.model || provider : L.localEng;
  const locked = busy || pending || v.agBusy || listening;
  const Voice = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const canDictate = Voice && 'processLocally' in Voice.prototype;
  React.useLayoutEffect(() => {
    const el = box.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
    if (el && caret.current != null) { el.setSelectionRange(caret.current, caret.current); caret.current = null; }
  }, [input, width, collapsed, menu]);
  React.useLayoutEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, collapsed, provider]);
  React.useEffect(() => {
    if (!menu) return undefined;
    const away = e => { if (!foot.current?.contains(e.target)) setMenu(''); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(''); box.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [menu]);
  React.useEffect(() => () => { const r = speech.current; speech.current = null; r?.abort(); }, [collapsed]);
  const close = () => { setMenu(''); box.current?.focus(); };
  const toggle = key => { setError(''); setFilter(''); setMenu(menu === key ? '' : key); };
  const dictate = () => {
    if (speech.current) { speech.current.stop(); return; }
    setError(''); close();
    const r = new Voice(); r.processLocally = true; speech.current = r;
    r.onresult = e => { if (speech.current === r) setInput(t => [t, e.results[0][0].transcript].filter(Boolean).join(' ')); };
    r.onend = () => { if (speech.current === r) { speech.current = null; setListening(false); } };
    r.onerror = () => { if (speech.current === r) setError(L.noVoice); };
    try { setListening(true); r.start(); } catch { r.onend(); setError(L.noVoice); }
  };
  const choose = async id => {
    close(); setError('');
    if (!id) { setProvider(''); return; }
    setPending(true);
    try {
      await chat.onProvider(id);
      await new Promise(resolve => app.setState({}, resolve));
      if (app.agentVals(app.state, false).agChat.value === id) setProvider(id);
      else setError(L.connectError);
    } catch { setError(L.connectError); } finally { setPending(false); }
  };
  const full = tab => { app.simpleSet(false); app.setState({ tab, menu: null, homePrefill: input }); };
  const insert = text => {
    const el = box.current, pos = el.selectionStart;
    const prefix = input.slice(0, pos).replace(/@$/, '');
    const added = prefix + (prefix && !/\s$/.test(prefix) ? ' ' : '') + text + ' ';
    caret.current = added.length;
    setInput(added + input.slice(el.selectionEnd)); close();
  };
  if (collapsed) {
    return (
      <aside className="smw-chat collapsed" data-screen="S06" data-testid="smw-chat-collapsed" data-feature="SMW34">
        <button type="button" className="smw-btn sm" data-testid="smw-chat-expand" title={L.expandChat} onClick={onToggleCollapse}>»</button>
      </aside>
    );
  }

  const submit = () => {
    const q = input.trim();
    if (locked || !q) return;
    const route = q.match(/^(?:\/|(?:open|show|go to)\s+(?:my |the )?)(canvas|workflows|inbox)[.!?]?$/i);
    if (route) { close(); onSendQuestion('', route[1].toLowerCase()); setInput(''); return; }
    if (!/^(?:\/scenarios?\b|(?:compare|show|seed|create|run|generate|test|build)\b.*\b(?:scenarios?|alternatives|probability trends?|monte carlo)\b)/i.test(q)) return normalSubmit();
    close(); onSendQuestion(q, /\bcanvas\b/i.test(q) ? 'canvas' : 'compare'); setInput('');
  };
  const normalSubmit = async () => {
    const q = input.trim();
    if (!q || locked) return;
    close(); setPending(true); setError('');
    try {
      if (provider && chat.apply !== 'accept') { setError(L.approvalRequired); return; }
      if (provider && chat.value !== provider) { setError(L.connectError); return; }
      if (provider) await v.onAgentSend(q); else await onSendQuestion(q);
      setInput(t => t === input ? '' : t);
    } catch { setError(L.failed); } finally { setPending(false); }
  };
  const matches = label => label.toLowerCase().includes(filter.trim().toLowerCase());
  const rows = menu === 'models' ? [{ id: '', label: L.localEng }, ...choices].filter(o => matches(o.label)) : [];
  const acts = [];
  if (menu === 'context') for (const a of app.project.activities) {
    if (matches(a.id + ' ' + a.name)) acts.push(a);
    if (acts.length === 30) break;
  }
  const trigger = (key, label, icon) => <button type="button" aria-expanded={menu === key} title={label} aria-label={label} disabled={locked} onClick={() => toggle(key)}><Icon name={icon} /></button>;

  return (
    <>
      <aside className="smw-chat" style={{ width }} data-screen="S06" data-testid="smw-chat-pane">
        <div className="smw-chat-hd">
          <span>{L.skedyTitle}</span>
          <span className="smw-pill ok" data-testid="smw-local-engine-pill" data-feature="SMW33" title={model}>{model}</span>
          <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} data-testid="smw-chat-collapse" data-feature="SMW34" title={L.collapseChat} onClick={() => { setListening(false); setMenu(''); onToggleCollapse(); }}>«</button>
        </div>

        {provider ? <div className="smw-chat-log"><React.Suspense fallback={null}><HomeThread v={v} app={app} /></React.Suspense></div> : <>
        <div className="smw-chat-pb" data-testid="smw-playbooks" data-feature="SMW31">
          {SIMPLE_PLAYBOOKS.map((pb) => (
            <button
              key={pb.id}
              type="button"
              className="smw-pb-btn"
              data-testid={'smw-' + pb.id}
              disabled={busy}
              onClick={() => onRunPlaybook(pb.id)}
            >
              <span>{pb.label}</span>
              <small>{pb.desc}</small>
            </button>
          ))}
        </div>
        {onRunCadence ? (
          <div className="smw-chat-pb" data-testid="smw-cadence-playbooks" data-feature="SMW31">
            <small style={{ gridColumn: '1 / -1', fontWeight: 600, opacity: 0.78 }}>{L.skedyCadenceHead}</small>
            {CADENCE_PLAYBOOKS.map((cb) => (
              <button
                key={cb.id}
                type="button"
                className="smw-pb-btn"
                data-testid={'smw-' + cb.id}
                disabled={busy}
                onClick={() => onRunCadence(cb.id)}
              >
                <span>{cb.label}</span>
                <small>{cb.desc}</small>
              </button>
            ))}
          </div>
        ) : null}

        <div ref={log} className="smw-chat-log" data-testid="smw-chat-log">
          {!messages.length ? <div className="smw-msg">{L.chatEmpty}</div> : null}
          {!input.trim() && <button type="button" className="smw-btn sm smw-compare" disabled={locked} onClick={() => insert(L.comparePlans)}>{L.comparePlans}</button>}
          {messages.map((m) => (
            <div key={m.id} className={'smw-msg' + (m.role === 'user' ? ' user' : '')} data-testid={'smw-msg-' + m.id}>
              <div>{m.title ? <b>{`${m.title}: `}</b> : null}{m.text}</div>
              {m.proposal ? (
                <div className="smw-prop" data-testid="smw-proposal-card" data-feature="SMW32">
                  {m.proposal.metrics ? (
                    <div className="smw-prop-row">
                      <span>{L.lblFinish} <b>{m.proposal.metrics.finishBefore}</b> → <b>{m.proposal.metrics.finishAfter}</b></span>
                      <span>{L.lblOver} <b>{`${m.proposal.metrics.overBefore} → ${m.proposal.metrics.overAfter}`}</b></span>
                      <span>{L.lblAff} <b>{m.proposal.metrics.affected}</b></span>
                    </div>
                  ) : null}
                  {m.proposal.valueMeta ? (
                    <div className="smw-prop-row" data-testid="smw-value-strip" data-feature="SDV20">
                      <span data-testid="smw-val-dfinish">{L.lblDeltaFin} <b>{fmtSignedVal(m.proposal.valueMeta.deltaFinishWd, ' wd')}</b></span>
                      <span data-testid="smw-val-dev">{L.lblDeltaEV} <b>{fmtSignedUsd(m.proposal.valueMeta.deltaEV ?? m.proposal.valueMeta.deltaV)}</b></span>
                      <span data-testid="smw-val-dptarget">{L.lblDeltaPTgt} <b>{fmtSignedVal(m.proposal.valueMeta.deltaPTarget, '%')}</b></span>
                      <span data-testid="smw-val-dbuffer">{L.lblDeltaBuf} <b>{fmtSignedVal(m.proposal.valueMeta.deltaBufferPct, '%')}</b></span>
                      <span>{L.lblPDrag} <b>{m.proposal.valueMeta.topPDrag}</b></span>
                      <span className={'smw-pill ' + (m.proposal.valueMeta.zone === 'creation' ? 'ok' : 'acc')}>{m.proposal.valueMeta.zone}</span>
                    </div>
                  ) : null}
                  {m.proposal.changes && m.proposal.changes.length > 0 ? (
                    <ul className="smw-prop-list">
                      {m.proposal.changes.slice(0, 5).map((c, idx) => (
                        <li key={idx}><b>{c.actId}</b> {`${c.name}: ${c.change}`}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {m.proposal.applyPlan && m.proposal.applyPlan.kind === 'level' ? (
                      <button type="button" className="smw-btn sm" data-testid="smw-prop-preview" onClick={() => onPreviewDiff(m.proposal.applyPlan)}>{L.prevDiff}</button>
                    ) : null}
                    {m.proposal.applyPlan && onForkWhatIf ? (
                      <button type="button" className="smw-btn sm" data-testid="smw-prop-fork" data-feature="SDV21" onClick={() => onForkWhatIf(m.id, m.proposal)}>{L.forkWhatIf}</button>
                    ) : null}
                    {m.proposal.applyPlan && m.status !== 'applied' ? (
                      <button type="button" className="smw-btn pri sm" data-testid="smw-prop-apply" onClick={() => onApplyProposal(m.id, m.proposal.applyPlan)}>{L.apply}</button>
                    ) : null}
                    {m.status === 'applied' ? (
                      <>
                        <span className="smw-pill ok">{L.applied}</span>
                        <button type="button" className="smw-btn sm" data-testid="smw-prop-undo" onClick={() => onUndoProposal(m.id)}>{L.undo}</button>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {m.sources && m.sources.length > 0 ? (
                <div style={{ marginTop: 6, display: 'flex', gap: 5, flexWrap: 'wrap' }} data-feature="SMW35">
                  <button type="button" className="smw-btn sm" data-testid="smw-source-chip" onClick={() => onOpenSources(m.sources, m.title || L.sources)}>
                    {`${L.sources} (${m.sources.length})`}
                  </button>
                  {holdAgent ? (
                    <button type="button" className="smw-btn sm" onClick={onTakeOver}>{L.takeOver}</button>
                  ) : (
                    <button type="button" className="smw-btn sm" onClick={onHandBack}>{L.handBack}</button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        </>}
        <div className="smw-chat-foot" ref={foot} onKeyDown={e => {
          if (e.key === 'Escape' && menu) { e.stopPropagation(); close(); }
        }} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenu(''); }}>
          {menu && <div className="smw-choices" role="group" aria-label={L[menu]} key={menu}>
            {menu !== 'tools' && <div className="smw-choices-search"><input autoFocus type="search" aria-label={menu === 'models' ? L.models : L.searchActs} placeholder={menu === 'models' ? L.models : L.searchActs} value={filter} onChange={e => setFilter(e.target.value)} onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.closest('.smw-choices')?.querySelector('button')?.click(); }
            }} /></div>}
            {menu === 'tools' && !provider && !input.trim() && <button type="button" data-testid="smw-compare-prompt" onClick={() => insert(L.comparePlans)}>{L.comparePlans}</button>}
            {menu === 'tools' && SIMPLE_PLAYBOOKS.map(pb => <button type="button" key={pb.id} onClick={() => insert(pb.label)}>{pb.label}</button>)}
            {acts.map(a => <button type="button" key={a.id} onClick={() => insert('#' + a.id)}>{a.id} {a.name}</button>)}
            {rows.map(o => <button type="button" key={o.id} aria-pressed={provider === o.id} onClick={() => choose(o.id)}>{o.label}{provider === o.id && <Icon name="check" />}</button>)}
            {menu !== 'tools' && !acts.length && !rows.length && <small>{L.emptyResults}</small>}
            {menu === 'models' && <div className="smw-choices-sep">
              <button type="button" onClick={() => full('home')}>{L.fullChat}<Icon name="open" /></button>
              <button type="button" onClick={() => full('models')}>{L.manage}<Icon name="open" /></button>
            </div>}
          </div>}
          {error && <small role="alert">{error}</small>}
          <textarea ref={box} rows={1} className="smw-chat-in" aria-label={L.askAria} placeholder={L.askPh} data-testid="smw-chat-input" value={input}
            onChange={e => { setInput(e.target.value); if (e.nativeEvent.data === '@' && /(?:^|\s)@$/.test(e.target.value.slice(0, e.target.selectionStart))) { setFilter(''); setMenu('context'); } }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <div className="smw-tools">
            {trigger('tools', L.tools, 'add')}{trigger('context', L.context, 'folder')}
            <span title={L.askBefore} role="img" aria-label={L.askBefore}><Icon name="safe" /></span>
            <button type="button" className="smw-engine" aria-expanded={menu === 'models'} title={L.models} disabled={locked} onClick={() => toggle('models')}><span>{model}</span><Icon name="down" /></button>
            {canDictate && <button type="button" title={listening ? L.stop : L.dictation} aria-label={listening ? L.stop : L.dictation} disabled={locked && !listening} onClick={dictate}><Icon name={listening ? 'stop' : 'mic'} /></button>}
            {provider && v.agBusy ? <button type="button" className="smw-submit" aria-label={L.stop} onClick={v.onAgentStop}><Icon name="stop" /></button> :
              <button type="button" className="smw-submit" aria-label={L.send} title={L.send} data-testid="smw-chat-send" disabled={locked || !input.trim()} onClick={submit}><Icon name="send" /></button>}
          </div>
        </div>
        <button type="button" className="smw-btn sm smw-scen-btn" disabled={locked} data-testid="scenario-prompt" onClick={()=>{ setInput('Compare scenarios: 5 days delay vs 3 days recovery'); box.current?.focus(); }}>{scenarioLabels.compare}</button>
      </aside>
      <div className="smw-splitter" data-testid="smw-chat-splitter" data-feature="SMW34" onMouseDown={onResizeStart} title={L.resizeTip} />
    </>
  );
}
