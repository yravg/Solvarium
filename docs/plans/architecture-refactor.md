# Architecture refactor plan (T-08-13, strict review 2026-10-05)

Shipped on wt/rv-structure: CODE-03 commitEdit (state/commit.js), CODE-07 one import dispatcher (io/readSchedule.js + io/importError.js),
CODE-17 util/csv|dates|money|download.js, CODE-09 first slice (analysis/risk/runState.js, analysis/forensics/stores.js,
generative.js moved to workspace/logic/), CODE-20 state/didUpdate.js. Guards: test:commit-edit, test:import-dispatch, test:shared-utils,
test:layering, test:did-update.

## Next slices (each behaviour-identical, one commit, its own guard)
- CODE-02 ScheduleModel: route every `this.project/leveled/order =` through commitEdit / one `setModel(next, reason)`; then a grep test
  that forbids plan writes outside state/commit.js (as test:pl5-worker AGT-001 does for agent/).
- CODE-04 UI kit: workspace/ui/{Btn,Tabs,Seg,Check,Sec}.jsx with one prop contract; each cNNkit re-exports, then is deleted window by window.
  `useAppSnapshot(selector)` on useSyncExternalStore replaces useRev/useAppRev polling. Download twins in c06/c07/c08/c11 kits go to util/download.js.
- CODE-05 api.app: promote the 39 reached members to named api functions, then a Proxy stub in test:workspace that throws on `api.app`.
- CODE-09 rest: agent/agent.js and agent/models.js import autoresearch/train.mjs; replace with a data file (agent/rulePatch.json) written by
  `train-apply snapshot`. agent/analysisLive.js, autoApply.js, kbChat.js still import workspace/logic: inject through agent/ports.js.
- CODE-10 router table for agentSend (ordered handlers, tier as data); split agent/agent.js along intents/*.
- CODE-11 engine.js: move parseSM, toXER/scheduleCSV, datasets + runSelfTests out (re-export first); engine/graph.js for topoOrder/findCycle.
- CODE-12 profileFor(project) strategy {cpm, dates, floats, level, syncEdit}; commitEdit calls syncEdit once (already the single caller).
- CODE-13 codemod hex literals equal to a token into var(--token); then retire S()/sx().
- CODE-14 jsconfig.json (checkJs off) + src/types.d.ts (Project, Activity, CpmResult, LeveledPlan, WsApi); `// @ts-check` on state/commit.js,
  util/*, io/readSchedule.js first; `tsc --noEmit` in CI.
- CODE-16 rename workspace/windows by domain (features/<domain>/), F-code kept as descriptor id.
- CODE-20 rest: move each DID_UPDATE entry to its cause (updatesPersist -> pushUpdate, calcPersist -> commitEdit/level, sessionSave -> agentPush).
- CODE-21 render a Loading shell instead of the not-ready `v` stub; split i18n en/id by key area.
- CODE-01 per-screen memoised selectors instead of one renderVals.
- CODE-06 workspace window canonical per domain; analysis tab embeds it (WsEmbed).
