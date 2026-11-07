# Handoff: P6 Activity Details bottom panel (live state)

Roadmap: [../roadmap/p6-bottom-panel.md](../roadmap/p6-bottom-panel.md). PRD: [../requirements/p6-bottom-panel.prd.md](../requirements/p6-bottom-panel.prd.md). Canvas: [../design/p6bp-canvas/](../design/p6bp-canvas/).
P6 evidence (read-only, outside the repo): PrimaveraP6 workspace `docs/p6-bottom-panel/` (live notes, static evidence, checklist, gap audit, 26 shots, column catalogue when it arrives).
Driver: solvarium-manager under the owner mandate until 2026-11-07 06:20 +08:00; ledger `.checkpoints/manager.md`.

| Step | State | Evidence |
|---|---|---|
| PRD | done 2026-11-07 | 115 rows (P0 45, P1 49, P2 21). Start: done 2, partial 50, missing 63. End of run: done 110, partial 3 (008, 010, 152), missing 2 (162, 172) |
| Roadmap and handoff | done 2026-11-07 | this file and the roadmap |
| Canvas | done 2026-11-07, waits owner review | 5291f187a; https://claude.ai/artifact/QdzZ7F6qpcVhcFP8N7t67r (private); boards PB01-PB21 Before (real captures of main 29cc0c9b3) / After / states + P6 reference strip; 102 PRD rows on boards, P6BP-150..173 (layouts, W7) out; lint 21/21 |
| W1 Frame | done 2026-11-07 on local main | merge 860097686 (259a71254 + fix 3e5b2e267). Manager gate: test:p6bp 64, test:ws-w2 362, test:pl5-inspect 55, test:dead, test:jsx-literals, test:ci-suites, test:whatsnew, test:engine (43, 227), build, test:singlefile-size green. Browser suites not run. Note: dock keeps its old internal ids (pred, succ, assign, resources = histogram) and maps P6 ids onto them, so saved layouts and test:ws-w2 hold |
| W2 General and Status | done 2026-11-07 on local main | merge 64814ea36 (718a8b2ee, 59562e1ef, 657f90411, 67234adb3). Manager gate: test:p6bp-2, test:p6bp, test:ws-w2, test:pl5-inspect, test:dead, test:jsx-literals, test:ci-suites, test:whatsnew, test:xer 158, test:xer-export, test:projects, test:progress, test:p6-wiring, test:engine (43, 227), build, singlefile-size green. Engine untouched (D6). Browser suites not run |
| W3 Grids | done 2026-11-07 on local main | merge 59d1b75d1 (8581cc9af, 27cba54ff, cff1b0ed4, ea974e558, review fixes c36332da8: deriveDemand moved to io/assignments.js, ROLE rows written on export, right-click column menu opens the grid catalogue). Manager gate: test:p6bp-3, -2, p6bp, ws-w2, pl5-inspect, dead, jsx-literals, ci-suites, whatsnew, xer 158, xer-export, parity-robust 57, projects, progress, p6-wiring, engine (43, 227), build, singlefile-size green. Browser suites not run |
| W4 Codes, Notebook, Steps, UDF, Summary | done 2026-11-07 on local main | merge 36d45b60e (126dba146, 268a9e246, manager merge of main 7ae113e09, fix 928f63e94 memo import moved to io/p6Memo.js). Manager gate: test:p6bp-4 37, -3, -2, p6bp, ws-w2, pl5-inspect, dead, jsx-literals, ci-suites, whatsnew, xer 158, xer-export, parity-robust 57, projects, p6-wiring, engine (43, 227), build, singlefile-size green. Browser suites not run |
| W5 Discussion, Feedback, Expenses, Risks, WPs & Docs | done 2026-11-07 on local main | merge e5d32a879 (99bdc1ed1, a4d2d67c2, manager merge of main fff99586a). Plain tables, not the W3 Grid (follow-up). Manager gate: test:p6bp-5, -4, -3, -2, p6bp, ws-w2, pl5-inspect, dead, jsx-literals, ci-suites, whatsnew, xer 158, xer-export, parity-robust 57, projects, p6-wiring, engine (43, 227), build, singlefile-size green. Browser suites not run |
| W6 Status bar and P6 XML | done 2026-11-07 on local main | merge 1ecbdb9bb (4121e04e6, manager merge of main 9bfdafb4a). Manager gate: test:p6bp-6 39, -5, -4, -3, -2, p6bp, ws-w1 262, ws-w2 362, dead, jsx-literals, ci-suites, whatsnew, xer 158, xer-export, parity-robust 57, projects, p6-wiring, engine (43, 227), build, singlefile-size green. Browser suites not run |
| Browser QA | done 2026-11-07 on local main | merge c742e7f86 (ca191ebe4): app/scripts/test-p6bp-ui.mjs passes all 16 tabs on a dev server; fix: layout bottom tab now shows (Classic Schedule opens on General). Found: WBS band click leaves General enabled (P6BP-008 back to partial); test-ws-w2-ui fails 4 header checks, not compared with base 1e5d62137 yet. test:p6bp-ui is not an npm script yet (needs NOT_IN_CI entry) |
| W7 Layouts | done 2026-11-07 on local main (two rows open) | merge bb3f2bf36 (f9cbd224d, manager merge 86fd0e871, whatsNew bracket fix 4c2cd163a). P6BP-162 (remaining-labor date grid) and P6BP-172 (18 px rows) not done. Manager gate: test:p6bp-7, -6..-2, p6bp, gantt-views 142, shell, timeline, ws-w1, ws-w2, pl5-gantt, pl5-inspect, dead, jsx-literals, ci-suites, whatsnew, xer, xer-export, projects, p6-wiring, engine (43, 227), build, singlefile-size green |
| W8 Two panels | done 2026-11-07, pushed | merge 53bd29de6 (f54318899): old Bottom panel byte-identical to 1e5d62137 in `shell/ClassicBody.jsx`, Activity Details default, `PanelSwitch.jsx`, per-project memory `bottom.panelBy`, ALIAS removed. Manager gate: test:p6bp-dock2 30, p6bp 62, p6bp-2..7, plf, ws-w1 262, ws-w2 362, pl5-inspect, shell, gantt-views, dead, jsx-literals, ci-suites, whatsnew, engine (43, 227), build, singlefile-size green. Browser: test-p6bp-ui 24/0 |
| W9 .plf reader / writer | done 2026-11-07, pushed | merge 22c2a68c9 (72ccd23d9, b48592587): `app/src/io/plf.js`, `test:plf` golden round trip 62/62 when AIRL_PLF_DIR is present, synthetic cases in CI |
| W10 .plf import + apply | done 2026-11-07, pushed | merge 3239c3582 (9de32c60e): `app/src/io/plfLayout.js`, Import P6 layout (.plf) in the layout menu (5 MB cap, error shown). Corpus import 31/31; presets now equal the corpus (Schedule % width 110 to 90, Gantt widths 73/63/60/200, Gantt bands pastel, group show-name). 22407 keys unmapped but kept. P6BP-303 partial. Gate green incl. test:p6bp-10 30, engine (43, 227), build, size |
| W13a prompts and roles | done 2026-11-07, pushed | merge a2ab82cd4 (97baf26cb): `p6bp/Confirm.jsx`, `prompts.js`, `RoleAssign.jsx`; gate green incl. test:p6bp-13a |
| W13b live session 2 tabs | done 2026-11-07, pushed | merge c403d29e4 (5e44bec37): `p6bp/w13b.js`, `AssignColumns.jsx`; rich text rendered as React elements (no innerHTML), links http/https only. Manager resolved the overlap with W13a in five tab files and registered test:p6bp-13b (66). Gate green incl. xer 158, engine (43, 227), build, size |
| W12 .plf coverage | done 2026-11-07, pushed | 97b68b6c3: `docs/reference/plf-coverage.md` generated by `app/scripts/plf-coverage.mjs` (454 mapped, 668 kept, 1,620 not supported of 2,742); `test:plf-coverage`. Regenerate after W11 |
| W11 .plf export + menu | done 2026-11-07, pushed | merge aad448728 (a72406561): `plfFromLayout` writes back only changed keys (round trip 39/39), Open / Import / Export / Save Layout As with the save prompt; UDF, Summary and grid columns from the layout now apply (P6BP-303). Gate green incl. test:p6bp-11 36, engine (43, 227), build, size. Owner: open one export in P6 (P6BP-304 acceptance) |
| fix1 P6BP-008 + ws-w2-ui script | done 2026-11-07, pushed | 85582ab8b (db32194d4 + manager 800-line cap fix): a WBS band click clears the activity selection so Activity Details locks; test-ws-w2-ui switches to Bottom panel and expects 14 header groups (deliberate: Home, PlanLab, New, Add-ins, Community, Model). Browser: test-ws-w2-ui 223/0, test-p6bp-ui 24/0 |
| fix2 P6BP-010 + 152 | in progress | worktree p6bp-w3, brief `.checkpoints/briefs/p6bp-fix2.md` |

## Decisions taken for the owner

D1 to D8 in the PRD ("Decided for owner"). Each lists how to undo it.

## Open questions

See the roadmap. Who answers: the owner. Added from the canvas:

- Two tabs named Resources: the P6 assignments tab and the project histogram tab. W1 keeps the histogram under an internal id `histogram` with an alias; its caption needs a name (proposed: "Resource histogram").
- No P6 shot of the Summary tab exists (the file named bottom-summary.png shows WPs & Docs); board PB17 is drawn from the live notes.
- P6 reference shots are published only on the private canvas, not committed (gitignored `project/ref/`).

## Known failures

- `node scripts/test-ws-w2-ui.mjs` (browser) on 53bd29de6: 85 pass, then a crash: its Ctrl+J step expects the old Calculation report, but the default panel is now Activity Details (owner rule D9); the script must switch to Bottom panel first. The header group-count check still fails (14 groups, script wants 10). Earlier: 4 header checks failed on c742e7f86. Not yet run on the base 1e5d62137, so it is not known whether P6BP W1 (header strip in BottomPanel / BottomBody) caused them. Older notes say 3 checks of that suite already failed on main.
- P6BP-008: clicking a WBS band leaves the General tab editable (should be greyed). P6BP-010 inner splitters and P6BP-152 band totals not verified. P6BP-162, P6BP-172 not built.
- W5 tabs use plain tables, not the W3 Grid (no column chooser on Expenses / Risks / WPs & Docs beyond what W5 built).
- The accounts proxy logs a 502 on a dev server without the :33034 server (environment, not P6BP).

## Next step

1. Gate and merge W13a, W13b, W10 as they report; push origin main after each gate (owner push rule).
2. W11 .plf export + layout menu (P6BP-304, 305), then W12 coverage (P6BP-307).
3. Update `test-ws-w2-ui.mjs` to switch to Bottom panel before its Ctrl+J report check; settle the header group count (14 vs 10).
4. Fix P6BP-008 (WBS band selection must lock General / Status).
5. Owner: review canvas https://claude.ai/artifact/QdzZ7F6qpcVhcFP8N7t67r and decisions D1-D9.
