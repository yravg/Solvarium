export const STEP = { todo: 't', work: 'w', done: 'd', failed: 'x' } as const; // Simple mode stage 2 (owner 13-Dec-2026): one Run of the open schedule as named steps (CPM, levelling, checks, compare). Each step runs to its end; Take over (pause) and Stop act between steps, and a step that ends after Stop is dropped, so nothing it computed reaches the project. Pure: no React, no app; node-tested by scripts/test-simple-real.mjs.

export type StepState = (typeof STEP)[keyof typeof STEP];
export type RunStatus = 'idle' | 'running' | 'paused' | 'stopped' | 'done';

export interface RunStepResult {
  ok?: boolean;
  sum?: string;
  error?: string;
  [key: string]: unknown;
}

export interface RunStepDef {
  id: string;
  label: string;
  node?: string;
  run: (out: Record<string, any>) => unknown;
}

export interface RunStepSnapshot {
  id: string;
  label: string;
  node: string;
  state: StepState;
  ms: number;
  sum: string;
  error: string;
}

export interface RunSnapshot {
  status: RunStatus;
  i: number;
  out: Record<string, RunStepResult>;
  steps: RunStepSnapshot[];
}

export interface CreateRunOptions {
  onChange?: (snap: RunSnapshot) => void;
  tick?: () => Promise<unknown>;
  now?: () => number;
}

export interface RunController {
  start: () => Promise<RunSnapshot>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  state: () => RunSnapshot;
}

export function createRun(
  steps: RunStepDef[],
  { onChange = () => {}, tick = () => new Promise<void>(r => setTimeout(r, 0)), now = () => Date.now() }: CreateRunOptions = {},
): RunController {
  const st: { status: RunStatus; i: number; out: Record<string, RunStepResult>; steps: RunStepSnapshot[] } = {
    status: 'idle',
    i: 0,
    out: {},
    steps: steps.map(s => ({ id: s.id, label: s.label, node: s.node || '', state: STEP.todo, ms: 0, sum: '', error: '' })),
  };
  let wake: (() => void) | null = null;
  const snap = (): RunSnapshot => ({ status: st.status, i: st.i, out: st.out, steps: st.steps.map(s => ({ ...s })) });
  const emit = (): void => { onChange(snap()); };
  const rouse = (): void => { if (wake) { const w = wake; wake = null; w(); } };
  async function loop(): Promise<RunSnapshot> {
    const isStopped = (): boolean => st.status === 'stopped';
    for (; st.i < steps.length; st.i++) {
      while (st.status === 'paused') await new Promise<void>(r => { wake = r; });
      if (isStopped()) return snap();
      const s = st.steps[st.i];
      s.state = STEP.work; emit();
      await tick();
      if (isStopped()) { s.state = STEP.todo; emit(); return snap(); }
      const t0 = now();
      let r: RunStepResult | undefined;
      try {
        r = (await steps[st.i].run(st.out)) as RunStepResult | undefined;
      } catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
        r = { ok: false, error: String(msg || e) };
      }
      if (isStopped()) { s.state = STEP.todo; emit(); return snap(); }
      s.ms = Math.max(0, Math.round(now() - t0));
      st.out[s.id] = r || {};
      if (!r || r.ok === false) { s.state = STEP.failed; s.error = (r && r.error) || 'failed'; } else { s.state = STEP.done; s.sum = r.sum || ''; }
      emit();
    }
    st.status = 'done'; emit();
    return snap();
  }
  return {
    start() { if (st.status !== 'idle') return Promise.resolve(snap()); st.status = 'running'; emit(); return loop(); },
    pause() { if (st.status === 'running') { st.status = 'paused'; emit(); } },
    resume() { if (st.status === 'paused') { st.status = 'running'; emit(); rouse(); } },
    stop() { if (st.status === 'running' || st.status === 'paused') { st.status = 'stopped'; emit(); rouse(); } },
    state: snap,
  };
}
