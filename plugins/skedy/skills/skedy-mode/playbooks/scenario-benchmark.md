### Scenario benchmark

**Run the offshore scenarios and keep the floors rising.**

1. Run `node scripts/skedy.mjs scenario` for the table; `scenario <id>` for one.
2. Run `node scripts/test-skedy-offshore.mjs` from `app/` when it exists. A lost pass is red.
3. For each pending turn, read the reason and decide: fix the code (failing case first) or leave it pending.
4. Raise the floor only after a pass is stable. Floors never go down.
5. Run `test:agent` and `test:dcma-strict` after any agent change.
6. Run the `skedy` QA gate.

**Reply:** the stage table, what passed and what is pending, floors raised, the next fix.
