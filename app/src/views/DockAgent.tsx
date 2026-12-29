// The Agent pane of the right dock over the app's own agent chat.
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../i18n/index.js';
import { editsProposedLine, estimatedImpactLine } from '../agent/wording.js';
import { formatAgentTime } from '../agent/steps.js';
import { pillLabels } from '../agent/mentions.js';
import { canEdit, useRole } from '../projects/role.ts';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { Card as RawCard } from '../workspace/shell/InspectorDock.jsx';
import { InlineHashes as RawInlineHashes, PillLabels, Markdown as RawMarkdown, ProcessingSteps, MatchRows as RawMatchRows } from './AgentBits.tsx';
import MentionInput from './MentionInput.tsx';
import ScheduleBuilder from './ScheduleBuilder.tsx';
import RawAuditLogView from './AuditLogView.tsx';
import RawLazyBoundary from './LazyBoundary.tsx';
import { ProposalCard, MsgTools, RefChips, SpeedToggle, TemplatesCard, Thumbs, HistorySection } from './AgentTab.tsx';
import { runDockInsights } from './DockAgentHead.tsx';
import { useBus } from '../workspace/components/useBus.js';

type LooseComp = (props: Record<string, any>) => React.ReactElement | null;
const G = RawG as LooseComp;
const Card = RawCard as LooseComp;
const InlineHashes = RawInlineHashes as LooseComp;
const Markdown = RawMarkdown as LooseComp;
const MatchRows = RawMatchRows as LooseComp;
const AuditLogView = RawAuditLogView as LooseComp;
const LazyBoundary = RawLazyBoundary as unknown as LooseComp;

export interface DockAgentProps {
  v: any;
  app: any;
  act?: { id?: string } | null;
  sampleId?: string | null;
}

const AgentCards = React.lazy(() => import('./AgentCards.tsx'));
const hash = (s: string): string => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);

function Prop({ m, v, onDecide }: { m: any; v: any; onDecide: (t: any, yes: boolean) => void }) {
  const p = m.proposal, pending = p.status === 'pending' && !p.expired, view = !canEdit(useRole());
  const n = p.editCount != null ? p.editCount : (p.edits || []).length;
  const impact = pending && p.impact ? estimatedImpactLine(p.impact, p.impact.unit || 'd') : '';
  return (
    <>
      <div className="prop" data-testid="agent-proposal"><b>{tr('ws.dk.ag_prop')}</b>
        <div className="dk-prop-t">{p.summary ? <InlineHashes text={p.summary} /> : editsProposedLine(n)}{impact ? ' ' + impact + (p.impact.finishLabel ? tr('agenttab.finish', { finishLabel: p.impact.finishLabel }) : '') : ''}</div>
        <div className="dk-prop-b">
          {pending && view ? <span className="dk-tag" data-testid="agent-view-only" title={tr('roles.viewer_tip')}>{tr('roles.view_only')}</span>
            : pending && p.planOnly ? <span className="dk-tag" data-testid="agent-plan-only" title={tr('agenttab.plan_only_tip')}>{tr('agenttab.plan_only')}</span>
            : pending ? <><button type="button" className="dk-btn sm pri" data-testid="agent-accept" title={tr('agenttab.accept_tip')} onClick={() => onDecide(p.t, true)}>{tr('agenttab.accept')}</button><button type="button" className="dk-btn sm" data-testid="agent-reject" onClick={() => onDecide(p.t, false)}>{tr('agenttab.reject')}</button></>
              : <span className="dk-muted">{p.status === 'accepted' ? tr('agenttab.accept') : tr('agenttab.reject')}</span>}
        </div>
      </div>
      <div className="dk-live mx"><ProposalCard p={p} onDecide={onDecide} onFocus={v.onAgMatchFocus} onForkWhatIf={v.onAgentForkWhatIf} bare /></div>
    </>
  );
}

function DockHistory({ v, app, close }: { v: any; app: any; close: () => void }) {
  const secs = (v.agHistory || []).map((sec: any) => ({
    ...sec,
    groups: sec.groups.map((g: any) => ({
      ...g,
      items: g.items.map((s: any) => ({ ...s, onOpen: () => { s.onOpen(); close(); }, onFork: () => { app.agentSessionFork(s.id); close(); } })),
    })),
  }));
  return (
    <div className="dk-ascroll dk-hist" data-testid="agent-dock-history-list">
      <div className="dk-fh"><b>{tr('agenttab.history')}</b><span className="dk-sp" /><button type="button" className="dk-btn sm" data-testid="agent-dock-new" onClick={() => { v.onAgSessionNew(); close(); }}>{tr('agenttab.new_2')}</button></div>
      <input value={v.agSessionQuery || ''} onChange={v.onAgSessionQuery} placeholder={tr('agenttab.search_chats')} aria-label={tr('agenttab.search_chats')} className="rail-filter" data-testid="agent-dock-history-search" />
      {secs.map((sec: any) => <HistorySection key={sec.key} sec={sec} />)}
    </div>
  );
}

export default function DockAgent({ v, app, act, sampleId }: DockAgentProps) {
  const [hist, setHist] = useBus('agentDockHist', false), [ins] = useBus('agentInsights', null);
  const [input, setInput] = useState('');
  const [tool, setTool] = useState<'examples' | 'templates' | null>(null);
  const [building, setBuilding] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [summary, setSummary] = useState(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; }, [v.agMsgs.length, v.agBusy]);
  const seen = useRef(v.agDraftRev);
  useEffect(() => { if (v.agDraftRev === seen.current) return; seen.current = v.agDraftRev; if (v.agDraft != null) { setInput(v.agDraft); inputRef.current?.focus(); } }, [v.agDraftRev]);
  const send = () => { const t = input.trim(); if (!t) return; setInput(''); v.onAgentSend(t); };
  const ask = (t: string) => { setTool(null); v.onAgentSend(t); };
  const groups = v.agEntityGroups || { activity: [], wbs: [], code: [] };
  let wbsLabels: any;
  const labelsOf = () => wbsLabels || (wbsLabels = pillLabels(groups.wbs));
  const id = act && act.id ? hash(act.id) : null;
  const qs = [sampleId && tr('ws.dk.ag_q1', { id: hash(sampleId) }), id && tr('ws.dk.ag_q2', { id }), tr('ws.dk.ag_q3')].filter(Boolean) as string[];
  const scenarios: any[] = v.agScenarios || [], examples: string[] = v.agExamples || [];
  if (hist) return <DockHistory v={v} app={app} close={() => setHist(false)} />;
  return (
    <>
      <div className="dk-ascroll" ref={threadRef}>
        <PillLabels.Provider value={labelsOf}>
          <div className="dk-chat">
            <div className="m">{tr('ws.dk.ag_hello')}</div>
            {v.agMsgs.map((m: any) => m.role === 'user' ? <div key={m.key} className="m me"><InlineHashes text={m.text} /></div> : (
              <React.Fragment key={m.key}>
                <div className="m"><Markdown text={m.text} nums={m.nums} onNum={v.onAgNum} /></div>
                {m.proposal ? <Prop m={m} v={v} onDecide={v.onAgentDecide} /> : null}
                <div className="dk-live mx">
                  <span className="dk-muted">{m.agentLabel || tr('agenttab.schedule_agent')} {formatAgentTime(m.t, m.elapsedMs)}{m.mode && m.mode.startsWith('llm:') ? ' LLM' : ''}</span>
                  {m.raw && m.raw.generated ? <span className="dk-tag" data-testid="agent-generated" title={tr('ws.dk.ag_gen_tip')}>{tr('ws.dk.ag_gen')}</span> : null}
                  <ProcessingSteps steps={m.steps} compact />
                  <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} />
                  <LazyBoundary name="Cards"><AgentCards m={m} v={v} /></LazyBoundary>
                  {m.scenarioLine ? <div>{tr('agenttab.created_scenario')} {m.scenarioLine}</div> : null}
                  <Thumbs msgKey={m.key} vote={m.feedback} onFeedback={v.onAgentFeedback} />
                  <RefChips refs={m.refs} />
                  {m.text ? <MsgTools m={m} /> : null}
                </div>
              </React.Fragment>
            ))}
            {v.agBusy ? <div className="m" data-testid="agent-busy"><ProcessingSteps steps={v.agBusySteps} active compact />{v.agStream ? <div data-testid="agent-stream" aria-live="polite"><Markdown text={v.agStream} /></div> : null}</div> : null}
            {ins && ins.busy ? <div className="m" data-testid="agent-insights-busy" role="status">{tr('ws.dk.ag_running')}</div> : null}
            {ins && ins.err ? <div className="m err" data-testid="agent-insights-error" role="alert">{tr('ws.dk.ag_err', { msg: ins.err })}</div> : null}
            {v.agMsgs.length ? null : <div className="qs" data-testid="agent-inline-examples">{qs.map((q) => <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
          </div>
        </PillLabels.Provider>
        <div className="dk-live">
          <Card title={tr('ws.ag.menu')} testid="agent-top-menu">
            <span className="dk-muted" style={{ color: v.agStatusColor }} data-testid="agent-status">{v.agStatus}</span>
            <div className="dk-chips">
              <button type="button" className="dk-btn sm" onClick={() => setTool((t) => (t === 'examples' ? null : 'examples'))} aria-expanded={tool === 'examples'}>{tr('agenttab.try_examples')}</button>
              <button type="button" className="dk-btn sm" onClick={() => setTool((t) => (t === 'templates' ? null : 'templates'))} aria-expanded={tool === 'templates'}>{tr('agenttab.templates')}</button>
              <button type="button" className="dk-btn sm" data-testid="agent-build" onClick={() => setBuilding(true)}>{tr('builder.open_btn')}</button>
              <button type="button" className="dk-btn sm" data-testid="agent-audit" onClick={() => setAuditing(true)}>{tr('audit.open_btn')}</button>
              <button type="button" className="dk-btn sm" data-testid="agent-summary-toggle" aria-expanded={summary} onClick={() => setSummary((s) => !s)}>{tr('ws.ag.summary_link')}</button>
              <button type="button" className="dk-btn sm" data-testid="agent-insights-run" title={tr('ws.dk.ag_gen_tip')} disabled={v.agBusy || !!(ins && ins.busy)} onClick={() => runDockInsights(app, false)}>{tr('ws.dk.ag_run')}</button>
              <SpeedToggle chat={v.agChat} dock />
            </div>
            {tool === 'examples' ? examples.map((ex, i) => <button type="button" key={i} className="dk-btn sm" onClick={() => ask(ex)}><InlineHashes text={ex} /></button>) : null}
            {tool === 'templates' ? <TemplatesCard compact project={v.agProject} onSend={ask} onClose={() => setTool(null)} /> : null}
            {summary && v.agSummary && v.agSummary() ? <pre className="dk-pre">{v.agSummary()}</pre> : null}
            {scenarios.length ? <div className="dk-chips">{scenarios.map((s) => <button type="button" key={s.key} className={'dk-chip' + (s.active ? ' on' : '')} onClick={s.onClick}>{s.name}</button>)}</div> : null}
          </Card>
        </div>
      </div>
      <div className="dk-comp ag" data-testid="agent-composer">
        <MentionInput value={input} onChange={setInput} onSubmit={send} disabled={false} groups={groups} compact dock inputRef={inputRef} placeholder={tr('ws.dk.ag_ph')} />
        <button type="button" className="dk-btn sm pri" data-testid="agent-send" onClick={send} disabled={v.agBusy} aria-label={tr('ws.ag.send')}><G n="chevu" s={14} /></button>
      </div>
      {building ? <ScheduleBuilder b={v.builder} onClose={() => setBuilding(false)} /> : null}
      {auditing ? <AuditLogView project={v.agProjectCode} onClose={() => setAuditing(false)} /> : null}
    </>
  );
}
