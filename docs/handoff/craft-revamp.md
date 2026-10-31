# Craft-style UI revamp (handoff)

Roadmap: `docs/roadmap/craft-revamp.md`. Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k.
References: https://uiux.yraveragehub.io/references/index.html. Components: `app/vendor/yravg-ui/`.

Updated: 2026-10-31.

| Step | State | Evidence |
|---|---|---|
| Design canvas: 3 directions, foundations, OS frames | done | artifact version 6 |
| Install yravg-ui, all 170 items | done | `app/vendor/yravg-ui/`, not imported by the app yet |
| B1 interactive prototype and motion sheet | in progress | canvas page B1 prototype; waits for owner review |
| 1 Tokens | in progress | parked on `ui/b1-tokens-wip` ec6cad3dd, not on main |
| 2 Title and menu row | open | |
| 3 Compact ribbon | open | |
| 4 Panels | open | |
| 5 Floating windows and dialogs | open | |
| 6 Content colours | open | |
| 7 Desktop frames and Linux target | open | |
| 8 Release QA | open | |

Open questions: owner approves the prototype; owner decides on a Classic cream theme.

Known failures: the `npx` shim on this machine is broken, so the CLI ran from its downloaded package with `node`. The canvas was
not rendered or walked after publishing. The Hub (localhost:49099) was down, so no board card exists for this work.

Branch state: legacy cream hex moved to tokens in 199 files, Inter, `src/design/b1.css`, MenuBar. Red there from this work: `test:uia`, `test-ws-c12` token pins, `jsx-literals`. Menu labels duplicate. `.js` colours (state/ganttView.js) not migrated. The other red suites in that run were not compared with main.

Fuse proposal (waits for owner): replace the Fuse tab and strip with an Assure tab: a five-step workflow (Projects, Diagnose, Risk, Accelerate, Dashboard) in the ribbon, each step with its own groups, Forensics, Metrics and Fields as Tools, the S1 // names kept in tooltips and search.

Hub: localhost:49099 and the tailnet URL did not answer on 2026-10-31; yraveragehub.io answers but this machine is not connected to it; needs a fresh Copy agent prompt or Setup CLI prompt.

Next step: after prototype approval, rebase `ui/b1-tokens-wip` on main, replace MenuBar with the Milestone-style ribbon, and fix the listed tests.
