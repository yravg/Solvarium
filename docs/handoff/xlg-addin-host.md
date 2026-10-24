# Handoff: Solvarium for Excel, the add-in host (live state)

Roadmap: `docs/plans/xlg-addin-host.prd.md`. Canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo. Other PRDs:
`docs/plans/excel-gantt-studio.prd.md`, `xlg-field.prd.md`, `xlg-contract.prd.md`, `xlg-rates.prd.md`.

Coordinator: the Claude Code session of 2026-10-24 (owner request "build what is on the canvas"). It owns this file;
builders report to it and it updates the table.

| Step | Card | Builder / worktree | State | Evidence |
|---|---|---|---|---|
| Host F144, ribbon registry | XLG-231 | coordinator, main | done | a36449ad, e3be307d; test:xlhost 33/33, test-xlhost-ui.mjs all 96 commands open (71 built) |
| F114-F117 by command | XLG-232 | sync / vessels / reports builders | done | F114 7524c4db, F116 2471ca36, F117 7b9fce41; F115 opens as written |
| Sync + Workbook panes F145-F151 | XLG-233 | `xlg-sync`, `E:/devSchedule/wt-xlg-sync` | done | 458bc83b, 7524c4db, c6910d36, 2c35c730 (RS-XLG.24), 6dade286; xlg 51, xlg-book 23, book-ui 21 |
| Scenario + vessel panes F152-F158, Rust | XLG-234 | `xlg-vessels`, `E:/devSchedule/wt-xlg-vessels` | done | 7b9fce41 (RS-XLG.25), 4fda6b91, 60c7ca0b; test-xlg-vessels 50, vessels-ui + host walk ok |
| Report panes F116 cmd, F159-F160 | XLG-235 | `xlg-reports`, `E:/devSchedule/wt-xlg-reports` | done | 2471ca36, 75483a1e; test:xlg-reportpanes 42, reportpanes-ui 17, host walk ok |
| Row 14 F137-F139 | XLG-236 | `xlg-r14`, `E:/devSchedule/wt-xlg-r14` | done | 16567749, 5a91e17c (RS-XLG.23), 927103ce, f71fc23d; rules 53 + apply 59, engine-rs green |
| Field cards left open | XLG-237 | `xlg-field`, `E:/devSchedule/wt-xlg-field` | done | 517cfc05, 593e4d70 (RS-XLG.26), d47c95fd, 9298eade (RS-XLG.27), 7e976474, 0793767d (XLG-135), f7220f22 (XLG-108, RS-XLG.28); test-xlg-std 159, test-xlg-field-ocr 20 |
| Demo projects + gates | XLG-238 | `xlg-demos`, `E:/devSchedule/wt-xlg-demos` | done | 81b9ded4, 6ec877ef, 649855f4; test:xlg-demos 32; test-xlg-addin-ui 4 demos x 96 = 384 ok |

Open questions (owner): XLG-108 OCR needs a new dependency (tesseract.js), yes or no; XLG-135 Gantt row marker waits until the session holding uncommitted GanttTab.jsx work commits.
Known failures: none. Full gate 2026-10-24 on 7e976474: 438 of 441 under parallel load; alerts (libuv assert on Windows), nfr-gates and transport-client pass when run alone.

Known shortcuts: bar-only push leaves a 1-2 working-day shift in about 3.5 % of cases (link point on a non-working day, lag 0); XLG-123 write-back matches a book row only when its No equals the activity ID; a F145 cross rule matches the first platform code in a bar label; the engine CSV export (engine.js, frozen) does not use the shared csvCell injection guard; weather import is pasted text only.

Acceptance 2026-10-24 on 7e976474: test-xlhost-ui 100 of 100 commands built, all passed; test-xlg-addin-ui 4 demos x 96 = 384 ok, 0 errors; engine-rs all green (RS-XLG.23-27); vite build ok; singlefile size ok.

Round 3 (2026-10-24, owner approved): XLG-135 Gantt marker (late against the project data date; the F129 list uses today) and XLG-108 OCR (tesseract.js 7.0.0 lazy chunk, pdf.js render, blank pages dropped, signature ink only, every value to Review to confirm, alert and no OCR when the engine cannot load; shortcut: one text zone per page, no per-form zone maps). Acceptance on 93b9a738: full gate -j 8 441 of 442 (ws-c01 timing, passes alone), host walk 100/100, four demos x 96 ok.

Owner decisions open: (1) the CSP in deploy/serve.mjs blocks the tesseract CDN worker and wasm, so OCR on the VPS always falls back to the alert: allow cdn.jsdelivr.net plus wasm-unsafe-eval, or self-host worker, core and eng.traineddata; (2) about 30 tracked files (xlg samples, demos, field tests, goldens) carry design-board codes such as a KES-, OPB-CA- or C29xx document code and a vessel name; if real client data, replace with synthetic codes and add to test:no-client-codes (history rewrite needs the owner).

Next step: owner answers (1) and (2). Other checkouts need npm install for tesseract.js (done in E:/devSchedule/Solvarium).
