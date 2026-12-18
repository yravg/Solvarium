# Handoff: Simplify Navigation (Round 2 — Classic Desktop Menubar + Toolbar Boards)

## Continue Prompt
```
Repo: yravg/Solvarium, branch: yravg/simplify-nav (Draft PR #131, docs only — no app code changed or merged).
Read first: docs/specs/simplify-nav.md and open docs/design/simplify-2026-12-18/nav-index.html (or any of the three self-contained boards S04/S05/S06 directly on desktop or phone).
Next step: Once the owner selects Option D (S04), Option E (S05, recommended), or Option F (S06), implement the approved board using /canvas-to-app against docs/design/simplify-2026-12-18/nav-canvas-states.json.
Checks that must pass when implementing: npm run test:design-tokens, npm run test:nav-ia, npm run test:fid-lock, npm run test:onboarding, npm run build, and Playwright verification at 1440x900 and 390x844.
```

## Status Table (2026-12-18)

| Item | Status | Evidence / Artifact |
|---|---|---|
| Live navigation baseline audit (`1440x900` & `390x844`) | Done | Home 148 controls; Gantt 202 controls (83 header incl. 35 ribbon, 24 rail); Mobile 49 / 33 controls; Before screenshots in `docs/design/simplify-2026-12-18/nav-before-*.png` |
| Round 1 Boards (`S01`–`S03`, Options A/B/C) | Superseded | Owner feedback: planners expect a full classic desktop menubar + toolbar; kept archived in `nav-index.html` |
| Round 2 Self-Contained Boards (`S04`–`S06`, Options D/E/F, True 1:1 `1440×900` Scale) | Done | `nav-S04-p6-menubar-toolbar.dc.html`, `nav-S05-msp-menubar-labelled-toolbar.dc.html` (Recommended), `nav-S06-spider-menubar-two-toolbars.dc.html` — rendered at exact `1440×900` true app scale (`mbarH=30px`, `tbarH=33/49/33px`, real MeuPredio 94-activity demo, in-chrome `Old UI | New UI` toggle, all images base64-inlined) |
| Spec-to-Canvas lint & state manifest | Done | `lint_boards.mjs`: `6/6 boards pass`, `23 states` -> `docs/design/simplify-2026-12-18/nav-canvas-states.json` |
| Tastemaker slop scan (Round 2 + index) | Done | `score 99 (A) · 0 errors · 0 warnings` |
| Playwright verification (`1700x1100` & `390x844`) | Done | `0` broken images, `0` non-data images in self-contained boards, `0` console/page errors, `0` overflow-x at both desktop & phone, all state toggles verified |
| App code implementation | Open (Paused for owner decision) | Draft PR #131 (docs only); no app code changes or deploy until owner approves an option |

## Self-Contained HTML Files (Open Anywhere, Desktop or Phone)
- **Option D (`S04`, P6-Style):** `/Users/ricodmarlon/orca/workspaces/Solvarium/simplify-nav/docs/design/simplify-2026-12-18/nav-S04-p6-menubar-toolbar.dc.html`
- **Option E (`S05`, MS Project-Style · Recommended):** `/Users/ricodmarlon/orca/workspaces/Solvarium/simplify-nav/docs/design/simplify-2026-12-18/nav-S05-msp-menubar-labelled-toolbar.dc.html`
- **Option F (`S06`, Spider-Style):** `/Users/ricodmarlon/orca/workspaces/Solvarium/simplify-nav/docs/design/simplify-2026-12-18/nav-S06-spider-menubar-two-toolbars.dc.html`
- **Cover & Comparison Index:** `/Users/ricodmarlon/orca/workspaces/Solvarium/simplify-nav/docs/design/simplify-2026-12-18/nav-index.html`

## Recommendation
**Option E (`S05` — MS Project-Style Full Menubar + Labelled Toolbar Groups + Customize):** gives planners the full classic desktop menubar (all 209 F-numbers in 10 familiar menus) plus a labelled icon+text toolbar that eliminates cryptic icon guesswork and solves Aside S2 (Baselines/Progress/Look-Ahead), S5 (Recent Exports above the fold), and S6 (plain aligned labels, DCMA Check replacing undefined `SolvaHealth`) immediately.
