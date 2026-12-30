import type App from '../App.tsx';
import * as Engine from '../engine/engine.js';
import { useRecordStore } from '../analysis/timecost/model.ts';
import { resumeChoice } from '../workspace/logic/startOpen.ts';
import { openDemoProject } from './demo.ts';
import { reportFailure } from '../util/safe.ts';
import { tr } from '../i18n/index.ts';
import { createSessions } from '../agent/sessions.ts';
import { chooseStorage } from './remoteStorage.ts';
import { openPlanApi } from './planApi.ts';
import { bindLayoutSync } from '../workspace/logic/layoutPrefsSync.js';
import { createStore } from './store.ts';
import { decodeView } from '../workspace/logic/viewState.ts';
import { resolveBootTarget, getTabIsolationStore } from '../workspace/logic/tabIsolation.ts';
import { STORAGE_KEYS } from '../ids.ts';

export function bootProjectStorage(app: App, sample: boolean, sampleE: boolean, demoSandbox: boolean) {
  const fetchText = (n: any) => {
    const emb = typeof window !== 'undefined' && (window as any).__AIRL_EMBED__;
    if (emb && emb.sm && /j12051_2/.test(n)) return Promise.resolve(emb.sm);
    return fetch('/uploads/' + n).then((r: any) => (r.ok ? r.text() : Promise.reject(new Error(n + ' not found'))));
  };
  app.projApi = createStore({ E: Engine, storage: undefined, fetchText }); useRecordStore(app.projApi);
  // Session: a fresh one (under an hour, same day) reopens; an older one is offered in the "Continue from ...?" prompt (views/ResumeAsk.jsx)
  // over the blank schedule; none keeps the start schedule. A ?demo or #project= link opens its own project instead of the prompt.
  const urlView = typeof location !== 'undefined' ? decodeView(location.hash, location.search) : {};
  if (Object.keys(urlView).length) app._bootView = urlView;
  const tabStore = getTabIsolationStore();
  const boot = resolveBootTarget({ urlView, tabState: tabStore.get() });
  const linked = boot.source === 'url';
  const reopen = () => (sampleE ? Promise.resolve() : app.projLoad()).then((rows: any) => {
    if (!rows) return;
    if (boot.source === 'url') return;
    if (boot.source === 'session' && !(demoSandbox && !linked)) {
      const hit = rows.find((p: any) => (boot.projectId != null && p.id === boot.projectId) || (boot.projectCode && p.code === boot.projectCode));
      if (hit) {
        const cid = (boot.cutoffId != null && hit.cutoffs.some((x: any) => x.id === boot.cutoffId))
          ? boot.cutoffId
          : (boot.versionLabel ? (hit.cutoffs.find((x: any) => x.label === boot.versionLabel) || {}).id : null);
        return app.projOpen(hit, cid).then((ok: any) => {
          if (ok && boot.tab && app.state.tab === 'projects') app.setState({ tab: boot.tab });
          return ok;
        });
      }
    }
    const r = resumeChoice(app.projApi.session(), rows, Date.now());
    if (demoSandbox && !linked) { if (r.mode === 'resume' || r.mode === 'ask') { app._demoResume = { project: r.project, cutoffId: r.cutoffId, seen: r.seen }; app.setState((s: any) => ({ editRev: s.editRev + 1 })); } return; }
    if (r.mode === 'resume' || (r.mode === 'ask' && (sample || wantDemo || linked))) return app.projResume(r.project, r.cutoffId);
    if (r.mode === 'ask') app.setState({ resumeAsk: { project: r.project, cutoffId: r.cutoffId, seen: r.seen } });
  });
  app._onStorage = (ev: any) => {
    if (ev && ev.key === STORAGE_KEYS.projects && app.projLoad) app.projLoad().catch(() => {});
  };
  window.addEventListener('storage', app._onStorage);
  app._touch = () => { if (app.projApi && app.projApi.touchSession && (typeof document === 'undefined' || document.visibilityState === 'hidden')) app.projApi.touchSession(); };
  window.addEventListener('pagehide', app._touch); document.addEventListener('visibilitychange', app._touch);
  // UI-002: a link with #tab=...&sc=... reopens the same view. After the session reopen, not beside it: two concurrent opens of one
  // version raced, and the page came up without what the version had saved (risk ranges, TIA events).
  // landing page "Open the demo project" (?demo): after the session reopen, the demo project opens as the first run
  const wantDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
  // T-10-06: the single file and a signed-out visitor stay on localStorage; signed in, the organisation's storage takes over.
  // A slow server (the VPS over a poor link) keeps the empty browser copy on screen: say so, and say it again if the open fails.
  const slowStore = setTimeout(() => { if (app.toastUndo) app.toastUndo(tr('ws.act.store_slow'), 8000); }, 8000);
  const storageReady = chooseStorage({ embed: demoSandbox || !!(window as any).__AIRL_EMBED__ }).then(async (b: any) => {
    clearTimeout(slowStore);
    document.documentElement.dataset.store = b.mode;
    if (b.failed) reportFailure(app, tr('ws.act.store_failed'), b.reason);
    if (b.mode === 'remote') {
      app.sessions = createSessions(b.storage); bindLayoutSync(b.storage, { preserveMode: app._bootView && app._bootView.mode }); app.setState((s: any) => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, sessionId: s.agent.sessionId && app.sessions.get(s.agent.sessionId) ? s.agent.sessionId : null } }));
      const planApi = await openPlanApi({ org: (b.storage as any).org }).catch(() => null);
      app.projApi = createStore({ E: Engine, fetchText, storage: b.storage, planApi: planApi as any });
      app._draftScope = [(b.storage as any).org, (b as any).user.id].map(encodeURIComponent).join('.');
      useRecordStore(app.projApi);
      const { startLive } = await import('./live.ts');
      app._live = startLive(app as any, b.storage as any);
    } else bindLayoutSync(null);
    await reopen();
    if (wantDemo) {
      await openDemoProject(app);
      const u = new URL(location.href);
      u.searchParams.delete('demo');
      history.replaceState(null, '', u);
    }
    if (!boot.projectCode && !app._custom?.proj) app.histCheckRecovery();
  }).catch((e: any) => reportFailure(app, tr('ws.act.failed_reopen'), e)).finally(() => {
    app.viewUrlOnStorageReady();
    app.viewUrlStart();
  });
  app.whenStorageReady = () => storageReady;
}
