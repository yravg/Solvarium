# F100 — Execute Script

## What it is for

Run saved schedule automation scripts from a fast launcher—either in safe **Proposal** mode (previewing changes before applying) or **Run now** mode—or jump straight into the **`F71 Script Editor`**.

## When a planner uses it

- Running an approved weekly QA, coding, or mass-update script without opening the full code editor.
- Checking pre-run guards (empty project, role permissions, or script syntax checks) before executing on a live baseline.
- Launching a new script or editing an existing one directly in **`F71`**.

## Step-by-step

1. Open **`Execute script (F100)`** via **`Menus → Tools → Execute script`** or **`Ctrl+K` → `F100`**.
2. Select a script from the list and review its status checks.
3. Choose the execution mode (**Proposal** to preview edits safely, or **Run now** to execute immediately).
4. Click **`Run`** to execute the selected script against the open schedule.
5. Click **`Edit`** (or **`New`**) to open the script in **`F71 Script Editor`** if modifications are required.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Tools → Global Change → Apply Change** |
| MS Project | **View → Macros → Run Macro** |
| Spider Project | **Tools → Execute Script** |

## Common problems

- **Run button is disabled.** Check the inline pre-run status message—either no script is selected, scripting is turned off by policy, or your user role lacks script-execution permission.
- **Unsure what a script will modify.** Always run in **Proposal** mode first (or check **`F31 Undo List`** after running) to verify every changed activity.
