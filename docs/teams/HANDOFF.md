# HANDOFF: /grab Teams (Mattermost + Rocket.Chat) for Solvarium and Clausarium

Entry point for the next person or agent. Version 0.2, 15 Nov 2026 (Asia/Shanghai, UTC+8); v0.1 was 14 Nov 2026.

## Status
Enrico decided D1-D5 on 15 Nov 2026 (PRD §0): one team per project; Teams is the tenth header group; our own module shared by both apps; guests and a mobile app in the first release (PWA with web push and an offline outbox; Capacitor store apps later); chat hosting configurable as Solvarium server (A, MVP), customer's own server (B, later) or Microsoft Teams (C, later), after Mattermost's model.

## Read in this order
1. `PRD.md` v0.2 (or `PRD.html` offline, `PRD.pdf`). Decisions at the top (§0); new sections §13 navigation, §14 guests, §15 mobile, §16 hosting modes; changelog §22.
2. `REF-ROADMAP.md` v0.2: cards C01-C46 in sprints S0-S11; MVP gate after S7.
3. `PARITY-CHECKLIST.md` v0.2: 60 rows (T1 37, T2 13, T3 9, Skip 1); T1 rows are the MVP gate.
4. `INVENTORY.md` / `INVENTORY.json` v2.0: 99 rows (82 reference features plus 17 of our own, FR-TM-083 to 099); MVP 42, Later 38, Skip 19.
5. `research/APP-FIT.md`: where the tab plugs into each repo, stack options, licences.
6. `mattermost/APP-CAPTURE-NOTES.md`, `rocketchat/APP-CAPTURE-NOTES.md`: every app screenshot with its visible labels, skips and the motion table.
7. `*/CAPTURE-NOTES.md` and `*/shots/`: public marketing pages.
8. `research/SOURCES.md` (Mattermost hosting and Microsoft Teams sources added 15 Nov), `research/CODE-STUDY.md`, `research/SELF-HOST.md`, `GATE.md`.

## What exists on the box
- Reference servers (throwaway, demo data only): Mattermost TE 12.0.2 on 127.0.0.1:8065, Rocket.Chat 9.0 Community on 127.0.0.1:3000. Start/stop with `start-teams-stack.sh` / `stop-teams-stack.sh`. Demo accounts and passwords are in `secrets/` (chmod 600, not in any zip or upload).
- Capture tooling: `capture/daemon.py` keeps one headless Chromium session alive and runs snippets dropped in `/tmp/pwq`; `capture/run.sh` sends a snippet; `capture/helpers.py` has `shot()`, label reading and the motion observer; `capture/make_notes.py` rebuilds the notes from `capture/labels.json` and `capture/motion.json`.
- Repos studied (read-only shallow clones): `apps/solvarium` at de89deac, `apps/clausarium` at da074b8c. Nothing was pushed.

## Rules that still apply
- Clean-room: no code, icons, illustrations, copy or brand from either reference in Enrico's repos. Screenshots stay in the grab folder and Drive as private reference.
- Do not change admin settings on the reference servers, register with either vendor, start trials or enter licences.
- No client names from Clausarium project packs in any report.
- Mode C work needs a Microsoft 365 test tenant that Enrico provides; no Azure app registration or Graph call was made in this research.

## Superseded files
`_v1/` holds the 14 Nov versions of PRD, roadmap, handoff, inventory, parity and SOURCES for comparison.

## Next actions
1. Enrico answers the open questions in PRD §20 (guest seats, Teams position 9 or 10, width rule, push text default, a Microsoft 365 test tenant for mode C).
2. Start S0 cards C01-C03 (ADR 0010 and 0011, register the tenth group, migration 044).
3. During S2, measure the typing timeout and the @channel confirm threshold on the local servers and update PARITY rows 17 and 24.

## Package
- `teams-chat-grab-part1of2.zip` (≤ 25 MB): PRD files, roadmap, handoff, app capture notes, inventory, parity, research, capture JSON and scripts, both app-shots folders.
- `teams-chat-grab-part2of2.zip` (≤ 25 MB): marketing captures (`*/shots`, `*/CAPTURE-NOTES.md`, `*/sitemap.md`).
- Neither zip contains `secrets/`, the cloned repos or the vendor source clones.
- The two zips are the 14 Nov v0.1 package and were not rebuilt for v0.2; the v0.2 documents are uploaded separately with a v2 suffix.
