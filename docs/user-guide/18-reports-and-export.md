# Reports and Export

## Goal

Generate executive and field reports (S-Curves, Earned Hours, Variance/EVA tables, print-ready Gantt PDFs) and export your schedule cleanly to Primavera P6 (`.xer` / `.xml`), MS Project (`.xml`), Spider Project, Excel (`.xlsx`), or Solvarium native (`.slv`).

<img src="images/guide-09-reports-and-export.webp" alt="Export dialog (F12) listing .slv, Primavera XER, P6 XML, MS Project XML, Excel, Spider tables, HTML, SVG, PNG, and PDF">

## Step-by-step

### Part A — Export Schedules (`F12 Export` & `F159 Export center`)

1. Open **`Export (F12)`** via **`File → Export...`**, **`Menus → Project → Export`**, or **`Ctrl+K` → `F12`**.
2. Pick your target format:
   - **`Solvarium (.slv)`** — lossless universal native format (preserves all 10 domains, baselines, risk, and layout).
   - **`Primavera XER (.xer)`** or **`P6 XML (.xml)`** — for client/subcontractor P6 hand-off.
   - **`MS Project XML (.xml)`** — for Microsoft Project users.
   - **`Excel (.xlsx)`** or **`CSV (UTF-8 BOM)`** — for tabular analysis and pivot tables.
   - **`Spider tables (.zip)`** — for Spider Project hand-off.
   - **`HTML (self-contained)`**, **`SVG`**, **`PNG picture`**, **`JPEG picture`**, or **`PDF (pictures of the print pages)`** — for visual distribution and wall plots.
3. Tick **`Check round trip before export`** if you want Solvarium to verify re-import fidelity before writing the file.
4. Click **`Export`** to download the file. Open **`F159 Export center`** to view or re-download recent exports (kept for 90 days).

### Part B — Period Reports, S-Curves & Print Preview (`F47 SolvaReport`)

1. Open **`SolvaReport (F47)`** (`Menus → Reports → Report templates` or **`Ctrl+K` → `F47`**).
2. Use the quick one-click buttons at the top:
   - **`S-Curve XLSX`** — exports planned vs actual/forecast S-Curve data to Excel.
   - **`Earned Hours XLSX`** — exports period-by-period earned hours and productivity.
   - **`Export Starter XLSX`** — dumps a ready-to-share workbook of activities, WBS, and dates.
3. Switch tabs inside **`F47`** for **`Report`**, **`2D report`**, **`Availability`**, **`Aggregate`**, **`Statistics & overload`**, **`Variance and EVA`**, and **`Print preview`** (page size, orientation, margins, headers/footers, and **`Print`**).
4. Click **`Run Batch`** to generate a multi-report pack in one pass, or **`Save template`** to reuse your custom column and period layout next week.

## Common problems

- **Primavera P6 pulls my levelled dates back to unlevelled dates after importing my XER.** In **`F12 Export`**, enable the option to keep levelled starts with Start-On-or-After constraints when exporting to XER / P6 XML.
- **My PDF Gantt cuts off columns on the right.** Open **`F47 SolvaReport → Print preview`**, switch orientation to **Landscape**, choose **A3** or fit-to-1-page-wide scaling, and re-export.
- **I need a 1-page RAG status pack for my project manager.** Switch to **Simple Mode** and open the **Status Pack** tab for an instant 1-page RAG summary with Top 3 Risks, Milestones, inline S-Curve, and 3-week look-ahead.
