# Import P6 XER, P6 XML, MS Project & Spider `.sprj`

## Goal

Bring an existing schedule from Primavera P6 (`.xer` or `.xml`), Microsoft Project (`.xml` / `.mpp`), Spider Project (`.sprj` or table ZIP), Excel (`.xlsx`), or Solvarium native (`.slv`) into Solvarium with full WBS, relationships, calendars, and resources intact.

<img src="images/guide-03-import-schedules.webp" alt="SolvaImport Wizard (F16) with 3-step Detect, Map, and Check and import workflow">

## Step-by-step

1. Open the Import Wizard using any of these paths:
   - Ribbon / Menu: **`File → Import...`** or **`Project → Import`**
   - Simple Mode toolbar: click **Import**
   - Command Palette: press **`Ctrl+K`**, type `SolvaImport` or `F16`, and press **`Enter`**.
2. In **`SolvaImport · Import wizard (F16)`**, you are on step **`1 · Detect`**:
   - Click the file picker (or drag and drop your `.xer`, `.xml`, `.sprj`, `.slv`, `.xlsx`, or `.zip` file) or click **Import from text** to paste delimited rows.
   - Solvarium detects the source format automatically and displays activity, relationship, calendar, and resource counts before touching your workspace.
3. Click **`2 · Map`** to review field mapping, WBS hierarchy, and conflict policy (for example, when importing an update or merging into an existing project).
4. Click **`3 · Check and import`** to run pre-import integrity checks (open ends, missing calendars, negative lags, duplicate IDs) and confirm the import.
5. After import completes, press **`F9`** to run the Rust CPM engine and verify dates match your source schedule. Open **`F45 Interchange fidelity report`** if you want a field-by-field import audit.

## Common problems

- **Dates shifted slightly after importing a P6 XER.** Check the project's **Data Date** and **Calculation options (`F110`)** (Retained Logic vs Progress Override, and default calendar hours per day).
- **My `.mpp` file needs conversion.** Solvarium reads MS Project `.xml` natively (in MS Project, choose `File → Save As → XML Format (*.xml)` for 100% deterministic import of calendars, lags, and assignments).
- **I imported a Spider Project `.sprj` and want to check all tables.** Use **`F13 Spider TSV table-set import/export`** for bulk Spider table packs, or **`F45 Interchange fidelity report`** to verify every Spider attribute imported cleanly.
- **I want to undo an import.** Solvarium records an Undo point before replacing a project; click **Undo** (or **`Ctrl+Z`**) immediately after import if you need to revert.
