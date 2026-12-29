# Track 17 Help, Tours and Practice handoff

> Continue in `yravg/Solvarium` on `yravg/parity-help-tours-learn`. Read `docs/qa/help-tours-learn-2026-12-29.md` and this handoff. Use Node 24, run `npm ci` and `npm run build` in `app/`, then run `node app/scripts/test-parity-help-tours-learn-ui.mjs` from the repo root. Use the Aside.app executable. Recheck the Gantt typecheck baseline after the owner integrates its fix, then expand runtime coverage beyond the two sampled Updates entries.

| Scope | Status | Evidence |
| --- | --- | --- |
| Planner tours and onboarding | Done for measured flows | Five planner tours in two modes and two viewports. Start here persists dismissal and records a saved baseline. |
| Help and local docs | Done for measured flows | 128 served pages, 22 local linked URLs and assets, 762 indexed destinations and Aside search. |
| Practice | Done for measured flows | `64610bd5b` updates lesson routes. Eight lessons at both sizes. Desktop exercises real F9, 3-week clipboard copy and F85 Word export. |
| SolvaHealth duplicate activity IDs | Done | `6a2102de5` deduplicates rendered findings and passes strict DCMA checks. |
| Updates history | Part open | F220 and F221 flows exercised. Registry check covers all entries at source level. |
| Typecheck | Open | Two existing TS2488 errors in the frozen Gantt split overlay. The branch starts from `cbcc5bbff` and does not change that file. |

The runner accepts `ASIDE_EXECUTABLE` for a different Aside install path and `UI_URL` for an already running local server. Default mode starts its own isolated server with built app and docs directories. Test records are in the QA note. `AGENTS.md` is frozen for this track.
