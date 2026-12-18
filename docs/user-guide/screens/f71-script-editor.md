# F71 — Script Editor, Library & Recorder

## What it is for

Write, record, step through, and run repeatable scheduling scripts and batch workflows—with Spider-compatible commands, sandbox dry-runs, and proposal mode so you can review changes before applying them.

## When a planner uses it

- Automating repetitive weekly update steps (e.g., apply progress, run CPM, level resources, run DCMA check, export reports).
- Recording a sequence of UI clicks as a reusable macro (`Recorder`) without writing code from scratch.
- Testing a script safely in **`Sandbox`** or **`Proposal`** mode before touching the live schedule.

## Step-by-step

1. Open **`Script editor, library & recorder (F71)`** via **`Menus → Action → Script`** or **`Ctrl+K` → `F71`**.
2. On the **`Editor`** tab, write commands (use **`Command help`** to see syntax for the statement under the cursor) or load a starter script from **`Library`** / **`Scripts`**.
3. Toggle **`Sandbox`** or **`Proposal`** mode to preview what the script will change without committing immediately.
4. Click **`Step`** to execute line by line, or **`Run`** to execute the whole script (click **`Stop`** to abort). Check **`Errors and warnings`** and **`Log`** for output.
5. Click **`Save`**, **`Save as`**, or **`Save as workflow`** to reuse the script later, or switch to **`Recorder`** / **`Batches`** / **`Bindings`** to record macros and chain multi-step batches.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Global Change + P6 SDK / API Scripts** |
| MS Project | **VBA Macros & Macro Recorder** |
| Spider Project | **Script Editor, Script Library & Batch Runner** |

## Common problems

- **Script ran but did not modify the live schedule.** Check whether **`Proposal`** or **`Sandbox`** mode is active—turn it off (or accept the generated proposal) to commit changes.
- **Unsure of the exact command name or arguments.** Place the cursor on a line in **`Editor`** to read live syntax under **`Command help`**, or record a sample action on the **`Recorder`** tab.
