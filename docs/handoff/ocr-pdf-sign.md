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
| OCR-02 periodic OCR update: watch list, accuracy benchmark, a pull request only when accuracy goes up | next | |
| PDF-01 PdfCraft window (pin held like GridCraft) | open | |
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
- Verified: `test:ocr-text` 39 (stand-in engine, in the fast gate and CI); `scripts/test-ocr-ui.mjs` 3 (real engine in Chromium, this
  origin only); by hand on a build served by `deploy/serve.mjs`: a synthetic scanned letter dropped on Home became a document chip and
  "What does this letter ask of us and by when?" answered the letter date and the 14-day due date, all requests same-origin.
- Not done: English only; a % from photos; handwriting; `deploy/deploy.sh` does not warn when `public/ocr` is missing; the string
  `ws.ns.e_pdf_unreadable` still says scanned PDFs are not read (10 locales); the F127 field reader keeps its own zone flow (unchanged).
