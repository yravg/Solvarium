# Accounts and collaboration · 29 December 2026

The test launches the release Rust API with an in-memory database and the release static server against the local production bundle. A loopback proxy serves both on one origin. Playwright uses Aside.app with isolated Director (owner), Planner (editor), Viewer and anonymous contexts. Each run creates its own accounts. The passwords are random and no mail goes out.

| Flow | Status | Evidence |
| --- | --- | --- |
| Sign up, sign out, sign in and accept invitations | PASS | Browser-context HTTP requests verify sign-out gives 401 and login restores the organization. Non-owners get 403 on invites. Form entry itself remains open. |
| Shared project permissions | FIXED | Viewer PUT, DELETE and shared setting PUT return 403. Owner grants access. Planner saves. Project list omits share, duplicate and delete for a Viewer. Quick Save checks the role before rendering and executing. |
| Schedule Chat | FIXED | Before the fix, the Rust route accepted a pending edit after downgrade with 200. The same test now gets 403 for Viewer and Approver, then 200 as editor and 404 on reuse. Both preview and apply check active membership and trial state. Pending edits belong to one user and organization. F217 hides Edit and Apply for read-only users and stops reporting failed requests as applied. |
| Concurrent saves | PASS | Two users write against the same revision. HTTP 409 rejects the stale request and the fresh value survives a read. Remote storage and PL5 suites cover merge behavior. |
| F74 live collaboration | FIXED | F74 monitored the project identifier in place of its open version. After selecting Weekly review in two windows, the Director sees the Planner chip, the Planner receives a mention and replies, and a Planner version PUT raises the Director's warning. Simple Inbox displays the mention. |
| Versions and tabs | PASS | Desktop creates NEW, saves in place, creates Weekly review, reloads, opens the earlier version and opens NEW in a second tab while the first stays on its copy. |
| Duplicate and typed deletion | FIXED | A wrong code disables deletion. Reload used to restore the copy after the UI reported success. The store now waits for the write queue, checking optional scenario records before deleting them. Reload retains only the original. |
| F65 guest review | FIXED | The account shell lacked the optional org and fetch hooks, so F65 generated a local file and an unusable URL. Hosted publishing now resolves the active account and sends only the title and schedule table. The guest page renders text and saves a real comment. Server HTML script restrictions remain intact. Revoke blocks page and comment access. Rust tests advance the clock to exactly seven days and verify 404 for HTML and both comment operations. |
| Preferences | FIXED | Desktop switches to Indonesian, New UI and dark theme, reloads and switches between two authenticated users in the same profile. The other user sees English, Old UI and light theme. Returning restores all three. The first signed-in account inherits existing browser preferences. This is local to the browser. |
| Reload recovery | PASS | The test posts an unsaved live activity through the Planner session, then opens and reloads the Director Data screen. The row and duration 6 survive. This covers shared drafts already received by the server. |
| Wider permission and recovery coverage | OPEN | A full audit of every toolbar, shortcut and setting is incomplete. The project header Save control remains disabled for Viewers. No forced crash with unflushed offline edits was attempted. |
| First-run navigation | OPEN | A settings deep link with onboarding active stalled during a browser probe. The desktop journey uses a returning-user profile. Opening F74 before the remote project finished loading sometimes lost the window. The live test opens F74 through the workspace event after the requested version loads. |
| Mobile and layout | OPEN | Both 1440×900 and 390×844 cover auth and role HTTP checks, stale revisions, presence, threads, the Viewer chat mode, F65 creation, guest post and revocation. Desktop adds the projects, F74, Inbox, settings and recovery journeys. Both widths measured zero browser console errors, page errors, document overflow and guest form overlaps. Other controls have no exhaustive overlap measurement. |

## Verification

- Node 24, Aside.app and local release Rust binaries. Reproduction commands are in [the handoff](../handoff/parity-accounts-collab.md).
- Workspace formatting and release Clippy passed. Release tests reported 408 passed, 0 failed and 2 ignored benchmarks. The toolchain warned about stripping debug symbols with rust-objcopy.
- All 233 routes matched and 1,518 parity comparisons passed. The first run had five engine failures because the Rust bridge still imported validate.js after the TypeScript migration. Correcting the import restored the gate.
- Typecheck, TS ratchet, design tokens, rules, dead-code check and production build passed. Vite retained mixed static/dynamic import and large chunk warnings.
- Roles, remote store, server collaboration, server isolation, settings shell, projects, project folders, save/undo, PL2, PL3, PL5, client links and the standalone simple collaboration script passed. Updated source checks follow the migrated TSX forensics components, typed tab declaration and fifth client-link route.

Guest links last at most seven days. A process restart clears the in-memory store. The creator can revoke the latest link from the publishing window. The guest view is a title, activity table and comments. The independent What-If presentation link flow is unchanged.
