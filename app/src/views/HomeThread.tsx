// Home chat inline (owner 2026-11-03, board https://claude.ai/artifact/UkHgrxVMht4frMH3W39jPR): after a send on Home the centre column shows the
// thread of the active Assist session, as Claude Code does. The message pieces are Assist's own (AgentTab / AgentBits exports) and every action goes
// through v (send, Accept / Reject, feedback), so there is one chat engine and one session store; this file only lays the turns out. Lazy (HomeTab.tsx).
import type { ReactElement } from 'react';
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { formatAgentTime } from '../agent/steps.ts';
import { pillLabels } from '../agent/mentions.js';
import { InlineHashes as RawInlineHashes, PillLabels, AgentAvatar, MatchRows } from './AgentBits.tsx';
import RawLazyBoundary from './LazyBoundary.tsx';
import { ProposalCard as RawProposalCard, RefChips, MsgTools } from './AgentTab.tsx';
import CompareColumns from './chat/CompareColumns.tsx';
import { AgentRun, agentRunProps } from './chat/agent/index.ts';
import { makeApi } from '../workspace/api.js';

const AgentCards = lazy(() => import('./AgentCards.tsx'));
const ScheduleBuilder = lazy(() => import('./ScheduleBuilder.tsx'));
const InlineHashes = RawInlineHashes as unknown as (props: Record<string, unknown>) => ReactElement | null;
const LazyBoundary = RawLazyBoundary as unknown as (props: Record<string, unknown>) => ReactElement | null;
const ProposalCard = RawProposalCard as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface ThreadMessage {
  key?: string | number;
  role: string;
  text?: string;
  t?: number;
  elapsedMs?: number;
  agentLabel?: string;
  matchGroups?: unknown;
  proposal?: { status?: string; dash?: boolean; [k: string]: unknown } | null;
  refs?: unknown[];
  raw?: { compare?: unknown; builder?: { describe: string }; [k: string]: unknown };
  [k: string]: unknown;
}

export interface HomeThreadProps {
  v: {
    agMsgs: ThreadMessage[];
    agBusy?: boolean;
    agStream?: string;
    agEntityGroups?: { wbs?: unknown[] };
    onAgMatchFocus?: unknown;
    onAgentDecide?: unknown;
    builder?: Record<string, unknown>;
    [k: string]: unknown;
  };
  app?: {
    histInfo?: () => { canUndo?: boolean; label?: string };
    undo?: () => void;
    [k: string]: unknown;
  } | null;
}

export default function HomeThread({ v, app }: HomeThreadProps) { // app: the server answers (chat-shell CH03) settle into its chat state
  const end = useRef<HTMLDivElement | null>(null);
  const api = useMemo(() => (app ? makeApi(app) : null), [app]);
  const [building, setBuilding] = useState<string | null>(null); // the description a "create a schedule of ..." reply hands to the Schedule Builder
  const groups = v.agEntityGroups || { wbs: [] };
  let wbsLabels: unknown;
  const labelsOf = () => wbsLabels || (wbsLabels = pillLabels(groups.wbs)); // once per render, only when a message shows a pill
  // CH18-CH20: AgentRun draws an agent reply (steps, answer with sources, thumbs, change summary, diff, Accept / Reject through v.onAgentDecide).
  // The latest turn sits in one fixed spot, live while busy and the reply after, so finished steps and queued notes survive the turn end.
  const msgs = v.agMsgs, last = msgs[msgs.length - 1];
  const tail = !v.agBusy && last && last.role === 'agent' && !(last.raw && last.raw.compare) ? last : null;
  const prevRun = useRef<unknown>(null);
  // Undo only for the newest accepted proposal while the newest undo step is still that Accept (state/commit.ts labels it Accept or Auto-apply);
  // any later edit hides it, so Undo never takes back something else
  const lastAcc = [...msgs].reverse().find(x => x.role === 'agent' && x.proposal && x.proposal.status === 'accepted');
  const undoFor = (m: ThreadMessage): (() => void) | undefined => {
    if (!app || !app.histInfo || m !== lastAcc) return undefined;
    const h = app.histInfo();
    return h.canUndo && (h.label === 'Accept' || h.label === 'Auto-apply') ? () => app.undo?.() : undefined;
  };
  // a dashboard proposal keeps its own card (ProposalCard draws its diff and Change…); AgentRun draws every other proposal
  const forRun = (m: ThreadMessage) => (m && m.proposal && m.proposal.dash ? { ...m, proposal: null } : m);
  const extras = (m: ThreadMessage) => (<>
    <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} flat />
    {m.proposal && m.proposal.dash ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} flat /> : null}
    {m.raw && m.raw.builder ? <div><button type="button" className="btn primary" data-testid="home-build-open" onClick={() => setBuilding(m.raw!.builder!.describe)}>{tr('ws.hub.build_open')}</button></div> : null}
    <LazyBoundary name="Cards"><AgentCards m={m as never} v={v as never} /></LazyBoundary>
    {m.refs && m.refs.length ? <div className="ag-foot"><RefChips refs={m.refs} /></div> : null}
    {m.text ? <MsgTools m={m} /> : null}
  </>);
  const live = v.agBusy || tail ? agentRunProps(v as never, (tail ? forRun(tail) : undefined) as never, { prev: prevRun.current as never, onUndo: tail ? undoFor(tail) : undefined, copy: false }) : null;
  useEffect(() => { prevRun.current = live ? live.run : null; });
  // the newest reply in view: the scroller goes to its end, where the sticky composer sits in its own place below the log, so the last card's
  // Accept / Reject are never under it (WF-T07; scrollIntoView({ block: 'end' }) put the log's end behind the composer)
  useEffect(() => { const sc = end.current && end.current.closest('.home-thr-log'); if (sc) sc.scrollTop = sc.scrollHeight; else if (end.current) end.current.scrollIntoView({ block: 'end' }); },
    [v.agMsgs.length, v.agBusy, (v.agStream || '').length, tail && tail.proposal ? tail.proposal.status : null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // a card that grows after it lands (the impact line, the diff) keeps the end in view while the reader is at the end
    const log = end.current && end.current.parentElement, sc = log && log.closest('.home-thr-log');
    if (!sc || typeof ResizeObserver === 'undefined') return undefined;
    let pinned = true; const onScroll = () => { pinned = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40; };
    const ro = new ResizeObserver(() => { if (pinned) sc.scrollTop = sc.scrollHeight; });
    ro.observe(log); sc.addEventListener('scroll', onScroll, { passive: true });
    return () => { ro.disconnect(); sc.removeEventListener('scroll', onScroll); };
  }, []);
  return (
    <div className="home-thr-log" role="log" aria-label={tr('ws.hub.thread')}>
      <PillLabels.Provider value={labelsOf}>
        {!v.agMsgs.length && !v.agBusy ? <p className="home-thr-empty" data-testid="home-thread-empty">{tr('ws.hub.thread_empty')}</p> : null}
        {v.agMsgs.map(m => m.role === 'user' ? (
          <div key={m.key} className="ag-msg">
            <div className="ag-who">{tr('agenttab.you')}</div>
            <div className="ag-q"><InlineHashes text={m.text} /></div>
          </div>
        ) : m === tail ? null : (
          <div key={m.key} className="ag-msg">
            {m.raw && m.raw.compare && app ? <>{/* chat-shell CH03: a compare run, text only */}
              <div className="ag-who"><AgentAvatar size={16} /><span>{m.agentLabel || tr('agenttab.schedule_agent')}</span><span>{formatAgentTime(m.t, m.elapsedMs)}</span></div>
              <CompareColumns app={app as never} m={m.raw as never} />
            </> : <>
              <AgentRun {...agentRunProps(v as never, forRun(m) as never, { onUndo: undoFor(m), copy: false })} api={api as never} compact />
              {extras(m)}
            </>}
          </div>
        ))}
        {live ? (
          <div key="live" className="ag-msg" data-testid={v.agBusy ? 'agent-busy' : undefined}>
            <AgentRun {...live} api={api as never} compact />
            {tail ? extras(tail) : null}
          </div>
        ) : null}
      </PillLabels.Provider>
      <div ref={end} />
      {building ? createPortal(
        <div className="home-build" role="dialog" aria-modal="true" aria-label={tr('ws.home.build_label')} onKeyDown={e => { if (e.key === 'Escape') setBuilding(null); }}>
          <Suspense fallback={null}><ScheduleBuilder b={v.builder || {}} describe={building} onClose={() => setBuilding(null)} /></Suspense>
        </div>, document.body) : null}
    </div>
  );
}
