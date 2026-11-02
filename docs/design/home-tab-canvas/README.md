# Home tab canvas: source and cloud guide

This folder holds everything a session needs to change the Home tab canvas without the owner's computer. A cloud session starts here. Nothing in this folder is part of the app.

| Path | What it is |
|---|---|
| `project/` | Canvas version 3 as published: boards, `canvas.json`, `home.css`, `img/`, `support.js` |
| `build.mjs` | Writes every board into `project/` |
| `render.mjs` | Renders every board and view to `renders/`, and reports overflow and page errors |
| `reference/milestone/` | Milestone ribbon, top bar and side menu: pictures and `menu-items.md` |
| `b1-src/` | All 69 B1 `*.t1.tsx` sources with their imports, snapshot of `yravg/yravgUI` commit `a86681b5de28c47e14abcb3d55d4caaa3d671593`, `src/` layout |

`project/img/` holds the picture of every placed B1 component, the Solvarium chrome and the Before captures. The running app is not needed for a board change. `npm run dev` in `app/` works if a new capture is needed, and the app uses demo data only.

## Task

Read `docs/handoff/home-tab.md` and do its Next step.

## Start check

1. Run `bash tools/install-hooks.sh`.
2. Run `npm ci` in `app/`, then `npx playwright install chromium` in `app/`.
3. Run `node docs/design/home-tab-canvas/build.mjs`, then `node docs/design/home-tab-canvas/render.mjs`. The last line must read `errs []`. Blocked Google Fonts is the one allowed error: the boards then show a fallback font.
4. Run `git status`. `build.mjs` changes only the date in `project/canvas.json`.
5. Try the `Artifact` tool: `action: "read"`, `url: "https://claude.ai/artifact/2inNPz1osskDWQDcGsmsuA"`.

## Publish

If step 5 works, publish from `project/` to the same URL:

- `action: "publish"`, `url` as above, `root` set to the absolute path of this folder (the one that holds `project/`; the canvas serves only paths under `project/`), `file_path` set to the absolute path of `project/canvas.json`.
- `files`: every changed `.dc.html`, `home.css` and `img/` file, keyed `project/<name>` and mapped to the same relative path. Files left out stay as published.
- Never publish `support.js`. It is the local render harness.
- Any board file you do not change stays as it is.

If step 5 fails, or the tool does not exist, do not stop and do not copy the canvas somewhere else. Commit `project/` and PNG renders of the changed boards in `renders/`, and say in the report: "Canvas version 4 is committed, not published." The owner reviews the PNGs on GitHub. The next session on the owner's computer publishes with the call above.

## Rules this work must keep

These rules live in the owner's private memory, so they are repeated here.

- Format: Main cover, Index of every state, one 1640 px board per state titled `<code> · <name>`. Add every new board to the Index.
- Every rebuilt board has a Before button and an After button.
- Mock-ups keep the real app chrome. Never redraw the title row, tab row, rail or status bar. Use `img/c-*.png`.
- No control is removed for a look. Move it behind a fold or a tab.
- Check each page at 1024 px, with long strings, by keyboard and with no project open.
- uiux assets: template B1, Clean style, Neutral palette. Never re-create a component. Catalogue preview URL: `https://uiux.yraveragehub.io/components/<slug>/preview.html?stage&style=clean&tpl=1`, localStorage `yr-skin=neutral`.
- The left panel is one icon column at the far left, never a second icon strip. A list opens in the left panel, never as a floating window.
- Quick favourites stay on the title row.
- Tokens only, from `app/src/styles.css`. The Milestone palette is not used.
- No client names, codes or file names in any file, picture or commit message. Milestone pictures must keep schedule names masked. Its command palette picture was left out for this reason.
- Commit by path, never `git add -A`, never `--no-verify`. Do not force push.
- The Hub is down: skip board steps. Add a line to `CHANGELOG.md` under `## Unreleased` only when the app changes.
- No app code until the owner approves the canvas.
- End the report with the canvas link, or the GitHub link of the renders if publish failed.
