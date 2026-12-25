# Planner review v1 | Reproducible schedule reports and presentations

Use `planner-review/1` for schedule comparisons. Treat a style as a mapping of meaning, not a new drawing. The same data, renderer version, order and theme must produce identical HTML. PDF rasterisation and font fallback depend on the browser. Use Node 24. No server or external package is needed for this example.

## Run from the repository or extracted kit root

    node app/scripts/review-design.mjs docs/design/planner-review/example.json output

Open `output/slides.html` (arrows, speaker notes, print) and `output/schedule.html` (expand full names or print A3 landscape, 100%, no browser headers). `output/design-tokens.json` is a machine-readable snapshot. Change a copy of the example, never the source data. Outputs overwrite the named directory's three files, so use a fresh directory for each revision.

## Agent instruction

> Build a planner-review/1 comparison. Use the installed renderer, not a screenshot, a recreated chart or generated dates. Read the input contract below. Stop and list missing or conflicting evidence before drawing. Select the appropriate theme. Keep row IDs, order, dates and scope as supplied. Render into a new directory, check every page at print size, and return the slide deck, complete register, tokens and an exception list. Say which rows are excluded from a slide. Never call a modelled finish an approval. Do not publish source files or internal notes.

## Data contract

- UTF-8 JSON: `version`, `title`, `source` (revision, basis and status), `template` and `rows`. Each row requires a unique `id`, `name`, `start`, `end` and optional `old: {start,end}`. ISO dates YYYY-MM-DD, inclusive. Omit `old` only for genuinely new scope, not missing evidence. Resolve duplicate IDs, removed scope or unknown references with the planner before rendering. This is not a scheduling solver.
- Date delta is case end minus reference end in calendar days. Positive = later, negative = earlier. A zero finish shift does not imply an unchanged start. Same-day bars have a minimum visible width; use the dates for exact durations. No earned value, progress or causation is inferred. The report contains the supplied current activities, not deleted baseline-only activities.
- Use Original for continuity, Classic for formal review, Modern for workshops, Minimal for low-ink printing and Midnight for projection. Change `template` only: `original`, `classic`, `modern`, `minimal`, `midnight`.

## Drawing contract

`app/public/assets/reviewThemes.js` exports the source `design`: primitive type/space/font scales, semantic color roles by theme and component dimensions. `app/src/io/scenarioDelivery/plannerChart.js` owns the chart and A3 layout. Do not hand-edit generated JSON. Add a theme once in the source, localize picker labels, then run the contrast and example checks. Bump the layout version for incompatible changes and retain previous replay renderers.

- Start with the review question or decision in the title. One section, one title, one metric strip, one aligned table and calendar, one legend, one source and folio. Never fill spare space with invented rows, duplicate cards or decorative graphics.
- Slide: 1440 × 810, 48-unit gutters, up to 12 rows. First show earliest starts, then largest absolute finish shifts. Slide metrics cover the complete case; the visible count and time span describe the sample. A3: 1440 × 1018 design units, 24 rows maximum, page totals, source order, repeated headings, common time scale per case. A short final page remains short. Full labels and dates are in the expandable HTML table.
- Align ID, activity, start, finish and signed shift. Reference above case on the same inclusive axis. Do not use colour alone. Suppress tick labels before overlap, not activity rows. Alternate row fills except in Minimal. Maintain 4.5:1 text contrast against canvas and stripes. Never compress a large register into an unreadable slide.
- Quality gate: regenerate twice and compare files, inspect all styles, check the first and last row and dates, long and multilingual labels, one-day tasks, new scope, negative and positive shifts. Print with backgrounds on and check page count, clipping, collisions, title, source and legend. Do not share a file that fails. Repository tests: from `app`, `npm run test:scenario-delivery`, then `npm run build` and `node scripts/test-scenario-delivery-ui.mjs`.
