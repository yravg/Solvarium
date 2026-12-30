# Workspace center tab review · Item 335

> **Continue prompt**
>
> In `yravg/Solvarium`, read this file and `docs/handoff/registry-property-baseline.md`. Item 335 uses PR #307 and depends on PR #309. The owner authorized the guarded desk release after the exact integrated candidate is green. If the PRs are open, verify the candidate, merge #309 before #307, and compare the merged tree to the tested tree. Check the desk SHA and verify desktop and phone in a fresh Aside.app demo context. Hold if unrelated changes enter the release range.

## Status

| State | Evidence |
| --- | --- |
| Done | Reviewed the reported 2040 × 1000 case and reproduced the same five labels and 37 px row on clean Riverside Depot demo data at source revision `c6352b705`. |
| Done | Before, A and B have standalone HTML boards at 1440 × 900 and 390 × 844. Both settings states show the actual app toggle. New UI variants preserve the existing chrome and workflow bar. |
| Done | Owner selected A. New UI in SDPM hides the center strip. The existing Window menu switches center windows and the Gantt controls restore Main view. |
| Release prerequisite | Baseline head `6fce522a42fada96f880d243e9c4fe8baec64f18` passed all 427 suites, typecheck and the strict Aside property gate. PR #309 includes the manifest, strict replay and lossless demo board fix. |
| Release verification | Test the combined heads before merging. Compare tree IDs after each merge and verify the guarded desk release in an isolated Aside demo. |
| Part open | The live Aside tab was located. Its DOM attach failed with a duplicate control listener on port 45103, so the live 2040 × 1000 measurement comes from item 335. Verification and all assets came from an isolated Aside.app process opening a clean local demo. |

## What the strip does

The center row appears when a non-maximized center dock group exists on a view that allows the center cover. It represents **that group**, including its inactive members. The selected window covers the underlying main view. **Main view** minimizes the entire group and reveals the already selected view. **Scheduling options F19**, **EPS & Multi-Project F214**, **Calculation report F10**, and **SolvaHealth F85** switch the group's active member and restore the group if hidden. Middle-click closes the individual window. Floating and side-docked windows do not add center tabs. The center window title suppresses the usual per-group tabs while this strip provides them. See [WindowHost](../../app/src/workspace/WindowHost.jsx), [dock model](../../app/src/workspace/logic/dock.js), and [37 px CSS](../../app/src/workspace/ws.css).

## Existing routes

| Surface | Exact route and scope |
| --- | --- |
| Project view strip | Click **Activities & Gantt F07** to hide the center group and reveal Gantt, or click the existing **F214**, **F10**, or **F85** view tab to choose and center-dock the screen. The F19 tab displays **WBS Hierarchy** but targets **Scheduling options**. The Tab key followed by Enter or Space activates a tab. Right-click gives Float window and close commands. The **+** picker adds available project view tabs. This strip remembers project views separately from the open window inventory. On phones it is hidden at rest. The phone Menu drawer exposed the tab in the isolated test, but its parent intercepted the click with F214 open. [View tabs](../../app/src/workspace/quick/ViewTabs.jsx), [catalog and activation](../../app/src/workspace/logic/viewTabs.ts) |
| Window menu | Click or tap **Window → Scheduling options F19 / EPS & Multi-Project F214 / Calculation report F10 / SolvaHealth F85**. On the phone, swipe the horizontal menubar towards Window first. This uses window-instance focus and restores minimized members in their existing placement. Spider's current-view row does a base-view action and is not an equivalent to minimizing a visible center cover. [Classic menu model](../../app/src/workspace/logic/menuBar.ts), [Spider menu model](../../app/src/workspace/spidermode/bar.ts) |
| View menu | Open **View Menu → Windows → named window**. Use the View button where displayed, or **View → View Menu** in the standard menubar. The alternate full menu also lists open windows under **View**. All these instance pickers use the same open-window order. [View menu registry](../../app/src/workspace/logic/viewMenu.js), [alternate menu](../../app/src/workspace/nav/optionEModel.ts) |
| Windows Manager | Click the status-bar **4 windows** count where shown, or open **Windows Manager U02** via View or Search. Under open windows, click **Focus** on the desired row. The manager includes docked, floating, and minimized windows, with Close available per row. [Status](../../app/src/workspace/ShellChrome.jsx), [U02](../../app/src/workspace/windows/U02Window.tsx) |
| Visible window groups | Click a visible floating window or one of its group title tabs. Left, right, bottom and Home dock groups use title tabs when grouped. Click a minimized floating group's button in the bottom restore tray, then choose a title tab if needed. The tray is one button per minimized float group and centers do not appear there. Only the Home dock group implements its own Arrow/Delete tab navigation. [Window host](../../app/src/workspace/WindowHost.jsx) |
| Keyboard | **Ctrl/⌘+Alt+1…9** selects open window instances first, in dock and floating order, then the visible main/panel targets. In the sample with no other groups, 1 = F19, 2 = F214, 3 = F10, 4 = F85. This includes minimized windows. Focusing the main DOM panel by index does not hide the center cover. **F6**, **Shift+F6** or **Ctrl+F6** cycle base views. **F11** opens Projects. **Ctrl+Tab** is browser navigation. [Shell keys](../../app/src/workspace/logic/shell.js), [key dispatch](../../app/src/workspace/WindowHost.jsx) |
| Search and launchers | Click **Search** or press **Ctrl/⌘+K**, enter an F-number, choose the named result. The Project Window **F2** and feature-specific commands offer additional launch points where available. For example, use **Calculation → Calculation report**, the Gantt calculation **Options** control for F19, EPS from the Project menu where offered, and the schedule quality entry for F85. These launch features. Use the Window menu when selecting a particular open instance or preserving its placement matters. [Commands](../../app/src/workspace/logic/commands.js), [catalogue](../../app/src/agent/catalogue.ts), [open behavior](../../app/src/state/wsWindows.ts) |
| Favorites | Open the feature and click its title star. Select its icon or named row in the Favorites rail or panel. Normal click puts the favorite in the left dock and toggles an already active left-docked favorite closed. Ctrl/⌘+click opens normally. A favorite pins a feature rather than recording occupancy of the center group. [Favorites](../../app/src/workspace/shell/Favs.jsx) |
| Main view on phone | The current phone bottom **Gantt** button navigates to the base view and does nothing when already selected. It does not currently hide the center cover. A needs to give this existing button the same hide-group behavior as **Activities & Gantt**. B keeps a dedicated **Main view** tap. [Phone shell](../../app/src/workspace/phone/PhoneShell.tsx) |
| Reload | Focusing a feature writes the front F-number as `r=F214` in the view URL. A link with `r=` opens or restores that feature through the project view dock path. A route with a base tab and no `r` hides the center group. The route carries the front feature, while per-project workspace layout carries group membership and geometry. If another tracked window takes focus when the center group is hidden, that window may supply `r=`. [URL handling](../../app/src/state/viewUrl.ts), [route decoding](../../app/src/workspace/logic/viewState.ts) |

## Review files and decision

Open each standalone HTML file in Aside.app. App frames use real screenshots with 1 image pixel per CSS pixel. A narrow review viewport scrolls the frame without reducing its scale. Choose **Phone** for the actual reflow. In a board, use the two version buttons or the captured Settings control. The click-through demonstrates F214 and the return to Gantt, with exact routes for the remaining windows written below the frame.

| Board | Route | Trade-off |
| --- | --- | --- |
| [Before](../design/workspace-center-tab-review/current.html) | **Center row → EPS & Multi-Project**, then **Main view**. On phone, use **Window** for labels outside the row's visible area. | One click per visible tab. Uses 37 px and repeats the upper view strip and Window list on desktop. |
| [A · No extra row](../design/workspace-center-tab-review/a.html) | Desktop **Window → EPS & Multi-Project F214**, then **Activities & Gantt F07**. Upper F214 is also a one-click route when present. Phone **swipe menubar → Window → EPS & Multi-Project F214**, then **Gantt** in bottom navigation with the proposed return action. | Recovers all 37 px. Phone users find open features in the horizontally scrolling Window menu. |
| [B · Compact center switcher](../design/workspace-center-tab-review/b.html) | **Center windows (4) → EPS & Multi-Project F214**, then **Main view**. The picker shows the active screen name and the F-number in each option. | One consistent local return control and easier phone discovery. Retains 30 px and adds a click to switch. |

**Selected A.** It gives the full 37 px back to the working view and uses the app's existing list of open windows and its existing main-view controls.

For A, keep per-window close on the title, U02 and existing view-tab controls. Preserve the center group and stored active member when returning to Main view. For B, preserve the middle-click close capability via the title, project view tabs and U02, apply focus return when its picker closes, and keep the feature F-number in picker labels. Leave Old UI as shown in Before. The F19 project-tab label discrepancy should be accounted for in the build review so it cannot be mistaken for a WBS screen.

## Verification and follow-up

### Implementation replay

From the checkout root, run the dedicated regression after starting the local Vite server as described below:

```sh
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" \
  UI_URL=http://localhost:41792 CENTER_EVIDENCE_DIR=/tmp/solv-335/impl \
  node app/scripts/test-workspace-center-ui.mjs
```

The new test uses independent 1440 × 900 and 390 × 844 contexts and clean Riverside Depot data. It checks actual menu selection, window title F-numbers, Gantt rows and bars, the F214 KPI content, center group retention, keyboard menu focus and window focus, minimizing, docking, Favorites, mode toggling and URL restoration. The phone Settings popover is repositioned in the test only to expose its actual toggle.

The scope predicate requires Spider/SDPM mode, New UI and Full mode. Desktop and phone reuse the same center-group minimize action. The Window menu and URL model use the existing instance and focus behavior. The shell file claim is disjoint from PR #306, which owns the toolbar and alternative menu files. The F19 label in the view catalog is recorded separately and was outside the approved center-strip change.

### Design review evidence

- Source revision `c6352b705`. Start the local application with Node 24 from `app/` using `npm ci`, then `SOLV_ACCOUNTS_TAILNET=1 npm run dev -- --host 0.0.0.0 --port 41792 --strictPort`. In a clean Aside.app context start at `/demo#p=DEMO-RIV&tab=gantt&mode=spider&r=F19`. Set `r=F214`, `r=F10` and `r=F85` in turn to seed the center group, then click **Main view**. Use **Settings → New UI** for proposals. On phone, compare the boards with the menubar scrolled to Window.
- Local Aside captures checked the four menu items and their F-numbers, the selected F214 cover and its Portfolio Projects content, both toggle states, 37/0/30 px center heights, and return to Gantt. Verified the Riverside **Mobilise & site setup** row and a nonzero desktop bar, and the F10 keyboard focus + reload path on desktop. The phone A return action was simulated using the existing Main view handler. B's picker is a board prototype.
- In an independent desktop Aside pass, the F214 star created its rail favorite. Window restored F85 from a minimized floating group. The tray restored F214. The group's title tabs worked while floating and after docking at the bottom. The F214 favorite then docked at left, and **window count → Windows Manager → F10 Focus** returned focus to F10.
- Opened each HTML file directly in isolated Aside at both sizes. All six runs passed Settings and both UI versions, the Window menu to F214, the return to Main view, and 1:1 image dimensions. B also passed its four-entry picker and F214 selection. There were zero page errors, console errors, external HTTP requests or document overflow. Desktop-wide previews can scroll inside their labeled frame. Each file has zero external image sources.
- Build acceptance: use the normal menu, view-tab, and phone routes to verify all four F windows at both widths; restore the same center membership after Main view; focus minimized floats from Window and tray; focus inactive docked tabs from their title and Window; star and reopen a feature; reload each front `r=` link and a main-only link; confirm existing layouts, other docks, and tab sessions survive. Check keyboard focus and Escape on the chosen path. Verify real Gantt rows and bars and the F214 KPI content in the rendered app, then run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine`, and `npm run test:ui-props` before asking for implementation review.
- The phone Settings popover is clipped by the scrolling header in the current layout. The board positions the actual popover inside the phone frame to show both switch states. This is a preview adjustment, outside the center-strip proposal. The board's version buttons work at both widths.
- Live DOM, physical-phone interaction, locale/RTL and application implementation checks are open. No live assets were saved. The boards and handoff contain clean demo material only.
