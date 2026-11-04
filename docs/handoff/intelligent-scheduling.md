# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | done, on origin/main e973d982e (roadmap reuse split fc940c310; clean gate 275/275 + build) | app/src/analysis/gen/generate.js + units.js, test:gen (PRD acceptance 1-4, 8, duplicates, cycles, 5,000 leaves in 215 ms) |
| S2 BoQ scope and zone sets | done, stopped for review | logic d7294df05 (gen/boq.js, test:gen S2), board 0c9a93f6f (docs/design/is-canvas, https://claude.ai/artifact/Y5KMJDHjCc7iRV22QBVKZK), window F186 1fc464b3f (test-f186-ui light + dark, 1024 px) |
| Full-scope research and canvas (owner, 4 Nov) | done, waiting for the owner's go | coverage matrix docs/requirements/intelligent-scheduling.coverage.md: 170 rows (37 built, 78 partial, 55 missing) + 12 questions; canvas version 2 (same link), 20 boards, lint 20/20, rendered |
| Model tab, canvas (owner change, 4 Nov: replaces the Schedule-tab Intelligent group; first drawn as "Generate") | done, waiting for the owner's go | boards IS21 (tab Before/After) and IS22-IS28 (one per step), canvas version 6 (same link), lint 28/28; entry list in docs/design/is-canvas/gtab.mjs (IS + ALICE, ALICE list from the ALICE session); published copy carries stacked snapshots (today's build in, webinar frames pending: they need the browser pane visible). Schedule-tab group code held locally, not shipped |
| Model tab, build | parked (owner 4 Nov: "let's park here for now") | code complete on local branch park/model-tab (commit 40d3f463c, not on main, not pushed): logic/ribbon.js MODEL / MODEL_TOOLS / MODEL_BARS, shell/Ribbon.jsx shared Flow template (Assure same DOM) + ModelFlow + ModelSubs, headerNav group 'model', F90Window props.row deep link, b1.css, ws.model.* strings, whatsNew SOLIS-MT, CHANGELOG line; suites test:ribbon-model (pure, in CI) and test:model-ui (browser light + dark, NOT_IN_CI) green in the main checkout; full gate NOT run on it yet. Canvas v12 with every webinar frame is published (same link) |
| S3 wizard window | open, blocked on the owner's go | boards IS01, IS03 to IS08, IS20 |
| S4 regeneration | open | board IS09 |
| S5 views and export codes | open | boards IS11, IS12, IS14, IS19 |
| S6 IFC and period map | open | board IS18 |
| S7 (proposed): cost versions, activities, range levelling, library, scope update | open, owner to confirm the stage | boards IS10, IS13, IS15, IS16, IS17 |

## Open questions

The twelve owner questions are in the roadmap. None blocks S1.

## Known failures

None in the suites. Open, not failures:
- What's new SOLIS-RB (Schedule-tab group) was recorded by claude-dashboard in 1a593896b before the owner replaced that request; the holder was asked to pull it.
- What's new entry SOLIS-S2 and the docs/registry/features.json record for F186 are not written: both files are on claude-dashboard's claim; the entry text was sent to the holder.
- The workspace harness does not apply the app theme; dark was checked by injecting a11y.themeCss('dark').
- Not yet generated (warned): links between level-1 groups, zone links that are not copy-to-children; Spider minutes output (units.toMinutes exists, no writer).

## Model tab build notes (from the ALICE session, 4 Nov, not applied)

F90 row deep link for the six PlanLab entries (rb-model-* to f90-row-alice-continuity, materials, ranked, crews, adjacency, cost). F90Window.jsx is outside both claims; whoever holds it applies:
1. `export default function F90Window({ api })` becomes `({ api, props })`.
2. After `const toggle = ...`:
```jsx
  // deep link: openFeature('F90', { row, token }) shows all rows, opens the row and scrolls to it
  React.useEffect(() => {
    const id = props && props.row; if (!id) return;
    setFilter('all'); setOpenIds(o => (o.includes(id) ? o : [...o, id]));
    requestAnimationFrame(() => { const el = document.querySelector('[data-testid="f90-row-' + id + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.querySelector('button')?.focus(); } });
  }, [props && props.row, props && props.token]);
```
Caller: `openFeature('F90', { row: 'alice-continuity', token: Date.now() })`. setFilter('all') does not write prefs. Test: ws UI smoke opens F90 with { row: 'alice-cost' } while the filter is 'missing' and checks f90-detail-alice-cost is visible.

## Next step

Parked. To resume the Model tab: in a worktree, check out park/model-tab, merge origin/main (expect small conflicts in CHANGELOG.md, whatsNew.js, w2.js, package.json, test.yml, test-ws-w2.mjs group counts), re-run test:ribbon-model and test:model-ui (UI_URL=http://localhost:33033; the test answers /api/auth/me with 404 so the app opens without sign-in), then the full gate (npm test + npm run build), then commit to main and push with the owner's go. Known: the F185 deep-link token is taken when the ribbon draws (shortcut comment in ribbon.js). After the Model tab: S3 to boards IS01, IS03 to IS08 and IS20 (tests first). Open owner questions: Q3, Q5, Q12, and whether S7 is a stage.
