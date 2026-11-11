# SchedGen (handoff)

PRD: [../requirements/schedgen.prd.md](../requirements/schedgen.prd.md). Hub card: T-GEN-01. Branch `wave/schedgen` (worktree `wt-schedgen`), not merged.

## 2026-11-11, first level built

### Where it lives

| Path | What |
|---|---|
| `app/src/schedgen/index.js` | the one door: `loadLibrary`, `industries`, `generate`, `spiderOf`, `enrich`, `applyEnrichment`, `evaluate`, `learn` |
| `app/src/schedgen/knowledge.js` | seed prior: 87 work types, 51 crew roles, 19 materials, 10 industry templates (synthetic) |
| `app/src/schedgen/learn/` | `classify.js` (naive Bayes names -> types), `features.js` (project -> features, no names), `library.js` (sufficient statistics, merge), `ingest.js` (any format) |
| `app/src/schedgen/generate/` | `generate.js` (spec -> project), `network.js` (zones, logic, float tightening), `calendar.js` (holidays, weather), `progress.js` (versions, three-point, scenarios), `rules.js` (F49 / F108 / F24 / F71, layouts, reports, areas), `spiderOut.js` (90 Spider tables) |
| `app/src/schedgen/enrich/` | `enrich.js` (proposal with reasons), `apply.js` (Accept, never overwrites) |
| `app/src/schedgen/eval/` | `realism.js` (score), `holdout.js` (frozen split and cases) |
| `app/src/schedgen/model/` | `library.js` (committed model, generated), `holdout-baseline.json` |
| `app/scripts/lib-schedgen.mjs`, `schedgen-train.mjs` | corpus on disk, local model, training with the gate |
| `server/bridge/schedgen.mjs` | solv.gen.* tools (bridge 1.3.0) |
| chat | `agent/planChat.js` route `schedgen`, `applyPlanOp` op `plan:schedgen`; `agent/planApp.js` handler and `openTemplate` (`a.schedgen`) |
| New schedule (F190) | "Generate realistic detail" checkbox on the summary step (`ns-realistic`), `newschedule/seam.js` `buildNow` |

### How to train

From `app/`:
- `node scripts/schedgen-train.mjs` refits the committed model from the repo corpus and prints the gate verdict (dry run). `--apply` writes `src/schedgen/model/library.js` and its baseline only when the gate passes (no holdout case lost, at least one gained; `scripts/lib-holdout.mjs` gate()). `--init --apply` is the deliberate restart (writes without the gate).
- Local model on client files (never committed): `AIRL_P6_DIR=... AIRL_SPIDER_DIR=... SCHEDGEN_LOCAL_DIRS=dir1,dir2 node scripts/schedgen-train.mjs --local [--apply | --init --apply]`. Writes `app/schedgen.local/library.json` and its baseline (gitignored; `SCHEDGEN_LOCAL_DIR` moves it). Prints counts only. Verified on this VPS 2026-11-11: 80 local sources (55 train, 25 holdout, 2 unreadable), 5584 holdout cases, 4793 pass, written with `--init`.
- From any agent: `solv.gen.learn { project }` adds a staged project to `app/schedgen.local/corpus/` (features, no names) and the local library; `solv.gen.train { apply }` refits and gates. Both need `SOLV_BRIDGE_WRITE=1` on a local connection.
- autoApply stays OFF (owner decision pending, same as the agent models): nothing is applied without `--apply` / `apply: true` and a passing gate.

Committed model 2026-11-11: 25 train sources (Spider samples, the 1 km road JSON export, 7 P6 demo XER projects, 8 industry packs), 13 holdout sources, 359 holdout cases, 159 pass. A second refit with no new data is refused ("no gain on the holdout"), which is the gate working.

### How to call it over MCP

Bridge stdio command (Claude Code, Antigravity or any MCP client), from the repo root:

```json
{
  "mcpServers": {
    "solvarium": {
      "command": "node",
      "args": ["server/bridge/solv.mjs", "mcp"],
      "cwd": "/path/to/SchedMate_AIRLSchedulingEngine",
      "env": { "SOLV_BRIDGE_WRITE": "1", "AIRL_P6_DIR": "/path/to/client/p6", "AIRL_SPIDER_DIR": "/path/to/client/spider" }
    }
  }
}
```

Claude Code one-liner: `claude mcp add solvarium -e SOLV_BRIDGE_WRITE=1 -- node server/bridge/solv.mjs mcp` (run in the repo root). Leave `SOLV_BRIDGE_WRITE` out for a read-only connection (learn and train are then hidden). CLI: `node server/bridge/solv.mjs gen generate --industry hospital --size 6 --start 2027-02-03`.

| Tool | Example call | Answer (abridged) |
|---|---|---|
| solv.gen.industries | `{}` | `{ industries: [{ id: "building", driver: { key: "floors", dflt: 8 }, calendar: "5x8" }, ...10], regions: [generic, uk, us, id, br, au, me, ns], model: { sources, localSources } }` |
| solv.gen.generate | `{ industry: "hospital", size: 6, start: "2027-02-03" }` | `{ plan: { id: "p-…", activities: 81, resources: 16 }, finish: "2028-01-24", versions: [5 × { id, dataDate, done, active }], scenarios: { opt, exp, pes }, risk: { p50, p80, trend }, realism: { score: 91, metrics } }` |
| solv.gen.enrich | `{ project: "p-…" }` (add `apply: true` to stage a copy) | `{ summary: "26 work types, … 3 scripts; 1 missing links flagged", rows: [{ id, field: "crew", after, reason, apply }], flags, staged: null }` |
| solv.gen.evaluate | `{ project: "p-…" }` | `{ score, metrics: [durFit, linksPerAct, fsShare, lagShare, critShare, floatRatio, smooth, dcma, progress, tables, rules, risk], dcma, coverage, rules }` |
| solv.gen.export | `{ project: "p-…", format: "spider" }` (xer, xlsx, mspdi, json, sprj) | `{ file: "…-spider-ab12cd.json", bytes, tables: 90 }`; `sprj` answers `unavailable` until the writer is merged |
| solv.gen.learn | `{ project: "p-…" }` (write) | `{ id: "L1a2b3c4d5e6f", added: true, sources: 1 }` |
| solv.gen.train | `{ apply: false }` (write) | `{ sources: { train, holdout, failed }, holdout: { cases, pass }, gate: { ok, lost, gained, error }, applied: false }` |

Prompt: `generate-realistic-schedule { brief, project? }`.

### Realism per industry (seed 1, start 2027-01-04, detailed, 5 versions)

| Industry | Acts | Links | Res | Finish d | P50 / P80 d | DCMA | Tables | Rules | Realism (committed) | Realism (+local) |
|---|---|---|---|---|---|---|---|---|---|---|
| building | 106 | 191 | 23 | 576 | 654 / 668 | 100 | 90 | 12/12 | 79 | 81 |
| civil | 59 | 97 | 23 | 311 | 353 / 366 | 100 | 90 | 12/12 | 81 | 83 |
| road | 37 | 63 | 16 | 101 | 110 / 114 | 100 | 90 | 12/12 | 83 | 85 |
| offshore | 42 | 73 | 18 | 311 | 375 / 387 | 100 | 90 | 12/12 | 86 | 81 |
| turnaround | 46 | 80 | 14 | 274 | 321 / 330 | 100 | 90 | 12/12 | 87 | 88 |
| solar | 48 | 82 | 16 | 405 | 460 / 474 | 100 | 90 | 12/12 | 89 | 88 |
| pipeline | 37 | 64 | 20 | 325 | 380 / 393 | 100 | 90 | 12/12 | 91 | 76 |
| mining | 28 | 36 | 22 | 386 | 446 / 461 | 100 | 90 | 12/12 | 91 | 86 |
| hospital | 83 | 152 | 16 | 387 | 443 / 453 | 100 | 90 | 12/12 | 88 | 91 |
| generic | 36 | 60 | 17 | 247 | 281 / 295 | 100 | 90 | 12/12 | 84 | 89 |

DCMA = strict DCMA 14 health of the baseline plan (`runHealth`, DEFAULT_SCHEME); every plan passes checks 1-9. Tables = non-empty Spider tables (the richest corpus project has 76; the reference building project's tables are all covered). Rules = user-field formulas + formula-table rows + saved filters + scripts that run in the app. "+local" = the committed model with the local client-trained model merged (Node only).

### Not learned well yet (next steps)

- Corpus is thin for offshore, solar, pipeline, mining and hospital (one industry pack or none each); their numbers are mostly the seed prior. The industry-demos specs join the corpus once `app/src/demos/industry/index.js` is merged (`demoSources()` picks up `buildIndustryProject` and a `SPECS` export).
- The classifier confuses P6 demo names (many "floor"-named activities land on FLR) and Spider road names with unit mismatches (learned productivity counts only when the unit matches the type's unit).
- Progress versions slip (actual / planned ratio 1.05 prior, learned where 5+ samples exist), so DCMA #11 / #13 / #14 on versions often FAIL: realistic, but not tuned to a target SPI.
- Critical share is high on line-of-balance work (road about 50 %): crew flow makes zone chains critical.
- Three-point ratios are learned only from the 1 km road opt / pes siblings; the rest use the prior per type.
- Resource limits are 85 % of the CPM peak; generation does not level (AIRL / Spider RSC are left to the app).
- The Spider JSON reads back through `spiderToProject` (activities, links, resources equal); a Spider-native round trip (open in Spider) is not verified. `.sprj` waits for `sprjWrite.js`.
- Layout `Source` follows the observed `<Columns2>` shape; other layout tags (diagrams, colours) are not generated.
- The browser path (chat Accept, F190 checkbox) is covered by node tests of `planApp` / `planChat`; a Playwright walk was not run.
