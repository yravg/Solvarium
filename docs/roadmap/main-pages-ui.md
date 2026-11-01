# Main pages UI: the B1 library on page content (roadmap)

Handoff (live state): [docs/handoff/main-pages-ui.md](../handoff/main-pages-ui.md). Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k (page "Main pages").

## Goal
The craft revamp changed the chrome (title row, ribbon, panels, windows, tokens). Page content kept its old layouts: `app/vendor/yravg-ui/` was installed but is imported by no page. Every main page follows the Solvarium UI library, or is recorded as not needing it. Every feature, data-testid, command id and shortcut stays.

## Gap (measured 2026-11-01, 1600 x 900, 18 tabs)
- No page imports the library; pages use their own classes on B1 tokens.
- Text in content areas uses up to 10 font sizes on one page (agent, reports); native `<select>` everywhere, 18 on Risk.
- Boxes inside boxes on Dashboard and Risk; the same action appears on the ribbon and again on the page.

## Steps (acceptance)
1. Triage: each page gets a rubric score with evidence, a Jev second opinion, and a verdict: redesign, light pass or leave. Observable: one table in the handoff.
2. Mockups first: one artboard per page that needs work on the canvas, using library components. Observable: owner reviews on the canvas.
3. Shared pieces: port the library items the approved mockups use into `app/src/design/ui/` (select, table, tabs, KPI tile, empty state), no second copy of a pattern. Observable: `test:design-tokens` and a new guard on native selects.
4. Pages, one commit per page, highest score first, each with its UI suite green and `test:surface` showing no lost control.
5. Release: full gate, walk at 1024 x 640 to 2560 x 1440, What's new, deploy after owner confirmation.

## Order
Project window and Projects, Dashboard, Risk, Data, then the rest by score.

## Open questions (owner)
- Approve the mockups, page by page, on the canvas.
- "Project window": read as both Projects home and the F2 Project Window. Both are mocked.
