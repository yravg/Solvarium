import Rail from './Rail.jsx';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { busyStepsSearchEdit, greetingText, summaryLinkLine, editsProposedLine, editsAcceptedLine, estimatedImpactLine } from '../agent/wording.js';
import { splitHashPills } from '../agent/agent.js';
import BrainView from './BrainView.jsx';

const mono = "'IBM Plex Mono',monospace";
const card = { background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };
const KIND_COLORS = { wbs: '#7D5BA6', resource: '#3E7CB1', activity: '#2F6B4F', name: '#C88A2D', code: '#8B5E3C' };
const pillStyle = { display: 'inline-block', background: '#E8E4DC', borderRadius: 4, padding: '0 5px', margin: '0 1px', fontWeight: 600 };

function InlineHashes({ text }) {
  if (!text) return null;
  return (
    <>
      {splitHashPills(text).map((p, i) => (
        p.type === 'pill'
          ? <span key={'h' + i} style={pillStyle}>{p.value}</span>
          : <span key={'t' + i}>{p.value}</span>
      ))}
    </>
  );
}

function MatchBars({ matches }) {
  if (!matches || !matches.length) return null;
  return (
    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
      {matches.map((m, i) => (
        <div key={i} style={{ fontFamily: mono, fontSize: 10.5, color: '#5C6B60', background: '#F0EBE0', borderRadius: 4, padding: '4px 8px' }}>
          ▾ {m.count} items matching &quot;{m.label}&quot;
        </div>
      ))}
    </div>
  );
}

function RefChips({ refs }) {
  if (!refs || !refs.length) return null;
  return (
    <div style={{ marginTop: 7, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {refs.map(r => (
        <button key={r.key} type="button" className={'ref-chip ' + r.kind} onClick={r.onClick || undefined} disabled={!r.onClick} title={r.kind}>{r.label}</button>
      ))}
    </div>
  );
}

function ProposalCard({ p, onDecide }) {
  const pending = p.status === 'pending';
  const n = p.editCount != null ? p.editCount : (p.edits?.length || 0);
  const impactLine = pending && p.impact ? estimatedImpactLine(p.impact, p.impact.unit || 'd') : null;
  return (
    <div style={{ marginTop: 8, border: '1px solid ' + (p.status === 'accepted' ? '#BCD4C2' : p.status === 'rejected' ? '#E0D6C2' : '#D8CDB8'), borderRadius: 6, background: p.status === 'accepted' ? '#EFF5EE' : '#FFFDF8', overflow: 'hidden' }}>
      <div style={{ padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #EAE0CC' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: p.status === 'accepted' ? '#2F6B4F' : p.status === 'rejected' ? '#8A8264' : '#16261F' }}>
          {p.status === 'pending' ? editsProposedLine(n) : p.status === 'accepted' ? editsAcceptedLine(n) : `${n} Edits rejected`}
        </span>
        <div style={{ flex: 1 }} />
        {pending && p.expired ? <span style={{ fontSize: 10.5, color: '#8A8264' }}>Expired · from {p.from}</span> : pending ? (
          <>
            <button onClick={() => onDecide(p.t, false)} className="btn sm ghost">Reject</button>
            <button onClick={() => onDecide(p.t, true)} className="btn sm primary" style={{ boxShadow: 'none' }}>Accept</button>
          </>
        ) : null}
      </div>
      <MatchBars matches={p.matches} />
      {impactLine ? (
        <div style={{ padding: '6px 10px', fontFamily: mono, fontSize: 11, color: '#5C6B60', background: '#F6F0E2', borderBottom: '1px solid #EAE0CC' }}>
          {impactLine}{p.impact?.finishLabel ? ` · finish ${p.impact.finishLabel}` : ''}
        </div>
      ) : null}
      <div style={{ maxHeight: 180, overflowY: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,72px) 52px 16px 52px', gap: '0 6px', padding: '4px 10px', fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264', borderBottom: '1px solid #F0E8D6' }}>
          <span>ACTIVITY</span><span>FIELD</span><span style={{ textAlign: 'right' }}>BEFORE</span><span /><span style={{ textAlign: 'right' }}>AFTER</span>
        </div>
        {(p.edits || []).map(e => (
          <div key={e.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,72px) 52px 16px 52px', gap: '0 6px', padding: '3px 10px', fontFamily: mono, fontSize: 10.5, borderBottom: '1px solid #F6F0E2', alignItems: 'baseline' }}>
            <span style={{ color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: "'Space Grotesk',sans-serif", fontSize: 11.5 }}>{e.name}</span>
            <span style={{ color: '#8A8264', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.field}</span>
            <span style={{ textAlign: 'right', color: '#8A8264' }}>{e.before}</span>
            <span style={{ textAlign: 'center', color: '#B3A88C' }}>→</span>
            <span style={{ textAlign: 'right', color: '#B4451F', fontWeight: 700 }}>{e.after}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HashPicker({ groups, frag, onPick }) {
  const cols = [
    { key: 'activity', title: 'Activity' },
    { key: 'wbs', title: 'Wbs' },
    { key: 'code', title: 'Activity-Code' },
  ];
  const f = (frag || '').toLowerCase();
  return (
    <div style={{ position: 'absolute', left: 8, right: 8, bottom: 58, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 0, background: '#FFFDF8', border: '1px solid #D8CDB8', borderRadius: 8, boxShadow: '0 12px 40px rgba(20,40,32,.22)', zIndex: 30, maxHeight: 280, overflow: 'hidden', minWidth: 0 }}>
      {cols.map(col => {
        const list = (groups[col.key] || []).filter(en => !f || en.label.toLowerCase().includes(f) || en.insert.toLowerCase().includes(f)).slice(0, 12);
        return (
          <div key={col.key} style={{ borderRight: col.key !== 'code' ? '1px solid #EAE0CC' : 'none', minHeight: 120, maxHeight: 280, overflowY: 'auto' }}>
            <div style={{ padding: '8px 10px', fontFamily: mono, fontSize: 10, fontWeight: 700, letterSpacing: '.08em', color: '#8A8264', borderBottom: '1px solid #EAE0CC' }}>{col.title}</div>
            {list.length === 0 ? <div style={{ padding: 10, fontSize: 11, color: '#B3A88C' }}>—</div> : list.map(en => (
              <button key={en.key} onMouseDown={(e) => { e.preventDefault(); onPick(en); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12, color: '#16261F' }}>
                <span style={{ color: KIND_COLORS[en.kind] || '#5C6B60', fontWeight: 600 }}>{en.insert}</span>
                {en.detail ? <span style={{ display: 'block', fontSize: 10, color: '#8A8264', marginTop: 1 }}>{en.detail}</span> : null}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Thumbs({ msgKey, vote, onFeedback }) {
  if (!onFeedback) return null;
  return (
    <div style={{ display: 'inline-flex', gap: 4, marginTop: 6, alignItems: 'center' }}>
      <button type="button" title="Helpful" onClick={() => onFeedback(msgKey, 'up')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'up' ? '#2F6B4F' : '#E0D6C2'), background: vote === 'up' ? '#EFF5EE' : 'transparent', color: vote === 'up' ? '#2F6B4F' : '#8A8264', cursor: 'pointer' }}>👍</button>
      <button type="button" title="Not helpful" onClick={() => onFeedback(msgKey, 'down')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'down' ? '#B4451F' : '#E0D6C2'), background: vote === 'down' ? '#F7E9DC' : 'transparent', color: vote === 'down' ? '#B4451F' : '#8A8264', cursor: 'pointer' }}>👎</button>
    </div>
  );
}

export default function AgentTab({ v, compact = false }) {
  const [input, setInput] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [acFrag, setAcFrag] = useState('');
  const [stepIdx, setStepIdx] = useState(0);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const inputRef = useRef(null);
  const threadRef = useRef(null);
  const examplesWrapRef = useRef(null);
  const steps = useMemo(() => busyStepsSearchEdit(), []);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [v.agMsgs.length, v.agBusy, stepIdx]);

  // presets and "New" write the draft through v.agDraft; draftRev marks each write
  const seenDraftRev = useRef(v.agDraftRev);
  useEffect(() => {
    if (v.agDraftRev === seenDraftRev.current) return; // a fresh mount (drawer) does not inherit an old draft
    seenDraftRev.current = v.agDraftRev;
    if (v.agDraft != null) { setInput(v.agDraft); inputRef.current?.focus(); }
  }, [v.agDraftRev]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!v.agBusy) { setStepIdx(0); return; }
    const t = setInterval(() => setStepIdx(i => Math.min(i + 1, steps.length - 1)), 350);
    return () => clearInterval(t);
  }, [v.agBusy, steps.length]);

  useEffect(() => {
    if (!examplesOpen) return;
    const onDown = (e) => {
      if (examplesWrapRef.current && !examplesWrapRef.current.contains(e.target)) setExamplesOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setExamplesOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [examplesOpen]);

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
  const groups = v.agEntityGroups || { activity: [], wbs: [], code: [] };
  const scenarios = v.agScenarios || [];
  const inputHasHash = /#/.test(input);
  const isCompact = compact || !!v.ganttAgentSidebar;

  return (
    <div style={{
      height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden',
      display: 'grid',
      gridTemplateColumns: isCompact ? '1fr' : 'auto 1fr auto',
      gridTemplateRows: isCompact ? '1fr' : undefined,
      gap: isCompact ? 0 : 12,
      padding: isCompact ? 0 : '12px 18px',
      background: isCompact ? '#F2EBDD' : undefined,
    }}>
      {!isCompact ? (
        <Rail id="agent-left" side="left" label="TASK PRESETS" width={220}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, flex: 'none' }} data-testid="agent-presets">
            <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>TASK PRESETS</span></div>
            <input value={v.agPresetQuery || ''} onChange={v.onAgPresetQuery} placeholder="filter" className="rail-filter" />
            <div style={{ overflowY: 'auto', padding: '4px 6px 8px' }}>
              {(v.agPresets || []).map(p => (
                <button key={p.id} type="button" onClick={p.onClick} className={'preset' + (p.on ? ' on' : '')}>
                  <span className="preset-l">{p.label}</span>
                  <span className="preset-h">{p.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div style={{ ...card, padding: '10px 12px', flex: 'none' }}>
            <div style={secLbl}>REFERENCES</div>
            <div style={{ fontSize: 11, color: '#8A8264', marginTop: 6, lineHeight: 1.5 }}>
              {(v.agDraftRefs || []).length ? v.agDraftRefs.map((r, i) => <div key={i}><b style={{ color: KIND_COLORS[r.kind] || '#5C6B60' }}>{r.kind}</b> {r.label}</div>) : 'Entities the next request will read appear here. Every reply lists what it used.'}
            </div>
          </div>
        </div>
        </Rail>
      ) : null}
      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: isCompact ? 0 : card.borderRadius, border: isCompact ? 'none' : card.border, position: 'relative' }}>
        <div ref={examplesWrapRef} style={{ padding: isCompact ? '8px 10px 6px' : '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: isCompact ? 8 : 12, borderBottom: '1px solid #EAE0CC', flexWrap: 'wrap', position: 'relative', zIndex: examplesOpen ? 40 : undefined, flex: 'none' }}>
          <span style={{ fontSize: isCompact ? 13 : 15, fontWeight: 700, color: '#16261F' }}>AI agents</span>
          <button
            type="button"
            onClick={() => setExamplesOpen(o => !o)}
            aria-expanded={examplesOpen}
            aria-haspopup="dialog"
            title="Try examples"
            style={{
              fontSize: 11, fontWeight: 500, padding: '2px 0', border: 'none', background: 'transparent',
              color: examplesOpen ? '#2F6B4F' : '#8A8264', textDecoration: 'underline', textUnderlineOffset: 2,
              cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 1.2,
            }}
          >
            Try examples
          </button>
          {!isCompact ? (
            <span className="seg" style={{ marginLeft: 6 }}>
              <button type="button" className={'pill' + (v.agView !== 'network' ? ' on' : '')} onClick={() => v.onAgView('thread')}>Thread</button>
              <button type="button" className={'pill' + (v.agView === 'network' ? ' on' : '')} onClick={() => v.onAgView('network')}>Network</button>
            </span>
          ) : null}
          <div style={{ flex: 1 }} />
          <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.08em', padding: '3px 10px', borderRadius: 12, background: '#F6F0E2', color: v.agStatusColor }}>{v.agStatus}</span>
          {examplesOpen ? (
            <div
              role="dialog"
              aria-label="Try examples"
              style={{
                position: 'absolute', top: '100%', left: isCompact ? 8 : 12, right: isCompact ? 8 : 12, marginTop: 4,
                maxHeight: isCompact ? 260 : 320, overflowY: 'auto',
                background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8,
                boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.1em', color: '#8A8264' }}>TRY EXAMPLES</span>
                <div style={{ flex: 1 }} />
                <button
                  type="button"
                  onClick={() => setExamplesOpen(false)}
                  aria-label="Close examples"
                  style={{ fontSize: 14, lineHeight: 1, width: 22, height: 22, border: 'none', borderRadius: 4, background: 'transparent', color: '#8A8264', cursor: 'pointer', padding: 0 }}
                >
                  ×
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {(v.agExamples || []).map((ex, i) => (
                  <button
                    key={'ex' + i}
                    type="button"
                    onClick={() => { setExamplesOpen(false); v.onAgentSend(ex); }}
                    className="hv-paper"
                    style={{ fontSize: 12, padding: '7px 12px', borderRadius: 6, border: '1px solid #E0D6C2', background: '#FFFDF8', color: '#3E4B41', cursor: 'pointer', textAlign: 'left' }}
                  >
                    <InlineHashes text={ex} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {scenarios.length > 0 ? (
          <div style={{ padding: '8px 14px', borderBottom: '1px solid #EAE0CC', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', background: '#F6F0E2' }}>
            <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264' }}>SCENARIOS</span>
            {scenarios.map(s => (
              <button key={s.key} type="button" onClick={s.onClick}
                style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 12, border: '1px solid ' + (s.active ? '#6B4FA0' : '#D8CDB8'), background: s.active ? '#EDE6F5' : '#FFFDF8', color: s.active ? '#6B4FA0' : '#5C6B60', cursor: 'pointer' }}>
                {s.name}
              </button>
            ))}
            {v.onAgSetBaseline ? (
              <button type="button" onClick={v.onAgSetBaseline} title="Set Gantt Change baseline to current schedule"
                style={{ fontSize: 10.5, marginLeft: 'auto', padding: '3px 8px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#8A8264', cursor: 'pointer' }}>
                Set baseline
              </button>
            ) : null}
          </div>
        ) : null}

        {!isCompact && v.agView === 'network' ? (
          <div style={{ flex: 1, minHeight: 0 }}><BrainView graph={v.agGraph} onFocus={v.onAgFocus} /></div>
        ) : (
        <div ref={threadRef} style={{ flex: 1, overflowY: 'auto', padding: isCompact ? '10px 10px' : '12px 14px', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div style={{ alignSelf: 'flex-start', maxWidth: '90%' }}>
            <div style={{ fontSize: 11, color: '#8A8264', marginBottom: 4 }}>Schedule agent</div>
            <div style={{ background: '#F6F0E2', border: '1px solid #E4DAC4', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.55, color: '#16261F' }}>
              {greetingText()}
              <div style={{ marginTop: 6 }}>
                {summaryLinkLine()}{' '}
                <button type="button" onClick={() => setSummaryOpen(o => !o)} style={{ background: 'none', border: 'none', color: '#2F6B4F', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 12.5 }}>Click here to view.</button>
              </div>
              {summaryOpen && v.agSummaryText ? (
                <pre style={{ marginTop: 8, whiteSpace: 'pre-wrap', fontFamily: mono, fontSize: 10.5, color: '#3E4B41', background: '#FFFDF8', border: '1px solid #E4DAC4', borderRadius: 6, padding: 8, maxHeight: 160, overflow: 'auto' }}>{v.agSummaryText}</pre>
              ) : null}
            </div>
          </div>

          {v.agMsgs.map(m => m.role === 'user' ? (
            <div key={m.key} style={{ alignSelf: 'stretch' }}>
              <div style={{ fontSize: 11, color: '#8A8264', marginBottom: 4 }}>You</div>
              <div style={{ background: '#FFFDF8', border: '1px solid #E4DAC4', borderRadius: '10px 10px 2px 10px', padding: '8px 12px', fontSize: 12.5, lineHeight: 1.5, color: '#16261F', whiteSpace: 'pre-wrap' }}>
                <InlineHashes text={m.text} />
              </div>
            </div>
          ) : (
            <div key={m.key} style={{ alignSelf: 'stretch' }}>
              <div style={{ fontSize: 11, color: '#8A8264', marginBottom: 4 }}>Schedule agent{m.elapsed ? ` (${m.elapsed}s)` : ''}</div>
              <div style={{ background: m.warn ? '#F7E9DC' : '#F6F0E2', border: '1px solid ' + (m.warn ? '#E4C4A4' : '#E4DAC4'), borderRadius: '10px 10px 10px 2px', padding: '8px 12px', fontSize: 12.5, lineHeight: 1.55, color: '#16261F', whiteSpace: 'pre-wrap' }}>
                <InlineHashes text={m.text} />
                <MatchBars matches={m.matches} />
                {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} /> : null}
                {m.scenarioLine ? (
                  <div style={{ marginTop: 8, fontSize: 12 }}>
                    <span style={{ color: '#5C6B60' }}>Created scenario </span>
                    <span style={{ color: '#6B4FA0', fontWeight: 600 }}>{m.scenarioLine}</span>
                  </div>
                ) : null}
                <Thumbs msgKey={m.key} vote={m.feedback} onFeedback={v.onAgentFeedback} />
                <RefChips refs={m.refs} />
                {m.onFork ? <button type="button" onClick={m.onFork} className="fork-btn">Fork from here</button> : null}
              </div>
            </div>
          ))}

          {v.agBusy ? (
            <div style={{ alignSelf: 'stretch' }}>
              <div style={{ fontSize: 11, color: '#8A8264', marginBottom: 4 }}>Schedule agent (◔ {Math.max(1, stepIdx + 1)}s)</div>
              <div style={{ background: '#F6F0E2', border: '1px solid #E4DAC4', borderRadius: 8, padding: '10px 12px', fontSize: 12, color: '#5C6B60', lineHeight: 1.6 }}>
                {steps.slice(0, stepIdx + 1).map((s, i) => (
                  <div key={i} style={{ paddingLeft: Math.min(i, 4) * 10 }}>{s}</div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        )}

        <div data-testid="agent-composer" style={{ position: 'relative', padding: isCompact ? '8px 10px' : '10px 14px', borderTop: '1px solid #EAE0CC', flex: 'none' }}>
          {acOpen ? <HashPicker groups={groups} frag={acFrag} onPick={acPick} /> : null}
          {!isCompact ? (
            <div className="grants">
              <span style={secLbl}>PROJECTS</span>
              <span className="grant on">{v.agProjectCode || 'open project'}</span>
              {(v.agGrants || []).map(g => <span key={g.code} className="grant">{g.code}<button type="button" onClick={g.onRemove} aria-label={'remove ' + g.code}>×</button></span>)}
              {(v.agGrantOptions || []).length ? (
                <select className="grant-add" defaultValue="" onChange={v.onAgGrantAdd}><option value="">+ Project</option>{v.agGrantOptions.map(c => <option key={c} value={c}>{c}</option>)}</select>
              ) : null}
            </div>
          ) : null}
          {inputHasHash ? (
            <div style={{ fontSize: 11.5, color: '#5C6B60', marginBottom: 6, lineHeight: 1.45, padding: '4px 6px', background: '#F6F0E2', borderRadius: 5 }}>
              <InlineHashes text={input} />
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <button type="button" onClick={() => { setInput(s => s + (s.endsWith('#') ? '' : '#')); setAcOpen(true); setAcFrag(''); inputRef.current?.focus(); }}
              title="Mention Activity / WBS / Activity-Code"
              style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#B4451F', fontWeight: 800, cursor: 'pointer', flex: 'none' }}>#</button>
            <textarea
              ref={inputRef} value={input} onChange={onChange} rows={2}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !acOpen) { e.preventDefault(); send(); } if (e.key === 'Escape') setAcOpen(false); }}
              placeholder={isCompact ? 'Ask or instruct. Use # for activities/WBS.' : 'Ask questions or instruct the agents to edit the schedule. Use # to refer to activities, WBS, or activity codes.'}
              style={{ flex: 1, minWidth: 0, fontSize: 12.5, padding: '9px 12px', borderRadius: 8, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F', resize: 'none', fontFamily: 'inherit' }}
            />
            <button onClick={send} disabled={v.agBusy} className="btn primary" style={{ width: 44, height: 36, padding: 0, flex: 'none', opacity: v.agBusy ? 0.5 : 1 }}>↑</button>
          </div>
          {!isCompact ? (
            <div className="composer-bar">
              <label className="btn sm ghost" title="Attach a schedule file (.xer, Spider .json, .xlsx, .sm)">📎<input type="file" hidden onChange={v.onAgAttach} /></label>
              <select className="grant-add" value={v.agProvider} onChange={v.onAgProvider}><option value="rules">Rules</option><option value="llm">Local LLM</option></select>
              {v.agProvider === 'llm' ? <input key={'m' + v.agOllamaModel} defaultValue={v.agOllamaModel} onBlur={v.onAgModel} className="rail-filter" style={{ width: 150, margin: 0 }} placeholder="model" /> : null}
              <div style={{ flex: 1 }} />
              <button type="button" className="btn sm ghost" onClick={() => v.onAgCopyPrompt(input)}>Copy prompt</button>
              <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>New</button>
              <button type="button" className="btn sm ghost" onClick={() => setInput('')}>Clear</button>
              <button type="button" className="btn sm primary" onClick={send} disabled={v.agBusy}>Send ▶</button>
            </div>
          ) : null}
        </div>
      </div>

      {!isCompact ? (<Rail id="agent-right" side="right" label="HISTORY" width={280}>
      <div style={{
        display: 'flex',
        flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto',
      }}>
        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 200, flex: '1 1 40%' }} data-testid="agent-history">
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={secLbl}>HISTORY</span><div style={{ flex: 1 }} />
            <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>+ New</button>
          </div>
          <input value={v.agSessionQuery || ''} onChange={v.onAgSessionQuery} placeholder="search chats…" className="rail-filter" />
          <div style={{ padding: '4px 12px', fontSize: 11, fontWeight: 600, color: '#5C6B60' }}>Chats ({v.agSessionCount || 0})</div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {(v.agSessions || []).map(g => (
              <div key={g.label}>
                <div className="hist-group">{g.label}</div>
                {g.items.map(s => (
                  <div key={s.id} className={'hist-row' + (s.active ? ' on' : '')} onClick={s.onOpen}>
                    <span className="hist-title">{s.title}</span>
                    <span className="hist-meta">{s.meta}</span>
                    <button type="button" className="hist-x" aria-label="Delete chat" onClick={(e) => { e.stopPropagation(); s.onDelete(); }}>×</button>
                  </div>
                ))}
              </div>
            ))}
            {!(v.agSessions || []).length ? <div style={{ padding: 12, fontSize: 11, color: '#9A9078' }}>No chats yet.</div> : null}
          </div>
        </div>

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
                  <input key={'m' + v.agOllamaModel} defaultValue={v.agOllamaModel} onBlur={v.onAgModel} placeholder="scheduling-agent-3b" style={{ width: 170, fontSize: 11, padding: '4px 7px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F' }} />
                </label>
              </>
            ) : null}
            <div style={{ fontSize: 10.5, lineHeight: 1.55, color: '#8A8264' }}>{v.agHealthNote}</div>
            <div style={{ fontSize: 10.5, lineHeight: 1.55, color: '#8A8264' }}>{v.agLiveTrainNote}</div>
          </div>
        </div>

        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 120, maxHeight: 300 }}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', flex: 'none' }}><span style={secLbl}>UPDATES</span></div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px 10px' }}>
            {v.agUpdates.length === 0 ? (
              <div style={{ fontSize: 11, color: '#9A9078', padding: '6px 0', lineHeight: 1.5 }}>Accepted proposals, scenarios, leveling, optimizer, DCMA.</div>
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

      </div>
      </Rail>) : null}
    </div>
  );
}
