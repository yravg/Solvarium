# 3. File Formats: `.slv`, Primavera P6, Spider Project & MS Project

Solvarium is built around a universal native scheduling model (**`.slv` / `SLV1`**) with lossless source preservation (`SourceEnvelope`), so you can move schedules across tools without dropping metadata.

## Supported Formats at a Glance

| Format | Extension | Import | Export | Notes |
|---|---|---|---|---|
| **Solvarium Native** | `.slv` | Yes | Yes | 10-domain Spider-superset model + lossless `SourceEnvelope` |
| **Primavera P6 XER** | `.xer` | Yes | Yes | Lossless round-trip of tables, UDFs, calendars, baselines, and curves |
| **Primavera P6 XML** | `.xml` | Yes | Yes | P6 PMXML project & multi-project interchange |
| **Spider Project** | `.sprj`, JSON, TSV | Yes | Yes | Binary `.sprj` layout parser/writer, crews, skills, materials, cost centers |
| **Microsoft Project** | `.xml`, `.mpp` | Yes | XML | Tasks, WBS, links, calendars, resources, and assignments |
| **Excel Workbooks** | `.xlsx`, `.xlsm` | Yes | Yes | Multi-sheet schedule & Gantt workbooks |
| **CSV / JSON / ICS** | `.csv`, `.json`, `.ics` | Yes | Yes | Tabular interchange, calendar feeds, and automation |

<p align="center"><img src="../brand/readme/formats-import-export.webp" width="880" alt="Solvarium Projects and multi-format import/export view"></p>

## Importing a Schedule

1. Open **Projects** (or drag and drop a `.slv`, `.xer`, `.sprj`, `.xml`, or `.xlsx` file onto the workspace).
2. Solvarium automatically detects the format and runs the corresponding Rust/WASM parser.
3. For multi-project updates or baseline merges, choose a **Conflict Policy** (keep existing, overwrite, or merge) — and use **Undo Last Import** if you want to revert in one click.

## Exporting Without Surprises

- Use **File → Export** to write `.slv`, `.xer`, P6 XML, `.sprj`, MS Project XML, or `.xlsx`.
- When round-tripping a Primavera P6 `.xer` file, Solvarium preserves untouched P6 tables inside the `SourceEnvelope` so your exported `.xer` imports cleanly back into P6.
- Need a clean client deliverable? Export PDF/PNG reports via **SolvaReport (`F47`)** or share a read-only schedule snapshot.
