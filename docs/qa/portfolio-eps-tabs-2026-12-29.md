# Track 19 Portfolio, EPS, Tabs and Scenario Empty-State QA

The regression uses the Aside.app executable against the production Vite bundle. It exercises 1440×900 and 390×844. Demo schedules are fictional.

| Area | Measured scope |
| --- | --- |
| 1-project ViewTabs | Desktop checks the top-left switcher, absence of cross-project DocTabs and `wq-bc-project`, and that clicking a document tab does not change `switcher-name`. Version dropdown open/close is measured when the picker is present. |
| `?r=<n>` deep link | `/demo?r=214` opens F214. Reload keeps F214 in front. `/demo?r=219` opens F219. |
| EPS / portfolio | F214 shows project count, finish range (ES–EF), health/status, min float, and resource occupancy. Creating a folder, renaming it, and filing a project into it are clicked in Aside. |
| Mobile scenarios | At 390×844, 0 saved scenarios replace the disabled Compare control with inline copy plus a 1-click Save current as scenario action on the workbench and on the matrix empty state. Saving creates a list row or matrix. |

## Defects fixed

- The F219 Compare button stayed disabled with no next step when no scenarios existed. The empty workbench now shows Save current as scenario in the toolbar and in the empty card.
- The comparison matrix empty state was text only. It now has the same 1-click save and then hydrates the matrix against live.
- EPS folders could be created and moved but not renamed from the tree. Selecting a row fills the draft and ✓ writes the node in place.
- Portfolio KPIs omitted finish range and occupancy. Root rollups now expose ES–EF, health, min float, occupancy percent and unique resource count.

## Gates and limits

| Check | Result |
| --- | --- |
| `npm run typecheck` | 0 errors |
| `npm run test:ts-ratchet` | 1303 JS files, 0 `@ts-ignore` |
| `npm run test:design-tokens` | pass |
| `npm run test:rules` | pass (23903 comments) |
| `npm run test:dead` | pass |
| `npm run build` | pass (vite ~32s) |
| `node app/scripts/test-parity-portfolio-eps-ui.mjs` | **31 pass, 0 fail** (Aside 1440×900 and 390×844) |

Console/page errors, horizontal overflow (`scrollWidth − innerWidth ≤ 2`) and measured overlap were 0 on both viewports. Frozen files (`app/package.json`, `AGENTS.md`, the CPM matrix, Gantt Spider views) are untouched.

Physical phones and hosted Tailscale were not used. Occupancy is a concurrent-activity / unique-resource ratio from stored assignments, not a live levelling histogram.

On demo `/demo` old chrome, ViewTabs were not mounted (`ViewTabs not required on this chrome`); DocTabs and `wq-bc-project` were still asserted absent, and F214/`?r=` plus F219 empty-state CTAs were clicked.
