# Toolbar placement and SDPM coexistence

## Continue prompt

> In Solvarium on `yravg/menu-toolbar-placement-review`, read this handoff and `docs/handoff/menu-toolbar-canvas.md`. Open both standalone previews in Aside. Review the placement board with the Solvarium Schedule toolbar above the Old UI Report ribbon, then review the SDPM board with Schedule open and switch to the existing SDPM toolbar. Use the 2040 × 1000, 1440 × 900 and 390 × 844 controls and compare Before, Old UI and New UI. Ask Home for the owner decision from Design Feedback chat `35d4cbcf-0a9f-4796-b877-8ee8ed8fb3c1` before implementing any layout. Keep item 335 and PR #307 separate.

| Status | Surface | Evidence |
| --- | --- | --- |
| Done | Branch baseline | `0c936e92bcd052f0b9cce6306178c2477620ce31`, merge of PR #306. The previous branch and its evidence are preserved. |
| Done | Review candidate | `f85787a` in [draft PR #308](https://github.com/yravg/Solvarium/pull/308). Both previews passed in Aside at all three sizes. Tastemaker scored 99 (A) with zero errors and zero warnings. |
| Done | Solvarium placement | [Compact tools and restored ribbon](../design/menu-toolbar-placement/placement.html). The owner's marked Calculate and Track groups use six 12 px command icons in adjacent stacks at the left edge. The Old UI ribbon sits immediately below in Solvarium New UI. Schedule and Report switch the captured ribbon independently of the PR #306 menu selection. The phone uses its existing quick commands and menu drawer. |
| Done | SDPM coexistence | [Split and existing toolbar](../design/menu-toolbar-placement/coexistence.html). Ten labels switch contextual tools. Each adjacent chevron opens its command menu. Schedule is open on entry. The existing SDPM presentation and Classic captures are directly selectable. |
| Done | Reference checks | In Aside at 2040 × 1000, the Milestonium editor's More tools → Ribbon exposes `div.rbx-quick` at x=0, y=84, 69 × 106 px with 15 px Open, Save, Print, Close and Simple toolbar icons. Production Solvarium's public DEMO-RIV rendered the grouped Calculate ribbon. The split Schedule toolbar's Calculate and Track commands came from the verified PR #306 build. |
| Done | Coordination | Item 335 owns the center shell review in PR #307. A parallel claim holds root `AGENTS.md`. These previews use the captured center strip and have their own handoff and file claim. |
| Open | Owner decision | Recommend compact Calculate and Track plus the restored ribbon in Solvarium. Offer the split toolbar as an additional SDPM choice and preserve the existing SDPM toolbar. Home owns the Design Feedback relay and follow-up. |

## Review and replay

The embedded workspace is the synthetic Riverside Depot Update 1 demo. The captures were taken from the isolated PR #306 replay build recorded in `menu-toolbar-canvas.md`. Side-by-side historical controls are available via Before, Old UI, New UI and Classic Layout. Both HTML attachments run offline. The app frame is one device pixel per CSS pixel at each selected viewport. A narrow review window can pan a desktop frame.

The simulated Old UI ribbon exposes the Schedule and Report tabs for the owner's placement comparison. Command buttons show their names and selection in the review. An application implementation would use its existing command dispatcher and full ribbon navigation. The SDPM preview keeps its regular toolbar via the Existing SDPM toolbar choice. The two previews do not implement production preferences, scheduling, or command execution.

On the local Mac, the attachable PNGs are in `~/.local/share/solvarium/menu-toolbar-placement-review/`. Use `placement-report-1440.png` for the compact Calculate/Track icons with the requested Report example, and `coexistence-1440.png` for the open SDPM split menu. Matching 2040 px desktop views and 390 px phone previews are present.

Run with Node 24 and an isolated Vite preview serving the Riverside demo at a loopback origin.

```sh
canvas=docs/design/menu-toolbar-placement
node "$canvas/capture.mjs" "$loopback_origin" "$playwright_index" "$aside_executable" "$capture_dir"
node "$canvas/capture.mjs" "$loopback_origin" "$playwright_index" "$aside_executable" "$capture_dir" placement
node "$canvas/build.mjs" "$capture_dir" "$inter_woff2"
node "$canvas/verify.mjs" "$playwright_index" "$aside_executable" "$evidence_dir"
```

`playwright_index` is the installed Playwright `index.mjs`. `aside_executable` is the local Aside.app executable. `inter_woff2` is the built Solvarium Latin Inter variable font. The second capture collects the Schedule and Report ribbon sprites plus Gantt captures sized to leave room for the restored ribbon. Both capture commands use isolated sessions and block API calls. The verifier checks all ten menu-label and chevron pairs at both desktop sizes, the real captured command inventory and a submenu, Classic and SDPM choices, the icon sizes and left edge, both restored ribbon states, the phone drawer, both interface states and the absence of page errors or external requests.
