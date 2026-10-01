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
  ```

- [ ] `npm run test:engine` reports the j30 optimum 43 and the j12051_2 replay at 227 days.

## 3. Web build

- [ ] `npm run build` ends with `built in` and writes `app/dist/index.html` and `app/dist/assets/`.
- [ ] `app/dist/assets/` holds exactly one `.js` file and one `.css` file. The single-file step needs one of each.
- [ ] `app/dist/data` does not exist. Client schedules never ship in a build.
- [ ] `npm run preview` serves the build at http://localhost:33033.

## 4. Web build: offline check

- [ ] Open http://localhost:33033 in Chrome or Edge.
- [ ] Open the developer tools and go to the Network panel. After the page has loaded, set throttling to **Offline**.
- [ ] Do the next step with the page offline. The Network panel shows no failed request while you do it.
- [ ] On the **Projects** tab, open **Demos** and open **Riverside Depot — new build**. The Gantt tab shows its activities and the KPI tiles show a finish date.
- [ ] Stop the preview server with Ctrl+C.

## 5. Single-file build

- [ ] `node scripts/build-singlefile.mjs ../airl-engine-singlefile.html` prints `wrote ... airl-engine-singlefile.html` with its size in KB.
- [ ] The file is under 2 MB. Write the size in the release notes, so growth is visible from one release to the next.

## 6. Single-file build: offline check

- [ ] Turn off the network on the computer: disconnect Wi-Fi, or unplug the cable.
- [ ] Double-click `airl-engine-singlefile.html`. It opens in the browser from a `file://` address.
- [ ] The page shows no sign-in prompt and no error banner.
- [ ] On the **Projects** tab, open **Demos** and open **Riverside Depot — new build**. The Gantt tab shows its activities and the KPI tiles show a finish date.
- [ ] Create a project, save it, reload the page and open it again. It is still in **My projects**.
- [ ] Turn the network back on.

## 7. Release notes and tag

- [ ] Add the release to `CHANGELOG.md`, with the single-file size from step 5.
- [ ] Set `version` in `app/package.json` to the release number.
- [ ] Commit both files, then tag the commit `vX.Y.Z`. CI runs on tags as well (`.github/workflows/test.yml`).
