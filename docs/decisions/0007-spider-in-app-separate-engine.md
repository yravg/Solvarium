# 0007 Spider engine runs beside AIRL, per-version calculation profile

- Status: accepted (Spider parity programme, Oct 2026)
- Source: docs/architecture/spider-engine.md; docs/handoff/2026-10-w1.md

## Decision
The Spider minute CPM, float set and RSC live in `analysis/parity/` and read `networkFromSpider`; the day-grid engine, AIRL and the agent are untouched. The screen's numbers come from the calculation profile `day` | `spider` | `p6`, a record carried by every version (default `spider` for a project with a Spider source, `p6` for an XER). Day-grid edits pass `spiderSyncEdit`; an uncovered edit marks the Spider view stale.

## Consequences
Every export and report carries the calculation stamp. Spider semantics that cannot be proven without the owner's real exports are marked ASSUMED in file headers and handoff sections.
