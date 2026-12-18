# F199 — PdfCraft PDF Editor

## What it is for

Open, read, annotate, fill, sign, redact, or OCR PDF documents locally inside your browser using **PdfCraft**—with nothing leaving your machine—and save edited PDFs as tracked project versions.

## When a planner uses it

- Marking up a printed Gantt PDF, site drawing, or signed change-order attachment directly inside Solvarium.
- Redacting confidential commercial rates or running local OCR on scanned field reports without uploading files to external web services.
- Saving annotated PDF revisions with **`Ctrl+S`** so they stay linked to the project review workflow (**`F200`**).

## Step-by-step

1. Open **`PdfCraft PDF editor (F199)`** via **`Ctrl+K` → `F199`**.
2. Click **`Open PDF`** and select a local `.pdf` file.
3. Use the embedded editor toolbar to comment, highlight, fill forms, sign, redact, or run OCR.
4. Press **`Ctrl+S`** inside the editor to save your edits as a new version in Solvarium.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **External PDF Markup Tool (Bluebeam / Acrobat)** |
| MS Project | **External PDF Reader / Markup** |
| Spider Project | **External PDF Viewer / Editor** |

## Common problems

- **"The PDF editor is not built on this server."** Run `node scripts/build-pdfcraft.mjs` in `app/` and reload to install the local PdfCraft bundle.
- **"A viewer cannot open or save documents here."** Switch to a planner/editor role (in **`F74`** or **`F205`**) to edit and save PDF versions.
