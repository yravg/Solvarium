# 0002 Grouped ribbon is the default navigation

- Status: accepted (owner decision D11, 2026-10-03; confirmed 2026-10-05 as U10)
- Source: docs/plans/decisions-2026-10-03.md "D11"; docs/plans/decisions-2026-10-05-review.md

## Context
Three header navigation options were mocked.

## Decision
Option A, the grouped ribbon (`header.nav` = `groups`), is the default. The flat tab row stays as `header.nav` = `tabs`.

## Consequences
Header work targets the ribbon first; the tab row is a supported switch. A Navigation ribbon | tree switch exists since wave 7 (STATE.md).
