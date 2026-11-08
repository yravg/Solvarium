---
name: skedy-industry
description: Industry packs, contract families and standards for Skedy - calendar, update cadence, activity concepts, sequences, milestones, exclusive resources, planner shorthand and DCMA profile per sector (offshore, buildings, road, bridge, rail, power, renewables, process plant, turnaround, mining, pipelines, data centre). Use when a project's sector is known or named, when a contract form matters, or when choosing the standard to cite.
---

# Skedy industry

The packs are the single source of industry knowledge. They live in `app/src/agent/industry/` and feed both the Solvarium app and this skill. The tables and references here are generated. Do not edit them; change the pack and rebuild (`../skedy-mode/playbooks/new-industry-pack.md`).

## How to use

1. Find the pack: `node scripts/skedy.mjs packs` from `app/`, or let `skedy.mjs review` detect it from the project name.
2. Read `references/<pack-id>.md` for the calendar, cadence, concepts, sequences, milestones, resources and DCMA profile.
3. Read `references/contracts.md` for the contract family: programme clause, update interval, notice period, EoT, delay damages, float ownership.
4. Read `references/standards.md` to cite a standard by what the planner does with it.

## Packs

<!-- generated:industries -->
<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

| Pack | Industry | Calendar | Cadence | Contracts | Reference |
|---|---|---|---|---|---|
| offshore-oil-gas | Offshore oil and gas (EPCI, hook-up and commissioning, decommissioning and reuse) | 7 d/wk | weekly | 5 | references/offshore-oil-gas.md |
| building | Buildings (residential, commercial, high-rise) | 5 d/wk | monthly | 5 | references/building.md |
| road | Roads and highways (earthworks, drainage, pavement, furniture) | 6 d/wk | weekly | 5 | references/road.md |
| bridge | Bridges (piling, piers, abutments, deck, stressing, bearings, load test) | 6 d/wk | monthly | 4 | references/bridge.md |
| rail | Rail (track, signalling, overhead line, systems) | 7 d/wk | weekly | 3 | references/rail.md |
| power-plant | Power plants (combined-cycle gas turbine) | 6 d/wk | monthly | 3 | references/power-plant.md |
| renewables | Renewables (utility solar, onshore and offshore wind) | 7 d/wk | monthly | 3 | references/renewables.md |
| process-plant | Process plants (EPC, oil and gas, chemicals) | 6 d/wk | monthly | 3 | references/process-plant.md |
| turnaround | Shutdowns and turnarounds (refineries, chemical and gas plants) | 7 d/wk | weekly | 3 | references/turnaround.md |
| mining | Mining (greenfield mine, pit, plant and tailings) | 7 d/wk | monthly | 3 | references/mining.md |
| pipeline | Pipelines and linear utilities (onshore) | 6 d/wk | weekly | 3 | references/pipeline.md |
| data-centre | Data centres (shell and core, MEP, commissioning) | 6 d/wk | weekly | 3 | references/data-centre.md |
<!-- /generated:industries -->

## Rules

- A pack default (calendar, cadence, DCMA thresholds) yields to the contract and to the planner's own setting.
- Cite a standard by its code and what you use it for. Do not paste its text.
- No client names, codes or real project data in a pack. Packs are synthetic.
