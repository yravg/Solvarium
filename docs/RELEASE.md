# Release checklist

This checklist produces the two SchedMate builds from a clean clone and checks that each one opens offline:

- the **web build**, `app/dist/`, served by any static host
- the **single-file build**, `airl-engine-singlefile.html`, one HTML page that opens with a double-click

Neither build has the folder library shelf or the dev-server key store of Model setup: both come from the Vite dev-server plugins `app/library.mjs` and `app/modelsetup.mjs` (see `docs/ARCHITECTURE.md`). Do not count their absence as a failure.

Tick every box in order. When a step fails, stop and fix the cause before you continue.

## 1. Clean clone

- [ ] Node.js 24 is installed. `node --version` prints `v24.x`.
- [ ] Clone the repository and open a terminal in its `app/` folder.
- [ ] `npm ci` finishes without errors.
- [ ] `git status --short` prints nothing.

## 2. Tests

- [ ] Run the CI suites listed in section 1 of `docs/TESTS.md` (the "Node job" one-liner runs them all). Each prints its pass count and exits with code 0. `docs/TESTS.md` says what each suite covers.

  ```bash
  npm run test:engine
  npm run test:agent
  npm run test:timeline
  npm run test:xer
  npm run test:spider
  npm run test:xlsx
  npm run test:progress
  npm run test:projects
  npm run test:arcl
  npm run test:agent-sessions
  npm run test:shell
  npm run test:cpm-minutes
  npm run test:server
  npm run test:server-auth
  npm run test:server-ai
  npm run test:server-db
  DATABASE_URL=postgres://... npm run test:server-pg   # the server suites on PostgreSQL (skips with a notice when unset)
  ```

- [ ] `npm run test:engine` reports the j30 optimum 43 and the j12051_2 replay at 227 days.

## 3. Web build

- [ ] `npm run build` ends with `built in` and writes `app/dist/index.html` and `app/dist/assets/`.
- [ ] `app/dist/assets/` holds one entry `.js` file (the one `index.html` names) and one `.css` file, plus the ten locale tables and the Monte Carlo worker as small separate `.js` files. The single-file step inlines the entry, the stylesheet and the import-free locale chunks.
- [ ] `app/dist/data` does not exist. Client schedules never ship in a build.
- [ ] `npm run preview` serves the build at http://localhost:33033.

## 4. Web build: offline check

- [ ] Open http://localhost:33033 in Chrome or Edge.
- [ ] Open the developer tools and go to the Network panel. After the page has loaded, set throttling to **Offline**.
- [ ] Do the next step with the page offline. The Network panel shows no failed request while you do it.
- [ ] On the **Projects** tab, open **Demos** and open **Riverside Depot — new build**. The Gantt tab shows its activities and the KPI tiles show a finish date.
- [ ] Stop the preview server with Ctrl+C.

## 5. Single-file build

- [ ] `npm run build:single` (the one-entry edition; `npm run build` is code-split since T-08-11), then `node scripts/build-singlefile.mjs ../airl-engine-singlefile.html dist-single` prints `wrote ... airl-engine-singlefile.html` with its size in KB and bytes. Regenerate the committed file at every release: it is a build output, so a stale copy ships the previous release's app. Commit the regenerated `airl-engine-singlefile.html` with the release.
- [ ] `SINGLE_DIST=dist-single npm run test:singlefile-size` passes (the same check CI runs after the build). It checks the payload equals the build and the two inline scripts; it prints the size and has no byte limit.
- [ ] Write the size in the release notes, so growth is visible from one release to the next.

### Single-file size

No byte limit since 1 Nov 2026 (owner decision): the size may grow on one condition, that the app stays as fast or gets much faster. Speed is the gate: `test:nfr-gates`, `test:perf-budget`, and first load and tab switch measured before and after a change that adds weight. `BUDGET_BYTES` and `CEILING_BYTES` are gone from `app/scripts/test-singlefile-size.mjs`, which keeps its payload and inline script checks. The About window's size meter keeps the 4.0 MB and 4 MiB marks as reference only.

Owner decision 3 Nov 2026: the single file is 7.1 MB (7,311,932 bytes) and that is accepted. The web build loads Home, the window layer, the help overlay, the command system and the late shell strings with plain `import()` (the 1,300 KB initial-JS plan), and a file:// or offline page cannot fetch such a chunk. So `perf.config.mjs` builds the one-entry edition with `inlineDynamicImports`: every module, the ten locale tables included, sits in the one inlined script, and no locale chunk rides apart any more. `test-store-local-ui` (offline, file://) and `test:reports-offline` pass on it.

| Measured | Bytes | Note |
|---|---|---|
| 1 Oct 2026 | 1,612,494 (1575 KB) | the first budget was this plus about 10 % |
| 3 Oct 2026 | 1,756,456 (1,715 KB) | the Spider engine in the app, the RSC drag worker, the `spider.*` strings of the ten locales and 37 KB more font glyphs |

Why the number is what it is. The web build's entry script is 3.2 MB of minified JavaScript, so the raw single file measured 3,357,054 bytes against the old 2 MB gate. Most of that is real product: the analysis suite (`views/analysis` and `analysis/`, about 48 % of the code), the English and Indonesian UI tables (470 KB), the font subsets for the non-Latin locales (300 KB of base64), React and the importers. Dropping any of it would drop features from an offline file, which must work with no network. So `build-singlefile.mjs` keeps the code and stores it as gzip + base64 (the app script at about 1.5 MB, the ten locale tables at 53 KB, the stylesheet at 41 KB). A 1 KB loader inflates it with the browser's own `DecompressionStream` before the app starts: Chrome and Edge 80, Firefox 113, Safari 16.4 or newer. The inflated bytes equal `dist/assets/index-*.js`, so results are identical, and `test-singlefile-size.mjs` checks that on every run. The locale tables inflate only when that language is chosen.

**Lite edition.** The single file embeds only the entry script, the stylesheet and the import-free locale chunks. Lazy chunks that import other chunks (the workspace windows, the Indicators and Why panels, the versions module) cannot load from a `file://` page and the full set does not fit the ceiling. Each of them sits behind an error boundary (`views/LazyBoundary.jsx`, `workspace/LazyWindow.jsx`) and shows a "could not load" notice instead of a blank page. Anything that must work offline belongs in the entry chunk. The web build loads them all.

Lazy chunks do not help this number. In the web build, splitting the analysis suite into lazy chunks would cut the first download, but the single file must carry every chunk anyway, so its size would not change. Compression is what reduces it. If the size grows a lot:

1. Run `node scripts/test-singlefile-size.mjs` and read "where the bytes go". Find what the change added (a new library, a table, a font).
2. Prefer removing the cause (a smaller dependency, a font subset cut to fewer glyphs, a table split off) over accepting the growth.
3. Measure speed before and after. If it drops, move heavy features to the web build only and say so in the single file's welcome text.

## 6. Single-file build: offline check

- [ ] Turn off the network on the computer: disconnect Wi-Fi, or unplug the cable.
- [ ] Double-click `airl-engine-singlefile.html`. It opens in the browser from a `file://` address and shows the app within about a second (the loader inflates the script first).
- [ ] The page shows no sign-in prompt and no error banner.
- [ ] On the **Projects** tab, open **Demos** and open **Riverside Depot — new build**. The Gantt tab shows its activities and the KPI tiles show a finish date.
- [ ] Create a project, save it, reload the page and open it again. It is still in **My projects**.
- [ ] Turn the network back on.

## 7. Release notes and tag

- [ ] Run `node scripts/release-note.mjs X.Y.Z` from `app/`. It writes `app/release-notes/vX.Y.Z.md` from What's new and sets the version. Edit the note: one bold headline and one plain sentence per change, as people will read it at `/changelog` and in Help. `test:release-notes` refuses a version with no note, and the deploy gate runs it.
- [ ] Add the single-file size from step 5 to `CHANGELOG.md`, which stays the engineers' log.
- [ ] `git status` shows `airl-engine-singlefile.html` as modified (regenerated in step 5) and it is part of the release commit.
- [ ] Commit those files (the note, changelog, `package.json` and the regenerated `airl-engine-singlefile.html`), then tag the commit `vX.Y.Z`. A tag does not start GitHub Actions. The test workflow runs on the pull request that contains the release commit.
