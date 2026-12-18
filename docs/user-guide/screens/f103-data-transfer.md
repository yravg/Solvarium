# F103 — Data Transfer

## What it is for

Transfer structured data—activities, resources, productivity norms, and cost dictionaries—between the open schedule and corporate **Reference Books** (**`to_doc`** or **`to_book`**) with full undo support.

## When a planner uses it

- Pulling updated corporate productivity norms or crew rates from a Reference Book into an active project schedule.
- Publishing validated project norms back into a shared corporate Reference Book for future bids.
- Undoing a bulk data transfer cleanly if mapped counts look wrong.

## Step-by-step

1. Open **`Data transfer (F103)`** via **`Ctrl+K` → `F103`**.
2. Choose transfer direction: **Reference Book → Open Schedule** (`to_doc`) or **Open Schedule → Reference Book** (`to_book`).
3. Select the source Reference Book and review the matched object counts.
4. Execute the transfer to apply the mapped records to the target.
5. Click **`Undo`** if you need to revert the transfer immediately, or reset the book link to pick a different source.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Enterprise Library Import / Update Baseline / Resource Dictionary Sync** |
| MS Project | **Organizer (Copy Views, Calendars, Tables, Resource Pool)** |
| Spider Project | **Data Transfer (Project ↔ Reference Books)** |

## Common problems

- **"No source" message appears.** Create or load a Reference Book first in **`F48 Fragnets & Reference Books`**.
- **Transferred norms did not recalculate durations.** Press **`F9`** to re-solve the schedule after transferring updated productivity or calendar data.
