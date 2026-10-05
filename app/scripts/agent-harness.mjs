// A headless App stand-in for the agent tests: the state/*.js method groups mixed into a plain object with the few pieces of React state they read.
// What it runs is the app's own code (displayData, spiderDisplay, agentAnswerQuery, agentDecide, attachProposalImpact ...); only setState / toasts are stubs.
// agentChat.js reaches .jsx views through its imports, so the groups are bundled with esbuild first (as test-plan-ui.mjs does).
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fwd = (p) => JSON.stringify(join(here, p).replace(/\\/g, '/'));

export async function loadKit({ plugins = [], extra = '' } = {}) { // plugins: esbuild plugins of a suite (test-pl6-worker counts the page's own levellings with one); extra: more export lines of the bundle
  // the bundle goes inside the app so it resolves react
  const dir = mkdtempSync(join(here, '../node_modules/.agentkit-')), entry = join(dir, 'entry.mjs'), out = join(dir, 'kit.mjs');
  writeFileSync(entry, `export * as E from ${fwd('../src/engine/engine.js')};
export { mixin } from ${fwd('../src/state/mixin.js')};
export { scheduleActions } from ${fwd('../src/state/schedule.js')};
export { dragLabActions } from ${fwd('../src/state/dragLab.js')};
export { scenarioActions } from ${fwd('../src/state/scenarios.js')};
export { agentActions } from ${fwd('../src/state/agent.js')};
export { agentChatActions } from ${fwd('../src/state/agentChat.js')};
export { spiderActions } from ${fwd('../src/state/spider.js')};
` + extra);
  try { await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins, jsx: 'automatic', external: ['react', 'react-dom'], logLevel: 'silent', loader: { '.md': 'text' }, define: { __SM_VERSION__: '"test"', __SM_COMMIT__: '"test"' } }); }
  catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
  const K = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });

  function makeApp(project, { custom = false, startDate = '2024-01-01' } = {}) {
    const { E } = K;
    const app = {
      E, project, baseline: E.solveCPM(project), leveled: null, levelEvents: null, order: E.makeOrder(project, 'LST'), _dragCache: {}, _critCache: null, _opt: null, changeBaseline: null,
      _custom: custom ? { kind: 'SPJ', name: 'synthetic', project } : null,
      toasts: [], updates: [],
      state: { ready: true, display: 'cpm', anim: { phase: 'idle', playing: false, cursor: 0 }, startDate, gantt: {}, an: {}, editRev: 0, calcRev: 0, tweaks: {}, datasetKey: custom ? 'custom' : 'construction', agent: { lastDiagnoseId: null, msgs: [], grants: [] }, menu: null, updates: [], dcma: null, convRev: 0, scenRev: 0, dragLab: {} },
      setState(p, cb) { const patch = typeof p === 'function' ? p(this.state) : p; if (patch) Object.assign(this.state, patch); if (cb) cb(); },
      forceUpdate() {}, pushUpdate(kind, title, detail, tag) { this.updates.push({ kind, title, detail, ...(tag ? { tag } : {}) }); }, toastUndo(t) { this.toasts.push(t); }, snapUndo() {}, parityStale() {}, calcPersist() {},
      stopLoop() {}, saveScenarios() {}, runOptimize() {}, tw() { return {}; }, fmtMoney(v) { return String(Math.round(v)); },
      agentProjectTag: () => ({ project: 'SYN', version: '' }), // App.agentProjectTag reads the open saved version; there is none here
    };
    K.mixin(app, K.scheduleActions, K.dragLabActions, K.scenarioActions, K.agentActions, K.agentChatActions, K.spiderActions);
    // the stubs win over the mixed-in versions (toasts and the updates feed would touch storage and the DOM)
    Object.assign(app, { forceUpdate() {}, pushUpdate(kind, title, detail, tag) { this.updates.push({ kind, title, detail, ...(tag ? { tag } : {}) }); }, toastUndo(t) { this.toasts.push(t); }, snapUndo() {}, parityStale() {}, stopLoop() {}, saveScenarios() {}, runOptimize() {}, tw() { return {}; } });
    return app;
  }
  return { ...K, makeApp, E: K.E };
}
