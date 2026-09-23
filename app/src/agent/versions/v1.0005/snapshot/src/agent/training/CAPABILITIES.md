# PlanLab video → AIRL training catalog

Re-audited from frame extracts under `training/_frames/` for every user-supplied video.
Status key for AIRL today: **have** (in v1.0001+) · **next** (trainable into agent.js soon) · **later** (needs product/engine beyond agent regex) · **out** (outside AIRL scope for now).

---

## 1. `automate_agentic reporting.mp4`

**What the video shows**
- Agent builds an **AI Project Summary** (“Computing schedule summary…”) used as grounding context.
- Summary content: **repeating WBS/activity patterns** (13 zones × Construction 6-step parade + Commissioning 3-step), **internal/external interfaces**, **activity codes** (`CNC_Project stage`, `CNC_Work type`, `CNC_Zone`, `CNC_Owner`), **glossary** (CNC, FID, WBS, UDF), chainage UDFs (`TC_START`/`TC_FINISH`).
- Chat examples: when does Construction start; delay Pipe installation 2 weeks; show Con activities next month.

| Feature | Train target | Status |
|---|---|---|
| Project summary object (WBS list, codes, interfaces, repeating patterns) | New `training/projectSummary.js` + `matchQuery` type `summary` / “show schedule summary” | **have** (soft) |
| Repeating-pattern narrative report | Doc generator in `training/` or AgentTab panel; not schedule mutation | **later** |
| Activity-code schema in summary | Soft codes via name/WBS until real codes exist | **have** (soft) / **later** (native) |
| Delay named activity by N weeks | Already `delay_start` | **have** |
| “Show X activities for next month” calendar filter query | `matchQuery` `list_month` + day 30–60 window on `sched.S/F` | **have** |

**Docs to add:** `training/patterns/REPORTING.md` — summary schema + example CNC report sections.

---

## 2. `Bulk_Edit.mp4`

**What the video shows**
- Prompt: *Add 20% to duration of all 'Clear ground' activities.*
- Agent: filter by **exact name** → **13 edits proposed** → **Accept/Reject**.
- On accept: **Creates scenario** “Clear Ground 20% Longer”; breadcrumb/scenario name; Change column deltas; Gantt updates.

| Feature | Train target | Status |
|---|---|---|
| Bulk % duration by activity name | `multiply_duration` + name scope | **have** |
| Show match count (“Found N activities…”) in proposal text | Enrich `buildSummary` / proposal UI | **next** |
| Named **scenario** on Accept | App: clone project snapshot + name from summary | **next** |
| Change column / draft vs baseline | GanttTab already has some; wire agent accept → change markers | **later** |
| Thumbs feedback | UI only | **later** |

**Docs:** `training/patterns/BULK_EDIT.md` — phrase bank + scenario naming rule.

---

## 3. `chat1_adminautomation.mp4`

**What the video shows**
- Q: *Why is the start of Excavation in Building 2 starting so late?*
- A: names **driving predecessor** (*Concrete curing in Building 1*) and offers **“Would you like to see the driving path?”**

| Feature | Train target | Status |
|---|---|---|
| Diagnose late start | `diagnose_late` | **have** (weak) |
| Name the **driving** predecessor (longest/latest finish into target) | Strengthen `diagnose_late` using `sched.F` of preds | **next** |
| Offer / show **driving path** | Query follow-up `driving_path` walking preds by finish | **next** |
| Building/zone disambiguation in name | Better chip inference for “in Building 2” | **next** |

**Docs:** `training/patterns/DIAGNOSE.md` — driving-path algorithm notes.

---

## 4. `chat2_adminautomation.mp4`

**What the video shows**
- *Productivity of all #Civil is down 20%.*
- Agent: identify **activity code** #Civil → increase duration 20% → **21 Edits proposed** → Accept → **Created scenario Civil Productivity Down 20%**.

| Feature | Train target | Status |
|---|---|---|
| Productivity down → +duration % | Parser in agent.js | **have** |
| Scope by **activity code** (#Civil) | Soft `codeContains`; native codes table | **next** / **later** |
| Match-count chip in reply | Proposal UX | **next** |
| Scenario on Accept | Same as Bulk_Edit | **next** |

**Docs:** phrase bank productivity ↔ duration mapping (up/down).

---

## 5. `chat3_adminautomation.mp4`

**What the video shows**
- *What activities do I need to accelerate to get #Full system commissioned 2 weeks earlier?*
- Agent: resolve milestone → walk **driving path** → concrete crash advice: *Reduce #A3440 from 10d to 5d*, *#A3430 10→5*.

| Feature | Train target | Status |
|---|---|---|
| Compress-to milestone query | `compress_to` | **have** (lists longest preds only) |
| **Driving-path** crash amounts (set_duration proposals) | Upgrade: compute needed cuts; return **pending edits** not just text | **next** |
| Milestone name resolution (#Full system commissioned) | Mention + name chips | **have**/improve |

**Docs:** `training/patterns/COMPRESSION.md` — how to allocate N days of pull-in across driving path.

---

## 6. `heroBanner_admintautomation.mp4`

**What the video shows**
- `#` autocomplete columns: **Activity / WBS / Activity-Code** (incl. people codes).
- Prompt: add *Inspect equipment* (2d) to **each child of WBS #Construction** between *Equipment delivery* and *Installation*.
- Follow-on: *reduce duration of all #Instrumentation by 20%* → code scope → edits → scenarios (“Inspect Equipment 2 Days”).

| Feature | Train target | Status |
|---|---|---|
| # autocomplete Activity/WBS/(code) | AgentTab entity picker already partial; add **code** kind | **next** |
| Bulk insert on **each WBS child** (not only “zone”) | Generalize `add_multi` beyond zone token | **next** |
| Between named anchors by string | `add_multi` | **have** |
| Code-scoped % reduce | `multiply_duration` + code | **next** |
| Scenario naming from prompt | Accept path | **next** |

**Docs:** `training/patterns/STRUCTURAL_BULK.md` — each-child-of-WBS grammar.

---

## 7. `mainVideo_grounded in your project data.mp4`

**What the video shows**
- Agent grounded in live schedule (# activities, WBS, codes).
- Examples: when #Project starts; Delay #DES 2 weeks; show #True next month; **Optimise with Modes.xlsx** (attach) → **258 edits**, Change column, Critical Path Comparison tab.

| Feature | Train target | Status |
|---|---|---|
| Grounding via chips / project facts | System prompt + chips | **have** |
| File attach Modes.xlsx optioneering | Parse sheet → set durations/modes → many edits | **later** (engine+file) |
| Critical Path Comparison tab | Product UI | **out** / **later** |
| Change deltas after optimise | Scenario + baseline compare | **later** |

**Docs:** `training/patterns/GROUNDED.md` — what context the LLM/rules get; Modes.xlsx schema TBD.

---

## 8. `mainVideo_scheduling compression.mp4`

**What the video shows**
- Same Modes.xlsx optimisation path as grounded video: optioneering → bulk edits → compressed finish dates / Change column.
- Overlay of schedule compression outcomes.

| Feature | Train target | Status |
|---|---|---|
| Compress via activity **modes** file | Same as Modes.xlsx | **later** |
| Compress via crash % / days on critical set | `compress_to` → editable proposal | **next** |
| “Optimise” chat command | Already triggers search | **have** (ordering search ≠ modes) |

**Docs:** distinguish AIRL memetic **ordering** optimise vs PlanLab **mode optioneering**.

---

## 9. `mainVideo2_covering every scheduling task.mp4`

**What the video shows**
- Time-location / span view; # autocomplete Activity/WBS/Activity-Code.
- *Add 50% to duration of all #Concrete repair in #S13-14 and #S1-2* → intersect code × (WBS OR WBS) → **10 Edits proposed**.
- Tabs: DCMA, Critical Path Comparison, Optimize, Clone.

| Feature | Train target | Status |
|---|---|---|
| Intersect name/code AND (WBS₁ OR WBS₂) | Filter AND/OR | **partial have** — harden phrases “in #A and #B” |
| 50% duration bulk | **have** | |
| Time-location / POAP view | UI | **out** |
| Clone schedule | App action | **later** |

**Docs:** filter algebra examples (AND name, OR WBS).

---

## 10. `mainVideo2_timeimpactassessment.mp4`

**What the video shows**
- Same viaduct UX; bulk +50% on concrete repair scoped to spans (TIA-style what-if).
- Optimizing overlay elsewhere in product (solutions tried / cost) — related what-if impact.

| Feature | Train target | Status |
|---|---|---|
| What-if bulk duration (TIA input) | Existing duration intents | **have** |
| Report **time impact** (before/after makespan, finish date) on Accept | Enrich accept message + Updates | **next** |
| Costed multi-solution optimise overlay | Engine/UI | **later** |

**Docs:** `training/patterns/TIA.md` — always show Δmakespan after accept.

---

## 11. `newScenario_crewscenario from single prompt.mp4`

**What the video shows**
- *I need a new scenario: Add 'Take ground cores' to each Zone in #Construction … between Clear ground and Drainage earthworks.*
- Entity match counts (zones, construction, clear ground, drainage) → **143 edits** → Accept → scenario **Add Ground Cores Activity**.

| Feature | Train target | Status |
|---|---|---|
| “I need a new scenario:” prefix | Parse + set scenarioName on proposal | **next** |
| Each Zone under #Construction between A and B | `add_multi` | **have** (AIRL zone-in-name) |
| Match-count transparency | Proposal UX | **next** |
| Scenario branch on Accept | App clone | **next** |

**Docs:** scenario prompt grammar.

---

## 12–13. `see-planlab-demo.mp4` + `see-planlab-demo (1)_AI Coworkers…`

**What the videos show** (longer demos; overlapping)
- AI coworkers chat: impact narrative (extra days → calendar slip), **Accept/Reject** batches, multi-edit packs.
- **Schedule generation** from PDF/XER/spreadsheet/text.
- **Scenario optimisation** (“recover project time”, Opt 1/2/3, −41 days).
- **Schedule assurance** report (float distribution, DCMA flags, open ends, leads, resources).
- Agent offers to **fix housekeeping** (leads, open ends, load resources).

| Feature | Train target | Status |
|---|---|---|
| Propose + Accept/Reject | **have** | |
| Impact narrative on edits | Better summaries using CPM before/after | **next** |
| Import PDF/XER/CSV → schedule | Partial XER/CSV export exists; PDF gen **out** | **later**/partial |
| Scenario optimisation picker | Product | **later** |
| Assurance report | Extend beyond DCMA table → markdown/PDF | **later** |
| Auto-fix open ends / leads | Structural/lag ops + DCMA-driven proposals | **next** (open ends) / **later** |

**Docs:** `training/patterns/ASSURANCE.md` — map DCMA findings → suggested agent edits.

---

## Cross-cutting product behaviors (almost every video)

1. **# entity model:** Activity · WBS · **Activity-Code** (AIRL missing native codes).
2. **Transparent tool steps:** filter → count matches → propose N edits → Accept/Reject.
3. **Scenario creation** on accept (named branch), not only in-place mutate.
4. **Schedule summary** grounding doc before chat.
5. **Thumbs** feedback (deferred).
6. **File attach** for modes/optioneering (deferred).

---

## How we should train (process)

### A. Supporting docs (source of truth for phrases)
Per-video pattern files under `app/src/agent/training/patterns/` + this catalog.
Each file: example prompts, expected intent, filter shape, acceptance tests.

### B. `agent.js` (deterministic)
Add/extend **parsers + queries + structural** only when a pattern file has executable acceptance tests.
Bump live-train version (`v1.0002`…) via `train-apply.mjs` when tests pass.

### C. Optional LLM (Ollama)
Train **prompts**, not weights: system prompt lists ops + forbids direct edits; few-shot from pattern files.
LLM only for phrasing → still coerce through `agent.js`.

### D. App wiring
Scenario clone on Accept; match counts in proposal; TIA Δmakespan; driving-path answers; # code entities in autocomplete.

---

## Honest gap vs v1.0001

| Shipped in v1.0001 | Still missing from these videos |
|---|---|
| Productivity → +duration | Named **scenarios** on Accept |
| Weak diagnose_late | **Driving predecessor** + driving-path offer |
| Weak compress_to (list only) | Compress → **concrete set_duration proposals** |
| add_multi zones | **Each WBS child** (not only zone); scenario prefix |
| Soft codeContains | Real **activity codes** + #Code autocomplete |
| DCMA chat | Assurance report; auto-fix open ends |
| — | Project **summary** / repeating-pattern report |
| — | Modes.xlsx optioneering |
| — | “Activities next month” view filter |
| — | Match-count UX; TIA delta on accept |

**Recommended next train pack:** `v1.0002` = driving-path diagnose + compress-to-edits + scenario-on-accept + match counts + each-WBS-child structural + next-month query.  
**Later packs:** summary/reporting, codes, Modes.xlsx, assurance autofix.
