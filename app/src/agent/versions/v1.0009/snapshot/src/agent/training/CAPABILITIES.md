# PlanLab video → AIRL training catalog

Re-audited from frame extracts under `training/_frames/` for every user-supplied video.
Status key for AIRL today: **have** (in v1.0007+) · **next** (trainable into agent.js soon) · **later** (needs product/engine beyond agent regex) · **out** (outside AIRL scope for now).

---

## 1. `automate_agentic reporting.mp4`

**What the video shows**
- Agent builds an **AI Project Summary** (“Computing schedule summary…”) used as grounding context.
- Summary content: **repeating WBS/activity patterns**, **internal/external interfaces**, **activity codes**, **glossary**, chainage UDFs.
- Chat examples: when does Construction start; delay Pipe installation 2 weeks; show Con activities next month.

| Feature | Train target | Status |
|---|---|---|
| Project summary object (WBS list, codes, interfaces, repeating patterns) | `projectSummary.js` + `summary` query | **have** |
| Repeating-pattern narrative report | Doc generator; not schedule mutation | **later** |
| Activity-code schema in summary | Soft codes + optional `activity.codes[]` | **have** (seeded CNC shorts + soft) / **later** (full CNC import) |
| Delay named activity by N weeks | Already `delay_start` | **have** |
| “Show X activities for next month” calendar filter query | `list_month` | **have** |

**Docs:** `training/patterns/REPORTING.md`

---

## 2. `Bulk_Edit.mp4`

| Feature | Train target | Status |
|---|---|---|
| Bulk % duration by activity name | `multiply_duration` + name scope | **have** |
| Show match count (“Found N activities…”) in proposal text | Match bars + narrative | **have** |
| Named **scenario** on Accept | Real scenario clone + switcher | **have** |
| Change column / draft vs baseline | Gantt Change vs `changeBaseline` | **have** |
| Thumbs feedback | UI → localStorage | **have** |

**Docs:** `training/patterns/BULK_EDIT.md`

---

## 3. `chat1_adminautomation.mp4`

| Feature | Train target | Status |
|---|---|---|
| Diagnose late start | `diagnose_late` | **have** |
| Name the **driving** predecessor | `diagnose_late` using `sched.F` | **have** |
| Offer / show **driving path** | `driving_path` | **have** |
| Building/zone disambiguation in name | `parseLocationConstraint` + compound match | **have** |

**Docs:** `training/patterns/DIAGNOSE.md`

---

## 4. `chat2_adminautomation.mp4`

| Feature | Train target | Status |
|---|---|---|
| Productivity down → +duration % | Parser in agent.js | **have** |
| Scope by **activity code** (#Civil) | Soft `codeContains` + `activity.codes[]` | **have** (soft) / **later** (native) |
| Match-count chip in reply | Proposal UX | **have** |
| Scenario on Accept | Real scenario clone | **have** |

---

## 5. `chat3_adminautomation.mp4`

| Feature | Train target | Status |
|---|---|---|
| Compress-to milestone query | `compress_to` | **have** |
| **Driving-path** crash amounts (set_duration proposals) | Pending edits | **have** |
| Milestone name resolution | Mention + name chips | **have** |

---

## 6. `heroBanner_admintautomation.mp4`

| Feature | Train target | Status |
|---|---|---|
| # autocomplete Activity/WBS/(code) | 3-col picker | **have** |
| Bulk insert on **each WBS child** | `add_multi` each-child | **have** |
| Between named anchors by string | `add_multi` | **have** |
| Code-scoped % reduce | `multiply_duration` + code | **have** |
| Scenario naming from prompt | Accept path | **have** |

**Docs:** `training/patterns/STRUCTURAL_BULK.md`

---

## 7. `mainVideo_grounded in your project data.mp4`

| Feature | Train target | Status |
|---|---|---|
| Grounding via chips / project facts | System prompt + chips | **have** |
| File attach Modes.xlsx optioneering | Sample JSON → set_duration | **have** (sample) / **later** (xlsx) |
| Critical Path Comparison tab | Agent “compare critical path” | **have** (sample narrative) / **later** (dedicated tab) |
| Change deltas after optimise | Scenario + baseline compare | **have** |

---

## 8. `mainVideo_scheduling compression.mp4`

| Feature | Train target | Status |
|---|---|---|
| Compress via activity **modes** file | Modes sample JSON | **have** (sample) / **later** (xlsx) |
| Compress via crash % / days on critical set | `compress_to` → editable proposal | **have** |
| “Optimise” chat command | Ordering search | **have** |

---

## 9. `mainVideo2_covering every scheduling task.mp4`

| Feature | Train target | Status |
|---|---|---|
| Intersect name/code AND (WBS₁ OR WBS₂) | Filter AND/OR | **have** |
| 50% duration bulk | **have** | |
| Time-location / POAP view | UI | **out** |
| Clone schedule | Scenario restore | **have** (scenario switcher) |

---

## 10. `mainVideo2_timeimpactassessment.mp4`

| Feature | Train target | Status |
|---|---|---|
| What-if bulk duration (TIA input) | Duration intents | **have** |
| Report **time impact** (before/after) on Accept + preview | Impact dry-run + accept line | **have** |
| Costed multi-solution optimise overlay | Engine/UI | **later** |

**Docs:** `training/patterns/TIA.md`

---

## 11. `newScenario_crewscenario from single prompt.mp4`

| Feature | Train target | Status |
|---|---|---|
| “I need a new scenario:” prefix | `scenarioNameFrom` | **have** |
| Each Zone under #Construction between A and B | `add_multi` | **have** |
| Match-count transparency | Proposal UX | **have** |
| Scenario branch on Accept | App clone + switcher | **have** |

---

## 12–13. `see-planlab-demo.mp4` + companion

| Feature | Train target | Status |
|---|---|---|
| Propose + Accept/Reject | **have** | |
| Impact narrative on edits | CPM before/after | **have** |
| Import PDF/XER/CSV → schedule | Partial XER/CSV; PDF summary **sample** | **have** (sample HTML) / **later** |
| Scenario optimisation picker | Product | **later** |
| Assurance report | Chat narrative (not PDF) | **have** |
| Auto-fix open ends / leads | Housekeeping proposals | **have** |

**Docs:** `training/patterns/ASSURANCE.md`

---

## Out of this pack (explicit)
Full Modes.xlsx parser · dedicated Critical Path Comparison tab · production PDF engine · costed multi-solution overlay · full CNC schema import.
Gantt+Agent split, seeded codes[], sample modes/CPC/PDF, and #drainage add-after are **in** as of v1.0008.
