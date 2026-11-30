# Third-party product names in user-facing text (pre-mortem E1)

Suite: `npm run test:product-names` (`app/scripts/test-product-names.mjs`). It reads comment-free string literals and JSX text under `app/src` (not `engine/`, not tests) that contain a space and a product name. A hit is ALLOWED when the string is about a file format, import, export or interoperability (words such as import / export / file / format / XER / XML / JSON / workbook / convert, or a `.xer`-style extension); every Excel hit is allowed (nominative: the file type and the app the user opens). Everything else is FLAGGED. The committed baseline `app/scripts/product-names.baseline.json` lists the FLAGGED strings; the suite fails on any new or more frequent FLAGGED string and the baseline may only shrink (`node scripts/test-product-names.mjs --update` refuses to grow it). `--report` prints counts and every FLAGGED string.

Limit: the scan is lexical. It does not read a string built from pieces, and it counts internal agent prompts and test-fixture-like strings in `src/` as user-facing.

## Counts (string hits, after the label fixes below)

| Product | Allowed | Flagged |
|---|---|---|
| Spider (Project) | 269 | 1889 |
| P6 / Primavera | 286 | 504 |
| MS Project / Microsoft Project | 109 | 97 |
| PlanLab | 4 | 60 |
| ALICE | 7 | 51 |
| Acumen / Deltek | 19 | 49 |
| Fuse | 9 | 43 |
| Excel | 320 | 0 |
| Other (Asta, Powerproject, Oracle, Synchro, Procore) | 3 | 8 |

Where the FLAGGED hits sit: `src/i18n/en.js` 53, the other eleven locale files about 100 each, `src/i18n/ws/*` 790, `src/workspace/logic/whatsNew.js` 105 (a What's new entry is public text), `src/agent/*` and `src/workspace/*` the rest.

The bulk is one product decision, not 2,400 wording slips: the app has a "Spider mode" and a "P6 mode" and describes calculation as "Spider minute CPM" and "P6 parity". Calling a mode or a result by a competitor's name is comparative use. It is fine as a statement of fact ("dates match P6") in help or a changelog if it is true and checked; it is the risk when it names our own screens or reads as an endorsement. The owner decides: keep as "compatibility with ..." wording, or rename the modes to neutral names.

## Top 30 FLAGGED strings (src/i18n/en.js, key id : line) and a neutral replacement

| # | file:line | String | Proposed |
|---|---|---|---|
| 1 | en.js:4069 gs.ls.spider | Spider (default) | Resource-aware (default) |
| 2 | en.js:4210 spider.profile_spider | Spider minute CPM | Minute-grid CPM |
| 3 | en.js:4211 spider.profile_p6 | P6 options (minute CPM) | Compatibility options (minute CPM) |
| 4 | en.js:4272 spider.kpi_finish_cpm | Spider minute CPM | Minute-grid CPM |
| 5 | en.js:4228 spider.view_rsc | Spider RSC | Resource-constrained schedule |
| 6 | en.js:4293 spider.level_caret_title | Spider RSC options | Levelling options |
| 7 | en.js:4308 spider.level_clear | Clear the Spider plan | Clear the levelled plan |
| 8 | en.js:4313 spider.level_failed | Spider levelling failed: {reason} | Levelling failed: {reason} |
| 9 | en.js:4315 spider.stale_title | Spider view is stale | Minute-grid view is stale |
| 10 | en.js:4317 spider.stale_rebuild | Rebuild Spider view | Rebuild minute-grid view |
| 11 | en.js:4220 spider.updated_view | Spider view updated | Minute-grid view updated |
| 12 | en.js:4372 spider.parity_mode_cpm | Spider CPM | Minute-grid CPM |
| 13 | en.js:550 parity.p6_value | P6 value | Reference value |
| 14 | en.js:1174 quality.p6_constraint | P6 constraint | Imported constraint |
| 15 | en.js:1372 reports.layout_dwts | DWTS P6 schedule | DWTS schedule |
| 16 | en.js:2341 shell.open_parity | Open P6 parity | Open reference comparison |
| 17 | en.js:2936 nav.parity_p6_passed | P6 parity: passed | Reference comparison: passed |
| 18 | en.js:2948 nav.gantt_minute_dates | P6-parity CPM · minute calendars | Minute-grid CPM · minute calendars |
| 19 | en.js:4207 gs.pctType | P6 type: {t} | Percent type: {t} |
| 20 | en.js:2353 shell.sub_risk_acumen | Acumen Risk | Schedule Risk |
| 21 | ws/acurisk.js:5, 6 | Open Acumen Risk / Acumen Risk | Open Schedule Risk / Schedule Risk |
| 22 | ws/acurisk.js:46 | Acumen Risk settings were not saved: {error} | Schedule Risk settings were not saved: {error} |
| 23 | ws/home.js:101 | Acumen Risk: P50 and P80 | Schedule risk: P50 and P80 |
| 24 | workspace/logic/docsHub.js:46 | Spider Gantt parity PRD and map | Resource Gantt parity PRD and map |
| 25 | en.js:2352 shell.sub_assurance_fuse | Fuse | Schedule quality |
| 26 | `--report`, PlanLab (60 hits) | PlanLab ... | Reference result ... (family: PlanLab is a reference product in parity texts) |
| 27 | `--report`, ALICE (51 hits, mostly `src/analysis/alice`) | ALICE parity ... | Generative-scheduling parity ... |
| 28 | whatsNew.js (105 hits) | entries naming Spider / P6 modes | review each: keep as fact ("matches P6 dates") or neutral |
| 29 | agent/dcma.js | resource-critical (Spider RSC) | resource-critical (resource-constrained run) |
| 30 | agent/controlChat.js | Spider project: these figures come from the day-grid CPM ... | Minute-grid project: ... |

Rows 26-30 are described by family, not line: the suite's `--report` prints the exact file | string for each. Rows 1-12 and 18 need a test update (`test:spider-ui`, `test:spidermode`, `test:p6mode` assert some of this text and keys) and a decision on the mode names first, so they were not changed.

## Fixed in this change (English only, pure labels, no test asserts the old text)

| Key | Before | After |
|---|---|---|
| risk.acu_title | Acumen Risk run | Schedule risk run |
| risk.acu_run_failed | Acumen run failed: {error} | Risk run failed: {error} |
| risk.acu_run | Run Acumen risk | Run schedule risk |
| gs.ls.p6 | P6 elbow arrows | Elbow arrows |
| gs.bandColors | P6 band colours by level | Band colours by level |
| spider.columns_hd | Spider columns | Float and drag columns |

Left for later (needs an owner choice): the sub-tab `shell.sub_risk_acumen` and the `ws/acurisk.js` title still say "Acumen Risk", so the Risk screen shows both names until rows 20-22 change together.

## Other locales (not touched)

`src/i18n/{ar,bn,es,fr,hi,id,ja,pt,ru,ur,zh-CN}.js` hold about 100 FLAGGED strings each (71 in `id`), and the `src/i18n/ws/*` window files hold 790 in their `en` and `id` columns. The six changed keys above keep their old text in those locales until a translator updates them.
