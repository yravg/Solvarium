# Open tickets (2026-11-13)

Codes are local; commit bodies still use `PRD: T-xx-yy`. Do not run Hub CLI (`hub.mjs`, `board_claim`).

| Code | Pri | Area | What |
|---|---|---|---|
| T-CHROME-01 | done | Assist | Assist history rows show the last-turn snippet (same helper as Home). |
| T-CHROME-02 | done | Shell | P6 and Spider menu-bar mode wrap `BarComp` so Focus / title-fold sit on that row when the title bar is hidden. |
| T-CHROME-03 | done | Home chat | Thread rail shows a one-line snippet of the last turn under the title. |
| T-CHROME-04 | done | Header | Project pill grows up to 280 px and ellipsizes; Level / Optimize stay (T-02-10). |
| T-CHROME-05 | done | Home | Below 720 px the thread history rail is off (hamburger still lists chats). An empty open chat shows the thread + empty line; composer takes focus. |
| T-CHROME-06 | done | Home chat | Archived chats sit in a collapsed Archived group; Restore on the row menu. Search still finds them. |
| T-CHROME-07 | done | Home chat | Thread log now owns `overflow-y: auto` (Assist contract). Focus also hides `.wq-toprow` and `.home-mb`. |
| T-CHROME-08 | done | Assist | Focus folds both Assist rails to stubs (peek still opens them). The thread takes the width, like Home. |
| T-CHROME-09 | done | Home chat | Thread composer is 112 px (hub stays 68 px) and the user can drag it taller, capped at 40 vh so the log stays. |
| T-CHROME-10 | done | Assist | Assist page type box starts at 72 px / 13 px type (the dock composer is unchanged). |
| T-CHROME-11 | done | Assist | Focus hides Examples / Templates / Build / Audit and the scenario strip. Thread and Network stay. |
| T-CHROME-12 | done | Assist | Assist / dock History puts archived chats in a collapsed Archived group with Restore, the same as Home. Search still finds them. |
| T-CHROME-13 | done | Shell | Focus button shows the word Focus (not only a maximize icon) so it is findable on the title bar. |
| T-CHROME-14 | done | Home | Focus hides the Home hub side menu so the greeting and composer take the width. |
| T-CHROME-15 | done | Home | Focus folds the Home thread chat list to a stub; click the stub to peek it over the thread, like Assist. |
| T-CHROME-16 | done | Shell | Focus exit pill sits below the tab row so it does not cover the Focus button. |
| T-CHROME-17 | done | Chat | Home and Assist last-turn previews wrap to two lines so more of the last message is visible in the list. |
| T-CHROME-18 | done | Home chat | Two-line Home snippets actually show: `.home-sr span` nowrap no longer clips them to one line. |
| T-CHROME-19 | done | Shell | Removed the Focus overlay pill. Exit is the Focus button on the tab row, Esc, or Ctrl+Alt+F. |
| T-CHROME-20 | done | Home | Focus shortens the Home thread bar and hides Open in Assist so the log is taller. |
| T-CHROME-21 | done | Home | Focus starts the Home thread composer at 88 px (still resizable) so more history is on screen. |
| T-CHROME-22 | done | Ops | Production auto-deploys from `main` every 5 min (`schedmate-autodeploy.timer`); live was on `85467fd` 2026-11-21. |
| T-TASTE-01 | skip | Gantt | Native `window.confirm`; treegrid `div role=row` U02; Ribbon toolbar U02. Owner skip. |
| T-TASTE-02 | skip | Assure | Acceleration scrim U02 (SCH-08); Acumen Fuse tripwire hex; PlanLab / Simulate series colours; 8.5–9.5 px Gantt headers. Owner skip. |
| T-TASTE-03 | done | Schedule | Crash Step / Least / Full / Undo / Reset and Candidates From-schedule / Accept / Choose name why they are off. Step log rows activate on Space as well as Enter. |
| T-TASTE-04 | skip | Schedule | SCH-05 three filled teal primaries on Crash; SCH-08 fold Targeted optimization; Diagnose check order. Owner calls — do not implement. |
| T-U09-01 | done | U09 | Presets window labelled Focus as F11 (that key is Main window / Projects). Fixed 2026-11-13: `Ctrl+Alt+F`. |
