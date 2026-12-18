# F30 — Headless CLI & Automation API

## What it is for

Run Solvarium commands headlessly, inspect the OpenAPI specification, generate JavaScript or Python automation snippets, and manage API access tokens for batch scheduling pipelines.

## When a planner uses it

- Automating nightly XER/XML imports, F9 CPM recalculations, and JSON report exports from CI or a server script.
- Copying ready-made **`JavaScript`** or **`Python`** client examples to integrate Solvarium with Power BI or an ERP.
- Issuing or revoking scoped API tokens for automated project controls jobs.

## Step-by-step

1. Open **`Headless CLI, automation API (F30)`** via **`Ctrl+K` → `F30`**.
2. Browse the tabs (**`Console`**, **`Report`**, **`Golden`**, **`API`**, **`OpenAPI`**, **`Bindings`**, **`Regression`**) for the automation surface you need.
3. On the **`Console`** tab, enter a command and arguments (e.g., `--json out/report.json`) and run it against the open schedule.
4. On the **`API`** / **`Bindings`** tabs, toggle **`JavaScript`** or **`Python`** and copy the sample snippet or OpenAPI schema.
5. Manage access tokens using the copy and revoke controls when connecting external scripts.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **P6 Integration API / P6 Web Services / Job Services** |
| MS Project | **Project VBA / CSOM / Power Automate Connectors** |
| Spider Project | **Spider Command-Line Batch Mode & COM Automation** |

## Common problems

- **Copied token disappears after closing the banner.** API tokens are shown once at creation for security—copy and store them in your secret manager before clicking Done.
- **CLI command fails on an unsaved schedule.** Save or load a project first so headless commands have a valid workspace target.
