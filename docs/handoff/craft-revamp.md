# Craft-style UI revamp (handoff)

Roadmap: `docs/roadmap/craft-revamp.md`. Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k.
References: https://uiux.yraveragehub.io/references/index.html. Components: `app/vendor/yravg-ui/`.

Updated: 2026-10-31.

| Step | State | Evidence |
|---|---|---|
| Design canvas: 3 directions, foundations, OS frames | done | artifact version 6 |
| Install yravg-ui, all 170 items | done | `app/vendor/yravg-ui/`, not imported by the app yet |
| 1 Tokens | blocked | needs owner pick of direction |
| 2 Title and menu row | open | |
| 3 Compact ribbon | open | |
| 4 Panels | open | |
| 5 Floating windows and dialogs | open | |
| 6 Content colours | open | |
| 7 Desktop frames and Linux target | open | |
| 8 Release QA | open | |

Open questions: owner picks A, B or C; owner decides on a Classic cream theme.

Known failures: the `npx` shim on this machine is broken, so the CLI ran from its downloaded package with `node`. The canvas was
not rendered or walked after publishing. The Hub (localhost:49099) was down, so no board card exists for this work.

Next step: after the owner picks a direction, start step 1 in `app/src/styles.css` and `workspace/logic/a11y.js`.
