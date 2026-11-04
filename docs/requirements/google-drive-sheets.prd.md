# PRD: Google Drive and Google Sheets integration (GDS)

Status: draft, owner request 2026-11-04 ("I also want integrations to google drive and google sheet available for us"; answer: both, roadmap first).
Roadmap: [docs/roadmap/google-drive-sheets.md](../roadmap/google-drive-sheets.md). Handoff: [docs/handoff/google-drive-sheets.md](../handoff/google-drive-sheets.md).

## Goal

A planner opens a schedule straight from Google Drive, saves versions back to Drive, and works the activity table in a Google Sheet that comes back into Solvarium with a review step, the same way the Excel round trip works today.

## Users and constraints

- Signed-in Solvarium user with a Google account. Nothing Google-related loads until they press Connect.
- Client data policy holds: files stay in the user's Drive; Solvarium never copies them to its server or the repo.
- Scope minimum: `drive.file` (only files the user picks or Solvarium creates). No full-Drive scope.
- The OAuth client ID is the owner's (Google Cloud project, consent screen). No client secret in the browser; a server token exchange only if refresh tokens are needed (decision D2 below).

## Stories

| ID | Story | Priority |
|---|---|---|
| GDS-001 | File > Connections shows Google Drive with Connect / Disconnect and the connected account | P0 |
| GDS-002 | Open from Drive: Google Picker filtered to .xer, .xml, .xlsx, .xlsm, .json, .sm; the file goes through the existing import path (same checks, same errors by file name) | P0 |
| GDS-003 | Save to Drive: Save version also writes the chosen export (P6 XER / XML / xlsx) to a Drive folder; overwrite asks first | P0 |
| GDS-004 | Recent Drive files on Home (Recent schedules) with the Drive badge | P1 |
| GDS-005 | Send to Google Sheets: the activity table (the xlsx round trip columns, `io/fieldXlsx.js`) becomes a new Sheet | P1 |
| GDS-006 | Pull from Google Sheets: read the Sheet back, show the change list (same review as the Excel import), Apply commits through `api.commit` | P1 |
| GDS-007 | Sheet link stays on the project: "Open in Sheets", last pushed / pulled time, conflict warning when both sides changed | P2 |
| GDS-008 | Community post: attach a Drive file link (read-only link, never the file) | P2 |
| GDS-009 | Disconnect revokes the token and clears every stored Google id | P0 |

## Non-goals (this wave)

Live two-way cell sync, Google Docs reports, Shared drives admin, service accounts.

## Open decisions (owner)

- D1: Google Cloud project and OAuth client ID: who registers it, which domains (localhost:33033, live host).
- D2: Browser-only token (Google Identity Services, re-consent each hour) or server refresh token (`server/` stores an encrypted token per user).
- D3: Where Sheets sync lives: Connections window, the Excel add-in screen, or a new F-window.
