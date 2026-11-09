# Handoff: Dashboard Format pane, chart styles and uiux charts (DFS)

Roadmap: [../roadmap/dashboard-format-styles.md](../roadmap/dashboard-format-styles.md). PRD: [../requirements/dashboard-format-styles.prd.md](../requirements/dashboard-format-styles.prd.md). Base feature: [dashboard.md](dashboard.md).

## Status (2026-11-04)

| Step | State | Evidence |
|---|---|---|
| PRD, roadmap, handoff | done | this commit |
| 0 Canvas | done, approved by the owner 2026-11-09 | https://claude.ai/artifact/E5Ay4ayRXCYoiGdHMU7Ha3, source `docs/design/dfs-canvas/`; F00-F15, 26 stories (12 partial, 14 new); lint 15/15, render every view clean. Before captured from a vite preview of main (:33033 Vite was stuck) |
| 1 Style tokens | done | 7c6031882; style details, fonts, gallery, unknown-style notice 93dcac272; KPI fit + readable colours 159643419. JetBrains Mono not shipped (needs a font download, owner OK) |
| 2-5 Format pane | done | 45ea68eef 7f49c30d1 57fd87fc0 a76942f86 4f378b91c; gate 281/281 (cpa registry fixed), UI walks green with SOLV_API_URL pointing nowhere |
| 6-7 Chart forms | done | 92e9c9c74 5ecc5369c 253cfce95; test:dash-forms 99, dash-fixture 29, dash-forms-ui 26 looks. Sample-only queries left (scatter, timeloc, network, ganttstrip, durations, C42): agent dfs-data |
| 8-9 uiux items + fixture | done (uiux half) | yravgUIUX 9f2995b9 f9c8620b 499ea892 b692396e 21c39598 7f930797 (6 items x 12 styles, build check per item, check-schedule-fixture 72 files 0 mismatch); fixture docs/design/dfs-canvas/fixture/schedule-fixture.json. Owner: run the full uiux build |
| 10 Painter, agent, templates | done | painter + Skedy/door format_widget 0f218560a a76942f86; aliases, paint_format, set_page_style, null removal, palette toggle, scale3 middle 6342eee12 213730344; project queries C11 C12 C18 C30 C31 C33 C34 C42 a80f05b17 |

## Open questions (owner)

1. Default page style: decided by the owner on 2026-11-04, keep Classic (today's look) for new and existing boards.
2. Cross-filter: decided 2026-11-04, on by default; each tile can turn it off (Format, Interaction).
3. uiux items: decided 2026-11-04, standalone port with the shared fixture.
4. uiux skins: decided 2026-11-04, the 4 skins stay in the Style picker.

## Known failures

None.

## Next step

DFS is built and on main (90c836d36). All owner questions answered. test-dash-format-ui flake fixed: Vite HMR full reloads from other sessions' edits; the suite blocks the HMR socket.

## Test note (2026-11-04)

An accounts API from another session listens on :33034. Every dev server then opens the sign-in page and UI suites time out on `.gtop`. Start test servers with `SOLV_API_URL=http://127.0.0.1:9`.
