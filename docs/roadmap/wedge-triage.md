# Wedge triage of the 36 tracker rows

PROVISIONAL: owner confirms the wedge. Nothing here is a decision until the owner picks it.

Candidate wedge: offshore / EPC planners open a P6 XER, get a resource-feasible AIRL schedule shorter than P6 levelling, and export it back to P6 with zero diffs.
Source: docs/roadmap/premortem-2026-11.md, Step 1 (A2, A3, A7). Data: `focus` field in docs/tracker/features.json.

- `wedge`: on the path (open file, schedule and level, compare, export) or the shell needed to reach it.
- `keep-hidden`: works; keep it, hide it from a new user (Focus mode in the Layout menu hides the header groups).
- `park`: stop work until the wedge ships.

Header groups shown by Focus mode (one list, `FOCUS_GROUPS` in app/src/workspace/logic/focusMode.js): home, plan, schedule, analyse, report. Default OFF.

## wedge (8)

- accuracy-gates: the proof that Solvarium beats P6 levelling and matches the originals.
- planlab-parity: the compare screen (AIRL against P6 and Spider results).
- projects-home-panes: the first screen; where a XER is opened.
- p6-toolbars: P6 planners recognise the toolbars; lowers the learning cost.
- login-accounts: sign-in is needed to reach anything.
- demo-pack: a new user sees a result before owning a file.
- main-pages-ui: the pages of the path (schedule, data, reports) on the B1 library.
- release-gates: the gates that stop a broken load (9 Nov) shipping again.

## keep-hidden (14)

- rust-engine: faster engine; no user-visible need for the wedge yet.
- spider-finish-items: Spider real-data proof; Spider is not the wedge customer.
- audit-v2: DCMA checks; useful, not the first minute.
- f01-activity-properties: engine-gated fields; works, not on the path.
- craft-revamp: shell look; the part the path needs is in projects-home-panes.
- parity-a2: parity page layout; internal.
- new-tab: What's new list; works.
- demo-logins: test tool for named accounts.
- b1-atoms: internal component layer.
- project-folders: folders tab; convenience.
- left-panel: favourites and quick templates; convenience.
- solv-bridge: MCP and CLI; developer feature.
- surface-map: internal guard.
- release-notes-page: public changelog page; works.

## park (14)

- gridcraft-link: spreadsheet shared with Milestone; a second product.
- chat-tab: 44 rows, 19 missing; the chat is not the wedge.
- canvas-boards: matching design boards is polish.
- extensions-community: Store and Community; no users yet to fill them.
- learning-models: small models; research.
- excel-addin: Excel host; a different customer path.
- spider-help-parity: parity with Spider help topics.
- spider-windows-gap: 71 Spider window gaps.
- agent-jev-memory: agent memory and templates.
- xlg-unplanned-boards: 20 boards named in no PRD.
- window-light-pass: light theme of 51 windows.
- catalogue-fits: catalogue page fits.
- sharedkey-features: 12 sharedKey features.
- i18n-review: human locale review; English first for this wedge.
