// CODE-20: App.componentDidUpdate is a named, ordered list of effects (state/didUpdate.ts). Each effect fires on its own trigger only.
import { readFileSync } from 'node:fs';
import { DID_UPDATE, runDidUpdate } from '../src/state/didUpdate.ts';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m); };

const st0 = () => ({ tab: 'gantt', ribbonGrp: null, dcmaBlocked: false, dcma: null, editRev: 1, an: { timecost: null }, updates: [], ready: true,
  agent: { view: 'thread', msgs: [], sessionId: null, sessRev: 0, brainRev: 0, grants: [], preset: null } });
const stub = (state) => {
  const calls = [];
  const app = {
    state, project: { activities: [] }, leveled: null, _persistedLeveled: null, calls,
    setState(f) { calls.push('setState'); this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; },
    viewUrlWrite() { calls.push('url'); }, runDcmaChecks() { calls.push('dcma'); }, syncPlayClock() { calls.push('clock'); },
    calcPersist() { calls.push('calcPersist'); }, agentProjectTag: () => ({ project: 'P', version: 'v' }),
    agentBuildBrain() { calls.push('brain'); return Promise.resolve(); },
  };
  return app;
};

console.log('the list');
ok(DID_UPDATE.map(e => e.id).join() === 'lastTab,newTab,liveSync,urlWrite,ribbonReset,importPanelClose,riskMcClose,tuckFloats,dcmaUnblock,dcmaOnValid,dcmaRescore,playClock,playPauseOnTab,updatesPersist,calcPersist,agentBrain,agentSessionSave,firstLook',
  'eighteen named effects, in the order of the old inline body plus importPanelClose, UX-13 tuckFloats, UX-07 dcmaOnValid, AUD2-A6 riskMcClose, the New tab and Skedy\'s first look');
ok(DID_UPDATE.filter(e => e.sets).map(e => e.id).join() === 'newTab,ribbonReset,importPanelClose,riskMcClose,playPauseOnTab,agentSessionSave', 'the six that set state are marked');
ok(/componentDidUpdate\(_?prevProps(?::\s*\w+)?,\s*prevState(?::\s*\w+)?\) \{\s*if \(this\.state\.editRev !== prevState\.editRev \|\| this\.state\.draft !== prevState\.draft \|\| this\.state\.startDate !== prevState\.startDate\) this\.histCheckpoint\(\);\s*updateEffects\.runDidUpdate\(this, prevState\);[^\n]*\n\s*\}/.test(readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')), 'App checkpoints draft changes before running the ordered effects');

console.log('an update with nothing changed');
{
  const s = st0(), a = stub(s); runDidUpdate(a, s);
  ok(a.calls.join() === 'url', 'only the URL is written (it runs on every update)');
}
console.log('each trigger');
{
  let s = st0(), a = stub({ ...s, tab: 'data', ribbonGrp: 'g' }); runDidUpdate(a, s);
  ok(a.state.ribbonGrp === null, 'a tab switch clears the ribbon group');
  s = st0(); a = stub({ ...s, dcmaBlocked: true, editRev: 2 }); runDidUpdate(a, s);
  ok(a.calls.includes('dcma'), 'an edit re-runs the blocked health checks when the loop is gone');
  s = st0(); a = stub({ ...s, an: { timecost: { playing: true, keepPlaying: false } }, tab: 'data' }); runDidUpdate(a, { ...s, an: a.state.an });
  ok(a.state.an.timecost.playing === false, 'a tab switch pauses playback when keep-playing is off');
  s = st0(); a = stub({ ...s, an: { timecost: null, x: 1 } }); runDidUpdate(a, s);
  ok(a.calls.includes('clock'), 'an analysis-state change syncs the play clock');
  s = st0(); a = stub(s); a.leveled = { ok: true }; a.project = { activities: [], spiderSource: {} }; runDidUpdate(a, s);
  ok(a.calls.includes('calcPersist') && a._persistedLeveled === a.leveled, 'a new plan on a Spider project persists the calculation profile');
  s = st0(); a = stub({ ...s, agent: { ...s.agent, view: 'network' } }); runDidUpdate(a, s);
  ok(a.calls.includes('brain') && a._brainBuilding === true, 'the network view builds the agent brain once per key');
  s = st0(); a = stub({ ...s, agent: { ...s.agent, msgs: [{ role: 'user', text: 'x' }] } }); const saved = [];
  a.sessions = { create: () => ({ id: 's1' }), save: (id, m) => saved.push([id, m.length]) }; runDidUpdate(a, s);
  ok(saved.length === 1 && saved[0][0] === 's1' && a.state.agent.sessionId === 's1' && a.state.agent.sessRev === 1, 'a new chat message is saved to a new session, sessRev bumped');
}
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
