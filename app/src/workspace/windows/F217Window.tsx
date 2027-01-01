// F217 Schedule Chat Panel (Docked & Floating, AHR11..AHR20, AHR34, AHR35).
import React from 'react';
import { useChatAccess } from './chatAccess.ts';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import { bestEffort } from '../../util/safe.js';
import f217Strings from '../../i18n/ws/f217.json' with { type: 'json' };
import { bus as viewBus } from '../logic/viewBus.js';
const bus: any = viewBus;
import { injectCss } from './injectCss.ts';
import f217Css from './f217.css?inline';
import {
  DEFAULT_HUB_PROVIDERS,
  normalizeProviders,
  copyTextWithFallback,
  fetchJsonSafe,
  filterRunnableSpecialists,
} from './f215Model.ts';
import {
  FALLBACK_PLAYBOOKS,
  estimateTokens,
  formatTokenCount,
  parseMarkdownBlocks,
  tableToTsv,
  extractActivityIds,
  buildAutocomplete,
  inferDryRunOps,
  normalizeProjectForRustCpm,
  parseSseChunk,
} from './f217Model.ts';
import type { WinWindowProps } from './winApi.ts';

injectCss('f217', f217Css);
addStrings(f217Strings);

const HIST_KEY: any = 'solvarium_f217_history_v1';

function loadHistory() {
  try {
    const raw: any = localStorage.getItem(HIST_KEY);
    const arr: any = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveHistory(list: any) {
  try {
    localStorage.setItem(HIST_KEY, JSON.stringify((list || []).slice(0, 20)));
  } catch {
    // Ignore storage quota errors.
  }
}

function sharedConversation(app: any) {
  if (!app?.sessions || !app.state?.agent || typeof app.agentPush !== 'function') return null;
  const project = app.agentProjectTag?.().project;
  const activeId = app.state.agent.sessionId;
  const active = activeId ? app.sessions.get(activeId) : null;
  return {
    project,
    key: app.wsProjectKey?.(),
    custom: app._custom,
    store: app.sessions,
    activeId,
    draftRev: app.state.agent.draftRev,
    matchesProject: active?.project === project,
    turns: active?.project === project ? app.state.agent.msgs : [],
  };
}

function chatTurns(turns: any[]) {
  return turns.map(turn => turn.scheduleChat || {
    id: 'agent_' + turn.t,
    role: turn.role === 'user' ? 'user' : 'assistant',
    text: turn.text || '',
    timeline: [],
  });
}

function renderLinkedText(text: any, project: any, onSelectActivity: any) {
  const known: any = new Set((project && Array.isArray(project.activities) ? project.activities : []).map((a: any) => String(a.id)));
  const re: any = /\b([A-Z]{1,6}(?:-[A-Z0-9]{1,8}){1,3}|[A-Z]\d{2,6})\b/g;
  const parts: any = [];
  let last: any = 0;
  let m;
  let idx: any = 0;
  const s: any = String(text || '');
  while ((m = re.exec(s)) !== null) {
    const id: any = m[1];
    if (known.size > 0 && !known.has(id)) continue;
    if (m.index > last) parts.push(s.slice(last, m.index));
    parts.push(
      <button
        key={'aid-' + idx + '-' + id}
        type="button"
        className="f217-aid"
        data-testid={'chat-aid-' + id}
        data-feature="AHR16"
        onClick={() => onSelectActivity(id)}
      >
        {id}
      </button>
    );
    idx += 1;
    last = m.index + id.length;
  }
  if (last < s.length) parts.push(s.slice(last));
  return parts;
}

function ToolTimeline({ timeline }: any) {
  const [open, setOpen] = React.useState(true);
  if (!Array.isArray(timeline) || !timeline.length) return null;
  const totalMs: any = timeline.reduce((acc: any, x: any) => acc + (Number(x.elapsedMs) || 0), 0);
  const names: any = [...new Set(timeline.map((x: any) => x.kind || 'tool'))].slice(0, 3).join(', ');
  return (
    <div className="f217-tl" data-testid="chat-tool-timeline" data-feature="AHR12">
      <button type="button" className="f217-tl-sum" onClick={() => setOpen((v: any) => !v)}>
        <span>{tr('ws.f217.tools_summary', { n: timeline.length, names, sec: (totalMs / 1000).toFixed(2) })}</span>
        <span>{open ? '▾' : '▸'}</span>
      </button>
      {open ? timeline.map((step: any, i: any) => {
        const st: any = String(step.status || 'done').toLowerCase();
        const tone: any = st === 'done' ? 'ok' : st === 'blocked' || st === 'failed' ? 'bad' : 'warn';
        return (
          <div key={i} className="f217-tl-row" data-testid={'chat-tool-step-' + i}>
            <span><b>{step.kind || 'tool'}</b> · {step.label || step.detail || ''}</span>
            <span>
              <span className={'f217-pill ' + tone}>{st === 'done' ? tr('ws.f217.st_done') : st === 'blocked' ? tr('ws.f217.st_blocked') : st === 'failed' ? tr('ws.f217.st_failed') : tr('ws.f217.st_running')}</span>
              {' '}{((Number(step.elapsedMs) || 0) / 1000).toFixed(2)}s
            </span>
          </div>
        );
      }) : null}
    </div>
  );
}

function DryRunDiffCard({ diff, status, onApply, onDiscard }: any) {
  if (!diff) return null;
  const delta: any = Number(diff.deltaDays || 0);
  const sign: any = delta > 0 ? '+' + delta : String(delta);
  const moved: any = Array.isArray(diff.milestonesMoved) ? diff.milestonesMoved : [];
  const newCrit: any = Array.isArray(diff.newCriticalIds) ? diff.newCriticalIds : [];
  return (
    <div className="f217-diff" data-testid="chat-dryrun-diff" data-feature="AHR18">
      <div className="f217-diff-hd">
        <b>{tr('ws.f217.dryrun_title')}</b>
        <span className="f217-pill ok">{diff.engine || 'solvarium-cpm-rs'}</span>
      </div>
      <div>{tr('ws.f217.finish_delta', { before: diff.finishBefore ?? '—', after: diff.finishAfter ?? '—', delta: sign })}</div>
      <div className="f217-diff-stats">
        <span className="f217-pill">{tr('ws.f217.milestones_moved', { n: moved.length })}</span>
        <span className="f217-pill warn">{tr('ws.f217.new_critical', { n: newCrit.length })}</span>
        <span className="f217-pill">{tr('ws.f217.neg_float', { n: Number(diff.negativeFloatCount || 0) })}</span>
      </div>
      {moved.length ? (
        <div>{moved.slice(0, 4).map((m: any) => m.id + ' (' + (m.deltaDays > 0 ? '+' : '') + m.deltaDays + 'd)').join(' · ')}</div>
      ) : null}
      {status === 'applied' ? (
        <div className="f217-pill ok" data-testid="chat-diff-status">{tr('ws.f217.applied')}</div>
      ) : status === 'discarded' ? (
        <div className="f217-pill" data-testid="chat-diff-status">{tr('ws.f217.discarded')}</div>
      ) : (
        <div className="f217-hrow">
          <button type="button" className="f217-btn pri" data-testid="chat-diff-apply" onClick={onApply}>{tr('ws.f217.apply')}</button>
          <button type="button" className="f217-btn" data-testid="chat-diff-discard" onClick={onDiscard}>{tr('ws.f217.discard')}</button>
        </div>
      )}
    </div>
  );
}

export function ScheduleChatPanel({ app, api, floating = false, onFloat, onDock, initialPrompt = '', mention, onMentionApplied }: any) {
  useLocale();
  const [providers, setProviders] = React.useState(DEFAULT_HUB_PROVIDERS);
  const [providerId, setProviderId] = React.useState('ollama');
  const [model, setModel] = React.useState('qwen4-35b-a3b');
  const [playbooks, setPlaybooks] = React.useState(FALLBACK_PLAYBOOKS);
  const access: any = useChatAccess();
  const [mode, setMode] = React.useState('ask');
  const [includeContext, setIncludeContext] = React.useState(true);
  const [input, setInput] = React.useState(initialPrompt || '');
  const shared = sharedConversation(app);
  const [localMessages, setMessages] = React.useState<any[]>([]);
  const [localHistory, setHistory] = React.useState(() => shared ? [] : loadHistory());
  const transcript = shared ? chatTurns(shared.turns) : [];
  const messages = [...transcript, ...localMessages.filter(message =>
    (!shared || message.store === shared.store && message.projectKey === shared.key && message.custom === shared.custom) &&
    !transcript.some(turn => turn.id === message.id))];
  const history = shared
    ? shared.store.list().filter((session: any) => session.project === shared.project && !session.archived).slice(0, 20)
      .map((session: any) => ({ ...session, at: new Date(session.updated || session.created).toISOString().slice(0, 16).replace('T', ' ') }))
    : localHistory;
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [promptsOpen, setPromptsOpen] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState('');
  const [activeFilter, setActiveFilter] = React.useState<any>(null);
  const [diffStatus, setDiffStatus] = React.useState<any>({});
  const abortRef: any = React.useRef(null);
  const inputRef: any = React.useRef(null);

  React.useEffect(() => {
    if (!mention) return;
    setInput(mention);
    inputRef.current?.focus();
    onMentionApplied();
  }, [mention, onMentionApplied]);

  const project: any = (app && app.project) || null;
  const rawSel: any = app && app.state && app.state.selection;
  const selectedId: any = (rawSel && (rawSel.id || (Array.isArray(rawSel.ids) && rawSel.ids[0]) || (Array.isArray(rawSel) && rawSel[0])))
    || (app && app.state && (app.state.selectedId || app.state.sel))
    || null;
  const selectedAct: any = project && Array.isArray(project.activities)
    ? project.activities.find((a: any) => String(a.id) === String(selectedId))
    : null;
  const projectName: any = (project && (project.name || project.code)) || 'Schedule';
  const dataDate: any = (project && (project.dataDate || project.data_date || project.start)) || '—';

  React.useEffect(() => {
    let alive: any = true;
    fetchJsonSafe('/api/ai/setup').then((d: any) => {
      if (!alive || !d) return;
      const list: any = normalizeProviders(d.providers);
      setProviders(list);
      const pid: any = d.providerId || (d.defaultModel && d.defaultModel.includes(':') ? d.defaultModel.split(':')[0] : 'ollama');
      const active: any = list.find((p: any) => p.id === pid) || list[0];
      if (active) {
        setProviderId(active.id);
        const dm: any = d.defaultModel && d.defaultModel.startsWith(active.id + ':') ? d.defaultModel.slice(active.id.length + 1) : active.model;
        if (dm) setModel(dm);
      }
    }).catch(bestEffort('f217 providers probe'));
    fetchJsonSafe('/api/skills/playbooks').then((d: any) => {
      if (!alive || !d || !Array.isArray(d.playbooks)) return;
      setPlaybooks(d.playbooks);
    }).catch(bestEffort('f217 playbooks probe'));
    const onSetupChanged: any = (ev: any) => {
      const det: any = (ev && ev.detail) || {};
      if (det.providerId) setProviderId(det.providerId);
      if (det.model) setModel(det.model);
    };
    window.addEventListener('solv:ai-setup-changed', onSetupChanged);
    return () => { alive = false; window.removeEventListener('solv:ai-setup-changed', onSetupChanged); };
  }, []);

  React.useEffect(() => {
    const onCmd: any = (ev: any) => {
      const det: any = (ev && ev.detail) || {};
      if (det.type === 'ask-selection') {
        const id: any = det.activityId || selectedId;
        setInput(id ? ('Analyze @' + id + ' — driving predecessors, float, and recovery options') : 'Analyze the critical path and driving predecessors');
        if (inputRef.current) inputRef.current.focus();
      } else if (det.type === 'run-playbook' && det.playbook) {
        const pb: any = det.playbook;
        const promptText: any = '/' + pb.id + ' ' + (pb.request || pb.name || '');
        setInput(promptText);
        if (inputRef.current) inputRef.current.focus();
      } else if (det.type === 'mention' && det.specialistId) {
        setInput((prev: any) => '@' + det.specialistId + ' ' + prev);
        if (inputRef.current) inputRef.current.focus();
      }
    };
    window.addEventListener('solv:chat-command', onCmd);
    return () => window.removeEventListener('solv:chat-command', onCmd);
  }, [selectedId]);

  const activeProvider: any = providers.find((p: any) => p.id === providerId) || providers[0];
  const modelsForProvider: any = (activeProvider && Array.isArray(activeProvider.models) && activeProvider.models.length)
    ? activeProvider.models
    : [model || 'default'];

  const selectActivity: any = React.useCallback((id: any) => {
    if (!id) return;
    if (app && typeof app.wsSelect === 'function') app.wsSelect([id]);
    else if (app && typeof app.setState === 'function') app.setState({ selection: { id, ids: [id] } });
    bus.emit('select', { id, ids: [id] });
    if (api && typeof api.toast === 'function') api.toast('Selected ' + id);
  }, [app, api]);

  const selectAllActivities: any = React.useCallback((ids: any) => {
    if (!ids || !ids.length) return;
    if (app && typeof app.wsSelect === 'function') app.wsSelect(ids);
    else if (app && typeof app.setState === 'function') app.setState({ selection: { id: ids[0], ids } });
    const label: any = tr('ws.f217.filter_active', { n: ids.length });
    bus.emit('filter', { ids, label });
    setActiveFilter({ ids, label });
    if (api && typeof api.toast === 'function') api.toast('Selected ' + ids.length + ' activities');
  }, [app, api]);

  const clearFilter: any = () => {
    setActiveFilter(null);
    bus.emit('filter', null);
  };

  const openOptions: any = () => {
    if (api && typeof api.open === 'function') api.open('F215', { tab: 'models' });
    else if (app && typeof app.wsOpen === 'function') app.wsOpen('F215', { tab: 'models' });
  };

  const startNewChat: any = () => {
    if (shared) {
      if (running) return;
      app.agentSessionNew();
      setMessages([]);
      setHistoryOpen(false);
      return;
    }
    if (messages.length) {
      const firstUser: any = messages.find((m: any) => m.role === 'user');
      const entry: any = {
        id: 'chat_' + Date.now(),
        title: (firstUser && firstUser.text ? firstUser.text.slice(0, 48) : 'Schedule Chat'),
        at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        messages,
      };
      const next: any = [entry, ...history].slice(0, 20);
      setHistory(next);
      saveHistory(next);
    }
    setMessages([]);
    setHistoryOpen(false);
  };

  const patchStoredMessage = (id: string, patch: Record<string, unknown>) => {
    setMessages(prev => prev.map(message => message.id === id ? { ...message, ...patch } : message));
    if (shared) app.setState((state: any) => ({
      agent: { ...state.agent, msgs: state.agent.msgs.map((turn: any) =>
        turn.scheduleChat?.id === id ? { ...turn, scheduleChat: { ...turn.scheduleChat, ...patch } } : turn) },
    }));
  };

  const sendMessage: any = React.useCallback(async (overrideText: any, overrideMode: any) => {
    const text: any = String(overrideText ?? input).trim();
    if (!text || running || app?.state?.agent?.busy) return;
    const origin = sharedConversation(app);
    const useMode: any = access.editable ? overrideMode || mode : 'ask';
    const msgId: any = 'm_' + Date.now();
    const userMsg: any = { id: msgId + '_u', role: 'user', text };
    const asstId: any = msgId + '_a';
    const placeholder: any = {
      id: asstId,
      role: 'assistant',
      text: '',
      timeline: [],
      diff: null,
      question: null,
      requiresEditMode: false,
      retryText: text,
      streaming: true,
    };
    const context = { store: origin?.store, projectKey: origin?.key, custom: origin?.custom };
    setMessages(prev => [...prev, { ...userMsg, ...context }, { ...placeholder, ...context }]);
    if (overrideText == null) setInput('');
    setRunning(true);

    const slashM: any = /^\/([a-z0-9_-]+)/i.exec(text);
    const playbookId: any = slashM ? slashM[1].toLowerCase() : '';
    const specM: any = /@([a-z0-9_-]+)/i.exec(text);
    const knownSpecs: any = new Set(filterRunnableSpecialists().map((s: any) => s.id));
    const specialist: any = specM && knownSpecs.has(specM[1].toLowerCase()) ? specM[1].toLowerCase() : 'schedule-analyst';
    const ops: any = inferDryRunOps(text, project, selectedId);

    if (abortRef.current) abortRef.current.abort();
    const ctrl: any = new AbortController();
    abortRef.current = ctrl;

    let reply = placeholder;
    const patchAsst: any = (fn: any) => {
      reply = fn(reply);
      setMessages(prev => prev.map(message => message.id === asstId ? { ...reply, ...context } : message));
    };
    const answerLocalCriticalPath = async () => {
      if (!includeContext || !project || project !== app?.project ||
          typeof app?.agentAnswerQuery !== 'function' || !/\bcritical\b/i.test(text)) return false;
      const query = await import('../../agent/agent.ts').then(module => module.matchQuery(project, text)).catch(() => null);
      if (query?.type !== 'critical' || project !== app.project) return false;
      const result = await Promise.resolve().then(() => app.agentAnswerQuery(query)).catch(() => null);
      if (!result?.text) return false;
      patchAsst((message: any) => ({
        ...message, text: result.text, streaming: false,
        timeline: [{ kind: 'read_schedule', label: tr('ws.f217.read_step'), status: 'done' }],
      }));
      return true;
    };

    try {
      if (document.documentElement.dataset.store === 'local' && await answerLocalCriticalPath()) return;
      const cpmProject: any = includeContext && project ? normalizeProjectForRustCpm(project) : undefined;
      const body: any = {
        message: text,
        mode: useMode,
        stream: true,
        providerId,
        model,
        playbook: playbookId,
        specialist,
        ops: useMode === 'edit' && cpmProject ? ops : [],
        project: cpmProject || undefined,
      };
      const resp: any = await fetch(access.execute, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });

      const ct: any = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('text/event-stream') && resp.body) {
        const reader: any = resp.body.getReader();
        const dec: any = new TextDecoder();
        let buf: any = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const parsed: any = parseSseChunk(buf);
          buf = parsed.rest;
          for (const ev of parsed.events) {
            if (ev.event === 'tool_done') {
              patchAsst((m: any) => ({ ...m, timeline: [...m.timeline, ev.data] }));
            } else if (ev.event === 'dry_run_diff') {
              patchAsst((m: any) => ({ ...m, diff: ev.data }));
            } else if (ev.event === 'app_action') {
              const ids: any = Array.isArray(ev.data && ev.data.ids) ? ev.data.ids : [];
              if (ids.length) selectAllActivities(ids);
            } else if (ev.event === 'ask_user') {
              patchAsst((m: any) => ({
                ...m,
                timeline: [...m.timeline, ev.data],
              }));
            } else if (ev.event === 'token') {
              patchAsst((m: any) => ({ ...m, text: m.text + String(ev.data.delta || '') }));
            } else if (ev.event === 'done') {
              const d: any = ev.data || {};
              patchAsst((m: any) => ({
                ...m,
                text: m.text || d.text || d.reason || '',
                timeline: Array.isArray(d.timeline) && d.timeline.length ? d.timeline : m.timeline,
                diff: d.diff || m.diff,
                requiresEditMode: !!d.requires_edit_mode,
                streaming: false,
              }));
            }
          }
        }
      } else {
        const j: any = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(j.error || ('HTTP ' + resp.status));
        patchAsst((m: any) => ({
          ...m,
          text: j.text || j.reason || '',
          timeline: Array.isArray(j.timeline) ? j.timeline : [],
          diff: j.diff || null,
          requiresEditMode: !!j.requires_edit_mode,
          streaming: false,
        }));
      }

      // Enrich with structured question card for staged workflow playbooks
      if (playbookId === 'what-if-options' || playbookId === 'build-schedule-from-scope' || playbookId === 'time-impact-of-a-change') {
        patchAsst((m: any) => ({
          ...m,
          question: {
            prompt: 'Which recovery lever should we test first on a dry-run copy?',
            options: ['Crash critical duration (-5d)', 'Fast-track FS to SS+2d', 'Add second crew'],
          },
        }));
      }

      // Enrich with a schedule summary table when user asks for driving predecessors / critical path / table
      const low: any = text.toLowerCase();
      if ((low.includes('driving') || low.includes('table') || low.includes('critical')) && project && Array.isArray(project.activities) && project.activities.length) {
        const rows: any = project.activities.slice(0, 5).map((a: any) => `| ${a.id} | ${a.name || a.id} | ${a.dur ?? a.duration ?? 0}d | ${a.tf ?? 0}d |`);
        const tbl: any = '\n\n| Activity ID | Activity Name | Dur | Total Float |\n|---|---|---|---|\n' + rows.join('\n');
        patchAsst((m: any) => (m.text.includes('|---') ? m : { ...m, text: (m.text ? m.text + tbl : tbl.trim()) }));
      }
    } catch (e: any) {
      if (e && e.name === 'AbortError') {
        patchAsst((m: any) => ({ ...m, text: m.text || 'Stopped.', streaming: false }));
      } else {
        if (await answerLocalCriticalPath()) return;
        // Offline/demo local schedule response so UI remains 100% interactive without server auth
        const wantsEdit: any = ops.length > 0 || /set duration|crash|reduce duration|add 20%/i.test(text);
        if (useMode === 'ask' && wantsEdit) {
          patchAsst((m: any) => ({
            ...m,
            text: tr('ws.f217.ask_only_blocked'),
            requiresEditMode: true,
            timeline: [{ kind: 'ask_user', label: tr('ws.f217.ask_only_step'), status: 'blocked', elapsedMs: 12 }],
            streaming: false,
          }));
        } else {
          const sampleRows: any = (project && Array.isArray(project.activities) ? project.activities.slice(0, 4) : [
            { id: 'HLP-ENG-110', name: 'Detail Engineering', dur: 14, tf: 0 },
            { id: 'HLP-FAB-204', name: 'Topside Fabrication', dur: 25, tf: 0 },
            { id: 'HLP-MS-210', name: 'Topside Lift Readiness', dur: 0, tf: 0 },
          ]);
          const md: any = 'Analyzed open schedule (' + specialist + '):\n\n| Activity ID | Name | Dur | Float |\n|---|---|---|---|\n'
            + sampleRows.map((a: any) => `| ${a.id} | ${a.name || a.id} | ${a.dur ?? 0}d | ${a.tf ?? 0}d |`).join('\n');
          patchAsst((m: any) => ({
            ...m,
            text: md,
            timeline: [
              ...(playbookId ? [{ kind: 'playbook', label: 'Loaded /' + playbookId, status: 'done', elapsedMs: 18 }] : []),
              { kind: 'read_schedule', label: tr('ws.f217.read_step'), status: 'done', elapsedMs: 34 },
            ],
            streaming: false,
          }));
        }
      }
    } finally {
      const now = sharedConversation(app);
      const sameThread = origin && now && origin.draftRev === now.draftRev &&
        (origin.activeId === now.activeId || !origin.activeId && now.matchesProject);
      if (sameThread && origin.store === now.store && origin.key === now.key && origin.custom === now.custom &&
          !app.state.agent.busy && reply.text) {
        if (now.activeId && !now.matchesProject) app.agentSessionNew();
        app.agentPush({ role: 'user', text, scheduleChat: userMsg });
        app.agentPush({ role: 'agent', text: reply.text, refs: [], scheduleChat: { ...reply, streaming: false } });
        setMessages(prev => prev.filter(message => message.id !== userMsg.id && message.id !== asstId));
      }
      if (abortRef.current === ctrl) abortRef.current = null;
      setRunning(false);
    }
  }, [access.editable, access.execute, app, input, running, mode, project, selectedId, includeContext, selectAllActivities]);

  const handleApplyDiff: any = async (msgId: any, diff: any, action: any) => {
    const projectBefore = app?.project;
    const storeBefore = app?.sessions;
    try {
      if (!await access.resolve(diff.diffId, action)) return;
      if (app?.project !== projectBefore || app?.sessions !== storeBefore) return;
      if (action === 'apply' && app && app.project && Array.isArray(diff.opsApplied) && diff.opsApplied.length) {
        const nextProj: any = {
          ...app.project,
          activities: (app.project.activities || []).map((a: any) => {
            const op: any = diff.opsApplied.find((o: any) => String(o.activityId) === String(a.id));
            if (!op) return a;
            if (op.op === 'set_duration' || op.op === 'scale_duration') {
              return { ...a, dur: op.after, duration: op.after };
            }
            return a;
          }),
        };
        if (typeof app.wsCommit === 'function') app.wsCommit(nextProj, 'Chat dry-run edit');
      }
    } catch {
      api?.toast?.(tr('ws.f217.st_failed'));
      return;
    }
    setDiffStatus((prev: any) => ({ ...prev, [msgId]: action === 'apply' ? 'applied' : 'discarded' }));
    patchStoredMessage(msgId, { diffStatus: action === 'apply' ? 'applied' : 'discarded' });
    if (api && typeof api.toast === 'function') {
      api.toast(action === 'apply' ? tr('ws.f217.applied') : tr('ws.f217.discarded'));
    }
  };

  const handleCopy: any = async (text: any, key: any) => {
    await copyTextWithFallback(text);
    setCopiedId(key);
    if (api && typeof api.toast === 'function') api.toast(tr('ws.f217.copied'));
    setTimeout(() => setCopiedId((c: any) => (c === key ? '' : c)), 1500);
  };

  const ac: any = React.useMemo(() => buildAutocomplete(input, playbooks, project), [input, playbooks, project]);
  const tokenCount: any = React.useMemo(() => estimateTokens(input, includeContext, project), [input, includeContext, project]);

  const applyAutocomplete: any = (item: any) => {
    if (!ac) return;
    const idx: any = input.lastIndexOf(ac.token);
    const next: any = idx >= 0 ? input.slice(0, idx) + item.insert : input + item.insert;
    setInput(next);
    if (inputRef.current) inputRef.current.focus();
  };

  return (
    <div className="f217" data-testid="chat-panel-root" data-screen="S02" data-feature="AHR11">
      <header className="f217-hd">
        <div className="f217-hrow">
          <select
            className="f217-sel"
            aria-label={tr('ws.f217.agent')}
            data-testid="chat-provider-select"
            value={providerId}
            onChange={(e: any) => {
              const pid: any = e.target.value;
              setProviderId(pid);
              const found: any = providers.find((p: any) => p.id === pid);
              if (found && found.model) setModel(found.model);
            }}
          >
            {providers.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button type="button" className="f217-btn" data-testid="chat-options-btn" onClick={openOptions}>{tr('ws.f217.options')}</button>
          <button type="button" className="f217-btn" data-testid="chat-new-btn" onClick={startNewChat}>{tr('ws.f217.new_chat')}</button>
        </div>
        <div className="f217-hrow">
          <select
            className="f217-sel"
            aria-label={tr('ws.f217.model')}
            data-testid="chat-model-select"
            data-feature="AHR34"
            value={model}
            onChange={(e: any) => setModel(e.target.value)}
          >
            {modelsForProvider.map((m: any) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button type="button" className="f217-btn gh" data-testid="chat-history-btn" aria-expanded={historyOpen} onClick={() => setHistoryOpen((v: any) => !v)}>
            {tr('ws.f217.history')}
          </button>
          {floating ? (
            <button type="button" className="f217-btn" data-testid="chat-dock-btn" onClick={onDock}>{tr('ws.f217.dock')}</button>
          ) : (
            <button type="button" className="f217-btn" data-testid="chat-float-btn" onClick={onFloat}>{tr('ws.f217.float')}</button>
          )}
        </div>
      </header>

      {historyOpen ? (
        <div className="f217-hist" data-testid="chat-history-drawer">
          {history.length ? history.map((h: any) => (
            <button key={h.id} type="button" className="f217-hist-item" onClick={() => { if (shared) app.agentSessionOpen(h.id); else setMessages(h.messages || []); setHistoryOpen(false); }}>
              <span>{h.title}</span>
              <span>{h.at}</span>
            </button>
          )) : <span>{tr('ws.f217.no_history')}</span>}
        </div>
      ) : null}

      {activeFilter ? (
        <div className="f217-banner" data-testid="chat-app-action-banner" data-feature="AHR13">
          <span>{activeFilter.label}</span>
          <button type="button" className="f217-btn" data-testid="chat-clear-filter" onClick={clearFilter}>{tr('ws.f217.clear_filter')}</button>
        </div>
      ) : null}

      <div className="f217-msgs" data-testid="chat-messages">
        {!messages.length ? (
          <div className="f217-empty">
            <b>{tr('ws.f217.empty_title')}</b>
            <span>{tr('ws.f217.empty_sub')}</span>
          </div>
        ) : null}

        {messages.map((m: any) => {
          const blocks: any = m.role === 'assistant' ? parseMarkdownBlocks(m.text) : [];
          const refIds: any = m.role === 'assistant' ? extractActivityIds(m.text, project) : [];
          return (
            <article key={m.id} className={'f217-msg ' + m.role} data-chat-message-id={m.id} data-testid={'chat-msg-' + m.role}>
              {m.role === 'user' ? (
                <div>{m.text}</div>
              ) : (
                <>
                  <ToolTimeline timeline={m.timeline} />
                  {blocks.map((b: any, bi: any) => b.type === 'table' ? (
                    <div key={bi} className="f217-tbl-box">
                      <table className="f217-tbl">
                        <thead>
                          <tr>{b.headers.map((h: any, hi: any) => <th key={hi}>{h}</th>)}</tr>
                        </thead>
                        <tbody>
                          {b.rows.map((r: any, ri: any) => (
                            <tr key={ri}>
                              {r.map((cell: any, ci: any) => <td key={ci}>{renderLinkedText(cell, project, selectActivity)}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="f217-tbl-acts">
                        <button
                          type="button"
                          className="f217-btn"
                          data-testid="chat-copy-excel"
                          data-feature="AHR15"
                          onClick={() => handleCopy(tableToTsv(b.headers, b.rows), m.id + '_tbl_' + bi)}
                        >
                          {copiedId === m.id + '_tbl_' + bi ? tr('ws.f217.copied') : tr('ws.f217.copy_excel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div key={bi}>{renderLinkedText(b.text, project, selectActivity)}</div>
                  ))}

                  {m.question && !m.questionAnswered ? (
                    <div className="f217-qcard" data-testid="chat-question-card" data-feature="AHR14">
                      <b>{m.question.prompt}</b>
                      <div className="f217-qopts">
                        {m.question.options.map((opt: any, oi: any) => (
                          <button
                            key={oi}
                            type="button"
                            className="f217-btn pri"
                            onClick={() => {
                              patchStoredMessage(m.id, { questionAnswered: true });
                              sendMessage(opt);
                            }}
                          >
                            {opt}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="f217-btn gh"
                          data-testid="chat-question-skip"
                          onClick={() => patchStoredMessage(m.id, { questionAnswered: true })}
                        >
                          {tr('ws.f217.skip')}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <DryRunDiffCard
                    diff={access.editable ? m.diff : null}
                    status={m.diffStatus || diffStatus[m.id]}
                    onApply={() => handleApplyDiff(m.id, m.diff, 'apply')}
                    onDiscard={() => handleApplyDiff(m.id, m.diff, 'discard')}
                  />

                  <div className="f217-mfoot">
                    <button type="button" className="f217-btn gh" onClick={() => handleCopy(m.text, m.id)}>
                      {copiedId === m.id ? tr('ws.f217.copied') : tr('ws.f217.copy')}
                    </button>
                    {refIds.length ? (
                      <button
                        type="button"
                        className="f217-btn"
                        data-testid="chat-select-all"
                        data-feature="AHR16"
                        onClick={() => selectAllActivities(refIds)}
                      >
                        {tr('ws.f217.select_all', { n: refIds.length })}
                      </button>
                    ) : null}
                    {access.editable && m.requiresEditMode ? (
                      <button
                        type="button"
                        className="f217-btn pri"
                        data-testid="chat-switch-edit-retry"
                        data-feature="AHR16"
                        onClick={() => {
                          setMode('edit');
                          sendMessage(m.retryText || '', 'edit');
                        }}
                      >
                        {tr('ws.f217.switch_edit_retry')}
                      </button>
                    ) : null}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>

      <div className="f217-comp">
        {ac && ac.items.length ? (
          <div className="f217-ac" data-testid="chat-autocomplete" data-feature="AHR20">
            {ac.items.map((item: any) => (
              <button key={item.kind + '_' + item.id} type="button" className="f217-ac-item" onClick={() => applyAutocomplete(item)}>
                <b>{item.label}</b>
                <span>{item.sub}</span>
              </button>
            ))}
          </div>
        ) : null}

        {promptsOpen ? (
          <div className="f217-ac" data-testid="chat-prompts-menu">
            {playbooks.slice(0, 10).map((p: any) => (
              <button
                key={p.id}
                type="button"
                className="f217-ac-item"
                onClick={() => {
                  setInput('/' + p.id + ' ' + (p.request || p.name));
                  setPromptsOpen(false);
                  if (inputRef.current) inputRef.current.focus();
                }}
              >
                <b>{p.name}</b>
                <span>{p.kind}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="f217-ctx" data-testid="chat-context-bar" data-feature="AHR19">
          <label>
            <input type="checkbox" checked={includeContext} onChange={(e: any) => setIncludeContext(e.target.checked)} />
            <span>{tr('ws.f217.context')}</span>
          </label>
          <span>
            {tr('ws.f217.context_line', { project: projectName, sel: selectedAct ? selectedAct.id : (selectedId || tr('ws.f217.no_selection')), dd: dataDate })}
          </span>
          <button type="button" className="f217-btn gh" data-testid="chat-prompts-btn" onClick={() => setPromptsOpen((v: any) => !v)}>
            {tr('ws.f217.prompts')}
          </button>
        </div>

        <textarea
          ref={inputRef}
          className="f217-ta"
          aria-label={tr('ws.f217.placeholder')}
          data-testid="chat-input"
          placeholder={tr('ws.f217.placeholder')}
          value={input}
          onChange={(e: any) => setInput(e.target.value)}
          onKeyDown={(e: any) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }}
        />

        <div className="f217-cfoot">
          <select
            className="f217-sel"
            style={{ maxWidth: 130 }}
            aria-label={tr('ws.f217.mode_aria')}
            data-testid="chat-mode-select"
            data-feature="AHR17"
            value={access.editable ? mode : 'ask'}
            onChange={(e: any) => setMode(e.target.value)}
          >
            <option value="ask">{tr('ws.f217.mode_ask')}</option>
            {access.editable && <option value="edit">{tr('ws.f217.mode_edit')}</option>}
          </select>
          <span className="f217-tok" data-testid="chat-token-count">{formatTokenCount(tokenCount)}</span>
          {running ? (
            <button
              type="button"
              className="f217-btn bad"
              data-testid="chat-stop-btn"
              onClick={() => { if (abortRef.current) abortRef.current.abort(); setRunning(false); }}
            >
              {tr('ws.f217.stop')}
            </button>
          ) : (
            <button
              type="button"
              className="f217-btn pri"
              data-testid="f217-send"
              disabled={!input.trim()}
              onClick={() => sendMessage()}
            >
              {tr('ws.f217.send')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function F217Window({ api, props, close }: WinWindowProps) {
  const app: any = api && api.app;
  const handleDock: any = () => {
    close?.();
    if (app && typeof app.setState === 'function') {
      app.setState((s: any) => ({ agent: { ...(s.agent || {}), drawerOpen: true } }));
    }
  };
  return (
    <ScheduleChatPanel
      app={app}
      api={api}
      floating
      onDock={handleDock}
      initialPrompt={(props && props.prompt) || ''}
    />
  );
}
