# Spider help topic audit

`help-topic-audit-2026-10-15.md` compares every topic of the real Spider help (679 topics) with the app.

How it was made: `sp_eng.chm` was decompiled with `hh.exe -decompile <dir> sp_eng.chm`; each topic htm was read and checked against the code, the PRDs and `PARITY_RESUME.md`.
Statuses: DONE (with evidence path), PARTIAL, MISSING.

Re-run: decompile the chm again, list the topic files, and re-check each row against the code. When a row is closed, change its status to DONE and add the evidence path so this file stays true.

## Open work after waves A-D

Backlog for the next wave. Row keys are audit idx values in `help-topic-audit-2026-10-15.md`; registry ids are `HT-<idx>`. Totals after the sync: DONE 108, PARTIAL 186, MISSING 33.

**Properties, resources, links (wave B leftovers)**
- Links: extra link columns (197: Notes, Primary, Resource Dependency, State of Switch, Identifier, double-lag columns); Links window with Add / Properties / Delete (205); move activity between phases on the network (195); predecessor / successor diagram create, menus, toolbar (209-212).
- Departments / OBS on the Resource Gantt: 220-223; Resource Gantt resource and group pop-ups (234-235). Wave B menus (214-219) were not clicked in a browser: check them.
- Overtime objects and table (256-259); fixed cost per assignment used in cost (271, stored only); assignment pop-ups (272-273); group of assignments 268.
- Multi-resource and skill assignment tables, Gantt, network, group, pop-up (278-291); team pop-up on the Activity Gantt (298).

**Formulas, markers, risk, dashboard (wave C leftovers)**
- Formula Table, groups, auto-execute, Action > Formulas (344-348); missing functions Contains, FindCharBack, Insert, ReplaceAllChar, date/time and math (350-351).
- 2D-Modeling: baseline frame, deviation colour, Activity Types page (98, 100-103).
- Risk: period editor (445-447, data only); MC Start O/ML/P; distribution properties and multi-project overlay (430-431); trend settings and templates not verified (451-457). Semantics assumed where the help is silent: state effect = added duration on named activities, calendar exception adds sampled duration, trigger bar = weighted mean. Confirm with the owner.

**Group work, access, web, print (wave D leftovers)**
- Merging objects for cost, material and resource centres (9, 10, 151); user fields 'Send whole project' and 'Allow to open portfolio' (619-620); Phases page and Responsible button (616, 619-620); Gantt Managers column (616).
- Resource assignments to projects: dates and float (633); references on phases, resources, materials, cost components (673-674); per-activity message count column (671-672).
- Interactive grids: rights follow the role only (621-623); a user-facing web page still lists only access-code sites (662-664).
- Print: layout right part, last column, diagram pages are labelled only (611-614).
- Export: project-level Full values and Export hidden columns (648-650); MSP 'Spider_Code' user field (651-656).
- Search / replace: backward direction and From cursor (677).
- Real FTP / SFTP transport for distribution, consolidation and upload (615, 617-618, 661): owner decision.

**Never touched by waves A-D**: Section 1 workspace options and Column names page (4, 4b, 5, 7), Section 3 and 4 rows not listed above, reference books without a matching kind (523-576 group, 510-513, 525), Document menus (497-506), reports (463-469, 482-486). Read the audit's MISSING and PARTIAL rows for the full list.
