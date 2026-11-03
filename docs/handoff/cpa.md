# Handoff: Community plugins and agent doors (CPA)

Roadmap: [docs/roadmap/cpa.md](../roadmap/cpa.md). PRD: [docs/plans/community-plugins-agent.prd.md](../plans/community-plugins-agent.prd.md).
Canvas: https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3 (source `docs/design/cpa-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`).
Earlier wave: [docs/handoff/extensions-community.md](extensions-community.md) (PLG / COM, P0-P7 on main).
Rewritten after every finished step. Updated 2026-11-03, branch `claude/cpa-continue-e37bb5`.

## Status

| Step | State | Evidence |
|---|---|---|
| 0 Canvas v2 CP01-CP12 | done | v1 published 2026-11-03, owner said "Approved, build MVP"; v2 (owner review: A2 templates, clear outlines, zzTakeOff placement, What it must show / Motion / Stories per board) published as version 6; `node docs/design/cpa-canvas/render.mjs project renders-v2` ends `errs []` |
| 1 Cores | done | `app/src/cpa/fragnet.js`, `progress.js`, `help.js`, `registry.js`; `test:cpa` |
| 2 Bridge tools | done | `server/bridge/cpa.mjs` solv.cpa.fragnet / progress / help / registry, bridge 1.2.0, manifest and contract rewritten; CLI and MCP hash equal to the core (`test:cpa`), `test:bridge` 85/0, `test:ext-bridge` 23/0 |
| 3 CLI REPL, SKILL.md, registry | done | `solv repl` / bare solv in a TTY, `solv tools cpa`, `solv registry --write`; `server/bridge/SKILL.md`, `server/bridge/registry.json` checked fresh by `test:cpa` |
| 4 WebMCP | done | `app/src/plugins/webmcp.js` (default off, navigator or document.modelContext, CPA + sol_* read/propose tools, unregister); `test:cpa` |
| 5 In-app wiring | open | help tool in the chat, Settings > Agent access switch calling `registerWebMcp`, the Add-ins page / Community tab / plugin tabs of the canvas; cores are on `check-dead` KEEP until then |
| 6 Pack windows | open | PLG-002 row approved 2026-11-03 (`insertActivity`, `progress`); not built |
| 7, 8 Later plugins | open | after the MVP |

## What the canvas shows (v2)

- Placement checked against zzTakeOff (local reference recordings): CP01 Store on the Add-ins tab's own page (A2 integrations
  screen), CP02 plugin page (Overview / Discussion / Help / Release notes, Copy for agent), CP03 install consent (A2 permission
  request), CP04 Fragnet & EOT and CP05 Field progress as their own top tabs, CP06 Community as its own top tab, CP07 help,
  CP08 Settings > Agent access (MCP relay, WebMCP switch off), CP09 solv CLI, CP10-12 later plugins drawn only.
- Stories CPA-001..052 are listed in PRD section 11a. New tabs are drawn as yellow-outlined chips on the real tab row; in the mock
  they cover the favourites star to the right of New (the mock overlays the capture, the app keeps the control).
- Body pieces use `project/a2.css` (real uiux A2 CSS, `a2dump.mjs`) with `--accent:#0A7473` and darker lines.

### v1 notes

- CP01 Store with the five plugins (two MVP, three drawn as coming, no dead Install), CP02 plugin page with the Copy for agent block,
  CP03 fragnet and EOT (needs input, result, draft notice), CP04 field progress (preview, nothing reported), CP05-CP07 drawn only,
  CP08 help (answered with sources, Community post preview), CP09 doors (CLI REPL, WebMCP switch off, MCP).
- Before views: Store, Assist and import captures of 2 Nov 2026 (home-tab canvas), and today's `solv` help text.
- Fragnet and progress numbers are live output of `fragnetAnswer` / `progressAnswer` on the construction demo:
  "fragnet: late permit, 10 days before A4" gives 21/11/2024 -> 05/12/2024 (+10 wd), tie-ins A3 -> F1 -> A4;
  the sheet A2 100 %, A3 50 %, ZZ9 gives 8 changes on 2 activities, ZZ9 refused.

## Open questions (who answers)

- Owner (2026-11-03, in chat): canvas v4 approved; Q1-Q7 delegated to the manager, answers recorded in the roadmap; no Hub footer for now.
- Owner (2026-11-03, in chat): PLG-002 row approved (two new edit kinds, `insertActivity` and `progress`, limits in the roadmap); step 6 is unblocked.

## Known failures and notes

- The progress preview prints "Finish 20/11/2024" while the fragnet answer prints completion 21/11/2024 for the same demo: two finish
  conventions in `analysisLive.js` (exclusive vs last day). Not changed here; worth a look by the agent area owner.
- `sol.changes.propose` accepts six edit fields; an in-sandbox pack cannot insert a fragnet activity or record progress. That is why the
  pack windows are step 6.
- What's new entry (New tab rule) when the MVP lands: "Community plugins: fragnet and field progress from the CLI, MCP and WebMCP";
  `app/src/workspace/logic/whatsNew.js` is claimed by the home-chat session at the time of writing.

## Notes from the MVP build (2026-11-03)

- The CPA fragnet text drops the "Recovery by optimiser" line: it runs on a wall-clock budget, so it could differ between doors and machines.
- A staged project answers with the same impact as the dataset; its notice names the staged project (rev = record name).
- The CSV of the canvas progress board gives status date 22/07/2024 (the latest date it reports); canvas CP05 now shows that.
- What's new entry still to record by the owner of `whatsNew.js`: "Community plugins: fragnet and field progress from the CLI, MCP and WebMCP".

## Next step

Step 5, in-app wiring: the help tool in the chat (agent intent for CPA questions), the Settings > Agent access switch that calls
`registerWebMcp(app)`, then the canvas pages (Add-ins page, Community tab, plugin tabs). The plugin tabs need the PLG-002 schema row
(owner). Run `npm run test:cpa` and the fast gate (`node scripts/run-suites.mjs` from `app/`).

## 2026-11-03, canvas v4: the five add-ins in depth

- Design doc: `docs/superpowers/specs/2026-11-03-cpa-community-addins-design.md` (owner answers D1-D7: one word Add-in with a Source filter; HTML windows; GridCraft grids; Excel round trip with review; Live preview switch; zzTakeOff depth).
- Canvas https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3 version 9 (1793701089-a644): CP04, CP05 and CP10-CP12 rebuilt with delay log, mapping, review, rate library, weather limits, report Run / Designer / Company views; stories CPA-008, 009, 013-015, 023-024, 053-059 added.
- Lint `lint_boards.mjs`: 12/13 pass; CP00 is the workflow page, not a board (lint gap reported to the canvas-to-app session).
- Open: zzTakeOff video findings (agent running) may add detail; GridCraft as an embeddable part; PLG-002 rows.
