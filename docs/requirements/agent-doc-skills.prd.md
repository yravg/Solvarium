# Agent document skills: Excel, Word, PowerPoint and PDF from chat, shown step by step (ADS)

- Owner: Enrico. DRAFT 21 Nov 2026. Decisions D1 to D4 below wait for the owner.
- Upstream: https://github.com/anthropics/skills, skills `xlsx`, `docx`, `pptx`, `pdf`. Owner pin `2c5958ec` (6 Nov 2026,
  "Move Office skills to the Apache 2.0 license"). Upstream has moved since: `1780c5e5` (14 Nov, all four skills) and
  `e4bb5d96` (16 Nov, unpack, validate and soffice fixes).
- Speed test: `tools/bench-docskills/` (`run.sh`, `gen.py`, Rust `src/main.rs`). Synthetic files only.

## Problem
The owner wants Solvarium's own chat agent to make and check Excel, Word, PowerPoint and PDF files with the same skills
Claude uses, and to show each skill loading and each step running, the way Claude chat and Claude desktop do. Today:
- Agent sessions on the VPS have the skills (`anthropic-skills:*`) but none of their tools: no LibreOffice, pandoc, qpdf,
  poppler or openpyxl. The skills fail or skip their checks.
- The in-app agent has skills (`agent/skillLab.js`: versions, steps, tools, evals) and a step log (`agent/steps.js`), but
  no document tools, no file results and no way to run a skill's scripts.
- LibreOffice is thought to be slow. The speed test below measures it.

## What upstream is (facts, checked 21 Nov 2026)
- Each skill is a `SKILL.md` of instructions plus Python and JS scripts. The model writes code; the scripts check it.
- LibreOffice does three jobs in them: recalculate formulas and list `#REF!` / `#DIV/0!` cells (`xlsx/scripts/recalc.py`),
  render pages to images so the model sees its output (docx, pptx), and accept tracked changes (docx).
- License: Apache 2.0 at the pin (`skills/*/LICENSE.txt`). We may fork, change and ship them with attribution and a NOTICE.
- Anthropic updates them (two commits in the eight days after the pin). No release tags; we move a pin.
- No Rust port exists. Rust pieces exist: IronCalc (formula engine, also WASM), `gridcraft-calc` (our GridCraft pin,
  already WASM in Milestone `yrm-grid`), office2pdf 0.11 (docx/xlsx/pptx to PDF on Typst, no LibreOffice).
- Anthropic's API can run the same four skills on Anthropic's servers (`container.skills` with the code execution tool;
  files come back through the Files API). Anthropic models only, and the files are made outside our servers.

## Speed test (21 Nov 2026, VPS 4 cores, median of 5)
Files: `plan.xlsx` 5000 rows, about 30 000 formulas (running SUM, IF, VLOOKUP, SUMPRODUCT, one `#DIV/0!`);
`narrative.docx` 26 pages with a 200-row table; `deck.pptx` 20 slides with tables. LibreOffice 26.2.2 (AppImage,
headless). Cold = a new LibreOffice per call (what the skills do today). Warm = one LibreOffice kept running (unoserver);
each warm call includes about 150 ms of Python start for `unoconvert`.

| Job | LibreOffice cold | LibreOffice warm | gridcraft-calc | IronCalc | office2pdf |
|---|---|---|---|---|---|
| xlsx recalc, write values | 2806 ms | 449 ms | 2656 ms (calc 2368) | 1321 ms (calc 1095) | does not calculate |
| docx to PDF | 940 ms | 805 ms | | | 442 ms |
| xlsx to PDF | 1207 ms | 891 ms | | | 1942 ms, formula cells blank |
| pptx to PDF | 1126 ms | 720 ms | | | 450 ms |
| xlsx recalc then PDF | | 891 ms (one call) | | IronCalc + office2pdf 5231 ms | |

Correctness: all four recalcs give the same values (D5001 35000, SUMPRODUCT 87527518, AVERAGE 17501.4964) and find
the one `#DIV/0!`. Page counts match on docx (26) and pptx (20); xlsx differs (LibreOffice 109, office2pdf 132, other
print area). LibreOffice uses fonts with Word's metrics (Carlito, Caladea), so its line breaks match Word; office2pdf
substitutes fonts and wraps differently.

What it says:
1. LibreOffice is slow only when started per call (about 1 s). Kept running, it is the fastest at recalculation and the
   most faithful renderer.
2. Rust renders Word and PowerPoint about 2x faster than warm LibreOffice, but does not calculate and is slower on
   spreadsheets. Its real wins are no 1 GB install and running in the browser (WASM).
3. `gridcraft-calc` is 2x slower than IronCalc on running-total ranges (`SUM(B$2:Bn)`). Report upstream; do not fork.

## Rules
- R1 Document skills only make files. A schedule change from chat still goes through `normalizeArgs` and
  `agent.resolveEditIntent` and the user's Accept.
- R2 Every skill run is visible: which skill loaded, each step with its state and time, each file made.
- R3 Upstream is pinned and not edited. Our changes live in our own layer (same rule as GridCraft).
- R4 Client files stay on our servers unless the owner picks the Anthropic-hosted path (D2) for a project.
- R5 Numbers the agent writes into a workbook equal the numbers GridCraft shows for that workbook.

## Rows
| ID | Requirement | Stage | Status |
|---|---|---|---|
| ADS-001 | VPS agent sessions: LibreOffice headless, pandoc, qpdf, poppler, openpyxl, pypdf, pdfplumber, python-pptx, markitdown, pptxgenjs, docx, sharp installed; one warm LibreOffice (unoserver) as a user service; skills point at it | 0 | missing |
| ADS-002 | Skill pin: upstream skills at a recorded commit with NOTICE and attribution; a sync script and a weekly pin job on the VPS timer (no Actions) that opens one update for review | 0 | missing |
| ADS-003 | Speed test in the repo (`tools/bench-docskills`), rerun on every pin move and LibreOffice update; results kept in this PRD | 0 | done |
| ADS-010 | Document worker on the server: queue, time limit, no network, its own folder per run, warm LibreOffice pool, Rust fast path (render docx/pptx previews with office2pdf) | 1 | missing |
| ADS-011 | Document tools the model calls with typed input (D1): `xlsx.build`, `xlsx.recalc` (lists error cells), `doc.render` (pages to images), `docx.build`, `pptx.build`, `pdf.extract` / `pdf.merge` / `pdf.fill`; each passes the same argument checks as other agent tools | 1 | missing |
| ADS-012 | Spreadsheet values from `gridcraft-calc` (R5), LibreOffice as the check on a pin move; differences reported, not hidden | 1 | missing |
| ADS-020 | Skill Lab: a skill of kind `document` with its SKILL.md text, steps, allowed tools (`tiers.js`) and golden cases (`skillEval.js`); the four upstream skills appear as built-ins | 2 | missing |
| ADS-021 | Chat: "Using skill: Excel report" card when a skill loads, with its steps and tools | 2 | missing |
| ADS-022 | Chat: live step cards per tool call (waiting, running, done, failed; time; short input; output preview), built on `steps.js` | 2 | missing |
| ADS-023 | Chat: file card per result (page thumbnail, size, open, download, open in GridCraft for xlsx, save to project files) | 2 | missing |
| ADS-024 | Cards built from uiux.yraveragehub.io pieces through the vendor pattern (`app/vendor/yravg-b1`), no edits to vendored files | 2 | missing |
| ADS-025 | In the browser, without the server: xlsx recalc and check through the WASM build of `gridcraft-calc`; quick page previews where a WASM renderer is good enough | 3 | missing |
| ADS-030 | Option D2: Anthropic-hosted skills (`container.skills`) per project, off by default, with a notice that files are made on Anthropic's servers | 3 | missing |
| ADS-031 | Evals: one golden case per upstream skill and one per Solvarium report (look-ahead, progress, DCMA, delay narrative); gate before a pin move | 3 | missing |
| ADS-032 | Report to GridCraft upstream: running-total ranges 2x slower than IronCalc (bench file attached) | 3 | missing |

## Open with the owner
- D1 How the model makes a file. (a) Typed tools only (ADS-011): works with every model provider, matches R1, the model
  cannot run arbitrary code. (b) The model writes code that runs in a sandbox, as in Claude: closest to the upstream
  skills, needs a real sandbox. Recommended: (a) first, (b) later behind a switch.
- D2 Anthropic-hosted skills as an option per project? Least work and always current, but Anthropic-only and files leave
  our servers. Recommended: offer it, off by default.
- D3 Which renderer makes the final file: warm LibreOffice (faithful, Word line breaks) for files people keep; office2pdf
  for quick previews only. Recommended as written.
- D4 Python on the server for the upstream scripts, or port the few checks we need to JS / Rust. Recommended: Python in
  the document worker only, ported piece by piece where a test shows a need.

## Not in scope
- Editing upstream skill text. Changes go upstream or into our layer.
- Replacing GridCraft. It stays the place people edit spreadsheets.
- Client files in the speed test or in evals.
