---
name: skedy-help
description: 'Explains the skedy plugin: how to start a task with /skedy-mode, which skill or playbook fits a situation, and how to word a request. Used for /skedy-help or questions about how to use the toolkit.'
disable-model-invocation: true
---

# Skedy help

Answer the user's question about the toolkit and hand them a request they can send. Do not start the work for a help question. If the message actually asks for work, read `../skedy-mode/SKILL.md` and do it under that mode instead.

## Starting a task

Type `/skedy-mode` followed by the goal and how to tell it is done.

- `/skedy-mode review this XER for a road upgrade and list the top five fixes`
- `/skedy-mode update the programme from these three weekly versions`
- `/skedy-mode a vessel slips 10 days, what moves and what does recovery cost`

## Which playbook

| Situation | Playbook |
|---|---|
| A question, no file change | Investigation |
| A scope to turn into a programme | Build from scope |
| An existing schedule to review | Schedule review |
| Weekly or monthly status | Periodic update |
| An event and its effect | Delay impact |
| Get a late finish back | Recovery |
| Confidence dates | Risk analysis |
| Extension of time evidence | EoT claim support |
| Add or change an industry pack | New industry pack |
| Offshore scenario benchmark | Scenario benchmark |
| Continue earlier work | Session pickup |

## Which skill on its own

- Build: `/skedy-build`. Update: `/skedy-update`. Delay: `/skedy-delay`. Industry facts: `/skedy-industry`.

## Common problems

- `npm` fails on Windows: run `node scripts/<file>.mjs` from `app/`.
- The industry list looks old: run `node scripts/build-skedy-plugin.mjs` from `app/`.
- A command prints "not available yet": that module is not merged in your checkout.
