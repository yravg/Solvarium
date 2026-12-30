# Spider Gantt saved views

> Continue prompt
>
> In yravg/Solvarium, read AGENTS.md and this handoff. For the SDPM paint follow-up use yravg/spider-sdpm-visual-followup and the checks below. Verify the revision and inspect any review feedback. Use Node 24, a matching Rust server, and a fresh Aside profile. Confirm the bundle and WASM hashes before browser-local testing with authorized schedules. For unrelated boot or persistence changes, use the isolated storage and overlay checks below. Use local PDF output for print checks without a printer job. Home owns the merge and deployment.

## SDPM paint follow-up

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 6cf063c2a | Saved SDPM diagram labels use black ink. The vertical axis rule lands on a single CSS pixel. The bottom header bevel aligns with the scale without changing row, pane or chart dimensions. The synthetic Aside regression samples the painted pixels at device scales 1 and 2 and checks the corresponding token-based themes. |
| Done | 6cf063c2a | The exact bundle and WASM passed the protected browser-local replay in Aside. All 28 views, sibling overlays, Standard and the return to the saved view rendered at both target heights. All 14 sampled header bands and 10 axis rules matched the reference colors. Compared table bounds, chart bounds, bar rectangles and plotted paths were unchanged. |
| Measured | 030c808f4 | The reported 10-pixel width change compares two browser runs. In the current 2,040-pixel viewport, the sampled fitted charts meet the right edge of the scroll container. Long charts retain their horizontal scroll range. Native window chrome and font rasterization differ from Aside. |
| Open | 6cf063c2a | The first local fast sweep passed 850 of 851 suites. The unrelated extension test kit failed its random-fixture CLI assertion. The focused replay passed. Keep the original failure open until diagnosed and repeat the unchanged sweep in an exclusive slot. |

Run `app/scripts/test-spider-views-ui.ts` with Node 24 against a loopback Vite fixture using `UI_URL` and `CHROME` pointing to the fixture and the Aside executable. Repeat with `SPIDER_TEST_DPR=2`. For the protected comparison use two browser-local imports in a fresh profile, allowing only loopback static reads. Compare visible row, header and plot geometry at 2,040 × 960 and 2,040 × 1,000. Exercise the sibling overlays, Standard and the return to a saved view. Keep the imported files, account details and captures outside git.

## Report and print checkpoint

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 3e5f7808e | Integrated main through 6a6e18654 with file claims cleared. This includes the Dashboard print and panes fixes, shared guard repairs, IFC and the Aside runner. Rust release tests passed 840 tests and strict release Clippy passed. The Docker release gate passed 501 checks. |
| Done | 8c0586d75 | The upstream Dashboard fix initializes WASM before constructing the synthetic print data. Independent Aside runs reproduced the missing plots with delayed WASM, then rendered all four selected-page charts and all twelve whole-board charts, including histogram marks and line paths. The original SVG count assertions remain. |
| Done | 6dfe740fc, ae78b1136 | Diagram title double-click opens the selected report parameters. The synthetic Aside check creates and replaces a disposable project template, reloads it in the editor and verifies that Cancel keeps pane options. A separate panel Print preview and a reopened SVG retain the selected plot. F47 Gantt preview renders both saved diagrams, restores the project print template's settings, and yields PDF pages with the same diagrams. Print calls were intercepted before a printer dialog. The native Gantt preview was observed. The native bare diagram Print output remains unobserved. |
| Done | f2efbedab | Simple Gantt now shows the stored relation type and signed lag in the predecessor cell, tooltip and editor. The Aside regression first measured IDs alone, then verified start-to-start lag and finish-to-finish lead. The planner journey owns predecessor parsing. |
| Done | 86013444b | F23 waits for the actual boot storage promise before writing. Aside reproduced a premature write to the initial local store on the previous revision. The fixed version wrote one project and one labeled version to the selected store, retained both after reload, and handled a failed remote response through local fallback at 1440 × 900 and 390 × 844. The normal build and an isolated build with the installed overlay passed the same cases. |
| Done | ae78b1136 | Fresh authorized Aside import matched both comparison series against the native monthly readout, including the current zero. Week restored every readout and path and left the adjacent pane unchanged. All reported terminal RGB samples for the three chart types and the two remaining bar tops matched at both target heights. Classic and Solvarium retained their chart geometry and fills. |
| Done | ae78b1136, b66940b6c | Docker passed all 501 checks from inside the isolated VM's mounted checkout root. The installed private overlay passed a normal apply check and an isolated build. With the matching Rust server, Aside opened Simple and Models, and desktop and mobile draft restore, Undo and discard passed on replay. One full smoke attempt timed out after mobile Undo. |
| Done | b66940b6c, 8ba3d7de0 | The unchanged full UI property gate exited zero with 900 scripted and 774 randomized observations and zero violations. The export adapter retains the existing ordered file fields at the JavaScript boundary. The unchanged hand calculation, engine and schema tests pass. |
| Done | 86013444b | The full scripted and randomized UI property gate exited zero using the merged Aside runner. The Docker deployment suite passed all 501 checks again. |
| Done | 990db3c9e, 0d65f2398 | Integrated PR 297 and released all 14 claims. Restored main’s always-increasing toast suffix so capped bursts keep unique keys. The corrected full fast sweep passed 851/851 with the original assertions and the exact WASM bundle. The YRM test passed 535/535 at 4.97 ms in JavaScript, 2.07 ms in native Rust and 4.17 ms in WASM. The previous full run measured 8.79 ms in JavaScript and 12.35 ms in WASM. Its isolated replay measured 7.61 ms and 5.75 ms. The installed overlay passed normal apply and built in isolation. |
| Done | 0d65f2398 | Docker passed 501 checks. The unchanged property runner on the isolated fixture completed both saved reload replays, 1,058 scripted states and 615 randomized states with zero violations. The randomized trace contains a real reload and an observed final typing action and state. The runner logged a teardown quiescence warning. Default Vite and plain Aside also passed a real stylesheet hot update, a browser reload and both HTTP 101 connections without browser errors. |
| Done | 0d65f2398 | The current private overlay passed normal apply and built on the exact source revision. With the matching Rust server, Simple and Models rendered without browser errors or failed app requests. Settings, guest review, restore, Undo, discard and held-storage F23 creation passed at 1440 × 900 and 390 × 844 with zero app errors, measured overlap or horizontal overflow. |
| Done | 3da95561f | Authorized Aside runs verified both imported schedules and 28 available views against matching entry and WASM bytes. Both monthly series and the 50 weekly values restored on switching back, with the adjacent pane unchanged. The three chart terminal bands each matched every reported sampled pixel at both target heights. |

## Diagram menus and cumulative ranges

| State | Revision | Evidence |
| --- | --- | --- |
| Done | f89a2794a | Integrated ec7ec78e2. The three UI merge conflicts retained the migrated TypeScript imports and the saved viewer behavior. Coordination cleared all staged paths. |
| Done | 3d6a41f54, e445ea8bb | Synthetic Aside checks cover the native menu order, keyboard targeting, Apply, OK, Cancel, pane isolation, settings restored on layout return, dashboard placement, Delete, Delete all and the time settings route. The SVG was written to a clean folder, reopened in Aside, and matched the selected chart label and SVG paths. The SCNF saved to disk and reimported. Set the page download directory through CDP when using the isolated Aside profile. |
| Done | d32717fd8 | A blank or absent saved histogram shape uses the histogram default. Stepped line queries retain their span. Distinct starts and ends follow source contributions, including a genuine net-zero period. The synthetic regression imports both forms together, rebuilds their queries from persisted data and checks rendered series bounds. |
| Done | 3b0614fbc, 41b39be18, 16e1573aa, c85491d82 | Restored the migrated deployment registry path, extracted storage startup to recover the existing shell-size check, and included the Rust bridge catalog in the server image's build context. |
| Part open | 3d6a41f54, d11b83236 | The separately backed-up private overlay was built against main and the integrated candidate. The candidate required an isolated App.tsx conflict resolution to retain one onboarding host outside the lazy window layer. Simple and Models rendered on both private previews with their matching bundle. The staged repair applies and builds on the current candidate. The installed patch still needs separate attention if upgrades are authorized. |
| Part open | d11b83236, 57588681 | Rules, types, CPM, engine, workspace, shell, lower panes, dashboard panes, Spider modes, focused saved views and the synthetic Aside menu, SVG and persistence checks passed. The Docker deployment gate passed all 501 checks. The direct UI property entry smoke passed. Earlier Bombadil runs produced empty traces. An isolated merge probe with newer main through 647e273d0 exercised the updated Aside driver but the full run stopped waiting for the Data grid's Add activity button. Resolve the full UI property gate before release. |
| Done | d32717fd8 | Fresh authenticated import and reopen confirmed the histogram and line ranges, including their different trailing boundaries. Reload and project switching retained the saved comparison layouts. |
| Done | 09829237b | Authenticated checks confirmed resource changes retained the saved crew scope and both version choices resolved the authorized material sibling. SDPM cumulative cost strokes align to the plot pixel grid. Small residual edge differences remain under visual review. |
| Done | 81fd5fc66 | Imported cost component start and finish amounts are posted to the first and last working days. The remaining accrued amount follows the working profile. Compensated accumulation runs in Rust. Fresh authenticated Aside charts match all 50 weekly values after reference capture, 63 daily target values, nine boundary controls and three peak controls to cents. |
| Part open | d11b83236 | Retain sibling input values so period overrides can recompute the comparison. Show Values excludes the graphical closing step and keeps legitimate equal periods. Synthetic checks cover period changes, the original weekly comparison on return, storage round-trip and unavailable references. Reimport older copies, verify the two affected comparison layouts in the authorized project, and capture the monthly comparison in native. |
| Part open | 78f652aa, 57588681 | Standard uses the active theme tokens for built-in Spider diagrams, with identical path vertices in authenticated Solvarium and Classic checks. Saved monthly bars and value cells use the last month's actual end. Only noncumulative terminal fill against a visible calendar grid leaves a device-pixel gutter. Aside synthetic screenshots verify the fill, gutter and grid colors at both target heights and device scales 1 and 2. Recheck the three affected saved views in an authenticated project. The line audit found partially covered edge pixels at the same extent as native. Small grid, vertical stroke and overpaint differences remain measurable. |
| Done | 142d36c66 | Build the Rust server from the same revision as the frontend for recovery checks. The candidate frontend's private library probe returns 404 against the older main server, which has no matching route. With matching binaries, the unchanged Aside recovery suite passed restore, undo and discard at desktop and mobile sizes. The session dispatch regression covers anonymous and restricted requests. An authorized isolated account listed the protected folder and downloaded the original bytes, and a restricted account could access neither the list nor the file. |
| Part open | ae78b1136, 3e5f7808e | Paired monthly comparison, diagram report templates and Gantt print formats are verified above. Availability and overload still have unmeasured combinations. The native bare diagram Print output and physical printer behavior remain unverified. The current installed overlay passed a normal apply check and isolated build. Keep installed assets and deployment out of the PR workflow. |

From app, rebuild WASM with `node scripts/build-engine-wasm.mjs`. Run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine`, `npm run test:workspace`, `npm run test:shell`, `npm run test:dashboard-panes`, `npm run test:gantt-lowerpanes` and `npm run test:spider-modes`. Run the saved-view and SDPM browser checks in Aside, with a separate loopback origin and a fresh download directory. Keep the Docker build context free of historical browser traces. Check randomized UI traces for executed actions if the driver reports a timeout.

For the early F23 check, build the app distribution and use the matching isolated Rust binary with `SOLV_SERVER=/path/to/solvarium-server SOLV_RECOVERY_CASE=storage-ready node scripts/test-parity-persistence-recovery-ui.mjs`. The regression holds the project list response before submitting the real F23 form and checks storage before release and after reload. Run the same command with `SOLV_RECOVERY_CASE` unset for the existing desktop and mobile recovery suite.

### Aside property fixture

Use an independent checkout with the same commit, Node 24 dependencies, WASM and matching loopback Rust account server. In plain Aside, use default Vite and verify that a temporary stylesheet edit produces a hot update without navigation. Then reload the app and verify that both WebSocket upgrades returned HTTP 101. Restore the original stylesheet bytes.

Keep the property assertions and instrumentation as shipped. Bombadil fulfills intercepted HTML through CDP, which causes Aside to block Vite’s development WebSocket after reload. The same bytes forwarded as a normal HTTP document permit the upgrade. For the property run, serve the real Vite app through the existing `UI_URL` option with development hot reload disabled in the isolated fixture. Vite 5 still loads its client for stylesheet helpers, so omit only the client’s hot transport startup. Put this temporary config next to `vite.config.js` in the isolated checkout.

```js
import config from './vite.config.js';
import { fileURLToPath } from 'node:url';

const startup = '  socket = setupWebSocket(socketProtocol, socketHost, fallback);';
const propertyTransport = {
  name: 'property-fixture-without-vite-hot-transport',
  enforce: 'post',
  transform(code, id) {
    if (!id.endsWith('/vite/dist/client/client.mjs')) return null;
    const parts = code.split(startup);
    if (parts.length !== 2) throw new Error('Expected one Vite hot transport startup');
    return parts.join('');
  },
};

export default {
  ...config,
  server: { ...config.server, hmr: false },
  plugins: [...config.plugins, propertyTransport],
  cacheDir: fileURLToPath(new URL('./.vite-property-cache', import.meta.url)),
};
```

From the isolated app directory, use a fresh Aside profile and an available loopback port. Put saved traces in the fixture’s `bombadil/regressions` directory for the existing replay step.

```sh
SOLV_API_URL=http://127.0.0.1:5673 npm exec vite -- --config property-vite.config.mjs --host 127.0.0.1 --port 5660 --strictPort
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" UI_URL=http://127.0.0.1:5660 npm run test:ui-props
```

This fixture covers real browser navigation and reload and retains console assertions. Hot reload is verified separately in plain Aside. The default instrumented Vite run reproduced a browser local-network refusal.

| State | Revision | Evidence |
| --- | --- | --- |
| Done | b18804e82, 3cdcb3d57 | Preserve project-specific source, filters, saved fields and lower panes. Keep the public demo separate. |
| Done | 20d7f10c6 | Integrated main through 19a1ee284. |
| Done | 2bb2a8d36, da743be63, a2c0408bb, e5a5905eb, 0e5acacba | React input tracking needs a real edit before Undo. Skip redundant passive state updates. Two full UI property runs passed in Aside and the rapid 150-edit regression restored the original value. |
| Done | 43106058a | Confirmed local file import, normal login, reload, demo switch and project reopen restored the same headings, rows, legends and SVG paths. Source dates, hierarchy, split columns and suppression of extra bottom panel verified in saved views. |
| Done | 3425e2e6c | Preserve version suffixes in newly generated codes. Existing codes remain stable. |
| Part open | 43106058a | Restricted folder list and binary download tests passed in Rust. Verify owner and unauthorized sessions end to end, including sibling sign-in. Check storage visibility before filing any restricted data remotely. |
| Open | 43106058a | Native comparisons show differences in field formatting, alternative structures, calendar grids, summary colors, links, lower series and default columns. No release or live parity claim. |

## Latest verification

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 4714431f0 | Integrated main through 51fa2c368 after checking claims. Passed rules, typecheck, CPM, engine, saved views, dashboard, clean-room, grid, randomized UI, workspace, shell and 501 container deployment checks. Isolated private builds and application checks passed on both revisions. |
| Done | 0c71ce818, b14f84b99, 11cea31cf | Back opened Settings behind a tour. Using insertion order moved focus behind it. Stable button components, document order and remembered valid focus passed the original replay and a focused navigation test. Run node scripts/test-tour-history.ts with the local Vite URL and authorized browser. |
| Done | 8f40b1c8e | Validate the entire resource assignment order before using it. Verify unique in-range indices and membership. Source matched 137 rendered assignments under ten department members and all 24 visible reference rows. |
| Done | 1c1df47c2, e1c97f309, de5b5171d, 13abebb4d | Baseline descriptors must not disqualify the current material plan. Validate stored comparison identity on reopen. Older unkeyed overlays need reimport. Plot overload portions in red. Independently evaluated current and baseline points match all 296 checked coordinates within 0.08 px. |
| Part open | 4714431f0 | Checked all saved views plus default columns locally. Filtered phase bars, chart tick selection, headers, link routing and precise visual parity need further work. No release or deployed comparisons. |
| Done | 0a81878e5, 7e0754eae, d4de1a592 | Honor partial start days, collapsed constraints, department membership and source order. Retain empty work cells and align material dates. All 111 distinct checked phase totals match source records. Material view initially scrolls enough to expose its date pair when clipped. |
| Done | 65723b83f, c10a12ec5, 740438dd8, aa581a076 | Keep the final step to the end of its calendar period. Read the saved label series flag instead of inferring it from capacity. Include the first partial bucket. Test leap days, Monday boundaries and fractional rounding. |
| Part open | 6bf6bae6c, efc875d2a | Preserve separate color and label for imported baseline data. Verified current and comparison legends in Aside. Equal series overlap. Native references do not show the comparison data. Check each period against the authorized sibling independently. |
| Done | d70c12e1a, 26cbe8ce4 | A rapid search after Undo reproduced a passive update warning. Move selection resets to the input event. Both the direct replay of the typed characters and the full randomized suite passed. The full saved trace diverged during replay. |
| Part open | e0d96a262, 540c55e42, 8cabec9ba, 366e6187a, e3af3c077, 4baefd7d8 | Source tests cover shared shifts, concurrent resource demand, saved grids, signed ticks and paired profile tags. Local rendered panel extrema checked against native examples. Verify each view again after a fresh authenticated import. A preview fallback once served an older entry under a new URL. Compare the loaded script with the build manifest before collecting evidence. |
| Superseded | 4baefd7d8 | Newer main through 4d8ab4544 merges without textual conflicts in a temporary tree. Active migration claims blocked the merge commit. Repeat coordination checks when those claims clear. Private overlay built against both isolated trees. |
| Done | 7187bf400, a54069600 | The signed-in account control stays within the status bar. A pending or visible tooltip is discarded if its target disappears or a modal covers it. Run node scripts/test-status-tip.ts and node scripts/test-parent-layout.ts with the same Aside setup as the view UI test. |
| Done | 95560ed5c, bc787ded0 | Decode early, scheduled and previous date pairs independently. Compare calendar working fractions and round midpoint values to even. Original activity dates stay unchanged. A fresh protected import restored identical rendered comparison data after reload and after switching projects. |
| Done | a3dea87a7, bc787ded0 | Checked default field order and widths against the original default column export. Splitters and table scrollbars include the same gutter as the visible table. Source material centre captions and root totals were checked after reimport. |
| Part open | 51c5a1b04, 78f7fc56d, e2c57c9, bc787ded0 | Saved supply, consumption and partial shift hours use source quantities and calendars. Verify period boundaries, capacity segments, style and exact placement before release. Local deployment checks passed with Docker enabled. No live comparison or PDF yet. |

## Source boundary

Use the normal import dialog for protected schedules. Never capture a sign-in or store credentials. The bundled demo stays unchanged. Existing imports need reimport to obtain newly decoded metadata. Confirmed loose imports with saved Spider views use the local project store when running locally. For remote storage use explicit project import. Session selection is scoped by project and cutoff. Restricted libraries use SOLV_PRIVATE_DEMOS with one child directory per folder. Only authorized accounts can list or download. No library files, reference captures or local paths belong in this repo.

## Checks

Run Node 24 and npm ci in app/. Use an isolated local server, an Aside executable for CHROME and an Aside-only launcher for any suite that would otherwise launch another browser. Never use real credentials in scripts. Use synthetic data in CI.

```sh
npm run test:rules && npm run typecheck
npm run test:cpm-props && npm run test:engine
npm run test:spider-modes && npm run test:gantt-lowerpanes && npm run test:dashboard-panes
node scripts/test-spider-views.ts && npm run test:clean-room-demos
npm run build
SOLV_ACCOUNTS_TAILNET=1 npm run dev -- --host 0.0.0.0 --port 5219 --strictPort
```

In a second shell in app/ with CHROME set to Aside, run the following.

```sh
export UI_URL=http://localhost:5219
unset SPIDER_VIEW_FILE
node scripts/test-grid-draft-burst.ts
node scripts/test-mode-visibility.ts
node scripts/test-cold-overlay.ts
node scripts/test-pl2-wire.mjs && node scripts/test-pl2-wire-ui.mjs
npm run test:resmat-gantt-ui
node scripts/test-spider-views-ui.ts
npm run test:ui-props
cd ../engine-rs && cargo test -p solvarium-server private_demos
```

The build completed with dynamic import and chunk size warnings. The native default-column reference was taken over an existing layout. Do not treat its lower panes or scale as Standard defaults. Verify workflow triggers before publishing. Keep release gated on native review, access checks and a clean build.

## Verification checkpoint

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 82931e739, f4b3c547f, acb6931d5 | Calendar-aware assignment series, declared centers, source phase membership, saved colors, number and date rendering. Scoped plots still approximate missing intraday allocations. |
| Done | 6dc547a3e, e696dc77d | Rapid-edit regression waits for rendered restoration. Lower pane SVG and axis scale together. Native bar intervals, signs, stepped lines and row gutter reviewed in Aside. |
| Done | ccea3ab41 | All authorized versions opened in an isolated account through the regular project login. All restricted downloads matched original hashes. Anonymous and regular accounts denied. Structure-only outline visible. Compact resource and material rows, ordered identifiers, widths, lower pane counts and hidden extra Details verified in every saved Gantt mode. |
| Part open | ccea3ab41 | Repeated UI property checks, synthetic grid and reload, rules, type, engine, workspace, shell and 478 deployment checks passed. The optional Docker layer was unavailable on that run. Native recalculation, chart quantity allocation, visual labels, calendar ticks, resource capacity and the default-column reference require further work. Hold release until verified. |

For release run the isolated build and test sequence from docs/ops/SYNC-LIVE.md, including npm run test:shell and npm run test:deploy. Use DEPLOY_TEST_DOCKER=1 to require the image and container checks on a working local Docker engine. The shell test scans state modules for mixin actions. Keep standalone Gantt calculations in app/src/analysis/gantt/.

## Current verification

| State | Revision | Evidence |
| --- | --- | --- |
| Done | f4d5901d1, fead33439 | Project match dialog and neighboring dialogs now contain long labels and preserve the action callbacks and primary focus. Run `node scripts/test-parent-layout.ts` from app with UI_URL set to a local Vite dev server and CHROME pointing to the Aside executable. Desktop, compact and double zoom passed. |
| Done | 8c6bca220, 72d9e9517, c814d499b | Preserved distinct early and original WBS and assignment intervals. Confirmed rendered resource start, finish, total hours, capacity and red excess segments after fresh authenticated import. Older imports missing these metadata require reimport from the original file. |
| Done | d592a03bf, e9dd51361 | Fixed missing standalone provider default, preserved the exact migrated runtime username and UID check. Local Rust planner tests and DEPLOY_TEST_DOCKER=1 npm run test:deploy passed all 501 checks without a skipped layer on the container candidate. Rebuild the latest UI before release. |
| Part open | e12b96c4c, 5bf543b90, 9ded6c9b9 | Saved views use the recorded work shifts for missing constrained dates, draw name labels, summary intervals and multi-series resource curves and offer a ribbon toggle. Inspected all local native comparisons. Remaining gaps include resource child rows and tie order, alternative grouping, time-grid density, chart heights, computed values, link routes and standard column defaults. |
| Done | a04e4dcdb, 66e28c4d4, ae249378e, b1f329c4a | Filtered summaries include hidden members. Verified resource ordering and full group membership from saved indices. |
| Done | b155642ac, 5ebdc4bed, e0aa53c06 | A full notification history could reuse IDs in a single millisecond. Picker state updates ran on every input. Run `node scripts/test-toast-burst.ts` and `node scripts/test-mention-burst.ts` from app with Aside and the local UI_URL. Both failures reproduced before the fixes. Both targeted tests passed after them. Full random trace replays diverged. |
| Done | 0f36cea2f, c5ebece36 | Verified the main holiday band, lower plots and resource capacity drop against native. Switching away and back restored the band geometry. The local header and width audit and both authenticated comparison series checks passed. |
| Done | a134a6396 | An editor received stale focus events after redirection to a modal. Ten reentrant calls in the bounded regression dropped to zero and the saved property trace completed. Run `node scripts/test-tour-history.ts` alongside the dialog tests. |
| Done | 83bd7058d, 3e82a48a4, 847f8b7da, 5f61bad3e | Weekly labels use the week end. Original gray activity and WBS bars use separate saved dates. No original date means no gray bar. |
| Done | b3c8a7bd2, 6a4764358, d47db8e02, 836a8e98b | Saved numeric overflow keeps the full value on hover. Aligned date deltas and corrected crowded labels at both axis ends. Full app checks passed in Aside. The isolated deployment suite including Docker passed 501 checks at a8ae4f7cf. |
| Part open | 836a8e98b | Confirmed every nonzero bar against the saved weekly material query in the eight-pane layout. The native image ends partway down the sixth plot. Request a scrolled view from the reference owner for the rest. Retain the original unscrolled image for final delivery. |

Hold release while native differences remain. After all checks pass and the authorized release is picked up, confirm the deployed commit and repeat the owner and unauthorized access checks. Make the final private comparison document only from fresh live Aside captures in the original index order, with default columns separately. Keep every screenshot, source and private path outside git.

## Integration follow-up

| State | Revision | Evidence |
| --- | --- | --- |
| Done | d7c31c73c, 9a663b4de, 9d840c8ab | Integrated WBS and resource changes. Fixed partial fields under the splitter and numeric alignment of group totals. Desktop and mobile WBS and resource suites passed. Isolated deployment passed 501 checks with Docker enabled. |
| Done | 68323f7b6 | Standard previously depended on the previous layout ID. Explicit selection now persists separately from clearing the selection. The synthetic fixture failed with seven headers before the change. The corrected view kept all 47 after repeated selection, a built-in, reload and project reopen. All recorded saved-mode fields and chart paths were unchanged. |
| Part open | 6859655ec | Integrated baseline and progress changes from 8d3b17c23. Rerun engine, app, isolated overlay, deployment and Aside checks. Confirm the remaining default group values and native plot geometry before release. |
| Done | 2f2910c48, 57936b3c5, a5c984103, b0afbe350 | Fractional bar positions and widths must share full precision. Independent rounding broke 19 edges in a 250-period test. All 403 adjacent rendered boundaries matched after the fix. Standard now reads the saved primary hierarchy and hours. |
| Done | f2fcca65f, ec1d51660, 686c40e04 | Numeric strips and normal charts use separate top margins. Checked plotted bounds against native images and verified the axes remain aligned when the lower pane scrolls. |
| Done | 4cea3ac6f, cea9bee4e | The table and timeline scrollbars now share one row. The synthetic UI test verifies synchronization in both directions. The full recorded mode measurements were unchanged. |
| Done | 3ff858444 | A parent callback inside a state updater could trigger a render-time update during orientation changes. The event handler now preserves the latest paper changes before notification. Run `node scripts/test-preview-paper.ts` in app with Aside and UI_URL. The focused test failed before and passed after. The exact property trace replayed without divergence. |
| Part open | 735ea1283, 91f313799, 2a46e6c19 | Added the comparison interval independently of current and original dates. Reviewed all saved views and default columns. Check the clipped right edge, one-pixel marker alignment and hidden plot references. Repeat the release suite after integrating intervening main changes. No live item verification yet. |
| Done | 59797515e, b5508cff0, 766d252b2, c5d512eed | Scoped the compact toolbar to saved modes and recovered the unused chart margin. Integrated the scheduling changes and the upstream test initializer. Confirmed the Rust compiler error before and passed four focused tests after. All 45 networks passed in both JS and rebuilt WASM. All seven incoming scheduling UI suites passed in Aside. Deployment passed 501 checks with Docker enabled. |
| Done | c65347167 | A collapsed secondary pane exposed a partial glyph under the divider. Reproduced at an eight-pixel width, corrected clipping, and verified that returning to a wider layout shows its header. Adjusted the row gutter and cell inset. Synthetic switches, reload, reopen, built-ins, Standard and the full app suite passed. |
| Done | 11aca15ce, eab8c9b06 | Compressed intervals lost the fill against the border. Enforce minimum drawn width after interval grouping. The regression reproduced the two-pixel spans before the fix. Saved dates and the original source remain unchanged. |
| Done | 80134f08a, 0c2e96440 | Keep child relationship dates when a phase collapses. Repeated parallel relationships shared a React key, leaving stale paths after a mode change. The synthetic Aside test produced 30 warnings before the fix and zero afterward. Repeated direct switches between expanded, collapsed and hidden links now keep the same counts and completely remove disabled links. |
| Done | 61b21f95e, df9a35193 | Integrated the account changes after checking both the temporary merge tree and the staged files. Rechecked the compact header wrapping, reserved width between table panes and lower diagram title offsets. |
| Done | 38f38ff4b | An account UI gate caught five console errors from optional folder lookups. Signed-in optional probes without permission receive an empty list before any storage read. Direct listing and downloads remain protected. Three Rust tests, authorized hash checks, anonymous denial, the two account UI sizes and all 501 deployment checks passed. |
| Done | b5672a7a7 | Restored grid and period rules, with unchanged measured values and plotted paths. Use the embedded screenshot color profile for review. Discarding it changed apparent blue and red hues. Preserve the raw originals privately. |
| Done | 9654e8866, 631a7f970 | The splitters relied on activity row height even in material and resource views. Observe both the content and its viewport. Verified the exact height across all saved modes and after collapse and expansion. The synthetic view test checks the rendered splitters. |
| Done | 0771a5034, 4013eb73a, c12269d82 | Snapped axis strokes to pixel centers, bounded vertical lines to the plot and removed extra dividers. Compared the first plot boundary in every layout with lower plots. |
| Done | 584e6651a | Focus and header folding could hide an open modal. The regression at 1024 × 768 failed before and passed after. Welcome, grid Undo and the complete randomized suite passed. Attempts to repeat the original random trace diverged earlier on unrelated timing-sensitive actions. |
| Done | a5bf7b6a0, 333743ed6, c4f95e3f1, 5a8ff0312, 99966aca7 | Restored the header fill, narrow word wrapping, bottom rule and comparison outline. Verified unchanged rendered measurements and comparison paths through both reload and a different project. |
| Done | f2ef528dd, c5f5c9d3e | Measure tick widths by glyph and align saved chart legends to the native reference. Matched every visible swatch location outside comparison exceptions. |
| Part open | 598d3af9b, bad4ef0ae | Preserved source quantities while adjusting histogram pixel placement. In the local image sample, exact top edges improved from 433 to 614 out of 766 measurable bars. Three centers were ambiguous. Check the remaining peaks and the capacity contour against native period readouts. |
| Done | 5805e334c | A cold optimization overlay could render raw locale keys. Await the existing workspace translations before mounting. Cold start, Cancel and the wiring checks passed. |
| Done | 3c69d77b8, aa4d0bbe6 | The demo test now dismisses Welcome and checks the selection state before clicking. The previous resource reveal already selected the first material activity. Verified clearing, selecting, double-click navigation, rollups and toggles in Aside. |
| Done | acef11108, bcaf103b9, f033e7827 | Resource and material rows omitted the saved axis lead, labels and root comparison. Verified the start coordinate against the project boundary, labels at segment ends and one comparison after each collapse and reopen. Saved and built-in view tests passed. |
| Done | 9e1de5e46, 476c22154, bffc89cc1 | Draw saved row separators on the row start. Checked the first boundary on each saved view and default columns while preserving bar positions. |
| Done | b5a65dd92, faf247c76 | Align seven-pixel rails to both pane boundaries. A final data column followed by empty space now has a closing rule. Verified both visible handles by dragging and checking the resulting positions. |
| Done | 37ed81db2, f05babfa8, e186fbd7e | Narrow Latin headings now wrap at measured glyph advances and reserve space for the cell border. Verified wrapped line widths, absence of ellipses and full underlying labels in Aside. |
| Done | 39295dc58, 6451ed925, 195361eee, 9b3e69d1e, beb9f7ead | Preserve the signed histogram base and strip height through pixel projection. Intersect working shifts before measuring simultaneous assignments. Invalidate outdated resource comparison keys. Synthetic shift handover and signed plot checks passed alongside real reload and project reopen checks for both comparison types. |
| Done | af520eca4 | The plan rules used fixed demo quotas when an import reached the real project limit. Real finite, custom and unlimited quotas now pass the plan suite. Verified the account rules in Aside. |
| Part open | af520eca4 | Earlier local comparison checked all saved layouts and default columns. Saved labels, widths, current and comparison paths, reload and separate project reopen passed. Native lower plots outside the captured viewport still need a scrolled reference. Remaining differences include text rasterization and clipping, selected-cell outlines and some one-pixel link and chart edges. No release or live comparison document until native and release checks pass. |

| State | Revision | Evidence |
| --- | --- | --- |
| Done | 44fda0b22 | Integrated main through 5b2e566b5. Checked the private patch separately. |
| Done | 2a122c4a0, 870223e18, 3896e45b8, 37198ff7b | Applying a saved layout temporarily changes the header to SDPM. Explicit choices survive reload. The preview stays out of account preferences and shared URLs. Mode persistence, 16 review link checks and 111 navigation checks passed. |
| Done | 9b5d4faba, 3e0b8e77d | Saved viewer menus use a single text row with horizontal scrolling. Verified the dropdown anchor at 440 CSS pixels, keyboard access, first row placement and chart ticks. |
| Part open | 714b0d930, dac29b3c0, e9727bf6e, 7fb94ce93 | The Gantt and global shortcut handlers intercepted diagram commands. Route both to the focused pane. Move, place and close use the existing pane actions. Check native command availability, order, submenus and targeting per chart region when references arrive. |
| Done | eb30d0616, dcbd91d7a | The SDPM UI suite now uses the actual layout naming dialog. For a browser that manages its own download destination, set SOLV_UI_DOWNLOADS to a clean download directory. The suite validates a new file, its grammar and reimport. |
| Done | 2a431efc6, 63facafb6, a24083859 | Integrated interchange, optimization, project progress and guest draft recovery. Rebuild the engine WASM after integrating date and progress conversion changes. Verified desktop and mobile progress, splits, guest restart and draft recovery in Aside. |
| Done | 247063ae7, c75d0ca0f, df38d07ea, 4b37031a4, 05c0b5f14 | DOM node lists now work without iterable assumptions. Register Settings routes before the lazy popup and consume them after mount. All 68 Settings checks passed including focus return. |
| Done | f83dfdb4e, e3fca5783 | SDPM rounds glyph advances per character in saved cells and accounts for this in numeric fit. The synthetic browser regression checks advances and manual override. Node 24 rules, types, engine, CPM and UI properties passed. |
| Done | 6ad5880e2, 157934cca, e9f32054a, 8cfb47ac6, 9b9948397, 61327b4be | Integrated strict analysis modules, planner help, project storage and portfolio changes. The project test failed on a stale module suffix and passed after the upstream repair. Rerun the actual private build after migrations because patch checking alone misses stale imports. |
| Done | afbf54367, 978288a91, 487de8482, c20d436df | Fixed disclosure strokes inside their own bounds. Confirmed collapse and reopen in both appearances. |
| Done | fdb5489ba, 7e87c5492, 349e96295 | Corrected baseline and uppercase spacing for saved Gantt labels. Verified all saved layouts in Aside. The next integrated preview matched recorded rows, headers and plot data. Node 24 ladder and the 75 workflow UI checks passed. |
| Open | 61327b4be | The integrated local comparison retained rendered cells, headings and plot geometry. Native scrolled plots, chart readouts, text and boundary differences, final release checks, live verification and the private comparison document remain open. |

From app with Node 24 run node scripts/test-spider-presentation.ts, node scripts/test-spider-diagram-menu.ts and node scripts/test-spider-views.ts. Use Aside alone with the loopback dev server for scripts/test-spider-views-ui.ts and scripts/test-spidermode-ui.mjs. Keep protected files out of automated fixtures. Use normal sign-in for private verification.

## Typed imports and project updates

| Status | Revision | Evidence and next check |
| --- | --- | --- |
| Done | 5cf36b7b1 | The saved filter caption comes from the name field. The code remains the lookup key. Older imports with only a code retain that code. Reimport from the original to recover the caption. |
| Done | 24720709a, 8e65e9aff | Check the proposed destination code before attaching a new update. In isolated Aside, the original and new updates reopened independently. The new one retained filter captions and comparison curves through reload. The duplicate prompt passed at 1440, 440 and 320 pixels and at double zoom. |
| Done | c4010e2b4, 8e65e9aff | A rejected first save must not report success. From app run node scripts/test-save-result.ts and node scripts/test-settings-alias.ts. Settings passed 68 checks and lower panes passed 105. |
| Done | 3ebf7b3e7, 7782804e5 | F14 and F80 loaded their TSX modules with HTTP 200 in Aside. The plan UI test uses the typed locales. Dashboard passed 1678 checks and Gantt lower panes passed 105. The local deployment suite passed 501 on the integration. |
| Done | 4d1286762, e2a9fe949 | Save persists the current version. New update creates another version. The demo test checks the edited duration after redo and save, then checks both version IDs. Save and undo passed 82 unit checks and the Aside walkthrough. |
| Done | 0924ed6a4, 11010aa55 | Welcome mounts with the toolbar even when WindowHost is delayed. The regression holds that request, checks keyboard focus and dismissal, then reloads the existing demo project. Older cold-start traces with an import before dismissal now diverge on that action. A separate replay prepending only the real dismissal completed all original actions five times. |
| Done | e2c6126d2 | Maximizing Activity Details hides the main pane. Inspector Help now renders in a portal. The focused regression checks both sizes and keyboard restoration. The original failing UI trace completed after an earlier run diverged at a guide button. |
| Done | e3529b005, c7ab061af, 8e44008ab, c5eaa69b5 | Twelve layouts recovered links through collapsed groups. The independent comparison markers now include zero-duration dates. All 132 measured rectangles and diamonds were within three pixels of the reference. The review covered every saved view and default columns, 278 headings, 296 plot samples and 62 swatches. |
| Done | 17c544dfc | A delayed shortcut module lost the previous tab. Record the return target at commit time. Settings and Models returned to Gantt under delay and all 68 Settings checks passed. |
| Done | fd354dce3 | Contain SDPM text before the column rule. The synthetic long-name check failed before the fix and passed afterward. Rules, typecheck, CPM, engine, 105 Gantt pane and 1678 dashboard checks, saved views, clean-room, grid burst, undo and randomized UI passed. The isolated private build and smoke checks passed. |
| Done | d518427e8, 540270b7c | Saved constraint markers line up with the row rule. An isolated Aside test checks all 66 pixels and the appearance override. |
| Done | c77c0b67f, 190ef40ba, 0535fa152 | Trim empty leading and trailing periods for a saved pair of stepped early and late cost curves without changing their points. Round stroke ends only in SDPM. Tests cover zero and incomplete series, and both appearance modes. |
| Done | 95cf55a98, 061271883, 19d8d24e5 | Resource assignments use the activity comparison dates. Projection of 19 matched assignments was within half a pixel of the reference. Synthetic Aside rendering checked current and comparison dimensions and nested theme colors. The private overlay built and passed isolated smoke checks. |
| Part open | 19d8d24e5 | Recheck clipping across authorized references in an isolated profile after normal sign-in. Verify hidden plot readouts, ruler and marker edges, typography and the native diagram menu. Deployment and final live comparisons remain on hold. |
