# Desktop menu toolbars

## Continue prompt

> In Solvarium on branch `yravg/menu-toolbar-canvas`, read this handoff and PR #306. The owner selected Option A for desktop on 30 December. Review the isolated clean and private-overlay evidence below, then follow the repo release policy. Verify the desktop split controls, title recovery, toolbar preferences and the Classic/SDPM return path in Aside. Review item 335 through PR #307 for the center strip decision.

| Status | Scope | Evidence |
| --- | --- | --- |
| Done | Restore the owner's title bar | Used Search menus & F# → title bar → Hide or show the title bar in the existing Aside desk tab. Verified the top row visually. New UI, Solvarium mode, the Reports route and its pending edits were still present. No live reload. Screenshot evidence remains outside the repo. |
| Done | Capture and explain the baseline | Source baseline `c6352b705`. `Header.tsx` selects `OptionENavBar.tsx` for the New UI navigation path when there is no separate mode menubar. It builds ten dropdowns from `optionEModel.ts` and renders one toolbar from the fixed group model. Title-bar recovery already exists as the palette's `fold-header` command. |
| Done | Compare proposed toolbar layouts | [A · Split menus](../design/menu-toolbar-canvas/A-split-menus.dc.html) and [B · Menus that switch the toolbar](../design/menu-toolbar-canvas/B-linked-menus.dc.html). Independent HTML attachments with Before, After and both interface states at 2040 × 1000, 1440 × 900 and 1024 × 768. |
| Done | Verify the interactive boards | 60 menu-to-toolbar transitions in Aside across the two boards and three widths. The same run checked menu accelerator and arrow navigation, Escape, F9, submenu access, a 212-F/U command inventory, two title-bar restore routes, hide and pin persistence after reload, Old/New captures, zero external requests and zero page errors. Anatomy lint passed 2/2 with 12 states. Tastemaker scan scored 99/A with zero errors or warnings. Contrast checks returned 5.59:1 for teal on white, 5.66:1 for muted text on the panel and 8.98:1 for review markers. |
| Done | Verify baseline source contracts | Node 24 passed `test-nav-option-e.mjs` (31 assertions and 212/212 screens reachable), `test-nav-mode.mjs` (61), `test-mode-tab.mjs` (50), and `test-ribbon-model.mjs`. The temporary test dependency link to the installed desk package tree was removed. |
| Done | Choose a layout | The owner selected **A · Split menus**, desktop only. |
| Done | Implement Option A | Desktop begins at the existing 1024 px desktop breakpoint. Selecting a label switches its toolbar. The adjacent arrow opens the full menu. View and the menubar offer title-bar recovery. Hidden legacy commands retain their preference by action identity, menu overrides persist across reload, and pins are shared. |
| Done | Verify the implementation | Aside exercised all ten menus, desktop widths 2040, 1440 and 1024, live Gantt rows and bars, title recovery via button and palette, customization reload, and Classic/SDPM round-trips. A 390 px check covered preservation of the existing phone drawer. Rules, typecheck, CPM properties, engine tests, 34 navigation assertions and the full Aside UI properties gate passed at implementation commit `1f2465fcc`. Run UI properties against Vite dev so the test entry can access its development-only workspace hook. Vite built with chunk-size and mixed-import warnings. |
| Open | Release and center strip | PR #306 carries Option A. No deployment was requested. The separate center strip review PR #307 explains Main view, open center dock screens, existing navigation routes and both proposed replacements. |

## Interaction contract

- All ten menu sets are present in their existing order. Existing separators, submenus, disabled states, keyboard hints and F/U numbers come from the app menu model. View and the dedicated button restore the folded title bar. The palette retains its existing Hide or show the title bar command.
- Schedule is the initial toolbar. A uses a label and a separate dropdown arrow. B uses one button per menu. Its dropdown opens below the toolbar so both are visible, and closing the dropdown keeps the new toolbar. Left and Right step through menus and Up and Down move through their commands.
- Keep the existing `runOptionEAction` dispatcher and command-palette routes. For customization, reuse the current `solv.navOptionE.tb.v1` hidden and pinned lists as migration inputs. Map hidden default buttons to stable action identities across menus and preserve shared pins across menus. Per-menu visibility is a separate setting. Retain the current Recent Exports popover and count.
- Gate the selected behavior to the exact Full desktop New UI + Solvarium mode case. Verify Old UI, Classic and SDPM against the baseline. Keep the existing workflow strip placement and live calculation/status data. Verify windows via real F-number opening, favourite and dock actions, and reload restoration.
- Item 335 covers center tabs. Its design remains independently reviewable. The workspace and center strip in these boards are captured baseline surfaces.

## Replay

Use a local built app directory with the Riverside Depot demo, its Playwright installation, the Aside executable and the built Inter font. The capture script uses a disposable browser context and a loopback static server. Its allowlist permits only static same-origin GET requests. The boards open as local files and run offline. The six baseline images are embedded in each HTML output, and the captured menus are embedded as JSON.

```sh
canvas=docs/design/menu-toolbar-canvas
node "$canvas/capture.mjs" "$solv_dist" "$playwright_index" "$aside_executable" "$capture_dir"
node "$canvas/build.mjs" "$capture_dir" "$inter_woff2"
node "$canvas/verify.mjs" "$playwright_index" "$aside_executable" "$evidence_dir"
node tools/coord.mjs status
```

`solv_dist` is the local app's `dist`. `playwright_index` is `app/node_modules/playwright/index.mjs`. `inter_woff2` is `dist/assets/inter-latin-wght-*.woff2` resolved to one file. `capture_dir` and `evidence_dir` are fresh temporary directories. The board source can be rebuilt from the capture. The final HTML files are the review attachments. No external design service is needed for this review.

## Dispatch verification

The application implementation is `1f2465fcc`. The follow-up adds regression coverage for unchanged active-view URLs on all ten menu labels and arrows, the 2040 × 1000 pass, Classic and SDPM round-trips, and real phone Gantt bars and F209 activation. The desktop tests also check real F209, F218 and F85 windows, Recent Exports, both title restore routes and per-menu preference reload.

The private-overlay replay uses a standalone archive of the same source. Copy the installed overlay to a scratch directory and run `git apply --check` before applying it there. Copy the matching generated WASM package, build locally and serve the archive's build in a separate loopback preview. Compare the HTTP index to that preview's `dist/index.html` before testing. Do not copy credentials, account storage or the private overlay into git.

With Node 24 and the generated WASM package available, start a local Vite dev server for the clean replay. From `app/`, set `SOLV_URL` to the clean or isolated overlay origin with a trailing slash and set `SOLV_ASIDE_EXECUTABLE` to the Aside executable. Run the same test twice. The second invocation enables the wide desktop pass. Both include the 390 × 844 phone checks.

```sh
node scripts/test-nav-option-e-ui.mjs
SOLV_OPTION_E_WIDE=1 node scripts/test-nav-option-e-ui.mjs
```

To capture local evidence, set `SOLV_OPTION_E_EVIDENCE` to an existing scratch directory. The full UI property gate uses the clean Vite development origin as `UI_URL` and the Aside executable as `ASIDE_EXECUTABLE`.

The clean and private-overlay matrices passed at 2040 × 1000, 1440 × 900 and 390 × 844. Both desktop runs had zero document overflow and passed all ten menu transitions. The mobile evidence uses a settled screenshot with animations finished. An earlier screenshot caught F209 opening over the Gantt. In the settled replay the two panels were readable and the screenshots from the clean and overlay builds were byte-identical. The existing Start here bubble was still visible. Desktop Option A adds no phone controls.

Node 24 rules, typecheck, CPM properties, engine, navigation (34/61/50 assertions) and the full Aside UI property gate passed. The private-overlay production build completed with Vite warnings. The source copy and evidence are outside git at `~/.local/share/solvarium/pr306-aside.cGbTsS/`. The private patch was byte-identical to the installed input after the replay. The center strip and report work remain in their own lanes.
