# Track 17 Help, Tours and Practice QA

The regression uses the Aside.app executable with fresh browser contexts against the Node server and the production Vite bundle. It exercises Old UI and New UI at 1440×900 and 390×844. The app serves fictional demo schedules from the local build.

| Area | Measured scope |
| --- | --- |
| Guided tours | The five planner tours contain 13 steps. All 52 step visits across four mode and viewport combinations check the visible target, card bounds and spotlight intersection. |
| Updates Tour | The F220 and F221 entries exercise demo opening, Next, Back, Skip, Finish, visible spotlights and card geometry in four configurations. The registry check covers 488 entries and 558 stops. The older stops have source coverage only. |
| Start here | Fresh Welcome and checklist, baseline opening versus saving, persisted minimization, and direct F221 links suppressing automatic onboarding. |
| Practice | Eight lessons and 24 steps at both sizes in Old UI. Desktop exercises the workspace F9 command, selects a real 3-week horizon after checking 6 weeks is insufficient, reads the copied table from the clipboard, and receives the Word assurance report download. Other steps use Show me. The test checks Reset and eight persisted badges. |
| Help and Glossary | Real Help menu, searchable Help Centre and F220, glossary search and related F06 navigation at both sizes. Geometry checks cover the modal bounds and horizontal content overflow. |
| Local documentation | 128 published pages, 22 linked local URLs and assets, and 762 search destinations. The crawl checks explicit HTTP 200 responses and anchors. Aside searches for Weekly Progress with external requests blocked. |

## Defects fixed

- Planner tours could point at hidden or retired controls. The player now resolves visible controls in selector order, handles lazy windows and measures the card before positioning it. The Data Help menu now opens the Activities tour.
- Opening task controls could immediately award checklist credit. Baseline credit follows the saved snapshot, import credit follows successful import, and progress credit follows an advanced Data Date in the same project.
- The practice lesson cards referenced Filters (F24), Bulk Editing (F26) and Fragnets (F48). The instructions now use Calendars (F03), Validation, SolvaHealth (F85) and Weekly Progress (F218). Practice uses its own baseline and history, restores working state on exit, and recognizes workspace calculation, Look-Ahead and report actions.
- SolvaHealth could render duplicate activity chips when several findings in a check pointed to the same activity. Findings now list unique activity IDs and retain the measured check totals.
- Help article margins created horizontal overflow and the mobile Help Centre retained desktop columns. The viewer now uses a stacked mobile layout with wrapped header controls.
- Offline documentation search could render a stale query after its index arrived and rank body matches above matching titles. Results now use the current query and list title matches first.

## Gates and limits

`node app/scripts/test-parity-help-tours-learn-ui.mjs` passed all four Aside configurations with zero console errors and zero page errors. The measured tour cards had zero spotlight overlap. The measured containers had zero horizontal overflow.

`test:ts-ratchet`, `test:design-tokens`, `test:rules`, `test:dead`, `test:help`, `test:dcma-strict`, the geometry checks, the Learn unit suite, the Updates registry check, and the production build passed. Vite emitted its existing large-chunk warning.

`npm run typecheck` reports two TS2488 errors in the frozen `app/src/views/gantt/GanttSplitOverlay.tsx:73`. The branch leaves that file to the Spider integration. Historical Updates cards outside the two walkthroughs still need interaction and geometry coverage. No hosted instance or physical phone was tested.
