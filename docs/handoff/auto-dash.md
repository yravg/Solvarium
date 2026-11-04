# Handoff: AUTO-DASH

Roadmap: [../roadmap/auto-dash.md](../roadmap/auto-dash.md).

## Status (2026-11-04)

| Step | State | Evidence |
|---|---|---|
| 0 Research | done | docs/research/auto-dash-research.md (Drive 102 titles listed, 12 parsed; 15 questions, 12 anti-slop rules; recreate = structure not numbers) |
| 1 PRD + canvas | done | PRD docs/requirements/auto-dash.prd.md (AD-01..AD-84); canvas https://claude.ai/artifact/Soaw4oWKD24GXgX3pheuZs, source docs/design/autodash-canvas/ (13 boards: cover, index, A00 workflow, A01-A10, each with Before / After + Empty / Error / Locked); lint 10/10, render every view clean; Before captured from an own vite on :33097 (SOLV_API_URL=http://127.0.0.1:9), stopped after |
| 2 Live data for 6 forms | done | queries were already built in a588b47e2 (C18, C30, C31, C33, C34, C42 on the project; notes when data is missing); step 2 added the network size cap (200, critical path + neighbours, note), the six forms on the Form tab, and tests that values differ from forms/sample.js FIXTURE. test:dash-data 167, dashboard-agent-ui 29, dash/dashboard suites green, build green |
| 3 New forms | open | |
| 4 Grammar + gate | open | |
| 5 Generative layer | open | |
| 6 Stress run | open | |
| 7 Auto dashboard | open | |
| 8 Recreate | open | |

## Decisions (decided overnight by lead, owner to confirm)

- Template grammar: 15 questions x 4 audiences (planner, PM, client, executive) x 5 project kinds (building, infrastructure, plant / industrial, shutdown / turnaround, portfolio) = 300; data tier D0-D4 picks tiles and fallbacks, it does not multiply the count.
- Templates generated at runtime from tables, deterministic; not a bundled JSON.
- Recreate: active Models-tab provider; refuse when it has no vision; binding confidence below 0.6 makes Skedy ask; match score = structure 0.7 + look 0.3.
- Stress report in `.local/autodash/` (git-ignored), file names as hashes in console output.
- Canvas has no design-system install: boards use the real app chrome (B1 Neutral), as the DFS canvas.
- `docs/requirements/README.md` row not added: the file is claimed by session claude-dashboard; row text handed to the lead.

- Step 2: the editor preview keeps its labelled sample drawing (DFS-041, "not your project") under the empty-state note; it is not silent, so it stays (no control removed).
- Step 2: network size cap 200 nodes; over it the tile shows the critical path, then its direct predecessors / successors in start order, and says "N activities: showing the critical path and its neighbours only".

## Known failures

None. (test-dash-format-ui flake fixed: Vite HMR reload from other sessions; HMR socket blocked.)

## Next step

Step 3: new forms (roadmap step 3).
