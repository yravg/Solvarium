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

## P6 migration playbook

Use a pilot project before moving a portfolio. The planning lead approves the cutover. Keep the source scheduler available for rollback until the first reporting cycle reconciles.

1. **Freeze the source.** Save an untouched XER or P6 XML and the P6 schedule log. Record the project ID, export timestamp, P6 version, data date, time zone, hours per day, scheduling options, assigned baseline, contractual milestones, float definition and critical threshold. Record counts of activities, WBS nodes, links, calendars, resources and assignments. Keep a copy of each required baseline. Do not assume an export contains every baseline or enterprise dictionary.
2. **Pilot in a separate copy.** Use F16 as above, not a replacement import into the working schedule. Match by stable project and activity IDs, not names. Verify calendar exceptions, codes, UDFs, external ties, constraints, out-of-sequence work and actual dates. Stop on duplicate IDs, lost scope or missing calendars. Capture the F45 field audit and the import warnings.
3. **Reconcile.** Match P6 scheduling settings in F110 before F9. Compare the F10 log, milestone dates, critical path, total float and remaining quantities with P6. Investigate each difference, including hours hidden by date-only displays. Require zero unexplained differences in scope, actuals and contractual dates. Agree any rounding tolerance with the planning lead in writing. Do not force a match with constraints.
4. **Round-trip a sandbox.** Export via F12, reopen in a separate test project in P6, schedule again and repeat the checks. Document each unsupported field and an owner for remediation. A file opening successfully is not a parity check.
5. **Parallel update.** Lock the accepted baseline in F209. Run one representative update in both systems at the same data date; check progress, forecast, costs, resources and look-ahead with the package owners. Record approvals, source version and signed-off exceptions. Retain the source, accepted export, native snapshot and reconciliation log together in approved storage.
6. **Cut over or roll back.** Choose one master and a cutover time. Freeze edits in the other system. If the checks fail, keep P6 authoritative, discard the pilot and return to the untouched export or approved backup. Reconcile any intervening edits before retrying. Do not rely on Undo across sessions.
7. **Support.** Use Help → How-to Center (F220) for the guide, or Feedback to report a discrepancy. Include build, format, reproducible steps, expected and observed dates, relevant settings and a minimal synthetic example. Never include confidential schedules or credentials. The project administrator can follow the report in the Feedback inbox (F204). Escalate a blocked cutover to the planning lead; do not continue production edits while the master is disputed.

## Reviewing contractor durations without replacing the master

In Simple mode choose **Coordinate → Add submissions**. Use `ID,Days,Contractor` as the CSV header. Enter whole working days (remaining days for activities already started). For example, in the Highway upgrade demo, use `M030,20,Utilities` and `S1E,11,Civil`. Select both files together. The schedule readers for XER, XML and SPRJ stage compatible duration changes only; this is not a full progress or logic merge. Resolve duplicate IDs and investigate exceptions before proceeding.

Choose **Review updates**, inspect **Changes**, then **Test new sequence**. Compare **Protect dates** with **Allow dates to move**. Protection is relative to the submitted forecast, not the old master. Check the changed milestones, overlapping activities and proposed finish-to-start links. Work in one location can sometimes proceed concurrently. Verify site access, calendars, costs and resource feasibility separately. Save the reviewed alternative as a separate scenario, then open F80 and select two scenarios for **Scenario overlay**. No step here replaces the approved master.
