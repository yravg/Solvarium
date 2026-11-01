# GridCraft shared between Solvarium and yraverageMilestone (roadmap)

Goal: one upstream GridCraft (https://github.com/storytold/gridcraft) serves both products. Solvarium keeps its tailored
field and vessel work, links to the Milestone Crafts screen for the full spreadsheet, and takes upstream updates with no rework.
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

1. Milestone holds the only upstream pin. Solvarium never vendors a second copy or a second build.
2. Upstream is not edited. A change we need goes upstream, or stays in our own layer, or is a named patch applied by the build
   and listed in `crafts/NOTICE.md`.
3. Tailored behaviour stays in the host layer and talks to upstream only through its `?host=parent` bridge
   (`gridcraft:ready`, `gridcraft:open`, `gridcraft:save`).
4. A pin update is one change: new commit in `crafts/NOTICE.md` and the build script, rebuild, `tools/crafts.test.mjs`,
   `tools/app-crafts.test.mjs`, `tools/app-grid.test.mjs`, then the Solvarium link check.
5. The `engine-rs` git dependency moves in step with the app pin, or the handoff records why not.
6. ArtCraft name and logos stay out: refer to the apps by name only, as `crafts/NOTICE.md` says.

## Steps

1. Find it. Add `gridcraft` to F127 keywords. Acceptance: palette search for GridCraft lists F127 as well as F115.
2. Link. An "Open in GridCraft" action in F115 and F127 opens the Milestone Crafts screen for the open workbook.
   Acceptance: the patched bytes open in `app=gridcraft`, and a save returns to Solvarium as a reviewed change, never a silent edit.
3. Mapping. Define how a Solvarium project maps to a Milestone `p=` id, and the base URL per environment. Local dev: port 55105.
4. Main app entry. Place GridCraft in the revamp ribbon or rail. The main revamp session owns `Header.jsx` and the ribbon.
5. Upstream check. One command reports pin against upstream HEAD, plus the changes in between. Acceptance: runs in Milestone CI or on demand.
6. First update. Move the pin to current upstream with rule 4.

Order: 1, 3, 2, 5, 6, then 4 with the revamp.

## Open questions

- Owner: XLG-6 "Open in GridCraft" was closed as superseded (`docs/handoff/2026-10-w3.md:957`). The link request reopens it. Treated as reopened.
- Owner: the Milestone GR-04 row in `docs/parity.md` waits on a "Solvarium mount". Is this link that mount, or do you want GridCraft inside a Solvarium window?
- Owner: Milestone is a separate deployed product with its own accounts. Which sign-in applies when a client file crosses to it?
- Client data policy: a client workbook sent to Milestone leaves its Solvarium folder. Step 2 needs an owner decision before real files use it.
