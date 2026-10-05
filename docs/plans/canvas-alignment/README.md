# Canvas alignment, 3 Oct 2026

Comparison of the design canvas "SchedMate Spider Feature Screens" (75 feature screens F01-F75, 12 workspace screens U01-U12, version 1790994882-8db3) with the app on `claude/determined-lamport-360cmn` at `5e19175` (PR #4 merged plus draft PR #6, wave 2).

## The rule (owner, 3 Oct)

"Fix the app to match" means: never delete or oversimplify a feature the app already has. Add the canvas features alongside the existing ones, unless an item is really far-fetched. Far-fetched items are listed below, not silently dropped. The canvas itself is not changed.

The comparison standard comes from `docs/WORKSPACE.md`: the board is the target look, the app's own styling wins where they differ, "cleaner and calmer than the mock is fine, less functional is not". So the test is function and content, not pixels.

## Result of the comparison

Seven read-only passes, one per cluster, each with file:line evidence, severity and fix size. Nothing was run; "covered" means code plus a test, or reused existing code.

| Report | Boards | Match | Gaps | Blocker | Major |
|---|---|---|---|---|---|
| [w1-w2](w1-w2.md) | F02 U01 U02 U03 U04 U05 U10 U11 | 0 | 8 | 1 | 8 |
| [c01-c02](c01-c02.md) | F01 F09 F20 F24 F26 F49 F03 F04 F15 F21 F61 F69 | 4 | 8 | 0 | 11 |
| [c03-c04](c03-c04.md) | F06 F07 F22 F39 F52 F53 F55 F72 F10 F18 F19 F23 F25 F41 F44 | 4 | 11 | 3 | 22 |
| [c05-c06](c05-c06.md) | F11 F14 F17 F51 F57 F32 F58 F59 F64 F68 F73 | 4 | 7 | 1 | 9 |
| [c07-c08](c07-c08.md) | F12 F13 F16 F45 F65 F70 F05 F31 F34 F36 F46 F54 F62 F67 | 2 | 12 | 0 | 18 |
| [c09-c10](c09-c10.md) | F43 F60 F63 F66 F08 F27 F29 F33 F37 F38 F42 F47 | 3 | 9 | 2 | 17 |
| [c11-c12](c11-c12.md) | F30 F35 F71 F74 F75 F40 F48 F50 F56 | 2 | 7 | 0 | 12 |
| Total | 81 compared | 19 | 62 | 7 | 97 |

Every one of the 81 boards has a descriptor, a window, strings and tests. Six boards have no build at all (the w3 cluster): F28 command palette and hotkey sheet, U06 quick access and context menus, U07 drag and drop, U08 multi-project workspace, U09 presets and focus mode, U12 discoverability. The other session stopped w3 with unpushed work; it is rebuilt here from the boards.

### The 7 blockers (a listed Must story or a [NEW] control is absent)

| Board | Gap | Report |
|---|---|---|
| F02 | No unsaved-changes prompt or unload guard (SP-04-10) | w1-w2 |
| F14 | Material histogram type is hard-disabled even when materials exist (SP-11-13) | c05-c06 |
| F18 | Priority model not usable: effective, relative, phase priority, ARCL urgency (SP-06-30, SP-05-18) | c03-c04 |
| F18 | Previous-version support has no fields and cannot run (SP-06-29, SP-06-34) | c03-c04 |
| F23 | The critical threshold saved in project properties is read by nothing (SP-05-33); the app reads `ext.F06` | c03-c04 |
| F60 | The Risk menu (Settings Ctrl+, / Analyze Ctrl+R / Success probability / Re-create trends / Synchronize / Delete results) does not exist | c09-c10 |
| F08 | The acceptance register has 17 of the 110 AT ids (SP-20-38) | c09-c10 |

**Status at merge (3 Oct):** the six w3 screens were built by the other session and landed with PR 6 (all 87 screens exist on `main`); the w3 builds from this alignment (`ws-align/w3a`, `ws-align/w3b`) were not merged. The clusters c01-c12 and w1-w2 fixes are merged. Anything in the reports not yet fixed is listed in `STATE.md` ("Not added on purpose") or stays open in the cluster report status tables.

## Decisions on what is added and what is not

**Added** (the work of this branch): every gap in the reports that is a control, a menu, a panel, a column, an export or an option, a display of data the app already has, or the wiring of an existing setting; the six w3 screens; and the Must stories.

**Not added, listed for the owner (far-fetched here, or a different kind of decision):**

| Item | Why it is not done |
|---|---|
| F18 priority model and previous-version scheduling; F19 backward direction, ALAP, adjust durations, most-likely schedule | They change scheduling semantics in the trusted engines (`engine.js`, `analysis/parity/spider*.js`). A change there needs a failing test and an owner decision. The UI around them is added; the engine behaviour is not. |
| F57 per-day availability enforced in levelling | Same: levelling engine change. |
| F11 "Minimize parallel activities" shrinking a levelled schedule | Levelling engine change. |
| F66 per-field distributions and sampling of Volume and Productivity | Monte Carlo kernel change. |
| F51 named-crew entity in the chat agent | `CLAUDE.md` keeps the agent stable; needs an owner decision. |
| F45 IFC 4D (SP-14-12, SP-AA-29, Could, S4) | A new 3D format pipeline. |
| F37 Academic tier enforcement and the sign-in-free viewer | Product, licensing and hosting decisions. |
| F67 FTP, SFTP and cloud distribution channels | Need server connectors and accounts. |
| F04 satellite hammock and hammock minimum quantity under levelling; F69 adjust durations and river scenes AT-032 / AT-033 | Could-priority, tied to the levelling engine or to client fixtures. |
| U10 grouped navigation as the default (SP-UX-10-01) | CLOSED 2026-10-05: the owner confirmed grouped navigation as the default (decision D11, `docs/plans/decisions-2026-10-03.md`; answer in `docs/plans/decisions-2026-10-05-review.md`). `header.nav` defaults to 'groups'; the flat tab row stays as opt-in. Not a "not added" item any more. |

Anything found while fixing that belongs in this list is added to it, with the reason.

## How the fixes are organised

One branch per cluster off `claude/canvas-alignment`, each following `docs/WORKSPACE.md` and the working discipline in `CLAUDE.md` (failing test first, suites of the area kept green, build and the single-file size budget checked). The branches merge back here with keep-both in `package.json`, `test.yml` and the App mixin lists. The comparison reports are the work lists.
