# F191 — Logic Review

## What it is for

Inspect and clean up relationships inside or crossing a selected group of Gantt activities—converting hard logic to soft logic, chaining tasks, or tracing the driving path.

## When a planner uses it

- Cleaning up a WBS phase or sub-network after importing a schedule or copying a fragnet.
- Converting preferential crew-sequence links to soft links (`Make soft`) before running resource optimization (`F192`).
- Isolating the driving path through a selected work package during a schedule review meeting.

## Step-by-step

1. Select two or more activities on the Gantt chart (`F24`) or Activity table (`F20`).
2. Open **`Logic review (F191)`** via **`Ctrl+K` → `F191`**.
3. Review the counts under **`INSIDE THE SELECTION`** and **`CROSSING THE SELECTION`**.
4. Use **`Link as a chain`** to connect selected tasks sequentially, or **`Remove inside links`** / **`Remove crossing links`** to strip unwanted dependencies.
5. Toggle **`Make soft`** / **`Make hard`** (or click **`Suggest soft links`**) to distinguish mandatory technical logic from flexible crew sequencing, and click **`Show driving path`** or **`Show all`** to highlight the driving chain.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Trace Logic + Link Activities + Relationship Cleanup** |
| MS Project | **Link / Unlink Selected Tasks + Task Path (Driving Predecessors)** |
| Spider Project | **Selection Links Audit & Soft/Hard Logic Toggle** |

## Common problems

- **All action buttons are disabled.** Select at least one activity on the Gantt chart first; `F191` operates directly on the active selection.
- **Not sure which links are safe to relax.** Click **`Suggest soft links`** to highlight preferential links that can be turned soft without breaking hard technical sequence.
