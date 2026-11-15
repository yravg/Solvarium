# REF-ROADMAP: Teams tab (Solvarium first, shared with Clausarium)

Version 0.2, 15 Nov 2026 (Asia/Shanghai, UTC+8). Build order as cards. Each card: what, technique, reference source, sprint. Sprints are about two weeks each. D1-D5 in PRD.md §0 are DECIDED (Enrico, 2026-11-15). Clean-room throughout: behaviour from the references, code and look from Solvarium.

Card ids C01-C30 keep their numbers from v0.1; some moved sprint or changed scope (marked "moved" or "changed"). New cards start at C31.

| Sprint | Theme | Cards | Release |
|---|---|---|---|
| S0 | Decide and scaffold | C01, C02, C03 | MVP |
| S1 | Channels, messages, the chat contract | C04, C05, C06, C07, C31 | MVP |
| S2 | Conversation depth | C08, C09, C10, C11 | MVP |
| S3 | Files, pins, saves, search | C12, C13, C14, C15 | MVP |
| S4 | Notifications, roles, system posts | C16, C17, C18, C19, C20 | MVP |
| S5 | Guests | C26, C32, C33 | MVP |
| S6 | Mobile 1: PWA, push, outbox | C21, C34, C28, C35 | MVP |
| S7 | Mobile 2 and hardening | C36, C37, C38 | MVP gate |
| S8 | Clausarium on mode A | C22, C23, C39 | Later |
| S9 | Mode B: customer's own server | C40, C41, C42 | Later |
| S10 | Mode C1: our tab inside Microsoft Teams; notification forward | C30, C43, C44 | Later |
| S11 | Mode C2: two-way Graph bridge pilot (go/no-go) | C45 | Later |
| Unscheduled | Later items | C24, C25, C27, C29, C46 | Later |

MVP is S0-S7, about 16 weeks. If a first customer will not store chat on our server, swap S8 and S9 (PRD §16.7).

## S0: Decide and scaffold

**C01. Record the decisions (changed).** D1-D5 are answered. Write ADR 0010 "Teams as the tenth header group", amending ADR 0009: group `teams`, tab `teamchat`, go key G S, position after Community, the width rule (1,360 px, or 72 px slots so 1,280 px holds) and Alt+Shift+0 for position 10. Write ADR 0011 "Chat hosting modes A, B, C".
Source: PRD §0, §13, §16.

**C02. Register the tab (changed).** Add `{ id: 'teams', tabs: ['teamchat'] }` to `GROUPS` in `app/src/workspace/logic/headerNav.js`, `teamchat: 'S'` to `GO_KEYS`, `teamchat` to `ids.js` and `state/viewUrl.js` TABS; lazy-load an empty `TeamChatWindow`. Update `slotsFor`, `groupByNumber` and the ADR 0009 test suites (`app/scripts/test-ws-w2.mjs`, `test-ws-w2-ui.mjs`, `test-nav-ia-ui.mjs` and the others listed in `docs/plans/nav-merge-blueprint.md`) so they expect ten groups.
Technique: same pattern as `F174Window`. Source: PRD §13.

**C03. Migration 044-teamchat.sql (changed).** Tables from PRD §9 for SQLite and PostgreSQL, with indexes on (channel_id, created_at), (root_id), (user_id, channel_id); also `client_msg_id` with its unique key, `tc_guests`, `tc_push_subscriptions`, `tc_hosting`.
Technique: numbered migrations as 001-043.

## S1: Channels, messages, the chat contract

**C04. Server module `server/teamchat/`.** Teams auto-created per project (D1); channels CRUD; posts create/edit/soft-delete with idempotent `client_msg_id`; membership checks reuse `members` and `project_access`; sanitiser and rate limits reused from `community.mjs`; audit rows via `audit.mjs`. Not under `server/chat/`, which is the AI chat ledger.
Parity: rows 1, 2, 5, 6, 7, 10, 11, 37.

**C05. Realtime events.** Extend the org SSE stream with `tc.*` events; per-event membership check as in `collab.mjs`.
Parity: row 33 (under 1 s on localhost).

**C06. UI shell.** Sidebar (team header, Threads, Saved, Mentions, channels, DMs), channel header, message list with day separators, composer with formatting bar and Markdown. Tokens from `styles.css`, motion from `motion.css`.
Reference: MM 07-17, RC 07-09, 21. Parity: rows 5, 9, 10, 30.

**C07. Create, browse, settings, members dialogs.** Create channel with validation, browse and join, settings (name, purpose, header), add members with search.
Reference: MM 39-51, RC 50-71.

**C31 (new). Chat contract, capabilities and hosting setting.** Freeze `/api/teamchat/v1` and the `tc.*` event list; `GET …/capabilities`; a UI client that reads capabilities and hides what a mode cannot do; contract test suite. Org owner page Settings > Organisation > Chat hosting with mode A selected and B and C shown as "not available yet"; audit row on change.
FR-TM-083, 084. Parity: rows 48, 49.

## S2: Conversation depth

**C08. Threads.** Reply pane in the right dock, reply counts and avatars on the root, follow/unfollow, Threads view with unread state, "Also send to channel" checkbox.
Reference: MM 33-38, RC 40-47. Parity: rows 12, 13.

**C09. DMs and group DMs.** "+ Message" dialog, one conversation per set of people (cap 8), presence dots.
Reference: MM 53-56, RC 57-61. Parity: rows 14, 15.

**C10. Mentions and reactions.** Autocomplete for @user, @channel/@here (warn above a member count, value to measure), ~channel, :emoji; mention counts; reactions with live counts and a who-reacted tooltip.
Reference: MM 18-21, RC 22-25, 37-38. Parity: rows 16, 17, 18.

**C11. Typing indicator.** `tc.typing` event, throttled; measure the reference timeout on the local servers first and record it.
Parity: row 24.

## S3: Files, pins, saves, search

**C12. Files.** Upload with progress inside the composer, file card in the post, PDF/image preview, channel Files pane, access follows the channel.
Reference: MM 22-23, RC 27-28. Parity: rows 19, 20.

**C13. Pins and saves.** Pin for owner/editor/approver, pinned pane with count in the header; per-user saves with a Saved view.
Reference: MM 12, 26, 32, 65; RC 18, 39, 49. Parity: rows 22, 23.

**C14. Search.** Full-text over posts the user can read, with from:, in:, before:, after:, on: and quoted phrases; results in the right pane with jump-to-message; no-results state.
Technique: SQLite FTS5 locally, PostgreSQL tsvector on the VPS. Reference: MM 59-63, RC 14, 74-77. Parity: row 21.

**C15. Bookmarks bar.** Links to Solvarium views and files pinned under the channel header. Our design (not present in the TE build studied).
Parity: row 8.

## S4: Notifications, roles, system posts

**C16. Notification preferences.** Channel level all / mentions / nothing, mute, thread replies; account defaults in Preferences; badges in the shell header; alert inbox entries for mentions. The same rules feed Web Push in C28.
Reference: MM 66-67, RC 20, 83. Parity: row 25.

**C17. Roles.** Map owner / editor / approver / viewer, plus `guest`, to channel rights (create, pin, archive, add members, delete others' posts); channel admin role.
Parity: rows 4, 28.

**C18. System posts and webhooks.** Solvarium bot posts for baseline approvals and schedule updates; per-channel incoming webhook.
Parity: row 31.

**C19. Object chips.** Parse `activity:`, `phase:`, `baseline:`, `report:` refs; resolve with permission; open the object in its tab. Guests get "Restricted item" (C32).
Parity: row 38.

**C20. Toasts, empty and error states, archive.** Toast component (5 s auto-dismiss, error stays), empty states for new channel, no threads, no saved, no results; "no access" and "not found" inside the tab; archive with confirm and restore.
Reference: MM 44, 52, 81-83; RC 13, 15, 39, 73, 95-96.

## S5: Guests (D4)

**C26 (moved from S6). Guest invite per channel.** Invite dialog (e-mail, channels, external-organisation label, expiry), single-use link valid 7 days, accept flow on the existing invites table, badge and channel banner.
FR-TM-045, 096. Parity: rows 29, 39, 40.

**C32 (new). Guest data boundary.** Server-side 404 for anything outside the guest's channels (channels, posts, files, search, members, chips, other tabs, API tokens); "Restricted item" chips; a new snapshot share kind so a member can share an object into a channel.
FR-TM-097. Parity: rows 41, 42.

**C33 (new). Guest review and expiry.** Org owner guest list (extend, revoke, convert to member), hourly expiry job (sessions, push subscriptions, cache wipe flag), audit rows for every guest event, invite rate limit, domain allow/block list.
FR-TM-098. Parity: rows 43, 44.

## S6: Mobile 1 (D4)

**C21. 390 px layout.** Drawer sidebar, full-screen panes with Back, sticky composer above the keyboard.
Reference: MM 84-86, RC 97-99.

**C34 (new). PWA shell.** Web manifest with our own icons, service worker with app-shell cache, install prompt in the account menu, start URL `/#tab=teamchat` (the `mobile` route stays the FEAT-10 digest).
FR-TM-057, 090. Parity: row 45.

**C28 (changed, moved from S6 Later list). Web Push.** VAPID keys from env, `tc_push_subscriptions`, triggers and suppression from PRD §15.3, ids-only payload, collapse per channel, deep link on tap, 404/410 clean-up.
FR-TM-042, 091. Parity: rows 46, 47.

**C35 (new). Offline outbox and read cache.** IndexedDB outbox with `client_msg_id`, flush on online/open/reconnect and Background Sync where present, backoff, "Not sent" state; read cache of 20 channels × 50 posts; org switch "No offline copy on devices".
FR-TM-092. Parity: row 50.

## S7: Mobile 2 and hardening (MVP gate)

**C36 (new). Phone uploads.** Camera and gallery input, downscale to 2,560 px, EXIF location stripped unless "Keep location" is ticked.
FR-TM-093. Parity: row 51.

**C37 (new). Devices page.** List devices and push subscriptions, revoke one, sign-out clears the cache.
FR-TM-094. Parity: row 52.

**C38 (new). Real-device check.** Android Chrome and an installed iOS/iPadOS 16.4+ web app: install, push, deep link, offline outbox, 390 px layout, guest session expiry. Record results in `docs/qa/`.

MVP release gate after S7: all T1 parity rows pass at 1440 px and 390 px and on the two phones; audit rows present; no reference brand or asset in the repo (grep check in CI).

## S8: Clausarium on mode A

**C22. Shared package.** Move the Teams UI into the shared shell package (Clausarium decision 8) and import it in Clausarium's `app/` once the scaffold exists.

**C23. Contract teams.** `tc_teams.scope_ref = contract:<id>`; chips for `letter:`, `cop:`, `wi:`; system posts on COP status changes.

**C39 (new). Clausarium auth bridge.** `POST /api/teamchat/v1/session/exchange`: verify the Microsoft id token (tenant, audience, expiry, signature), map to a Solvarium member, return a 15-minute chat token; allow origin `http://127.0.0.1:8010` on these routes only. Needs the tenant app registration that `ms_auth.py` still marks opt-in.
FR-TM-099. Parity: row 53.

## S9: Mode B, customer's own server

**C40 (new). Self-host package.** Container image and `compose.yaml` (server, PostgreSQL 16, file volume, optional S3-compatible store), plain Linux systemd path, env config, licence key via `licence.mjs`.
FR-TM-085. Parity: row 54.

**C41 (new). Remote client.** Mode B in the hosting page (server URL, connection key, fingerprint, status); signed identity assertion; membership and system-post push from Solvarium; version handshake and "server unreachable" state. No message bodies through Solvarium.
FR-TM-086. Parity: rows 55, 56.

**C42 (new). Upgrades and runbook.** Migrations on start after `pg_dump`, contract version range, health endpoint, backup and restore scripts, mode switch export/import, one-page runbook.
FR-TM-085. Parity: row 57.

## S10: Mode C1 and notification forward

**C30 (changed). Microsoft Teams groundwork.** Entra app registration guide for the customer admin (single tenant, least permissions), admin-consent check in the hosting page, encrypted token store, tenant match with the org's SSO. Was "Microsoft Teams bridge (FR-TM-054)" in v0.1.
FR-TM-054.

**C43 (new). Our tab inside Microsoft Teams (C1).** Teams app package with a personal tab and a channel tab showing `#tab=teamchat`, Entra single sign-on, mentions and DMs sent to the Teams activity feed. Storage stays on A or B.
FR-TM-087. Parity: row 58.

**C44 (new). Notification forward.** For users who connect their Microsoft account: a Microsoft Teams chat or group chat received while they are away shows as a notification in our tab with "Open in Teams". Needs Graph change notifications (metered APIs on the customer's Azure subscription).
FR-TM-089. Parity: row 59.

## S11: Mode C2 pilot

**C45 (new). Two-way Graph bridge pilot.** One project team mapped to one Microsoft Teams team; channel posts and replies mirrored both ways with each user's delegated token, bot fallback "Name via Solvarium", loop prevention by mapping ids, degrade table from PRD §16.5 shown in the UI. Go/no-go after four weeks: message loss, lag, cost per month, support load.
FR-TM-088. Parity: row 60.

## Unscheduled Later items

**C24.** Message priority and acknowledgement for safety notices (FR-TM-035; reference MM 16).
**C25.** Reminders on a message (FR-TM-037; reference MM 31).
**C27.** Calls and screen share with a self-hosted SFU, LiveKit or Jitsi (FR-TM-039, 040; reference MM 77-79 for the widget pattern). Stays Later under D4.
**C29.** AI thread summary with the Solvarium agent (FR-TM-071).
**C46 (new).** Store apps: Capacitor shell, APNs and FCM push relay, store listings (FR-TM-095). Only on client demand.

## Gap cards against today's code

| Card | Gap | Where |
|---|---|---|
| G1 | Community channels are org-wide; Teams needs project scope | server/community.mjs |
| G2 | No per-user read state for comments | server/collab.mjs |
| G3 | SSE stream capped at 6 per person; chat adds load | collab.mjs stream |
| G4 | Mail transport not ready, so no e-mail digest yet (guest invites need it: check `server/mail.mjs` provider is set on the VPS) | docs/ops, server/mail.mjs |
| G5 | Clausarium has no multi-user model and binds to 127.0.0.1 | backend/app/ms_auth.py, README |
| G6 (new) | Header structure pinned to nine groups by about 19 test suites | headerNav.js, app/scripts/test-ws-w2*.mjs |
| G7 (new) | No PWA manifest or service worker | app/public, app/index.html |
| G8 (new) | `share.mjs` shares to org members only; guests need a snapshot share | server/share.mjs |

## Changelog

| Version | Date (UTC+8) | Change |
|---|---|---|
| 0.2 | 15 Nov 2026 | D1-D5 decided. C01-C03, C16, C17, C19 scope changed; C26 moved to S5; C28 moved to S6 and narrowed to Web Push; C30 became Microsoft Teams groundwork in S10; Clausarium moved from S5 to S8; MVP gate moved from after S4 to after S7. New cards C31-C46 and gap cards G6-G8. |
| 0.1 | 14 Nov 2026 | First version, S0-S6, C01-C30. |
