export const STEP = { todo: 't', work: 'w', done: 'd', failed: 'x' }; // Simple mode stage 2 (owner 13-Dec-2026): one Run of the open schedule as named steps (CPM, levelling, checks, compare). Each step runs to its end; Take over (pause) and Stop act between steps, and a step that ends after Stop is dropped, so nothing it computed reaches the project. Pure: no React, no app; node-tested by scripts/test-simple-real.mjs.

export function createRun(steps, { onChange = () => {}, tick = () => new Promise(r => setTimeout(r, 0)), now = () => Date.now() } = {}) {
  const st = { status: 'idle', i: 0, out: {}, steps: steps.map(s => ({ id: s.id, label: s.label, node: s.node || '', state: STEP.todo, ms: 0, sum: '', error: '' })) };
  let wake = null;
  const snap = () => ({ status: st.status, i: st.i, out: st.out, steps: st.steps.map(s => ({ ...s })) });
  const emit = () => onChange(snap());
  const rouse = () => { if (wake) { const w = wake; wake = null; w(); } };
  async function loop() {
    for (; st.i < steps.length; st.i++) {
      while (st.status === 'paused') await new Promise(r => { wake = r; });
      if (st.status === 'stopped') return snap();
      const s = st.steps[st.i];
      s.state = STEP.work; emit();
      await tick();
      if (st.status === 'stopped') { s.state = STEP.todo; emit(); return snap(); }
      const t0 = now();
      let r;
      try { r = await steps[st.i].run(st.out); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
      if (st.status === 'stopped') { s.state = STEP.todo; emit(); return snap(); }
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
