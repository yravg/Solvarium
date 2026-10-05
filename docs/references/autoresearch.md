# Autoresearch — eval-driven self-improvement of the scheduling agent

Folder: `app/autoresearch/`. Hub card T-04-07 (F4 scheduling agent). Pattern: Karpathy's
[autoresearch](https://github.com/karpathy/autoresearch) — fixed evaluation, one agent-editable file, fixed budget,
one scalar metric, keep-or-discard, append-only log, unattended.

## What it is

| piece | file |
|---|---|
| instructions for the experimenting agent (human-edited) | `autoresearch/program.md` |
| fixed evaluator: eval sets → `evaluate({mode}) → { score, passed, total, perCase, parts, families, fp }`, budget `AR_BUDGET_S` (120 s), seed `AR_SEED` | `autoresearch/prepare.mjs` |
| the one file the agent edits: `rulePatch.rewrites`, `rulePatch.clarify`, `promptPatch`, `EXPERIMENT` | `autoresearch/train.mjs` |
| loop: `--once`, `--step`, `--iterations N`, `--baseline`, `--mode rules|model|both` | `autoresearch/loop.mjs` |
| log / best | `autoresearch/results.tsv` (append-only), `best.json`, `best.snapshot.mjs` (the kept file; reverts copy it back) |
| core eval set (37, held at 100 % by `test:agent`) | `src/agent/evalset.js` |
| broad eval set (95: offshore 13, Indonesian 16, abbrev 14, relative 6, scope 10, negative 12, generative 24) | `src/agent/evalset.broad.js` |
| kind names + intent shapes shared with the generative worker | `src/agent/intents.js` |
| suite | `npm run test:autoresearch` (`scripts/test-autoresearch.mjs`) |

Hooks in product code (additive, no-op with empty tables): `agent.js resolveEditIntent` runs `normalizeMessage` on the
message and `clarifyReason` before building edits; `models.js normalizeArgs` runs `normalizeMessage`; `buildGrounding`
appends `promptAdditions()` (system extra, few-shots, lesson cap). `#mentions` are masked during rewrites and can never change.

Metric: `score = rules % + broad % (+ generative % once implemented) (+ model % with a provider)`; `fp` = wrong edits
(tie-breaker). Keep when the score rises, or equal with fewer fp, or equal with a shorter file; **a lost passing case always
discards**. The Models tab shows "37 core + 95 broad", the broad pass count, and "Autoresearch best: <score> (<date>)" read
from `best.json` at build time.

## How to run overnight

```
cd app
node autoresearch/loop.mjs --once                 # where we are, every miss listed
# terminal A (editor agent): "read app/autoresearch/program.md and kick off an experiment"
# terminal B (scorer):      node autoresearch/loop.mjs --iterations 100      # scores each time train.mjs changes (AR_WAIT_S)
# or let the editor agent call --step itself after each edit (what program.md says)
```

Model mode: `AR_MODEL_SETUP=<abs path to app/model-setup.local.json> AR_BUDGET_S=400 node autoresearch/loop.mjs --mode model --once`.
The provider is `cfg.providerId` (override `AR_PROVIDER`); `claude-login` goes through the Claude Code CLI of this computer
(`app/claudeCli.mjs`, no key); other providers need their key in that file. Recorded baseline (5 Oct 2026): claude-login/opus
37/37 model alone, 37/37 pipeline, 240 s. Without a reachable provider the loop still runs fully in rules mode and says why.

## How program.md is iterated

`program.md` is the "research org code": when the agent wastes iterations (rewrites that fire on ordinary English, unit
confusions, prompt edits scored in rules mode), add the rule to program.md, not to the loop. The results.tsv rows carry the
reason of every discard; read them before editing program.md. Changes to `prepare.mjs`, `loop.mjs`, the eval sets or the
hooks are product changes: failing test first, reviewed, never a kept experiment.

## How LEARNED packs relate

A kept `train.mjs` rewrite is a hypothesis that scored; it is not yet product knowledge. When one generalises (Indonesian
verbs, `3d / 2w` units, the ambiguity guards), fold it into `agent.js` as a real pattern with a test in `test-agent.mjs`,
remove it from `train.mjs` (the simplicity rule keeps the shorter file at equal score), and snapshot the pack:
`node scripts/train-apply.mjs snapshot --summary "..." --learned-from "autoresearch results.tsv <sha>"` so the next
`LEARNED_v1.000x.md` records where the rule came from. `src/agent/training/CAPABILITIES.md` gets the new wording family.

## Generative frontier

The owner's target is PlanLab / ALICE-level what-ifs (tri-constraint: precedence + resources + space / vessel windows).
`src/agent/intents.js` names the kinds (`add_resource`, `scale_resource`, `resequence`, `swap_order`, `parallelise`,
`change_method`, `weather_downtime`, `compare`) and their intent shapes; the 24 generative cases are `pending` until
`src/agent/agent.js` exports `resolveWhatIf(project, message)` (generative worker, with `workspace/logic/optRun.js`
promptScenarios). `evalset.broad.js` calls it when present; the family then enters the score automatically.

## Results so far (rules mode, 5 Oct 2026)

baseline 135 (37/37 core, 25/71 broad, fp 3) → best 200 (37/37, 71/71, fp 0) in 12 logged iterations: 8 kept
(abbreviations, Indonesian, relative dates, clarify guards, offshore T&I wording, terse forms, resource synonyms,
one simplification), 4 discarded (a generalisation at equal score, an over-broad "for N days", a 5-day week that
regressed 12 core cases, a prompt-only change in rules mode). Tail of `results.tsv` is the authoritative record.
