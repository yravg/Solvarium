# Handoff: Community plugins and agent doors (CPA)

Roadmap: [docs/roadmap/cpa.md](../roadmap/cpa.md). PRD: [docs/plans/community-plugins-agent.prd.md](../plans/community-plugins-agent.prd.md).
Canvas: https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3 (source `docs/design/cpa-canvas/`, listed in `E:/devSchedule/mockups/INDEX.md`).
Earlier wave: [docs/handoff/extensions-community.md](extensions-community.md) (PLG / COM, P0-P7 on main).
Rewritten after every finished step. Updated 2026-11-03, branch `claude/cpa-continue-e37bb5`.

## Status

| Step | State | Evidence |
|---|---|---|
| 0 Canvas v2 CP01-CP12 | done | v1 published 2026-11-03, owner said "Approved, build MVP"; v2 (owner review: A2 templates, clear outlines, zzTakeOff placement, What it must show / Motion / Stories per board) published as version 6; `node docs/design/cpa-canvas/render.mjs project renders-v2` ends `errs []` |
| 1 Cores | open | approved |
| 2 Bridge tools | open | approved |
| 3 CLI REPL, SKILL.md, registry | open | approved |
| 4 WebMCP | open | approved |
| 5 In-app help tool | open | approved |
| 6 Pack windows | blocked | step 0, plus owner decision on the PLG-002 schema row |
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

- Owner: approve or reject milestone 0 (the delivery manager has no mandate file and declined to approve in the owner's place).
- Owner: Q1-Q7 in the roadmap; the manager's recommended defaults are listed there.
- Owner: Hub card code for the commit footer (Hub MCP unreachable; no made-up code).

## Known failures and notes

- The progress preview prints "Finish 20/11/2024" while the fragnet answer prints completion 21/11/2024 for the same demo: two finish
  conventions in `analysisLive.js` (exclusive vs last day). Not changed here; worth a look by the agent area owner.
- `sol.changes.propose` accepts six edit fields; an in-sandbox pack cannot insert a fragnet activity or record progress. That is why the
  pack windows are step 6.
- What's new entry (New tab rule) when the MVP lands: "Community plugins: fragnet and field progress from the CLI, MCP and WebMCP";
  `app/src/workspace/logic/whatsNew.js` is claimed by the home-chat session at the time of writing.

## Next step

Owner reviews https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3 and answers. On approval: write `app/scripts/test-cpa.mjs` first
(acceptance in roadmap steps 1-4), then the cores, bridge tools, REPL / SKILL.md / registry, WebMCP; add `test:cpa` to
`app/package.json`, `scripts/ci-suites.mjs` FAST and `.github/workflows/test.yml`; bump `BRIDGE_VERSION` and run
`node server/bridge/solv.mjs manifest --write`.
