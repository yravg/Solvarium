# Desktop menu toolbars

## Continue prompt

> In Solvarium on branch `yravg/menu-toolbar-canvas`, read this handoff and open both HTML boards in `docs/design/menu-toolbar-canvas/`. Ask the owner to select A, B, or “still not good, I will comment”. After selection, build the chosen behavior in the New UI desktop Solvarium path only. Reuse the existing Option E command actions, menus, keyboard hints, customization, and header fold action. Verify both restore routes, all ten menus, F-number reachability, working Gantt rows and bars, pin migration, held modes, and the three desktop widths in Aside. Keep workspace center-strip feedback in item 335 separately reviewable.

| Status | Scope | Evidence |
| --- | --- | --- |
| Done | Restore the owner's title bar | Used Search menus & F# → title bar → Hide or show the title bar in the existing Aside desk tab. Verified the top row visually. New UI, Solvarium mode, the Reports route and its pending edits were still present. No live reload. Screenshot evidence remains outside the repo. |
| Done | Capture and explain the baseline | Source baseline `c6352b705`. `Header.tsx` selects `OptionENavBar.tsx` for the New UI navigation path when there is no separate mode menubar. It builds ten dropdowns from `optionEModel.ts` and renders one toolbar from the fixed group model. Title-bar recovery already exists as the palette's `fold-header` command. |
| Done | Compare proposed toolbar layouts | [A · Split menus](../design/menu-toolbar-canvas/A-split-menus.dc.html) and [B · Menus that switch the toolbar](../design/menu-toolbar-canvas/B-linked-menus.dc.html). Independent HTML attachments with Before, After and both interface states at 2040 × 1000, 1440 × 900 and 1024 × 768. |
| Done | Verify the interactive boards | 60 menu-to-toolbar transitions in Aside across the two boards and three widths. The same run checked menu accelerator and arrow navigation, Escape, F9, submenu access, a 212-F/U command inventory, two title-bar restore routes, hide and pin persistence after reload, Old/New captures, zero external requests and zero page errors. Anatomy lint passed 2/2 with 12 states. Tastemaker scan scored 99/A with zero errors or warnings. Contrast checks returned 5.59:1 for teal on white, 5.66:1 for muted text on the panel and 8.98:1 for review markers. |
| Done | Verify baseline source contracts | Node 24 passed `test-nav-option-e.mjs` (31 assertions and 212/212 screens reachable), `test-nav-mode.mjs` (61), `test-mode-tab.mjs` (50), and `test-ribbon-model.mjs`. The temporary test dependency link to the installed desk package tree was removed. |
| Open | Choose a layout | Recommend **A** for switching toolbars in one click with the Gantt in view. **B** keeps the familiar menu-label click that opens the dropdown and also selects the toolbar. |
| Open | Build and verify the selected app behavior | The boards use captured workspace pixels and responsive desktop controls. Commands preview the action and F-number. App dispatch, user preference migration, gated mode switching, browser reload of app state and actual project writes remain build-stage checks. Mobile is deferred by the owner. |

## Interaction contract

- All ten menu sets are present in their existing order. Existing separators, submenus, disabled states, keyboard hints and F/U numbers come from the disposable app capture. The prototypes also show a direct title-bar command in View, a state-aware palette result and a dedicated restore button beside search whenever the title bar is folded.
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
