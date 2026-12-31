import { orgRequest } from '../../workspace/logic/collab.ts';
import { auditOrg } from '../../projects/auditLog.ts';
import { isDemoSandbox } from '../../projects/account.ts';
import { rollupProgressEdits } from '../../workspace/logic/simpleProgress.ts';
import { cloneSimpleProject, applySpecialProposalPlan } from './simpleProposalOps.ts';
import type {
  ActivityDiffRow,
  BlockRollbackSnapshot,
  ChatActionBlock,
  ChatProposalData,
  PersistedChatThread,
} from './chatBlockTypes.ts';

const LOCAL_PREFIX = 'solvarium.smw.chatBlocks.v1:';
const MAX_BLOCKS = 40;
const MAX_SNAPSHOTS = 6;

function sanitizeKey(raw: string): string {
  return String(raw || 'open')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .slice(0, 64) || 'open';
}

export function threadScopeKey(app: any): string {
  const projKey = app && typeof app.wsProjectKey === 'function'
    ? app.wsProjectKey()
    : (app?.state?.datasetKey || 'open');
  const cutoff = app?._custom?.proj?.cutoffId ?? app?._custom?.cutoffId ?? '';
  const name = app?.state?.customName ?? '';
  return JSON.stringify([projKey, cutoff, name]);
}

export function localThreadStorageKey(scope: string): string {
  return LOCAL_PREFIX + scope;
}

export function orgThreadRecordId(scope: string): string {
  return 'smw.chat.' + sanitizeKey(scope);
}

export function resolveHostedOrg(app?: any, orgOverride?: string | number | null): string | number | null {
  if (orgOverride !== undefined) return orgOverride;
  if (isDemoSandbox()) return null;
  const raw = auditOrg();
  if (raw != null && raw !== '') return raw;
  const active = app && typeof app.projActive === 'function' ? app.projActive() : null;
  if (active?.orgId != null) return active.orgId;
  return null;
}

function sanitizeApplyPlan(plan: any): Record<string, any> | null {
  if (!plan || typeof plan !== 'object') return null;
  if (plan.kind === 'logic' || plan.kind === 'progress' || plan.kind === 'tia') {
    return JSON.parse(JSON.stringify(plan));
  }
  if (plan.kind === 'parallel_merge' || plan.kind === 'sdpm_targets' || plan.kind === 'whatif_branch') {
    return {
      kind: plan.kind,
      label: plan.label,
      branchId: plan.branchId,
      strategy: plan.strategy,
      engine: plan.engine,
      includedAgents: plan.includedAgents,
      crashEdit: plan.crashEdit,
      extraDirectCost: plan.extraDirectCost,
      baselineFinishWd: plan.baselineFinishWd,
      targetFinishWd: plan.targetFinishWd,
      project: plan.project ? cloneSimpleProject(plan.project) : undefined,
      order: Array.isArray(plan.order) ? plan.order.slice() : undefined,
    };
  }
  if (plan.kind === 'level') {
    return { kind: 'level', needsRerun: true };
  }
  return null;
}

function sanitizeProposal(prop: ChatProposalData | null | undefined): ChatProposalData | null {
  if (!prop) return null;
  return {
    id: prop.id,
    ok: prop.ok,
    engine: prop.engine,
    title: String(prop.title || ''),
    summary: String(prop.summary || ''),
    metrics: prop.metrics ? { ...prop.metrics } : null,
    valueMeta: prop.valueMeta ? { ...prop.valueMeta } : null,
    sources: Array.isArray(prop.sources) ? prop.sources.slice(0, 60) : [],
    changes: Array.isArray(prop.changes) ? prop.changes.map((c) => ({ ...c })) : [],
    diffRows: Array.isArray(prop.diffRows) ? prop.diffRows.map((r) => ({ ...r })) : [],
    applyPlan: sanitizeApplyPlan(prop.applyPlan),
    forkSpec: null,
  };
}

export function serializeThread(scope: string, blocks: ChatActionBlock[]): PersistedChatThread {
  const trimmed = (blocks || []).slice(-MAX_BLOCKS);
  let snapKept = 0;
  const serialized: ChatActionBlock[] = [];
  for (let i = trimmed.length - 1; i >= 0; i--) {
    const b = trimmed[i];
    const keepSnap = Boolean(b.rollbackSnapshot && b.status === 'applied' && snapKept < MAX_SNAPSHOTS);
    if (keepSnap) snapKept++;
    serialized.unshift({
      ...b,
      status: b.status === 'running' ? 'done' : b.status,
      proposal: sanitizeProposal(b.proposal),
      parallelRuns: Array.isArray(b.parallelRuns)
        ? b.parallelRuns.map((r) => ({
            ...r,
            status: r.status === 'running' ? 'done' : r.status,
            proposal: sanitizeProposal(r.proposal),
          }))
        : undefined,
      rollbackSnapshot: keepSnap && b.rollbackSnapshot
        ? {
            capturedAt: b.rollbackSnapshot.capturedAt,
            startDate: b.rollbackSnapshot.startDate,
            order: Array.isArray(b.rollbackSnapshot.order) ? b.rollbackSnapshot.order.slice() : [],
            wasLeveled: Boolean(b.rollbackSnapshot.wasLeveled),
            project: cloneSimpleProject(b.rollbackSnapshot.project),
          }
        : null,
    });
  }
  return {
    version: 1,
    projectScope: scope,
    updatedAt: Date.now(),
    blocks: serialized,
  };
}

export function deserializeThread(raw: unknown): ChatActionBlock[] {
  if (!raw) return [];
  let obj: any = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { return []; }
  }
  const arr = Array.isArray(obj) ? obj : (Array.isArray(obj?.blocks) ? obj.blocks : []);
  return arr
    .filter((b: any) => b && typeof b === 'object' && typeof b.id === 'string')
    .slice(-MAX_BLOCKS)
    .map((b: any): ChatActionBlock => ({
      id: String(b.id),
      kind: b.kind || 'turn',
      createdAt: Number(b.createdAt) || Date.now(),
      updatedAt: Number(b.updatedAt) || Number(b.createdAt) || Date.now(),
      elapsedMs: Number(b.elapsedMs) || 0,
      inputSummary: String(b.inputSummary || ''),
      inputPills: Array.isArray(b.inputPills) ? b.inputPills : [],
      title: String(b.title || 'Action Block'),
      summary: String(b.summary || ''),
      engine: String(b.engine || 'Local Engine'),
      status: b.status === 'running' ? 'done' : (b.status || 'done'),
      collapsed: Boolean(b.collapsed),
      steps: Array.isArray(b.steps) ? b.steps : [],
      sources: Array.isArray(b.sources) ? b.sources : [],
      proposal: b.proposal ? { ...b.proposal, diffRows: Array.isArray(b.proposal.diffRows) ? b.proposal.diffRows : [] } : null,
      parallelRuns: Array.isArray(b.parallelRuns) ? b.parallelRuns : undefined,
      parallelConflicts: Array.isArray(b.parallelConflicts) ? b.parallelConflicts : undefined,
      unifiedDiffRows: Array.isArray(b.unifiedDiffRows) ? b.unifiedDiffRows : undefined,
      rollbackSnapshot: b.rollbackSnapshot && b.rollbackSnapshot.project ? b.rollbackSnapshot : null,
      rerunSpec: b.rerunSpec && typeof b.rerunSpec === 'object' ? b.rerunSpec : { mode: 'question', prompt: String(b.inputSummary || '') },
      appliedAt: b.appliedAt,
      rolledBackAt: b.rolledBackAt,
    }));
}

export function loadLocalThread(scope: string): ChatActionBlock[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(localThreadStorageKey(scope));
    return raw ? deserializeThread(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalThread(scope: string, blocks: ChatActionBlock[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload = serializeThread(scope, blocks);
    localStorage.setItem(localThreadStorageKey(scope), JSON.stringify(payload));
  } catch {
    try {
      const slim = serializeThread(scope, blocks.slice(-12)).blocks.map((b) => ({ ...b, rollbackSnapshot: null }));
      localStorage.setItem(localThreadStorageKey(scope), JSON.stringify({ version: 1, projectScope: scope, updatedAt: Date.now(), blocks: slim }));
    } catch {
      /* storage quota exhausted */
    }
  }
}

export async function loadOrgThread(
  org: string | number | null,
  scope: string,
  fetchImpl?: typeof fetch
): Promise<ChatActionBlock[]> {
  if (org == null || org === '') return [];
  try {
    const req = orgRequest(fetchImpl || globalThis.fetch);
    const id = orgThreadRecordId(scope);
    const r = await req('GET', `/api/orgs/${encodeURIComponent(String(org))}/records/setting/${encodeURIComponent(id)}?optional=1`);
    if (r.status === 200 && r.body && !r.body.missing && r.body.data != null) {
      return deserializeThread(r.body.data);
    }
  } catch {
    /* network unavailable */
  }
  return [];
}

export async function saveOrgThread(
  org: string | number | null,
  scope: string,
  blocks: ChatActionBlock[],
  fetchImpl?: typeof fetch
): Promise<boolean> {
  if (org == null || org === '') return false;
  try {
    const req = orgRequest(fetchImpl || globalThis.fetch);
    const id = orgThreadRecordId(scope);
    const payload = serializeThread(scope, blocks);
    const r = await req('PUT', `/api/orgs/${encodeURIComponent(String(org))}/records/setting/${encodeURIComponent(id)}`, {
      data: payload,
    });
    return r.status >= 200 && r.status < 300;
  } catch {
    return false;
  }
}

export function mergeThreads(localBlocks: ChatActionBlock[], remoteBlocks: ChatActionBlock[]): ChatActionBlock[] {
  const byId = new Map<string, ChatActionBlock>();
  for (const b of remoteBlocks || []) byId.set(b.id, b);
  for (const b of localBlocks || []) {
    const prev = byId.get(b.id);
    if (!prev || (b.updatedAt || 0) >= (prev.updatedAt || 0)) {
      byId.set(b.id, {
        ...b,
        rollbackSnapshot: b.rollbackSnapshot || prev?.rollbackSnapshot || null,
      });
    }
  }
  return [...byId.values()]
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .slice(-MAX_BLOCKS);
}

export function captureBlockSnapshot(app: any): BlockRollbackSnapshot | null {
  if (!app || !app.project) return null;
  return {
    capturedAt: Date.now(),
    startDate: String(app.state?.startDate || '2026-06-15'),
    order: Array.isArray(app.order) ? app.order.slice() : [],
    wasLeveled: Boolean(app.leveled && app.leveled.ok),
    project: cloneSimpleProject(app.project),
  };
}

export function restoreBlockSnapshot(app: any, snapshot: BlockRollbackSnapshot | null): boolean {
  if (!app || !snapshot || !snapshot.project) return false;
  const restored = cloneSimpleProject(snapshot.project);
  if (!restored) return false;
  app.project = restored;
  if (Array.isArray(snapshot.order) && snapshot.order.length) {
    app.order = snapshot.order.slice();
  }
  const sched = typeof app.schedule === 'function' ? app.schedule() : null;
  if (sched && typeof sched.cpm === 'function') {
    app.baseline = sched.cpm(app.project);
  }
  app.leveled = null;
  if (snapshot.startDate && app.state && app.state.startDate !== snapshot.startDate && typeof app.setState === 'function') {
    app.setState({ startDate: snapshot.startDate });
  }
  if (typeof app.save === 'function') {
    try { app.save(); } catch { /* ignore save error */ }
  }
  if (typeof app.forceUpdate === 'function') app.forceUpdate();
  return true;
}

export function commitSimpleProject(app: any, label: string, mutator: (p: any) => void): boolean {
  if (!app || !app.project) return false;
  const edited = cloneSimpleProject(app.project);
  mutator(edited);
  if (typeof app.wsCommit === 'function') {
    app.wsCommit(edited, label);
    return true;
  }
  if (typeof app.snapUndo === 'function') app.snapUndo(label);
  app.project = edited;
  const sched = typeof app.schedule === 'function' ? app.schedule() : null;
  if (sched && typeof sched.cpm === 'function') app.baseline = sched.cpm(app.project);
  app.leveled = null;
  if (typeof app.forceUpdate === 'function') app.forceUpdate();
  return true;
}

export function applyBlockProposalToApp(
  app: any,
  plan: Record<string, any> | null | undefined
): { ok: boolean; snapshot: BlockRollbackSnapshot | null; message: string } {
  if (!app || !app.project || !plan) return { ok: false, snapshot: null, message: 'No proposal to apply' };
  const snapshot = captureBlockSnapshot(app);

  if (plan.kind === 'level') {
    if (plan.res && plan.now && typeof app.simpleLevelPropose === 'function' && typeof app.simpleLevelApply === 'function') {
      app.simpleLevelPropose(plan.res, plan.now, typeof app.span === 'function' ? app.span(plan.now) : (plan.now.makespan || 0));
      app.simpleLevelApply();
      return { ok: true, snapshot, message: 'Applied leveled schedule' };
    }
    if (plan.res && plan.res.ok) {
      app.leveled = plan.res;
      if (typeof app.forceUpdate === 'function') app.forceUpdate();
      return { ok: true, snapshot, message: 'Applied leveled schedule' };
    }
    return { ok: false, snapshot: null, message: 'Re-run leveling to apply' };
  }

  if (plan.kind === 'logic' && Array.isArray(plan.edits)) {
    commitSimpleProject(app, 'Skedy: Fix logic', (p) => {
      for (const e of plan.edits) {
        const idx = p.activities.findIndex((x: any) => x.id === e.actId);
        if (idx > 0 && !(p.activities[idx].preds || []).length) {
          p.activities[idx].preds = [{ id: p.activities[idx - 1].id, type: 'FS', lag: 0 }];
        }
      }
    });
    return { ok: true, snapshot, message: `Applied logic fixes (${plan.edits.length})` };
  }

  if (plan.kind === 'progress' && Array.isArray(plan.edits)) {
    commitSimpleProject(app, 'Skedy: Update progress', (p) => {
      // STALE-01: route through the canonical writer so status/remain/pct move together and every
      // surface that reads effectivePct() sees the applied roll-up immediately.
      const rolled = rollupProgressEdits(p, plan.edits, p.dataDate);
      if (rolled) p.activities = rolled.activities;
    });
    return { ok: true, snapshot, message: `Applied progress updates (${plan.edits.length})` };
  }

  if (plan.kind === 'tia' && plan.actId) {
    commitSimpleProject(app, `Skedy: Apply +${plan.delta}d TIA`, (p) => {
      const a = p.activities.find((x: any) => x.id === plan.actId);
      if (a) a.dur = Math.max(0, (a.dur || 0) + (Number(plan.delta) || 0));
    });
    return { ok: true, snapshot, message: `Applied +${plan.delta}d on ${plan.actId}` };
  }

  if (plan.kind === 'whatif_branch' || plan.kind === 'sdpm_targets') {
    const lbl = applySpecialProposalPlan(app, plan, (l: string, fn: (p: any) => void) => commitSimpleProject(app, l, fn));
    return lbl ? { ok: true, snapshot, message: lbl } : { ok: false, snapshot: null, message: 'Could not apply plan' };
  }

  if (plan.kind === 'parallel_merge') {
    if (plan.project) {
      commitSimpleProject(app, plan.label || 'Parallel specialists merge', (p) => {
        const next = cloneSimpleProject(plan.project);
        p.activities = next.activities;
        if (next.resources) p.resources = next.resources;
        if (next.ext) p.ext = next.ext;
      });
    }
    if (plan.leveledPlan && plan.leveledPlan.ok) {
      app.leveled = plan.leveledPlan;
      if (Array.isArray(plan.order) && plan.order.length) app.order = plan.order.slice();
      if (typeof app.forceUpdate === 'function') app.forceUpdate();
    }
    return { ok: true, snapshot, message: plan.label || 'Applied unified specialist edits' };
  }

  return { ok: false, snapshot: null, message: 'Unsupported proposal kind' };
}

export function buildFullDiffRows(opts: {
  beforeProject?: any;
  beforeCpm?: any;
  afterProject?: any;
  afterCpm?: any;
  changes?: Array<{ actId: string; name: string; change: string; fromPct?: number; toPct?: number }>;
  agentId?: string;
}): ActivityDiffRow[] {
  const rows: ActivityDiffRow[] = [];
  const seen = new Set<string>();
  const beforeActs = new Map<string, any>();
  for (const a of (opts.beforeProject?.activities || [])) beforeActs.set(String(a.id), a);
  const afterActs = Array.isArray(opts.afterProject?.activities) ? opts.afterProject.activities : [];

  for (const a of afterActs) {
    const id = String(a.id);
    const prev = beforeActs.get(id);
    if (!prev) {
      rows.push({
        actId: id,
        name: String(a.name || id),
        field: 'Activity',
        before: '—',
        after: 'Added',
        delta: '+1',
        change: 'Added activity',
        agentId: opts.agentId,
      });
      seen.add(id + ':Activity');
      continue;
    }
    if ((prev.dur ?? 0) !== (a.dur ?? 0)) {
      const d = (a.dur ?? 0) - (prev.dur ?? 0);
      rows.push({
        actId: id,
        name: String(a.name || id),
        field: 'Duration',
        before: `${prev.dur ?? 0}d`,
        after: `${a.dur ?? 0}d`,
        delta: `${d >= 0 ? '+' : ''}${d}d`,
        change: `Duration ${prev.dur ?? 0}d -> ${a.dur ?? 0}d`,
        agentId: opts.agentId,
      });
      seen.add(id + ':Duration');
    }
    if ((prev.pct ?? 0) !== (a.pct ?? 0)) {
      const d = (a.pct ?? 0) - (prev.pct ?? 0);
      rows.push({
        actId: id,
        name: String(a.name || id),
        field: '% Complete',
        before: `${prev.pct ?? 0}%`,
        after: `${a.pct ?? 0}%`,
        delta: `${d >= 0 ? '+' : ''}${d}%`,
        change: `% Complete ${prev.pct ?? 0}% -> ${a.pct ?? 0}%`,
        agentId: opts.agentId,
      });
      seen.add(id + ':% Complete');
    }
    const prevPreds = (prev.preds || []).map((x: any) => x.id).join(', ');
    const nextPreds = (a.preds || []).map((x: any) => x.id).join(', ');
    if (prevPreds !== nextPreds) {
      rows.push({
        actId: id,
        name: String(a.name || id),
        field: 'Predecessors',
        before: prevPreds || 'None',
        after: nextPreds || 'None',
        delta: 'Linked',
        change: `Predecessors ${prevPreds || 'None'} -> ${nextPreds || 'None'}`,
        agentId: opts.agentId,
      });
      seen.add(id + ':Predecessors');
    }
    const bS = opts.beforeCpm?.S?.[id];
    const aS = opts.afterCpm?.S?.[id];
    if (bS != null && aS != null && Math.round(bS) !== Math.round(aS)) {
      const d = Math.round(aS - bS);
      rows.push({
        actId: id,
        name: String(a.name || id),
        field: 'Start Day',
        before: `Day ${Math.round(bS)}`,
        after: `Day ${Math.round(aS)}`,
        delta: `${d >= 0 ? '+' : ''}${d}d`,
        change: `Start Day ${Math.round(bS)} -> ${Math.round(aS)}`,
        agentId: opts.agentId,
      });
      seen.add(id + ':Start Day');
    }
  }

  for (const c of (opts.changes || [])) {
    const id = String(c.actId || '');
    const already = [...seen].some((k) => k.startsWith(id + ':'));
    if (already) continue;
    const parts = String(c.change || '').split('->');
    rows.push({
      actId: id,
      name: String(c.name || id),
      field: 'Change',
      before: parts.length > 1 ? parts[0].trim() : '—',
      after: parts.length > 1 ? parts[1].trim() : String(c.change || ''),
      delta: '',
      change: String(c.change || ''),
      agentId: opts.agentId,
    });
  }

  return rows;
}

export function formatBlockForShare(block: ChatActionBlock): string {
  const lines: string[] = [
    `# ${block.title}`,
    `Engine: ${block.engine} | Status: ${block.status} | Elapsed: ${block.elapsedMs}ms`,
  ];
  if (block.inputSummary) lines.push(`Input: ${block.inputSummary}`);
  if (block.summary) lines.push('', block.summary);
  if (block.steps.length) {
    lines.push('', '## Steps');
    for (const s of block.steps) {
      lines.push(`- [${s.state}] ${s.label}${s.detail ? ` (${s.detail})` : ''} (${s.elapsedMs}ms)`);
    }
  }
  const diffs = block.unifiedDiffRows?.length ? block.unifiedDiffRows : (block.proposal?.diffRows || []);
  if (diffs.length) {
    lines.push('', `## Activity Diff (${diffs.length})`);
    lines.push('| ID | Activity | Field | Before | After | Delta |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const r of diffs) {
      lines.push(`| ${r.actId} | ${r.name} | ${r.field} | ${r.before} | ${r.after} | ${r.delta || ''} |`);
    }
  }
  if (block.parallelRuns?.length) {
    lines.push('', '## Parallel Specialists');
    for (const pr of block.parallelRuns) {
      lines.push(`- @${pr.agentId} (${pr.status}, ${pr.elapsedMs}ms): ${pr.summary}`);
    }
  }
  if (block.sources.length) {
    lines.push('', `Sources: ${block.sources.join(', ')}`);
  }
  return lines.join('\n');
}

export function copyTextSafe(text: string): Promise<boolean> {
  const s = String(text || '');
  const fallback = (): boolean => {
    if (typeof document === 'undefined') return false;
    try {
      const ta = document.createElement('textarea');
      ta.value = s;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(s).then(() => true, fallback);
    }
  } catch {
    return Promise.resolve(fallback());
  }
  return Promise.resolve(fallback());
}
