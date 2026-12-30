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

| Run | Wall time | Result |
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

Local evidence is under `~/handoffs/solvarium-focused-ui-340/`. The first samples are in `public-timing.jsonl`. The corrected cold run, warm repeat and teardown are in `current-base-aside.jsonl` at `f247f85aaf902ceb72a1b261d5cb19ca6f6eac84`, based on main `61b6798391ac`. The post-PR #313 replay is in `latest-main/aside.jsonl` at `983fcb54b54c59e047a7179dee9eee3c42b8974e`, based on main `5f4dcbecb`. Keep the private summary local.

A mismatched expected SHA exited before preview startup. An earlier watch process lingered after its browser and listener closed. The CLI now closes its input and explicitly exits after resource cleanup and output flush. The corrected replay produced distinct run IDs and result directories before the verified shutdown. Both runs had zero console or page errors, no blocked outbound requests and zero measured shell gap, overlap and overflow.

## Release boundary

The fast loop covers a development preview on synthetic data. Home retains the normal test, production build, integration and authenticated deployment gates. Use PR #310 and the catfish handoff for its release checks and separate live timing. Browser emulation covers the listed viewport sizes. A physical phone and a live private account are outside this check.

On main `5f4dcbecb`, the Node 24 design-token, structural rules, typecheck, CPM and engine checks passed. Eleven focused suites passed serially through `test:fast`, including the PR #313 DOM fixture with the documented external `SOLV_JSDOM` dependency. The production build and 128-page docs build passed with the existing Vite warning for chunks above 800 kB. Logs are in `~/handoffs/solvarium-focused-ui-340/latest-main/`.

Catfish's earlier full fast run logged 846 of 852 passes before the final shell repairs. Catfish then ran the changed suites, the six failure checks including HTTP-only v1.5.0 readiness, and the strict Aside property replay as part of PR #310. See `~/handoffs/solvarium-shell-338-339/logs/`. Item 340 did not repeat the full fast or property sweeps after those checks. Home retains those release gates.
