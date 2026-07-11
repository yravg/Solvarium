# Data import and export formats

_Started 2026-07-10 06:53 UTC_

---

## User

Have XER/CSV/psplib data  import (I don't know , or exporting the leveled schedule as a table/.xer/csv

I'm not sure what type of psplib data that you use ? .sm, .json or what and from wh ich link ?

Please give reference to where to download it. For example I would like to check the j12051_2.sm file

Not sure how to get the .csv for the psplib data?
Or do you have the parser to make it .csv or make it .xer ?

## Assistant

_[tool: list_files]_

_[tool: read_file]_

_[tool: read_file]_

_[tool: grep]_

_[tool: grep]_

_[tool: read_file]_

_[tool: web_search]_

_[tool: grep]_

_[tool: read_file]_

_[tool: read_file]_

_[tool: read_file]_

Now I'll add PSPLIB `.sm` import + CSV/XER export. Reading the exact spots I need to edit:

_[tool: read_file]_

_[tool: web_search]_

_[tool: read_file]_

_[tool: read_file]_

_[tool: str_replace_edit]_

_[tool: dc_html_str_replace]_

_[tool: dc_html_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: dc_js_str_replace]_

_[tool: ready_for_verification]_

Done — the app now handles all of this directly:

**Your questions:**
- **Format:** PSPLIB ships plain-text `.sm` files (single-mode RCPSP) — exactly what your `j12051_2.sm` is. There is no official JSON or CSV.
- **Where to download:** the official library is at the Project Scheduling Problem Library (PSPLIB) site — om-db.wi.tum.de/psplib — which provides benchmark instances for single-mode, multi-mode, and other project scheduling problems. Under "single mode data sets" grab `j30.sm.zip` … `j120.sm.zip`; `j12051_2.sm` = j120 set, parameter combination 51, instance 2. (My built-in j30/j120 chips are `j301_1` and `j1201_1` from those same zips.)
- **CSV/XER:** PSPLIB doesn't provide them — so I built the converter into the app.

**New in the app (header):**
- **⬆ j12051_2** chip — your uploaded file is auto-loaded and parsed (122 jobs, 4 resources, caps 14/15/15/15). Run Level/Optimize on it like any dataset.
- **＋ .sm** chip — import any other PSPLIB single-mode file from disk (clear error message if it's a multi-mode `.mm`).
- **⤓ CSV** — one table: activities, preds, resource demands, CPM ES/EF/LS/LF, float, leveled start/finish, delay, plus capacities.
- **⤓ XER** — minimal Primavera P6 file (calendar, WBS, tasks, links, resources, assignments), dates mapped from day 0 = Mon 2026-07-13.

Caveat: the XER is a minimal hand-rolled export — if your P6/viewer rejects anything, tell me the error and I'll adjust the tables.

