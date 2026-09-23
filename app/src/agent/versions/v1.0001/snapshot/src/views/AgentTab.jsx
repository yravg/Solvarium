import React, { useState, useRef, useEffect } from 'react';

const mono = "'IBM Plex Mono',monospace";
const card = { background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };

const KIND_COLORS = { wbs: '#7D5BA6', resource: '#3E7CB1', activity: '#2F6B4F', name: '#C88A2D' };

function Chip({ c }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', fontFamily: mono, fontSize: 9.5, fontWeight: 600, padding: '2px 7px', borderRadius: 10, background: '#F6F0E2', border: '1px solid #E4DAC4', color: KIND_COLORS[c.kind] || '#5C6B60', marginRight: 4 }}>{c.label}</span>
  );
}

function ProposalCard({ p, onDecide }) {
  const pending = p.status === 'pending';
  return (
    <div style={{ marginTop: 8, border: '1px solid ' + (p.status === 'accepted' ? '#BCD4C2' : p.status === 'rejected' ? '#E0D6C2' : '#D9482B'), borderRadius: 6, background: p.status === 'accepted' ? '#EFF5EE' : '#FFFDF8', overflow: 'hidden' }}>
      <div style={{ padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #EAE0CC' }}>
        <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 700, letterSpacing: '.1em', color: p.status === 'accepted' ? '#2F6B4F' : p.status === 'rejected' ? '#8A8264' : '#B4451F' }}>
          {p.edits.length} EDITS {p.status === 'pending' ? 'PROPOSED' : p.status.toUpperCase()}
        </span>
        <div style={{ flex: 1 }} />
        {pending ? (
          <>
            <button onClick={() => onDecide(p.t, true)} className="hv-flame" style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 14px', borderRadius: 5, border: 'none', background: '#D9482B', color: '#FFF3E8', cursor: 'pointer' }}>Accept</button>
            <button onClick={() => onDecide(p.t, false)} className="hv-paper" style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 12px', borderRadius: 5, border: '1px solid #C9BCA2', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>Reject</button>
          </>
        ) : null}
      </div>
      <div style={{ maxHeight: 180, overflowY: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 64px 20px 64px', gap: '0 8px', padding: '4px 10px', fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264', borderBottom: '1px solid #F0E8D6' }}>
          <span>ACTIVITY</span><span>FIELD</span><span style={{ textAlign: 'right' }}>BEFORE</span><span /><span style={{ textAlign: 'right' }}>AFTER</span>
        </div>
        {p.edits.map(e => (
          <div key={e.key} style={{ display: 'grid', gridTemplateColumns: '1fr 110px 64px 20px 64px', gap: '0 8px', padding: '3px 10px', fontFamily: mono, fontSize: 10.5, borderBottom: '1px solid #F6F0E2', alignItems: 'baseline' }}>
            <span style={{ color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: "'Space Grotesk',sans-serif", fontSize: 11.5 }}>{e.name}</span>
            <span style={{ color: '#8A8264' }}>{e.field}</span>
            <span style={{ textAlign: 'right', color: '#8A8264' }}>{e.before}</span>
            <span style={{ textAlign: 'center', color: '#B3A88C' }}>→</span>
            <span style={{ textAlign: 'right', color: '#B4451F', fontWeight: 700 }}>{e.after}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AgentTab({ v }) {
  const [input, setInput] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [acFrag, setAcFrag] = useState('');
  const inputRef = useRef(null);
  const threadRef = useRef(null);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [v.agMsgs.length, v.agBusy]);

  const onChange = (e) => {
    const val = e.target.value;
    setInput(val);
    const caret = e.target.selectionStart ?? val.length;
    const before = val.slice(0, caret);
    const m = before.match(/#([\w&./-]*)$/);
    if (m) { setAcFrag(m[1]); setAcOpen(true); } else setAcOpen(false);
  };
  const acPick = (ent) => {
    const el = inputRef.current;
    const caret = el ? (el.selectionStart ?? input.length) : input.length;
    const before = input.slice(0, caret).replace(/#([\w&./-]*)$/, ent.insert + ' ');
    setInput(before + input.slice(caret));
    setAcOpen(false);
    if (el) el.focus();
  };
  const send = () => { const t = input.trim(); if (!t) return; setInput(''); setAcOpen(false); v.onAgentSend(t); };
  const acList = v.agEntities.filter(en => en.label.toLowerCase().includes(acFrag.toLowerCase()) || en.insert.toLowerCase().includes(acFrag.toLowerCase())).slice(0, 9);

  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: '1fr 320px', gap: 12, padding: '12px 18px', minHeight: 0 }}>

      {/* Chat */}
      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: '1px solid #EAE0CC' }}>
          <span style={secLbl}>SCHEDULING AGENT</span>
          <span style={{ fontSize: 11.5, color: '#8A8264' }}>chat proposes deterministic edits — you accept, the engine replans</span>
          <div style={{ flex: 1 }} />
          <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.08em', padding: '3px 10px', borderRadius: 12, background: '#F6F0E2', color: v.agStatusColor }}>{v.agStatus}</span>
        </div>

        <div ref={threadRef} style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {v.agMsgs.length === 0 ? (
            <div style={{ margin: 'auto', maxWidth: 460, textAlign: 'center' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#16261F' }}>Ask about the schedule, or tell it what to change</div>
              <div style={{ fontSize: 12, lineHeight: 1.6, color: '#5C6B60', marginTop: 6 }}>The agent turns your message into a reviewable set of edits. Nothing changes until you press Accept — then CPM and AIRL replan instantly. Type # to mention an activity, WBS phase, or crew.</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 14 }}>
                {v.agExamples.map((ex, i) => (
                  <button key={'ex' + i} onClick={() => v.onAgentSend(ex)} className="hv-paper" style={{ fontSize: 12, padding: '7px 12px', borderRadius: 6, border: '1px solid #E0D6C2', background: '#FFFDF8', color: '#3E4B41', cursor: 'pointer', textAlign: 'left', fontFamily: mono }}>{ex}</button>
                ))}
              </div>
            </div>
          ) : null}
          {v.agMsgs.map(m => m.role === 'user' ? (
            <div key={m.key} style={{ alignSelf: 'flex-end', maxWidth: '72%', background: '#14332C', color: '#F2EBDD', borderRadius: '10px 10px 2px 10px', padding: '8px 12px', fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', animation: 'fadeIn .2s' }}>{m.text}</div>
          ) : (
            <div key={m.key} style={{ alignSelf: 'flex-start', maxWidth: '86%', animation: 'fadeIn .2s' }}>
              <div style={{ background: m.warn ? '#F7E9DC' : '#F6F0E2', border: '1px solid ' + (m.warn ? '#E4C4A4' : '#E4DAC4'), borderRadius: '10px 10px 10px 2px', padding: '8px 12px', fontSize: 12.5, lineHeight: 1.55, color: '#16261F', whiteSpace: 'pre-wrap' }}>
                {m.text}
                {m.chips.length ? <div style={{ marginTop: 6 }}>{m.chips.map(c => <Chip key={c.key} c={c} />)}</div> : null}
                {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} /> : null}
              </div>
              <div style={{ fontFamily: mono, fontSize: 8.5, color: '#B3A88C', marginTop: 2, paddingLeft: 2 }}>{m.mode}</div>
            </div>
          ))}
          {v.agBusy ? <div style={{ alignSelf: 'flex-start', fontFamily: mono, fontSize: 11, color: '#8A8264', animation: 'blinkDot 1s infinite' }}>thinking…</div> : null}
        </div>

        <div style={{ position: 'relative', padding: '10px 14px', borderTop: '1px solid #EAE0CC', display: 'flex', gap: 8 }}>
          {acOpen && acList.length ? (
            <div style={{ position: 'absolute', left: 14, bottom: 54, width: 380, maxHeight: 240, overflowY: 'auto', background: '#FFFDF8', border: '1px solid #D8CDB8', borderRadius: 8, boxShadow: '0 8px 28px rgba(20,40,32,.18)', zIndex: 20 }}>
              {acList.map(en => (
                <button key={en.key} onMouseDown={(e) => { e.preventDefault(); acPick(en); }} className="hv-paper" style={{ display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', textAlign: 'left', padding: '6px 10px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                  <span style={{ fontFamily: mono, fontSize: 9, fontWeight: 700, color: KIND_COLORS[en.kind], width: 58, flex: 'none', textTransform: 'uppercase' }}>{en.kind}</span>
                  <span style={{ fontSize: 12, color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{en.label}</span>
                  <span style={{ fontFamily: mono, fontSize: 9.5, color: '#8A8264', flex: 'none' }}>{en.detail}</span>
                </button>
              ))}
            </div>
          ) : null}
          <input
            ref={inputRef} value={input} onChange={onChange}
            onKeyDown={(e) => { if (e.key === 'Enter' && !acOpen) send(); if (e.key === 'Escape') setAcOpen(false); }}
            placeholder='e.g. Add 50% to the duration of all #Piling activities — type # to mention'
            style={{ flex: 1, fontSize: 12.5, padding: '9px 12px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F' }}
          />
          <button onClick={send} disabled={v.agBusy} className="hv-flame" style={{ fontSize: 12.5, fontWeight: 700, padding: '9px 20px', borderRadius: 6, border: 'none', background: v.agBusy ? '#C9BCA2' : '#D9482B', color: '#FFF3E8', cursor: v.agBusy ? 'default' : 'pointer' }}>Send</button>
        </div>
      </div>

      {/* Right rail */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>MODEL</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: '#3E4B41' }}>Local LLM (Ollama)</span>
              <button onClick={v.onAgOllamaToggle} style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 5, border: '1px solid ' + (v.agOllamaOn ? '#D9482B' : '#D8CDB8'), background: v.agOllamaOn ? '#D9482B' : 'transparent', color: v.agOllamaOn ? '#FFF3E8' : '#5C6B60', cursor: 'pointer' }}>{v.agOllamaOn ? 'on' : 'off'}</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: '#3E4B41' }}>Live train apply</span>
              <button onClick={v.onAgLiveTrainToggle} style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 5, border: '1px solid ' + (v.agLiveTrainOn ? '#2F6B4F' : '#D8CDB8'), background: v.agLiveTrainOn ? '#2F6B4F' : 'transparent', color: v.agLiveTrainOn ? '#F3F8F4' : '#5C6B60', cursor: 'pointer' }}>{v.agLiveTrainOn ? 'on' : 'off'}</button>
            </div>
            <div style={{ fontFamily: mono, fontSize: 10, color: '#5C6B60' }}>agent pack {v.agLiveTrainVersion}</div>
            {v.agOllamaOn ? (
              <>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11.5, color: '#5C6B60' }}>
                  URL
                  <input key={'u' + v.agOllamaUrl} defaultValue={v.agOllamaUrl} onBlur={v.onAgUrl} style={{ width: 170, fontSize: 11, padding: '4px 7px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F' }} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11.5, color: '#5C6B60' }}>
                  Model
                  <input key={'m' + v.agOllamaModel} defaultValue={v.agOllamaModel} onBlur={v.onAgModel} placeholder="first installed" style={{ width: 170, fontSize: 11, padding: '4px 7px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F' }} />
                </label>
              </>
            ) : null}
            <div style={{ fontSize: 10.5, lineHeight: 1.55, color: '#8A8264' }}>{v.agHealthNote}</div>
            <div style={{ fontSize: 10.5, lineHeight: 1.55, color: '#8A8264' }}>{v.agLiveTrainNote}</div>
          </div>
        </div>

        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>EXAMPLES</span></div>
          <div style={{ padding: '8px 12px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {v.agExamples.map((ex, i) => (
              <button key={'sx' + i} onClick={() => v.onAgentSend(ex)} className="hv-paper" style={{ fontSize: 11, padding: '6px 10px', borderRadius: 6, border: '1px solid #E0D6C2', background: '#FFFDF8', color: '#3E4B41', cursor: 'pointer', textAlign: 'left', fontFamily: mono, lineHeight: 1.4 }}>{ex}</button>
            ))}
          </div>
        </div>

        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 120, maxHeight: 300 }}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', flex: 'none' }}><span style={secLbl}>UPDATES</span></div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px 10px' }}>
            {v.agUpdates.length === 0 ? (
              <div style={{ fontSize: 11, color: '#9A9078', padding: '6px 0', lineHeight: 1.5 }}>Every schedule-changing event lands here: accepted proposals, leveling, optimizer runs, DCMA checks, data edits.</div>
            ) : v.agUpdates.map(u => (
              <div key={u.key} style={{ display: 'flex', gap: 7, alignItems: 'baseline', padding: '3.5px 0', borderBottom: '1px dotted #EAE0CC' }}>
                <span style={{ fontFamily: mono, fontSize: 8, fontWeight: 700, letterSpacing: '.06em', color: u.color, width: 52, flex: 'none' }}>{u.kind}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#3E4B41' }}>{u.title}</span>
                  {u.detail ? <span style={{ display: 'block', fontFamily: mono, fontSize: 9, color: '#8A8264', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.detail}</span> : null}
                </span>
                <span style={{ fontFamily: mono, fontSize: 8.5, color: '#B3A88C', flex: 'none' }}>{u.time}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ ...card, padding: '10px 12px', fontSize: 11.5, lineHeight: 1.6, color: '#5C6B60' }}>
          <strong style={{ color: '#3E4B41' }}>The model never edits the schedule.</strong> Your message (or the LLM's tool call) is resolved by a deterministic pipeline into a scoped filter + operation; you review the exact before → after values; Accept applies them and the engine replans — CPM instantly, and AIRL releveling if the plan was leveled. Lags and durations land on the engine's working-day grid.
        </div>
      </div>
    </div>
  );
}
