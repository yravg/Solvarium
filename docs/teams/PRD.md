# PRD: Teams tab for Solvarium and Clausarium

Version 0.2, 15 Nov 2026 (Asia/Shanghai, UTC+8). Version 0.1 was 14 Nov 2026. Author: Grabber research run for Enrico Marlon. Changes are listed in §22.
Inputs: research/APP-FIT.md, INVENTORY.md (FR-TM-001 to 099), PARITY-CHECKLIST.md, the marketing captures in `*/shots` with `*/CAPTURE-NOTES.md`, and the app captures in `*/app-shots` with `*/APP-CAPTURE-NOTES.md` (Mattermost Team Edition 12.0.2 and Rocket.Chat 9.0 Community, both self-hosted on the box with made-up demo data).

Clean-room note. The two reference products were studied for behaviour only. This document describes what the Teams tab should do in Solvarium's own words, layout and design tokens. No code, icons, illustrations, copy or brand from either product goes into the Solvarium or Clausarium repositories. Screenshots are kept in the grab folder as private reference and are not shipped.

## 0. Decisions D1-D5 (DECIDED 2026-11-15 by Enrico)

Version 0.1 of this PRD wrote these as assumptions. Enrico answered all five on 15 Nov 2026 (Asia/Shanghai, UTC+8). Two changed the plan: D2 (own header group) and D4 (guests and mobile in the first release). D5 was widened from "Solvarium server" to three hosting modes.

| # | Decision | Status | Was in v0.1 | Where it lands in this PRD |
|---|---|---|---|---|
| D1 | One team per project in Solvarium, one per contract in Clausarium. Team membership comes from project access. | DECIDED 2026-11-15, Enrico. Same as the v0.1 assumption. | Same | §9 data model, PARITY rows 1-2 |
| D2 | Teams is a new top-level header group, the tenth. Label "Teams", group id `teams`, tab id `teamchat`, go key G S, route `#tab=teamchat`. Not inside Community. | DECIDED 2026-11-15, Enrico. Changed. | Inside Community | §13 navigation and naming, cards C01-C02 |
| D3 | Our own build: one server module and one React UI, written in Solvarium and shared with Clausarium as a package. Embedding Mattermost or Rocket.Chat is a rejected alternative (second login, their brand inside our shell, their licence limits). | DECIDED 2026-11-15, Enrico. Same. | Same | §10, FR-TM-066 now Skip |
| D4 | The first release includes guest accounts and a mobile app. Calls and screen share stay Later. Mobile ships as an installable PWA with web push and an offline outbox; a Capacitor store shell is Later. | DECIDED 2026-11-15, Enrico. Changed. | Guests and mobile Later | §14 guests, §15 mobile, sprints S5-S7 |
| D5 | Chat hosting is configurable per organisation, following Mattermost's model: (A) Solvarium server, the default; (B) the customer's own server; (C) Microsoft Teams. Applies to Solvarium and Clausarium. | DECIDED 2026-11-15, Enrico: "configurable: Solvarium server, own server, or Microsoft Teams, following Mattermost's model". Widened. | Solvarium server only | §16 hosting modes, cards C30, C31, C39-C45 |

Release plan that follows from the answers: A ships in the MVP. B (self-host package) and C (Microsoft Teams) come in later sprints. Reasons are in §16.7.

Further questions that do not block S0 are in §20.

## 1. Overview

Project teams in Solvarium and contract teams in Clausarium coordinate through e-mail, phone and outside chat tools today. The schedule, the letters and the cost data live in our apps, but the conversation about them does not. The Teams tab brings team chat into the shell so that a message can point straight at an activity, a baseline, a letter or a COP, and so that the people who can see a project are exactly the people who can read its chat.

Goals for the first release:
- Channels per project team, direct and group messages, threads, mentions, reactions, files, pins, saves, search and notification preferences, at the level a site team expects from a modern chat tool.
- Membership and roles follow Solvarium's existing organisation, member and project-access model. No second account.
- Messages can carry live links to Solvarium objects (activity, phase, baseline, report) and Clausarium objects (letter, COP, WI).
- System posts from our own apps: "Baseline B2 approved", "Schedule updated", "COP-014 status changed".
- Audit rows for deletes, role changes and channel changes.

- Guest accounts for client, subcontractor and vendor people, limited to chosen channels, with an expiry (D4, §14).
- A mobile app: installable PWA with push notifications and an offline outbox (D4, §15).
- An organisation setting for where chat is hosted; the first release runs on the Solvarium server (D5, §16).

Non-goals for the first release: voice and video calls and screen share, store-listed native apps (Capacitor shell is Later), the customer-server and Microsoft Teams hosting modes (later sprints), omnichannel or customer chat, federation, end-to-end encryption, custom emoji, a plugin marketplace, kanban boards.

Users: project managers, planners, cost engineers, document controllers and site leads (the five demo personas: PM, planner, cost control, document control, site).

## 2. What the references do, in one page

Both references share one layout: a left sidebar of channels and direct messages with unread and mention counts, a channel header with a member count and panel buttons, a message list grouped by day, a composer with a formatting bar, and a right-hand pane for threads, members, pinned items, files, info and search.

Differences that matter for our build:

| Behaviour | Mattermost TE 12.0.2 (observed) | Rocket.Chat 9.0 Community (observed) | Our choice |
|---|---|---|---|
| Thread replies | Collapsed reply threads forced on; a Threads view lists followed threads with an Unreads tab (MM 37-38) | Thread replies stay out of the channel unless "Also send to channel" is ticked; Threads list per room (RC 12, 47) | Collapsed threads plus a team-wide Threads view; "Also send to channel" option on replies |
| Right pane | Slides open, width transition 250 ms ease-in-out (MM 33) | Appears instantly, no transition (RC 10) | Slide using our `--dur-base` 200 ms token |
| Pin | Any member can pin from the message menu (MM 26) | Default member role cannot pin; only owners/moderators (RC 31, 36) | Owner, editor and approver can pin; viewer cannot |
| Save for later | "Save" with a Saved messages panel (MM 32, 65) | "Star" with a Starred list (RC 39, 49) | "Save", per user |
| Reminders | Remind submenu: 30 min, 1 h, 2 h, tomorrow, custom (MM 31) | Not available | Later (FR-TM-037) |
| Message priority | Standard / Important / Urgent in the composer (MM 16) | Not available | Later (FR-TM-035), useful for safety notices |
| Discussions | Not available | A sub-room spun out of a message, listed in the sidebar and in the parent channel (RC 43, 89-92) | Later (FR-TM-018); threads cover the MVP |
| Archive | Confirm dialog from the channel menu (MM 52) | A toggle in Edit channel, applied on Save, no confirm (RC 66, 72) | Confirm dialog, owner only, reversible |
| Upload | Preview card above the composer, progress, then a file card in the post (MM 22-23) | Attachment chip inside the composer (RC 27-28) | Preview chip with progress inside the composer, file card in the post |
| Calls | Calls plugin present but in test mode: only admins can start (MM 57-58, 77-79) | "App not enabled" dialog pointing to conference apps (RC 88) | Later, self-hosted SFU (D4) |
| Teams | Team = workspace switcher, one team per URL slug (MM 06) | Team = a main room that groups channels; Teams tab in the directory (RC 04-05, 93-94) | Team = project; switcher in the sidebar header |
| Errors | Full-page "Channel Not Found" / "Team Not Found" with a back link (MM 81-82) | Full-page "Room not found" / "Page not found" with Homepage link (RC 95-96) | Inline empty state inside the tab with "Back to #general" |

## 3. Screen map

![Layout of the Teams tab inside the Solvarium shell](prd-assets/layout.svg)

| Screen | How to reach it | FR ids |
|---|---|---|
| T1 Team home (last channel) | Header group Teams (tenth group, §13), or G S | 001, 055 |
| T2 Team switcher | Click the team name at the top of the sidebar | 001 |
| T3 Channel view | Click a channel in the sidebar | 004, 005, 006, 011, 013 |
| T4 Right pane: thread | Reply count under a message, or "Reply" in the message menu | 015, 017 |
| T5 Right pane: members, pinned, files, info | Header buttons | 031, 027, 006 |
| T6 Threads view | Sidebar "Threads" | 016 |
| T7 Saved / Mentions | Sidebar shortcuts | 022, 032 |
| T8 Search results | Search box in the tab header, Ctrl K for channel jump | 029 |
| T9 Browse channels | "+ Channel" > Browse | 004 |
| T10 Create channel dialog | "+ Channel" > New | 004, 005 |
| T11 Channel settings dialog | Channel name menu > Settings | 006, 007, 044 |
| T12 Add members dialog | Members pane > Add | 044 |
| T13 New message dialog (DM and group) | "+ Message" | 020, 021 |
| T14 Notification preferences (channel) | Channel name menu > Notifications | 042 |
| T15 Teams preferences (account) | Shell account menu > Preferences > Teams | 042, 043 |
| T16 Empty and error states | New channel, no results, no access | n/a |
| T17 390 px layout | Narrow window, phone browser or installed PWA | 055, 057 |
| T18 Guest invite dialog | Members pane > Invite guest | 045, 096 |
| T19 Guest list (org owner) | Settings > Organisation > Guests | 098 |
| T20 Devices | Account menu > Devices | 094 |
| T21 Chat hosting (org owner) | Settings > Organisation > Chat hosting | 083 |

## 4. Design tokens

Use Solvarium's own tokens from `app/src/styles.css` and `app/src/motion.css`. Do not sample colours, fonts or radii from the references.

| Token | Value in Solvarium today | Use in Teams |
|---|---|---|
| `--accent` / `--accent-ink` | #0A7473 | Unread counts, active channel, links, focus ring |
| `--accent-soft` | rgba(10,116,115,.10) | Hover on sidebar rows and messages; mention highlight |
| `--surface` | #FFFFFF | Message list, panes |
| `--text`, `--text-2` | #171717, #404040 | Names and bodies; timestamps and meta |
| `--font-sans` | Inter, Segoe UI, system | All text; `--font-code` for inline and block code |
| `--radius-s/m/l/xl` | 4 / 6 / 8 / 12 px | Chips / buttons and inputs / cards and composer / dialogs |
| `--dur-fast`, `--dur-base`, `--dur-slow` | 140 / 200 / 320 ms | Hover, pane slide, dialog |
| `--ease` | cubic-bezier(.22,1,.36,1) | Pane slide and toasts |

Mention badge: filled `--accent` pill with white count. Unread without mentions: bold channel name, no pill (both references do this, MM 08, RC 08).

## 5. Components and states

Each component lists the states the build and the tests must cover.

| Component | States | Notes from the references | FR |
|---|---|---|---|
| Sidebar channel row | default, hover, active, unread (bold), mention (count pill), muted (dimmed), private (lock), archived (hidden by default) | Unread filter toggle at the top of the list (MM 08) | 011 |
| Team switcher | closed, open, one team (shows "Create team" only for owners) | MM 06 shows the one-team case | 001 |
| Channel header | name + menu, purpose, member count, pinned count, files, info, follow/favourite | Bookmarks bar is shown in Mattermost docs but was not present in TE 12.0.2 | 006, 009 |
| Bookmarks bar | empty (hidden), 1-n links, overflow menu | Our addition for drawing, MDR and schedule links; our design | 009 |
| Message | default, hover (action strip), own vs others, edited marker, deleted placeholder, system message, pinned marker, saved marker, priority label (later) | Hover strip: react, reply, more (MM 25, RC 30, 35) | 013 |
| Message menu | own: reply, follow, mark unread, save, pin, copy link, copy text, edit, delete; others: same minus edit/delete, plus report (later) | MM 26, 30; RC 31, 36 | 013, 031, 032 |
| Composer | empty, focused, typing, with formatting bar shown/hidden, with attachments (uploading / done / failed), editing a message (inline with Cancel/Save), disabled (archived channel or no permission) | Formatting bar toggle and Shift+Enter newline (MM 15-17, RC 21) | 013, 027 |
| Autocomplete | @user (with presence and full name), @channel/@here (with member count warning), ~channel / #channel, /command, :emoji | MM 19-21, RC 23-25 | 022, 023 |
| Emoji picker | open, search, categories, recent | MM 18, RC 22, 37 | 025 |
| Reaction chip | count, reacted-by-me, hover list of names | MM 23, RC 38 | 025 |
| File card | CSV/PDF/image preview, download, open in Solvarium viewer | MM 23, RC 28 | 027 |
| Right pane | closed, opening, open, expanded (wide), loading skeleton | RC 46 shows the expanded thread | 015 |
| Thread pane | root + replies, follow/unfollow, "Also send to channel" | MM 33-36, RC 40-45 | 015, 016, 017 |
| Dialogs | create channel (empty, validation error, filled), add members (search, selected), new message (DM, group), archive confirm, delete confirm | MM 41-54, RC 51-73 | 004, 005, 020, 021 |
| Toast | info, success, error; auto-dismiss 5 s with progress, close button; "Jump to new messages" bar | MM 83, RC 39, 88 | n/a |
| Presence dot | online, away, DND, offline | MM 73-74, RC 79 | 043 |
| Typing line | "Ben is typing…", "Ben and Eli are typing…" | Timeout still UNKNOWN; measure on the local servers in S2 | 036 |

## 6. Motion

Measured on the reference servers with `document.getAnimations()` and computed transition/animation values (APP-CAPTURE-NOTES.md, `capture/motion.json`). Our build uses Solvarium's motion tokens; the reference values are there to confirm the tokens sit in a sensible range.

| Element | Trigger | Properties | Mattermost (measured) | Rocket.Chat (measured) | Teams tab (proposed) |
|---|---|---|---|---|---|
| Right pane | open / close thread, members, pinned | width or translate | 250 ms ease-in-out | 0 ms (instant) | translate, `--dur-base` 200 ms, `--ease`; reduced motion: instant |
| Emoji picker | click emoji button | opacity (tab fade), hover scale | 150 ms linear; hover 200 ms ease-in-out | no motion on the popover; field transitions 180 ms ease | existing `mo-pop` 250 ms |
| Menus | open message or account menu | opacity, transform | 150 ms paper, 100 ms transform, backdrop 225 ms, cubic-bezier(.4,0,.2,1) | none | existing `mo-menu` 160 ms |
| Modal | open / close | opacity, transform | backdrop and modal opacity 150 ms linear; dialog transform 300 ms ease-out | none | existing `mo-dialog` 300 ms; exit 150 ms |
| Toast | appear / auto-dismiss | opacity / keyframes | "Jump to new messages" bar 500 ms | enter 500 ms; dismiss after 5 s (progress bar) | fade + rise `--dur-slow` 320 ms; dismiss 5 s; error toasts stay until closed |
| New message | own post or incoming | height, background-color, opacity | 200 ms ease (height + background); list height 250 ms ease | body opacity 300 ms linear; "New messages" pill 500 ms | background flash `--accent-soft` fading over `--dur-slow`; no height animation |
| Message hover | pointer over a message | background-color | 200 ms ease | n/a | `--dur-fast` 140 ms |
| Formatting bar | toggle | height | 250 ms ease | n/a | `--dur-base` |
| Mobile sidebar (390 px) | open sidebar | transform | 350 ms ease, content push 300 ms linear | 300 ms ease | translate `--dur-base`, overlay fade |

## 7. Responsive behaviour

Reference captures at 390 x 844 (MM 84-86, RC 97-99) show the same pattern in both: the sidebar becomes an off-canvas drawer opened from a menu button, the channel takes the full width, and the right pane (thread) replaces the channel view with a Back button.

| Width | Layout |
|---|---|
| ≥ 1280 px | Sidebar 240 px, channel, right pane 360 px side by side |
| 1024-1279 px | Sidebar 220 px; right pane overlays the channel from the right |
| 600-1023 px | Sidebar collapses to a drawer; right pane overlays |
| < 600 px (390 px target) | Drawer sidebar; channel full width; thread, search and panels open full screen with Back; composer sticks to the bottom above the keyboard |

## 8. Workflows

1. Daily coordination. Ben posts the three-week look-ahead in #planning with the file attached and `activity:A1040` in the text. The chip renders as a link; clicking it opens that activity in Gantt. Chen replies in the thread; Ana gets a badge on Threads.
2. Mention and follow-up. Eli writes "@ana.pm weld repair rate is up" in #site-fabrication. Ana sees a mention count on that channel and in Mentions. She saves the post for the Friday meeting.
3. Document control. Dina creates the private channel #document-control, adds three members, pins "MDR, transmittals, IFR/IFA/IFC status" and adds bookmarks to the MDR register and the transmittal log.
4. System posts. When a baseline approval is written in Solvarium, the server posts "Baseline B2 approved by Ana" to #planning as the Solvarium bot. Clausarium posts "COP-014 moved to Agreed" to the contract team.
5. Direct and group messages. Ana opens "+ Message", picks Chen, and asks for the forecast at completion. She then starts a group message with Ben and Eli.
6. Quieting a channel. Ana sets #cost-control to mentions only and mutes #off-topic. Badges change at once.
7. Search. Ana searches `riser from:ben.planner in:planning` and jumps to the post; private channels she is not in never appear.
8. Archive. The owner archives #hse-observations after a confirm dialog. It disappears from members' sidebars, stays searchable read-only, and can be restored.

## 9. Data model

![Data model sketch](prd-assets/datamodel.svg)

New tables in one migration (`044-teamchat.sql`), prefixed `tc_`, on the existing SQLite / PostgreSQL layer:
- `tc_teams` (id, org_id, app, scope_ref, name, archived_at). `scope_ref` is `project:<id>` in Solvarium and `contract:<id>` in Clausarium.
- `tc_channels` (id, team_id, kind public | private | dm | gdm, name, purpose, header, archived_at, created_by).
- `tc_channel_members` (channel_id, user_id, role member | admin, last_read_post_id, mention_count, notify_level all | mentions | none, muted).
- `tc_posts` (id, channel_id, user_id, root_id, body ≤ 4,000 characters, props JSON for object refs and system posts, edited_at, deleted_at, created_at).
- `tc_thread_follow` (root_id, user_id, following, last_read_at).
- `tc_reactions` (post_id, user_id, emoji). `tc_files` (id, post_id, name, mime, size, storage_key). `tc_pins` (post_id, channel_id, pinned_by). `tc_saves` (post_id, user_id).
- Added in v0.2: `tc_posts.client_msg_id` with a unique key on (channel_id, user_id, client_msg_id) for the offline outbox (§15.4); `tc_guests` (§14); `tc_push_subscriptions` (§15.3); `tc_hosting` (org_id, mode A | B | C, server_url, key_fingerprint, contract_version, entra_tenant, c_storage, updated_by, updated_at) with secrets kept encrypted outside this table (§16.3); `tc_bridge_map` (org_id, local kind and id, Microsoft Teams team, channel or chat id, direction) for mode C2 only.

Access rules: a user can read a team if they have access to its project or contract; private channels and DMs need a membership row; files inherit the channel's rules. Deletes are soft (body cleared, placeholder kept) and write an audit row without the body.

## 10. Integrations and API

- Realtime: the existing SSE stream `GET /api/orgs/:org/stream` gains events `tc.post`, `tc.post_edit`, `tc.post_delete`, `tc.reaction`, `tc.typing`, `tc.read`, `tc.channel`, `tc.member`. Membership is re-checked per event, as collab.mjs already does. If the six-streams-per-person cap is hit, move to a websocket (FR-TM-064).
- REST under `/api/teamchat/…` for teams, channels, posts, threads, reactions, files, pins, saves, search and preferences, with the same API-token scopes as the rest of Solvarium (FR-TM-063).
- Incoming webhooks per channel for system posts, signed with the existing webhook secret scheme (FR-TM-058).
- Object references: `activity:<id>`, `phase:<WBS>`, `baseline:<id>`, `report:<id>` in Solvarium; `letter:<ref>`, `cop:<ref>`, `wi:<ref>` in Clausarium. The server resolves them for permission before rendering a chip.
- Notifications: in-app badges, the existing alert inbox and Web Push to installed PWAs in MVP (§15.3); e-mail digest when the mail transport is ready.
- Clausarium: imports the shared Teams UI package and calls the Teams API of whichever hosting mode its organisation uses; in modes A and B through the auth bridge in §16.6 (D3, D5).
- Hosting: every call goes through the versioned contract `/api/teamchat/v1` and its capabilities call (§16.4).

## 11. Pricing and licence context

No vendor licence is needed for the native build. The reference products were run locally as unmodified free editions for study only. Relevant limits if Enrico ever reconsiders embedding (from APP-FIT §4 and SOURCES.md):
- Mattermost: compiled Team Edition is MIT; server source AGPL-3.0; webapp Apache-2.0. TE has no SSO; Entry caps visible history at 10,000 messages; Playbooks needs Professional. Calls ran in test mode on TE (admins only).
- Rocket.Chat: MIT outside `ee/`. Community allows 100 concurrent users and 5 marketplace apps; from 9.0 LDAP and SAML need a premium plan. Video calls need a conference app installed by an admin.

Hosting modes (D5): mode A needs no third-party licence. Mode B ships under our own licence key, checked offline by `server/licence.mjs`. Mode C needs the customer's Microsoft 365 licences, an Entra app registration with admin consent, and for C2 a paid Azure subscription for Graph metered APIs (message change notifications).

## 12. Competitors and alternatives

Mattermost and Rocket.Chat were the two references. Microsoft Teams is what many clients already use; it is hosting mode C (§16), Later. Slack was not studied. Self-hosted call options for later: LiveKit and Jitsi (both Apache-2.0).

## 13. Navigation and naming (D2)

Solvarium today has nine header groups, signed off on 14 Nov 2026 in ADR 0009 (`docs/decisions/0009-nine-header-groups.md`) and coded in `app/src/workspace/logic/headerNav.js`: Home, Plan, Schedule, Analyse, Report, Assist, Add-ins, Community, Learn. Teams becomes the tenth.

Change plan (read from the clone at de89deac; nothing pushed):

| Item | Today | Change |
|---|---|---|
| `GROUPS` in headerNav.js | 9 entries, comment "nine named groups" | Add `{ id: 'teams', tabs: ['teamchat'] }` after `community`, before `learn`. Update the file comments. |
| Width rule | `slotsFor`: all groups from 1280 px; below that 560 px of chrome plus 80 px a group. Ten groups need 1,360 px with this formula. | Pick one in ADR 0010: (a) all groups from 1,360 px; or (b) 72 px a group, so 560 + 10 × 72 = 1,280 px still holds. Measure the longest localised label before choosing (b). |
| Group shortcuts | Alt+Shift+1..9 by position | Teams at 9, Learn moves to 10. Add Alt+Shift+0 for position 10. Learn's shortcut changes from 9 to 0; write that in What's new. If Enrico prefers no change for Learn, put Teams last instead. |
| Go key | `GO_KEYS`, letters unique; S is free | `teamchat: 'S'` (G then S) |
| Tab id and route | `ids.js`, `state/viewUrl.js` TABS | Add `teamchat`; route `#tab=teamchat&team=<id>&channel=<id>&post=<id>` |
| Window | Lazy windows such as `F174Window` | Lazy `TeamChatWindow` |
| Tests | ADR 0009 lists about 19 suites that pin the structure, among them `app/scripts/test-ws-w2.mjs`, `test-ws-w2-ui.mjs`, `test-nav-ia-ui.mjs` | Update them in the same commit: one group per tab, unique go keys, ten groups, width rule |
| Decision record | ADR 0009 says nine groups | ADR 0010 "Teams as the tenth header group" amends 0009 (card C01) |

Naming clashes. "Team" already means four other things in Solvarium, and "chat" one more. Keep them apart in code and copy:

| Existing meaning | Where | Rule for the Teams tab |
|---|---|---|
| Billing plan `team` | `trial.js` PAID_PLANS | Never reuse the id `team`; plan copy says "Team plan" |
| Resource crews | `tableEngine.js` view `teams` | Schedule copy keeps "crew" or "resource team"; the tab never says "crew" |
| F74 Team window | workspace feature F74 | Rename only if Enrico asks; tooltip of the new tab says "Project team chat" |
| Route `team` | `viewUrl.js`: Settings > Team (T-13-04) | The new route is `teamchat`, never `team` |
| `server/chat/` | AI chat ledger, top-ups, upstream models | The new server module is `server/teamchat/`; events `tc.*`; never `chat.*` |
| Route `mobile` | FEAT-10 phone digest (`MobileDigest.jsx`) | The PWA start URL is `#tab=teamchat`, not `mobile`; the digest stays as it is |

Labels: group "Teams", tab "Teams", i18n keys `nav.group.teams` and `tab.teamchat`. Screen T1 in §3 is reached from the Teams header group or G S.

## 14. Guest accounts (D4, first release)

Who: client representatives, subcontractors and vendors who need one or two channels, not the schedule.

Permission model:

| Rule | Detail |
|---|---|
| Invite per channel | A channel admin, editor or owner invites by e-mail to one or more named channels. No team-wide guest invite. The invite link is single-use and valid 7 days. |
| External-organisation label | Required free text at invite, for example "Vendor: Example Valves". Shown as a badge next to the guest's name everywhere: posts, member lists, autocomplete, search results. |
| Channel banner | A channel with at least one guest shows "This channel includes people from outside your organisation". |
| Expiry | Required. Default 90 days, maximum 365. Shown on the guest's profile and in the guest list. An hourly job disables expired guests: sessions revoked, push subscriptions deleted, offline cache wiped on the next app open. |
| What guests can do | Read, post, reply, react and upload in their channels; DM members of those channels (org setting, on by default); see those channels' members. |
| What guests cannot do | Browse, join or create channels; see other channels or the org directory; search outside their channels; use @channel (org setting, off by default); open any other Solvarium or Clausarium tab; hold API tokens; use webhooks or export; become channel admin. |
| Schedules, cost and contract data | Hidden. Object links (`activity:`, `baseline:`, `cop:` and the rest) render as "Restricted item" for a guest. A member can share a snapshot into the channel (image or PDF of that object, frozen at share time); only then the guest sees it. `server/share.mjs` today shares reports with org members only, so this needs a new share kind. |
| Domain rules | Org owner can set allowed or blocked e-mail domains for guests. |
| Sessions | Shorter than members: 12 h idle, 7 days absolute. MFA for guests is Later with FR-TM-048. |
| Seats | Whether guests count as paid seats is a pricing question for Enrico (§20). |

Security and audit:
- Every check runs on the server: a guest's request for a channel, post, file, search or chip without a membership row gets 404 (not 403, so channel names do not leak).
- Audit rows (audit.mjs, no message bodies): guest invited, accepted, channel added or removed, expiry extended, expired, revoked, converted to member, and each file download by a guest.
- Rate limit on invites per inviter per hour (number to set in S5).
- Data model: `tc_guests` (id, org_id, user_id, email, external_org, invited_by, expires_at, status invited | active | expired | revoked, created_at); guest channel membership uses `tc_channel_members` with role `guest`.

Mode notes: in mode B the same model runs on the customer's server. In mode C guests are the customer's Entra ID B2B guests, managed by their Microsoft 365 admin; our per-channel guest invite is switched off (§16.5).

## 15. Mobile (D4, first release)

### 15.1 Choice

First release: an installable PWA built from the same React code as the shell, with Web Push and an offline-tolerant outbox. Later, only if clients ask for store listings, device management (MDM) or iOS push without installing to the Home Screen: a Capacitor shell around the same web build, with native push through APNs and FCM.

| Option | For | Against | Verdict |
|---|---|---|---|
| Responsive PWA + Web Push | One codebase; no store review; ships with the web release; Web Push works on Android Chrome and on iOS/iPadOS 16.4+ once installed to the Home Screen | iOS push needs the Home Screen install step; Safari has no Background Sync, so the outbox flushes when the app is opened; iOS may clear site storage after weeks of no use | First release |
| Capacitor shell | Same web build inside a native app; store presence; native push; camera and file pickers | Two store accounts and reviews; native push needs an APNs key and an FCM project; release cadence tied to stores | Later (FR-TM-095) |
| React Native | Native feel | A second UI codebase next to the React web app; every feature built twice | Rejected |

### 15.2 Mobile requirements (all MVP)

| FR | Requirement | Check |
|---|---|---|
| FR-TM-090 | Web manifest (name, icons from Solvarium's own brand set, `display: standalone`, start URL `/#tab=teamchat`), service worker with an app-shell cache, install prompt in the account menu | Lighthouse installable check; offline open shows the shell and cached channels |
| FR-TM-091 | Web Push, design in §15.3 | Push received on Android Chrome and installed iOS 16.4+; tap opens the post |
| FR-TM-092 | Offline outbox and read cache, design in §15.4 | Airplane mode: post queues, shows "Waiting to send"; back online it sends once |
| FR-TM-093 | Camera and gallery upload; images downscaled to 2,560 px long edge; location (EXIF GPS) removed unless the user ticks "Keep location" | Server test: stored image has no GPS tags by default |
| FR-TM-094 | Devices page in account settings: device label, last seen, push on or off; revoke one; sign-out clears the cache | Revoke stops push to that device within one minute |
| FR-TM-055 | The 390 px layout from §7 | PARITY row 30 at 390 px |

### 15.3 Push notification design

- Keys: one VAPID key pair per server, from environment variables, never in the repo.
- Table `tc_push_subscriptions` (id, user_id, endpoint, p256dh, auth, device_label, user_agent, created_at, last_ok_at, revoked_at).
- What triggers a push: a DM; a mention of the user; a reply in a thread the user follows; @channel where the user's preference allows it; a guest invite accepted (to the inviter). Each channel's preference (all / mentions / nothing, mute) and the user's Do Not Disturb apply first.
- Suppression: no push if the user has the same channel open in a visible tab or app in the last 30 s (presence plus page visibility).
- Collapse: one notification per channel (tag = channel id); a new message replaces the old one with "3 new messages in #planning".
- Payload: ids only by default (team, channel, post, kind). The service worker fetches sender and channel name when online, and the text only if the org has turned on "Show message text in notifications" (off by default; locked off in mode B unless the customer turns it on on their server).
- Tap: opens or focuses the app at `#tab=teamchat&team=…&channel=…&post=…`.
- Clean-up: a 404 or 410 from the push service deletes the subscription; revoked devices and expired guests lose theirs at once.
- Audit: subscription added and removed, without the endpoint URL in the audit text.

### 15.4 Offline outbox and cache

- Outbox in IndexedDB: client message id (UUID v4), channel, body, files up to 25 MB in total, created_at, attempts.
- Server: `POST …/posts` takes `client_msg_id`; a unique key on (channel_id, user_id, client_msg_id) makes a replay return the first post instead of a duplicate. Migration 044 carries the column.
- Flush on the `online` event, on app open, on stream reconnect, and through Background Sync where the browser has it (Chromium). Retry with backoff 2, 4, 8 … 300 s. After 24 h a message shows "Not sent. Retry or delete".
- Read cache: the last 50 posts of the 20 most recent channels; cleared on sign-out, on guest expiry and when the org turns on "No offline copy on devices".
- The cache is not the record: the server wins on conflict, and an edit or delete made while offline is queued like a post.

## 16. Hosting modes (D5)

### 16.1 What Mattermost does, in our words

Mattermost runs as one server product that a customer either installs on their own hardware (Linux package, Kubernetes operator, or Docker Compose, which Mattermost supports for evaluation only) or rents as Mattermost Cloud (shared or dedicated, with dedicated data in a US region by default). Licence keys unlock paid features on self-hosted servers; one licence covers one deployment. For Microsoft Teams it offers two separate things: (1) a plugin that, since v2.0 in August 2024, only forwards Microsoft Teams chat notifications into Mattermost (the earlier two-way sync of chats and channels was removed); and (2) an app (Beta) that shows Mattermost inside Microsoft Teams, Outlook and Microsoft 365 as a tab, with Entra ID single sign-on and mentions in the Teams activity feed. Sources: research/SOURCES.md, "Hosting and Microsoft Teams (added 2026-11-15)".

The lesson we take: a full two-way mirror with Microsoft Teams was tried by the reference and given up. Showing our chat inside Microsoft Teams is the safer way to meet people where they work.

### 16.2 The three modes

| Mode | Where messages and files live | Who runs it | Sign-in | First available |
|---|---|---|---|---|
| A. Solvarium server (default) | Solvarium's PostgreSQL (SQLite in local dev) and file store, on the Solvarium VPS | Us | Solvarium session: password, magic link, or org OIDC SSO (`server/sso.mjs`, Entra ID supported) | MVP |
| B. Customer's own server | Customer's PostgreSQL and file store (local disk or S3-compatible) | The customer | Solvarium identity assertion, or the customer's own OIDC provider | Later (S9) |
| C. Microsoft Teams | C1: on A or B, shown inside Microsoft Teams. C2: mirrored into the customer's Microsoft 365 tenant | Us plus the customer's Microsoft 365 admin | Entra ID only, restricted to the customer tenant | Later (C1 S10, C2 pilot S11) |

### 16.3 Admin setting per organisation

Org owner only, in Settings > Organisation > Chat hosting (a System Console-style page; not under Settings > Team, which is the member and billing page).

| Field | A | B | C |
|---|---|---|---|
| Mode picker | Selected by default | Shown from S9 | Shown from S10 |
| Server URL | n/a | `https://chat.customer.example` | n/a |
| Connection key | n/a | Pasted once from the customer server's setup screen; stored encrypted; shown as a fingerprint | n/a |
| Status | Health of the local module | Health, server version, contract version, last contact | Admin consent status, Graph subscription status |
| Entra tenant | n/a | n/a | Tenant id; must match the org's SSO tenant |
| App registration | n/a | n/a | Client id; secret stored encrypted on the server, never in the repo |
| Storage for C1 | n/a | n/a | A or B |
| Mappings (C2) | n/a | n/a | Project team to Microsoft Teams team, channel to channel, direction (notify only / two-way pilot) |
| Notification text | On or off (default off) | Set on the customer server | Follows Microsoft Teams |

Switching mode: no live migration. A switch runs an export (JSON plus files) from the old store and an import into the new one, read-only during the copy; history stays readable in the old mode until the import is confirmed. Every change to this page writes an audit row.

Scope: the mode is per organisation. A per-project override is not planned.

### 16.4 One interface for all modes

The Teams UI and the rest of Solvarium talk to one contract, versioned as `/api/teamchat/v1` (REST) plus `tc.*` stream events. The module has three implementations behind it:

| Implementation | Mode | What it does |
|---|---|---|
| Local | A | `server/teamchat/` on the Solvarium server, tables `tc_*` |
| Remote | B | The browser calls the customer's server directly (the same package, run there). The Solvarium server issues a signed identity assertion (Ed25519, 5-minute expiry, audience = that server) and pushes membership changes and system posts to it. No message body passes through Solvarium. |
| Graph adapter | C2 | Translates the contract to Microsoft Graph calls on the Solvarium server. Stores mapping ids and encrypted user tokens; message bodies are not stored at rest (cache off by default). |

Every implementation answers `GET /api/teamchat/v1/capabilities` with flags: threads, reactions (and the allowed set), pins, saves, guests, typing, presence, search, files (and the size limit), edit, delete, dms. The UI hides or disables what a mode cannot do and shows why in a tooltip. One contract test suite runs against all three implementations (the Graph one against a recorded fake).

### 16.5 What degrades in mode C2 (Graph bridge)

| Feature | In C2 | Why |
|---|---|---|
| Channels | Public channels map to standard channels; private to private | Reading private-channel messages needs extra Graph permissions and admin consent (verify the exact permission at build time) |
| Threads | Kept for channels (Teams has root posts with replies, one level). DMs and group chats become flat | Teams chats have no threads; "Also send to channel" has no equivalent |
| Reactions | Only reactions in the Microsoft Teams set mirror; others stay on our side | Different reaction sets (verify the Graph reaction-write call on v1.0 at build time) |
| Mentions | People with a Microsoft account in the tenant map by Entra object id; others become plain text. @channel maps to a channel mention; @here has no equivalent | Identity mapping |
| Posting as the user | Needs each user's own delegated token (they connect once). Users who have not connected post through a bot as "Ana R. via Solvarium" | Graph allows application-only message posting for migration import only |
| Edits and deletes | Mirrored for the author's own posts, a few seconds late | Delegated tokens; change notifications |
| Files | Channel files go to the channel's SharePoint folder, chat files to the sender's OneDrive; SharePoint permissions apply on the Microsoft side, not our channel rules | Microsoft 365 storage model |
| Guests | Entra B2B guests of the customer tenant; our per-channel guest invite is off | Microsoft 365 owns external access |
| Pins, saves, read state, typing, presence | Stay on our side, not mirrored | No matching Graph write path |
| Object chips | Sent as links; open only for people who can sign in to Solvarium | Data boundary |
| Search | Our search covers only what our side holds; full search is in Microsoft Teams | No body storage on our side |
| System posts | Posted by our bot | Same |
| Cost | Change notifications for chat messages need Graph metered APIs tied to a paid Azure subscription (stated in Mattermost's plugin docs) | Microsoft billing |

C1 (our tab inside Microsoft Teams) has none of these losses: it is our UI on A or B storage, signed in with Entra ID, with mentions sent to the Teams activity feed.

### 16.6 Sign-in, data residency and audit per mode

| | A | B | C |
|---|---|---|---|
| Members | Solvarium session; org SSO if set | Assertion from Solvarium, or the customer's own OIDC | Entra ID, tenant-restricted; same people must exist in Solvarium with the same e-mail (we do not create users from Entra) |
| Guests | §14 | §14, on their server | Entra B2B |
| Clausarium | Auth bridge (below) | Same bridge, token issued by the customer server | Clausarium's Microsoft sign-in is already tenant-restricted, so C fits it without a bridge for identity |
| Data at rest | Solvarium VPS (Hostinger; region to be written into docs/ops) | Customer's servers only. Solvarium keeps the org setting, server URL, key fingerprint and config audit | Customer's Microsoft 365 tenant (C2) or A/B (C1). Solvarium keeps mapping ids and encrypted tokens |
| Push | Browser push services carry encrypted, ids-only payloads | Same, sent by the customer server | Microsoft Teams notifications |
| Audit | audit.mjs rows: deletes, role changes, channel changes, guest events, hosting changes | The same rows on the customer server, with an export endpoint; config changes also on Solvarium | Solvarium audits connect, disconnect, consent and mapping changes; message events are audited in Microsoft 365 (Purview) |
| Backups | Existing Solvarium backup (`backup.mjs`) | Customer runs the backup step shipped in the package | Microsoft 365 |

Clausarium auth bridge (mode A and B). Clausarium runs at 127.0.0.1:8010 on one laptop and signs in with Microsoft, restricted to the company tenant (`backend/app/ms_auth.py`, tenant from `MS_TENANT_ID` or a stored value; the file still marks this opt-in until a tenant app registration exists and a live sign-in is proven). Flow: Clausarium's frontend sends its Microsoft id token to `POST /api/teamchat/v1/session/exchange` on the Solvarium server (or the customer server in B). The server checks issuer = the configured tenant, audience = our app registration, expiry and signature against Microsoft's keys, maps the Entra object id or e-mail to a Solvarium member, and returns a 15-minute chat token, renewed while the tab is open. The Solvarium server must allow the origin `http://127.0.0.1:8010` for these routes only. If the laptop is offline, the outbox (§15.4) holds messages.

### 16.7 Why A first, then B, then C

- A is the only mode the MVP needs: every first-release feature (guests, mobile, object chips) is built and tested once, on our own server.
- B is the same package run elsewhere, so it is mostly packaging, a remote client and an upgrade path. It waits until the contract is stable, which the MVP proves.
- C1 (our tab inside Microsoft Teams) is low risk and gives Microsoft Teams users the full feature set. C2 (two-way Graph bridge) is the riskiest piece: the reference removed exactly this, Graph needs per-user tokens to post, and the message subscriptions cost money. C2 is a pilot behind a go/no-go after C1 and the notification forward (FR-TM-089) are live.
- One reason to move B earlier: if a first customer refuses to store project chat on our server. In that case swap S8 and S9.

### 16.8 Mode B package

- One container image of the Teams server module, built from the same code as mode A. Name to be chosen; not a reference product's name.
- `compose.yaml` with the server, PostgreSQL 16 and a volume for files; S3-compatible storage optional. A plain Linux path (Node service under systemd) for customers without containers.
- Config by environment: database URL, public URL, file store, Solvarium issuer public key, push VAPID keys, licence key. Nothing secret in the image.
- Licence: the existing Ed25519 offline check (`server/licence.mjs`) verifies the key; no call home is required.
- Upgrades: semantic versions; numbered migrations run on start after an automatic `pg_dump`; the server reports its contract version and the shell refuses a server outside the supported range with a clear banner.
- Health endpoint, log rotation, and a one-page runbook (install, upgrade, backup, restore, rotate keys).

## 17. Requirements by release

Counts follow INVENTORY v2.0 (99 rows): MVP 42, Later 38, Skip 19. Version 0.1 of this PRD listed 30 MVP ids while the inventory said 32, because guests (045) and embedding (066) were marked MVP but deferred. Now the two agree.

MVP (S1-S7), 42 ids:
- Reference features (32): 001, 002, 003, 004, 005, 006, 009, 011, 013, 015, 016, 020, 021, 022, 023, 025, 027, 029, 031, 032, 036, 042, 043, 044, 045 (guests, D4), 055, 057 (mobile, D4, as a PWA), 058, 063, 064, 073, 077.
- Our own (10): 083 hosting setting, 084 one chat contract, 090 PWA, 091 web push, 092 offline outbox, 093 phone upload, 094 devices page, 096 guest invite, 097 guest data boundary, 098 guest review.
- Plus audit rows and object links, as in v0.1.

Later, 38 ids:
- Reference (31): archive/restore and convert (007), read-only channels (008), sidebar categories (010), channel join requests (012), edit history (014), "also send to channel" (017, cheap, may move into MVP), discussions (018), move a thread (019), group mentions (024), file search across channels (028), drafts (033), scheduled posts (034), priority and acknowledgement (035), reminders (037), read receipts (038), calls and screen share (039-040, D4), SAML and LDAP sign-in (047; OIDC sign-in already exists in the shell), MFA (048), retention and export (050, 078), moderation (052), Microsoft Teams interop (054, now modes C), slash commands and bots (059-061), checklists tied to milestones (067), boards (068), AI thread summary with the Solvarium agent (071), auto-translation (072), location sharing (080).
- Our own (7): 085 and 086 mode B; 087, 088, 089 mode C; 095 Capacitor store apps; 099 Clausarium auth bridge (first sprint after the MVP gate).

Skip, 19 ids: custom emoji (026), AI search (030), call transcription (041), attribute-based access (046), E2E encryption (049), burn-on-read (051), shared channels between servers (053), desktop apps (056), marketplace (062), MCP endpoint (065), embedding a reference product (066, rejected under D3), omnichannel (069, 070), LDAP group sync (074), HA cluster (075), Slack import (076), prune (079), calendar presence (081), out-of-band channel (082).

Acceptance for the MVP: the T1 rows of PARITY-CHECKLIST.md pass (v0.2: 37 T1 rows), plus the screen and state list in §5 at 1440 px and 390 px, on Android Chrome and an installed iOS 16.4+ web app.

## 18. Gaps for Solvarium and Clausarium

| Gap | Solvarium today | Work |
|---|---|---|
| Header group | Nine groups, ADR 0009 | Tenth group `teams`, ADR 0010 (§13) |
| Project-scoped channels | Community channels are org-wide | New `tc_teams` / `tc_channels` with project scope |
| DMs and group DMs | None | `kind` dm / gdm with membership |
| Read state and unread counts | None for comments | `last_read_post_id`, `mention_count`, thread read state |
| Files on messages | None in collab | `tc_files` with storage and previews |
| Pins and saves | None | `tc_pins`, `tc_saves` |
| Notification preferences | Alert inbox only | Per channel level and mute |
| Typing indicator | Presence only (45 s window) | `tc.typing` event with a short timeout |
| Guest role | None; `share.mjs` shares to org members only | `tc_guests`, role `guest`, snapshot share kind (§14) |
| PWA and push | No manifest or service worker in `app/public`; FEAT-10 phone digest is read-only | Manifest, service worker, VAPID, `tc_push_subscriptions` (§15) |
| Idempotent posting | n/a | `client_msg_id` unique key (§15.4) |
| Hosting modes | One deployment on the VPS | Capabilities call, remote client, Graph adapter (§16) |
| Clausarium multi-user | Single user, local only, Microsoft sign-in opt-in | Auth bridge to the Solvarium server (§16.6) |

## 19. Gaps in this research (not reached, and why)

- Channel bookmarks: in Mattermost's docs, not present in TE 12.0.2. Behaviour for our bar is our own design.
- Mattermost Boards and Playbooks: not reachable without a Professional licence or bundle; no licence or trial was entered.
- Calls for a normal user (Mattermost) and video conference (Rocket.Chat): need admin settings or app installs; the admin-started call widget was captured instead.
- Rocket.Chat pin for a member, Omnichannel, threads filter menu: permission, off by default, and a headless click failure respectively.
- Collapsed-threads user toggle: server forces it on.
- Typing-indicator timeout and @channel confirm threshold: not measured yet (parity items 17 and 24).
- Reduced-motion behaviour of the references: not emulated in this run.
- Hosting modes: Mattermost's self-hosted, Cloud and Microsoft Teams material was read from its public docs and release notes on 15 Nov 2026. No Microsoft 365 tenant, Azure app registration or Graph call was used; Graph permission details marked "verify" in §16.5 need a test tenant.
- Mobile: no phone was used; Web Push on iOS is from public platform notes and must be checked on a real device in S7.

## 20. Further open questions

1. Who can create channels: owners and editors only, or every member?
2. Should viewers be able to post, or read only?
3. Message retention: keep forever as a project record, or a set period?
4. Should a channel per COP or per letter thread be created automatically in Clausarium?
5. Is "Also send to channel" worth pulling into the MVP?
6. Do guests count as paid seats, and is there a cap per project?
7. Teams at position 9 (Learn's Alt+Shift shortcut moves to 0) or position 10 (no change for Learn)?
8. Width rule for ten groups: all groups from 1,360 px, or narrower group slots so 1,280 px still holds?
9. Push text: keep "no message text in notifications" as the default?
10. Mode C: which customer tenant can serve as the first test tenant for C1 and the C2 pilot?

## 21. Screenshot index (reference only)

Each caption: screen, how it was reached, what happens, FR ids, source.

![MM 07 main layout](mattermost/app-shots/07-main-layout-planning-channel.png)
*MM 07. Channel view, Planning. Reached from the sidebar. Sidebar with mention counts, header with member and pin counts, day-grouped list, composer. FR 004, 011, 013. Source: local Mattermost TE 12.0.2.*

![RC 07 main layout](rocketchat/app-shots/07-main-layout-planning-channel.png)
*RC 07. Same channel in Rocket.Chat. Header buttons for call, info, threads, discussions, search, mentions, members. Thread summary rows under messages. FR 004, 011, 015. Source: local Rocket.Chat 9.0.*

![MM 19 mention autocomplete](mattermost/app-shots/19-composer-at-mention-autocomplete.png)
*MM 19. Composer, typing "@". List of members with full names and presence. FR 022.*

![MM 22 upload preview](mattermost/app-shots/22-composer-file-upload-preview.png)
*MM 22. Composer after choosing the demo CSV. Preview card with progress before sending. FR 027.*

![MM 26 message menu](mattermost/app-shots/26-message-more-menu-own.png)
*MM 26. More menu on an own message: reply, forward, follow, mark unread, save, remind, pin, copy text, copy link, edit, delete. FR 013, 031, 032, 037.*

![MM 33 thread pane](mattermost/app-shots/33-thread-right-pane-open.png)
*MM 33. Thread opened in the right pane from the reply count. Pane slides in over 250 ms. FR 015.*

![MM 37 threads view](mattermost/app-shots/37-threads-view-list.png)
*MM 37. Threads view with Followed and Unreads tabs. FR 016.*

![RC 46 expanded thread](rocketchat/app-shots/46-thread-expanded-wide.png)
*RC 46. Thread pane expanded to wide, with "Also send to channel". FR 015, 017.*

![MM 43 create channel](mattermost/app-shots/43-create-channel-dialog-filled-private.png)
*MM 43. Create channel dialog, filled, private selected. FR 004, 005.*

![RC 52 validation](rocketchat/app-shots/52-create-channel-dialog-validation.png)
*RC 52. Create channel with an invalid name: inline error under the field. FR 004.*

![MM 54 group message](mattermost/app-shots/54-new-group-message-dialog-two-selected.png)
*MM 54. New message dialog with two people selected, which creates a group message. FR 021.*

![MM 61 search results](mattermost/app-shots/61-search-results-rhs.png)
*MM 61. Search results in the right pane with Messages and Files tabs. FR 029.*

![MM 66 channel notifications](mattermost/app-shots/66-channel-notification-preferences-dialog.png)
*MM 66. Channel notification preferences: mute, ignore @channel, all / mentions / nothing, thread replies. FR 042.*

![MM 73 status menu](mattermost/app-shots/73-account-status-menu-open.png)
*MM 73. Account menu with status (online, away, DND with durations, offline) and custom status. FR 043.*

![MM 78 incoming call](mattermost/app-shots/78-call-incoming-recipient-view.png)
*MM 78. Recipient view of a DM call started by the admin: banner and "Incoming call" card. FR 039 (Later).*

![RC 39 toast](rocketchat/app-shots/39-message-starred-toast.png)
*RC 39. Success toast after starring a message; auto-dismiss after 5 s. FR 032.*

![MM 84 390 px](mattermost/app-shots/84-mobile390-main-channel.png)
*MM 84. Channel at 390 x 844: drawer sidebar, full-width list. FR 055.*

![RC 98 390 px thread](rocketchat/app-shots/98-mobile390-thread.png)
*RC 98. Thread at 390 x 844 opens full screen with Back. FR 015, 055.*

Full lists with visible labels: `mattermost/APP-CAPTURE-NOTES.md` (89 shots) and `rocketchat/APP-CAPTURE-NOTES.md` (99 shots).

## 22. Changelog

| Version | Date (UTC+8) | Change |
|---|---|---|
| 0.2 | 15 Nov 2026 | D1-D5 marked DECIDED (Enrico, 2026-11-15). D2: Teams is a tenth header group (§13). D4: guests and mobile in the first release (§14, §15); mobile chosen as PWA plus Web Push plus offline outbox, Capacitor later. D5: three hosting modes after Mattermost's model (§16). New FR-TM-083 to 099. MVP count 30 (as listed in v0.1) to 42. Sprints re-sequenced in REF-ROADMAP v0.2 (S0-S11), cards C31-C46 added. |
| 0.1 | 14 Nov 2026 | First draft with D1-D5 as assumptions. |
