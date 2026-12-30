# Toolbar placement and SDPM coexistence

## Continue prompt

> In Solvarium on `yravg/menu-toolbar-placement-review`, read this handoff and `docs/handoff/menu-toolbar-canvas.md`. Open both previews in Aside. In Solvarium New UI, select the ten menu labels and their chevrons, switch the restored ribbon to Report, and check the space immediately under the ribbon at 2040 × 946. In a fresh SDPM preview, verify Existing SDPM toolbar, explicitly opt in, reload, then return to the existing toolbar. Record owner review before implementing item 338. Keep the center strip out of this work.

| Status | Surface | Evidence |
| --- | --- | --- |
| Done | Branch baseline | `0c936e92bcd052f0b9cce6306178c2477620ce31`, merge of PR #306. [Draft PR #308](https://github.com/yravg/Solvarium/pull/308) builds on its existing command model. |
| Done | Solvarium placement | [Standalone preview](../design/menu-toolbar-placement/placement.html). All ten selected menus show their exact two command groups at the left, using captured 12 px icons with the original order, disabled and pressed states, tooltips, shortcut hints and badges. Customize remains separate. The Schedule and Report ribbon examples switch independently. Phone placement uses the same compact groups with the label and chevron in its menu drawer. |
| Done | SDPM coexistence | [Default preview](../design/menu-toolbar-placement/coexistence.html) opens with the existing toolbar. [Direct split preview](../design/menu-toolbar-placement/coexistence.html?toolbar=split) opens with the Schedule dropdown expanded and leaves the saved choice alone. The explicit opt-in persists across reload. Returning to the existing presentation clears the opt-in. Solvarium and Classic use their own presentations. |
| Done | Workflow stages | The After captures show the workspace directly beneath its toolbar or restored ribbon. Aside hid the complete `nav.wf-bar-nav` in the disposable capture page and the native app flex layout closed the gap. The capture builder rejects After images with workflow-bar geometry. Before and Classic remain comparison captures. |
| Done | Review evidence | [Ten-menu contact sheet](../design/menu-toolbar-placement/toolbar-contact-sheet.png). Aside passed 2040 × 1000, 2040 × 946, 1440 × 900 and 390 × 844. Both previews use embedded assets and make zero external requests. |
| Open | Item 338 implementation | Design files only. Owner confirmed existing SDPM as the default and asked to omit the workflow stages row. Apply the steps below after review. |

## Item 338 implementation plan

1. In the Solvarium navigation path, make compact presentation a view of the existing PR #306 `buildOptionEMenuToolbar` output. Keep each menu-local command identity, order, group, pin and hidden preference, badge, disabled reason and shortcut hint. Keep the label and chevron actions separate, and use the existing command dispatcher. Mount the current Old UI ribbon beneath the compact strip on desktop. Keep the mobile drawer entry point and show the same selected menu's compact groups.
2. Add a presentation preference scoped to SDPM. Missing or unrecognized values resolve to the current SDPM toolbar. Explicit opt-in uses the existing split menu and dispatcher. Verify reload, opt-out, and return to Solvarium and Classic. Keep the physical format and original routes of both SDPM presentations.
3. Land workflow visibility as a separable change at the single `WorkflowBar` mount in `app/src/App.tsx`. Omit the component and any layout reservation together, retaining its source and `openWorkflowStage` logic for reversibility. Confirm project setup and import, Gantt and calculation, resources and costs, baseline, update, recovery and reports remain reachable through their existing menu, ribbon, keyboard or palette actions. Update the workflow UI assertions to check absent navigation and fold controls and workspace adjacency. Keep stage-logic tests and the `ShellBar`, Quick Access, center strip and dock contracts intact.
4. In Aside, exercise the ten labels and chevrons at the four preview sizes, then open representative real windows from each stage's existing entry point. Check the 2040 × 946 workspace starts directly beneath the ribbon or toolbar, with real Gantt rows and bars and no stale spacer. Check classic, Old UI, SDPM default and preference persistence. Run the applicable repository rules, typecheck and focused navigation and workflow tests.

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
