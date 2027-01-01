# Toolbar placement and SDPM coexistence

Read [the private desk regression handoff](pr308-private-desk.md) for the follow-up repair and non-browser replay.

## 31 December follow-up: pinned Toolbar group removed, + shortcut button added

Owner feedback on the live 1764 × 1000 desk (`.oe-tbar-grp:nth-of-type(3)`, the "Toolbar" pins group) asked to remove that group from every split-menu toolbar and to add a `+` button for adding the shortcuts the user wants. Combined New UI band (Solvarium mode and the SDPM split opt-in) now renders the contextual groups only: the shared `toolbar` group is no longer appended to any menu, and the contextual buttons, the user's shortcuts, `Customize…` and the `+` button share the last group. `+` opens `OptionEShortcutPop` anchored under the band: search any F-number screen, tick it to pin its 24 px icon button next to `Customize…`, untick to remove it. Shortcuts live per menu in `OptionECustomPrefs.menuShortcuts` (localStorage `solv.navOptionE.tb.v1`), so the Project toolbar and the Schedule toolbar keep separate lists. The Customize modal's second list edits the same per-menu shortcuts in combined mode ("Shortcuts on the <menu> toolbar") and keeps editing `pinnedFids` for the legacy labelled toolbar. The unused `pinnedFids` saved on the desk no longer renders in the combined band. `test-nav-option-e.mjs` covers `toggleMenuShortcut`, empty-list cleanup, persistence and `menuShortcutButtons`; `test-nav-option-e-ui.mjs` asserts the missing Toolbar group, the in-group `+` target, the per-menu shortcut flow through the modal and the `+` picker, and one-shortcut persistence across reload at 1440 × 900 and 2040 × 1000.

## Continue prompt

> In Solvarium on `yravg/menu-toolbar-placement-review`, read this handoff and open the Riverside demo in an isolated Aside session. Select New UI and Solvarium, then verify the single split menu row and the shared contextual/full ribbon band. Run the focused replay below on the candidate and the isolated desk overlay. Item 338 and the center and report lanes retain their separate decisions.

## Owner-approved application layout

PR #308 supersedes the stacked review previews below. The desktop New UI title row precedes one File–Help split menubar, with the workspace utilities next to Search. One ribbon band follows, with compact PR #306 contextual groups on the left and a matching full ribbon beside them. Each label selects both command sets without navigating the active workspace. File uses the legacy Plan file cluster, Edit uses the shared editing cluster, View uses layout and display, and Project uses Plan screens and project commands. Resources uses the existing resource menu registry, with Schedule, Analysis, Reports, Tools and Help drawing from the existing Schedule, Analyse, Report, Assist and Learn groups. The split buttons, per-menu customization, keyboard access and title recovery reuse the PR #306 dispatch path.

SDPM uses the existing toolbar by default. The split menu toggle persists only the SDPM choice in `solv.sdpmToolbar.v1`. Classic and Old UI use their existing navigation. 390 px retains the existing phone drawer and command paths. The workflow stages row remains mounted subject to its original visibility rules. The PR contains no changes in the center strip (335), report track (332), or workflow visibility (338).

Aside evidence is in `~/.local/share/solvarium/toolbar-owner-layout/`. Open `schedule-2040.png`, `project-2040.png` and `resources-2040.png` for full-size states, and `all-ten-strips-2040.png` for the actual captures of all ten active menus. The width comparison is in `width-comparison.log`. Project was 275 → 210 px and Resources was 313 → 211 px. The focused suite compares all ten separate full command inventories and invokes one representative full-ribbon action from each menu. The focused route passed on the clean candidate at 2040 × 1000 and on the isolated desk overlay at 1440 × 900, including 1024 px transitions and the 390 × 844 drawer. Private markup and overlay data stay outside git.

Owner decision e3504 approves the bottom-caption variant and push to PR #308. The implementation aligns the icon rows and captions, uses the 24 px field token for targets, integrates Customize with the last visible command group, and keeps pinned commands accessible. Recent Exports anchors below the shared ribbon band and Escape closes it before global window shortcuts. Ribbon peek dismissal listens for activation of a real command button and still leaves peek open for submenus.

The applied variant's before/after evidence, measurements, and scans are in `~/.local/share/solvarium/toolbar-owner-layout/approved-b/`. Project is 210 → 177 px, Resources is 211 → 178 px, and Schedule is 144 → 129 px. The compact caption contrast is 6.01:1. The same four source files scored 90 (A) with one error and 12 warnings before, and 92 (A) with zero errors and 12 warnings after. U02 was the ribbon container click handler. Remaining warnings are existing overlay stacking and viewport-height rules (E06/U06) and existing ribbon render-clock and inline-style patterns (E10/E09). They are outside the approved compact layout. The earlier TasteStack decision evidence remains under `~/.local/share/solvarium/toolbar-owner-layout/taste/`.

The approved source passed the focused Aside suite on the clean 2040 px build and the isolated private-overlay 1440 px build. Both runs check the 1024 px transitions, 390 px drawer, ten full ribbon inventories and representative commands, keyboard, title recovery, menu customization and persistence, SDPM opt-in and Classic/Old UI. They also check submenu and command behavior during ribbon peek, Recent Exports clearance, integrated Customize, aligned captions and minimum targets. The evidence uses Riverside demo data; logged-in private project behavior, full locale/theme coverage and physical touch hardware were outside this verification.

The broader Aside property gate passed with the shared Vite property fixture. Its first run on ordinary Vite flagged the development HMR WebSocket during a randomized reload. The original trace and successful fixture log are retained beside the focused evidence.

```sh
SOLV_URL="$loopback_origin/" SOLV_ASIDE_EXECUTABLE="$aside_executable" node app/scripts/test-nav-option-e-ui.mjs
SOLV_URL="$loopback_origin/" SOLV_ASIDE_EXECUTABLE="$aside_executable" SOLV_OPTION_E_WIDE=1 node app/scripts/test-nav-option-e-ui.mjs
```

## Historical design evidence

| Status | Surface | Evidence |
| --- | --- | --- |
| Done | Branch baseline | `0c936e92bcd052f0b9cce6306178c2477620ce31`, merge of PR #306. [Draft PR #308](https://github.com/yravg/Solvarium/pull/308) builds on its existing command model. |
| Done | Solvarium placement | [Standalone preview](../design/menu-toolbar-placement/placement.html). All ten selected menus show their exact two command groups at the left, using captured 12 px icons with the original order, disabled and pressed states, tooltips, shortcut hints and badges. Customize remains separate. The Schedule and Report ribbon examples switch independently. Phone placement uses the same compact groups with the label and chevron in its menu drawer. |
| Done | SDPM coexistence | [Default preview](../design/menu-toolbar-placement/coexistence.html) opens with the existing toolbar. [Direct split preview](../design/menu-toolbar-placement/coexistence.html?toolbar=split) opens with the Schedule dropdown expanded and leaves the saved choice alone. The explicit opt-in persists across reload. Returning to the existing presentation clears the opt-in. Solvarium and Classic use their own presentations. |
| Done | Workflow stages | The After captures show the workspace directly beneath its toolbar or restored ribbon. Aside hid the complete `nav.wf-bar-nav` in the disposable capture page and the native app flex layout closed the gap. The capture builder rejects After images with workflow-bar geometry. Before and Classic remain comparison captures. |
| Done | Review evidence | [Ten-menu contact sheet](../design/menu-toolbar-placement/toolbar-contact-sheet.png). Aside passed 2040 × 1000, 2040 × 946, 1440 × 900 and 390 × 844. Both previews use embedded assets and make zero external requests. |
| Open | Item 338 implementation | Design files only. Owner confirmed existing SDPM as the default and asked to omit the workflow stages row. Apply the steps below after review. |

## Separate item 338 workflow visibility plan

1. After the separate decision, land workflow visibility at the single `WorkflowBar` mount in `app/src/App.tsx`. Omit the component and its reservation together, retaining its source and action logic for reversibility.
2. Confirm project setup and import, Gantt and calculation, resources and costs, baseline, update, recovery and reports remain reachable. Check workspace adjacency at 2040 × 946 and retain the center strip and dock contracts.

## Review and replay

The embedded workspace uses synthetic Riverside Depot Update 1 data. Captures come from the isolated PR #306 replay build. The previews simulate selection and show command names on activation. Application command execution and application preference migration belong to implementation.

The attachable screenshots are in `~/.local/share/solvarium/menu-toolbar-placement-review/`. Use `placement-report-2040x946.png`, `coexistence-existing-2040x946.png` and `coexistence-2040x946.png` for the restored ribbon, SDPM default and SDPM split states. The standalone previews contain Before, Old UI and New UI.

Run with Node 24 and an isolated Vite preview serving the Riverside demo at a loopback origin.

```sh
canvas=docs/design/menu-toolbar-placement
node "$canvas/capture.mjs" "$loopback_origin" "$playwright_index" "$aside_executable" "$capture_dir"
node "$canvas/capture.mjs" "$loopback_origin" "$playwright_index" "$aside_executable" "$capture_dir" placement
node "$canvas/capture.mjs" "$loopback_origin" "$playwright_index" "$aside_executable" "$capture_dir" stages
node "$canvas/build.mjs" "$capture_dir" "$inter_woff2"
node "$canvas/verify.mjs" "$playwright_index" "$aside_executable" "$evidence_dir"
```

`playwright_index` is the installed Playwright `index.mjs`. `aside_executable` is the local Aside.app executable. `inter_woff2` is the built Solvarium Latin Inter variable font. Capture runs use isolated sessions and block API calls. The verifier compares each visible toolbar with the captured command contract, then writes the PNG contact sheet and viewport screenshots.
