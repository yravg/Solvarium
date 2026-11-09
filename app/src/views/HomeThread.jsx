// Home chat inline (owner 2026-11-03, board https://claude.ai/artifact/UkHgrxVMht4frMH3W39jPR): after a send on Home the centre column shows the
// thread of the active Assist session, as Claude Code does. The message pieces are Assist's own (AgentTab / AgentBits exports) and every action goes
// through v (send, Accept / Reject, feedback), so there is one chat engine and one session store; this file only lays the turns out. Lazy (HomeTab.jsx).
import React from 'react';
import { tr } from '../i18n/index.js';
import { formatAgentTime } from '../agent/steps.js';
import { pillLabels } from '../agent/mentions.js';
import { InlineHashes, PillLabels, AgentAvatar, Markdown, ProcessingSteps, StepsFold, MatchRows } from './AgentBits.jsx';
import LazyBoundary from './LazyBoundary.jsx';
import { ProposalCard, Thumbs, RefChips, MsgTools } from './AgentTab.jsx';
import CompareColumns from './chat/CompareColumns.jsx';
import { AgentRun } from './chat/agent/index.js';
import { makeApi } from '../workspace/api.js';

const AgentCards = React.lazy(() => import('./AgentCards.jsx'));
const ScheduleBuilder = React.lazy(() => import('./ScheduleBuilder.jsx'));

export default function HomeThread({ v, app }) { // app: the server answers (chat-shell CH03) settle into its chat state
  const end = React.useRef(null);
  const api = React.useMemo(() => (app ? makeApi(app) : null), [app]);
  const [building, setBuilding] = React.useState(null); // the description a "create a schedule of ..." reply hands to the Schedule Builder
  const groups = v.agEntityGroups || { wbs: [] };
  let wbsLabels; const labelsOf = () => wbsLabels || (wbsLabels = pillLabels(groups.wbs)); // once per render, only when a message shows a pill
  React.useEffect(() => { if (end.current) end.current.scrollIntoView({ block: 'end' }); }, [v.agMsgs.length, v.agBusy, (v.agStream || '').length]);
  return (
    <div className="home-thr-log" role="log" aria-label={tr('ws.hub.thread')}>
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
              <span>{m.agentLabel || tr('agenttab.schedule_agent')}</span>
              <span>{formatAgentTime(m.t, m.elapsedMs)}</span>
              {m.mode && m.mode.startsWith('llm:') ? <span className="tag">LLM</span> : null}
            </div>
            {m.raw && m.raw.compare && app ? <CompareColumns app={app} m={m.raw} /> : <>{/* chat-shell CH03: a server answer or a compare run, text only */}
            <StepsFold steps={m.steps} />
            {m.raw && m.raw.run ? <AgentRun run={m.raw.run} api={api} onSteer={v.onAgentSteer} onApprove={v.onAgentApprove} onReject={v.onAgentReject} /> : null}{/* CH18-CH20 seam */}
            <div className="ag-body"><Markdown text={m.text} nums={m.nums} onNum={v.onAgNum} /></div>
            <MatchRows groups={m.matchGroups} onFocus={v.onAgMatchFocus} flat />
            {m.proposal ? <ProposalCard p={m.proposal} onDecide={v.onAgentDecide} onFocus={v.onAgMatchFocus} flat /> : null}
            {m.raw && m.raw.builder ? <div><button type="button" className="btn primary" data-testid="home-build-open" onClick={() => setBuilding(m.raw.builder.describe)}>{tr('ws.hub.build_open')}</button></div> : null}
            <LazyBoundary name="Cards"><AgentCards m={m} v={v} /></LazyBoundary>
            <div className="ag-foot"><Thumbs msgKey={m.key} vote={m.feedback} onFeedback={v.onAgentFeedback} flat /><RefChips refs={m.refs} /></div>
            {m.text ? <MsgTools m={m} /> : null}
            </>}
          </div>
        ))}
        {v.agBusy ? (
          <div className="ag-msg">
            <div className="ag-who"><AgentAvatar size={16} />{tr('agenttab.schedule_agent')}</div>
            <div data-testid="agent-busy">
              <ProcessingSteps steps={v.agBusySteps} active />
              {v.agStream ? <div data-testid="agent-stream"><Markdown text={v.agStream} /></div> : null}
            </div>
          </div>
        ) : null}
      </PillLabels.Provider>
      <div ref={end} />
      {building ? (
        <div className="home-build" role="dialog" aria-modal="true" aria-label={tr('ws.home.build_label')} onKeyDown={e => { if (e.key === 'Escape') setBuilding(null); }}>
          <React.Suspense fallback={null}><ScheduleBuilder b={v.builder || {}} describe={building} onClose={() => setBuilding(null)} /></React.Suspense>
        </div>) : null}
    </div>
  );
}
