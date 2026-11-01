# Assist group mock spec: agent, models, team, mobile

Scores 0 to 5, 5 is best. For duplication, 5 means nothing repeats the ribbon or another place. Evidence comes from the 1600 x 900 captures, `pages/audit.json`, and `pages/assist/` (real clicks on the clean head at :33044).

Shared across the three artboards, all rendered through the local dc-runtime:
- Type: 4 sizes at most (11, 12, 13, 15). The artboards use 3 (11, 12, 13), measured from the rendered DOM in every state.
- `select-menu` in the library is a styled native `<select>` (`.c-select`), so "native select becomes library select" is a CSS and wrapper job with no behaviour or test risk. The artboards use real `<select>` elements.
- Section labels are drawn in sentence case ("Members", not "MEMBERS"). This needs an i18n value change in `en.js` and `id.js`; `MEMBERS`, `SHARED KNOWLEDGE`, `Task presets` must be grepped in tests first.
- Shared pieces needed (roadmap step 3): tabs (flat underlined), select, data table, status tag, switch, ghost and primary button.

## agent

- Tab id: `agent`. Artboard: `canvas/project/AgentPage.dc.html`.
- Verdict: **redesign**.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Three columns of stacked cards. The floating composer (`.composer-card`, 20 px radius, shadow) sits over the thread and cuts the "Why is the start of Excavation..." example. The proposal is pushed behind it (`agent-proposal-open.png`). |
| Density | 3 | Preset rows are fine, but History, Model and Updates stack in the right rail and Updates is clipped at 900 high. |
| Library match | 1 | 28 pill-shaped nodes, 8 radii, 3 native selects, `pill on` black-state buttons, emoji 👍 👎 📎 in code. |
| Duplication | 3 | `+ New` in History and `New` in the composer. Model readout appears in the head and in the Model card. No ribbon repeat. |
| State coverage | 3 | Empty ("Try asking", "No chats yet"), busy and error exist. No model-call skeleton needed. **Bug: `.composer-bar` measures 978 px inside a 405 px box; Send, Clear, New, Save .md, Copy prompt, Fast reply and most of Provider are clipped at 1600 x 900. Send is reachable only with Enter.** |
| Type discipline | 1 | 10 sizes: 12, 11, 10, 11.5, 9.5, 15, 10.5, 8 and more. |

Layout decisions:
- One surface, three panes split by 1 px rules, no cards. Left pane: tabs Task presets 14 and Analysis 18, References pinned at the bottom. Right pane: tabs History, Model, Updates, so Updates no longer clips.
- Centre head: Thread and Network tabs, then Try examples, Templates, Build a schedule, Audit log, status tag. Title "AI agents" dropped: the ribbon button already names the page.
- Composer docks under the thread with a top rule and never covers it. Send sits on the input row, so wrapping the toolbar row can never hide it. Toolbar row wraps (`flex-wrap`), which also fixes the real 506 px centre width when Navigator and right dock are open.
- Copy prompt, Save .md, New, Clear move behind the `...` menu.
- Reply steps collapse to "7 steps · 1.7s", all 7 on click. Today they are always listed. This is a behaviour change for the owner to accept.
- Build a schedule and Audit log stay overlays of the centre pane with their own Close, as today, so `ScheduleBuilder` and `AuditLogView` logic is untouched.
- Proposal uses the `change-summary` and `approval-card` shape. Thumbs and attach become stroke icons.

Artboard clicks: Accept (accepted state, Scenarios strip, Set baseline), `+ New` (empty state), Network, Try examples, Templates, Build a schedule, Audit log, `...`, Collapse, Model and Updates tabs, Analysis tab, 7 steps.

Source files: `views/AgentTab.jsx`, `views/Rail.jsx` (rail head only), `src/styles.css` (`.composer-*`, `.preset`, `.pill`, `.hist-*`), `design/b1-screens.css`, `views/AgentBits.jsx` (ProcessingSteps collapse), `views/MentionInput.jsx` (placeholder only if needed). `ProposalCard`, `HistorySection`, `Thumbs`, `SpeedToggle`, `MsgTools`, `RefChips`, `TemplatesCard` are shared with the dock.

Library components: `ai-workspace`, `chat-composer`, `prompt-library`, `change-summary`, `approval-card`, `autonomy-dial` (Apply, as a select for now), `thinking-state`, `tool-call-card`, `message-actions`, `data-table`, `select-menu`, `segmented` replaced by flat tabs per DESIGN.md.

Must stay: `agent-presets`, `agent-analysis-presets`, `agent-build`, `agent-audit`, `agent-templates`, `agent-summary-toggle`, `agent-inline-examples`, `agent-busy`, `agent-stream`, `agent-proposal`, `agent-proposal-more`, `agent-accept`, `agent-accept-draft`, `agent-rerun`, `agent-impact-table`, `agent-view-only`, `agent-plan-only`, `agent-held`, `agent-auto-tag`, `agent-scenario-name`, `agent-generated`, `agent-composer`, `agent-attach`, `agent-chat-mode`, `agent-apply-mode`, `agent-model-provider`, `agent-speed`, `agent-history`, `agent-open-models`, `agent-top-menu`, `audit-*`. Local storage key `airl.agent.composer.collapsed`. Rail ids `agent-left`, `agent-right`.

Conditional, not all visible on the artboard: Model select (non-rules provider), grants with remove (`agGrants`), generated tag, LLM tag, Plan only, View only, held tag, expired line, agent stream.

Risks:
- `AgentTab` also renders the dock (`compact`). The redesign must stay behind `!isCompact`, or `test-agent-dock-ui.mjs` and the dock break.
- UI suites to run: `test-agent-apply-ui`, `test-agent-dock-ui`, `test-e2e-agent`, `test-e2e-live-agent-ui`, `test-analysis-ui`, `test-pl2-reports-ui`, `parity/right.mjs`. Some of them select by button text, so moving Copy prompt and Clear behind `...` needs a check.
- The Send clipping is a live bug. It can ship ahead of the redesign as a one-line `flex-wrap`.
- Unrelated finding, not changed: the preset hint says "Schedule health (DCMA): 11 checks", while the strict default is 14 numbered checks.

## models

- Tab id: `models`. Artboard: `canvas/project/ModelsPage.dc.html`.
- Verdict: **redesign**.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Four stacked cards on the left (Chat default, Readiness, Solvers, Accuracy benchmark), and on the right a health row, one provider card, then 13 agents. Nothing leads. At 1600 x 1600 the page still runs past Worker 2. |
| Density | 2 | Each agent takes 80 to 130 px. Mention in chat wraps under the name on the first row. One provider card uses 215 px and leaves the column beside it blank. |
| Library match | 1 | 4 native selects, 5 radii, 14 pill-shaped nodes, hand-drawn health row. The `integrations` screen and `integration-settings` are the mapped pieces and are unused. |
| Duplication | 3 | Health row, Add connection list and cards say the same thing. Answer with and Agent apply repeat the composer on purpose (a context setting and the default). No ribbon repeat. |
| State coverage | 3 | Not connected, testing, login wait, connected, error, ping and key storage are all handled. Benchmark before Run is just a blank block. |
| Type discipline | 1 | 9 sizes: 10, 11, 10.5, 11.5, 12, 9.5, 12.5, 9 and more. |

Layout decisions:
- Left pane answers "who answers the chat and is it ready": Chat default, Agent apply, Readiness, on one surface with rules. Fits 900 high with no scroll.
- Right pane has flat tabs: Connections 10, Agents 13, Accuracy benchmark, Solvers 5. Default is Connections.
- Connections is master and detail. The list merges the health row and the Add connection select: groups "Set up" and "Add connection", all 10 providers with status dot and status text. The detail pane is the provider form (`integration-settings`, flat).
- Agents is a dense table with an inline expandable row. The Role column truncates with a tooltip, and the full role, Helps with and memory move into the row.
- Accuracy benchmark gets a results table and an empty row ("Not run yet. Choose a model and press Run." is the only new string, see open item).
- Solvers is a two-column definitions table.

Artboard clicks: every provider row, Claude (Anthropic API) then Save & test (connected state with Test chat, Use for chat, Disconnect; time and count are illustrative), Memory on any agent, Run (real result: Rule parser 37/37, Broad set 75/75, 41 counted not scored).

Source files: `views/ModelSetupTab.jsx` (split into tab bodies, same props), `src/styles.css`, `design/b1-screens.css`.

Library components: `integrations` screen, `integration-settings`, `integration-picker`, `model-picker` (later), `expandable-row`, `definitions-table`, `data-table`, `select-menu`, `status-pill`, `model-wheel` illustration not used because a working list carries none.

Must stay: `models-tab`, `models-default`, `models-default-model`, `models-readiness`, `models-apply-mode`, `models-solvers`, `models-solver-*`, `models-bench`, `models-autoresearch`, `models-add`, `models-health`, `models-agents`, `model-card-*`, `model-key-storage-*`, `model-keystore-*`, `model-forget-*`, `model-pick-*`, `model-custom-*`, `model-saved-*`, `model-connect-*`, `model-ping-*`, `model-ping-msg-*`, `model-use-*`, `agent-row-*`, `agent-memory-*`, `agent-memory-body-*`, `agent-mention-*`. `sr-only` check labels stay.

Conditional, not visible on the artboard: chat default Model select (non-rules), Keep key select and Forget (static build only), Custom id field, saved line, test failure line, Model alone and Chat pipeline score rows, Missed details, Chat default tag on a provider.

Risks:
- `test-models-ui.mjs:19` reads `[data-testid=models-health] [role=img]` with `aria-label` and `data-on`. The rows must keep that span inside the list.
- `models-add` changes from a select to a group header with rows. No test reads it today, but the id stays on the group and the spec owner should confirm. If a select is required, keep it in the group header.
- Hidden tab bodies: `model-card-*` and `agent-row-*` now exist only on their tab. `test-analysis-ui`, `test-projects-ui`, `test-pl2-reports-ui`, `test-v3-agent-dock-ui`, `test-e2e-wx-roster-ui` and `e2e-roster-smoke` must be checked. `ProviderCard` is keyed by `p.id + ':' + p.rev`; keep that so a save remounts the form.
- Only one provider form is visible at a time, so `fields(form)` must keep reading its own form. Unsaved text in one provider is lost on switching rows unless the detail form stays mounted.
- Open item: the empty benchmark row is the only string the page does not have today. Drop it if the owner wants no new copy.

## team

- Tab id: `team`. Artboard: `canvas/project/TeamPage.dc.html`.
- Verdict: **light pass**.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 4 | Two clear blocks, Members and Shared knowledge. |
| Density | 4 | Rows are 28 to 32 px, and the invite form is one line. |
| Library match | 2 | Cream role tag `#E6D9A8` (OWNER), raw status hex `#FBEDE6`, `#EEF5EA`, 2 native selects, card in card. No table. |
| Duplication | 5 | Nothing on the ribbon repeats it. |
| State coverage | 4 | Loading text, read-only, seats full with Add seats, shared empty, pending invite, disabled Remove with a reason. Loading could be a skeleton. |
| Type discipline | 2 | 5 sizes: 11, 10, 9.5, 10.5, 11.5. |

Light pass only:
- One surface, two sections split by a rule. Data tables for members and shared items; the forms become the table foot.
- Seats get a small `meter` next to the existing `1 / 1 seats`.
- Role tags use the neutral status tag; hex values become tokens. The message bar uses `--bad-soft` and `--ok-soft`.
- Nothing moves. Nothing is hidden.

Artboard clicks: Invite (real seats-full message with Add seats and dismiss), lesson Share then Unshare, Your recent lessons toggle. The lesson row is the piling lesson from the Agent mock; it only exists after an accepted proposal.

Source files: `views/TeamTab.jsx` only, plus token use in `design/b1-screens.css`.

Library components: `data-table`, `select-menu`, `text-input`, `status-pill`, `meter`, `expandable-row`, `skeleton` for `team.loading`. `team-invite` illustration held for a future org with no members; the table today always has one row.

Must stay: `team-tab`, `team-members-card`, `team-seats` with `data-full`, `team-msg` with `data-reason`, `team-add-seats`, `team-msg-close`, `team-members`, `team-member-*`, `team-remove-*`, `team-invite-pending`, `team-invite-form`, `team-invite-email`, `team-invite-role`, `team-invite` with `data-full`, `team-readonly`, `team-shared-card`, `team-shared`, `team-shared-*`, `team-unshare-*`, `team-shared-form`, `team-shared-kind`, `team-shared-title`, `team-shared-add`, `team-lessons`, `team-share-lesson-*`. `data-ctx="team"` stays.

Conditional, not visible on the artboard: pending invite row, read-only line for a non-owner, member name with email, ok message.

Risks:
- `test-team.mjs` reads the source; confirm it does not match the old inline styles.
- Moving `<div>` rows into `<table>` keeps testids but changes the DOM. `<details>` for lessons can stay.
- Finding, not changed: the page opens with the Plan ribbon tab active because no ribbon group owns Team. It is reached from the header (`views/Header.jsx:85`, "Team settings").
- The Assist ribbon has no Team button, so the group name here comes from the brief.

## mobile

- Tab id: `mobile` (`/#tab=mobile`). No artboard.
- Verdict: **leave**. Do not mock it. It is a phone page with no desktop shell, and the 1288 x 900 artboard format does not apply.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 5 | One column: six KPI tiles, Next milestones, Critical path, Open alerts. |
| Density | 4 | Right for a phone, sparse on purpose at 1600. |
| Library match | 3 | Plain tiles and rows, already near `kpi-tiles`. Uses `system-ui`, not Inter, and hex `#C2410C`, `#1F6F5C`, `#636363`, `#fff`. |
| Duplication | 5 | No ribbon on this page. |
| State coverage | 4 | Loading, `mobile.none`, `mobile.no_alerts`. No error state, by design: the baseline load failure falls back to no column. |
| Type discipline | 3 | 5 sizes in source: 12, 14, 15, 17, 18. |

Small note for the token pass, not a page job: in `views/MobileDigest.jsx` replace `fontFamily: 'system-ui, sans-serif'` with `var(--font-sans)` and the four hex values with `--bad-ink`, `--accent-ink`, `--muted`, `--surface`. Check `test-mobile.mjs`. Keep `mobile-digest`, `mobile-loading`, `mobile-full`, `mobile-kpi-*`, `mobile-ms-*`, `mobile-crit-*`.

Tile wording "no baseline" over "vs baseline" reads oddly but is real data wording; left alone.
