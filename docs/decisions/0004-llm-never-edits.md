# 0004 The LLM never edits the schedule

- Status: accepted (design principle from the first handoff, 2026-07-12)
- Source: docs/handoff/2026-09.md "Decisions made" 5; docs/architecture/agent.md

## Context
The chat agent is ported from the user's Scheduling Agents project, whose core principle is that a model only proposes.

## Decision
A deterministic rule pipeline (intent parsing, scoping, proposal with before/after) decides the edit. Model output passes `normalizeArgs` then `agent.resolveEditIntent`; wording and #mentions win. Only the user's Accept applies a proposal, through the same path as Data tab Apply.

## Consequences
The rule parser works with no model (benchmark `evalset.js`, 37 cases). Start constraints become lag on incoming links in the day-grid engine; durations round to integer working days.
