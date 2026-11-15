# Owner step O2: our P6 demo files in licensed P6 25.12 (T-DEMO-02)

Plan: `docs/plans/demo-recreation.prd.md` s. 5-6. These checks prove T1 (imports cleanly) and give `test:demos-parity` (Run C) the
exports it needs for T2 (same dates). Nobody has opened these files in P6 yet; everything below is still to be seen.

## 0. Build the files

```
cd app && npm run demos:build
```

This writes `demos/out/p6/<slot>.xer` (the file to import) and `demos/out/expected/<slot>.dates.json` (Solvarium's dates, the T2
reference). `node scripts/test-demos-clean.mjs` must print `test:demos-clean OK` first; it also confirms the bytes equal the pinned
`demos/expected/p6-sha256.json`, so the file you import is the one the gate checked.

## 1. Per slot, in P6 25.12

Do one slot at a time, in a scratch EPS node (for example `Solvarium demo check`).

1. **Import.** File > Import > Primavera PM - (XER) > Project. Pick `demos/out/p6/<slot>.xer`. In Import Project Options set
   Import Action **Create New Project** for every project in the file and the scratch EPS node as the target. Leave the global data
   (calendars, resources, roles, codes, UDFs, currencies) on the default action. Finish the wizard.
2. **Save the import log.** When the import ends P6 shows its log: save it as `demos/owner-checks/<slot>/import-log.txt`. Note any
   error or warning about the file's content in `demos/owner-checks/<slot>/notes.md` exactly as P6 words it.
3. **Schedule.** Open one project of the slot (alone). Tools > Schedule (F9). Keep **Current Data Date** as P6 shows it: it is the
   file's own data date (table below). Schedule. Repeat for each project of a multi-project slot, each opened alone with its own data date.
4. **Export.** File > Export > Primavera PM - (XER) > Project. Select the scheduled project(s) of the slot and export to
   `demos/owner-checks/<slot>/scheduled.xer`.

Report errors as they are; do not edit the file to get past one.

| Slot | Projects | Activities | Data date (file) | Solvarium finish (latest) |
|---|---|---|---|---|
| p6-01 | 1 | 131 | 2026-06-04 08:00 | 2028-12-01 17:00 |
| p6-02 | 1 | 15 | 2026-02-27 08:00 | 2026-04-16 17:00 |
| p6-03 | 3 | 80 | per project, 2026-05-04 .. 2026-05-25 | 2027-05-21 17:00 |
| p6-04 | 1 | 15 | 2026-02-20 08:00 | 2026-03-31 17:00 |
| p6-05 | 1 | 15 | 2026-02-16 08:00 | 2026-05-07 17:00 |
| p6-06 | 1 | 132 | 2026-01-12 08:00 | 2028-03-09 17:00 |
| p6-07 | 1 | 15 | 2026-03-06 08:00 | 2026-04-30 17:00 |
| p6-08 | 3 | 80 | per project, 2026-06-30 .. 2026-09-02 | 2027-05-14 17:00 |
| p6-09 | 1 | 132 | 2026-07-13 08:00 | 2028-11-20 17:00 |
| p6-10 | 1 | 15 | 2026-02-27 08:00 | 2026-04-17 17:00 |
| p6-11 | 4 | 60 | per project, 2026-02-02 .. 2026-07-17 | 2026-09-24 17:00 |
| p6-12 | 1 | 15 | 2026-02-12 08:00 | 2026-04-22 17:00 |
| p6-13 | 48 | 2,254 | per project, 2026-01-29 .. 2027-03-17 | 2029-07-19 17:30 |
| p6-14 | 3 | 83 | per project, 2026-02-17 .. 2026-08-10 | 2027-09-10 17:00 |

Per-project data dates and finishes: `demos/out/expected/<slot>.dates.json` (`projects[].dataDate`, `projects[].finish`).
For p6-13, scheduling all 48 projects alone is long: start with three (one 5-day, one 4x10, one 7-day calendar project) and report.

## 2. What we compare (Run C, `test:demos-parity`)

- T1: the import log has no error and no warning about the file's content.
- T2: for every activity (matched by project short name + activity ID), P6's Start and Finish after F9 equal the `start` / `finish`
  in `demos/out/expected/<slot>.dates.json` within **1 minute**. Started activities compare the actual start; completed ones the actual finish.

## 3. Things the generator assumed (watch for them in the log)

- Header version `24.12` (`25.12` for p6-13). Solvarium itself warns that this is above its supported v7-v23 range; P6 should not.
- Only the columns the slot's original filled are written (plus progress / constraint columns where our progress needs them). We
  assume P6 25.12 accepts an XER whose tables carry fewer columns than its own export.
- Values whose layout was guessed without a P6 sample: `TASKRSRC` `target_crv` / `remain_crv` / `actual_crv` (p6-13), `UDFTYPE`
  `indicator_expression` / `summary_indicator_expression`, `SCHEDOPTIONS.LevelPriorityList`, `THRSPARM.thresh_field_name` (one
  `cost_var`), indicator UDF values in `udf_text` (`Green` / `Blue` / `Red`), risk probabilities as small integers.
- References P6 does not export in a project XER: `RSRC.user_id`, `RSRC.shift_id` (p6-13), `WBSRSRC_QTY.wbsrsrc_id`, and the
  project node's `parent_wbs_id` (an EPS id).
- WBS summary activities (p6-06, p6-13) carry an SS link from the first and an FF link to the last activity of their WBS.
- SF links run only between activities already chained by FS logic, and cross-project links finish a week before their successor,
  so neither should drive a date.

## 4. Spider

Waits for owner step O1: save an empty project from licensed Spider as `demos/templates/spider-blank.sprj` (and say which Spider
version). Until then `demos/lib/spidergen.mjs` refuses to build and `test:demos-clean` skips the 38 Spider slots.
