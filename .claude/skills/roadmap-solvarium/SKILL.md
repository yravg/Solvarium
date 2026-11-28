---
name: roadmap-solvarium
description: Sync this session with the Solvarium development roadmap before and after work. Reads the roadmap artifact, the Hub board, STATE.md, HANDOFF.md and the PRD coverage table, tells you what is Now, which gate is next and what the owner still owes. Also produces the Friday status brief and updates the roadmap. Use at session start, before picking work, after finishing a unit, and on Fridays.
---

# /roadmap-solvarium

One roadmap, many writers (Claude Code, Hermes, Cursor, the manager agent). This skill keeps them on the same page.
Plan: Now / Next / Later, six two-week sprints, four gates. Commit to Now only.

Where each fact lives (do not copy it elsewhere, read it from here):

| Fact | Source |
|---|---|
| Plan, dates, gates, owner decisions, risks | Roadmap artifact, owner view: https://claude.ai/artifact/DeTvLBHAU8RfP7d5NRk6sa (Claude sessions read it with the Artifact tool, `action: "read"`; boards Main, Timeline, Sprint1, Cadence, Risks). It has no repo copy yet: other agents take Now and the next gate from `STATE.md` and the PRD coverage table |
| Live cards, claims, progress | `docs/handoff/open-tickets.md` and `node tools/coord.mjs status` |
| Requirement status | `docs/requirements/planlabai.prd.md` coverage table. It is the one status source, not the canvas |
| Current facts | `STATE.md` (under 40 lines) |
| History | newest sections of `HANDOFF.md` |
| File claims | `node tools/coord.mjs status` |
| Brief template | `docs/roadmap/friday-brief.md` |

## 1. Sync (start of session)

1. `bash tools/session-start.sh`, then read `STATE.md` and the newest `HANDOFF.md` sections.
2. Read the roadmap artifact (agents without the Artifact tool: `STATE.md` and the PRD coverage table). Note: today's sprint, the next gate, the Now list, owner decisions due.
3. Read `docs/handoff/open-tickets.md` for leftover work.
4. `node tools/coord.mjs status`, then claim your files. Never touch another agent's claimed files.
5. State in one line: sprint, next gate and date, the card you take. Work on Now only. If the task is not in Now, say so and ask the owner or the manager.

## 2. During and after work

- Commit each finished unit at once (own files only), end the body with `PRD: T-xx-yy`, push.
- Report a finished PRD row or a failing gate: `FROM=<your name> bash tools/manager.sh "<message>"`.
- Replace the facts in `STATE.md`, append a dated section to `HANDOFF.md`. Work with no record is lost work.
- Owner question with a due date and default: add it to the batch list (Risks board), do not ask ad hoc. After 2 working days without an answer the written default applies.

## 3. Friday brief

```bash
bash tools/manager.sh --brief
```

The manager fills `docs/roadmap/friday-brief.md` from the Hub, the PRD table, STATE.md and the last gate run. Output is printed and saved to `.checkpoints/last-brief.md` (gitignored). Unknown numbers stay as open brackets. Post the brief to the owner; do not edit numbers by hand.

## 4. Change the roadmap

Dates and scope are the owner's. A session may update the artifact only for facts the owner approved (moved gate, closed decision, finished sprint). Otherwise raise it with the manager.

1. Read the artifact (`action: "read"`, `path` for one board file) and build on the live version. Another session may have edited it.
2. Edit the board file, publish with the Artifact tool using `url` of the artifact. Send `canvas.json` only when the layout changes.
3. Note the change in `HANDOFF.md` with the date and reason.

## Rules

- Commit to Now only. Next is likely, Later is exploratory.
- Planning cadence and release cadence are separate; the owner decides the release.
- Flag early with a number: a late item states its reason and new date.
- One writer per area; claim before editing.
- Never put tokens, keys or client file names in the repo or the artifact.
