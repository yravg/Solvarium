# PRD: our own P6 and Spider demo projects (T-DEMO-02)

Card: `T-DEMO-02` (follows T-DEMO-01, the eight industry `.sprj` demos, `docs/handoff/industry-demos.md`). Commit footer: `PRD: T-DEMO-02`.
Status: written 2026-11-15. Rebuilt from the chat session's summary, then merged on 2026-11-16 with that session's original draft
(found unpushed in a local clone; its vendor file names were left out). Nothing in it comes from a vendor file.
Research context: the "Solvarium: research and path to US$1M ARR" doc, sections "Open source on GitHub", "Repositories and the paid
service" and "Vendor originals and our recreations, side by side".

## 1. Why

The shipped demo shelf serves the vendors' own sample files (`app/public/uploads/demo-files/{p6-24.12,p6-25.12,spider}` and
`app/public/uploads/spider-demo/`). Oracle and Spider own them. We may use them for our own testing; we may not hand them out as ours.
We want demo projects we own outright, that are at least as rich as the originals and that open and schedule identically in P6, in Spider
and in Solvarium, so a buyer can check the claim themselves.

## 2. Decisions (owner, 2026-11-15)

| # | Question | Decision |
|---|---|---|
| D1 | Licences | App FSL-1.1-Apache-2.0, `libs/` Apache-2.0, enterprise `ee/` commercial. Demo data we create: CC BY 4.0; generator code: Apache-2.0 (original draft). |
| D2 | Vendor originals | Nothing is deleted. The vendor files stay in the private repo for our own gates. They leave the public live site (section 7, Q3). |
| D3 | Demo shelves | Two shelves on the Demos screen: "Solvarium demos" (ours, free to share) and "Vendor originals" (the user opens their own copy). |
| D4 | Vendor originals shelf | The user picks their own copy of an original; the app checks it is genuine (SHA-256 from `demos/spec/`) and shows it side by side with our recreation (counts, coverage, dates). We never ship the original. |
| D5 | Redistributing originals | Only with the written permission of both vendors. Until then, not in any public repo or site. |
| D7 | What we publish | Only our recreations. Users compare by opening their own copy of each original ("bring your own original"). |
| D8 | Standard of a recreation | Feature coverage equal or greater, table by table; 100 % working in P6 25.12 and Spider; 100 % ours (no names, codes, text or structure from the original). |
| D6 | Repos and service | Five repos on the storytold pattern (section 3). Solvarium Cloud is the paid layer. |

## 3. Repos and service (storytold pattern)

| Repo | Visibility | Holds |
|---|---|---|
| `solvarium` | public (FSL) | The app (`app/`), engine, io, the demo generators and `demos/spec/` (counts and hashes only). |
| `solvarium-demos` | public | The generated demo files (P6 `.xer`, Spider `.sprj`), their expected dates and the owner check reports. |
| `solvarium-ee` | private | Enterprise features (SSO, audit, admin, portfolio limits). |
| `solvarium-cloud` | private | The paid layer, like ArtCraft's: hosted AI credits, signed installers and updates, sync, the owner gate, hosted Team / Enterprise. |
| `solvarium-internal` | private | Vendor originals, client fixtures, release keys, owner notes. Never mirrored. |

Prices of the paid layer and every other buyable option: [pricing-catalogue.md](pricing-catalogue.md) (`app/src/billing/catalog.js`).

This repo (`yravg/yravgSolvarium`) stays the working repo until the owner splits it; the split is not part of this card.

## 4. Inventory (counts only)

- P6: 14 files: 13 single-project XER files from P6 24.12 and one compiled XER from P6 25.12 holding 48 projects and 2,254 activities.
- Spider: 38 `.sprj` files (base projects, progress versions `.001`-`.005`, and `_opt` / `_exp` / `_pes` risk scenario files).
- Feature spread across the P6 originals: steps, expenses, risks, activity codes and UDFs all appear; the single files range from 15 to
  132 activities and from 39 to 51 non-empty tables; the compiled file uses 57 tables. Spider originals decode with `io/sprj.js`; some
  families decode with warnings.
- Also in scope: the `T-DEMO-01` industry `.sprj` files, which `io/sprjWrite.js` built on a vendor sample as template; they are rebuilt on
  `demos/templates/spider-blank.sprj` (DEMO-R-005).
- Names, codes, IDs and text of these files are never written into this repo. `demos/spec/` records only what section 6, Run A allows.

## 5. Definition of "100 % working"

A recreated file passes all four:

| Test | Means | Who proves it |
|---|---|---|
| T1 Imports cleanly | Opens in P6 25.12 (XER) or Spider (`.sprj`) with zero errors and zero warnings about the file's content. | Owner (O2), licensed tools |
| T2 Same dates | After scheduling in P6 / Spider, every activity's start and finish equal Solvarium's (P6: ±1 min; Spider: equal minute), or a mismatch certificate in the repo's existing format explains it. Fix the generator or the engine path, never the expected numbers. | Owner exports (O2) + `test:demos-parity` |
| T3 Same standard | At least the original's feature coverage, table by table: every table the original fills is filled; every enumeration value it uses is used; row counts per table >= the original's. | `test:demos-clean` against `demos/spec/` |
| T4 Fully ours | None of the original's text or structure: no string of the original (hash match) and no WBS tree or logic network with the same fingerprint. | `test:demos-clean` |

## 6. Runs

Each run is a separate agent session, in this order, with the owner steps between. Every run follows section 8.

### Run A, spec agent (DEMO-R-001)

- May read the vendor files under `app/public/uploads/demo-files/{p6-24.12,p6-25.12,spider}`.
- Writes only into `demos/spec/` and `demos/lib/fingerprint.mjs`, and only: counts, enumeration codes, feature flags, table and field
  names, SHA-256 hashes. No vendor text, name, code or ID in any file, commit message or log.
- Output per original, keyed by an opaque slot id (`p6-01` ... `p6-14`, `sp-01` ... `sp-38`; the slot-to-file map is the SHA-256 of
  the file, never its name):
  - `sha256` of the file bytes (used by D4 "Open my copy").
  - per table: row count, the fields that carry a value, and per enumeration field the set of codes used.
  - feature flags (calendars with exceptions, resource curves, UDFs by type, baselines, steps, expenses, codes, risks, progress, levelling,
    multiple projects, Spider crews / pools / materials / cost components / performance archive / Monte Carlo / Modes, ...).
  - `strings`: SHA-256 of every normalised (trim, lower case, collapsed spaces) text value of 6 characters or more (names, descriptions,
    codes, IDs), for T4.
  - `shape`: fingerprints of each WBS tree (sorted child-count signature hash) and each logic network (Weisfeiler-Lehman hash, 3 rounds,
    over link type labels), for T4.
- `demos/lib/fingerprint.mjs`: the pure functions that produce `strings` and `shape` from a decoded project (shared by Run A and Run B).
- Gate `test:demos-spec`: every slot present with the fields above; spec files hold no value outside the allowed kinds (a scan for
  non-hex strings outside table / field / enum keys); when the vendor folder is present, recomputing the spec gives the committed one.

Owner step O1 (before Run B): in licensed Spider, create and save an empty project as `demos/templates/spider-blank.sprj`. The current
Spider writer (`io/sprjWrite.js`) copies the blocks it does not decode from its template, which today is a vendor sample; the blank file
makes our Spider files ours.

### Run B, builder agent (DEMO-R-002 to DEMO-R-005), clean room

- Never opens, decodes, prints, greps or diffs anything under `app/public/uploads/demo-files/{p6-24.12,p6-25.12,spider}`,
  `app/public/uploads/spider-demo/`, or their git history. Works only from `demos/spec/` and `demos/lib/`. Invents every name.
- DEMO-R-002 P6 generator `demos/lib/p6gen.mjs`: one deterministic XER per P6 slot (seeded; same seed, same bytes), written with the
  app's own writer (`io/xer.js` `writeXER`). The compiled slot holds the same number of projects and at least as many activities.
- DEMO-R-003 Spider generator `demos/lib/spidergen.mjs`: one `.sprj` per Spider slot, encoded by `io/sprjWrite.js` `encodeSprj` with
  `demos/templates/spider-blank.sprj` as the only template. If that file is missing: finish the P6 part, stop, and ask the owner for O1.
- DEMO-R-004 Solvarium check: every generated file imports in Solvarium with zero `importCheck` errors and schedules; Solvarium's dates
  per activity are written to `demos/out/expected/<slot>.dates.json` (the T2 reference).
- DEMO-R-005 gate `test:demos-clean`: T3 against `demos/spec/`, T4 against `strings` and `shape`, determinism (pinned SHA-256 per output),
  `test:no-client-codes` clean; and `demos/owner-checks/CHECKLIST.md`: the O2 steps per file, with the export to drop back.
- Invented names only: new company, project, place and person names, no real ones, no stems or file names of the originals
  (suggested: `SOLV-P6-01` ..., `SOLV-P6-COMPILED`). A theme may echo an original's sector; its structure may not.
- Also write each P6 project as MS Project XML (`io/mspxml.js`) and P6 XML (`io/p6xmlWrite.js`) where those writers cover it.
- Generated files go to `demos/out/` (gitignored); `npm run demos:build` rebuilds them. They are published in `solvarium-demos` later.

Owner step O2 (between Run B and Run C): import each generated file into P6 25.12 and Spider, schedule it, export the result (XER /
`.sprj`) and any import log into `demos/owner-checks/<slot>/`. Report errors as they are. If P6 24.12 is available, repeat the import for
the 13 single-project files and tick that column in `CHECKLIST.md`.

### Run C, switch-over agent (DEMO-R-006 to DEMO-R-010)

- Same clean-room rule as Run B. Uses only the owner's exports in `demos/owner-checks/`.
- DEMO-R-006 gate `test:demos-parity`: T1 from the import logs, T2 from the exports against `demos/out/expected/`; skips a slot with no export.
- DEMO-R-007 Demos screen: two shelves, "Solvarium demos" and "Vendor originals" (D3), keyboard reachable, labelled, i18n keys.
- DEMO-R-008 "Open my copy": the user picks a file; the app hashes it, matches it to a slot or says it is not a known original; side by
  side with our recreation (table coverage, counts, finish date). The original never leaves the user's browser.
- DEMO-R-009 Never delete vendor files. Every gate that reads them skips when they are absent (CI runs without them). Demo shelf, What's
  new tour, benchmarks and examples move to our files; vendor-parity gates (Spider CPM, RSC, fields golden, EVA, Fuse) stay on the
  originals and skip when absent. `tools/public-export.json` lists the paths a public repo excludes (vendor demo folders, `spider-demo/`,
  client tooling, `ee/`), with a test that the fast gate passes without them; `test-no-client-codes` finds zero vendor names in that tree.
- DEMO-R-010 What's new entry (`node scripts/whatsnew-add.mjs`), `docs/architecture/suites.md`, `.github/workflows/test.yml` and
  `scripts/ci-suites.mjs` for each new suite, `HANDOFF.md` and `STATE.md`.

## 7. Open questions for the owner

1. Is P6 24.12 available for a second import check (T1 on the version the 13 single files came from), or is P6 25.12 enough?
2. Which Spider version do O1 and O2 use? The blank template is tied to it.
3. When do the vendor files leave the public live site (`app/public/uploads/` is served today)? (The FSL future-licence variant is settled as Apache-2.0, D1.)
4. Any sectors you want the invented projects to cover (offshore T&I, EPCI, plant shutdown, building, IT)?

Out of scope: public repo creation and history clean-up, LICENSE files (own card), permission letters to the vendors (owner), taking
the originals off the public live site (owner, deploy).

## 8. Working rules for every run

- `node tools/coord.mjs claim --as <run> --area "T-DEMO-02 ..." --files "..."` before editing; `check` before each commit; release at the end.
- Commit each finished unit; stage only your own files; body ends with `PRD: T-DEMO-02`; on `main` add `Evidence: <command>`.
- No client or vendor names, codes or IDs in any tracked file or commit message (commit-msg hook; never `--no-verify`).
- `engine.js` untouched. No GitHub Actions: a new suite goes on `NOT_IN_CI` in `app/scripts/ci-suites.mjs` (reason: owner 2026-11-15, run locally); the gate is the local run. Report a finished run or a failing gate to the manager
  (`FROM=<run> bash tools/manager.sh "<message>"`).
