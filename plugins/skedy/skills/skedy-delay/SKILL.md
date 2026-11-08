---
name: skedy-delay
description: Delay and impact analysis on a schedule - prospective time impact analysis (AACE 52R-06), windows analysis (AACE 29R-03), concurrency, recovery measures with cost, and EoT evidence. Use when an event hits the programme, when a finish moved and needs a reason, or when preparing an extension-of-time claim.
---

# Skedy delay

Pick the method first and say why.

- **Prospective TIA (AACE 52R-06).** Before or at the event. Insert a fragnet in a copy at the event's data date. Run CPM before and after. The effect is the finish difference.
- **Windows (AACE 29R-03).** After the fact. Split the period into windows at each update; analyse each window on its own update; sum the effects.

Checks:
- Effect = max(0, delay minus total float on the path). If the CPM run differs, find the cause (SS link, calendar, resource link).
- Concurrency: list other delays in the same window and who owns each, with the contract family's float rule.
- Notice: compare the date the event became known with the contract's notice period. Flag late notice first.

Recovery: crash (price with day rates), overlap with SS and FF, resequence, shifts, spreads. Run each on a copy; rank by cost per day saved. See `../skedy-mode/playbooks/recovery.md`.

Entitlement is the user's call. Draft narratives are marked "draft for review".

Code: `app/src/agent/workflow/scenarioRun.js` (impact and recover stages), `app/src/analysis/forensics/`.
