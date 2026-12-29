// What App.componentDidUpdate does, as a named list (CODE-20). Each entry is one effect of an update: its id says what it keeps in step and
// `run(app, prev)` does it, in this order (the order of the old inline body). An effect that changes state is listed with `sets: true`.
// Moving an effect to the action that causes it (the review's end state) is then one entry deleted here; see docs/plans/architecture-refactor.md.
import { loopBlock } from '../analysis/quality/integrity.ts';
import { lsWrite, UPDATES_KEY } from './shared.ts';
import { rememberTab } from '../util/userPrefs.ts';
import { firstLookCheck } from '../agent/firstLookOn.js';

export interface DidUpdateEntry {
  id: string;
  sets?: boolean;
  run: (app: any, prev: any) => void;
}

const qualityScheme = (st: any): unknown => st.an && st.an.quality && st.an.quality.scheme;

export const DID_UPDATE: DidUpdateEntry[] = [
  // Workspace option 'Open the last active window': the screen a project is left on, kept per project (read by projGo)
  { id: 'lastTab', run: (app, prev) => { const c = app._custom && app._custom.proj; if (c && app.state.tab !== prev.tab && app.state.tab !== 'projects') rememberTab(c.id, app.state.tab); } },
  // the New header tab has no screen: entering it opens the feature tree, docked so it stays beside the page a row opens
  { id: 'newTab', sets: true, run: (app, prev) => { if ((app.state.ribbonGrp || {}).g === 'new' && (prev.ribbonGrp || {}).g !== 'new') { app.wsOpen('F102', { view: 'tree' }, 'dock-left'); app.wsSet((ws: any) => ({ ...ws, dock: { ...ws.dock, left: Math.max(ws.dock.left, 460) } })); } } },
  // COL-001: a schedule edit goes to the colleagues who have this version open
  { id: 'liveSync', run: (app) => { if (app._live) app._live.sync(); } },
  // every update: Save version and Open change the version with none of tab / scenRev / ready changing, and a stale hash reopened the old version on reload
  { id: 'urlWrite', run: (app) => app.viewUrlWrite() },
  // the ribbon group picked on the tab row only lasts while you stay on that screen (Ribbon.jsx ribbonGroup)
  { id: 'ribbonReset', sets: true, run: (app, prev) => { if (app.state.tab !== prev.tab && app.state.ribbonGrp) app.setState({ ribbonGrp: null }); } },
  { id: 'importPanelClose', sets: true, run: (app, prev) => {
    if (prev.importPanel && app.state.importPanel && (app.state.tab !== prev.tab || app.state.datasetKey !== prev.datasetKey || app.state.customName !== prev.customName || app.state.customKind !== prev.customKind || (app.state.sub && prev.sub && app.state.sub[app.state.tab] !== prev.sub[app.state.tab]))) app.setState({ importPanel: false });
  } },
  // AUD2-A6: the Monte Carlo window belongs to Risk: leaving Risk closes it (docked or maximised windows are not tucked below)
  { id: 'riskMcClose', sets: true, run: (app, prev) => { if (prev.tab === 'risk' && app.state.tab !== 'risk' && app.wsKeyOf && app.wsKeyOf('F66')) app.wsClose('F66'); } },
  // UX-13: leaving a screen tucks its open floating windows into the tray
  { id: 'tuckFloats', run: (app, prev) => { if (app.state.tab !== prev.tab && prev.ws && app.wsTuckFloats && (app.state.ws || prev.ws).groups.some((g: any) => g.mode === 'float' && !g.min && !g.max)) app.wsTuckFloats(Object.keys(prev.ws.wins || {})); } },
  { id: 'dcmaUnblock', run: (app, prev) => { if (app.state.dcmaBlocked && app.state.editRev !== prev.editRev && !loopBlock(app.project)) app.runDcmaChecks(); } },
  // UX-07: Validation opens scored
  { id: 'dcmaOnValid', run: (app, prev) => { if (app.state.tab === 'valid' && app.state.ready && !app.state.dcma && !app.state.dcmaBlocked && (prev.tab !== 'valid' || !prev.ready)) app.runDcmaChecks(); } },
  // T-26-11: a band, weight or set change re-scores the open health results at once
  { id: 'dcmaRescore', run: (app, prev) => { if (app.state.dcma && qualityScheme(app.state) !== qualityScheme(prev)) app.runDcmaChecks(); } },
  { id: 'playClock', run: (app, prev) => { if (app.state.an !== prev.an) app.syncPlayClock(); } },
  // T-44-11: "Keep playing when switching tabs" off (default on) pauses playback on a tab switch
  { id: 'playPauseOnTab', sets: true, run: (app, prev) => {
    const tcp = app.state.an.timecost;
    if (app.state.tab !== prev.tab && tcp && tcp.playing && tcp.keepPlaying === false) app.setState((s: any) => ({ an: { ...s.an, timecost: { ...s.an.timecost, playing: false } } }));
  } },
  { id: 'updatesPersist', run: (app, prev) => { if (app.state.updates !== prev.updates) lsWrite(UPDATES_KEY, app.state.updates); } },
  // the calculation profile and the Spider levelling are saved with the version whenever the plan on screen changes (state/spider.js)
  { id: 'calcPersist', run: (app) => { if (app.leveled !== app._persistedLeveled) { app._persistedLeveled = app.leveled; if (app.project && app.project.spiderSource) app.calcPersist(); } } },
  { id: 'agentBrain', run: (app) => {
    const ag = app.state.agent;
    if (ag.view === 'network' && app.state.ready && !app._brainBuilding) {
      const key = ag.brainRev + '|' + ag.grants.join(',') + '|' + app.state.editRev + '|' + app.agentProjectTag().project;
      if (app._brainKey !== key) { app._brainBuilding = true; app.agentBuildBrain().finally(() => { app._brainBuilding = false; }); }
    }
  } },
  // the chat thread is saved to the session history; every save bumps sessRev so the history list re-reads the store
  { id: 'agentSessionSave', sets: true, run: (app, prev) => {
    const ag = app.state.agent;
    if (!app.sessions || ag.msgs === prev.agent.msgs || !ag.msgs.length) return;
    let id = ag.sessionId;
    if (!id) {
      const tag = app.agentProjectTag();
      id = app.sessions.create({ project: tag.project, version: tag.version, preset: ag.preset }).id;
    }
    // a new array with the same messages (the single-file edition hands back copies) saves nothing and bumps nothing, or the bump loops
    let sig: string | null; try { sig = id + '|' + JSON.stringify(ag.msgs); } catch { sig = null; } // not serialisable: save as before
    if (sig && app._sessSaved === sig) return;
    app._sessSaved = sig;
    app.sessions.save(id, ag.msgs);
    app.setState((s: any) => ({ agent: { ...s.agent, sessionId: id, sessRev: s.agent.sessRev + 1 } }));
  } },
  // Skedy's first look: a schedule (or another version of it) opened with the setting on gets the rule answers once, on Home and in Assist (agent/firstLook.js)
  { id: 'firstLook', run: (app) => firstLookCheck(app) },
];

/** Run every effect of DID_UPDATE in order (App.componentDidUpdate). */
export function runDidUpdate(app: any, prevState: any): void {
  for (const e of DID_UPDATE) e.run(app, prevState);
}
