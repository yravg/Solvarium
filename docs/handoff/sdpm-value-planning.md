# Handoff: Value-Based Planning (`One Project Value Function`) & Full-Lifecycle SDPM (`F222`, `S01`–`S04`, `SDV01`–`SDV24`)

- **Date:** 2026-12-19
- **Stage:** Stage 3 Core & Primary UI Built (`VS-1`, `VS-2`, `VS-3`, `VS-4` core, `VS-5`, `VS-6`, `VS-7` core); ready for local `npm run build` + `npm run test:rules` + `cargo test` + browser harness verification
- **PRD:** `docs/requirements/sdpm-value-planning.prd.md`
- **Design Canvas:** `docs/design/sdpm-value-planning-canvas/project/Main.dc.html` · `canvas-states.json` · `sdpm-value-planning-offline.html`

## Built in Stage 3

1. **Deterministic VBP & SDPM Engine (`VS-1`, `SDV01`–`SDV04`, `SDV06`, `SDV11`, `SDV17`)**:
   - `app/src/analysis/value/valueFunction.js` (`562` lines, `0` comment-only lines, `0` clocks, `0` React imports)
   - `app/scripts/test-value-function.mjs` (TDD suite verifying `Solar VBP Golden` `pDRAG = 7d -> $1.75M` / `1d -> $250k`, exact 6-bar waterfall reconciliation, seeded MC NPV distribution, `optimizeValue` wrapping `rcpspRl.js`, and 6-stage SDPM lifecycle + 5-citation Handover Dossier)
2. **Permanent Screen `F222` (`VS-2`, `VS-3`, `VS-4`, `VS-5`, `SDV07`–`SDV14`)**:
   - `app/src/workspace/features/F222.js`, `app/src/workspace/windows/F222Window.jsx` (`337` lines, `data-screen="S01"`), registered in `app/src/workspace/catalog.js` and locked in `app/scripts/fid-lock.json`
   - 6-stage SDPM rail (`Tender` -> `Baseline Lock` -> `Fever & NPV` -> `What-If & RL` -> `COD / RFSU` -> `Handover`), Client/Contractor/Joint projection switcher, SVG Value Creation/Destruction Gauge, SVG P50/P80 NPV Distribution, SVG SDPM Fever Chart, `pDRAG x Vd` table, 6-bar Value Waterfall, COD/RFSU turnover gate, and Cited Handover Dossier
3. **Docked P6BP `Value & pDRAG` Tab (`VS-6`, `SDV18`–`SDV19`)**:
   - `app/src/workspace/p6bp/ValuePDrag.jsx` (`85` lines, `data-screen="S03"`), registered as optional `value` tab in `app/src/workspace/p6bp/tabs.js` (closed by default; `DEFAULT_DISPLAY` untouched) and mounted in `app/src/workspace/shell/BottomBody.jsx`
4. **Skedy Value Copilot & `SDPM_VALUE_PLAYBOOKS` (`VS-7`, `SDV20`–`SDV22`)**:
   - `app/src/agent/simplePlaybooks.js` (`SIMPLE_PLAYBOOKS.length === 6` preserved; exported `SDPM_VALUE_PLAYBOOKS` + `runSdpmValuePlaybook` + offline VBP/pDRAG/Handover routing)
   - `app/src/views/simple/SimpleChatPane.jsx`, `SimpleWorkbench.jsx`, `simpleLabels.js`: deterministic Value Impact Preview Strip (`smw-value-strip`) and non-mutating 1-click `Fork as What-If` (`smw-prop-fork`)
5. **Option-Gated `rcpsp-rl` Engine & 144-Task RLVR Suite**:
   - `engine-rs/crates/solvarium-rcpsp/src/rl.rs`, `lib.rs`, `select.rs`, `engine-rs/crates/solvarium-wasm/src/lib.rs`, `app/src/engine/rcpspRl.js`, `app/src/engine/engineApi.js`, `tools/rl/*` (`144/144` RLVR tasks verified)

## Remaining Local Commands (Outside Sandbox PATH)

```bash
cd <repo-root>
cargo test --manifest-path engine-rs/Cargo.toml -p solvarium-rcpsp -p solvarium-wasm
node app/scripts/test-value-function.mjs
npm --prefix app run test:rules
npm --prefix app run build
```
