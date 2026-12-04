Read /private/tmp/claude-501/s/391497355806/scratchpad/worker-rules.md first and follow it exactly. Your name: w2-phone2.

Task: phone slice 2 (below 600 px). Slice 1 is on main (commit 1b73b51bd: app/src/workspace/phone/phone-shell.js, PhoneShell.jsx, phone.css, scripts/test-phone-shell*.mjs). Now:
 1. Tables as cards on a phone: the main data tables reachable from the phone tabs (Projects list, Home lists, Dashboard tables, the activity grid on the Gantt tab) render each row as a card (label: value pairs, primary field as title) under html[data-phone]; desktop unchanged.
 2. Gantt bars on a phone: the Gantt tab shows a read-only one-column "list + bars" view (name, dates, a bar scaled to the project span, critical in the critical colour) instead of the split grid+chart; no drag, no edit (owner decision: read + approve only on phones).
 3. Bug: on Home at 390 px the right side pane covers the F204 Feedback window; fix so a window opened on a phone is on top and closable.
 4. Keyboard-only pass of the phone shell: tab bar, Menu drawer, sheet; focus visible, Escape closes, focus returns. Fix what fails.
Read upstream for ideas: git -C /Users/ricodmarlon/Developer/github/yravg/Clausarium log --oneline --since=2026-12-01 -- app/src/shell/phone app/src/shell/ws (follow-ups to cd8910f5).
You own: app/src/workspace/phone/* , NEW app/src/views/phone-cards.css, NEW app/src/views/PhoneGanttList.jsx, NEW app/src/workspace/logic/phoneCards.js, app/scripts/test-phone-shell.mjs, app/scripts/test-phone-shell-ui.mjs, NEW app/scripts/test-phone-cards-ui.mjs. Mount points in GanttTab.jsx / tables: report them, or make a one-line conditional mount (shared-file rule) if unavoidable.
Measure at 390x844, 344x882 and 600x900 and confirm 1440x900 is pixel-identical in layout to before (bounding boxes of header, grid, chart).
