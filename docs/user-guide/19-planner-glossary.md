# Planner Glossary: P6, MS Project & Spider Terms → Solvarium Screens

## Goal

Translate familiar Primavera P6, Microsoft Project, and Spider Project concepts directly to the exact Solvarium screen and permanent `F<n>` number so you can find any command in seconds via `Ctrl+K` or `?r=<n>`.

<img src="images/guide-10-planner-glossary.webp" alt="Help pages (F92) showing hotkeys, API description, what's new, and support alongside Solvarium workspace">

## Core Planning & Scheduling

| Concept / Task | Primavera P6 | Microsoft Project | Spider Project | Solvarium Screen (F-Number) |
|---|---|---|---|---|
| Projects list / portfolio | Projects / EPS | File → Open | Project Window | **`F11`** Projects Home / **`F214`** EPS & Multi-Project / **`F75`** Portfolio |
| Activity sheet & Gantt | Activities View | Gantt Chart | Activity Gantt | **`F07`** Gantt view / **`F22`** Gantt interactions |
| Activity details (bottom form) | Activity Details | Task Information | Activity Properties | **`F01`** Activity properties dialog |
| Work Breakdown Structure | WBS | Summary Tasks / Outline | Phases / Structures | **`F21`** Structures (WBS, OBS, MBS) |
| Working calendars & holidays | Enterprise → Calendars | Project → Change Working Time | Calendars | **`F03`** Calendars |
| Activity types & milestones | Task Dependent / Milestone | Fixed Duration / Milestone | Activity Types | **`F04`** Activity types |
| Run CPM calculation | Tools → Schedule (`F9`) | Auto-Schedule / Calculate (`F9`) | Calculate Schedule (`F9`) | **`F9`** hotkey / **`F10`** Calculation report / **`F110`** Calculation options |
| Trace driving logic | Trace Logic (Bottom Layout) | Task Path (Driving Predecessors) | Dependency Trace | **`F53`** 'Why?' trace panel / **`P6BP`** docked Trace Logic |
| Total Float & Critical Path Drag | Total Float / Free Float | Total Slack / Free Slack | Float / Superfloat | **`F06`** Float, drag |
| Batch edits | Tools → Global Change | — (VBA macro) | Formulas / Scripts | **`F211`** Global Change / **`F108`** Formulas |

## Resources, Cost & Levelling

| Concept / Task | Primavera P6 | Microsoft Project | Spider Project | Solvarium Screen (F-Number) |
|---|---|---|---|---|
| Resource dictionary | Enterprise → Resources | Resource Sheet | Resources Table | **`F17`** Resource master table / **`F213`** Enterprise Dictionaries |
| Resource assignments | Resource Assignments | Resource Usage / Assign | Resource Assignments | **`F14`** Resource loading / **`F57`** Resource periods |
| Resource levelling | Tools → Level Resources (`Shift+F9`) | Resource → Level All | Resource-Constrained Scheduling | **`F18`** Resource-constrained scheduling options / **`F44`** Levelling results / **`F208`** Now vs Levelled |
| Resource curves & periods | Resource Curves / Financial Periods | Work Contours | Resource Curves | **`F210`** Curves & Financial Periods |
| Materials & cost centres | Expenses / Cost Accounts | Material Resources / Cost | Materials & Cost Centres | **`F68`** Material balance & Gantt / **`F73`** Investment analysis |

## Baselines, Progress, Risk & Forensics

| Concept / Task | Primavera P6 | Microsoft Project | Spider Project | Solvarium Screen (F-Number) |
|---|---|---|---|---|
| Maintain & assign baselines | Project → Maintain / Assign Baselines | Project → Set Baseline | Save Baseline | **`F209`** Baselines Manager |
| Schedule comparison / diff | Schedule Comparison (Visualizer) | Compare Projects | Compare Versions | **`F36`** Comparison |
| Weekly update & Data Date | Apply Actuals / Data Date | Update Project / Status Date | Performance Input | **`F218`** Simple Workflows & Progress Update / **`F34`** Performance Input |
| Out-of-sequence progress | Schedule Log → Out-of-Sequence | Progress Override / Split | Out-of-Sequence | **`F111`** Out-of-sequence progress |
| Monthly control & Change Requests | — | — | Monthly Control Cycle | **`F54`** Monthly control cycle, change requests, new baseline |
| What-if recovery & TIA | Reflections / Fragnet TIA | — | What-if / Scenarios | **`F219`** What-If Recovery & Delay Impact / **`F113`** TIA wizard / **`F112`** As-planned vs as-built |
| Monte Carlo schedule risk | Primavera Risk Analysis (PRA) | — (add-in) | Risk Analysis (3-point) | **`F66`** Monte Carlo setup, results / **`F98`** Risk results |

## Exchange, Reports, AI & Help

| Concept / Task | Primavera P6 | Microsoft Project | Spider Project | Solvarium Screen (F-Number) |
|---|---|---|---|---|
| Import schedule | File → Import (`.xer`, `.xml`) | File → Open (`.mpp`, `.xml`) | Import / `.sprj` | **`F16`** SolvaImport · Import wizard / **`F13`** Spider TSV |
| Export schedule | File → Export (`.xer`, `.xml`) | File → Save As (`.xml`, `.xlsx`) | Export | **`F12`** Export / **`F159`** Export center / **`F45`** Interchange fidelity |
| Reports, S-Curves & Print | Reports / Print Preview | Visual Reports / Print | Reports & Diagrams | **`F47`** SolvaReport / **`F55`** Diagrams hub / **`F99`** General Report |
| Benchmarks & CLI / MCP | — | — | — | **`F212`** Engine Benchmark / **`F173`** MCP & CLI Bridge |
| AI Assistant & Playbooks | — | — | — | **`F217`** Schedule Chat (`F8`) / **`F206`** Skills & Playbooks / **`F215`** AI & Agents Hub |
| Help, Hotkeys & How-to Center | Help → Contents | Help | Help | **`F220`** How-to Center / **`F92`** Help pages / **`F102`** What's new tour |

## Common problems

- **I know the P6 term, not the Solvarium F-number.** Open **`Help → How-to Center (F220)`** and type the P6, MS Project, or Spider term (for example, `Total Slack`, `Data Date`, `Visualizer`, or `Maintain Baselines`) into the search box — it matches glossary terms and jumps directly to the right guide and screen.
- **I want to share a direct link to a specific screen with a colleague.** Append `?r=<number>` to your Solvarium URL (for example, `?r=209` for Baselines Manager or `?r=220` for the How-to Center).
