# Focused Aside preview for Solvarium

> **Continue prompt**
>
> In `yravg/Solvarium`, read this handoff and inspect `app/scripts/verify-ui-focused.ts` and `app/scripts/focused-ui-planner-strip.ts`. Recheck the candidate on current `origin/main` using Node 24 and a disposable Aside.app context. Run the planner-strip baseline and corrected edit at the revisions below. Compare the fresh result JSON for layout and diagnostics. Use the existing full release gates for Home integration. Home owns merge and deployment.

| Item | Status | Evidence |
| --- | --- | --- |
| 340 · Focused loop | Implemented | One loopback Vite preview and one disposable Aside browser process per command. Each read gets a new context, document identity and evidence directory. |
| Planner strip | Reproduced and verified | Started at `ed8ede3d60fb0618f12ecc2efa323ce3e8c0a3a3` and alternated only the `WorkflowBar.tsx` patch from `3406923ff9606a3f10f2275f7a4d72af3b7cc726`. |
| Private overlay | Verified in isolation | Installed patch applied to a disposable checkout at PR #310 head `6aa69b86cd1e2d3817336d7821599be82227445c`. Synthetic Riverside only. |
| PR #310 merge and desk release | Merged and desk HTTP verified | First strip commit `5835454a7e9cfc2a1b1c59aae6e1d847d41185b2` at 14:52:50 UTC. PR #310 merged at 15:40:35 UTC as `61b6798391ac56dce583a77eb85d754886a3b9f9`, 47 min 45 s after the first commit. |

## Run a focused case

Use Node 24, install dependencies with `npm ci` in the target's `app/`, and prepare the target's generated WASM package using the normal engine build instructions. From the repo root run:

```sh
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" \
  node app/scripts/verify-ui-focused.ts --revision "$(git rev-parse HEAD)" --watch
```

Use an independently resolved full SHA for a fixed candidate. Omit `--watch` for a one-shot check. The first run includes Vite and Aside startup. Save a source edit and press Enter to run the same case on the warm process. Type `q` to quit. The command exits with the last run's status. To exercise a different checkout, pass `--root /absolute/path/to/source` and that checkout's full SHA. Restart after a revision, dependency or config change. The toolkit can verify an uncommitted edit on the pinned revision.

Node 24 runs both TypeScript files directly. The standard `npm run typecheck` includes them. Use `--case /absolute/path/to/case.ts` for a trusted case module exporting a `verify` function of type `FocusedCase`. Call `inspect(viewport, async ({ page, open, record, shot }) => { … })` for each viewport. Use `open` for document navigation so the runner verifies the response identity. Record observable state via `record` and use `shot` for public synthetic captures. Provide explicit assertions on real rendered content and action results.

Vite uses the property runner's config without hot transport and binds a unique loopback port. The runner invalidates Vite module transforms before each read and keeps its dependency cache and fresh browser contexts inside the command. It verifies the target HEAD, app diff and non-ignored untracked app files before and after each result. It checks each document for the current run's response token. The per-run `result.json` and public captures are written under a newly created evidence directory outside the source tree. `--out` selects the parent directory.

The preview blocks API and private data routes, non-GET/HEAD requests and browser requests outside its own origin. For an authorized private overlay, apply it in a separate disposable checkout and use `--private` with the shipped synthetic case. That mode suppresses screenshots and raw browser diagnostics and records only aggregate counts and the case's sanitized measurements. Keep overlay inputs, cache and logs on the local machine. The source fingerprint covers Git-visible app source. Prepare ignored generated assets and dependencies separately for the target revision.

## Measurement and evidence

The same case detected three stage elements on each of two screens and two viewport sizes before the edit. Each corrected run observed zero. Riverside Gantt had a visible activity row and bar, and the Reports Pack control passed Playwright's actionability check. Measured shell gap, overlap and document overflow were zero at 1440 × 900 and 390 × 844. The private check also opened Simple, selected Full toolbar, opened Settings and checked both removed controls. Private runs used no desk account or project files.

| Typed runner at `ca24992fc` | Wall time | Result |
| --- | ---: | --- |
| Cold start on baseline | 6.610 s | Expected failure with 12 stage elements across four observations |
| Warm source edits | 5.152 s, 5.267 s, 5.209 s | Three passes, each preceded by an observed baseline failure |
| Corrected cold start on exact head | 6.509 s | Pass at both viewport sizes |
| Watch shutdown | 0.084 s / 0.089 s | Exit 0 on the benchmark and exact-head processes after `q` |

| Earlier JavaScript runner | Wall time | Result |
| --- | ---: | --- |
| Public cold start on baseline | 14.999 s | Expected failure, 12 stage elements across four observations |
| Public warm edit 1 | 10.160 s | Pass |
| Public warm edit 2 | 9.571 s | Pass |
| Public warm edit 3 | 11.727 s | Pass |
| Private candidate cold start | 19.123 s | Pass with zero browser diagnostics |
| Corrected public cold start on integrated main | 7.909 s | Pass |
| Corrected public warm repeat on integrated main | 5.860 s | Pass |
| Watch mode shutdown | 0.123 s | Exit 0 after sending `q` with stdin still open |
| Corrected public cold start after PR #313 | 6.026 s | Pass, followed by watch exit 0 |

The warm clock ran from immediately before applying the source patch through receipt of fresh JSON after the Aside assertions and captures. Each warm pass followed a baseline replay that failed on the intended stage assertion. Cold startup began at command launch with installed dependencies and generated engine assets. Setup, review, merge and desk rollout have independent clocks.

For PR #310, the guarded updater installed the merge at 15:42:08 UTC, 49 min 18 s from the first strip commit. Catfish verified the deployed SHA over HTTP at 15:42:42 UTC, 49 min 52 s from that commit and 2 min 7 s from merge. Evidence is in `~/handoffs/solvarium-shell-338-339/live/desk-post-deploy.json`. The owner waived post-deploy Aside for this release. Earlier live Aside captures cover the baseline `ed8ede3d6`.

Local evidence is under `~/handoffs/solvarium-focused-ui-340/`. The typed samples and teardown results are in `typed/benchmark.jsonl`. The first samples are in `public-timing.jsonl`. The corrected cold run, warm repeat and teardown are in `current-base-aside.jsonl` at `f247f85aaf902ceb72a1b261d5cb19ca6f6eac84`, based on main `61b6798391ac`. The post-PR #313 replay is in `latest-main/aside.jsonl` at `983fcb54b54c59e047a7179dee9eee3c42b8974e`, based on main `5f4dcbecb`. Keep the private summary local.

A mismatched expected SHA exited before preview startup. An earlier watch process lingered after its browser and listener closed. The CLI now closes its input and explicitly exits after resource cleanup and output flush. The corrected replay produced distinct run IDs and result directories before the verified shutdown. Both runs had zero console or page errors, no blocked outbound requests and zero measured shell gap, overlap and overflow.

## PR #313 split-ribbon patch replay

The scratch checkout used pre-fix main `61b6798391ac56dce583a77eb85d754886a3b9f9`. The real patch was the app source diff to merged PR #313 `5f4dcbecbc0e0fcd36fd0429daca1177cdf42f32`, implemented in `b60396e2ce37d7f11388c17e21e048218a452435`. This measures replay of an existing patch. Diagnosis, coding, review and desk release have separate clocks.

| Part | Wall time | UTC evidence |
| --- | ---: | --- |
| Shared scratch setup with installed dependencies and WASM copied in | 6.879 s | 16:19:35.482–16:19:42.360 |
| Cold patch to fixed preview | 3.590 s | Verified at 16:19:45.950 |
| Baseline watch warm-up after reverting patch | 3.208 s | Expected failure at 16:19:49.250 |
| Warm patch to fixed preview | 1.941 s | Verified at 16:19:51.191 |

Patch application took 9 ms cold and 10 ms warm. Document loading took 1.236 s cold and 0.900 s warm. Subsequent layout and action checks took 1.032 s cold and 0.748 s warm. The wall measurements also include startup or reload, captures and result writing. With scratch setup charged, cold took about 10.47 s. Warm took about 12.04 s when also charged for reverting the patch and priming the watch process. On an already-running preview the measured patch-to-result saving was 1.649 s.

The 1440 × 900 baseline showed the compact Schedule tools with the full split ribbon absent. The fixed case measured a 98 px high full ribbon alongside the compact controls, with zero overlap, document overflow or browser diagnostics. Selecting Resources kept Home open and exposed the full Resources Dictionary command. Clicking it opened F17.

To replay, create a disposable checkout at the pre-fix SHA and stage its normal dependencies and WASM. Run the focused command with its SHA, `--root` set to that checkout, and `--case` set to `~/handoffs/solvarium-focused-ui-340/typed/toolbar/home-split-ribbon.ts`. Generate the patch using `git diff 61b679839 5f4dcbecb -- app/src`. Use a fresh command for the cold sample. For the warm sample, start `--watch` on the baseline, apply the patch, then press Enter. The same local directory contains `replay.py`, `timing.jsonl` and the before, after and F17 captures.

PR #313's earlier DOM click-to-commit measurements had different boundaries. No matched historical end-to-end baseline or attributable billable-token and weekly quota comparison was available.

## Release boundary

The fast loop covers a development preview on synthetic data. Home retains the normal test, production build, integration and authenticated deployment gates. Use PR #310 and the catfish handoff for its release checks and separate live timing. Browser emulation covers the listed viewport sizes. A physical phone and a live private account are outside this check.

Typed head `ca24992fc` is based on main `5f4dcbecb`. Node 24 design-token, structural rules, typecheck, CPM and engine checks passed. The production build and 128-page docs build passed with the existing Vite warning for chunks above 800 kB. The staged CadCraft assets matched their pin.

The strict property gate passed using the unchanged Bombadil runner against a loopback Vite server and disposable Aside. It completed the entry workflow, strict replays of `navigation-after-notifications.ts` and `undo-after-add.ts`, and a fresh 45-second randomized run. Logs and all three traces are in `~/handoffs/solvarium-focused-ui-340/typed/`.

The bounded full fast run passed 852 of 853 suites, including v1.5.0 readiness with Aside. `pl5-collab` failed the simultaneous edits to different fields of one activity. Its isolated rerun passed all 75 checks with the same code. The full run's nonzero result remains recorded. The Playwright default launch paths for this run forwarded to Aside.app using a disposable browser cache. No release assertions or gates were changed.

### Concurrent record edits

The earlier failure reproduced in the in-memory two-editor fixture when the server clock was held at the current record timestamp. The revision stayed constant across writes. Ana retained the name change with the old duration, while Ed and the server retained the new duration with the old name. Since both writes appeared to share the same revision, the stale write bypassed the merge path. Sole's saved non-browser runs at `3b10b3eda` and `7471083a0` passed. Their browser onboarding failure exercised a different workflow.

Node and Rust now allocate each record's next timestamp under the account write lock. The timestamp stays in ISO format and advances by at least one millisecond when the wall clock repeats or moves backward. The original collaboration assertion still checks convergence. Its regression holds the clock fixed and also verifies that both saves advance the revision. Run it with `npm run test:pl5-collab` from `app/`. The Rust pipeline fixture exercises same-clock guarded PUT and stale-write rejection. Evidence lives in `~/handoffs/solvarium-focused-ui-340/collaboration/`.

The final code at `995a3524364a5484061d36a296c31739936cb5a5` passed all eight Rust pipeline tests, release Clippy and the unchanged full `npm run test:fast -- --jobs 2` gate. All 853 suites passed in 371 seconds, including the collaboration regression, Rust server parity and Aside release readiness. The earlier 852-suite pass count remains in the historical record above. Sole's subsequent fast and full runs at `edcc70924` passed the non-browser collaboration suite. Their separate browser locator timeout provides no matching evidence for the revision collision.
