# 3. Choose a schedule format for the handover

Start with what the recipient needs to do. A reviewer checking a list of dates can use a spreadsheet. A planner who must recalculate the finish needs the relationships, working calendars and progress behind those dates. Agree on the receiving application and version before selecting an export.

| Handover | What to request | What to return and check |
|---|---|---|
| Continue in Solvarium | Native `.slv` | Export `.slv` with baselines included if required. Reopen the snapshot and check the assigned baseline and current data date. Keep the original supplier file separately. |
| Update a Primavera P6 project | XER (`.xer`) or P6 XML (`.xml`) | Return XER or P6 XML as agreed. Check project and activity IDs, external relationships, calendar exceptions and required user-defined fields in P6. Do not assume the source includes all baselines. |
| Exchange with Microsoft Project | Project XML (`.xml`) | Return Project XML, not `.mpp`. Check task identifiers, lag units, calendars and resource assignments. P6 XML and Project XML share a suffix but have different structures. |
| Review a Spider Project schedule | Spider JSON or a set of tab-separated tables for the wizard; the schedule reader also supports binary `.sprj` | Agree on table exchange before committing to a return file. Check crews, materials and cost centres in Spider. Reading `.sprj` does not establish that the recipient can reopen an edited binary. |
| Collect activity rows | Excel (`.xlsx`, `.xlsm`) or CSV | Return `.xlsx` or CSV for review. A flat list cannot restore missing links or exceptions. Do not expect macros to survive a table export. |

<p align="center"><img src="../brand/readme/formats-import-export.webp" width="880" alt="Solvarium Projects and multi-format import/export view"></p>

## When a file opens but the forecast changes

**Binary Microsoft Project files are for a first look.** The `.mpp` reader rounds durations to whole days, assigns a five-day calendar, sets relationship lags to zero and leaves the resource list empty. A two-day wait between installation and testing can disappear even if both tasks and their link are visible. Ask for Project XML and verify the wait before using the forecast.

**Preserved data and calculated data are different.** For example, an XER export based on the original tables can retain fields that the scheduling engine does not use. That does not mean those fields transfer to a new XML file or spreadsheet.

Open **Interchange fidelity (F45)** to check each direction for the relevant format. **Scheduled** means the engine uses the data, **Carried** means the data travels without driving the calculation, and **Lost** means it does not transfer through that route. Run the available round-trip checks on the open project, then repeat the test in the recipient's software. If a required field is lost, agree on a separate handover or change the format before rollout.

For a worked example, see [Import and verify a schedule](12-import-schedules.md).
