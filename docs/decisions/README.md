# Decisions (ADR)

One short file per architectural or owner decision, numbered `NNNN-slug.md`. Format: Status, Date, Context, Decision, Consequences, Source. A decision is changed by a new ADR that supersedes the old one; never edit history.
Older owner decision logs stay where they are: [../plans/decisions-2026-10-03.md](../plans/decisions-2026-10-03.md) (D1..D11), [../plans/decisions-2026-10-05-review.md](../plans/decisions-2026-10-05-review.md).

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-postgres-or-sqlite.md) | PostgreSQL on the VPS, SQLite for local, test and single-file | accepted (D1) |
| [0002](0002-grouped-ribbon-default.md) | Grouped ribbon is the default navigation | accepted (D11) |
| [0003](0003-airl-reference-engine-option-gated.md) | AIRL levelling is the reference; engine features are option-gated, default off | accepted |
| [0004](0004-llm-never-edits.md) | The LLM never edits the schedule | accepted |
| [0005](0005-plain-js-engine-copy.md) | Plain JS/JSX stack, engine kept byte-for-byte | accepted |
| [0006](0006-payments-xendit-paddle.md) | Xendit (Indonesia) and Paddle (international) | decided, not built |
| [0007](0007-spider-in-app-separate-engine.md) | Spider engine runs beside AIRL, per-version calculation profile | accepted |
| [0008](0008-client-data-stays-local.md) | Client schedules and fixture names never enter the repo | accepted |
| [0009](0009-nine-header-groups.md) | Nine header groups; Mode, Assure, Model and New stop being groups | accepted; group count and the 1,280 px rule amended by 0010 |
| [0010](0010-teams-tenth-header-group.md) | Teams as the tenth header group | accepted |
| [0011](0011-chat-hosting-modes.md) | Chat hosting modes A, B and C | accepted |
| [0012](0012-case-packs-are-extension-data.md) | Case packs are data on the existing extension points (new asset kind `cases`) | proposed |
| [0013](0013-pack-computation-rust-first.md) | Pack computation is Rust first; third-party WASM stays priority.rule only | proposed |
| [0014](0014-claim-ladder-honest-numbers.md) | The UI never claims more than its proof gate shows | proposed |

Template: [0000-template.md](0000-template.md).
