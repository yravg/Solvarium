# Handoff: Simplify Navigation (Spec-to-Canvas Owner Review)

## Continue Prompt
```
Repo: yravg/Solvarium, branch: yravg/simplify-nav (Draft PR, docs only — no app code merged).
Read first: docs/specs/simplify-nav.md and open docs/design/simplify-2026-12-18/nav-index.html in a browser.
Next step: Once the owner picks an option (Option A S01, Option B S02 [recommended], or Option C S03), implement the approved board using /canvas-to-app against docs/design/simplify-2026-12-18/nav-canvas-states.json.
Checks that must pass when implementing: npm run test:design-tokens, npm run test:nav-ia, npm run test:fid-lock, npm run test:onboarding, npm run build, and Playwright verification at 1440x900 and 390x844.
```

## Status Table (2026-12-18)

| Item | Status | Evidence / Artifact |
|---|---|---|
| Live navigation baseline audit (`1440x900` & `390x844`) | Done | Home 148 controls (48 header, 24 rail); Gantt 202 controls (83 header incl. 35 ribbon, 24 rail); Mobile 49 / 33 controls; Before screenshots in `docs/design/simplify-2026-12-18/nav-before-*.png` |
| Short spec (zero "More" graveyard + Aside S2/S5/S6) | Done | `docs/specs/simplify-nav.md` (`S01`–`S03`, `NAV01`–`NAV12`) |
| Spec-to-Canvas real-chrome HTML boards (3 options + cover) | Done | `docs/design/simplify-2026-12-18/nav-index.html`, `nav-S01-task-home-search.dc.html`, `nav-S02-grouped-contextual.dc.html`, `nav-S03-role-adaptive.dc.html` |
| Board anatomy lint & state manifest | Done | `lint_boards.mjs`: `3/3 boards pass`, `11 states` -> `docs/design/simplify-2026-12-18/nav-canvas-states.json` |
| Tastemaker slop scan | Done | `score 100 (A) · 0 errors · 0 warnings · 0 info` |
| Playwright browser render + interactive state toggles | Done | 4/4 files verified: `0` broken images, `0` console/page errors, `0` overflow-x, 11/11 state toggles passed |
| App code implementation | Open (Paused for owner decision) | Per owner 12:56 instruction: draft PR (docs only), no app code changes or deploy until owner approves an option |

## How to Open the Boards Locally
Open `docs/design/simplify-2026-12-18/nav-index.html` directly in any browser (e.g. `open docs/design/simplify-2026-12-18/nav-index.html`), then click into `S01`, `S02`, or `S03` and use the top-right state buttons (`Before (Today)`, `After: First Load`, `After: Row Selected`, `After: Find Advanced`) to compare in real Solvarium chrome.

## Recommendation
**Option B (`S02` — Grouped Labelled Ribbons + Contextual Selection Toolbar + Inline "Suggested Next Action")**: cuts first-load chrome noise by >50% via contextual selection toolbars and 6 plain-English 1-to-1 aligned groups while keeping 100% of advanced features visibly named (zero "More" graveyard), directly solving Aside S2 (Baselines/Progress/Look-Ahead on Gantt), S5 (Recent exports above the fold), and S6 (replacing undefined `SolvaHealth` and label mismatches).
