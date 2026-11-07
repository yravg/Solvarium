# Chat shell: Skill Lab coverage rows (CH15-CH17)

Rows CHS-300 to CHS-333, one per story on the Skill Lab boards (owner decision 10, 2026-11-07). Generated from `docs/design/chat-shell-canvas/boards-skilllab.mjs`; do not edit by hand. Source for every row: OWN (owner direction) with the code area named under Exists. Sample: project Riverside Depot, user Rina, org Riverside Build Co. Per-skill pass rates, versions and costs on the boards are samples; the agent-wide eval counts come from `app/src/agent/versions/ratchet.json`.

Totals: 30 rows, 3 built, 14 partial, 13 new.

Decided 2026-11-07 (Round 3): skills never auto-apply after training, a person promotes; promotion gate = not below the current Production version and at or above the ratchet floor (both numbers shown, no fixed 90 %); organisation memory is edited by admins, read and suggested by members; Jev sees text only when the organisation turns on Share text with Jev (names removed), default off, cost per run shown.

Rule kept on every board: the model never edits the schedule directly; every edit goes through normalizeArgs and resolveEditIntent and waits for Accept (app/src/agent/CLAUDE.md).

| Row | Board | Status | Story | Exists | Missing | How checked |
|---|---|---|---|---|---|---|
| CHS-300 | CH15 | New | Skill Lab page in the Settings nav | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-301 | CH15 | Partial | Skill list from the 14 presets plus custom skills | presets.js lists id, label, hint, text. | status, version, pass rate, last trained, custom skills | Read in code (presets.js lists id, label, hint, text.); the missing part drawn with the PARTIAL tag. |
| CHS-302 | CH15 | New | Status Production / Draft / Needs eval gates Home and Assist | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-303 | CH15 | New | New skill: from preset, blank, from a chat (consent) | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-304 | CH15 | Built | Agent-wide eval sets and their pass counts | versions/ratchet.json, evalset*.js. | - | Read in code: versions/ratchet.json, evalset*.js. |
| CHS-305 | CH15 | New | Search and filter skills, duplicate, delete with confirm | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-310 | CH16 | Partial | Prompt with placeholders and steps | presets.js text with {wbs} {act} {pct}. | step editor, save as draft | Read in code (presets.js text with {wbs} {act} {pct}.); the missing part drawn with the PARTIAL tag. |
| CHS-311 | CH16 | Partial | Tools allowed per skill | agent/tiers.js tool tiers. | a per-skill list | Read in code (agent/tiers.js tool tiers.); the missing part drawn with the PARTIAL tag. |
| CHS-312 | CH16 | Built | Edits only as proposals through normalizeArgs and resolveEditIntent | agent/CLAUDE.md rule, models.js. | - | Read in code: agent/CLAUDE.md rule, models.js. |
| CHS-313 | CH16 | Partial | Try it on the Riverside Depot demo, nothing saved | chat proposals need Accept; presets parse on the demo. | a Try button outside a chat | Read in code (chat proposals need Accept; presets parse on the demo.); the missing part drawn with the PARTIAL tag. |
| CHS-314 | CH16 | Partial | Eval set per skill with golden cases | agent-wide sets only. | per-skill cases, add from a chat | Read in code (agent-wide sets only.); the missing part drawn with the PARTIAL tag. |
| CHS-315 | CH16 | Partial | Eval run: pass rate and misses | Accuracy benchmark per model. | per-skill run | Read in code (Accuracy benchmark per model.); the missing part drawn with the PARTIAL tag. |
| CHS-316 | CH16 | New | Side by side: two versions or two models | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-317 | CH16 | Partial | Versions with a diff | versions/ snapshots of the agent pack with log.json. | per-skill versions and a diff view | Read in code (versions/ snapshots of the agent pack with log.json.); the missing part drawn with the PARTIAL tag. |
| CHS-318 | CH16 | New | Case trace: steps on a timeline with each step input and output | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-319 | CH16 | New | Expected against actual, checks with reasons and evidence, suggested edit | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-320 | CH17 | Partial | Training agent: plan, runs, cost | train-apply.mjs, liveTrain.js proposeAndMaybeApply. | in-app plan and runs list | Read in code (train-apply.mjs, liveTrain.js proposeAndMaybeApply.); the missing part drawn with the PARTIAL tag. |
| CHS-321 | CH17 | Partial | Lessons from accepted proposals | airl.agent.lessons.v1, agent/memory. | a lessons list with source | Read in code (airl.agent.lessons.v1, agent/memory.); the missing part drawn with the PARTIAL tag. |
| CHS-322 | CH17 | New | Consent before a chat is used as an example | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-323 | CH17 | New | Memory scopes: session, project, organisation; admins edit organisation memory, members read and suggest | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-324 | CH17 | Partial | View, edit, forget and export memory | export and import in memory/store.js. | view, edit, forget screens | Read in code (export and import in memory/store.js.); the missing part drawn with the PARTIAL tag. |
| CHS-325 | CH17 | Partial | Retention setting | cap of 5 000 records, weakest evicted. | user retention in months | Read in code (cap of 5 000 records, weakest evicted.); the missing part drawn with the PARTIAL tag. |
| CHS-326 | CH17 | Partial | Jev switch for training and scoring | TypeSafe provider, confidence-gated edit route, bench-jev.mjs. | Jev as judge and the switch | Read in code (TypeSafe provider, confidence-gated edit route, bench-jev.mjs.); the missing part drawn with the PARTIAL tag. |
| CHS-327 | CH17 | New | Judge rubric with bars and cost before Run | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-328 | CH17 | Built | Jev key is write-only (key set and hint only) | model-setup server, test:agent. | - | Read in code: model-setup server, test:agent. |
| CHS-329 | CH17 | Partial | Promotion gate: not below Production and at or above the ratchet floor | ratchet.json never lowers a floor. | gate screen showing both numbers | Read in code (ratchet.json never lowers a floor.); the missing part drawn with the PARTIAL tag. |
| CHS-330 | CH17 | Partial | Rollback to an earlier version | liveTrain.rollback(id) in Node. | a button and per-skill rollback | Read in code (liveTrain.rollback(id) in Node.); the missing part drawn with the PARTIAL tag. |
| CHS-331 | CH17 | New | Jev text sharing: organisation setting, off by default, names removed, cost per run | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-332 | CH16 | New | Score change from the last version: before, after, delta, per-case strip, per-check chart | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
| CHS-333 | CH16 | New | Edit view: each change with its reason, target case and re-run movement | - | - | Not in code: grep of app/src/agent finds no equivalent; drawn with the NEW tag. |
