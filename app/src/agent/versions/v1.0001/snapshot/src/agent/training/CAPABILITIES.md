# PlanLab → AIRL agent capability catalog

Extracted from PlanLab.ai demo videos (frames + UI copy), then pruned to what the AIRL engine/agent can execute today.

| Capability | Video source(s) | AIRL status | Notes |
|---|---|---|---|
| Bulk duration % by activity name (`Clear ground`) | Bulk_Edit, mainVideo2_* | **execute** | `multiply_duration` + name/WBS chips |
| Bulk duration % by code ∩ WBS (`#Concrete repair` in `#S13-14` and `#S1-2`) | mainVideo2_covering / TIA | **partial** | No native activity codes; code-like `#` tokens → `codeContains` / name filter; multiple WBS = OR |
| Productivity down N% (`#Civil` down 20%) | chat2_adminautomation | **execute** | → `multiply_duration` value `1+N/100` |
| Why is X starting so late? | chat1_adminautomation | **execute** | `diagnose_late` query |
| Accelerate to finish milestone N weeks earlier | chat3_adminautomation | **execute** | `compress_to` query (suggests candidates; does not auto-edit) |
| Weather / downtime / TIA delay | mainVideo2_timeimpactassessment | **execute** | `delay_start` → incoming lag |
| Insert activity between anchors (single) | heroBanner / demos | **execute** | existing structural add |
| Insert activity on each Zone / repeated WBS child | newScenario_crewscenario, heroBanner | **execute** | `add_multi` + zone-name grouping for flat AIRL WBS |
| Create scenario from single prompt | newScenario_crewscenario | **partial** | Structural multi-add; no full scenario clone UI |
| Optimise with Modes.xlsx / optioneering | mainVideo_scheduling compression, grounded data | **deferred** | No modes engine / file attach |
| Agentic repeating-pattern report | automate_agentic reporting | **deferred** | Report writer not in AIRL |
| Critical Path Comparison / scenario overlay | see-planlab-demo* | **deferred** | UI/product surface |
| File attachments in chat | compression / grounded | **deferred** | |
| Native activity codes table | bulk / TIA demos | **deferred** | Use name/WBS/codeContains bridge |
| Thumbs up/down feedback loop | chat* | **deferred** | |
| DCMA health checks | PlanLab tabs | **execute** | `dcma.js` + chat command |
| Resource leveling / optimize search | demos | **execute** | existing Level / Optimize commands |
| Propose edits → Accept/Reject | all agent demos | **execute** | Schedule mutations always reviewable |
| Live-train auto-apply of agent.js packs | (AIRL architecture) | **execute** | Toggle default ON; versions `v1.XXXX` |

## When LLM vs rules

- **LLM should**: ambiguous phrasing, multi-clause asks, novel wording, classifying intent when regex misses, narrative “why late” / compression explanations.
- **Rules should**: once intent + scope are known — all duration/lag/delay/structural mutations stay deterministic; LLM tool args are coerced through `agent.js`.
- **Limitation of rules alone**: brittle regex; weak open-ended diagnostics without a schedule; cannot invent new op kinds (modes, codes, reports) without a code change + version bump.
