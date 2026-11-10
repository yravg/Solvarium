# autoresearch — SchedMate scheduling agent

Point a coding agent (Claude Code, a Hermes worker) at this file: "read `app/autoresearch/program.md` and kick off an
experiment". The pattern is Karpathy's [autoresearch](https://github.com/karpathy/autoresearch): a fixed evaluation, one file
the agent edits, a fixed budget per run, one scalar metric, keep if better else discard, log every try, run unattended.

## Goal

PlanLab / ALICE-level accuracy of the scheduling agent on planner requests: the right **operation, value and exact
activities** for every request in the eval sets, and a **question instead of an edit** whenever the request is ambiguous.
The long-run target is generative what-if accuracy under the tri-constraint (precedence + resources + space / vessel
windows): "what if we add another PLV?", "what if HLV does the jackets before the topsides?", "what if monsoon downtime is
30 %?", "compare A vs B vs C" — see **Generative frontier** below.

## The three files

| file | role | who edits it |
|---|---|---|
| `prepare.mjs` | fixed: loads the eval sets, runs the app's real agent code, `evaluate({mode}) → { score, passed, total, perCase, parts, families, fp }` under `AR_BUDGET_S` (default 120 s) with seed `AR_SEED` | nobody (the owner, with a failing test) |
| `train.mjs` | **the one file you edit**: `rulePatch.rewrites` (ordered message rewrites outside `#mentions`), `rulePatch.clarify` (guards that turn an edit into a question), `promptPatch` (system prompt extras, few-shots, lesson cap, schema note for the model path), `EXPERIMENT` (one line naming the try) | **you** |
| `program.md` | these instructions | the human |

`agent.js` and `models.js` consult `train.mjs` through three additive hooks (`normalizeMessage`, `clarifyReason`,
`promptAdditions`); with the tables empty the agent behaves exactly as before. Do not edit `src/agent/*.js`,
`src/agent/evalset*.js`, `prepare.mjs` or `loop.mjs` inside an experiment: a change there is a product change, made with a
failing test and reviewed, not a kept experiment.

## The metric

`score = rules % + broad % (+ generative % once a generative kind is implemented) (+ model % in `--mode model`)`

The score is on the **holdout side** of the frozen split (`scripts/lib-holdout.mjs`): a kept experiment has to win there, and no train case is scored. `AR_SIDE=train` scores the training side instead. After a change of side run `node autoresearch/loop.mjs --baseline` so `best.json` is rewritten on the new side.

- **rules**: the 37 core cases of `src/agent/evalset.js` through the rule parser. `test:agent` holds them at 100 %; a kept
  experiment can never lower one.
- **broad**: `src/agent/evalset.broad.js` — offshore T&I wording, Indonesian, typos / abbreviations, relative dates,
  WBS / resource scopes, negatives (must yield a clarification).
- **generative**: the what-if family of the broad set. Cases whose kind the agent does not produce yet are `pending`
  (counted and shown as "N cases, M implemented", never scored); the family enters the score when the first kind lands.
- **fp** (false positives): wrong edits proposed. Tie-breaker: lower wins. A wrong edit is worse than a question.
- **model** (only with a provider): the 37 core cases through the connected model alone and through the chat pipeline.

Keep rule (`loop.mjs better()`): keep when the score rises, or the score is equal and fp fell, or both are equal and
`train.mjs` got shorter (simplicity). **Any case that passed in the best run and fails now discards the change**, whatever
the total.

## Setup

1. `cd app`, `git status` clean on a branch of your own (`git checkout -b autoresearch/<tag>`).
2. `node autoresearch/loop.mjs --once` — prints the current score and every miss. `--baseline` rewrites `best.json` from
   the current file (only when the eval set itself changed).
3. Read `train.mjs`, `src/agent/evalset.broad.js` (what is missed and why), and `src/agent/agent.js`
   `parseDurationIntent` / `parseDelayIntent` / `parseLagIntent` / `collectChips` so a rewrite lands on wording the parser
   already understands.

## The experiment loop

```
LOOP:
  1. pick ONE idea from the miss list (one family, one mechanism); set EXPERIMENT to one line
  2. edit train.mjs
  3. node autoresearch/loop.mjs --step              (≈1 s rules; 4-5 min with a model)
     → KEEP: best.json + best.snapshot.mjs updated, row appended to results.tsv
     → DISCARD / CRASH: train.mjs is restored from the snapshot, row appended with the reason
  4. git add autoresearch/train.mjs autoresearch/results.tsv autoresearch/best.json autoresearch/best.snapshot.mjs
     git commit -m "autoresearch: <EXPERIMENT> (<keep|discard>, score N)"
  5. back to 1
```

`node autoresearch/loop.mjs --iterations N` scores each time `train.mjs` changes on disk (waits `AR_WAIT_S`, default
1800 s), for a second process that only edits. Every evaluation runs in a fresh node (ES modules cache `train.mjs`).

Rules of the road:
- Rewrites run **before** the parser on the message with `#mentions` masked; keep them narrow (anchor on a verb or unit, use
  `\b`). A rewrite that fires on ordinary English is how a passing case is lost; the loop will tell you which one.
- Units: 1 week = 7 days, fortnight 14, month 30 (day grid, `evalset.js` convention). A 5-day working week was tried and
  regressed 12 cases.
- Clarify guards receive `{ raw, message, kind, value, chips, targets, project }` and return the reason text shown to the
  planner. Prefer a guard over a rewrite when the request has two readings.
- The model path (`promptPatch`) is scored only in `--mode model`; a prompt change in rules mode scores equal and is
  discarded by the simplicity rule unless the file got shorter. Run `--mode model --step` for prompt experiments
  (`AR_MODEL_SETUP=<path to app/model-setup.local.json>`; the Claude login CLI needs no key, others need their key there).
- Crashes: a syntax error is logged as `crash` and reverted. Fix and retry once; then move on.
- Never stop to ask whether to continue. Run until the iteration count or the human stops you.

## Logging

`results.tsv` (tab-separated, append-only, committed):
`timestamp  train_sha  mode  score  rules  broad  generative  model  fp  status  description` — `train_sha` is
`<git short sha of train.mjs>/<content sha1>`, `status` is `keep | discard | crash`, `generative` reads `pass/total+pendingp`.
`best.json` holds the best score, fp, byte size, per-part results, the list of passing cases and the sha of the kept file;
`best.snapshot.mjs` is that file (the loop restores from it).

## Handing results back

When the run ends: `git log --oneline autoresearch/` and the tail of `results.tsv` are the report. Say: baseline → best score
per mode, kept vs discarded counts, the families still missing, and which kept rewrites deserve to become real parser rules
(a kept rewrite that generalises is folded into `agent.js` with a test, and into the next LEARNED pack via
`scripts/train-apply.mjs`; see `docs/references/autoresearch.md`). Update the Hub card (`board_progress`, `board_attach`).

## Generative frontier (next for whoever edits train.mjs once the kinds exist)

`src/agent/intents.js` is the contract both sides import: `GENERATIVE_KINDS` and their intent shapes.

| kind | intent | example on Riverside Depot |
|---|---|---|
| `add_resource` | `{ name, cap, like }` | "What if we add another piling rig?" → `{ name: 'Piling rig 2', cap: 1, like: 'PIL' }` |
| `scale_resource` | `{ res, cap }` | "Run two steel crews in parallel" → `{ res: 'STL', cap: 6 }` |
| `resequence` | `{ ids, scope }` | "Sequence #Superstructure as #A15, #A14, #A16, #A17" |
| `swap_order` | `{ a, b }` (b before a) | "What if steel frame B goes before steel frame A?" → `{ a: 'A14', b: 'A15' }` |
| `parallelise` | `{ ids }` | "Run both envelope elevations at the same time" → `{ ids: ['A18', 'A19'] }` |
| `change_method` | `{ ids, mode }` | "What if #A7 uses precast piles?" |
| `weather_downtime` | `{ pct, res, cal }` | "What if monsoon downtime is 30 %?" → `{ pct: 30, res: null, cal: 'wd5' }` |
| `compare` | `{ whatIfs }` | "Compare: another piling rig vs two steel crews" |

The agent side exports `resolveWhatIf(project, message) → { kind, ...intent }` from `src/agent/agent.js` (owned by the
generative worker; `evalset.broad.js` calls it when present). As soon as it returns a kind, that case leaves `pending`
and the family enters the score; `train.mjs` rewrites then apply to the what-if wording the same way (offshore vessel
names → the demo's resources, Indonesian "bagaimana jika", "vs" lists for `compare`).
