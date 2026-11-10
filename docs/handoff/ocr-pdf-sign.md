# Handoff: OCR, PDF editor and sign-off (reuse, do not rebuild)

Trigger (owner, 2026-11-10): close the "partly done" gaps of the workflows wave (no OCR in the Home chat, an approval cannot reach
another person) with existing open-source tools, tailored only where our work needs it. Owner added: the OCR must be able to improve
periodically from other codebases / agents.

## What was looked at

| Project | Licence | Verdict |
|---|---|---|
| tesseract.js (already a dependency, XLG-108) | Apache-2.0 | In use. The Home chat now reaches it. |
| storytold/pdfcraft | Apache-2.0 | Take: PDF editor window, mounted like GridCraft (pinned, unmodified, wasm). Alpha upstream. Its Scan & OCR is on the OCR watch list. |
| Stirling-Tools/Stirling-PDF | MIT core + proprietary directories | Skip: a server application, overlaps PdfCraft. Watch list only (MIT part). |
| docusealco/docuseal | AGPL-3.0 + additional terms | Take as a separate, unmodified service called over its API. No code copied in. Embedded signing form is a paid feature: the signer follows an e-mailed link. |
| OpenSignLabs/OpenSign | AGPL-3.0 + restricted directories | Skip: same job as DocuSeal, heavier to run. |

## Order

| Step | State | Evidence |
|---|---|---|
| OCR-01 a scanned PDF is read in the Home chat | done | below |
| OCR-02 periodic OCR update: watch list, accuracy benchmark, a pull request only when accuracy goes up | built, first CI run not seen | below |
| PDF-01 PdfCraft window F199 (pinned release, unmodified) | built | below |
| SIGN-01 DocuSeal service for sign-off sent to another person | open | owner still to say what is signed (document signature or a recorded yes / no) |

## OCR-01 (2026-11-10)

- `io/pdfText.js` `pdfToText`: the text layer first; a PDF with none goes to `io/fieldPdf.js` `ocrText` (browser only). Every caller gains it:
  Home chat (`agent/contextRead.js`), the schedule builder and the new-schedule PDF seam.
- The result carries `ocr { confidence, lowPages }`. The chat reference, the note under a rules answer, the block a model reads and the
  letter answer all say the text is OCR, how confident, and which pages are under 70 %.
- Engine files are self-hosted: `app/scripts/ocr.pin.json` (engine, core, English model with integrity hash, watch list) and
  `app/scripts/ocr-assets.mjs` write `app/public/ocr/` (gitignored). `npm run build` runs it first (`prebuild`, `--soft`: no network means
  a warning, and the app then says OCR could not load). No CDN: this closes owner decision (1) in `xlg-addin-host.md` by self-hosting.
- `deploy/serve.mjs`: `/ocr/worker.min.js` gets `OCR_WORKER_CSP` (wasm in the worker only; the app page policy is unchanged).
- Verified: `test:ocr-text` 40 (stand-in engine, in the fast gate and CI); `scripts/test-ocr-ui.mjs` 3 (real engine in Chromium, this
  origin only); by hand on a build served by `deploy/serve.mjs`: a synthetic scanned letter dropped on Home became a document chip and
  "What does this letter ask of us and by when?" answered the letter date and the 14-day due date, all requests same-origin.
- Not done: English only; a % from photos; handwriting; `deploy/deploy.sh` does not warn when `public/ocr` is missing; the string
  `ws.ns.e_pdf_unreadable` still says scanned PDFs are not read (10 locales); the F127 field reader keeps its own zone flow (unchanged).

## OCR-02 (2026-11-10)

- `.github/workflows/ocr-pin.yml`, weekly (Monday 03:00 UTC) and by hand: scores the current pin, installs what is published, scores
  again in the same run, and opens one pull request per candidate (its own branch, nothing overwritten) only when
  `ocr-watch.mjs --judge` says the character error rate fell by at least 0.2 points. A tie or a loss changes nothing. The run summary
  lists the moves and every watched reference that published a release.
- `app/scripts/ocr-bench.mjs`: six synthetic pages (clean, small print, skew, faint, speckle, blur), the real engine in Chromium through
  `ocrText`. Scores compare only within one machine.
- `app/scripts/ocr-watch.mjs`: `cer`, `newer`, `plan`, `judge` (pure, `test:ocr-watch` 18) and the `--latest` / `--apply` /
  `--judge` commands. The watch list in `ocr.pin.json` is where a person or an agent adds a reference (PdfCraft Scan & OCR and
  Stirling-PDF are on it); only engine, core and model move automatically. A change to our own reading code is judged the same way:
  bench before, bench after, `--judge`.
- First use, here: the bench showed the faint page unread (blank check at luminance 128 dropped grey print). Fixed in `ocrText`
  (blank now means nothing darker than 200): 21.91 % -> 5.85 % character error rate, judged adopt. The F127 zone reader keeps 128.
- Open: speckle page 38.9 % (candidate: denoise before reading, as PdfCraft does); the workflow has not run on GitHub yet (it needs the
  repository setting that lets Actions open pull requests).

## PDF-01 (2026-11-10)

- F199 "PdfCraft PDF editor" (palette: pdf, edit pdf, sign, ocr, redact). Upstream PdfCraft runs unmodified in a same-origin frame
  (`pdfcraft/index.html?host=parent`), the same host contract as GridCraft (`pdfcraft:ready / open / save / dirty / failed`).
- No compile: upstream ships its web build with each release. `app/scripts/pdfcraft.pin.json` (tag v0.20.0, commit, asset, sha256) and
  `app/scripts/build-pdfcraft.mjs` download it once, check the sha256, refuse unsafe archive entries and unpack it into
  `app/public/pdfcraft/` (gitignored). The pin lives here, not in Milestone (owner may move it, as for GridCraft).
- Tailored layer (ours): `workspace/logic/pdfcraftBridge.js`. Every save in the editor is a version (V-000 = the opened file, never
  dropped; newest 20 kept); Show reloads a version, Download per version; "Ask about it on Home" attaches the shown version to the chat
  (`chatRefAdd`), where a scan is read by OCR-01. A viewer cannot open or save.
- `deploy/serve.mjs`: `/pdfcraft/` and `/pdfcraft/index.html` get the GridCraft frame policy; nothing else changes.
- Verified: `test:pdfcraft` 40 (pin, archive entries, stamp, bridge, versions, policy, descriptor, catalog, strings);
  `scripts/test-pdfcraft-ui.mjs` 9 in Chromium (missing build message, frame ready, non-PDF refused, PDF opens as V-000 and renders,
  the editor's Save posts `pdfcraft:save` to the window, an unchanged save adds no version, same-origin only, no page error).
- Not proven: a changed save landing as V-001 in the browser (unit-tested only; the walk made no real edit); "Ask about it on Home"
  by hand; the frame under the deploy policy (GridCraft's policy is reused, not walked for this app).
- Open: no ribbon or Home side button (HomeTab.jsx is another session's); strings in English and Indonesian only, as GridCraft;
  `deploy/deploy.sh` does not copy `app/public/pdfcraft` (60 MB wasm) yet; upstream is alpha and shows its own community link in its top
  bar; PdfCraft is not on a weekly pin job yet.

## SIGN-01 (not started)

Needs two owner answers before any work: (1) what is signed or approved (a document signature, or a recorded yes / no on a proposed
schedule change); (2) where DocuSeal runs (a container on the VPS with its own port and SMTP account). DocuSeal stays a separate,
unmodified AGPL service reached over its API; PdfCraft's own Fill & Sign already covers signing a PDF on one's own machine.

Registration (same day, after waves wf-qa and wf-prd released the shared files): `test:ocr-text`, `test:ocr-watch`, `test:pdfcraft` are
npm scripts, CI steps and fast-gate entries; `npm run build` builds the OCR files first; What's new release `ocr-1110` carries OCR-01 and PDF-01.
Not pushed: branch `isonade` is 42 commits behind origin/main and this worktree holds another session's uncommitted Home work, so the
merge to main is left for when that session has committed.

## Finish round (2026-11-10, second pass): what was unproven or undone

| Item | Now | Evidence |
|---|---|---|
| Edited save lands as V-001 in the browser | proven | `test-pdfcraft-ui.mjs` 12: rotate through the editor's command search, Save, V-001 shown, Show V-000 brings it back, V-001 stays |
| "Ask about it on Home" | proven | same walk: the shown PDF is a `document` reference in `state.homeRefs`, tab is Home |
| Editor under the deploy policy | proven | build served by `deploy/serve.mjs`: the app page frames `/pdfcraft/index.html?host=parent`, `pdfcraft:ready 0.20.0`, same-origin only, no policy error |
| Noisy (speckled) page 38.9 % error | 7.8 % | `despeckle` + a second reading of any page under 70 % confidence, the more confident reading kept; bench 4.84 % -> 0.97 % over 7 pages, judged adopt |
| English only | measured, kept | bench gained an Indonesian page: 0 % error with the English model; adding the Indonesian model changed nothing there and made the speckle page worse (38.9 -> 42.2 %), so it is not added |
| `deploy.sh` copies the editor | done | `pdfcraft_output` (source `PDFCRAFT_DIR`, default `$ROOT/pdfcraft`); the OCR files are built inside the image by `npm run build` |
| Stale "scanned PDFs are not read" string | fixed | `ws.ns.e_pdf_unreadable` (English, Indonesian) |
| PdfCraft on a weekly pin job | built | `.github/workflows/pdfcraft-pin.yml` + `scripts/pdfcraft-watch.mjs` (`nextPin`, in `test:pdfcraft` 49): a newer release becomes a pull request only after sha256, the pure suite and the browser walk pass |

Still not proven: neither weekly job has run on GitHub (they need the repository setting that lets Actions create pull requests, and
no `gh` or token exists on this machine to start them); handwriting; a % read from photos; a scan in a language with a non-Latin script.
