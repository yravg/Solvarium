### New industry pack

**Add or update an industry pack and rebuild the plugin.**

1. Read `app/src/agent/industry/index.js` and one existing pack for the schema.
2. Write or edit `app/src/agent/industry/<id>.js`: standards, scopes, contracts, calendar, concepts, sequences, milestones, resources, shorthand, dcma, cadence, kpis, reference. Use synthetic data only.
3. Register it in `index.js`.
4. Run `node scripts/test-industry-packs.mjs` from `app/`. The reference must build with no problem and score 100.
5. Run `node scripts/build-skedy-plugin.mjs` to regenerate the plugin references; commit both.
6. Run `node scripts/test-skedy-plugin.mjs`.
7. Run the `skedy` QA gate.

**Reply:** the pack id, the test result, the files changed, the standards you cited and where each came from.
