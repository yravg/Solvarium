# Spider Gantt saved views

> Continue prompt
>
> In yravg/Solvarium on yravg/fix-gantt-spider-view, read AGENTS.md and docs/handoff/spider-saved-views.md, then app/src/io/spiderViewSource.ts and app/src/state/spiderView.ts. Compare the saved views in native Spider on an authorized workstation. Start with alternate WBS membership, diagram series and units, then check custom columns. Run the Node 24 and browser checks below. Keep private schedules, paths and captures out of git. Coordinate before editing. Push only this branch. No PR, merge or deploy.

| Status | Revision | Evidence |
| --- | --- | --- |
| Done | 9caf74f2e | Reproduced at / in Chrome at 2040 × 1000. The catalog training demo read the bundled Portuguese JSON. Modes 001 and 005 left the first activity row unchanged. Mode 035 added three panels. |
| Done | b18804e82 | Separate native training modes from demo enrichment. Read the file's table exclusions, layout XML, filter records and alternate activity tree. The second kind-118 tree can be a WBS. Bind it by the saved structure tag and activity membership. |
| Done | b18804e82 | In isolated Chrome at /, compared all 28 Gantt choices against original definitions. Eight other table layouts excluded. Matched names, column order and rendered widths, split settings, scale units, main views and 46 lower panes. Verified return to the first mode, a built-in and Standard. Two filter counts matched independent source counts. |
| Part open | b18804e82 | Native Spider unavailable. No assurance of pixel parity or every chart amount. Only supported filter predicates run. Unavailable comparison, profile and custom values may be blank. The existing display limits for date ranges and panel heights still apply. |
| Open | 9caf74f2e and b18804e82 | Bombadil scripted undo-after-add missed its deadline on both. The changed branch also reported undoRestores in the random run. Investigate the Data grid sequence separately. |

## Source boundary

The public demo and the owner's English schedule are different projects with different activity identifiers. Never overlay their layouts or translate by mode number. The public demo keeps its original labels. Use its Open file .sprj control or the normal import flow to open the authorized English file as a separate project. The browser cannot choose a private disk file automatically. Reimport older saved versions to obtain the newly decoded metadata. No account projects or production assets were migrated.

The optional private test uses the schedule reader and a temporary browser project with API and external requests blocked. It does not exercise the interactive Spider login or the complete import dialog. Use a trusted local Vite server. Keep the source outside the repo. The regression fixtures in git are synthetic.

## Checks

From app/ with Node 24 and Chrome installed run the following commands.

```sh
npm ci
npm run test:rules
npm run typecheck
npm run test:cpm-props
npm run test:engine
npm run test:spider-modes
npm run test:dashboard-panes
npm run test:gantt-lowerpanes
node scripts/test-spider-views.ts
npm run build
SOLV_ACCOUNTS_TAILNET=1 npm run dev -- --host 0.0.0.0 --port 5219 --strictPort
```

In another shell in app/ set UI_URL to the loopback origin on port 5219.

```sh
export UI_URL=http://127.0.0.1:5219
node scripts/test-spider-views-ui.ts
# Optionally set SPIDER_VIEW_FILE to the authorized source file and rerun the previous command.
npm run test:ui-props
```

The targeted checks passed. The build emitted dynamic import and chunk size warnings. The external probe packs for test:sprj-structures and parts of test:sprj were absent. The UI property failures are listed above. Keep project selection explicit unless the owner provides an approved private catalog binding.
