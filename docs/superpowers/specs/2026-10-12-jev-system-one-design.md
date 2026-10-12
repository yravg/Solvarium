# Jev (TypeSafe System One) as a decision route on Solvarium

Date: 2026-10-12. Status: built (stream A). Code: `app/src/agent/systemOne.js`, `jevEdit.js`, `models.js` (preset `typesafe`), `app/modelsetup.mjs` (`/api/llm/decide`), `state/agentChat.js` (cascade). Tests: `npm run test:system-one`; live benchmark: `node scripts/bench-jev.mjs`.

## Why

TypeSafe Jev (https://typesafe.ai/, `POST https://api.typesafe.ai/v1/systemone`, model `jev-latest`) is a decision-only model. It answers typed questions (`choice`, `score`, `noul`) with a probability and cannot write text. It is fast and cheap but weak at numbers, dates and long state, and it prefers the first option. That fits one job in the agent: tell which edit a paraphrase means when the rules found none.

## What it does

Agent turn: roster, generative, queries, structural, knowledge base, analysis, **Jev**, chat model, rules, help.

Jev runs only when the rules found no edit and the wording holds a number. One call, three questions:

| Question | Type | Options |
|---|---|---|
| `op` | choice | `none_of_these` first, then `multiply_duration`, or `add_duration_days` / `set_duration` / `delay_start` |
| `scope` | choice | `none_of_these` first, then each WBS phase with up to 4 activity names as hint |
| `shorter` | noul | shorter / faster / reduced vs longer / later |

The number always comes from the wording, never from Jev. A percent becomes a factor (`1 ± pct/100`), so `coerceValue` cannot misread a small percent. The result passes `normalizeArgs` and `resolveEditIntent`, so it is a normal proposal and the planner still presses Accept.

Null (fall through to the next route) on: rules already parse it, no number, more than 40 phases, confidence below `MIN_CONF = 0.7` on `op` or `scope`, direction unclear (noul between 0.35 and 0.65), `none_of_these`, an answer outside the options, shorter by 100 % or more, an error, a rate limit, no key.

## Decisions

- Jev is a **route**, never a chat provider. It is hidden from the chat picker, has no "Test chat" or "use for chat", `/api/llm/chat` refuses it, and `applyPatch` / `loadSetup` refuse it as the chat default.
- The key lives only in the gitignored `app/model-setup.local.json` (dev / preview server) or browser localStorage (static build). The page sees `keySet` and `keyHint`. The hosted `/api/ai/*` has no decide endpoint, so there is no Jev route there.
- Import graph: `systemOne.js` (wire) <- `models.js` <- `jevEdit.js`; `modelsetup.mjs` imports both. No cycle.
- Retry once on HTTP 529, 20 s timeout, 401 / 429 / 529 map to plain messages.

## Measured (live, 2026-10-12, construction demo)

`node scripts/bench-jev.mjs`: 11 paraphrases the rules do not parse. 8 edits that must be proposed: 7 right, 0 wrong, 1 abstain ("start a week late": "a week" has no digit, so no number). 3 non-edits (question, small talk, no number): all abstain. Mean confidence of the right edits 0.93. The bench exits 1 on any wrong edit.

## Open

- "a week" / "a day" words as numbers in `amountOf`.
- Extend Jev to lag, resource and logic edits, and to the Spider RSC project (same cascade, same gate).
- Use `score` questions to rank memory hits for stream D (agent memory / best results).
- Rotate the TypeSafe key that was pasted into chat.
