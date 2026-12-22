import Rail from './Rail.jsx';
import React, { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import { editsProposedLine, editsAcceptedLine, estimatedImpactLine } from '../agent/wording.js';
import { formatAgentTime, CHAT_MODES } from '../agent/steps.js';
import { pillLabels } from '../agent/mentions.js';
import { templateGroups } from '../agent/templates.js';
// splitHashPills stays the single source of #pill parsing (via AgentBits.InlineHashes)
import { InlineHashes, PillLabels, AgentAvatar, Markdown, ProcessingSteps, StepsFold, MatchRows } from './AgentBits.jsx';
import MentionInput from './MentionInput.jsx';
import BrainView from './BrainView.jsx';
import ProposalValueStrip from './ProposalValueStrip.jsx';
const ScheduleBuilder = React.lazy(() => import('./ScheduleBuilder.jsx')); // loads with its two language tables when the planner opens it
import AuditLogView from './AuditLogView.jsx';
import LazyBoundary from './LazyBoundary.jsx';
import { tr, addStrings } from '../i18n/index.js';
import chatStrings from '../i18n/ws/chat.json' with { type: 'json' };
import { PRESETS, fillPreset } from '../agent/presets.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { Select, Table, Tabs, Th } from '../design/ui/index.jsx';
import './agent-page.css';
import { modelLabel } from '../agent/models.js';
import { canEdit, useRole } from '../projects/role.js';
import { sendControl, lastTurn, turnOutcome, failReason, retryPrompt } from '../workspace/logic/homeComposer.js';
import { bestEffort } from '../util/safe.js';
import { keyActivate } from '../util/keyActivate.js';
import { FirstLookToggle } from './HomeFirstLook.jsx';
import { getQuick } from '../workspace/logic/quick.js';
addStrings(chatStrings);

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const FOLD_BELOW = 1000; // px of page width: under it the thread keeps the room and the side panes open over it (T-UI-AUDIT F01: at 1024 px the thread needs the width)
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

function HistGroup({ g }) {
  const [open, setOpen] = useState(!g.collapsed);
  const label = g.collapsed ? tr('ws.chat.g_archived') : g.label;
  const head = g.collapsed
    ? <button type="button" className="hist-group" data-testid="agent-hist-archived" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ display: 'block', width: '100%', border: 0, background: 'transparent', textAlign: 'start', cursor: 'pointer' }}>{label}</button>
    : <div className="hist-group">{label}</div>;
  return (
    <div>
      {head}
      {open ? g.items.map(s => (
        <div key={s.id} className={'hist-row' + (s.active ? ' on' : '')} tabIndex={0} onClick={s.onOpen} onKeyDown={keyActivate(s.onOpen)}>
          <span className="hist-title">{s.title}</span>
          {s.snippet && s.snippet.toLowerCase() !== (s.title || '').toLowerCase() ? <span className="hist-snip">{s.snippet}</span> : null}
          <span className="hist-meta">{s.meta}</span>
          {s.active
            ? <input key={s.tags.join()} className="hist-tags" defaultValue={s.tags.join(', ')} placeholder={tr('agenttab.tags')} aria-label={tr('agenttab.tags')} maxLength={200}
                onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { if (e.target.value !== s.tags.join(', ')) s.onTags(e.target.value); }} />
            : s.tags.length ? <span className="hist-meta hist-tags">{s.tags.map(x => '#' + x).join(' ')}</span> : null}
          {s.onFork ? <button type="button" className="hist-f" title={tr('agenttab.start_a_new_chat_from_this_reply')} aria-label={tr('agenttab.fork') + ': ' + s.title} onClick={(e) => { e.stopPropagation(); s.onFork(); }}>{tr('agenttab.fork')}</button> : null}
          {s.archived
            ? <button type="button" className="hist-f" data-testid="agent-hist-restore" onClick={(e) => { e.stopPropagation(); s.onRestore && s.onRestore(); }}>{tr('ws.chat.m_restore')}</button>
            : <button type="button" className="hist-f" data-testid="agent-hist-archive" onClick={(e) => { e.stopPropagation(); s.onArchive && s.onArchive(); }}>{tr('ws.chat.m_archive')}</button>}
          <button type="button" className="hist-x" aria-label={tr('agenttab.delete_chat', { title: s.title })} onClick={(e) => { e.stopPropagation(); s.onDelete(); }}>×</button>
        </div>
      )) : null}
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
      {open ? sec.groups.map(g => <HistGroup key={g.label} g={g} />) : null}
      {open && !sec.count ? <div style={{ padding: '2px 12px 8px', fontSize: 11, color: '#8F8F8F' }}>{sec.key === 'tasks' ? tr('agenttab.task_presets_start_here') : tr('agenttab.no_chats_yet')}</div> : null}
    </div>
  );
}

export function RefChips({ refs }) {
  if (!refs || !refs.length) return null;
  return (
    <div className="ref-chips" style={{ marginTop: 7, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {refs.map(r => (
        <button key={r.key} type="button" className={'ref-chip ' + r.kind} onClick={r.onClick || undefined} disabled={!r.onClick} title={r.kind}>{r.label}</button>
      ))}
    </div>
  );
}

const editGrid = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,72px) 52px 16px 52px', gap: '0 6px' };

/** DSH-031 (canvas D11): a dashboard proposal: what it does, the diff lines (+ added, - removed, ~ changed, ! no data yet), Accept / Discard. bare: the dock draws the buttons */
function DashProposal({ p, onDecide, bare }) {
  const pending = p.status === 'pending' && !p.expired, viewOnly = !canEdit(useRole());
  const state = p.status === 'accepted' ? tr('agenttab.dash_applied') : p.status === 'rejected' ? tr('agenttab.dash_discarded') : tr('agenttab.pending_review');
  const words = [...new Set(Object.values(p.dash.words || {}))], change = p.dash.widget && ['add_widget', 'set_query'].includes(p.dash.tool); // canvas D11: Change… opens the widget editor (D04) on the proposed widget
  return (
    <div data-testid={bare ? 'agent-proposal-more' : 'agent-proposal'} data-dash="1" style={{ marginTop: 8, border: '1px solid ' + (p.status === 'accepted' ? '#BCD4C2' : 'var(--line)'), borderRadius: 6, background: p.status === 'accepted' ? '#EFF5EE' : 'var(--card)', padding: '8px 10px' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12 }}><b>{tr('ws.dk.ag_prop')}</b><span className="tag" data-testid="agent-dash-state">{state}</span></div>
      <div style={{ fontSize: 13, fontWeight: 600, margin: '6px 0 4px' }}>{p.dash.title}</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontFamily: mono, fontSize: 11, lineHeight: 1.6 }} aria-label={p.dash.title}>
        {p.dash.diff.map((l, i) => <li key={i} style={{ color: l[0] === '-' ? 'var(--bad-ink)' : l[0] === '!' ? '#B45309' : 'var(--text)', overflowWrap: 'anywhere' }}>{l}</li>)}
      </ul>
      {words.length ? <p data-testid="agent-dash-words" style={{ fontSize: 12, color: 'var(--dim)', margin: '6px 0 0' }}>{tr('agenttab.dash_words', { w: words.map(x => '"' + x + '"').join(', ') })}{p.dash.source ? ' ' + tr('agenttab.dash_words_src', { s: p.dash.source }) : ''}</p> : null}
      {pending && viewOnly && !bare ? <span className="tag" data-testid="agent-view-only" title={tr('roles.viewer_tip')}>{tr('roles.view_only')}</span> : null}
      {pending && !viewOnly && (!bare || change) ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {bare ? null : <button type="button" onClick={() => onDecide(p.t, true)} className="btn sm primary" data-testid="agent-accept" title={tr('agenttab.accept_tip')}>{tr('agenttab.accept')}</button>}
          {change ? <button type="button" onClick={() => onDecide(p.t, 'change')} className="btn sm" data-testid="agent-dash-change" title={tr('agenttab.dash_change_tip')}>{tr('agenttab.dash_change')}</button> : null}
          {bare ? null : <button type="button" onClick={() => onDecide(p.t, false)} className="btn sm ghost" data-testid="agent-reject">{tr('agenttab.reject')}</button>}
        </div>) : null}
    </div>
  );
}

/** PlanLab-style proposal: collapsible "✓ N Edits proposed ▾" row, impact line, edits table, Accept/Reject + Scenario footer. */
export function ProposalCard({ p, onDecide, onFocus, onForkWhatIf, bare, flat }) { // bare: the dock shows Accept / Reject in the mock's Proposal box, this is the rest; flat: the Agent page look
  const [open, setOpen] = useState(!!flat);
  const [rationale, setRationale] = useState('');
  const pending = p.status === 'pending';
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer sees no Accept
  if (p.dash) return <DashProposal p={p} onDecide={onDecide} bare={bare} />; // after the hooks, so their order never changes
  const n = p.editCount != null ? p.editCount : (p.edits?.length || 0);
  const impactLine = pending && p.impact ? estimatedImpactLine(p.impact, p.impact.unit || 'd') : null;
  const tone = p.status === 'accepted' ? '#2F6B4F' : p.status === 'rejected' ? '#6B6B6B' : '#171717';
  const firstId = (p.edits || []).map(e => e.activityId || e.id).find(Boolean);
  const why = () => rationale.trim() || undefined;
  const accept = (draft) => onDecide(p.t, true, !!draft, 'planner', undefined, why());
  const rationaleField = pending && !p.expired && !viewOnly && !p.planOnly ? (
    <label style={{ display: 'block', width: '100%', marginTop: flat ? 0 : 0, fontSize: 11, color: 'var(--muted)' }}>
      <span style={{ display: 'block', marginBottom: 2 }}>{tr('agenttab.rationale')}</span>
      <input type="text" value={rationale} maxLength={500} data-testid="agent-rationale" placeholder={tr('agenttab.rationale_ph')}
        onChange={(e) => setRationale(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', font: 'inherit', fontSize: 12, padding: '4px 8px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--card)' }} />
    </label>
  ) : null;
  const acceptedWhy = p.status === 'accepted' && p.rationale ? (
    <div data-testid="agent-rationale-shown" style={{ width: '100%', fontSize: 11.5, color: 'var(--text-2)', marginTop: 4 }}>{tr('agenttab.rationale')}: {p.rationale}</div>
  ) : null;
  if (flat) {
    const line = impactLine ? impactLine + (p.impact?.finishLabel ? tr('agenttab.finish', { finishLabel: p.impact.finishLabel }) : '') + (p.impact?.plan ? tr('agenttab.impact_vs_plan', { plan: p.impact.plan, before: p.impact.cpm.before, after: p.impact.cpm.after, delta: (p.impact.cpm.delta >= 0 ? '+' : '−') + Math.abs(p.impact.cpm.delta), unit: p.impact.unit || 'd' }) : '') : '';
    const meta = [pending && p.expired ? tr('agenttab.expired_from', { from: p.from }) : '', line].filter(Boolean).join(' · ');
    return (
      <div data-testid="agent-proposal" className="ag-prop">
        <button type="button" className="ag-prop-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          <span className={p.status === 'rejected' ? 'no' : 'ok'}><G n={p.status === 'rejected' ? 'x' : 'check'} s={13} /></span>
          <b>{pending ? editsProposedLine(n) : p.status === 'accepted' ? editsAcceptedLine(n) : tr('agenttab.edits_rejected', { n })}</b>
          <span className="ag-meta" title={meta}>{meta}</span>
          <G n={open ? 'chevu' : 'chevd'} s={12} />
        </button>
        {open ? (
          <div className="ag-prop-open">
            {p.summary ? <div className="ag-prop-sum"><InlineHashes text={p.summary} /></div> : null}
            <Table label={tr('ws.asst.edits')}>
              <colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 80 }} /><col style={{ width: 80 }} /></colgroup>
              <thead><tr><Th>{tr('agenttab.activity')}</Th><Th>{tr('ws.asst.field')}</Th><Th num>{tr('agenttab.before')}</Th><Th num>{tr('ws.asst.after')}</Th></tr></thead>
              <tbody>{(p.edits || []).map(e => <tr key={e.key}><td title={e.name}>{e.name}</td><td>{e.field}</td><td className="num">{e.before}</td><td className="num">{e.after}</td></tr>)}</tbody>
            </Table>
          </div>
        ) : null}
        {pending && p.impact && p.impact.kpi ? <ImpactTable impact={p.impact} flat /> : null}
        {p.valueMeta ? <ProposalValueStrip p={p} onForkWhatIf={onForkWhatIf} flat bare={!!bare} /> : null}
        <div className="ag-prop-foot" style={{ flexWrap: 'wrap' }}>
          {rationaleField}
          {pending && !p.expired && viewOnly ? <span className="tag" data-testid="agent-view-only" title={tr('roles.viewer_tip')}>{tr('roles.view_only')}</span> : pending && !p.expired && p.planOnly ? <span className="tag" data-testid="agent-plan-only" title={tr('agenttab.plan_only_tip')}>{tr('agenttab.plan_only')}</span> : pending && !p.expired ? (
            <>
              <button onClick={() => accept(false)} className="btn primary" data-testid="agent-accept" title={tr('agenttab.accept_tip')}>{tr('agenttab.accept')}</button>
              <button onClick={() => accept(true)} className="btn" title={tr('agenttab.accept_draft_tip')} data-testid="agent-accept-draft">{tr('agenttab.accept_draft')}</button>
              <button onClick={() => onDecide(p.t, false)} className="btn ghost">{tr('agenttab.reject')}</button>
              {p.held ? <span className="tag" data-testid="agent-held">{p.held}</span> : null}
            </>
          ) : null}
          {acceptedWhy}
          {p.status === 'accepted' && p.auto ? <span className="tag" data-testid="agent-auto-tag" title={tr('agenttab.auto_applied')}>{tr('agenttab.auto_tag')}</span> : null}
          {firstId && onFocus ? <button type="button" onClick={() => onFocus(firstId)} className="btn ghost" title={tr('agenttab.select_the_first_edited_activity_on_the')}>{tr('agenttab.show_on_gantt')}</button> : null}
          <span className="ag-scen-name" data-testid="agent-scenario-name"><span>{tr('agenttab.scenario')}</span><b>{p.scenarioName || (pending ? tr('agenttab.pending_review') : tr('agenttab.agent_edits'))}</b></span>
        </div>
      </div>
    );
  }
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
      {p.valueMeta ? <ProposalValueStrip p={p} onForkWhatIf={onForkWhatIf} flat={false} bare={!!bare} /> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 10px', borderTop: '1px solid var(--line)' }}>
        {rationaleField}
        {pending && !p.expired && viewOnly ? <span className="tag" data-testid="agent-view-only" title={tr('roles.viewer_tip')}>{tr('roles.view_only')}</span> : pending && !p.expired && p.planOnly ? <span className="tag" data-testid="agent-plan-only" title={tr('agenttab.plan_only_tip')}>{tr('agenttab.plan_only')}</span> : pending && !p.expired ? (
          <>
            {bare ? null : <button onClick={() => accept(false)} className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="agent-accept" title={tr('agenttab.accept_tip')}>{tr('agenttab.accept')}</button>}
            <button onClick={() => accept(true)} className="btn sm ghost" title={tr('agenttab.accept_draft_tip')} data-testid="agent-accept-draft">{tr('agenttab.accept_draft')}</button>
            {bare ? null : <button onClick={() => onDecide(p.t, false)} className="btn sm ghost">{tr('agenttab.reject')}</button>}
            {p.held ? <span className="tag" data-testid="agent-held" style={{ fontSize: 10 }}>{p.held}</span> : null}
          </>
        ) : null}
        {acceptedWhy}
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
function ImpactTable({ impact, flat }) {
  const k = impact.kpi, u = impact.unit || 'd', sign = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d);
  const cell = (label, b, a, fmt = (x) => x) => flat ? (
    <div key={label}><div className="ag-meta">{label}</div>{b == null || a == null ? '—' : <>{fmt(b)} → {fmt(a)} <b className={a > b ? 'up' : a < b ? 'down' : undefined}>({sign(a - b)})</b></>}</div>
  ) : (
    <div style={{ flex: 1, minWidth: 0, padding: '4px 8px', borderLeft: '1px solid var(--line)' }}>
      <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>{label}</div>
      <div style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text)' }}>{b == null || a == null ? '—' : <>{fmt(b)} → {fmt(a)} <b style={{ color: a > b ? 'var(--bad-ink)' : a < b ? 'var(--ok-ink)' : '#6B6B6B' }}>({sign(a - b)})</b></>}</div>
    </div>
  );
  return (
    <div data-testid="agent-impact-table" className={flat ? 'ag-impact' : undefined} style={flat ? undefined : { display: 'flex', borderTop: '1px solid var(--line)', background: 'var(--surface)' }}>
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
  if (!compact) return (
    <div role="dialog" aria-label={tr('agenttab.query_templates')} data-testid="agent-templates" className="ag-pop tpl">
      <div className="ag-pop-head">
        <span className="ag-sec">{tr('agenttab.query_templates')}</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr('agenttab.filter')} aria-label={tr('agenttab.filter')} className="rail-filter" autoFocus />
        <button type="button" className="ag-ib" onClick={onClose} aria-label={tr('agenttab.close_templates')}><G n="x" s={12} /></button>
      </div>
      {groups.map(g => (
        <div key={g.category}>
          <div className="ag-pop-group">{g.label} · {g.items.length}</div>
          {g.items.map(t => (
            <button key={t.id} type="button" className="ag-tpl" onClick={() => onSend(t.examples[0] || t.id)} title={t.scopeRules}>
              <b>{t.id}</b>
              <span>{t.description}{t.examples[0] ? <small><InlineHashes text={t.examples[0]} /></small> : null}</span>
            </button>
          ))}
        </div>
      ))}
      {!groups.length ? <div className="ag-meta ag-empty">{tr('agenttab.no_template_matches')}</div> : null}
    </div>
  );
  return (
    <div role="dialog" aria-label={tr('agenttab.query_templates')} data-testid="agent-templates"
      style={{ position: 'absolute', top: '100%', left: 8, right: 8, marginTop: 4, maxHeight: 300, overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px' }}>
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

const Thumb = ({ down }) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={down ? { transform: 'rotate(180deg)' } : undefined}><path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2.4l-1.5 7A2 2 0 0 1 17.5 20H7" /></svg>;

export function Thumbs({ msgKey, vote, onFeedback, flat }) {
  if (!onFeedback) return null;
  if (flat) return <>
    <button type="button" className="ag-ib" title={tr('agenttab.helpful')} aria-label={tr('agenttab.helpful')} aria-pressed={vote === 'up'} onClick={() => onFeedback(msgKey, 'up')}><Thumb /></button>
    <button type="button" className="ag-ib" title={tr('agenttab.not_helpful')} aria-label={tr('agenttab.not_helpful')} aria-pressed={vote === 'down'} onClick={() => onFeedback(msgKey, 'down')}><Thumb down /></button>
  </>;
  return (
    <div style={{ display: 'inline-flex', gap: 4, marginTop: 6, alignItems: 'center' }}>
      <button type="button" title={tr('agenttab.helpful')} aria-label={tr('agenttab.helpful')} onClick={() => onFeedback(msgKey, 'up')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'up' ? '#2F6B4F' : '#E5E5E5'), background: vote === 'up' ? '#EFF5EE' : 'transparent', color: vote === 'up' ? '#2F6B4F' : '#6B6B6B', cursor: 'pointer' }}><Thumb /></button>
      <button type="button" title={tr('agenttab.not_helpful')} aria-label={tr('agenttab.not_helpful')} onClick={() => onFeedback(msgKey, 'down')}
        style={{ fontSize: 12, padding: '2px 7px', borderRadius: 4, border: '1px solid ' + (vote === 'down' ? '#B4451F' : '#E5E5E5'), background: vote === 'down' ? '#F7E9DC' : 'transparent', color: vote === 'down' ? '#B4451F' : '#6B6B6B', cursor: 'pointer' }}><Thumb down /></button>
    </div>
  );
}

// Reply speed (agent/replySpeed.js): pressed = fast. The Agent tab composer and the dock's live block (DockAgent) both render it.
export function SpeedToggle({ chat, dock }) {
  if (!chat || !chat.onSpeed) return null;
  const fast = chat.speed === 'fast';
  return <button type="button" className={(dock ? 'dk-btn sm' + (fast ? ' pri' : '') : 'btn sm ghost' + (fast ? ' on' : ''))} data-testid="agent-speed" aria-pressed={fast} title={tr('agenttab.speed_tip')} onClick={() => chat.onSpeed(fast ? 'slow' : 'fast')}>{tr('agenttab.speed_fast')}</button>;
}

const ModSlash = React.lazy(() => import('./mods/ModSlots.jsx').then(m => ({ default: m.ModSlash }))); // MOD-007: the / list, on demand
const AgentCards = React.lazy(() => import('./AgentCards.jsx')); // question card and key outputs load with the first reply that has one

export default function AgentTab({ v, compact = false, act = null, app = null }) {
  const [input, setInput] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [topMenu, setTopMenu] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [left, setLeft] = useState('tasks'); // the page's side tabs
  const [right, setRight] = useState('history');
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = () => setCollapsed(c => { try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); } catch { /* storage blocked */ } return !c; });
  const inputRef = useRef(null);
  const threadRef = useRef(null);
  const examplesWrapRef = useRef(null);
  const moreRef = useRef(null);
  const fileRef = useRef(null);
  const pageRef = useRef(null);
  const [narrow, setNarrow] = useState(false); // the page's panes follow its own width: docks and the window both take from it
  const q = getQuick();
  useSyncExternalStore(q.subscribe, q.version, q.version);
  const focusFold = !!q.get().focusMode; // Focus folds the side rails to stubs (same as a narrow page); peek still opens them over the thread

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

  useEffect(() => {
    if (!pageRef.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < FOLD_BELOW));
    ro.observe(pageRef.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (moreOpen) moreRef.current?.querySelector('[role=menuitem]:not(:disabled)')?.focus(); }, [moreOpen]);

  const anyOpen = examplesOpen || templatesOpen || topMenu || moreOpen;
  useEffect(() => {
    if (!anyOpen) return;
    const close = () => { setExamplesOpen(false); setTemplatesOpen(false); setTopMenu(false); setMoreOpen(false); };
    const onDown = (e) => { if (examplesWrapRef.current && !examplesWrapRef.current.contains(e.target) && !moreRef.current?.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anyOpen]);

  const sent = useRef(''), ctl = sendControl(input, v.agBusy); // HOM-014: the Home rule, Send or Stop
  const ask = (t) => Promise.resolve(v.onAgentSend(t)).catch(bestEffort('Assist send: a turn that threw reads as not answered, with Retry'));
  const slash = useRef(null); // MOD-007: a / command runs as a built-in preset or a mod command, not as a question
  const send = () => { const t = input.trim(); if (!t) return; if (slash.current && slash.current.run(t)) { setInput(''); return; } sent.current = t; setInput(''); ask(t); };
  const slashList = app && input.startsWith('/') ? <div className="smod-slash-host"><React.Suspense fallback={null}><ModSlash app={app} text={input} ctl={slash} onBuiltin={(t) => { setInput(''); ask(t); }} onRan={() => setInput('')} /></React.Suspense></div> : null;
  const stop = () => { if (v.onAgentStop && v.onAgentStop()) setInput(s => (s.trim() ? s : sent.current)); }; // Stop keeps the typed text
  const sendText = (t) => { setExamplesOpen(false); setTemplatesOpen(false); v.onAgentSend(t); };
  // the Retry rule of Home (workspace/logic/homeComposer.js retryPrompt): a line under the last reply when the model failed or nothing answered
  const raw = v.agMsgs.map(m => m.raw), lt = lastTurn(raw), out = lt && !v.agBusy ? turnOutcome(raw, lt.from, lt.text) : null;
  const rp = out ? retryPrompt(out, failReason(raw, lt.from, lt.text)) : null, kept = useRef('');
  useEffect(() => { // nothing answered: the text sent from this box comes back, once per turn
    const id = lt ? lt.from + ':' + lt.text : '';
    if (!rp || rp.action !== 'retry' || kept.current === id) return;
    kept.current = id;
    if (sent.current === lt.text) setInput(s => (s.trim() ? s : lt.text));
  }, [rp && rp.action, lt && lt.from]); // eslint-disable-line react-hooks/exhaustive-deps
  const retry = () => { sent.current = lt.text; setInput(s => (s.trim() === lt.text ? '' : s)); ask(lt.text); };
  const retryLine = rp && rp.action ? (
    <div role="status" data-testid="ag-retry-line" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
      <span>{tr(rp.textKey, { ...rp.vals, reason: rp.reasonKey ? tr(rp.reasonKey) : '' })}</span>
      <button type="button" className="btn ghost ag-tiny link" data-testid="ag-retry" onClick={retry}>{tr(rp.buttonKey)}</button>
    </div>) : null;
  const groups = v.agEntityGroups || { activity: [], wbs: [], code: [] };
  let wbsLabels; const labelsOf = () => wbsLabels || (wbsLabels = pillLabels(groups.wbs)); // once per render, only when a message shows a pill
  const scenarios = v.agScenarios || [];
  const examples = v.agExamples || [];
  const bound = act ? fillPreset(PRESETS.find(p => p.id === 'why-late'), { activities: [act] }).text : null; // the dock's first suggestion names the selected activity
  const sugg = [bound, ...examples].filter(Boolean).slice(0, 3);
  const chat = v.agChat || { value: 'rules', options: [], models: [] };

  if (compact) return ( // the drawer
    <div style={{ height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr', gridTemplateRows: '1fr', gap: 0, padding: 0, background: 'var(--card)' }}>
      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: 0, border: 'none', position: 'relative' }}>
        {building ? <React.Suspense fallback={null}><ScheduleBuilder b={v.builder} onClose={() => setBuilding(false)} /></React.Suspense> : null}
        {auditOpen ? <AuditLogView project={v.agProjectCode} onClose={() => setAuditOpen(false)} /> : null}
        <div ref={examplesWrapRef} style={{ padding: '0 10px', height: 28, display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--line)', flexWrap: 'nowrap', position: 'relative', zIndex: anyOpen ? 40 : undefined, flex: 'none' }}>
          <button type="button" className="ib" aria-label={tr('ws.ag.menu')} title={tr('ws.ag.menu')} aria-expanded={topMenu} aria-haspopup="menu" data-testid="agent-top-menu" onClick={() => { setTopMenu(o => !o); setExamplesOpen(false); setTemplatesOpen(false); }}>{'⋯'}</button>
          {topMenu ? <div className="ws-ctx" role="menu" style={{ position: 'absolute', top: '100%', right: 8, marginTop: 4, zIndex: 60 }}>
            <button type="button" role="menuitem" onClick={() => { setTopMenu(false); setExamplesOpen(true); }}>{tr('agenttab.try_examples')}</button>
            <button type="button" role="menuitem" onClick={() => { setTopMenu(false); setTemplatesOpen(true); }}>{tr('agenttab.templates')}</button>
            <button type="button" role="menuitem" data-testid="agent-build" onClick={() => { setTopMenu(false); setBuilding(true); }}>{tr('builder.open_btn')}</button>
            <button type="button" role="menuitem" data-testid="agent-audit" onClick={() => { setTopMenu(false); setAuditOpen(true); }}>{tr('audit.open_btn')}</button>
          </div> : null}
          {templatesOpen ? <TemplatesCard compact project={v.agProject} onSend={sendText} onClose={() => setTemplatesOpen(false)} /> : null}
          <div style={{ flex: 1 }} />
          <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, letterSpacing: '.08em', padding: '3px 10px', borderRadius: 12, background: 'var(--card)', color: v.agStatusColor, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.agStatus}</span>
          {examplesOpen ? (
            <div role="dialog" aria-label={tr('agenttab.try_examples')}
              style={{ position: 'absolute', top: '100%', left: 8, right: 8, marginTop: 4, maxHeight: 260, overflowY: 'auto', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, boxShadow: '0 10px 28px rgba(20,40,32,.16)', zIndex: 50, padding: '8px 10px 10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('agenttab.try_examples_2')}</span>
                <div style={{ flex: 1 }} />
                <button type="button" onClick={() => setExamplesOpen(false)} aria-label={tr('agenttab.close_examples')} style={{ fontSize: 14, lineHeight: 1, width: 22, height: 22, border: 'none', borderRadius: 4, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 0 }}>×</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {examples.map((ex, i) => (
                  <button key={'ex' + i} type="button" onClick={() => sendText(ex)} className="hv-paper"
                    style={{ fontSize: 12, padding: '7px 12px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text-2)', cursor: 'pointer', textAlign: 'left' }}>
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

        <div ref={threadRef} style={{ flex: 1, overflowY: 'auto', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
          <div style={{ alignSelf: 'stretch' }}>
            <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px', fontSize: 12, lineHeight: 1.35, color: 'var(--text)' }}>
              {tr('ws.ag.greeting')}
              <div style={{ marginTop: 6 }}>
                <button type="button" onClick={() => setSummaryOpen(o => !o)} data-testid="agent-summary-toggle" aria-expanded={summaryOpen} style={{ background: 'none', border: 'none', color: 'var(--ok-ink)', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 12, fontWeight: 600 }}>{tr('ws.ag.summary_link')} {summaryOpen ? '▾' : '▸'}</button>
              </div>
              {summaryOpen && v.agSummary && v.agSummary() ? (
                <pre style={{ marginTop: 8, whiteSpace: 'pre-wrap', fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: 8, maxHeight: 160, overflow: 'auto' }}>{v.agSummary()}</pre>
              ) : null}
            </div>
          </div>

          {v.agMsgs.length === 0 && sugg.length ? (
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
              <div style={{ background: 'var(--card)', border: '1px solid ' + (m.warn ? 'var(--line)' : '#E4DAC4'), borderRadius: '10px 10px 10px 2px', padding: '8px 12px', fontSize: 12, lineHeight: 1.55, color: 'var(--text)' }}>
                <ProcessingSteps steps={m.steps} compact />
                <Markdown text={m.text} nums={m.nums} onNum={v.onAgNum} />
                <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} />
                {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} onForkWhatIf={v.onAgentForkWhatIf} /> : null}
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
          {retryLine}

          {v.agBusy ? (
            <div style={{ alignSelf: 'stretch' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}><AgentAvatar size={18} />{tr('agenttab.schedule_agent')}{' '}<span style={{ animation: 'blinkDot 1s infinite' }}>●</span></div>
              <div data-testid="agent-busy" style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '10px 10px 10px 2px', padding: '10px 12px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                <ProcessingSteps steps={v.agBusySteps} active compact />
                {v.agStream ? <div data-testid="agent-stream" aria-live="polite" style={{ color: 'var(--text)' }}><Markdown text={v.agStream} /></div> : null}
              </div>
            </div>
          ) : null}
          </PillLabels.Provider>
        </div>

        <div data-testid="agent-composer" className="composer-wrap compact">
          <div className="composer-card">
            {slashList}
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
              <MentionInput value={input} onChange={setInput} onSubmit={send} disabled={false} groups={groups} compact inputRef={inputRef} placeholder={tr('agenttab.ask_or_instruct_use_for_activities_wbs')} />
              <button onClick={ctl.mode === 'stop' ? stop : send} data-testid={ctl.mode === 'stop' ? 'ag-stop' : 'ag-send'} aria-label={tr(ctl.mode === 'stop' ? 'ws.ag.stop' : 'ws.ag.send')} title={tr(ctl.mode === 'stop' ? 'ws.ag.stop' : 'ws.ag.send')} className="btn primary" style={{ width: 32, height: 30, padding: 0, flex: 'none', display: 'inline-grid', placeItems: 'center' }}><G n={ctl.mode === 'stop' ? 'x' : 'chevu'} s={14} /></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const presets = v.agPresets || [], analysis = v.agAnalysisPresets || [], updates = v.agUpdates || [];
  const leftOn = left === 'analysis' && analysis.length ? 'analysis' : 'tasks';
  const leftTabs = [
    { value: 'tasks', label: tr('agenttab.task_presets'), count: presets.length, testid: 'agent-left-tasks' },
    ...(analysis.length ? [{ value: 'analysis', label: tr('agent.analysis_presets'), count: analysis.length, testid: 'agent-left-analysis' }] : []),
  ];
  const rightTabs = [
    { value: 'history', label: tr('agenttab.history'), testid: 'agent-right-history' },
    { value: 'model', label: tr('agenttab.model'), testid: 'agent-right-model' },
    { value: 'updates', label: tr('agenttab.updates'), count: updates.length || undefined, testid: 'agent-right-updates' },
  ];
  const fromMenu = (f) => () => { setMoreOpen(false); moreRef.current?.querySelector('button')?.focus(); f(); };
  const moreKeys = (e) => { // the arrows walk a menu; Escape closes through the document listener, focus goes back to its button
    const items = [...e.currentTarget.querySelectorAll('button:not(:disabled)')], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); items[(items.indexOf(document.activeElement) + step + items.length) % items.length]?.focus(); }
    if (e.key === 'Escape') moreRef.current?.querySelector('button')?.focus();
  };

  return (
    <div className="ag-page" ref={pageRef}>
      <Rail id="agent-left" side="left" label={tr('agenttab.task_presets')} width={244} fold={narrow || focusFold}>
        <aside className="ag-side" aria-label={tr('ws.asst.presets')}>
          <div className="ag-bar"><Tabs label={tr('ws.asst.presets')} items={leftTabs} value={leftOn} onChange={setLeft} /></div>
          {leftOn === 'tasks' ? (
            <div className="ag-panel" data-testid="agent-presets">
              <div className="ag-filter"><input value={v.agPresetQuery || ''} onChange={v.onAgPresetQuery} placeholder={tr('agenttab.filter')} aria-label={tr('ws.asst.filter_presets')} className="rail-filter" /></div>
              <div className="ag-scroll">
                {presets.map(p => (
                  <button key={p.id} type="button" onClick={p.onClick} className={'preset' + (p.on ? ' on' : '')}>
                    <span className="preset-l">{p.label}</span>
                    <span className="preset-h">{p.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ag-panel ag-scroll" data-testid="agent-analysis-presets">
              {analysis.map(p => (
                <button key={p.id} type="button" onClick={p.onClick} className="preset" disabled={v.agBusy}>
                  <span className="preset-l">{p.label}</span>
                  <span className="preset-h">{p.hint}</span>
                </button>
              ))}
            </div>
          )}
          <div className="ag-refs">
            <div className="ag-sec">{tr('agenttab.references')}</div>
            <div className="ag-meta">
              {(v.agDraftRefs || []).length ? v.agDraftRefs.map((r, i) => <div key={i}><b>{r.kind}</b> {r.label}</div>) : tr('agenttab.entities_the_next_request_will_read')}
            </div>
          </div>
        </aside>
      </Rail>

      <main className="ag-main">
        {building ? <React.Suspense fallback={null}><ScheduleBuilder b={v.builder} onClose={() => setBuilding(false)} /></React.Suspense> : null}
        {auditOpen ? <AuditLogView project={v.agProjectCode} onClose={() => setAuditOpen(false)} /> : null}
        <div ref={examplesWrapRef} className="ag-bar" style={{ zIndex: anyOpen ? 40 : undefined }}>
          <Tabs label={tr('ws.asst.view')} value={v.agView === 'network' ? 'network' : 'thread'} onChange={v.onAgView}
            items={[{ value: 'thread', label: tr('agenttab.thread') }, { value: 'network', label: tr('agenttab.network') }]} />
          <div className="ag-acts">
            <button type="button" className="btn ghost" onClick={() => { setExamplesOpen(o => !o); setTemplatesOpen(false); }} aria-expanded={examplesOpen} aria-haspopup="dialog" title={tr('agenttab.try_examples')}>{tr('agenttab.try_examples')}<G n="chevd" s={12} /></button>
            <button type="button" className="btn ghost" onClick={() => { setTemplatesOpen(o => !o); setExamplesOpen(false); }} aria-expanded={templatesOpen} aria-haspopup="dialog" title={tr('agenttab.query_templates_the_agent_understands')}>{tr('agenttab.templates')}<G n="chevd" s={12} /></button>
            <button type="button" className="btn" onClick={() => setBuilding(true)} data-testid="agent-build">{tr('builder.open_btn')}</button>
            <button type="button" className="btn" onClick={() => setAuditOpen(true)} data-testid="agent-audit">{tr('audit.open_btn')}</button>
            {app ? <FirstLookToggle app={app} testid="agent-first-look-toggle" /> : null}
            <span className="tag ag-status" style={{ color: v.agStatusColor }}>{v.agStatus}</span>
          </div>
          {templatesOpen ? <TemplatesCard project={v.agProject} onSend={sendText} onClose={() => setTemplatesOpen(false)} /> : null}
          {examplesOpen ? (
            <div role="dialog" aria-label={tr('agenttab.try_examples')} className="ag-pop">
              <div className="ag-pop-head">
                <span className="ag-sec">{tr('agenttab.try_examples')}</span>
                <span className="ag-bar-gap" />
                <button type="button" className="ag-ib" onClick={() => setExamplesOpen(false)} aria-label={tr('agenttab.close_examples')}><G n="x" s={12} /></button>
              </div>
              {examples.map((ex, i) => <button key={'ex' + i} type="button" className="ag-ex" onClick={() => sendText(ex)}><InlineHashes text={ex} /></button>)}
            </div>
          ) : null}
        </div>

        {scenarios.length > 0 ? (
          <div className="ag-scen">
            <span className="ag-meta">{tr('agenttab.scenarios')}</span>
            {scenarios.map(s => <button key={s.key} type="button" className="tag" aria-pressed={!!s.active} onClick={s.onClick}>{s.name}</button>)}
            {v.onAgSetBaseline ? <button type="button" className="btn ghost" onClick={v.onAgSetBaseline} title={tr('agenttab.set_gantt_change_baseline_to_current')}>{tr('agenttab.set_baseline')}</button> : null}
          </div>
        ) : null}

        {v.agView === 'network' ? (
          <div className="ag-scroll"><BrainView graph={v.agGraph} onFocus={v.onAgFocus} /></div>
        ) : (
          <div ref={threadRef} className="ag-thread">
            <div className="ag-msg">
              <div className="ag-who"><AgentAvatar size={16} />{tr('agenttab.schedule_agent')}</div>
              <div>{tr('ws.ag.greeting')}</div>
              <button type="button" className="btn ghost ag-tiny link" onClick={() => setSummaryOpen(o => !o)} data-testid="agent-summary-toggle" aria-expanded={summaryOpen}>{tr('ws.ag.summary_link')}<G n={summaryOpen ? 'chevd' : 'chevr'} s={12} /></button>
              {summaryOpen && v.agSummary && v.agSummary() ? <pre className="ag-summary">{v.agSummary()}</pre> : null}
            </div>
            {v.agMsgs.length === 0 && examples.length ? (
              <div className="ag-examples" data-testid="agent-inline-examples">
                <div className="ag-meta">{tr('agenttab.try_asking')}</div>
                {examples.slice(0, 6).map((ex, i) => <button key={'iex' + i} type="button" className="ag-ex" onClick={() => sendText(ex)}><InlineHashes text={ex} /></button>)}
              </div>
            ) : null}

            <PillLabels.Provider value={labelsOf}>
              {v.agMsgs.map(m => m.role === 'user' ? (
                <div key={m.key} className="ag-msg">
                  <div className="ag-who">{tr('agenttab.you')}</div>
                  <div className="ag-q"><InlineHashes text={m.text} /></div>
                </div>
              ) : (
                <div key={m.key} className="ag-msg">
                  <div className="ag-who">
                    <AgentAvatar size={16} />
                    <span>{m.agentLabel ? m.agentLabel : tr('agenttab.schedule_agent')}</span>
                    <span>{formatAgentTime(m.t, m.elapsedMs)}</span>
                    {m.mode && m.mode.startsWith('llm:') ? <span className="tag">LLM</span> : null}
                    {m.raw && m.raw.generated ? <span className="tag" data-testid="agent-generated" title={tr('ws.dk.ag_gen_tip')}>{tr('ws.dk.ag_gen')}</span> : null}
                  </div>
                  <StepsFold steps={m.steps} />
                  <div className="ag-body"><Markdown text={m.text} nums={m.nums} onNum={v.onAgNum} /></div>
                  <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} flat />
                  {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} onForkWhatIf={v.onAgentForkWhatIf} flat /> : null}
                  <LazyBoundary name="Cards"><AgentCards m={m} v={v} /></LazyBoundary>
                  {m.scenarioLine ? <div className="ag-scenario-line"><span className="ag-meta">{tr('agenttab.created_scenario')}{' '}</span><b>{m.scenarioLine}</b></div> : null}
                  <div className="ag-foot"><Thumbs msgKey={m.key} vote={m.feedback} onFeedback={v.onAgentFeedback} flat /><RefChips refs={m.refs} /></div>
                  {m.text ? <MsgTools m={m} /> : null}
                </div>
              ))}
              {retryLine}

              {v.agBusy ? (
                <div className="ag-msg">
                  <div className="ag-who"><AgentAvatar size={16} />{tr('agenttab.schedule_agent')}{' '}<span style={{ animation: 'blinkDot 1s infinite' }}>●</span></div>
                  <div data-testid="agent-busy">
                    <ProcessingSteps steps={v.agBusySteps} active />
                    {v.agStream ? <div data-testid="agent-stream" aria-live="polite"><Markdown text={v.agStream} /></div> : null}
                  </div>
                </div>
              ) : null}
            </PillLabels.Provider>
          </div>
        )}

        <div data-testid="agent-composer" className="composer-wrap">
          {collapsed ? (
            <div className="ag-collapsed">
              <button type="button" className="composer-card collapsed" onClick={toggleCollapsed}>{input ? input.slice(0, 90) : tr('agenttab.ask_or_instruct_the_agent_click_to')}</button>
              <button type="button" className="btn ghost" onClick={toggleCollapsed} aria-expanded="false">{tr('ws.asst.expand')}</button>
            </div>
          ) : (
            <>
              <div className="grants">
                <span className="ag-meta">{tr('agenttab.projects')}</span>
                <span className="grant on">{v.agProjectCode || tr('agenttab.open_project')}</span>
                {(v.agGrants || []).map(g => <span key={g.code} className="grant">{g.code}<button type="button" onClick={g.onRemove} aria-label={'remove ' + g.code}>×</button></span>)}
                {(v.agGrantOptions || []).length ? (
                  <Select defaultValue="" onChange={v.onAgGrantAdd} aria-label={tr('ws.asst.add_project')}><option value="">{tr('agenttab.project')}</option>{v.agGrantOptions.map(c => <option key={c} value={c}>{c}</option>)}</Select>
                ) : null}
                <button type="button" className="btn ghost ag-tiny ag-end" onClick={toggleCollapsed} aria-expanded="true">{tr('ws.asst.collapse')}</button>
              </div>
              <div className="composer-card">
                {slashList}
                <div className="ag-send">
                  <button type="button" className="ag-ib" onClick={() => { setInput(s => (s.endsWith('#') ? s : (s && !/\s$/.test(s) ? s + ' #' : s + '#'))); inputRef.current?.focus(); }}
                    title={tr('agenttab.mention_activity_wbs_activity_code')} aria-label={tr('agenttab.mention_activity_wbs_activity_code')}>#</button>
                  <MentionInput value={input} onChange={setInput} onSubmit={send} disabled={false} groups={groups} inputRef={inputRef} placeholder={tr('agenttab.ask_questions_or_instruct_the_agents_to')} />
                  <button type="button" className="btn primary send-pill" onClick={ctl.mode === 'stop' ? stop : send} data-testid={ctl.mode === 'stop' ? 'ag-stop' : 'ag-send-pill'}>{tr(ctl.mode === 'stop' ? 'ws.ag.stop' : 'agenttab.send')}</button>
                </div>
                <div className="composer-bar">
                  <button type="button" className="ag-ib" title={tr('import.attach_title')} aria-label={tr('import.attach_title')} onClick={() => fileRef.current?.click()}><G n="clip" s={14} /></button>
                  <input ref={fileRef} type="file" hidden accept=".xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.xlsx,.xlsm,.csv,.sm,.SM,.txt" onChange={v.onAgAttach} data-testid="agent-attach" />
                  <label className="pill-field">{tr('agenttab.mode')}<Select value={chat.mode} onChange={e => chat.onMode(e.target.value)} data-testid="agent-chat-mode" title={tr('agenttab.mode_tip')}
                    options={CHAT_MODES.map(m => ({ value: m, label: tr('agenttab.mode_' + m) }))} /></label>
                  {chat.mode === 'agent' && chat.onApply ? (
                    <label className="pill-field">{tr('agenttab.apply')}<Select value={chat.apply} onChange={e => chat.onApply(e.target.value)} data-testid="agent-apply-mode" title={tr('agenttab.apply_tip')}
                      options={[{ value: 'accept', label: tr('agenttab.apply_accept') }, { value: 'auto', label: tr('agenttab.apply_auto') }]} /></label>
                  ) : null}
                  <label className="pill-field">{tr('agenttab.provider')}<Select value={chat.value} onChange={e => chat.onProvider(e.target.value)} data-testid="agent-model-provider"
                    options={chat.options.map(o => ({ value: o.id, label: o.label, disabled: !o.ok }))} /></label>
                  {chat.value !== 'rules' && chat.models.length ? (
                    <label className="pill-field">{tr('agenttab.model')}<Select value={chat.model} onChange={e => chat.onModel(e.target.value)} options={chat.models.map(id => ({ value: id, label: modelLabel(id) }))} /></label>
                  ) : null}
                  <SpeedToggle chat={chat} />
                  <div className="ag-more" ref={moreRef}>
                    <button type="button" className="ag-ib" aria-label={tr('ws.asst.more')} title={tr('ws.asst.more')} aria-haspopup="menu" aria-expanded={moreOpen} data-testid="agent-more" onClick={() => setMoreOpen(o => !o)}><G n="more" s={14} /></button>
                    {moreOpen ? (
                      <div className="ws-ctx" role="menu" aria-label={tr('ws.asst.more')} data-testid="agent-more-menu" onKeyDown={moreKeys}>
                        <button type="button" role="menuitem" onClick={fromMenu(() => v.onAgCopyPrompt(input))}>{tr('agenttab.copy_prompt')}</button>
                        {v.onAgSaveChat ? <button type="button" role="menuitem" onClick={fromMenu(v.onAgSaveChat)} disabled={!v.agMsgs.length} title={tr('agenttab.download_this_chat_as_markdown')}>{tr('agenttab.save_md')}</button> : null}
                        <button type="button" role="menuitem" onClick={fromMenu(v.onAgSessionNew)}>{tr('agenttab.new')}</button>
                        <button type="button" role="menuitem" onClick={fromMenu(() => setInput(''))}>{tr('agenttab.clear')}</button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      <Rail id="agent-right" side="right" label={tr('agenttab.history')} width={272} fold={narrow || focusFold}>
        <aside className="ag-side" aria-label={tr('ws.asst.side')}>
          <div className="ag-bar"><Tabs label={tr('ws.asst.side')} items={rightTabs} value={right} onChange={setRight} /></div>
          {right === 'history' ? (
            <div className="ag-panel" data-testid="agent-history">
              <div className="ag-filter">
                <input value={v.agSessionQuery || ''} onChange={v.onAgSessionQuery} placeholder={tr('agenttab.search_chats')} aria-label={tr('agenttab.search_chats')} className="rail-filter" />
                <button type="button" className="btn" onClick={v.onAgSessionNew}>{tr('agenttab.new_2')}</button>
              </div>
              <div className="ag-scroll">{(v.agHistory || []).map(sec => <HistorySection key={sec.key} sec={sec} />)}</div>
            </div>
          ) : right === 'model' ? (
            <div className="ag-model">
              <div className="ag-meta" style={{ color: v.agStatusColor }}>{v.agStatus}</div>
              <button type="button" className="btn" onClick={v.onAgOpenModels} data-testid="agent-open-models">{tr('agenttab.set_up_models')}</button>
              <div className="ag-row">
                <span>{tr('agenttab.live_train_apply')}</span>
                <button type="button" className="ag-sw" role="switch" aria-checked={!!v.agLiveTrainOn} aria-label={tr('agenttab.live_train_apply')} onClick={v.onAgLiveTrainToggle} />
              </div>
              <div className="ag-meta">{tr('agenttab.agent_pack', { agLiveTrainVersion: v.agLiveTrainVersion })}</div>
              <div className="ag-meta">{v.agLiveTrainNote}</div>
            </div>
          ) : (
            <div className="ag-scroll">
              {updates.length === 0 ? <div className="ag-meta ag-empty">{tr('agenttab.accepted_proposals_scenarios_leveling')}</div> : updates.map(u => (
                <div key={u.key} className="ag-upd">
                  <span className="tag">{u.kind}</span>
                  <span><b>{u.title}</b>{u.detail ? <span className="ag-meta" title={u.detail}>{u.detail}</span> : null}</span>
                  <span className="ag-meta">{u.time}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </Rail>
    </div>
  );
}
