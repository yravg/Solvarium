# Handoff: Deep Real-Work Use Cases for Solvarium Simple Mode (`SMW01`..`SMW64`)

Updated: 2026-12-17 · Stage 1 (Audit, Real-Work Use-Case Architecture, Spec & `/spec-to-canvas` Design Boards for `SMW37`..`SMW64` on top of shipped `SMW01`..`SMW36`) complete on branch `yravg/simple-mode-real-work-stage1`.

## Continue Prompt

```
Repo: yravg/Solvarium
Branch: yravg/simple-mode-real-work-stage1 (Stage 1 spec, canvas & handoff committed; ready for Phase 2 build waves A -> B -> C)
Read first:
  1. docs/specs/simple-mode-real-work.md (full gap audit of origin/main ce4d25cad, 4 clean-room blueprints, 6 deep real-work workflows, SMW37..SMW64 matrix, F218/F219 screen contracts, disjoint Wave A/B/C plan)
  2. docs/design/simple-mode-real-work-canvas/project/Main.dc.html + Index.dc.html + SMW-07..SMW-10 (*.dc.html) + canvas-states.json (10 boards, 40 states)
  3. docs/design/simple-mode-real-work-canvas/sample-real-work.js
Next step (Phase 2 — Build Waves):
  - Wave A (SMW37..SMW43): app/src/data/simpleBlueprints.js (4 clean-room blueprints), SimpleHomeTab.jsx (6 guided workflows + Plan-from-Scratch wizard + calendar picker), SimpleTopBar.jsx (Workflows quick-jump), SimpleWorkbench.jsx (fix line 207 snapshot reload bug), app/scripts/test-simple-blueprints.mjs
  - Wave B (SMW44..SMW57): simpleProgress.js + SimpleProgressTab.jsx + F218Window.jsx (Data Date advance, active statusing, out-of-sequence, 2W/3W/6W look-ahead + Copy for Excel), simpleWhatIf.js + SimpleWhatIfTab.jsx + F219Window.jsx (4-lever Recovery Lab + Simple TIA + 1-page export), lock F218 & F219 in app/scripts/fid-lock.json, app/scripts/test-simple-workflows.mjs
  - Wave C (SMW58..SMW64): simpleMitigation.js + SimpleResourcesTab.jsx (real calendar weeks + plain-English bottleneck alert + Add Crew vs Level compare), simpleBrief.js + SimpleReportsTab.jsx (1-page Boss/Client Status Pack with RAG, Top 3 Risks, Milestones Variance, SVG S-Curve, Copy for Email/Excel, Ask Skedy F217/F206 bridge), app/scripts/test-simple-real-work-e2e.mjs
Checks (Node 24, from app/):
  npm run test:design-tokens ; npm run test:rules ; npm run typecheck ; npm run test:fid-lock ; npm run build
  + Playwright E2E across all 4 blueprints & 6 workflows at 1440x900 and 1024x768 (0 page errors, 0 overflow).
```

## Status Table

| Item | State | Evidence |
|---|---|---|
| Baseline Simple Mode Workbench (`SMW01`..`SMW36`, Boards `SMW-01`..`SMW-06`) | done | Shipped on `origin/main` (`ce4d25cad`); PR #58 (`SimpleWorkbench.jsx`, `SimpleTopBar.jsx`, `SimpleGanttTab.jsx`, `SimpleResourcesTab.jsx`, `SimpleReportsTab.jsx`, `SimpleExtraTabs.jsx`, `SimpleChatPane.jsx`) |
| Stage 1 Audit & Deep Real-Work Spec (`SMW37`..`SMW64`, 7 gaps + `F218`/`F219` + 4 clean-room blueprints) | done | `docs/specs/simple-mode-real-work.md` |
| Stage 1 `/spec-to-canvas` Design Boards (`SMW-07`..`SMW-10` appended cleanly alongside `SMW-01`..`SMW-06`) | done | `docs/design/simple-mode-real-work-canvas/project/` (10 boards + `Main` + `Index`, 64 stories, 40 states, 4 fresh 1600×900 live Before screenshots from `ce4d25cad`); `lint_boards.mjs` **10/10 pass**; `tastemaker` **score 99 (A) · 0 errors · 0 warnings**; WCAG **5.59:1 AA .. 17.93:1 AAA**; `render_boards.mjs` **12/12 ok** (`0` overflow, `0` broken images, `0` console errors) |
| Phase 2 Wave A (`SMW37`..`SMW43`: Real-Work Home, 4 Blueprints, Plan Wizard, Calendar Picker, Snapshot Reload Fix) | open | Disjoint file plan in `docs/specs/simple-mode-real-work.md` §5 |
| Phase 2 Wave B (`SMW44`..`SMW57`: Weekly Progress Update `F218` + 2W/3W/6W Look-Ahead + Recovery Lab & Simple TIA `F219`) | open | Disjoint file plan in `docs/specs/simple-mode-real-work.md` §5 |
| Phase 2 Wave C (`SMW58`..`SMW64`: Calendar-Week Crew Mitigation + 1-Page Status Pack + `F217`/`F206` Bridge + Full E2E) | open | Disjoint file plan in `docs/specs/simple-mode-real-work.md` §5 |

## Stage 1 Artifacts & Paths
- Spec: `docs/specs/simple-mode-real-work.md`
- Shared clean-room sample data: `docs/design/simple-mode-real-work-canvas/sample-real-work.js`
- Generator & boards: `docs/design/simple-mode-real-work-canvas/build.mjs`, `kit.mjs`, `boards-p3.mjs`
- Built boards: `docs/design/simple-mode-real-work-canvas/project/{Main,Index,SMW-07-home-blueprints,SMW-08-weekly-progress-lookahead,SMW-09-whatif-recovery-tia,SMW-10-crew-mitigation-status-pack}.dc.html`
- Live Before screenshots (`1600×900`, commit `ce4d25cad`): `docs/design/simple-mode-real-work-canvas/project/img/before-smw07-home.png`, `before-smw08-progress.png`, `before-smw09-whatif.png`, `before-smw10-status.png`
- State manifest: `docs/design/simple-mode-real-work-canvas/canvas-states.json` (10 boards, 40 states)
- Heights index: `docs/design/simple-mode-real-work-canvas/heights.json`

## Verification Outputs (Measured 2026-12-17)
- `node docs/design/simple-mode-real-work-canvas/build.mjs` → `Built 10 boards + Main + Index (64 stories, 40 states)`
- `lint_boards.mjs` → `10/10 boards pass`, `manifest: 10 boards, 40 states -> docs/design/simple-mode-real-work-canvas/canvas-states.json`
- `tastemaker slop-scan.mjs --fail-on error` (SMW-07..SMW-10) → `tastemaker scan · 4 files · score 99 (A) · 0 errors · 0 warnings · 4 info`
- `tastemaker contrast.mjs` → `#171717/#FFFFFF 17.93:1 AAA`, `#075E5D/#FFFFFF 7.59:1 AAA`, `#FFFFFF/#0A7473 5.59:1 AA`, `#B91C1C/#FDECEC 5.66:1 AA`, `#7A4900/#FDF6E3 7.00:1 AAA`, `#166534/#ECF8F0 6.54:1 AA`, `#171717/#FFC91B 11.63:1 AAA`
- `render_boards.mjs` (headless Chromium @ 1600px) → `12/12 ok` (`Index 2383`, `Main 1330`, `SMW-01..SMW-10 2771..3149`, `0` console errors, `0` broken images, `0` horizontal overflow)
- Not checked: Claude Design remote publish (no remote Artifact tool in this worker; local `.dc.html` + `canvas.json` are single-source-of-truth ready to publish).
