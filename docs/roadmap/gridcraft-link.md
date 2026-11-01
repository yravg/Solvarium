# GridCraft shared between Solvarium and yraverageMilestone (roadmap)

Goal: one upstream GridCraft (https://github.com/storytold/gridcraft) serves both products. Solvarium keeps its tailored
field and vessel work, mounts the full spreadsheet in its own window, and takes upstream updates with no rework.
Live state: `docs/handoff/gridcraft-link.md`.

## What exists

| Layer | Where | Owner |
|---|---|---|
| Main GridCraft: upstream app, unmodified, pinned | Milestone `crafts/NOTICE.md`, built by `tools/build-crafts.mjs`, mounted at `#/crafts?p=<project id>` | Milestone |
| Grid engine crates: `gridcraft-calc`, `gridcraft-xlsx` | Milestone `engine-rs` crate `yrm-grid`, git dependency pinned to a commit | Milestone |
| Tailored for Solvarium: add-in ribbon and panes | Solvarium F144 host, `app/src/workspace/xlhost/ribbon.js`, canvas XLG | Solvarium |
| Tailored for Solvarium: DPR templates, coded tables, Review | F127, `app/src/io/fieldXlsx.js`, `docs/plans/xlg-field.prd.md` | Solvarium |
| Tailored for Solvarium: workbook view | F115, `xlgView.js`, read-only by design | Solvarium |

The tailored code contains no upstream GridCraft source. It is a Solvarium reader and viewer. An upstream update therefore cannot
overwrite it, and it does not gain upstream features by itself.

## Rules

1. Milestone holds the only upstream pin. Solvarium builds from that pin and never commits upstream source or output.
2. Upstream is not edited. A change we need goes upstream, or stays in our own layer, or is a named patch applied by the build
   and listed in `crafts/NOTICE.md`.
3. Tailored behaviour stays in the host layer and talks to upstream only through its `?host=parent` bridge
   (`gridcraft:ready`, `gridcraft:open`, `gridcraft:save`).
4. A pin update is one change: new commit in `crafts/NOTICE.md` and the build script, rebuild, `tools/crafts.test.mjs`,
   `tools/app-crafts.test.mjs`, `tools/app-grid.test.mjs`, then the Solvarium link check.
5. The `engine-rs` git dependency moves in step with the app pin, or the handoff records why not.
6. ArtCraft name and logos stay out: refer to the apps by name only, as `crafts/NOTICE.md` says.

## Owner decisions 2026-11-01

- Mount GridCraft inside a Solvarium window. Solvarium builds the upstream web app from the pin Milestone holds, output gitignored, never committed. This replaces the earlier "link to Milestone Crafts" plan and closes Milestone GR-04 when built.
- Updates work like oyenza-studio `.github/workflows/ytdlp-pin.yml`: a weekly and on-demand job moves the pin and opens or updates one pull request; merging it is the whole update; closing it skips that version.
- Same sign-in between Solvarium and Milestone.
- Client workbooks may go to Milestone.

## Steps

1. Find it. Add `gridcraft` to F127 keywords. Acceptance: palette search for GridCraft lists F127 as well as F115.
2. Pin bot. Milestone `tools/pin-crafts.mjs` plus workflow: reads upstream HEAD, updates `APPS` in `tools/build-crafts.mjs`, `crafts/NOTICE.md` and every `rev` in `engine-rs/crates/yrm-grid/Cargo.toml` together, then opens PR "GridCraft: <sha>" on branch `crafts/gridcraft-pin`. Needs the repo setting that lets Actions create pull requests. Acceptance: a dry run on the current pin produces that three-file diff and PR title.
3. First update. Merge the first bot PR after the rule 4 tests.
4. Solvarium build. A script reads the pin from Milestone `crafts/NOTICE.md` and builds or fetches the web output into a gitignored folder. CSP in `deploy/serve.mjs` allows the frame and wasm. Acceptance: the same commit in both products.
5. Mount window. New feature window hosts GridCraft through the `?host=parent` bridge, opened from F115 and F127. Acceptance: workbook bytes open, a save returns as a reviewed change, never a silent edit.
6. Same sign-in. Shared account between both servers, design first: `server/auth.mjs` has uncommitted work and AUTH-MODE stays internal-only. Acceptance: one login opens both.
7. Cross-product files. Open a Solvarium workbook in Milestone `#/crafts?p=<id>` after sign-in is shared.
8. Main app entry. Place GridCraft in the revamp ribbon or rail, through the main revamp session.

Order: 1, 2, 3, 4, 5, then 6, 7, 8.

## Open questions

- Hosting of the build: compile Rust on each Solvarium deploy, or copy a CI artifact? Recommendation: CI artifact.
