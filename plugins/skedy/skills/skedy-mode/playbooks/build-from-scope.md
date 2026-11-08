### Build from scope

**Turn a scope of work into a reviewable programme.**

1. Read `../skedy-build/SKILL.md`.
2. Fix the contract family and the key dates; ask when they are missing. Read `../skedy-industry/references/contracts.md`.
3. Detect the industry (`skedy.mjs packs`) and read that pack's reference. Confirm the scope variant with the user.
4. Run the builder with the answers; keep exclusions out. Use the pack's calendar, concepts and sequences.
5. Run `skedy.mjs review` on the result. Fix every open end and planner-check miss through proposals.
6. Check key dates against CPM. Report any gap as negative float; do not add constraints.
7. Run the `skedy` QA gate.

**Reply:** the programme summary (start, finish, critical path in names), the pack used, the planner-check and DCMA result, assumptions to confirm, decisions for the user.
