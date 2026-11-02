# Canvas boards: handoff

Roadmap: [docs/roadmap/canvas-boards.md](../roadmap/canvas-boards.md). Canvas: https://claude.ai/artifact/1MrkeNLectNJjwzs9nv3bv

| Step | State | Evidence |
|---|---|---|
| 1 New tab | done | dbd46f233; `test-whatsnew`, `test-ws-w2`, `test-ws-planlab`, `test-whatsnew-ui` pass |
| 2 Harbour Viaduct | done | 5ada69778; `test-agent-templates`, `test-projects` pass |
| 3 Demo pack | done | 791fa56cd; `test-agent-templates` (pack checks), `test-projects`, `test-surface`, live on Harbour, 1km road #5, Riverside |
| 4 S05 + S19 Alerts | done | 2ecab4ac3; `test-alerts`, `test-alerts-window`, `test-surface`, live at 1600 and 1024 px, keyboard pick |
| 5 S03 Changes | done | f5bdb606c; `test-pl2-schedule` (162), `test-surface`, live at 1024 px, keyboard keep and undo, Accept commits |
| 6 S13 Optimize / F80 | done, part blocked | ed26bba05; `test-ws-pls`, `test-methods`, `test-surface`, live run at 1024 px. Objective builder and strict mode wait for the owner |
| 7 S10 time-location | done | 60ffd1d36; `test-ws-c03` (760), `test-lob-balance`, `test-surface`, live on Harbour and on the Highway sample at 1024 px, keyboard |
| 8 S07, S08, S27 skills | done, part open | ea49607f2, f707be956; `test-pl-skills` (119, real sandbox worker), `test-pl4-engine`, `test-pl3-collab`, `test-surface`, live at 1024 px, keyboard on the idea cards |
| 9 S14 wiki | open | |
| 10 S16 import | open | |
| 11 S21 admin | open | |
| 12 S06, S20, S18, S25, S09 | blocked | overlap with the main-pages wave, check it first |
| 13 Live runs | open | |
| 14 Canvas status | open | |
| 15 Skedy | done, part blocked | 2a7aac27b name, 99b69e0f8 team, 2d6852c3e F183, 1317dd037 proposals, d6460670b board lines; `test-agent-roster` (156), `test-agent`, `test-agent-sessions`, `test-agent-spider`, `test-agent-dock-ui` (live @editor to Accept, 1024 px, keyboard), `test-agent-apply-ui`, `test-e2e-agent`, `test-surface` (static), `test-registry` |

## Open questions
- Owner: authorise `yraverage-hub` through /mcp, so cards can be claimed. Until then commits carry a feature code.
- Owner: `orca` is not on PATH, so board work runs through a plain background agent. Re-install the Orchestration skill if it is wanted.

## Known failures and gaps
- Skedy, held by claude-chat-tab, apply when that claim ends. (a) `state/agentChat.js` agentSend: a mention of a kind `team` agent that is neither the Editor nor `ownScreen` must continue down the normal path with `rt.question` instead of `agentAskRoster`, so @risk-analyst runs the tools; today it answers in role from the project summary, or with a card when no model is connected. (b) `state/agent.js` agentReply: pass `turn.tool` to `buildProcessingSteps`; the worker is read from the classified template today, which is display-grade. (c) `views/AgentTab.jsx`: reply head "Skedy · <worker>" (it sits on the steps fold today), a worker tag on `ProposalCard`, a Team button on the page head (it is in the Assist ribbon today). (d) `views/agent-page.css`: let `.ag-prop-head > b` wrap, then the team rule can move onto the card head. (e) `ws/w2.js`: `ws.insp.step_agent` still says the agent; a `ws.rb.c_team` caption would give F183 its own ribbon cluster, it sits in Help. (f) `CHANGELOG.md`: add the Skedy line.
- Skedy, no backend: run plan card, agent to Skedy messages, objection loop, per-agent model and tier settings, Activity pane, Stop all, custom agent from a skill. S14 @Skedy in comments, S19 risk line after three causes, S20 history by Skedy, S21 audit row by agent.
- `test-whatsnew-ui` fails at `bar-item-wn:NEW-TAB`: the demo-pack entries put NEW-TAB eighth on a six-row list, with or without Skedy. `test-alerts-window` fails "Indonesian table complete": `ws.lab.text_contract` in boards.js is the same in both languages, from ea49607f2. Neither is fixed here.
- CHANGELOG lines for steps 1 and 2 are not written: `CHANGELOG.md` is claimed by claude-chat-tab. Add them after that claim ends.
- Commit 5ada69778 carries `PRD: T-demos`, which is not a real Hub card.
- The New tab has no count badge: that needs `shell/Ribbon.jsx`, which holds another session's uncommitted changes.
- A period of 1 day keeps today and yesterday, by the UTC calendar.
- Demo pack reaches new copies only: a demo copy made before 791fa56cd keeps its old data. Duplicate it from the Demos shelf again. Recommendations are not pre-computed; Run on the alert fills them.
- S19 rule rows P80 finish slips and custom scaffold days are not built: they need new rule kinds in alerts/rules.js. Time-location view of S05 stays the vertical timeline (REC-034).
- S03 Save a lesson on accept is not built: the lesson path is in agentChat.js, claimed by claude-chat-tab.
- Owner decision, S13: objective builder (OPT-004) and strict mode (OPT-001) are not built, STATE.md lists both as owner decisions. Live run progress, Cancel and keep best, and the agent note on the run are also not built.
- Commit ed26bba05 also holds the New tab feature tree work of session claude-boards-tree: test-did-update, test-whatsnew-ui, test-whatsnew, i18n whatsnew.js, UpdatesTour, didUpdate, ribbon.js, whatsNewTree, F102Window. That session had staged them in the shared index when the commit ran. Nothing is lost, the message does not describe them, and history was not rewritten. That session should not look for them as uncommitted. From here on board commits name their paths.
- Commit ed26bba05 also contains the New tab feature tree (whatsNewTree.js, F102Window.jsx, UpdatesTour.jsx jumpTo, didUpdate newTab).
- S08 Project rules and My instructions are not built: a store the agent does not read would be a dead control, and the prompt path is in agentChat.js, claimed by claude-chat-tab. S07 Run overnight and Background runs need a server side, so an owner decision. S07 Never touch locks need runResearch support. The skills library stays a table, not cards. S27 mapping is three fixed rules, no Builder agent, and Test runs on the open schedule only. Its Indonesian contract idea text stays English because the rules read English.
- Fast gate 2026-11-02: 253 of 256 passed. test:ids and test:safe failed on this wave's code, fixed in f707be956 and green on a rerun of those two. test:acumen-risk-golden fails, 2920 of 2928 cells, uncertified mismatches in evTotal and actRisk. This wave changed nothing under analysis or engine, but the suite was not run on the commit before the wave, so its origin is unproven.

## Next step

Steps 9 to 11 were not started: the coordinator stopped the wave after step 8 for the merge of origin/main into main. Next: step 9, S14 wiki.
