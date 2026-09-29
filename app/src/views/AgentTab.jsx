import Rail from './Rail.jsx';
import React, { useState, useRef, useEffect } from 'react';
import { greetingText, summaryLinkLine, editsProposedLine, editsAcceptedLine, estimatedImpactLine } from '../agent/wording.js';
import { formatAgentTime } from '../agent/steps.js';
import { templateGroups } from '../agent/templates.js';
// splitHashPills stays the single source of #pill parsing (via AgentBits.InlineHashes)
import { InlineHashes, AgentAvatar, Markdown, ProcessingSteps, MatchRows } from './AgentBits.jsx';
import MentionInput from './MentionInput.jsx';
import BrainView from './BrainView.jsx';
import ScheduleBuilder from './ScheduleBuilder.jsx';
import AuditLogView from './AuditLogView.jsx';
import { tr } from '../i18n/index.js';

const mono = "'IBM Plex Mono',monospace";
const card = { background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };
const KIND_COLORS = { wbs: '#7D5BA6', resource: '#3E7CB1', activity: '#2F6B4F', name: '#C88A2D', code: '#8B5E3C' };
const pillSel = { fontSize: 11, padding: '3px 8px', borderRadius: 14, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#3E4B41', maxWidth: 190, fontFamily: 'inherit' };
const COLLAPSE_KEY = 'airl.agent.composer.collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
const plainText = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^#{1,6}\s+/gm, '');
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch { /* clipboard blocked */ } };

/** Kit-style assistant toolbar: Copy · Copy MD · Fork, 75 % opacity until hover. */
function MsgTools({ m }) {
  return (
    <div className="msg-tools">
      <button type="button" onClick={() => copy(plainText(m.text))} title="Copy as plain text">Copy</button>
      <button type="button" onClick={() => copy(m.text || '')} title="Copy as Markdown">Copy MD</button>
      {m.onFork ? <button type="button" onClick={m.onFork} title="Start a new chat from this reply">Fork</button> : null}
      {m.onRerun ? <button type="button" onClick={m.onRerun} title={tr('agent.rerun_hint')} data-testid="agent-rerun">{tr('agent.rerun')}</button> : null}
    </div>
  );
}

function HistorySection({ sec }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button type="button" className="hist-sec" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span style={{ transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform .15s', display: 'inline-block' }}>▾</span> {sec.label} ({sec.count})
      </button>
      {open ? sec.groups.map(g => (
        <div key={g.label}>
          <div className="hist-group">{g.label}</div>
          {g.items.map(s => (
            <div key={s.id} className={'hist-row' + (s.active ? ' on' : '')} onClick={s.onOpen}>
              <span className="hist-title">{s.title}</span>
              <span className="hist-meta">{s.meta}</span>
              <button type="button" className="hist-x" aria-label={'Delete chat: ' + s.title} onClick={(e) => { e.stopPropagation(); s.onDelete(); }}>×</button>
            </div>
          ))}
        </div>
      )) : null}
      {open && !sec.count ? <div style={{ padding: '2px 12px 8px', fontSize: 11, color: '#9A9078' }}>{sec.key === 'tasks' ? 'Task presets start here.' : 'No chats yet.'}</div> : null}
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

const editGrid = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,72px) 52px 16px 52px', gap: '0 6px' };

/** PlanLab-style proposal: collapsible "✓ N Edits proposed ▾" row, impact line, edits table, Accept/Reject + Scenario footer. */
function ProposalCard({ p, onDecide, onFocus }) {
  const [open, setOpen] = useState(false);
  const pending = p.status === 'pending';
  const n = p.editCount != null ? p.editCount : (p.edits?.length || 0);
  const impactLine = pending && p.impact ? estimatedImpactLine(p.impact, p.impact.unit || 'd') : null;
  const tone = p.status === 'accepted' ? '#2F6B4F' : p.status === 'rejected' ? '#8A8264' : '#16261F';
  const firstId = (p.edits || []).map(e => e.activityId || e.id).find(Boolean);
  return (
    <div data-testid="agent-proposal" style={{ marginTop: 8, border: '1px solid ' + (p.status === 'accepted' ? '#BCD4C2' : p.status === 'rejected' ? '#E0D6C2' : '#D8CDB8'), borderRadius: 6, background: p.status === 'accepted' ? '#EFF5EE' : '#FFFDF8', overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, padding: '7px 10px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
        <span style={{ color: p.status === 'rejected' ? '#B3A88C' : '#2F6B4F', fontSize: 12 }}>{p.status === 'rejected' ? '×' : '✓'}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: tone, flex: 1 }}>
          {p.status === 'pending' ? editsProposedLine(n) : p.status === 'accepted' ? editsAcceptedLine(n) : `${n} Edits rejected`}
        </span>
        {pending && p.expired ? <span style={{ fontSize: 10.5, color: '#8A8264' }}>Expired · from {p.from}</span> : null}
        <span style={{ color: '#8A8264', fontSize: 11, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▾</span>
      </button>
      {impactLine ? (
        <div style={{ padding: '5px 10px', fontFamily: mono, fontSize: 11, color: '#5C6B60', background: '#F6F0E2', borderTop: '1px solid #EAE0CC' }}>
          {impactLine}{p.impact?.finishLabel ? ` · finish ${p.impact.finishLabel}` : ''}
        </div>
      ) : null}
      {open ? (
        <div style={{ maxHeight: 220, overflowY: 'auto', borderTop: '1px solid #EAE0CC' }}>
          {p.summary ? <div style={{ padding: '6px 10px', fontSize: 11.5, color: '#3E4B41', lineHeight: 1.5, borderBottom: '1px solid #F0E8D6' }}><InlineHashes text={p.summary} /></div> : null}
          <div style={{ ...editGrid, padding: '4px 10px', fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264', borderBottom: '1px solid #F0E8D6' }}>
            <span>ACTIVITY</span><span>FIELD</span><span style={{ textAlign: 'right' }}>BEFORE</span><span /><span style={{ textAlign: 'right' }}>AFTER</span>
          </div>
          {(p.edits || []).map(e => (
            <div key={e.key} style={{ ...editGrid, padding: '3px 10px', fontFamily: mono, fontSize: 10.5, borderBottom: '1px solid #F6F0E2', alignItems: 'baseline' }}>
              <span style={{ color: '#16261F', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: "'Space Grotesk',sans-serif", fontSize: 11.5 }}>{e.name}</span>
              <span style={{ color: '#8A8264', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.field}</span>
              <span style={{ textAlign: 'right', color: '#8A8264' }}>{e.before}</span>
              <span style={{ textAlign: 'center', color: '#B3A88C' }}>→</span>
              <span style={{ textAlign: 'right', color: '#B4451F', fontWeight: 700 }}>{e.after}</span>
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderTop: '1px solid #EAE0CC' }}>
        {pending && !p.expired ? (
          <>
            <button onClick={() => onDecide(p.t, true)} className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="agent-accept">Accept</button>
            <button onClick={() => onDecide(p.t, false)} className="btn sm ghost">Reject</button>
          </>
        ) : null}
        {firstId && onFocus ? <button type="button" onClick={() => onFocus(firstId)} className="btn sm ghost" title="Select the first edited activity on the Gantt">Gantt</button> : null}
        <div style={{ flex: 1 }} />
        <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264' }}>SCENARIO</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: '#6B4FA0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }}>{p.scenarioName || (pending ? 'Pending review' : 'Agent edits')}</span>
      </div>
    </div>
  );
}

/** Catalog of query templates (PlanLab "templates" help); click an example to send it. */
function TemplatesCard({ onSend, onClose, compact }) {
  const [q, setQ] = useState('');
  const f = q.toLowerCase();
  const groups = templateGroups()
    .map(g => ({ ...g, items: g.items.filter(t => !f || t.id.includes(f) || t.description.toLowerCase().includes(f)) }))
    .filter(g => g.items.length);
  return (
    <div role="dialog" aria-label="Query templates" data-testid="agent-templates"
      style={{ position: 'absolute', top: '100%', left: compact ? 8 : 12, right: compact ? 8 : 12, marginTop: 4, maxHeight: compact ? 300 : 400, overflowY: 'auto', background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8, boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.1em', color: '#8A8264' }}>QUERY TEMPLATES</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="filter" className="rail-filter" style={{ margin: 0, flex: 1 }} autoFocus />
        <button type="button" onClick={onClose} aria-label="Close templates" style={{ fontSize: 14, lineHeight: 1, width: 22, height: 22, border: 'none', borderRadius: 4, background: 'transparent', color: '#8A8264', cursor: 'pointer', padding: 0 }}>×</button>
      </div>
      {groups.map(g => (
        <div key={g.category} style={{ marginBottom: 8 }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: '#5C6B60', padding: '4px 0' }}>{g.label.toUpperCase()} · {g.items.length}</div>
          {g.items.map(t => (
            <button key={t.id} type="button" onClick={() => onSend(t.examples[0] || t.id)} className="hv-paper" title={t.scopeRules}
              style={{ display: 'grid', gridTemplateColumns: 'minmax(0,150px) 1fr', gap: 8, width: '100%', textAlign: 'left', padding: '4px 8px', border: 'none', borderRadius: 5, background: 'transparent', cursor: 'pointer', alignItems: 'baseline', fontFamily: 'inherit' }}>
              <span style={{ fontFamily: mono, fontSize: 10.5, color: '#2F6B4F', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.id}</span>
              <span style={{ fontSize: 11, color: '#3E4B41', lineHeight: 1.4 }}>
                {t.description}
                {t.examples[0] ? <span style={{ display: 'block', color: '#8A8264', fontSize: 10.5 }}><InlineHashes text={t.examples[0]} /></span> : null}
              </span>
            </button>
          ))}
        </div>
      ))}
      {!groups.length ? <div style={{ fontSize: 11, color: '#9A9078', padding: 6 }}>No template matches.</div> : null}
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
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = () => setCollapsed(c => { try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* storage blocked */ } return !c; });
  const inputRef = useRef(null);
  const threadRef = useRef(null);
  const examplesWrapRef = useRef(null);

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [v.agMsgs.length, v.agBusy]);
  useEffect(() => {
    if (!v.agBusy || !threadRef.current) return;
    const id = setInterval(() => { if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; }, 400);
    return () => clearInterval(id);
  }, [v.agBusy]);

  // presets and "New" write the draft through v.agDraft; draftRev marks each write
  const seenDraftRev = useRef(v.agDraftRev);
  useEffect(() => {
    if (v.agDraftRev === seenDraftRev.current) return; // a fresh mount (drawer) does not inherit an old draft
    seenDraftRev.current = v.agDraftRev;
    if (v.agDraft != null) { setInput(v.agDraft); inputRef.current?.focus(); }
  }, [v.agDraftRev]); // eslint-disable-line react-hooks/exhaustive-deps

  const anyOpen = examplesOpen || templatesOpen;
  useEffect(() => {
    if (!anyOpen) return;
    const close = () => { setExamplesOpen(false); setTemplatesOpen(false); };
    const onDown = (e) => { if (examplesWrapRef.current && !examplesWrapRef.current.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anyOpen]);

  const send = () => { const t = input.trim(); if (!t) return; setInput(''); v.onAgentSend(t); };
  const sendText = (t) => { setExamplesOpen(false); setTemplatesOpen(false); v.onAgentSend(t); };
  const groups = v.agEntityGroups || { activity: [], wbs: [], code: [] };
  const scenarios = v.agScenarios || [];
  const isCompact = compact || !!v.ganttAgentSidebar;
  const examples = v.agExamples || [];
  const chat = v.agChat || { value: 'rules', options: [], models: [] };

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
          {(v.agAnalysisPresets || []).length ? (
            <div style={{ ...card, display: 'flex', flexDirection: 'column', flex: 'none' }} data-testid="agent-analysis-presets">
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>{tr('agent.analysis_presets')}</span></div>
              <div style={{ padding: '4px 6px 8px' }}>
                {v.agAnalysisPresets.map(p => (
                  <button key={p.id} type="button" onClick={p.onClick} className="preset" disabled={v.agBusy}>
                    <span className="preset-l">{p.label}</span>
                    <span className="preset-h">{p.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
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
        {building ? <ScheduleBuilder b={v.builder} onClose={() => setBuilding(false)} /> : null}
        {auditOpen ? <AuditLogView project={v.agProjectCode} onClose={() => setAuditOpen(false)} /> : null}
        <div ref={examplesWrapRef} style={{ padding: isCompact ? '8px 10px 6px' : '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: isCompact ? 8 : 12, borderBottom: '1px solid #EAE0CC', flexWrap: 'wrap', position: 'relative', zIndex: anyOpen ? 40 : undefined, flex: 'none' }}>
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
          <button
            type="button"
            onClick={() => { setTemplatesOpen(o => !o); setExamplesOpen(false); }}
            aria-expanded={templatesOpen}
            aria-haspopup="dialog"
            title="Query templates the agent understands"
            style={{
              fontSize: 11, fontWeight: 500, padding: '2px 0', border: 'none', background: 'transparent',
              color: templatesOpen ? '#2F6B4F' : '#8A8264', textDecoration: 'underline', textUnderlineOffset: 2,
              cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 1.2,
            }}
          >
            Templates
          </button>
          <button type="button" onClick={() => setBuilding(true)} data-testid="agent-build" className="pill on" style={{ fontSize: 11 }}>{tr('builder.open_btn')}</button>
          <button type="button" onClick={() => setAuditOpen(true)} data-testid="agent-audit" className="pill" style={{ fontSize: 11 }}>{tr('audit.open_btn')}</button>
          {templatesOpen ? <TemplatesCard compact={isCompact} onSend={sendText} onClose={() => setTemplatesOpen(false)} /> : null}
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
                    onClick={() => sendText(ex)}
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8A8264', marginBottom: 4 }}><AgentAvatar size={18} />Schedule agent</div>
            <div style={{ background: '#F6F0E2', border: '1px solid #E4DAC4', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.55, color: '#16261F' }}>
              {greetingText()}
              <div style={{ marginTop: 6 }}>
                <button type="button" onClick={() => setSummaryOpen(o => !o)} data-testid="agent-summary-toggle" aria-expanded={summaryOpen} style={{ background: 'none', border: 'none', color: '#2F6B4F', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 12.5, fontWeight: 600 }}>{summaryLinkLine()} {summaryOpen ? '▾' : '▸'}</button>
              </div>
              {summaryOpen && v.agSummaryText ? (
                <pre style={{ marginTop: 8, whiteSpace: 'pre-wrap', fontFamily: mono, fontSize: 10.5, color: '#3E4B41', background: '#FFFDF8', border: '1px solid #E4DAC4', borderRadius: 6, padding: 8, maxHeight: 160, overflow: 'auto' }}>{v.agSummaryText}</pre>
              ) : null}
              {v.agMsgs.length === 0 && examples.length ? (
                <div style={{ marginTop: 10, borderTop: '1px dashed #E4DAC4', paddingTop: 8 }} data-testid="agent-inline-examples">
                  <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: '#8A8264', marginBottom: 5 }}>TRY ASKING</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {examples.slice(0, isCompact ? 4 : 6).map((ex, i) => (
                      <button key={'iex' + i} type="button" onClick={() => sendText(ex)} className="hv-paper"
                        style={{ fontSize: 12, padding: '5px 10px', borderRadius: 6, border: '1px solid #E4DAC4', background: '#FFFDF8', color: '#3E4B41', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                        <InlineHashes text={ex} />
                      </button>
                    ))}
                  </div>
                </div>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8A8264', marginBottom: 4 }}>
                <AgentAvatar size={18} />
                <span>Schedule agent</span>
                <span style={{ fontFamily: mono, fontSize: 10, color: '#B3A88C' }}>{formatAgentTime(m.t, m.elapsedMs)}</span>
                {m.mode && m.mode.startsWith('llm:') ? <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.06em', padding: '1px 6px', borderRadius: 8, background: '#F6F0E2', color: '#8A8264' }}>LLM</span> : null}
              </div>
              <div style={{ background: m.warn ? '#F7E9DC' : '#F6F0E2', border: '1px solid ' + (m.warn ? '#E4C4A4' : '#E4DAC4'), borderRadius: '10px 10px 10px 2px', padding: '8px 12px', fontSize: 12.5, lineHeight: 1.55, color: '#16261F' }}>
                <ProcessingSteps steps={m.steps} compact={isCompact} />
                <Markdown text={m.text} />
                <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} />
                {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} /> : null}
                {m.scenarioLine ? (
                  <div style={{ marginTop: 8, fontSize: 12 }}>
                    <span style={{ color: '#5C6B60' }}>Created scenario </span>
                    <span style={{ color: '#6B4FA0', fontWeight: 600 }}>{m.scenarioLine}</span>
                  </div>
                ) : null}
                <Thumbs msgKey={m.key} vote={m.feedback} onFeedback={v.onAgentFeedback} />
                <RefChips refs={m.refs} />
              </div>
              {m.text ? <MsgTools m={m} /> : null}
            </div>
          ))}

          {v.agBusy ? (
            <div style={{ alignSelf: 'stretch' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#8A8264', marginBottom: 4 }}><AgentAvatar size={18} />Schedule agent <span style={{ animation: 'blinkDot 1s infinite' }}>●</span></div>
              <div data-testid="agent-busy" style={{ background: '#F6F0E2', border: '1px solid #E4DAC4', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12, color: '#5C6B60', lineHeight: 1.6 }}>
                <ProcessingSteps steps={v.agBusySteps} active compact={isCompact} />
              </div>
            </div>
          ) : null}
        </div>
        )}

        <div data-testid="agent-composer" className={'composer-wrap' + (isCompact ? ' compact' : '')}>
          {!isCompact ? (
            <button type="button" className="composer-collapse" onClick={toggleCollapsed} aria-expanded={!collapsed}>{collapsed ? '▴ Expand' : '▾ Collapse'}</button>
          ) : null}
          {!isCompact && collapsed ? (
            <button type="button" className="composer-card collapsed" onClick={toggleCollapsed}>
              <span style={{ color: '#8A8264', fontSize: 12 }}>{input ? input.slice(0, 90) : 'Ask or instruct the agent… (click to expand)'}</span>
            </button>
          ) : (
          <div className="composer-card">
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
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <button type="button" onClick={() => { setInput(s => (s.endsWith('#') ? s : (s && !/\s$/.test(s) ? s + ' #' : s + '#'))); inputRef.current?.focus(); }}
              title="Mention Activity / WBS / Activity-Code"
              style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#B4451F', fontWeight: 800, cursor: 'pointer', flex: 'none' }}>#</button>
            <MentionInput
              value={input} onChange={setInput} onSubmit={send} disabled={false}
              groups={groups} compact={isCompact} inputRef={inputRef}
              placeholder={isCompact ? 'Ask or instruct. Use # for activities/WBS.' : 'Ask questions or instruct the agents to edit the schedule. Use # to refer to activities, WBS, or activity codes. Drop a schedule file here to import it.'}
            />
            {isCompact ? <button onClick={send} disabled={v.agBusy} className="btn primary" style={{ width: 44, height: 36, padding: 0, flex: 'none', opacity: v.agBusy ? 0.5 : 1 }}>↑</button> : null}
          </div>
          {!isCompact ? (
            <div className="composer-bar">
              <label className="btn sm ghost" title={tr('import.attach_title')}>📎<input type="file" hidden accept=".xer,.XER,.xml,.XML,.json,.xlsx,.xlsm,.sm,.SM,.txt" onChange={v.onAgAttach} data-testid="agent-attach" /></label>
              <label className="pill-field">Provider
                <select value={chat.value} onChange={e => chat.onProvider(e.target.value)} style={pillSel} data-testid="agent-model-provider">
                  {chat.options.map(o => <option key={o.id} value={o.id} disabled={!o.ok}>{o.label}</option>)}
                </select>
              </label>
              {chat.value !== 'rules' && chat.models.length ? (
                <label className="pill-field">Model
                  <select value={chat.model} onChange={e => chat.onModel(e.target.value)} style={pillSel}>
                    {chat.models.map(id => <option key={id} value={id}>{id}</option>)}
                  </select>
                </label>
              ) : null}
              <div style={{ flex: 1 }} />
              <button type="button" className="btn sm ghost" onClick={() => v.onAgCopyPrompt(input)}>Copy prompt</button>
              {v.onAgSaveChat ? <button type="button" className="btn sm ghost" onClick={v.onAgSaveChat} disabled={!v.agMsgs.length} title="Download this chat as Markdown">Save .md</button> : null}
              <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>New</button>
              <button type="button" className="btn sm ghost" onClick={() => setInput('')}>Clear</button>
              <button type="button" className="btn sm primary send-pill" onClick={send} disabled={v.agBusy}>Send ▶</button>
            </div>
          ) : null}
          </div>
          )}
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
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {(v.agHistory || []).map(sec => <HistorySection key={sec.key} sec={sec} />)}
          </div>
        </div>

        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={secLbl}>MODEL</span><div style={{ flex: 1 }} />
            <button type="button" className="btn sm ghost" onClick={v.onAgOpenModels} data-testid="agent-open-models">Set up models →</button>
          </div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontFamily: mono, fontSize: 10, color: v.agStatusColor }}>{v.agStatus}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: '#3E4B41' }}>Live train apply</span>
              <button onClick={v.onAgLiveTrainToggle} style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 5, border: '1px solid ' + (v.agLiveTrainOn ? '#2F6B4F' : '#D8CDB8'), background: v.agLiveTrainOn ? '#2F6B4F' : 'transparent', color: v.agLiveTrainOn ? '#F3F8F4' : '#5C6B60', cursor: 'pointer' }}>{v.agLiveTrainOn ? 'on' : 'off'}</button>
            </div>
            <div style={{ fontFamily: mono, fontSize: 10, color: '#5C6B60' }}>agent pack {v.agLiveTrainVersion}</div>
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
