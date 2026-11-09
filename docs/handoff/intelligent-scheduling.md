# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | done, on origin/main e973d982e (roadmap reuse split fc940c310; clean gate 275/275 + build) | app/src/analysis/gen/generate.js + units.js, test:gen (PRD acceptance 1-4, 8, duplicates, cycles, 5,000 leaves in 215 ms) |
| S2 BoQ scope and zone sets | done, stopped for review | logic d7294df05 (gen/boq.js, test:gen S2), board 0c9a93f6f (docs/design/is-canvas, https://claude.ai/artifact/Y5KMJDHjCc7iRV22QBVKZK), window F186 1fc464b3f (test-f186-ui light + dark, 1024 px) |
| Full-scope research and canvas (owner, 4 Nov) | done, waiting for the owner's go | coverage matrix docs/requirements/intelligent-scheduling.coverage.md: 170 rows (37 built, 78 partial, 55 missing) + 12 questions; canvas version 2 (same link), 20 boards, lint 20/20, rendered |
| Model tab, canvas (owner change, 4 Nov: replaces the Schedule-tab Intelligent group; first drawn as "Generate") | done, waiting for the owner's go | boards IS21 (tab Before/After) and IS22-IS28 (one per step), canvas version 6 (same link), lint 28/28; entry list in docs/design/is-canvas/gtab.mjs (IS + ALICE, ALICE list from the ALICE session); published copy carries stacked snapshots (today's build in, webinar frames pending: they need the browser pane visible). Schedule-tab group code held locally, not shipped |
| Model tab, build (owner go 4 Nov: "Yes, build it", frames first; parked, then resumed: "proceed with built") | done | canvas v12 with all webinar frames (same link); app: logic/ribbon.js MODEL / MODEL_TOOLS / MODEL_BARS, shell/Ribbon.jsx Flow template (Assure + Model), ModelSubs strip, F90Window props.row deep link; suites test:ribbon-model (pure, CI) and test:model-ui (browser, light + dark, NOT_IN_CI) green |
| S3 wizard window | done, partial on IS01 and IS20 (is-wizard, 2026-11-09) | window F194 Schedule generator (tabs Generate from template, Methodology, Zone sets, Scope sets, Generator options) over gen/methodology.js, scopeSets.js, template.js, skedy.js; generate.js gains zone items by chainage range and by scope set, location pins, name joiner, dropLinks, counts (tasks incl. summaries, relinks, duplicates, max level); test:gen S3 block (test-gen-s3.mjs), test:f194-ui light + dark (road demo BoQ: 29 tasks, 37 relations, 1 relink, Generate writes 24 through api.commit); Model views scopesets, zoneeditor, method, template, preview, options open F194. Built: IS03 (tables), IS04 (tables), IS05, IS06 (in F194, not an F19 tab), IS07, IS08. Partial: IS01 (genCounts / genColours logic only; the Gantt toolbar, colour and status bar live in files outside this module), IS20 (list / preview / explain tools; explain is in the preview; not registered with the chat agent, whose pipeline needs normalizeArgs + resolveEditIntent work in src/agent) |
| S4 regeneration | done (is-wizard, 2026-11-09) | gen/regen.js regenerate() + diffRows(); F194 Regenerate tab (counts, filter, what / why per task, Remove-unstarted tick, Export diff xlsx, Accept through api.commit); toDayProject keeps gen.name / gen.dur so hand edits are told apart. test:gen S4 block (acceptance 5: 10 rows removed = 9 removed + 1 started kept and flagged; crane and its SS link kept; hand duration kept; qty and duration follow; % DUR lag 14.88 h -> 21.6 h; relinks; tick off keeps all 10), test:f194-ui Regenerate (1 removed, 1 changed, Accept writes 23). Board IS09 built. Rule: a flagged (removed, started) task keeps its incoming links; generated links out of it are not regenerated |
| S5 views and export codes | done, partial on IS11 / IS12 / IS14 / IS19 extras (is-wizard, 2026-11-09) | window F195 Generated views (tabs Line of balance, Look-ahead, Task fields, Export codes and BI) over gen/views.js (lobByZone, lookahead + lookaheadRows, bulkSet on userFields.js, withGenCodes for io/xerUdf.js, biTables). test:gen S5 block (CPM dates hand-computed on Mon-Fri; overlap pro-rating 40 / 60 of 100; month split 3 / 2 working days; acceptance 6: XER round trip keeps 4 activities, 4 links, ZONE / METH codes and GENKEY), test-f194-ui F195 part (5 LoB lines, look-ahead groups, Subcontractor on 5 selected tasks, codes on 24 tasks). Model views lob, lookahead, udf, bi open F195. Not built (Q7 own view chosen): LoB as an F72 mode with drag and balance lines; look-ahead groups saved as filters; bulk set inside F49; the mapping inside the Export to P6 dialog |
| S6 IFC and period map | done, partial on IS18 extras (is-wizard, 2026-11-09) | gen/period.js: ifcClasses + scopeFromIfc (ALICE ifcModel.ifcElements: qty = box Volume, Level by base height, one Level zone set), periods, periodMap (status at each period end, baseline late cells), taskReport (cost, labour unit-days, qty per period). F186 opens an .ifc model (class -> cost item code; clear a code to leave a class out); window F196 Period map (zone set rows, week / month, Play 600 ms, arrow keys, calculation-baseline compare, task report for the selection). test:gen S6 block (synthetic IFC: 4 items, 0.75 / 18 m3, levels L1-L3; road period map hand-computed; late cell; report W1 1,000 / 10 / 100), test-f194-ui F196 + IFC part. Model views ifcscope (F186) and periodmap (F196). Not built: task report on the Gantt context menu; compare against the F23 designated baseline. Assumed: IFC length unit metres; no real IFC file used (synthetic STEP text only) |
| S7: cost versions, activities, range levelling, library, scope update | done, partial on placement (is-wizard, 2026-11-09) | window F197 Generator data (tabs Task scope and activities, Level a range, Library, Update scope, Cost versions) over gen/taskActs.js (daily output Max / Sum / Off, time-based cost, rowsBehind via gen.rows), levelRange.js (range, resource limits, task subset, delay until a unit frees or stretch keeping work, engine re-solve each step), library.js (package export / check / plan / import; matchScope / updateScope), costVersions.js (versions, bind, compare, snapshot). test:gen S7 block (board numbers: 3.5 / 4.2 / 2 d, Max 4.2 -> 5 d, Sum 9.7 -> 10 d, pump 5 x 1,000; levelling hand cases incl. stretch 2x2 -> 1x4; Keep both renames and re-points the template; scope 2 matched / 1 new / 1 missing; versions 6,500 vs 7,000, +500), test-f194-ui F197 part (task 3.6 -> 4 d, 4 delayed by one paver, Keep both, scope 23 / 5 / 0 / 1, version + snapshot + bind). Boards IS10, IS13, IS15, IS16, IS17 built as tabs of F197, not inside F01 / F18 / F05 / F186 (owner files of other clusters). Not built: BI tables are in S5 (F195); level-range histogram (peaks only) |

## Open questions

The twelve owner questions are in the roadmap. Owner 2026-11-09 "approve all": each question takes the PRD proposal or the assumption already written next to it in the roadmap (BoQ first, IFC in S6; chainage and named sections both; regeneration never deletes started activities; whole days).

## Owner decisions applied (2026-11-09 "approve all": PRD proposal or the written assumption)

- Q1 BoQ first, IFC in S6. Q2 road zones: both chainage ranges (zone item range, from <= v < to, "0+180" = 180) and named sections (tag values).
- Q6 regeneration never deletes started activities. Q9 relink across any number of gaps, constructive offset = position in the zone set + k, % DUR lag recomputed on regeneration. Q11 whole days are a hard limit on the day engines.
- S3 write path: Generate commits the generated activities into the open schedule with api.commit (one undo step, one full CPM, the same path the importers' Apply uses); manual tasks stay; a schedule generated already goes to Regenerate (S4). "Save version" stays the user's step.
- S3 location check: a scope item in two zones of a set is pinned to the first (scope item .zone[set]); a chainage range is not split by length (open).
- Q3 cost versions: a cost version (priced scope of one BoQ revision) stands behind the generated task costs; a schedule binds one (project.gen.costVersion).
- Q5 libraries live on the project (ext.F194) and travel as a JSON package file (F197 Library); no shared server store.
- Q7 line of balance: its own tab (F195), not an F72 mode. Q4: the daily output of S7 is the generator's own (qty / output / crew); Spider volume durations are untouched.
- Q8 look-ahead scripts (SolvaMods API) and Q12 (ALICE recipe as a methodology item): not built; nothing depends on them.
- S7 range levelling: "frozen" = never picked by the leveller; their dates still follow the logic of a moved task. A stretch that would need fewer than 1 unit delays instead.
- S3 options live on the F194 Generator options tab (default hours, hours per day, name joiner, colour by); lag calendar and constraint priority are not offered: the day engines have one lag rule.

## Known failures

None in the suites. Open, not failures:
- What's new SOLIS-RB (Schedule-tab group) was recorded by claude-dashboard in 1a593896b before the owner replaced that request; the holder was asked to pull it.
- What's new entry SOLIS-S2 and the docs/registry/features.json record for F186 are not written: both files are on claude-dashboard's claim; the entry text was sent to the holder.
- The workspace harness does not apply the app theme; dark was checked by injecting a11y.themeCss('dark').
- Not yet generated (warned): links between level-1 groups, zone links that are not copy-to-children; Spider minutes output (units.toMinutes exists, no writer).

## Model tab build notes (from the ALICE session, 4 Nov; applied in the Model tab build)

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

## Next step (2026-11-09, is-wizard)

S3-S7 built on wave/is-wizard (F194-F197). Open for the lead / owner: the npm script test:f194-ui and its NOT_IN_CI line (scripts/ci-suites.mjs is claimed by cs-settings); What's new entries per stage; IS01 Gantt wiring (colour by methodology / zone, generator counts in the status bar: template.genColours / genCounts are ready); IS20 chat-agent registration of gen/skedy.js; placing the S5 / S7 tabs inside F72, F49, F01, F18, F05 if the owner wants them there.

Earlier next step: Model tab shipped (see status table). Next: build S3 to boards IS01, IS03 to IS08 and IS20 (tests first); each built screen flips its Model view from greyed to its window (logic/ribbon.js MODEL stage column) and its matrix status. Open owner questions: Q3 (cost versions behind BAC), Q5 (where libraries live), Q12 (ALICE recipe as a methodology item), and whether S7 is a stage. Deep links take their token at click time (act.fresh in shell/barActions.js), so a second click re-selects the F185 / F12 tab or the F90 row; F12 now follows props.tab on an open window. test:model-ui sets the app theme (airl.ws.F56.theme) for the dark run and checks the html filter.
