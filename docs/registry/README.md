# Feature registry

`features.json` is the machine-readable list of what the product has and what is open. An agent finds a feature here first, then opens its `code` files and runs its `tests`. Checked by `node tools/registry-check.mjs` (`npm run test:registry` from `app/`, part of `npm test` and CI): valid shape, unique ids, status in the allowed set, every `code` path exists, every `tests` entry is a script in `app/package.json`.

## Record fields

| Field | Meaning |
|---|---|
| `id` | Unique. Windows: the workspace id (`F19`, `U04`). Help topics: `HT-<idx>` from the 2026-10-15 help audit. Add PRD-row records as the PRD row id (`RPT-002`). |
| `kind` | `window` (a descriptor in `app/src/workspace/features/`) or `help-topic` (a row of the Spider help audit). |
| `title`, `area` | Name; the workspace category (windows) or `spider-help-s<section>` (topics). |
| `status` | `done` \| `partial` \| `missing` \| `planned`. |
| `spider_ref` | Spider help topic the record answers (string) or null. |
| `prd` | Requirement ids or doc paths that define it (`W-xx` = docs/requirements/spider-windows-gap.md, `ABC-123` = docs/prds/spider-project-gap-audit.md). |
| `code` | Main files (repo-relative). |
| `tests` | npm script names (suites) that guard it. |
| `windowId` | Workspace window id when the record is a window, else null. Topics list the windows they name in `windows`. |
| extra | Windows: `gaps` (`W-xx:open|partial|done`), `help_topics_open`, `basis`. Topics: `gap` (what is missing, from the audit), `size` (S/M/L). |

## How the seed was made (2026-10-16) and what it does not prove

- 105 windows: every `features/F*.js` / `U*.js` descriptor (`code` = descriptor + its window file; `tests` = the `test:ws-*` suites whose file mentions the id).
- 326 help rows: the help audit (static grep audit of sp_eng.chm, 679 topics grouped into rows; N/A rows left out). Status is the audit's DONE / PARTIAL / MISSING. `code` holds files named in the audit's evidence text that resolve to exactly one tracked file. Topics carry no `tests` yet.
- Window status rule: `done` only when the descriptor exists, no row for it in `spider-windows-gap.md` is open, and no non-done help row names it; otherwise `partial`. This is a bookkeeping rule, not a test result: a help row that names a window as the place of an existing part also makes it `partial`. Refine by hand.
- The audit is static and unverified by running the app; the windows-gap statuses are as of 2026-10-13. Treat `done` as "no recorded gap", not "proven".

## Maintaining it

- New or changed feature: add or update its record in the same commit as the code (area rules: `app/src/workspace/CLAUDE.md`). Keep additions in your own block of the file so a keep-both merge stays easy.
- Closing a Spider help gap: change the topic's `status`, fill `code` and `tests`, remove `gap`; update the audit file in `docs/parity/spider-help/` when it exists.
- Counts for STATE.md: `node tools/registry-check.mjs` prints records by status.
