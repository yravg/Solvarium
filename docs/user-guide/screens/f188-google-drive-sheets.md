# F188 — Google Drive & Sheets

## What it is for

Connect a Google Drive / Google Sheets workspace to push schedule tables out to Sheets or pull updates back into Solvarium.

## When a planner uses it

- Sharing a live activity list, look-ahead, or milestone register with subcontractors who collaborate in Google Sheets.
- Pulling reviewed field updates from a connected Google Sheet back into the open schedule.
- Managing or disconnecting the active Google Drive OAuth link.

## Step-by-step

1. Open a schedule, then open **`Google Drive and Sheets (F188)`** via **`Ctrl+K` → `F188`**.
2. Click **`Connect`** to authorize your Google account (when Google client credentials are configured on your workspace).
3. Choose the target Google Sheet and push the current schedule data or pull updates back.
4. Confirm the status banner (**`Saved`**, **`Pushed`**, or **`Applied`**) and click **`Disconnect`** when you want to revoke access.

## P6 / MS Project / Spider equivalent

| Tool | Equivalent |
|---|---|
| Primavera P6 | **Cloud Spreadsheet Export / Connector** |
| MS Project | **SharePoint / OneDrive / Excel Online Sync** |
| Spider Project | **Cloud Table Exchange** |

## Common problems

- **"No config" message appears.** Google Drive OAuth requires workspace client credentials to be configured by the server administrator; use **`F12 Export`** (`.xlsx`) or **`F114 Excel sync`** for local spreadsheet exchange.
- **Push/Pull disabled.** Ensure a schedule is open in the workspace before pushing or pulling Sheet data.
