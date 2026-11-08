# skedy

Skedy is the schedule agent inside Solvarium, packaged as a Claude Code plugin. It makes a Claude session work like a principal planning engineer on any industry: build from scope, review, update each period, analyse delay, recover. The industry knowledge is generated from the Solvarium packs in `app/src/agent/industry/`, so the app and the plugin share one source.

## Start here

Type `/skedy-mode` with what you need, for example:

- `/skedy-mode review this XER and tell me what a principal planner would fix`
- `/skedy-mode build a road upgrade programme from this scope`
- `/skedy-mode update the programme with this week's progress`
- `/skedy-mode the HLV arrives 10 days late, what moves?`

The mode picks a playbook, copies its steps into the task list, and calls the other skills as each step needs them. `/skedy-help` answers questions about the toolkit without starting work.

## What is inside

| Skill | Purpose |
|---|---|
| skedy-mode | The manager. Rules, 10 principles, autonomy limits, delegate agent, 11 playbooks. |
| skedy | Core facts: where the code lives, the `skedy.mjs` commands, the QA gate. |
| skedy-build | Build a schedule from scope with the builder and the industry pack. |
| skedy-update | Periodic update cycle (weekly or monthly), variance and narrative. |
| skedy-delay | Delay and impact analysis (TIA, windows), recovery, EoT support. |
| skedy-industry | Industry packs, contract families and standards. Generated. |
| skedy-help | How to use the toolkit. |

Agent: `skedy-agent`, the delegate the mode uses for independent checks and bulk work.

## Install

- Local test from the repo root: `claude --plugin-dir plugins/skedy`.
- Claude app: `cd app && node scripts/build-skedy-plugin.mjs --zip ../skedy.zip`, then upload under Plugins, My Uploads.

## Notes

- Private plugin (`Proprietary`). Never add client schedules, codes or names to it.
- `skills/skedy-industry/` is generated. Change a pack in `app/src/agent/industry/`, then run `node scripts/build-skedy-plugin.mjs` from `app/`. `--check` fails when a pack changed and the plugin was not rebuilt.
- The commands run from `app/`: `node scripts/skedy.mjs <command>`.
