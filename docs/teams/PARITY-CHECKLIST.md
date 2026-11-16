# PARITY-CHECKLIST: Teams tab in Solvarium and Clausarium

Version 0.2, 15 Nov 2026 (Asia/Shanghai, UTC+8). Rows 1-38 from v0.1 (14 Nov); rows 39-60 added after Enrico's decisions D1-D5 (PRD §0). Row 34 is now Skip (D3).

What this is: testable items for the MVP rows of INVENTORY.md, so that a native or embedded Teams tab can be checked against the reference behaviour. The reference servers are on the box at http://localhost:8065 (Mattermost TE 12.0.2) and http://localhost:3000 (Rocket.Chat 9.0 Community). Both are seeded with the made-up "Northwind Jacket EPCI (demo)" team.

Columns:
- Input: what the tester does.
- Expected: what the reference products do (observed on the local servers, or taken from docs and code where marked).
- Check: how a test proves it.
- Tier:
  - T1 = must pass for MVP
  - T2 = MVP nice-to-have
  - T3 = later (built in S8-S11; listed now so the later sprints have their tests)
  - Skip = not built

"Org" means a Solvarium organisation (`accounts` table) and its members (roles owner / editor / approver / viewer). "Project" means a Solvarium project.

| # | FR | Testable item | Input | Expected | Check | Tier |
|---|---|---|---|---|---|---|
| 1 | FR-TM-001 | One team per project (or per org), with a team switcher | Member of 2 projects opens the Teams tab | Both teams listed; switching keeps each team's last channel | UI test: switch A→B→A lands on the last channel of A | T1 |
| 2 | FR-TM-001 | Team membership follows project access | Remove a user from the project | User loses the team and its channels at once; open streams stop (Solvarium collab stream already re-checks membership per event) | Server test: removed user gets 403 on channel read; stream disconnects | T1 |
| 3 | FR-TM-002 | Team settings | Owner edits name, description, icon | Saved; members see the change live (MM `update_team` event) | Server test plus stream event | T2 |
| 4 | FR-TM-003 | Role mapping | Viewer, editor, approver, owner each try: post, create channel, delete another person's message, add member | Reference: members post and create channels; only admin/owner/moderator delete others' messages and add members (RC permissions.ts defaults) | Role matrix test, 4 roles × 4 actions | T1 |
| 5 | FR-TM-004 | Public channel browse and join | Member opens "Browse channels" | Lists public channels not yet joined; Join adds them to the sidebar | UI test | T1 |
| 6 | FR-TM-005 | Private channel | Owner creates `document-control` as private and invites 3 people | Non-members cannot find it or read it (search too) | Server test: non-member GET = 404; search returns nothing from it | T1 |
| 7 | FR-TM-006 | Header / purpose | Set purpose "MDR, transmittals, IFR/IFA/IFC status" | Shown under the channel name; change posts a system message | UI test | T2 |
| 8 | FR-TM-009 | Bookmarks bar | Add bookmark "L3 schedule" linking to a Solvarium project view | Bar shows it; click opens the Solvarium view in the same app | UI test | T2 |
| 9 | FR-TM-011 | Unread and mention badges | User B posts in Planning while A is elsewhere; then mentions A | Planning bold with no count; after the mention a count badge of 1; both clear when A opens Planning | Stream + UI test | T1 |
| 10 | FR-TM-013 | Post / edit / delete | Post Markdown (`**bold**`, list, link, code); edit; delete | Renders Markdown; "(edited)" marker; delete removes for all live clients | Server + stream test (MM posted / post_edited / post_deleted) | T1 |
| 11 | FR-TM-013 | Body limits and sanitising | Post 4,001 characters and `<script>` | Solvarium collab caps at 4,000 (MAX_BODY) and community has a sanitiser; reference MM allows up to 16,383 runes by default (UNKNOWN for new 12.0.2 installs, which allow 262,144 bytes in the column) | Server test: 413 or trimmed; script never runs | T1 |
| 12 | FR-TM-015 | Threads | Reply to "Cut-off for week 46..." twice | Root shows "2 replies" and avatars; reply panel opens on the right | UI test, seeded data | T1 |
| 13 | FR-TM-016 | Threads view | A follows a thread; B replies | A's Threads view shows it unread; opening marks it read | Server test of the follow/read state (MM ThreadMembership) | T2 |
| 14 | FR-TM-020 | DM | A opens DM with Chen, posts | DM appears for both in "Direct messages"; only those 2 can read it | Server test: a third user gets 403/404 | T1 |
| 15 | FR-TM-021 | Group DM | A starts a group DM with Ben and Eli | One conversation for 3 people; MM allows up to 8 people | Server test | T2 |
| 16 | FR-TM-022 | @mention | Post "@ben.planner flag anything..." | Ben gets a notification and a mention badge; the mention is highlighted | Reuse `mentionsIn` from server/collab.mjs; stream test | T1 |
| 17 | FR-TM-023 | @channel / @here | Post "@channel cut-off moved to Thursday" in a 6-member channel | Everyone notified (@here: only online users); a confirm dialog above a member threshold (MM default 5) | UI test of the confirm dialog | T2 |
| 18 | FR-TM-025 | Reactions | Add 👍 and ✅ to a post; remove one | Counts update live; hover lists the people | Stream test (reaction_added / reaction_removed). Solvarium community has EMOJI_KINDS already | T1 |
| 19 | FR-TM-027 | File upload | Drop `MDR-register-sample.csv` and a PDF drawing | Upload progress; file card in the post; PDF and image preview; file listed in the channel Files panel | Server test: size limit and type check; UI preview | T1 |
| 20 | FR-TM-027 | File access follows channel access | Non-member requests the file URL | 403/404 | Server test | T1 |
| 21 | FR-TM-029 | Search | Search `riser from:ben.planner in:planning` | Returns the look-ahead post only; private channels the user is not in are never searched | Server test with seeded data | T1 |
| 22 | FR-TM-031 | Pin | Owner pins "Cut-off for week 46..." | Header pin count goes up; pinned list shows it; RC lets only owner/moderator pin by default | Role test + UI test | T1 |
| 23 | FR-TM-032 | Save | A saves the CO-012 post | It shows in A's Saved list only | Server test (per-user) | T2 |
| 24 | FR-TM-036 | Typing | B types in Planning | A sees "Ben is typing…" within about 1 s; it clears after B stops (timeout UNKNOWN, measure on the local servers) | Stream test | T2 |
| 25 | FR-TM-042 | Notification preferences | A mutes Cost Control; sets mentions-only for Planning | No badge count from Cost Control except mentions; Planning only notifies on mention | Server test of the preference rules | T1 |
| 26 | FR-TM-042 | Email digest for missed mentions | A offline 15 min, mentioned twice | One email with both (needs Solvarium mail transport, which is still "no mail contract") | Mail test on the memory mailer | T3 |
| 27 | FR-TM-043 | Presence | A closes the tab | Status goes to offline after the presence window (Solvarium PRESENCE_MS = 45,000 ms) | Stream test | T2 |
| 28 | FR-TM-044 | Channel roles | Owner makes Dina channel admin of document-control | Dina can rename the channel, add and remove members, and pin | Role test | T2 |
| 29 | FR-TM-045 | Guest | Invite a vendor rep as guest to `site-fabrication` only | Guest sees that channel and DMs with its members only; cannot browse or create channels | Server test; this is the biggest MVP security item (more guest rows 39-44) | T1 |
| 30 | FR-TM-055 | Web UI inside the shell | Open the Teams tab from the tenth header group at 1280 px, 1100 px and 390 px | Sidebar + channel + right panel; at 1100 px the right panel overlays | UI test against the shell breakpoints in headerNav.js | T1 |
| 31 | FR-TM-058 | Incoming webhook | Solvarium posts "Baseline B2 approved by Ana" to Planning when an approval record is written | Message shows from a bot identity with a link to the schedule | Server test: records.mjs approval → webhook → post | T2 |
| 32 | FR-TM-063 | REST API | `GET /api/teams/:team/channels`, `POST /api/channels/:id/posts` with an API token | Same auth rules as the UI; token scopes respected (Solvarium has api_tokens) | API test | T2 |
| 33 | FR-TM-064 | Realtime | Two browsers in the same channel | Post, edit, delete, reaction and typing reach the other within 1 s on localhost | Stream test on Solvarium SSE `/api/orgs/:org/stream` (or a websocket if SSE limits bite: MAX_STREAMS = 6 per person today) | T1 |
| 34 | FR-TM-066 | Embed option only | Mattermost or Rocket.Chat iframe inside the Teams tab | Loads only if Frame Ancestors (MM) or iframe integration (RC) allows the Solvarium origin; SSO handshake works | Not built: embedding was rejected under D3 (2026-11-15). Kept as a record | Skip |
| 35 | FR-TM-073 | Admin | Org owner opens Teams admin | Can list teams/channels, archive a channel, see member counts | UI test | T2 |
| 36 | FR-TM-077 | Invite | Owner invites `new.engineer@example.test` as editor | Invite email/link with expiry; on accept the user lands in the project team | Reuse the invites table (role + expires_at) | T1 |
| 37 | (audit) | Audit rows | Delete a message; change a role; archive a channel | One audit row each in the org audit log (audit.mjs), without message bodies | Server test | T1 |
| 38 | (link) | Deep links to schedule objects | Post "see activity:A1040" or paste a Solvarium activity link | Renders a chip that opens the activity in Gantt (Solvarium comments already target `activity:<id>` and `phase:<WBS>`) | UI test | T1 |

| 39 | FR-TM-096 | Guest invite | Editor invites `vendor.rep@example.test` to `site-fabrication` with label "Vendor: Example Valves" and expiry in 30 days | Single-use link valid 7 days; after accept the guest sees one channel; badge with the label on every post and in member lists; channel shows the outside-people banner | Server + UI test; second use of the link fails | T1 |
| 40 | FR-TM-096, 098 | Guest expiry | Set a guest's expiry to the past and run the expiry job | Sessions revoked, push subscriptions deleted, next request 401; offline cache wiped on the next app open | Server test with a fake clock | T1 |
| 41 | FR-TM-097 | Guest boundary | Guest calls channel list, another channel's posts, a file in another channel, search, org member list, `/api/orgs/:org/projects` | 404 for each item outside the guest's channels; search returns only invited channels; no project or schedule route answers | Server test, one assertion per route family | T1 |
| 42 | FR-TM-097 | Restricted chips and snapshot share | Member posts `activity:A1040` in a guest channel, then shares a snapshot of it | Guest first sees "Restricted item", after the share sees the frozen image or PDF only | UI + server test | T1 |
| 43 | FR-TM-098 | Guest review | Owner opens the guest list; extends one guest, revokes another, converts a third to editor | Each action takes effect at once and shows in the list | UI test | T1 |
| 44 | FR-TM-098 | Guest audit | Invite, accept, extend, expire, revoke, convert, guest file download | One audit row each, no message bodies | Server test | T1 |
| 45 | FR-TM-057, 090 | Installable PWA | Open the app in Android Chrome; install; open offline | Install prompt; standalone window at `#tab=teamchat`; offline open shows the shell and cached channels | Lighthouse installable check; offline UI test | T1 |
| 46 | FR-TM-091 | Web Push delivery and suppression | B mentions A while A's app is closed; then while A has the channel open | First: one push. Second: no push | Push test against a local push endpoint; real-device check in C38 | T1 |
| 47 | FR-TM-091 | Push collapse and deep link | Three posts in #planning while A is away; A taps the notification | One notification "3 new messages in #planning"; tap opens the newest post | Real-device check | T1 |
| 48 | FR-TM-084 | Capabilities drive the UI | Serve capabilities with pins off | Pin action hidden, tooltip explains why; contract test suite passes on mode A | Contract test + UI test | T1 |
| 49 | FR-TM-083 | Hosting setting | Editor opens Chat hosting; owner opens it and saves mode A | Editor gets no access; owner's save writes one audit row; B and C show as not available yet | Server + UI test | T1 |
| 50 | FR-TM-092 | Offline outbox | Airplane mode, post twice, reconnect; replay the same request | Both posts show "Waiting to send", then send once each; the replay returns the first post (no duplicate) | UI test with network off; server test on `client_msg_id` | T1 |
| 51 | FR-TM-093 | Phone upload | Upload a photo with GPS EXIF tags from the camera | Stored image ≤ 2,560 px long edge, no GPS tags unless "Keep location" was ticked | Server test reading EXIF | T1 |
| 52 | FR-TM-094 | Device revoke | Revoke a device on the Devices page | Its session ends and it gets no more push within one minute | Server test | T1 |
| 53 | FR-TM-099 | Clausarium auth bridge | Clausarium sends a Microsoft id token from the company tenant, then one from another tenant | First returns a 15-minute chat token; second is refused | Server test with signed test tokens | T3 |
| 54 | FR-TM-085 | Mode B install | `docker compose up` on a clean Linux VM with the package | Server healthy, migrations applied, licence verified offline | Install test in CI on a throwaway VM | T3 |
| 55 | FR-TM-086 | Mode B data path | Post from the shell while the org is in mode B | Post stored on the customer server; Solvarium server logs and DB hold no message body | Server test plus DB grep | T3 |
| 56 | FR-TM-086 | Mode B version and outage | Point the shell at a server with an unsupported contract version; stop the server | Banner "server version not supported"; then "chat server unreachable", outbox holds posts | UI test | T3 |
| 57 | FR-TM-085 | Mode B upgrade | Upgrade one minor version | `pg_dump` taken first, migrations run, data intact, rollback steps in the runbook work | Upgrade test | T3 |
| 58 | FR-TM-087 | Mode C1 tab in Microsoft Teams | Open our Teams app tab in a test tenant | Entra sign-in without a second login; a mention appears in the Teams activity feed | Manual test in a test tenant | T3 |
| 59 | FR-TM-089 | Mode C notification forward | A connected user receives a Microsoft Teams chat while away | Notification in our tab with "Open in Teams"; none while the user is active in Teams | Test tenant | T3 |
| 60 | FR-TM-088 | Mode C2 mirror and degrade labels | Post, reply, react with a non-Teams emoji, pin, in a mapped channel | Post and reply mirror both ways within 10 s; the reaction and pin stay local with a "not shared with Microsoft Teams" hint | Pilot test in a test tenant | T3 |

Counts v0.2: 60 rows. T1 37 (23 from v0.1, 14 new), T2 13, T3 9, Skip 1.

## Not yet testable
- Calls, playbooks, boards, omnichannel and AI rows are not listed (all Later or Skip).
- Rows 53-60 need a Clausarium tenant registration, a VM or a Microsoft 365 test tenant; none was used in this research.
- Typing timeout, mention-confirm threshold and the default post length on 12.0.2 are UNKNOWN until measured on the local servers during the UI capture.
