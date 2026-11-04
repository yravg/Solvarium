# Roadmap: AUTO-DASH (generative and agentic dashboards)

Owner request 2026-11-04. Handoff: [../handoff/auto-dash.md](../handoff/auto-dash.md). Research: [../research/auto-dash-research.md](../research/auto-dash-research.md). Base: [dashboard.md](dashboard.md), [dashboard-format-styles.md](dashboard-format-styles.md).

## Goal

Skedy builds good dashboards on its own: 300 checked templates (no AI slop), auto dashboard for any project, more chart forms, and recreate a dashboard from a screenshot, video or link, as close to the original as we can measure.

## Owner decisions (2026-11-04)

- Read the three Other Levels Drive folders; files stay in `.local/otherlevels/` (git-ignored).
- Screenshots and videos the owner gives may be sent to the model for recreate.
- 300 templates for now; quality over count; grounded in research (LinkedIn, YouTube, design literature).
- Generative and agentic: the model proposes, rules check, Skedy learns.

## Steps (each with observable acceptance)

0. Research: `docs/research/auto-dash-research.md` lists the Drive inventory, planner questions mapped to metrics and forms, anti-slop rules with sources.
1. PRD + canvas: `docs/requirements/auto-dash.prd.md` and a design canvas (generator, auto dashboard, recreate, new forms), Before / After on the real app.
2. Live data for the 6 sample-only forms (scatter, time-location, network, Gantt strip, durations, C42): each draws from the open project; tests show project numbers, not sample numbers.
3. New chart forms from research: each with a form test and a UI look test.
4. Template grammar + quality gate: question, metrics, form, layout, style; the gate rejects missing data, empty or duplicate tiles, overflow, wrong form for the data, unreadable colour. Test: 300 templates generated, every one passes the gate on the construction demo.
5. Generative layer: the model drafts new templates from the research questions; drafts pass through the same gate and `normalizeArgs`; nothing lands without the gate.
6. Stress run: every template on every P6 file in `AIRL_P6_DIR`; report stays local; failures become fixes or Skedy lessons. Test: run summary with pass rate per template, zero crashes.
7. Auto dashboard: Skedy reads the project profile and lessons, picks passing templates, shows reasons, proposes; nothing before Accept.
8. Recreate: input image, video frames or link snapshot; vision model extracts layout, forms, titles, style tokens; builds our board; pixel-and-structure match score shown. Test: recreate of our own boards scores high on a fixed set.

## Order

0, 1, 2, 3, 4, 5, 6, 7, 8.

## Open questions

- Login-protected links for recreate: owner supplies a screenshot instead (proposed).
