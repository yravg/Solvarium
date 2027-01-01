import React, { useState, useLayoutEffect, useRef, useImperativeHandle, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { text as T, paths } from './plannerDesk.ts';
import { tr } from '../../i18n/index.js';
import { buildInboxItems, inboxStats } from './simpleCollabStore.ts';
import type { InboxItem } from './simpleCollabStore.ts';
import type { SimpleCollabController } from './useSimpleCollab.ts';
import CollabInbox from './CollabInbox.tsx';
import SolvariumDriveDrawer from './SolvariumDriveDrawer.tsx';
import type { DriveRunPayload } from './driveTypes.ts';
import { WATCHDOG_LOG_EVENT, loadLocalTriggerStore } from './triggerStore.ts';
import type { WatchdogLogEntry } from './triggerTypes.ts';
import { resolveActiveOrg } from './workflowStore.ts';
import type { ScheduleProject } from './scenarioTypes.ts';
import './planner-desk.css';

const Coordination = React.lazy(() => import('./Coordination.tsx'));
const Comparison = React.lazy(() => import('./DemoScenarios.tsx'));
const PlannerWorkflows = React.lazy(() => import('./PlannerWorkflows.tsx'));

export interface PlannerDeskHandle {
  open: (key: string, q?: string, extra?: { target?: string | null }) => void;
}

export interface PlannerDeskRequest {
  q: string;
  project: ScheduleProject;
}

export interface PlannerDeskIntent {
  q: string;
  target: string | null;
}

export interface DriveLaunchSpec {
  bpId: string;
  note: string;
  runNow: boolean;
  seq: number;
}

export interface PlannerDeskProps {
  api?: React.Ref<PlannerDeskHandle>;
  app: Record<string, any>;
  scope: string;
  active: string;
  openKind: (key: string) => void;
  picker?: unknown;
  hideAi?: boolean;
  hideRep?: boolean;
  hideRes?: boolean;
  health?: Array<Record<string, any>>;
  msgs?: Array<Record<string, any>>;
  busy?: boolean;
  chatCollapsed: boolean;
  setChatCollapsed: (v: boolean) => void;
  play?: (id: string) => Promise<void> | void;
  onRunDrivePrompt?: (prompt: string) => Promise<void> | void;
  collab?: SimpleCollabController | null;
  onApplyProposal?: (proposalId: string) => void;
}

function Icon({ name }: { name: string }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export default function PlannerDesk({
  api,
  app,
  scope,
  active,
  openKind,
  picker,
  hideAi,
  hideRep,
  hideRes,
  health,
  msgs,
  busy,
  chatCollapsed,
  setChatCollapsed,
  play,
  onRunDrivePrompt,
  collab,
  onApplyProposal,
}: PlannerDeskProps) {
  const [intent, route] = useState<PlannerDeskIntent | null>(null);
  const mount = useRef<HTMLSpanElement | null>(null);
  const [host, setHost] = useState<Element | null>(null);
  const [panel, show] = useState<string>('');
  const [request, ask] = useState<PlannerDeskRequest | null>(null);
  const [driveOpen, setDriveOpen] = useState<boolean>(false);
  const [driveLaunch, setDriveLaunch] = useState<DriveLaunchSpec | null>(null);
  const [watchdogLogs, setWatchdogLogs] = useState<WatchdogLogEntry[]>(() => loadLocalTriggerStore(scope).logs);
  const project = app.project as ScheduleProject;
  const activeOrg = resolveActiveOrg(app);

  useLayoutEffect(() => {
    setHost(mount.current?.closest('.smw-root')?.querySelector('.smw-body') || null);
  }, []);
  useLayoutEffect(() => { show(''); }, [active, picker]);
  useLayoutEffect(() => { ask(null); show(''); setDriveOpen(false); }, [project]);

  React.useEffect(() => {
    setWatchdogLogs(loadLocalTriggerStore(scope).logs);
    const onWatchdog = (): void => setWatchdogLogs(loadLocalTriggerStore(scope).logs);
    window.addEventListener(WATCHDOG_LOG_EVENT, onWatchdog);
    return () => window.removeEventListener(WATCHDOG_LOG_EVENT, onWatchdog);
  }, [scope]);

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width:768px)');
    const compact = (): void => { if (mq.matches) setChatCollapsed(true); };
    compact();
    mq.addEventListener('change', compact);
    return () => mq.removeEventListener('change', compact);
  }, [setChatCollapsed]);

  React.useEffect(() => {
    if (!collab?.setFocus) return;
    if (panel === 'coord') collab.setFocus('schedule');
    else if (panel) collab.setFocus(panel);
    else collab.setFocus(active || 'schedule');
  }, [panel, active, collab]);

  const open = (key: string, q?: string, extra?: { target?: string | null }): void => {
    if (key !== 'chat' && window.matchMedia('(max-width:768px)').matches) setChatCollapsed(true);
    if (key === 'chat') { setChatCollapsed(false); show(''); return; }
    if (key === 'work') { show(''); return; }
    if (key === 'coord') { route({ q: q || '', target: extra?.target || null }); show('coord'); return; }
    if (key === 'canvas' || key === 'compare') {
      if (q || !request || request.project !== project) ask({ q: q || T.prompt, project });
      show(key);
      return;
    }
    if (key === 'inbox' || key === 'workflows') { show(key); return; }
    if (key === 'drive') { setDriveOpen(true); return; }
    show('');
    openKind(key);
  };

  useImperativeHandle(api, () => ({ open }));

  const queue = useMemo(
    () => buildInboxItems({ project, health, msgs: hideAi ? [] : msgs, feed: collab?.feed, watchdogs: watchdogLogs }),
    [project, health, hideAi, msgs, collab?.feed, watchdogLogs],
  );
  const stats = useMemo(() => inboxStats(queue, collab?.acks || {}), [queue, collab?.acks]);

  const handleRunDriveItem = async (payload: DriveRunPayload): Promise<void> => {
    if (!payload || !payload.item) return;
    setDriveOpen(false);
    if (payload.item.source === 'blueprint' && payload.item.blueprintId) {
      setDriveLaunch({ bpId: payload.item.blueprintId, note: payload.renderedPrompt, runNow: true, seq: Date.now() });
      show('workflows');
      return;
    }
    if (!hideAi) setChatCollapsed(false);
    if (onRunDrivePrompt) {
      await onRunDrivePrompt(payload.renderedPrompt);
      return;
    }
    if (play) await play('pb-brief');
  };

  const main = host?.querySelector('.smw-main');
  if (!main || !host) return <span hidden ref={mount} />;

  const keys = ['work', 'inbox', 'workflows', 'drive', 'coord', 'canvas', 'compare', 'gantt', ...(hideRep ? [] : ['reports'])];
  const selected = driveOpen ? 'drive' : (panel || (['gantt', 'reports'].includes(active) ? active : 'work'));
  const labelsMap = T as Record<string, string>;
  // UX-012: the workbench view strip, this desk's tab row and the side rail can announce the same bare word
  // ("Gantt", "Reports", ...) for three seats on one screen, so each seat composes its own region qualifier
  // into the announced name; the visible labels stay plain.
  const nav = (key: string, rail: boolean) => {
    const seatName = labelsMap[key] + ' ' + tr(rail ? 'ws.simple.q_rail' : 'ws.simple.q_tabs');
    return (
    <button
      type="button"
      key={key}
      data-testid={'desk-' + (rail ? 'rail-' : 'tab-') + key}
      aria-label={seatName}
      title={seatName}
      aria-current={selected === key ? 'page' : undefined}
      onClick={() => open(key)}
    >
      {rail && <Icon name={key} />}
      <span>{labelsMap[key]}</span>
      {key === 'inbox' && stats.openCount > 0 && <small>{stats.openCount}</small>}
    </button>
    );
  };

  const review = (r: InboxItem): void => {
    if (r.to === 'coord' && r.target) { open('coord', '', { target: r.target }); return; }
    if (r.to.startsWith('F')) { show(''); app.simpleSet(false); app.wsOpen(r.to, r.props); return; }
    open(r.to);
  };

  const comparing = panel === 'canvas' || panel === 'compare';
  const chat = host.querySelector('.smw-chat:not(.collapsed)');
  return (
    <>
      <span hidden ref={mount} />
      {createPortal(
        <nav className="pd-rail" aria-label={T.rail}>
          {keys.map((k) => nav(k, true))}
          {!hideAi && (
            <button type="button" aria-pressed={!chatCollapsed} data-testid="desk-chat" onClick={() => setChatCollapsed(!chatCollapsed)}>
              <Icon name="chat" />{T.chat}
            </button>
          )}
        </nav>,
        host,
      )}
      {createPortal(
        <>
          <nav className="pd-tabs" aria-label={T.tabs}>{keys.map((k) => nav(k, false))}</nav>
          {panel && (
            <div className="pd-content" data-testid={'desk-view-' + panel}>
              {comparing && request?.project === project && (
                <React.Suspense fallback={<p>{T.compare}</p>}>
                  <Comparison app={app} request={request} scope={scope} canvas={panel === 'canvas'} toggle={() => open('compare')} close={() => show('')} ask={(q) => open(panel, q)} />
                </React.Suspense>
              )}
              {panel === 'coord' && (
                <React.Suspense fallback={<p>{T.coord}</p>}>
                  <Coordination app={app} intent={intent} collab={collab} close={() => show('')} />
                </React.Suspense>
              )}
              {panel === 'workflows' && (
                <React.Suspense fallback={<p>{T.workflows}</p>}>
                  <PlannerWorkflows
                    app={app}
                    scope={scope}
                    project={project}
                    health={health || []}
                    hideAi={hideAi}
                    hideRep={hideRep}
                    hideRes={hideRes}
                    busy={busy}
                    onOpenStep={open}
                    onRunPlaybook={play}
                    onOpenDrive={() => setDriveOpen(true)}
                    driveLaunch={driveLaunch}
                    onBack={() => show('')}
                    onRevealChat={() => setChatCollapsed(false)}
                  />
                </React.Suspense>
              )}
              {!comparing && panel !== 'coord' && panel !== 'workflows' && collab && (
                <CollabInbox
                  project={project}
                  health={health || []}
                  msgs={hideAi ? [] : (msgs || [])}
                  watchdogs={watchdogLogs}
                  collab={collab}
                  onBack={() => show('')}
                  onReviewItem={review}
                  onApproveProposal={onApplyProposal}
                />
              )}
            </div>
          )}
        </>,
        main,
      )}
      {driveOpen && (
        <SolvariumDriveDrawer
          open={driveOpen}
          scope={scope}
          org={activeOrg}
          projectName={project?.name || ''}
          onClose={() => setDriveOpen(false)}
          onRunItem={handleRunDriveItem}
        />
      )}
      {chat && comparing && request && createPortal(<div className="sk-echo">{request.q}<br /><b>{T.summary}</b></div>, chat)}
    </>
  );
}
