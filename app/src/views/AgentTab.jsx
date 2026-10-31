import Rail from './Rail.jsx';
import React, { useState, useRef, useEffect } from 'react';
import { editsProposedLine, editsAcceptedLine, estimatedImpactLine } from '../agent/wording.js';
import { formatAgentTime, CHAT_MODES } from '../agent/steps.js';
import { pillLabels } from '../agent/mentions.js';
import { templateGroups } from '../agent/templates.js';
// splitHashPills stays the single source of #pill parsing (via AgentBits.InlineHashes)
import { InlineHashes, PillLabels, AgentAvatar, Markdown, ProcessingSteps, MatchRows } from './AgentBits.jsx';
import MentionInput from './MentionInput.jsx';
import BrainView from './BrainView.jsx';
import ScheduleBuilder from './ScheduleBuilder.jsx';
import AuditLogView from './AuditLogView.jsx';
import LazyBoundary from './LazyBoundary.jsx';
import { tr } from '../i18n/index.js';
import { PRESETS, fillPreset } from '../agent/presets.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { modelLabel } from '../agent/models.js';
import { canEdit, useRole } from '../projects/role.js';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };
const KIND_COLORS = { wbs: '#7D5BA6', resource: '#3E7CB1', activity: '#2F6B4F', name: '#C88A2D', code: '#8B5E3C' };
const pillSel = { fontSize: 11, padding: '3px 8px', borderRadius: 14, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text-2)', maxWidth: 190, fontFamily: 'inherit' };
const COLLAPSE_KEY = 'airl.agent.composer.collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
const plainText = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^#{1,6}\s+/gm, '');
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch { /* clipboard blocked */ } };

/** Kit-style assistant toolbar: Copy · Copy MD · Fork, 75 % opacity until hover. */
export function MsgTools({ m }) {
  return (
    <div className="msg-tools">
      <button type="button" onClick={() => copy(plainText(m.text))} title={tr('agenttab.copy_as_plain_text')}>{tr('agenttab.copy')}</button>
      <button type="button" onClick={() => copy(m.text || '')} title={tr('agenttab.copy_as_markdown')}>{tr('agenttab.copy_md')}</button>
      {m.onFork ? <button type="button" onClick={m.onFork} title={tr('agenttab.start_a_new_chat_from_this_reply')}>{tr('agenttab.fork')}</button> : null}
      {m.onRerun ? <button type="button" onClick={m.onRerun} title={tr('agent.rerun_hint')} data-testid="agent-rerun">{tr('agent.rerun')}</button> : null}
    </div>
  );
}

export function HistorySection({ sec }) { // also the dock's history list (DockAgent.jsx); a row with onFork shows a Fork button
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
              {s.active
                ? <input key={s.tags.join()} className="hist-tags" defaultValue={s.tags.join(', ')} placeholder={tr('agenttab.tags')} aria-label={tr('agenttab.tags')} maxLength={200}
                    onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { if (e.target.value !== s.tags.join(', ')) s.onTags(e.target.value); }} />
                : s.tags.length ? <span className="hist-meta hist-tags">{s.tags.map(x => '#' + x).join(' ')}</span> : null}
              {s.onFork ? <button type="button" className="hist-f" title={tr('agenttab.start_a_new_chat_from_this_reply')} aria-label={tr('agenttab.fork') + ': ' + s.title} onClick={(e) => { e.stopPropagation(); s.onFork(); }}>{tr('agenttab.fork')}</button> : null}
              <button type="button" className="hist-x" aria-label={tr('agenttab.delete_chat', { title: s.title })} onClick={(e) => { e.stopPropagation(); s.onDelete(); }}>×</button>
            </div>
          ))}
        </div>
      )) : null}
      {open && !sec.count ? <div style={{ padding: '2px 12px 8px', fontSize: 11, color: '#8F8F8F' }}>{sec.key === 'tasks' ? tr('agenttab.task_presets_start_here') : tr('agenttab.no_chats_yet')}</div> : null}
    </div>
  );
}

export function RefChips({ refs }) {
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
export function ProposalCard({ p, onDecide, onFocus, bare }) { // bare: the dock shows Accept / Reject in the mock's Proposal box, this is the rest
  const [open, setOpen] = useState(false);
  const pending = p.status === 'pending';
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer sees no Accept
  const n = p.editCount != null ? p.editCount : (p.edits?.length || 0);
  const impactLine = pending && p.impact ? estimatedImpactLine(p.impact, p.impact.unit || 'd') : null;
  const tone = p.status === 'accepted' ? '#2F6B4F' : p.status === 'rejected' ? '#6B6B6B' : '#171717';
  const firstId = (p.edits || []).map(e => e.activityId || e.id).find(Boolean);
  return (
    <div data-testid={bare ? 'agent-proposal-more' : 'agent-proposal'} style={{ marginTop: 8, border: '1px solid ' + (p.status === 'accepted' ? '#BCD4C2' : p.status === 'rejected' ? '#E5E5E5' : '#D4D4D4'), borderRadius: 6, background: p.status === 'accepted' ? '#EFF5EE' : '#FFFDF8', overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, padding: '7px 10px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
        <span style={{ color: p.status === 'rejected' ? '#A3A3A3' : '#2F6B4F', fontSize: 12 }}>{p.status === 'rejected' ? '×' : '✓'}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: tone, flex: 1 }}>
          {p.status === 'pending' ? editsProposedLine(n) : p.status === 'accepted' ? editsAcceptedLine(n) : tr('agenttab.edits_rejected', { n })}
        </span>
        {pending && p.expired ? <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('agenttab.expired_from', { from: p.from })}</span> : null}
        <span style={{ color: 'var(--muted)', fontSize: 11, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▾</span>
      </button>
      {impactLine ? (
        <div style={{ padding: '5px 10px', fontFamily: mono, fontSize: 11, color: 'var(--muted)', background: 'var(--card)', borderTop: '1px solid var(--line)' }}>
          {impactLine}{p.impact?.finishLabel ? tr('agenttab.finish', { finishLabel: p.impact.finishLabel }) : ''}{p.impact?.plan ? tr('agenttab.impact_vs_plan', { plan: p.impact.plan, before: p.impact.cpm.before, after: p.impact.cpm.after, delta: (p.impact.cpm.delta >= 0 ? '+' : '−') + Math.abs(p.impact.cpm.delta), unit: p.impact.unit || 'd' }) : ''}
        </div>
      ) : null}
      {open ? (
        <div style={{ maxHeight: 220, overflowY: 'auto', borderTop: '1px solid var(--line)' }}>
          {p.summary ? <div style={{ padding: '6px 10px', fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.5, borderBottom: '1px solid var(--line)' }}><InlineHashes text={p.summary} /></div> : null}
          <div style={{ ...editGrid, padding: '4px 10px', fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)', borderBottom: '1px solid var(--line)' }}>
            <span>{tr('agenttab.activity')}</span><span>FIELD</span><span style={{ textAlign: 'right' }}>{tr('agenttab.before')}</span><span /><span style={{ textAlign: 'right' }}>AFTER</span>
          </div>
          {(p.edits || []).map(e => (
            <div key={e.key} style={{ ...editGrid, padding: '3px 10px', fontFamily: mono, fontSize: 10.5, borderBottom: '1px solid var(--line)', alignItems: 'baseline' }}>
              <span style={{ color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: "var(--font-sans)", fontSize: 11.5 }}>{e.name}</span>
              <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.field}</span>
              <span style={{ textAlign: 'right', color: 'var(--muted)' }}>{e.before}</span>
              <span style={{ textAlign: 'center', color: 'var(--dim)' }}>→</span>
              <span style={{ textAlign: 'right', color: 'var(--bad-ink)', fontWeight: 700 }}>{e.after}</span>
            </div>
          ))}
        </div>
      ) : null}
      {pending && p.impact && p.impact.kpi ? <ImpactTable impact={p.impact} /> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 10px', borderTop: '1px solid var(--line)' }}>
        {pending && !p.expired && viewOnly ? <span className="tag" data-testid="agent-view-only" title={tr('roles.viewer_tip')}>{tr('roles.view_only')}</span> : pending && !p.expired && p.planOnly ? <span className="tag" data-testid="agent-plan-only" title={tr('agenttab.plan_only_tip')}>{tr('agenttab.plan_only')}</span> : pending && !p.expired ? (
          <>
            {bare ? null : <button onClick={() => onDecide(p.t, true)} className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="agent-accept" title={tr('agenttab.accept_tip')}>{tr('agenttab.accept')}</button>}
            <button onClick={() => onDecide(p.t, true, true)} className="btn sm ghost" title={tr('agenttab.accept_draft_tip')} data-testid="agent-accept-draft">{tr('agenttab.accept_draft')}</button>
            {bare ? null : <button onClick={() => onDecide(p.t, false)} className="btn sm ghost">{tr('agenttab.reject')}</button>}
            {p.held ? <span className="tag" data-testid="agent-held" style={{ fontSize: 10 }}>{p.held}</span> : null}
          </>
        ) : null}
        {p.status === 'accepted' && p.auto ? <span className="tag" data-testid="agent-auto-tag" title={tr('agenttab.auto_applied')}>{tr('agenttab.auto_tag')}</span> : null}
        {firstId && onFocus ? <button type="button" onClick={() => onFocus(firstId)} className="btn sm ghost" title={tr('agenttab.select_the_first_edited_activity_on_the')}>{tr('agenttab.show_on_gantt')}</button> : null}
        <div style={{ flex: 1 }} />
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, minWidth: 0, flexBasis: 'auto' }} data-testid="agent-scenario-name">
        <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('agenttab.scenario')}</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: '#6B4FA0', overflowWrap: 'anywhere' }}>{p.scenarioName || (pending ? tr('agenttab.pending_review') : tr('agenttab.agent_edits'))}</span>
        </span>
      </div>
    </div>
  );
}

/** UX-17: finish, cost and resource overload before -> after of a pending proposal, on the plan the impact line names */
function ImpactTable({ impact }) {
  const k = impact.kpi, u = impact.unit || 'd', sign = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d);
  const cell = (label, b, a, fmt = (x) => x) => (
    <div style={{ flex: 1, minWidth: 0, padding: '4px 8px', borderLeft: '1px solid var(--line)' }}>
      <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>{label}</div>
      <div style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text)' }}>{b == null || a == null ? '—' : <>{fmt(b)} → {fmt(a)} <b style={{ color: a > b ? 'var(--bad-ink)' : a < b ? 'var(--ok-ink)' : '#6B6B6B' }}>({sign(a - b)})</b></>}</div>
    </div>
  );
  return (
    <div data-testid="agent-impact-table" style={{ display: 'flex', borderTop: '1px solid var(--line)', background: 'var(--surface)' }}>
      {cell(tr('agenttab.kpi_finish'), impact.before, impact.after, (x) => x + u)}
      {cell(tr('agenttab.kpi_cost'), k.before.cost, k.after.cost, (x) => Math.round(x).toLocaleString())}
      {cell(tr('agenttab.kpi_over'), k.before.over, k.after.over)}
    </div>
  );
}

/** Catalog of query templates (PlanLab "templates" help); click an example to send it. */
export function TemplatesCard({ onSend, onClose, compact, project }) {
  const [q, setQ] = useState('');
  const f = q.toLowerCase();
  const groups = templateGroups(project) // with a project, a click sends the prompt filled with its real phase, activity and resource
    .map(g => ({ ...g, items: g.items.filter(t => !f || t.id.includes(f) || t.description.toLowerCase().includes(f)) }))
    .filter(g => g.items.length);
  return (
    <div role="dialog" aria-label={tr('agenttab.query_templates')} data-testid="agent-templates"
      style={{ position: 'absolute', top: '100%', left: compact ? 8 : 12, right: compact ? 8 : 12, marginTop: 4, maxHeight: compact ? 300 : 400, overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('agenttab.query_templates_2')}</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('agenttab.filter')} className="rail-filter" style={{ margin: 0, flex: 1 }} autoFocus />
        <button type="button" onClick={onClose} aria-label={tr('agenttab.close_templates')} style={{ fontSize: 14, lineHeight: 1, width: 22, height: 22, border: 'none', borderRadius: 4, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}>×</button>
      </div>
      {groups.map(g => (
        <div key={g.category} style={{ marginBottom: 8 }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: 'var(--muted)', padding: '4px 0' }}>{g.label.toUpperCase()} · {g.items.length}</div>
          {g.items.map(t => (
            <button key={t.id} type="button" onClick={() => onSend(t.examples[0] || t.id)} className="hv-paper" title={t.scopeRules}
              style={{ display: 'grid', gridTemplateColumns: 'minmax(0,150px) 1fr', gap: 8, width: '100%', textAlign: 'left', padding: '4px 8px', border: 'none', borderRadius: 5, background: 'transparent', cursor: 'pointer', alignItems: 'baseline', fontFamily: 'inherit' }}>
              <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--ok-ink)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.id}</span>
              <span style={{ fontSize: 11, color: 'var(--text-2)', lineHeight: 1.4 }}>
                {t.description}
                {t.examples[0] ? <span style={{ display: 'block', color: 'var(--muted)', fontSize: 10.5 }}><InlineHashes text={t.examples[0]} /></span> : null}
              </span>
            </button>
          ))}
        </div>
      ))}
      {!groups.length ? <div style={{ fontSize: 11, color: 'var(--muted)', padding: 6 }}>{tr('agenttab.no_template_matches')}</div> : null}
    </div>
  );
}

export function Thumbs({ msgKey, vote, onFeedback }) {
  if (!onFeedback) return null;
  return (
    <div style={{ display: 'inline-flex', gap: 4, marginTop: 6, alignItems: 'center' }}>
      <button type="button" title={tr('agenttab.helpful')} onClick={() => onFeedback(msgKey, 'up')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'up' ? '#2F6B4F' : '#E5E5E5'), background: vote === 'up' ? '#EFF5EE' : 'transparent', color: vote === 'up' ? '#2F6B4F' : '#6B6B6B', cursor: 'pointer' }}>👍</button>
      <button type="button" title={tr('agenttab.not_helpful')} onClick={() => onFeedback(msgKey, 'down')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'down' ? '#B4451F' : '#E5E5E5'), background: vote === 'down' ? '#F7E9DC' : 'transparent', color: vote === 'down' ? '#B4451F' : '#6B6B6B', cursor: 'pointer' }}>👎</button>
    </div>
  );
}

// Reply speed (agent/replySpeed.js): pressed = fast. The Agent tab composer and the dock's live block (DockAgent) both render it.
export function SpeedToggle({ chat, dock }) {
  if (!chat || !chat.onSpeed) return null;
  const fast = chat.speed === 'fast';
  return <button type="button" className={(dock ? 'dk-btn sm' + (fast ? ' pri' : '') : 'btn sm ghost' + (fast ? ' on' : ''))} data-testid="agent-speed" aria-pressed={fast} title={tr('agenttab.speed_tip')} onClick={() => chat.onSpeed(fast ? 'slow' : 'fast')}>{tr('agenttab.speed_fast')}</button>;
}

const AgentCards = React.lazy(() => import('./AgentCards.jsx')); // question card and key outputs load with the first reply that has one

export default function AgentTab({ v, compact = false, act = null }) {
  const [input, setInput] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [topMenu, setTopMenu] = useState(false);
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

  const anyOpen = examplesOpen || templatesOpen || topMenu;
  useEffect(() => {
    if (!anyOpen) return;
    const close = () => { setExamplesOpen(false); setTemplatesOpen(false); setTopMenu(false); };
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
  let wbsLabels; const labelsOf = () => wbsLabels || (wbsLabels = pillLabels(groups.wbs)); // once per render, only when a message shows a pill
  const scenarios = v.agScenarios || [];
  const isCompact = !!compact;
  const examples = v.agExamples || [];
  const bound = act ? fillPreset(PRESETS.find(p => p.id === 'why-late'), { activities: [act] }).text : null; // the dock's first suggestion names the selected activity
  const sugg = [bound, ...examples].filter(Boolean).slice(0, 3);
  const chat = v.agChat || { value: 'rules', options: [], models: [] };

  return (
    <div style={{
      height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden',
      display: 'grid',
      gridTemplateColumns: isCompact ? '1fr' : 'auto 1fr auto',
      gridTemplateRows: isCompact ? '1fr' : undefined,
      gap: isCompact ? 0 : 12,
      padding: isCompact ? 0 : '12px 18px',
      background: isCompact ? 'var(--card)' : undefined,
    }}>
      {!isCompact ? (
        <Rail id="agent-left" side="left" label={tr('agenttab.task_presets')} width={220}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, flex: 'none' }} data-testid="agent-presets">
            <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('agenttab.task_presets')}</span></div>
            <input value={v.agPresetQuery || ''} onChange={v.onAgPresetQuery} placeholder={tr('agenttab.filter')} className="rail-filter" />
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
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('agent.analysis_presets')}</span></div>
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
            <div style={secLbl}>{tr('agenttab.references')}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6, lineHeight: 1.5 }}>
              {(v.agDraftRefs || []).length ? v.agDraftRefs.map((r, i) => <div key={i}><b style={{ color: KIND_COLORS[r.kind] || 'var(--muted)' }}>{r.kind}</b> {r.label}</div>) : tr('agenttab.entities_the_next_request_will_read')}
            </div>
          </div>
        </div>
        </Rail>
      ) : null}
      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: isCompact ? 0 : card.borderRadius, border: isCompact ? 'none' : card.border, position: 'relative' }}>
        {building ? <ScheduleBuilder b={v.builder} onClose={() => setBuilding(false)} /> : null}
        {auditOpen ? <AuditLogView project={v.agProjectCode} onClose={() => setAuditOpen(false)} /> : null}
        <div ref={examplesWrapRef} style={{ padding: isCompact ? '0 10px' : '10px 14px 7px', height: isCompact ? 28 : undefined, display: 'flex', alignItems: isCompact ? 'center' : 'baseline', gap: isCompact ? 8 : 12, borderBottom: '1px solid var(--line)', flexWrap: isCompact ? 'nowrap' : 'wrap', position: 'relative', zIndex: anyOpen ? 40 : undefined, flex: 'none' }}>
          {!isCompact ? <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{tr('agenttab.ai_agents')}</span> : null}
          {!isCompact ? <>
          <button
            type="button"
            onClick={() => setExamplesOpen(o => !o)}
            aria-expanded={examplesOpen}
            aria-haspopup="dialog"
            title={tr('agenttab.try_examples')}
            style={{
              fontSize: 11, fontWeight: 500, padding: '2px 0', border: 'none', background: 'transparent',
              color: examplesOpen ? 'var(--ok-ink)' : 'var(--muted)', textDecoration: 'underline', textUnderlineOffset: 2,
              cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 1.2,
            }}
          >{tr('agenttab.try_examples')}</button>
          <button
            type="button"
            onClick={() => { setTemplatesOpen(o => !o); setExamplesOpen(false); }}
            aria-expanded={templatesOpen}
            aria-haspopup="dialog"
            title={tr('agenttab.query_templates_the_agent_understands')}
            style={{
              fontSize: 11, fontWeight: 500, padding: '2px 0', border: 'none', background: 'transparent',
              color: templatesOpen ? 'var(--ok-ink)' : 'var(--muted)', textDecoration: 'underline', textUnderlineOffset: 2,
              cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 1.2,
            }}
          >{tr('agenttab.templates')}</button>
          <button type="button" onClick={() => setBuilding(true)} data-testid="agent-build" className="pill on" style={{ fontSize: 11 }}>{tr('builder.open_btn')}</button>
          <button type="button" onClick={() => setAuditOpen(true)} data-testid="agent-audit" className="pill" style={{ fontSize: 11 }}>{tr('audit.open_btn')}</button>
          </> : null}
          {isCompact ? <>
            <button type="button" className="ib" aria-label={tr('ws.ag.menu')} title={tr('ws.ag.menu')} aria-expanded={topMenu} aria-haspopup="menu" data-testid="agent-top-menu" onClick={() => { setTopMenu(o => !o); setExamplesOpen(false); setTemplatesOpen(false); }}>{'\u22ef'}</button>
            {topMenu ? <div className="ws-ctx" role="menu" style={{ position: 'absolute', top: '100%', right: 8, marginTop: 4, zIndex: 60 }}>
              <button type="button" role="menuitem" onClick={() => { setTopMenu(false); setExamplesOpen(true); }}>{tr('agenttab.try_examples')}</button>
              <button type="button" role="menuitem" onClick={() => { setTopMenu(false); setTemplatesOpen(true); }}>{tr('agenttab.templates')}</button>
              <button type="button" role="menuitem" data-testid="agent-build" onClick={() => { setTopMenu(false); setBuilding(true); }}>{tr('builder.open_btn')}</button>
              <button type="button" role="menuitem" data-testid="agent-audit" onClick={() => { setTopMenu(false); setAuditOpen(true); }}>{tr('audit.open_btn')}</button>
            </div> : null}
          </> : null}
          {templatesOpen ? <TemplatesCard compact={isCompact} project={v.agProject} onSend={sendText} onClose={() => setTemplatesOpen(false)} /> : null}
          {!isCompact ? (
            <span className="seg" style={{ marginLeft: 6 }}>
              <button type="button" className={'pill' + (v.agView !== 'network' ? ' on' : '')} onClick={() => v.onAgView('thread')}>{tr('agenttab.thread')}</button>
              <button type="button" className={'pill' + (v.agView === 'network' ? ' on' : '')} onClick={() => v.onAgView('network')}>{tr('agenttab.network')}</button>
            </span>
          ) : null}
          <div style={{ flex: 1 }} />
          <span style={{ fontFamily: mono, fontSize: isCompact ? 11 : 9.5, fontWeight: 600, letterSpacing: '.08em', padding: '3px 10px', borderRadius: 12, background: 'var(--card)', color: v.agStatusColor, ...(isCompact ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : {}) }}>{v.agStatus}</span>
          {examplesOpen ? (
            <div
              role="dialog"
              aria-label={tr('agenttab.try_examples')}
              style={{
                position: 'absolute', top: '100%', left: isCompact ? 8 : 12, right: isCompact ? 8 : 12, marginTop: 4,
                maxHeight: isCompact ? 260 : 320, overflowY: 'auto',
                background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8,
                boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('agenttab.try_examples_2')}</span>
                <div style={{ flex: 1 }} />
                <button
                  type="button"
                  onClick={() => setExamplesOpen(false)}
                  aria-label={tr('agenttab.close_examples')}
                  style={{ fontSize: 14, lineHeight: 1, width: 22, height: 22, border: 'none', borderRadius: 4, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}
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
                    style={{ fontSize: 12, padding: '7px 12px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text-2)', cursor: 'pointer', textAlign: 'left' }}
                  >
                    <InlineHashes text={ex} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {scenarios.length > 0 ? (
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', background: 'var(--card)' }}>
            <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('agenttab.scenarios')}</span>
            {scenarios.map(s => (
              <button key={s.key} type="button" onClick={s.onClick}
                style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 12, border: '1px solid ' + (s.active ? '#6B4FA0' : '#D4D4D4'), background: s.active ? '#EDE6F5' : 'var(--surface)', color: s.active ? '#6B4FA0' : 'var(--muted)', cursor: 'pointer' }}>
                {s.name}
              </button>
            ))}
            {v.onAgSetBaseline ? (
              <button type="button" onClick={v.onAgSetBaseline} title={tr('agenttab.set_gantt_change_baseline_to_current')}
                style={{ fontSize: 10.5, marginLeft: 'auto', padding: '3px 8px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{tr('agenttab.set_baseline')}</button>
            ) : null}
          </div>
        ) : null}

        {!isCompact && v.agView === 'network' ? (
          <div style={{ flex: 1, minHeight: 0 }}><BrainView graph={v.agGraph} onFocus={v.onAgFocus} /></div>
        ) : (
        <div ref={threadRef} style={{ flex: 1, overflowY: 'auto', padding: isCompact ? '8px 10px' : '12px 14px', display: 'flex', flexDirection: 'column', gap: isCompact ? 8 : 12, minHeight: 0 }}>
          <div style={{ alignSelf: isCompact ? 'stretch' : 'flex-start', maxWidth: isCompact ? undefined : '90%' }}>
            {!isCompact ? <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}><AgentAvatar size={18} />{tr('agenttab.schedule_agent')}</div> : null}
            <div style={isCompact ? { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px', fontSize: 12, lineHeight: 1.35, color: 'var(--text)' } : { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12, lineHeight: 1.55, color: 'var(--text)' }}>
              {tr('ws.ag.greeting')}
              <div style={{ marginTop: 6 }}>
                <button type="button" onClick={() => setSummaryOpen(o => !o)} data-testid="agent-summary-toggle" aria-expanded={summaryOpen} style={{ background: 'none', border: 'none', color: 'var(--ok-ink)', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 12, fontWeight: 600 }}>{tr('ws.ag.summary_link')} {summaryOpen ? '▾' : '▸'}</button>
              </div>
              {summaryOpen && v.agSummary && v.agSummary() ? (
                <pre style={{ marginTop: 8, whiteSpace: 'pre-wrap', fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: 8, maxHeight: 160, overflow: 'auto' }}>{v.agSummary()}</pre>
              ) : null}
              {!isCompact && v.agMsgs.length === 0 && examples.length ? (
                <div style={{ marginTop: 10, borderTop: '1px dashed var(--line)', paddingTop: 8 }} data-testid="agent-inline-examples">
                  <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: 'var(--muted)', marginBottom: 5 }}>{tr('agenttab.try_asking')}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {examples.slice(0, isCompact ? 4 : 6).map((ex, i) => (
                      <button key={'iex' + i} type="button" onClick={() => sendText(ex)} className="hv-paper"
                        style={{ fontSize: 12, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text-2)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                        <InlineHashes text={ex} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {isCompact && v.agMsgs.length === 0 && sugg.length ? (
            <div data-testid="agent-inline-examples" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {sugg.map((ex, i) => (
                <button key={'iex' + i} type="button" onClick={() => sendText(ex)} className="hv-paper"
                  style={{ fontSize: 12, padding: '5px 9px', borderRadius: 9, border: '1px solid var(--line)', background: '#fff', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                  <InlineHashes text={ex} />
                </button>
              ))}
            </div>
          ) : null}

          <PillLabels.Provider value={labelsOf}>
          {v.agMsgs.map(m => m.role === 'user' ? (
            <div key={m.key} style={{ alignSelf: 'stretch' }}>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{tr('agenttab.you')}</div>
              <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: '10px 10px 2px 10px', padding: '8px 12px', fontSize: 12, lineHeight: 1.5, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>
                <InlineHashes text={m.text} />
              </div>
            </div>
          ) : (
            <div key={m.key} style={{ alignSelf: 'stretch' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
                <AgentAvatar size={18} />
                <span>{m.agentLabel ? m.agentLabel : tr('agenttab.schedule_agent')}</span>
                <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--dim)' }}>{formatAgentTime(m.t, m.elapsedMs)}</span>
                {m.mode && m.mode.startsWith('llm:') ? <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.06em', padding: '1px 6px', borderRadius: 8, background: 'var(--card)', color: 'var(--muted)' }}>LLM</span> : null}
                {m.raw && m.raw.generated ? <span data-testid="agent-generated" title={tr('ws.dk.ag_gen_tip')} style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.06em', padding: '1px 6px', borderRadius: 8, background: 'var(--card)', color: 'var(--muted)' }}>{tr('ws.dk.ag_gen')}</span> : null}
              </div>
              <div style={{ background: m.warn ? 'var(--card)' : 'var(--card)', border: '1px solid ' + (m.warn ? 'var(--line)' : '#E4DAC4'), borderRadius: '10px 10px 10px 2px', padding: '8px 12px', fontSize: 12, lineHeight: 1.55, color: 'var(--text)' }}>
                <ProcessingSteps steps={m.steps} compact={isCompact} />
                <Markdown text={m.text} nums={m.nums} onNum={v.onAgNum} />
                <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} />
                {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} /> : null}
                <LazyBoundary name="Cards"><AgentCards m={m} v={v} /></LazyBoundary>
                {m.scenarioLine ? (
                  <div style={{ marginTop: 8, fontSize: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>{tr('agenttab.created_scenario')}{' '}</span>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}><AgentAvatar size={18} />{tr('agenttab.schedule_agent')}{' '}<span style={{ animation: 'blinkDot 1s infinite' }}>●</span></div>
              <div data-testid="agent-busy" style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                <ProcessingSteps steps={v.agBusySteps} active compact={isCompact} />
                {v.agStream ? <div data-testid="agent-stream" aria-live="polite" style={{ color: 'var(--text)' }}><Markdown text={v.agStream} /></div> : null}
              </div>
            </div>
          ) : null}
          </PillLabels.Provider>
        </div>
        )}

        <div data-testid="agent-composer" className={'composer-wrap' + (isCompact ? ' compact' : '')}>
          {!isCompact ? (
            <button type="button" className="composer-collapse" onClick={toggleCollapsed} aria-expanded={!collapsed}>{collapsed ? '▴ Expand' : '▾ Collapse'}</button>
          ) : null}
          {!isCompact && collapsed ? (
            <button type="button" className="composer-card collapsed" onClick={toggleCollapsed}>
              <span style={{ color: 'var(--muted)', fontSize: 12 }}>{input ? input.slice(0, 90) : tr('agenttab.ask_or_instruct_the_agent_click_to')}</span>
            </button>
          ) : (
          <div className="composer-card">
          {!isCompact ? (
            <div className="grants">
              <span style={secLbl}>{tr('agenttab.projects')}</span>
              <span className="grant on">{v.agProjectCode || tr('agenttab.open_project')}</span>
              {(v.agGrants || []).map(g => <span key={g.code} className="grant">{g.code}<button type="button" onClick={g.onRemove} aria-label={'remove ' + g.code}>×</button></span>)}
              {(v.agGrantOptions || []).length ? (
                <select className="grant-add" defaultValue="" onChange={v.onAgGrantAdd}><option value="">{tr('agenttab.project')}</option>{v.agGrantOptions.map(c => <option key={c} value={c}>{c}</option>)}</select>
              ) : null}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: isCompact ? 6 : 8, alignItems: 'flex-end' }}>
            {!isCompact ? <button type="button" onClick={() => { setInput(s => (s.endsWith('#') ? s : (s && !/\s$/.test(s) ? s + ' #' : s + '#'))); inputRef.current?.focus(); }}
              title={tr('agenttab.mention_activity_wbs_activity_code')} aria-label={tr('agenttab.mention_activity_wbs_activity_code')}
              style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--bad-ink)', fontWeight: 800, cursor: 'pointer', flex: 'none' }}>#</button> : null}
            <MentionInput
              value={input} onChange={setInput} onSubmit={send} disabled={false}
              groups={groups} compact={isCompact} inputRef={inputRef}
              placeholder={isCompact ? tr('agenttab.ask_or_instruct_use_for_activities_wbs') : tr('agenttab.ask_questions_or_instruct_the_agents_to')}
            />
            {isCompact ? <button onClick={send} disabled={v.agBusy} aria-label={tr('ws.ag.send')} title={tr('ws.ag.send')} className="btn primary" style={{ width: 32, height: 30, padding: 0, flex: 'none', display: 'inline-grid', placeItems: 'center', opacity: v.agBusy ? 0.5 : 1 }}><G n="chevu" s={14} /></button> : null}
          </div>
          {!isCompact ? (
            <div className="composer-bar">
              <label className="btn sm ghost" title={tr('import.attach_title')}>📎<input type="file" hidden accept=".xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.xlsx,.xlsm,.csv,.sm,.SM,.txt" onChange={v.onAgAttach} data-testid="agent-attach" /></label>
              <label className="pill-field">{tr('agenttab.mode')}<select value={chat.mode} onChange={e => chat.onMode(e.target.value)} style={pillSel} data-testid="agent-chat-mode" title={tr('agenttab.mode_tip')}>
                  {CHAT_MODES.map(m => <option key={m} value={m}>{tr('agenttab.mode_' + m)}</option>)}
                </select>
              </label>
              {chat.mode === 'agent' && chat.onApply ? (
                <label className="pill-field">{tr('agenttab.apply')}<select value={chat.apply} onChange={e => chat.onApply(e.target.value)} style={pillSel} data-testid="agent-apply-mode" title={tr('agenttab.apply_tip')}>
                    <option value="accept">{tr('agenttab.apply_accept')}</option>
                    <option value="auto">{tr('agenttab.apply_auto')}</option>
                  </select>
                </label>
              ) : null}
              <label className="pill-field">{tr('agenttab.provider')}<select value={chat.value} onChange={e => chat.onProvider(e.target.value)} style={pillSel} data-testid="agent-model-provider">
                  {chat.options.map(o => <option key={o.id} value={o.id} disabled={!o.ok}>{o.label}</option>)}
                </select>
              </label>
              {chat.value !== 'rules' && chat.models.length ? (
                <label className="pill-field">{tr('agenttab.model')}<select value={chat.model} onChange={e => chat.onModel(e.target.value)} style={pillSel}>
                    {chat.models.map(id => <option key={id} value={id}>{modelLabel(id)}</option>)}
                  </select>
                </label>
              ) : null}
              <SpeedToggle chat={chat} />
              <div style={{ flex: 1 }} />
              <button type="button" className="btn sm ghost" onClick={() => v.onAgCopyPrompt(input)}>{tr('agenttab.copy_prompt')}</button>
              {v.onAgSaveChat ? <button type="button" className="btn sm ghost" onClick={v.onAgSaveChat} disabled={!v.agMsgs.length} title={tr('agenttab.download_this_chat_as_markdown')}>{tr('agenttab.save_md')}</button> : null}
              <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>{tr('agenttab.new')}</button>
              <button type="button" className="btn sm ghost" onClick={() => setInput('')}>{tr('agenttab.clear')}</button>
              <button type="button" className="btn sm primary send-pill" onClick={send} disabled={v.agBusy}>{tr('agenttab.send')}</button>
            </div>
          ) : null}
          </div>
          )}
        </div>
      </div>

      {!isCompact ? (<Rail id="agent-right" side="right" label={tr('agenttab.history')} width={280}>
      <div style={{
        display: 'flex',
        flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto',
      }}>
        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 200, flex: '1 1 40%' }} data-testid="agent-history">
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={secLbl}>{tr('agenttab.history')}</span><div style={{ flex: 1 }} />
            <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>{tr('agenttab.new_2')}</button>
          </div>
          <input value={v.agSessionQuery || ''} onChange={v.onAgSessionQuery} placeholder={tr('agenttab.search_chats')} className="rail-filter" />
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {(v.agHistory || []).map(sec => <HistorySection key={sec.key} sec={sec} />)}
          </div>
        </div>

        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={secLbl}>MODEL</span><div style={{ flex: 1 }} />
            <button type="button" className="btn sm ghost" onClick={v.onAgOpenModels} data-testid="agent-open-models">{tr('agenttab.set_up_models')}</button>
          </div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontFamily: mono, fontSize: 10, color: v.agStatusColor }}>{v.agStatus}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{tr('agenttab.live_train_apply')}</span>
              <button onClick={v.onAgLiveTrainToggle} style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 5, border: '1px solid ' + (v.agLiveTrainOn ? '#2F6B4F' : '#D4D4D4'), background: v.agLiveTrainOn ? 'var(--ok)' : 'transparent', color: v.agLiveTrainOn ? '#F3F8F4' : 'var(--muted)', cursor: 'pointer' }}>{v.agLiveTrainOn ? 'on' : 'off'}</button>
            </div>
            <div style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)' }}>{tr('agenttab.agent_pack', { agLiveTrainVersion: v.agLiveTrainVersion })}</div>
            <div style={{ fontSize: 10.5, lineHeight: 1.55, color: 'var(--muted)' }}>{v.agLiveTrainNote}</div>
          </div>
        </div>

        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 120, maxHeight: 300 }}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', flex: 'none' }}><span style={secLbl}>{tr('agenttab.updates')}</span></div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px 10px' }}>
            {v.agUpdates.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--muted)', padding: '6px 0', lineHeight: 1.5 }}>{tr('agenttab.accepted_proposals_scenarios_leveling')}</div>
            ) : v.agUpdates.map(u => (
              <div key={u.key} style={{ display: 'flex', gap: 7, alignItems: 'baseline', padding: '3.5px 0', borderBottom: '1px dotted var(--line)' }}>
                <span style={{ fontFamily: mono, fontSize: 8, fontWeight: 700, letterSpacing: '.06em', color: u.color, width: 52, flex: 'none' }}>{u.kind}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-2)' }}>{u.title}</span>
                  {u.detail ? <span style={{ display: 'block', fontFamily: mono, fontSize: 9, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.detail}</span> : null}
                </span>
                <span style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--dim)', flex: 'none' }}>{u.time}</span>
              </div>
            ))}
          </div>
        </div>

      </div>
      </Rail>) : null}
    </div>
  );
}
