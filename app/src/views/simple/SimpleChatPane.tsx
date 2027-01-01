import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import * as E from '../../engine/engine.js';
import { SIMPLE_PLAYBOOKS, CADENCE_PLAYBOOKS, runSimplePlaybook, runCadencePlaybook, answerOfflineQuestion } from '../../agent/simplePlaybooks.ts';
import MentionInput from '../MentionInput.tsx';
import { L, scenarioLabels } from './simpleLabels.ts';
import { forkProposalToF80Scenario } from './simpleProposalOps.ts';
import ChatActionBlockView from './ChatActionBlock.tsx';
import {
  applyBlockProposalToApp,
  buildFullDiffRows,
  loadLocalThread,
  loadOrgThread,
  mergeThreads,
  resolveHostedOrg,
  restoreBlockSnapshot,
  saveLocalThread,
  saveOrgThread,
  threadScopeKey,
} from './chatBlockStore.ts';
import {
  buildRunAtItems,
  buildScenarioAtItems,
  buildSimpleMentionGroups,
  classifyHashToken,
  resolvePromptContext,
} from './richContextPills.ts';
import {
  buildUnifiedParallelProposal,
  runParallelSpecialists,
  runSingleSpecialistOnClone,
} from './parallelSpecialists.ts';
import './chat-blocks.css';

export interface SimpleChatPaneProps {
  app: any;
  v: any;
  width: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onResizeStart: (e: ReactMouseEvent<HTMLDivElement>) => void;
  messages: any[];
  busy: boolean;
  holdAgent?: boolean;
  onTakeOver?: () => void;
  onHandBack?: () => void;
  onRunPlaybook?: (...args: any[]) => any;
  onRunCadence?: (...args: any[]) => any;
  onSendQuestion: (q: string, route?: string) => void;
  onApplyProposal?: (...args: any[]) => any;
  onUndoProposal?: (...args: any[]) => any;
  onForkWhatIf?: (blockId: string, proposal: any) => void;
  onPreviewDiff?: (...args: any[]) => any;
  onOpenSources?: (...args: any[]) => any;
}

const HomeThread = React.lazy(() => import('../HomeThread.tsx'));
const icons: Record<string, string> = {
  add: 'M5 12h14M12 5v14', folder: 'M3 6h7l2 2h9v11H3z', down: 'M6 9l6 6 6-6',
  safe: 'M12 3l8 3v6q0 6-8 9-8-3-8-9V6z M8 12l3 3 5-6',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v3',
  send: 'M12 20V4M5 11l7-7 7 7', stop: 'M6 6h12v12H6z', check: 'M4 12l5 5L20 6', open: 'M6 18L18 6M7 6h11v11',
};
const Icon = ({ name }: { name: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>
);

const HASH_COLS = [
  { key: 'activity', title: L.warpColActivity },
  { key: 'wbs', title: L.warpColWbs },
  { key: 'resource', title: L.warpColResource },
];
const PICKER_BOTTOM = 'calc(100% + 8px)';
const MENU_LABELS: Record<string, string> = { tools: L.tools, context: L.context, models: L.models };

function liveCpmOf(app: any) {
  if (!app || !app.project || !(app.project.activities || []).length) {
    return { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
  }
  if (app.leveled && app.leveled.ok) return app.leveled;
  if (app.baseline && app.baseline.ok && app.baseline.S && app.baseline.TF) return app.baseline;
  return typeof app.schedule === 'function' ? app.schedule().cpm(app.project) : { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [] };
}

function buildProposalFromOut(out: any, beforeProject: any, beforeCpm: any) {
  if (!out) return null;
  const hasPayload = Boolean(out.applyPlan || (out.changes && out.changes.length) || out.metrics || out.valueMeta);
  if (!hasPayload) return null;
  const afterProject = out.forkSpec?.project || out.applyPlan?.project || beforeProject;
  const afterCpm = out.forkSpec?.plan || out.applyPlan?.res || out.applyPlan?.plan || beforeCpm;
  const diffRows = buildFullDiffRows({
    beforeProject,
    beforeCpm,
    afterProject,
    afterCpm,
    changes: Array.isArray(out.changes) ? out.changes : [],
  });
  return {
    id: out.id,
    ok: out.ok !== false,
    engine: out.engine || L.localEng,
    title: out.title || L.skedyTitle,
    summary: out.summary || '',
    metrics: out.metrics || null,
    valueMeta: out.valueMeta || null,
    sources: Array.isArray(out.sources) ? out.sources : [],
    changes: Array.isArray(out.changes) ? out.changes : [],
    diffRows,
    applyPlan: out.applyPlan || null,
    forkSpec: out.forkSpec || null,
  };
}

export default function SimpleChatPane({
  app, v, width, collapsed, onToggleCollapse, onResizeStart,
  messages, busy, holdAgent, onTakeOver, onHandBack,
  onRunPlaybook, onRunCadence, onSendQuestion, onApplyProposal, onUndoProposal,
  onForkWhatIf, onPreviewDiff, onOpenSources,
}: SimpleChatPaneProps) {
  void onRunPlaybook;
  void onRunCadence;
  void onApplyProposal;
  void onUndoProposal;

  const scope = threadScopeKey(app);
  const hostedOrg = resolveHostedOrg(app);
  const startISO = app?.state?.startDate || '2026-06-15';

  const [input, setInput] = useState('');
  const [menu, setMenu] = useState('');
  const [filter, setFilter] = useState('');
  const [provider, setProvider] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [blocks, setBlocks] = useState<any[]>(() => loadLocalThread(scope));

  const scopeRef = useRef(scope);
  const bridgedRef = useRef<Set<string>>(new Set());
  const mentionRef = useRef<any>(null);
  const foot = useRef<HTMLDivElement | null>(null);
  const log = useRef<HTMLDivElement | null>(null);
  const speech = useRef<any>(null);

  useEffect(() => {
    scopeRef.current = scope;
    const local = loadLocalThread(scope);
    setBlocks(local);
    let cancelled = false;
    if (hostedOrg != null) {
      loadOrgThread(hostedOrg, scope).then((remote) => {
        if (cancelled || scopeRef.current !== scope || !remote.length) return;
        setBlocks((cur) => {
          const merged = mergeThreads(cur, remote);
          saveLocalThread(scope, merged);
          return merged;
        });
      });
    }
    return () => { cancelled = true; };
  }, [scope, hostedOrg]);

  const persistBlocks = useCallback((updater: any[] | ((prev: any[]) => any[])) => {
    setBlocks((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveLocalThread(scopeRef.current, next);
      if (hostedOrg != null) {
        void saveOrgThread(hostedOrg, scopeRef.current, next);
      }
      return next;
    });
  }, [hostedOrg]);

  useEffect(() => {
    if (!Array.isArray(messages) || !messages.length) return;
    const incoming = messages.filter((m) => m && m.role !== 'user' && m.id && !bridgedRef.current.has(m.id));
    if (!incoming.length) return;
    for (const m of incoming) bridgedRef.current.add(m.id);
    const beforeProj = app?.project;
    const beforeCpm = liveCpmOf(app);
    persistBlocks((prev) => {
      const existing = new Set(prev.map((b) => b.id));
      const added = incoming
        .filter((m) => !existing.has(m.id))
        .map((m) => ({
          id: m.id,
          kind: 'playbook',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          elapsedMs: 1,
          inputSummary: m.prompt || m.title || '',
          inputPills: [],
          title: m.title || L.skedyTitle,
          summary: m.text || '',
          engine: m.proposal?.engine || L.localEng,
          status: m.status === 'applied' ? 'applied' : 'done',
          collapsed: false,
          steps: [{ id: 's1', label: L.localEng, state: 'done', startedAt: Date.now(), elapsedMs: 1 }],
          sources: Array.isArray(m.sources) ? m.sources : [],
          proposal: buildProposalFromOut(m.proposal, beforeProj, beforeCpm),
          rollbackSnapshot: null,
          rerunSpec: { mode: 'question', prompt: m.prompt || m.title || m.text || '' },
        }));
      return added.length ? [...prev, ...added] : prev;
    });
  }, [messages, app, persistBlocks]);

  const chat = v.agChat;
  const choices: any[] = chat.options.filter((o: any) => o.ok && o.id !== 'rules');
  const model: string = provider ? chat.model || provider : L.localEng;
  const locked = busy || pending || v.agBusy || listening;
  const Voice: any = (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
  const canDictate = Boolean(Voice && 'processLocally' in Voice.prototype);

  const mentionGroups = useMemo(() => buildSimpleMentionGroups(app?.project), [app?.project, app?.state?.projRev]);
  const extraAtItems = useMemo(
    () => [...buildScenarioAtItems(app?.scenarios || []), ...buildRunAtItems(blocks)],
    [app?.scenarios, app?.state?.scenRev, blocks],
  );
  const classifyHash = useCallback((val: string) => classifyHashToken(val, app?.project), [app?.project]);

  React.useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [blocks.length, collapsed, provider]);

  useEffect(() => {
    if (!menu) return undefined;
    const away = (e: PointerEvent) => { if (!foot.current?.contains(e.target as Node)) setMenu(''); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(''); mentionRef.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [menu]);

  useEffect(() => () => { const r = speech.current; speech.current = null; r?.abort(); }, [collapsed]);

  const close = () => { setMenu(''); mentionRef.current?.focus(); };
  const toggle = (key: string) => { setError(''); setFilter(''); setMenu(menu === key ? '' : key); };

  const dictate = () => {
    if (speech.current) { speech.current.stop(); return; }
    setError(''); close();
    const r = new Voice(); r.processLocally = true; speech.current = r;
    r.onresult = (e: any) => { if (speech.current === r) setInput((t) => [t, e.results[0][0].transcript].filter(Boolean).join(' ')); };
    r.onend = () => { if (speech.current === r) { speech.current = null; setListening(false); } };
    r.onerror = () => { if (speech.current === r) setError(L.noVoice); };
    try { setListening(true); r.start(); } catch { r.onend(); setError(L.noVoice); }
  };

  const choose = async (id: string) => {
    close(); setError('');
    if (!id) { setProvider(''); return; }
    setPending(true);
    try {
      await chat.onProvider(id);
      await new Promise<void>((resolve) => app.setState({}, resolve));
      if (app.agentVals(app.state, false).agChat.value === id) setProvider(id);
      else setError(L.connectError);
    } catch { setError(L.connectError); } finally { setPending(false); }
  };

  const full = (tab: string) => { app.simpleSet(false); app.setState({ tab, menu: null, homePrefill: input }); };

  const insert = (text: string) => {
    setInput((cur) => {
      const base = String(cur || '');
      return base ? `${base.trimEnd()} ${text} ` : `${text} `;
    });
    close();
  };

  const runLocalPlaybookBlock = useCallback(async (pbId: string) => {
    if (!app?.project) return;
    const pbMeta = SIMPLE_PLAYBOOKS.find((p: any) => p.id === pbId);
    const blkId = 'blk_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const t0 = Date.now();
    const beforeProj = app.project;
    const beforeCpm = liveCpmOf(app);
    const initialBlock = {
      id: blkId,
      kind: 'playbook',
      createdAt: t0,
      updatedAt: t0,
      elapsedMs: 0,
      inputSummary: pbMeta ? pbMeta.label : pbId,
      inputPills: [],
      title: pbMeta ? pbMeta.label : pbId,
      summary: '',
      engine: L.localEng,
      status: 'running',
      collapsed: false,
      steps: [
        { id: 's1', label: L.warpStepSnap, state: 'done', startedAt: t0, elapsedMs: 1 },
        { id: 's2', label: pbMeta ? pbMeta.label : pbId, state: 'running', startedAt: t0, elapsedMs: 0 },
      ],
      sources: [],
      proposal: null,
      rollbackSnapshot: null,
      rerunSpec: { mode: 'playbook', playbookId: pbId },
    };
    persistBlocks((prev) => [...prev, initialBlock]);
    setPending(true);
    try {
      const out = await runSimplePlaybook(pbId, {
        project: beforeProj,
        cpm: beforeCpm,
        schedule: app.schedule(),
        order: app.order,
        startISO,
      });
      const t1 = Date.now();
      const proposal = buildProposalFromOut(out, beforeProj, beforeCpm);
      persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
        ...b,
        updatedAt: t1,
        elapsedMs: Math.max(1, t1 - t0),
        title: out.title || b.title,
        summary: out.summary || '',
        engine: out.engine || L.localEng,
        status: out.ok === false ? 'failed' : 'done',
        steps: [
          { id: 's1', label: L.warpStepSnap, detail: `${(beforeProj.activities || []).length} activities`, state: 'done', startedAt: t0, elapsedMs: 1 },
          { id: 's2', label: out.title || b.title, detail: `${proposal?.diffRows.length || 0} diff row(s)`, state: out.ok === false ? 'failed' : 'done', startedAt: t0, elapsedMs: Math.max(1, t1 - t0) },
        ],
        sources: Array.isArray(out.sources) ? out.sources : [],
        proposal,
      }));
    } catch (err: any) {
      const t1 = Date.now();
      persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
        ...b,
        updatedAt: t1,
        elapsedMs: Math.max(1, t1 - t0),
        status: 'failed',
        summary: String(err?.message || L.failed),
      }));
    } finally {
      setPending(false);
    }
  }, [app, startISO, persistBlocks]);

  const runCadenceBlock = useCallback(async (cadenceId: string) => {
    if (!app?.project) return;
    const meta = CADENCE_PLAYBOOKS.find((c: any) => c.id === cadenceId);
    const blkId = 'cad_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const t0 = Date.now();
    const beforeProj = app.project;
    const beforeCpm = liveCpmOf(app);
    persistBlocks((prev) => [...prev, {
      id: blkId,
      kind: 'cadence',
      createdAt: t0,
      updatedAt: t0,
      elapsedMs: 0,
      inputSummary: meta ? meta.label : cadenceId,
      inputPills: [],
      title: meta ? meta.label : cadenceId,
      summary: '',
      engine: 'Skedy Cadence',
      status: 'running',
      collapsed: false,
      steps: [{ id: 's1', label: meta ? meta.label : cadenceId, state: 'running', startedAt: t0, elapsedMs: 0 }],
      sources: [],
      proposal: null,
      rollbackSnapshot: null,
      rerunSpec: { mode: 'cadence', cadenceId },
    }]);
    setPending(true);
    try {
      const out: any = await runCadencePlaybook(cadenceId, { E, project: beforeProj, versions: null, startISO });
      const t1 = Date.now();
      const proposal = buildProposalFromOut(out, beforeProj, beforeCpm);
      persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
        ...b,
        updatedAt: t1,
        elapsedMs: Math.max(1, t1 - t0),
        title: out.title || b.title,
        summary: out.summary || '',
        engine: out.engine || 'Skedy Cadence',
        status: out.ok === false ? 'failed' : 'done',
        steps: [{ id: 's1', label: out.title || b.title, detail: `${proposal?.diffRows.length || 0} row(s)`, state: out.ok === false ? 'failed' : 'done', startedAt: t0, elapsedMs: Math.max(1, t1 - t0) }],
        sources: Array.isArray(out.sources) ? out.sources : [],
        proposal,
      }));
    } finally {
      setPending(false);
    }
  }, [app, startISO, persistBlocks]);

  const executePromptBlock = useCallback(async (rawQuestion: string) => {
    const q = String(rawQuestion || '').trim();
    if (!q || !app?.project) return;
    const t0 = Date.now();
    const beforeProj = app.project;
    const beforeCpm = liveCpmOf(app);
    const resolved = resolvePromptContext(q, {
      project: beforeProj,
      scenarios: app?.scenarios || [],
      blocks,
    });

    if (resolved.specialistIds.length >= 2) {
      const blkId = 'par_' + t0 + '_' + Math.floor(Math.random() * 1000);
      const specTitle = `Parallel Dispatch (${resolved.specialistIds.map((s) => '@' + s).join(' + ')})`;
      persistBlocks((prev) => [...prev, {
        id: blkId,
        kind: 'parallel',
        createdAt: t0,
        updatedAt: t0,
        elapsedMs: 0,
        inputSummary: q,
        inputPills: resolved.pills,
        title: specTitle,
        summary: '',
        engine: 'Parallel Specialists',
        status: 'running',
        collapsed: false,
        steps: [
          { id: 's1', label: L.warpStepCloneMany, detail: `${resolved.specialistIds.length} isolated copies`, state: 'done', startedAt: t0, elapsedMs: 1 },
          { id: 's2', label: L.warpStepDispatch, detail: resolved.specialistIds.map((s) => '@' + s).join(', '), state: 'running', startedAt: t0, elapsedMs: 0 },
        ],
        sources: resolved.sourceIds,
        proposal: null,
        parallelRuns: [],
        parallelConflicts: [],
        unifiedDiffRows: [],
        rollbackSnapshot: null,
        rerunSpec: { mode: 'parallel', prompt: q, specialistIds: resolved.specialistIds },
      }]);
      setPending(true);
      try {
        const res = await runParallelSpecialists({
          specialistIds: resolved.specialistIds,
          project: beforeProj,
          cpm: beforeCpm,
          schedule: app.schedule(),
          order: app.order || [],
          startISO,
          prompt: resolved.cleanPrompt || q,
          context: resolved,
          onUpdate: (runs) => {
            persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
              ...b,
              updatedAt: Date.now(),
              elapsedMs: Math.max(1, Date.now() - t0),
              parallelRuns: runs,
            }));
          },
        });
        const t1 = Date.now();
        const doneCount = res.runs.filter((r) => r.status === 'done').length;
        persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
          ...b,
          updatedAt: t1,
          elapsedMs: Math.max(1, t1 - t0),
          status: doneCount > 0 ? 'done' : 'failed',
          summary: res.proposal
            ? res.proposal.summary
            : `Completed ${doneCount}/${res.runs.length} specialist run(s) on cloned schedule snapshots.`,
          steps: [
            { id: 's1', label: L.warpStepCloneMany, detail: `${res.runs.length} isolated copies`, state: 'done', startedAt: t0, elapsedMs: 1 },
            { id: 's2', label: L.warpStepRunMany, detail: `${doneCount}/${res.runs.length} finished`, state: 'done', startedAt: t0, elapsedMs: Math.max(1, t1 - t0) },
            { id: 's3', label: L.warpStepUnified, detail: `${res.unifiedDiffRows.length} diff row(s)`, state: 'done', startedAt: t1, elapsedMs: 1 },
          ],
          sources: [...new Set([...resolved.sourceIds, ...res.runs.flatMap((r) => r.sources)])],
          proposal: res.proposal,
          parallelRuns: res.runs,
          parallelConflicts: res.conflicts,
          unifiedDiffRows: res.unifiedDiffRows,
        }));
      } finally {
        setPending(false);
      }
      return;
    }

    const blkId = 'a_' + t0 + '_' + Math.floor(Math.random() * 1000);
    const isCompare = /^(?:\/compare|compare schedules)[.!?]?$/i.test(q);
    persistBlocks((prev) => [...prev, {
      id: blkId,
      kind: isCompare ? 'compare' : 'turn',
      createdAt: t0,
      updatedAt: t0,
      elapsedMs: 0,
      inputSummary: q,
      inputPills: resolved.pills,
      title: isCompare ? L.comparePlans : (resolved.specialistIds[0] ? `@${resolved.specialistIds[0]}` : L.localEng),
      summary: '',
      engine: resolved.specialistIds[0] ? `@${resolved.specialistIds[0]}` : L.localEng,
      status: 'running',
      collapsed: false,
      steps: [
        { id: 's1', label: L.warpStepResolve, detail: `${resolved.pills.length} pill(s)`, state: 'done', startedAt: t0, elapsedMs: 1 },
        { id: 's2', label: L.warpStepLocal, state: 'running', startedAt: t0, elapsedMs: 0 },
      ],
      sources: resolved.sourceIds,
      proposal: null,
      rollbackSnapshot: null,
      rerunSpec: { mode: isCompare ? 'compare' : 'question', prompt: q },
    }]);
    setPending(true);
    try {
      if (isCompare) {
        const { compareSchedules } = await import('../../agent/skedyCompare.js');
        const result = compareSchedules(beforeProj, app.order);
        const t1 = Date.now();
        persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
          ...b,
          updatedAt: t1,
          elapsedMs: Math.max(1, t1 - t0),
          status: 'done',
          title: L.comparePlans,
          summary: result.summary,
          sources: result.sources || [],
          steps: [
            { id: 's1', label: L.warpStepResolve, state: 'done', startedAt: t0, elapsedMs: 1 },
            { id: 's2', label: L.comparePlans, state: 'done', startedAt: t0, elapsedMs: Math.max(1, t1 - t0) },
          ],
        }));
        return;
      }

      if (resolved.specialistIds.length === 1) {
        const run = await runSingleSpecialistOnClone({
          agentId: resolved.specialistIds[0],
          project: beforeProj,
          cpm: beforeCpm,
          schedule: app.schedule(),
          order: app.order || [],
          startISO,
          prompt: resolved.cleanPrompt || q,
          context: resolved,
        });
        const t1 = Date.now();
        persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
          ...b,
          updatedAt: t1,
          elapsedMs: Math.max(1, t1 - t0),
          status: run.status === 'failed' ? 'failed' : 'done',
          title: `${run.agentName} (@${run.agentId})`,
          summary: run.summary,
          engine: `@${run.agentId}`,
          sources: [...new Set([...resolved.sourceIds, ...run.sources])],
          proposal: run.proposal,
          steps: [
            { id: 's1', label: L.warpStepCloneOne, state: 'done', startedAt: t0, elapsedMs: 1 },
            { id: 's2', label: `Run @${run.agentId}`, detail: `${run.diffRows.length} diff row(s)`, state: run.status === 'failed' ? 'failed' : 'done', startedAt: t0, elapsedMs: run.elapsedMs },
          ],
        }));
        return;
      }

      const question = resolved.cleanPrompt;
      const ctx = { E, project: beforeProj, cpm: beforeCpm, schedule: app.schedule(), order: app.order, startISO };
      const matchedPb = SIMPLE_PLAYBOOKS.find((pb: any) => pb.label === question);
      const out: any = !question
        ? { title: L.context, summary: '' }
        : matchedPb
          ? await runSimplePlaybook(matchedPb.id, ctx)
          : await answerOfflineQuestion(question, ctx);
      const t1 = Date.now();
      const facts = resolved.contextSummaryLines.join(' · ');
      const fullSummary = facts ? (question ? `${facts}${L.scheduleSummary}${out.summary}` : facts) : out.summary;
      const proposal = buildProposalFromOut(out, beforeProj, beforeCpm);
      persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
        ...b,
        updatedAt: t1,
        elapsedMs: Math.max(1, t1 - t0),
        status: out.ok === false ? 'failed' : 'done',
        title: out.title || L.localEng,
        summary: fullSummary,
        engine: out.engine || L.localEng,
        sources: [...new Set([...resolved.sourceIds, ...(out.sources || [])])],
        proposal,
        steps: [
          { id: 's1', label: L.warpStepResolve, detail: `${resolved.pills.length} pill(s)`, state: 'done', startedAt: t0, elapsedMs: 1 },
          { id: 's2', label: out.title || L.localEng, detail: `${proposal?.diffRows.length || 0} diff row(s)`, state: out.ok === false ? 'failed' : 'done', startedAt: t0, elapsedMs: Math.max(1, t1 - t0) },
        ],
      }));
    } catch (err: any) {
      const t1 = Date.now();
      persistBlocks((prev) => prev.map((b) => b.id !== blkId ? b : {
        ...b,
        updatedAt: t1,
        elapsedMs: Math.max(1, t1 - t0),
        status: 'failed',
        summary: String(err?.message || L.failed),
      }));
    } finally {
      setPending(false);
    }
  }, [app, blocks, startISO, persistBlocks]);

  const handleToggleCollapse = useCallback((blockId: string) => {
    persistBlocks((prev) => prev.map((b) => b.id === blockId ? { ...b, collapsed: !b.collapsed } : b));
  }, [persistBlocks]);

  const handleApplyBlock = useCallback((blockId: string) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk || !blk.proposal?.applyPlan) return;
    const res = applyBlockProposalToApp(app, blk.proposal.applyPlan);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setError('');
    persistBlocks((prev) => prev.map((b) => b.id !== blockId ? b : {
      ...b,
      status: 'applied',
      updatedAt: Date.now(),
      appliedAt: Date.now(),
      rollbackSnapshot: res.snapshot,
    }));
  }, [app, blocks, persistBlocks]);

  const handleUndoBlock = useCallback((blockId: string) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk || !blk.rollbackSnapshot) return;
    const ok = restoreBlockSnapshot(app, blk.rollbackSnapshot);
    if (!ok) {
      setError(L.failed);
      return;
    }
    setError('');
    persistBlocks((prev) => prev.map((b) => b.id !== blockId ? b : {
      ...b,
      status: 'rolled_back',
      updatedAt: Date.now(),
      rolledBackAt: Date.now(),
    }));
  }, [app, blocks, persistBlocks]);

  const handleForkBlock = useCallback((blockId: string) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk || !blk.proposal) return;
    if (typeof onForkWhatIf === 'function') {
      onForkWhatIf(blk.id, blk.proposal);
      return;
    }
    forkProposalToF80Scenario(app, blk.proposal, { startISO });
  }, [app, blocks, onForkWhatIf, startISO]);

  const handleRerunBlock = useCallback((blk: any) => {
    if (!blk || locked) return;
    const spec = blk.rerunSpec || { mode: 'question', prompt: blk.inputSummary };
    if (spec.mode === 'playbook' && spec.playbookId) {
      void runLocalPlaybookBlock(spec.playbookId);
    } else if (spec.mode === 'cadence' && spec.cadenceId) {
      void runCadenceBlock(spec.cadenceId);
    } else {
      void executePromptBlock(spec.prompt || blk.inputSummary);
    }
  }, [locked, runLocalPlaybookBlock, runCadenceBlock, executePromptBlock]);

  const handleToggleParallelAgent = useCallback((blockId: string, agentId: string) => {
    const beforeProj = app?.project;
    const beforeCpm = liveCpmOf(app);
    persistBlocks((prev) => prev.map((b) => {
      if (b.id !== blockId || !Array.isArray(b.parallelRuns)) return b;
      const nextRuns = b.parallelRuns.map((r: any) => r.agentId === agentId ? { ...r, included: !r.included } : r);
      const unified = buildUnifiedParallelProposal({
        baseProject: beforeProj,
        baseCpm: beforeCpm,
        runs: nextRuns,
        schedule: app.schedule(),
        order: app.order || [],
        startISO,
      });
      return {
        ...b,
        updatedAt: Date.now(),
        parallelRuns: nextRuns,
        proposal: unified.proposal,
        unifiedDiffRows: unified.unifiedDiffRows,
        parallelConflicts: unified.conflicts,
      };
    }));
  }, [app, startISO, persistBlocks]);

  if (collapsed) {
    return (
      <aside className="smw-chat collapsed" data-screen="S06" data-testid="smw-chat-collapsed" data-feature="SMW34">
        <button type="button" className="smw-btn sm" data-testid="smw-chat-expand" title={L.expandChat} onClick={onToggleCollapse}>»</button>
      </aside>
    );
  }

  const normalSubmit = async () => {
    const q = input.trim();
    if (!q || locked) return;
    close(); setError('');
    if (provider) {
      setPending(true);
      try {
        if (chat.apply !== 'accept') { setError(L.approvalRequired); return; }
        if (chat.value !== provider) { setError(L.connectError); return; }
        await v.onAgentSend(q);
        setInput('');
      } catch { setError(L.failed); } finally { setPending(false); }
      return;
    }
    setInput('');
    await executePromptBlock(q);
  };

  const submit = () => {
    const q = input.trim();
    if (locked || !q) return;
    const route = q.match(/^(?:\/|(?:open|show|go to)\s+(?:my |the )?)(canvas|workflows|inbox)[.!?]?$/i);
    if (route) { close(); onSendQuestion('', route[1].toLowerCase()); setInput(''); return; }
    if (/^(?:\/coordinate\b|(?:open|check|resolve|find|show|make|build|review|coordinate|draw|test|integrate)\b.*\b(?:clashes|time[ -]location|contractor updates|contractor submissions|site conflicts|coordination)\b)/i.test(q)) {
      close(); onSendQuestion(q); setInput(''); return;
    }
    if (/^(?:\/scenarios?\b|(?:compare|show|seed|create|run|generate|test|build)\b.*\b(?:scenarios?|alternatives|probability trends?|monte carlo)\b)/i.test(q)) {
      close(); onSendQuestion(q, /\bcanvas\b/i.test(q) ? 'canvas' : 'compare'); setInput(''); return;
    }
    void normalSubmit();
  };

  const matches = (label: string) => label.toLowerCase().includes(filter.trim().toLowerCase());
  const rows = menu === 'models' ? [{ id: '', label: L.localEng }, ...choices].filter((o) => matches(o.label)) : [];
  const acts: any[] = [];
  if (menu === 'context' && app?.project?.activities) {
    for (const a of app.project.activities) {
      if (matches(a.id + ' ' + a.name)) acts.push(a);
      if (acts.length === 30) break;
    }
  }
  const trigger = (key: string, label: string, icon: string) => (
    <button type="button" aria-expanded={menu === key} title={label} aria-label={label} disabled={locked} onClick={() => toggle(key)}>
      <Icon name={icon} />
    </button>
  );

  return (
    <>
      <aside className="smw-chat" style={{ width }} data-screen="S06" data-testid="smw-chat-pane">
        <div className="smw-chat-hd">
          <span>{L.skedyTitle}</span>
          <span className="smw-pill ok" data-testid="smw-local-engine-pill" data-feature="SMW33" title={model}>{model}</span>
          <button type="button" className="smw-btn sm" style={{ marginLeft: 'auto' }} data-testid="smw-chat-collapse" data-feature="SMW34" title={L.collapseChat} onClick={() => { setListening(false); setMenu(''); onToggleCollapse(); }}>«</button>
        </div>

        <div className="smw-chat-pb" data-testid="smw-playbooks" data-feature="SMW31">
          {SIMPLE_PLAYBOOKS.map((pb: any) => (
            <button
              key={pb.id}
              type="button"
              className="smw-pb-btn"
              data-testid={'smw-' + pb.id}
              disabled={locked}
              onClick={() => { void runLocalPlaybookBlock(pb.id); }}
            >
              <span>{pb.label}</span>
              <small>{pb.desc}</small>
            </button>
          ))}
        </div>
        {provider ? (
          <div ref={log} className="smw-chat-log" data-testid="smw-chat-log">
            <React.Suspense fallback={null}><HomeThread v={v} app={app} /></React.Suspense>
            {blocks.map((blk) => (
              <ChatActionBlockView
                key={blk.id}
                block={blk}
                holdAgent={holdAgent}
                onToggleCollapse={handleToggleCollapse}
                onRerun={handleRerunBlock}
                onFork={handleForkBlock}
                onApply={handleApplyBlock}
                onUndo={handleUndoBlock}
                onPreviewDiff={onPreviewDiff}
                onOpenSources={onOpenSources}
                onTakeOver={onTakeOver}
                onHandBack={onHandBack}
                onToggleParallelAgent={handleToggleParallelAgent}
              />
            ))}
          </div>
        ) : (
          <>
            {onRunCadence ? (
              <div className="smw-chat-pb" data-testid="smw-cadence-playbooks" data-feature="SMW31">
                <small style={{ gridColumn: '1 / -1', fontWeight: 600, opacity: 0.78 }}>{L.skedyCadenceHead}</small>
                {CADENCE_PLAYBOOKS.map((cb: any) => (
                  <button
                    key={cb.id}
                    type="button"
                    className="smw-pb-btn"
                    data-testid={'smw-' + cb.id}
                    disabled={locked}
                    onClick={() => { void runCadenceBlock(cb.id); }}
                  >
                    <span>{cb.label}</span>
                    <small>{cb.desc}</small>
                  </button>
                ))}
              </div>
            ) : null}

            {blocks.length > 0 ? (
              <div className="smw-chat-thread-bar" data-testid="warp-thread-bar">
                <span>{`${blocks.length} · ${L.warpThreadSaved}`}</span>
                <button
                  type="button"
                  className="smw-btn sm"
                  data-testid="warp-clear-thread"
                  disabled={locked}
                  onClick={() => persistBlocks([])}
                >
                  {L.warpClearThread}
                </button>
              </div>
            ) : null}

            <div ref={log} className="smw-chat-log" data-testid="smw-chat-log">
              {!blocks.length ? <div className="smw-msg">{L.chatEmpty}</div> : null}
              {!input.trim() && (
                <div className="warp-actions-row">
                  <button type="button" className="smw-btn sm smw-compare" disabled={locked} onClick={() => insert(L.comparePlans)}>{L.comparePlans}</button>
                  <button type="button" className="smw-btn sm" data-testid="warp-parallel-quick" disabled={locked} onClick={() => insert(L.warpParallelPrompt)}>{L.warpParallelBtn}</button>
                </div>
              )}
              {blocks.map((blk) => (
                <ChatActionBlockView
                  key={blk.id}
                  block={blk}
                  holdAgent={holdAgent}
                  onToggleCollapse={handleToggleCollapse}
                  onRerun={handleRerunBlock}
                  onFork={handleForkBlock}
                  onApply={handleApplyBlock}
                  onUndo={handleUndoBlock}
                  onPreviewDiff={onPreviewDiff}
                  onOpenSources={onOpenSources}
                  onTakeOver={onTakeOver}
                  onHandBack={onHandBack}
                  onToggleParallelAgent={handleToggleParallelAgent}
                />
              ))}
            </div>
          </>
        )}

        <div className="smw-chat-foot" ref={foot} onKeyDown={(e) => {
          if (e.key === 'Escape' && menu) { e.stopPropagation(); close(); }
        }} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setMenu(''); }}>
          {menu && <div className="smw-choices" role="group" aria-label={MENU_LABELS[menu] || menu} key={menu}>
            {menu !== 'tools' && <div className="smw-choices-search"><input autoFocus type="search" aria-label={menu === 'models' ? L.models : L.searchActs} placeholder={menu === 'models' ? L.models : L.searchActs} value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => {
              if (e.key === 'Enter' && !(e.nativeEvent as KeyboardEvent | undefined)?.isComposing) { e.preventDefault(); (e.currentTarget.closest('.smw-choices')?.querySelector('button') as HTMLElement | null)?.click(); }
            }} /></div>}
            {menu === 'tools' && !provider && !input.trim() && <button type="button" data-testid="smw-compare-prompt" onClick={() => insert(L.comparePlans)}>{L.comparePlans}</button>}
            {menu === 'tools' && SIMPLE_PLAYBOOKS.map((pb: any) => <button type="button" key={pb.id} data-testid={'smw-tools-' + pb.id} onClick={() => { void runLocalPlaybookBlock(pb.id); }}>{pb.label}</button>)}
            {acts.map((a) => <button type="button" key={a.id} onClick={() => insert('#' + a.id)}>{a.id} {a.name}</button>)}
            {rows.map((o) => <button type="button" key={o.id} aria-pressed={provider === o.id} onClick={() => choose(o.id)}>{o.label}{provider === o.id && <Icon name="check" />}</button>)}
            {menu !== 'tools' && !acts.length && !rows.length && <small>{L.emptyResults}</small>}
            {menu === 'models' && <div className="smw-choices-sep">
              <button type="button" onClick={() => full('home')}>{L.fullChat}<Icon name="open" /></button>
              <button type="button" onClick={() => full('models')}>{L.manage}<Icon name="open" /></button>
            </div>}
          </div>}
          {error && <small role="alert">{error}</small>}
          <div className="smw-mention-wrap">
            <MentionInput
              value={input}
              onChange={setInput}
              onSubmit={submit}
              disabled={locked}
              placeholder={L.warpAskPh}
              ariaLabel={L.askAria}
              testId="smw-chat-input"
              groups={mentionGroups as unknown as Record<string, any[]>}
              hashCols={HASH_COLS}
              richAt
              extraAtItems={extraAtItems}
              classifyHash={classifyHash}
              compact
              inputRef={mentionRef}
              pickerBottom={PICKER_BOTTOM}
            />
          </div>
          <div className="smw-tools">
            {trigger('tools', L.tools, 'add')}{trigger('context', L.context, 'folder')}
            <span title={L.askBefore} role="img" aria-label={L.askBefore}><Icon name="safe" /></span>
            <button type="button" className="smw-engine" aria-expanded={menu === 'models'} title={L.models} disabled={locked} onClick={() => toggle('models')}><span>{model}</span><Icon name="down" /></button>
            {canDictate && <button type="button" title={listening ? L.stop : L.dictation} aria-label={listening ? L.stop : L.dictation} disabled={locked && !listening} onClick={dictate}><Icon name={listening ? 'stop' : 'mic'} /></button>}
            {provider && v.agBusy ? <button type="button" className="smw-submit" aria-label={L.stop} onClick={v.onAgentStop}><Icon name="stop" /></button> :
              <button type="button" className="smw-submit" aria-label={L.send} title={L.send} data-testid="smw-chat-send" disabled={locked || !input.trim()} onClick={submit}><Icon name="send" /></button>}
          </div>
        </div>
        <button type="button" className="smw-btn sm smw-scen-btn" disabled={locked} data-testid="scenario-prompt" onClick={() => { setInput(L.warpComparePrompt); mentionRef.current?.focus(); }}>{scenarioLabels.compare}</button>
      </aside>
      <div className="smw-splitter" data-testid="smw-chat-splitter" data-feature="SMW34" onMouseDown={onResizeStart} title={L.resizeTip} />
    </>
  );
}
