---
name: card-labelling
description: Use when you need a card or tracking code for a change (RS-<AREA>.<n>, ACC-<AREA>.<n>, RS-FLD, F-numbers, T-xx-yy Hub cards, HT-, W-), the next number in an area, a CHANGELOG entry, a commit footer, or a What's new tour entry.
---

# Card labelling

Model: rust-lang/rust tracking issues. **A card is an area and is never renumbered; a change is the area plus the next
running number.** A fix to an area continues its card (`RS-CPM.3` after `RS-CPM.2`), it never opens a new one.

## Which code

| Work | Code | Where the numbers live |
|---|---|---|
| Rust port and its gates | `RS-<AREA>.<n>`: CORE, CPM, AIRL, OPT, WASM, CLI, SPRJ, FLD, FUSE, GATE, SVC, DESK, LAUNCH, UI | `engine-rs/CHANGELOG.md`, one section per area |
| Accuracy / parity against P6, Spider, Fuse | `ACC-<AREA>.<n>` (ACC-P6, ACC-RISK, ACC-FUSE, ACC-DATA, ACC-AIRL, ...) | `git log --format=%B origin/main \| grep "PRD: ACC-<AREA>"` |
| Spider workspace feature | `F<nn>` (F19, F57), shell / utility `U<nn>` | `docs/WORKSPACE.md`, `docs/registry/features.json` |
| Hub board card | `T-xx-yy` (`T-62-01`) | the Hub board; use it in commits when the work has one |
| PRD row | `AREA-NNN` (`RPT-002`, `SCH-014`) | `docs/requirements/` (reference it in the body, the footer takes the card) |
| Help-topic record | `HT-<idx>` | `docs/registry/features.json` |
| Windows gap | `W-nn` | the Windows gap list |
| What's new item | `L-14`, ... | `app/src/workspace/logic/whatsNew.js` |

Pick the most specific code that already exists. A brief that names the code wins. New area only when no card fits; add it
to the README / registry in the same commit.

## Next number

```bash
# RS areas: the last entry of the section is the highest number
grep -n "^- RS-GATE\.[0-9]*" engine-rs/CHANGELOG.md | tail -1
# any area: what landed on main
git fetch -q && git log --format=%B origin/main | grep -o "PRD: ACC-FUSE\.[0-9]*" | sort -t. -k2 -n | tail -1
```

Re-read after every rebase: another agent may have taken your number. A reserved number (a brief says "RS-FLD.5 is
reserved") is skipped. A wave brief may give one code for all its commits; the CHANGELOG still takes the next free number.

## CHANGELOG entry (engine-rs)

One line in the area's section, newest last:

```
- RS-GATE.8 (2026-10-18): <what changed, in plain words>; <evidence: golden file, case and cell counts, JS = Rust on N exports>.
```

Say what equals what and how it was proven (case counts, cells, mismatches = 0). Name nothing from client files. Update the
README crate table cell for the crate (keep other agents' text; on a rebase conflict keep both).

## Commit

- Subject: `<type>(<area>): <what>`, types feat / fix / docs / test / refactor / perf / chore (conventional commits).
- Body: why, how verified (suites, counts). No client names, codes or file names.
- Footer, last lines exactly:

```
PRD: RS-GATE.8

Co-Authored-By: <the attribution line your session instructions give>
```

- `node tools/coord.mjs check --as <you>` first; `git add <named files>`; never `git add -A`, never stash.
- File claims: `node tools/coord.mjs claim --as <you> --area "..." --files "..."`. `--card T-xx-yy` is a local label.

## What's new entry (user-visible changes only)

```bash
cd app
node scripts/whatsnew-add.mjs --release <id> --id L-14 --status new --title "..." --summary "..." \
  --step "F19|f19-cpm-dir|Point at this.|{\"page\":\"cpm\"}" --dry   # drop --dry when it reads right
node scripts/test-whatsnew.mjs
```

`--release-new "id|yyyy-mm-dd|Title"` starts a release. A pure Rust port with equal output is not user-visible: no entry.

## Registry

A new feature or a status change: update `docs/registry/features.json` (`status`, `code`, `tests`), the PRD row, then
`node tools/registry-check.mjs`.

## Done means

- The code is the next free number of the right area, re-checked after the last rebase.
- CHANGELOG line (RS / engine work) or registry record (features) written, README cell kept current.
- Commit footer `PRD: <code>` plus the Co-Authored-By line; no client data in subject, body or entry.
- What's new entry for anything a user can see, `test-whatsnew` green.
