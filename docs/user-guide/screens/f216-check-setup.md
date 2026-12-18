# F216 — Check Setup (Environment & AI Doctor)

## What it is for

Run automated diagnostics across your Solvarium workspace—verifying server connectivity, AI provider keys, local model endpoints, and MCP/tool readiness—with one-click **`Fix`** and **`Copy Results`** actions.

## When a planner uses it

- Troubleshooting why AI Schedule Chat (**`F217`**), local models, or server sync are not responding.
- Verifying a freshly installed desktop or Tailscale desk before starting a live client workshop.
- Copying a clean diagnostic report to send to IT or project controls support.

## Step-by-step

1. Open **`Check Setup (F216)`** via **`AI Agents → Check Setup`** or **`Ctrl+K` → `F216`**.
2. Wait for the automatic connection checks to finish (or click **`Stop`** to halt a slow check).
3. Review the **`Result`**, **`Area`**, and **`Check`** columns for any **`Fail`** rows.
4. Click **`Fix`** beside a failing row to jump directly to the relevant setup or provider configuration screen.
5. Click **`Check Again`** to confirm all checks pass, or **`Copy Results`** to copy the diagnostic summary.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **P6 Database Configuration / Connection Diagnostics** |
| MS Project | **Account & Connected Services Diagnostics** |
| Spider Project | **System Configuration & Server Connection Check** |

## Common problems

- **"Server unreachable — showing local fallback diagnostics."** Your browser is running offline or the local backend is stopped; Solvarium's in-browser Rust/WASM CPM engine still works offline, while server-backed AI/org checks require the server.
- **AI provider check fails after entering a key.** Open **`F215 AI & Agents Hub`** (or click **`Fix`**) and test the provider connection there.
