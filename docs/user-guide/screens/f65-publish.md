# F65 — Publish

## What it is for

Package your schedule into a self-contained offline HTML report pack, downloadable ZIP archive, PDF, or shareable web view—complete with Gantt, table, dashboard, notes, and optional progress form.

## When a planner uses it

- Sending a read-only interactive schedule report to a client, boss, or site manager who does not have Solvarium, P6, or MS Project installed.
- Archiving a frozen monthly submittal bundle (`.html`, offline `.zip`, or `.pdf`) for contract records.
- Choosing whether to publish the levelled plan or the unlevelled CPM plan.

## Step-by-step

1. Open **`Publish (F65)`** via **`Ctrl+K` → `F65`**.
2. On the **`Page and ZIP`** tab under **`What to publish`**, choose **`Scope`** (`Reports pack: Gantt, table, dashboard, notes, progress form` or `Gantt only`) and **`Layout`** (`Levelled plan when there is one, else CPM` or `Planner (CPM)`).
3. Click **`Preview`** to verify the rendered output before exporting.
4. Click **`Download the page (.html)`**, **`Download the offline ZIP`**, or **`Save as PDF`** to generate your deliverable.
5. Use the **`WEB`**, **`Notes`**, and **`Progress`** tabs to attach narrative commentary or publish a lightweight web progress pack.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Publish Project Web Site / Print to PDF** |
| MS Project | **Save as PDF / Visual Reports** |
| Spider Project | **Publish Offline HTML / Web Pack** |

## Common problems

- **Recipient cannot open the published pack on an air-gapped network.** Use **`Download the page (.html)`** or **`Download the offline ZIP`**—both work 100% offline with zero internet dependencies.
- **Published Gantt shows unlevelled dates instead of levelled dates.** Under **`Layout`**, select **`Levelled plan when there is one, else CPM`** and ensure levelling has been run (`F18` / `F208`).
