# solvarium-ui-egui: egui prototype of the Gantt (RS-UI.1)

A throwaway prototype to see how the Solvarium Gantt and a small dashboard look and feel in egui 0.37
(eframe, glow renderer). It does not compute anything: the Rust CPM is not ported yet, so it shows a schedule
the JS engine solved (`solveCPM` + an AIRL levelled plan, LST order).

```
cargo run -p solvarium-ui-egui --release        # from engine-rs/
node app/scripts/export-egui-sample.mjs          # refresh assets/*.json from the JS engine
cargo test -p solvarium-ui-egui                  # model test + kittest smoke (AccessKit, no GPU)
cargo test -p solvarium-ui-egui -- --ignored     # re-render screenshots/*.png with wgpu
```

**Windows GNU toolchain:** the `windows-*` crates link with `raw-dylib`, which needs binutils `dlltool` and `as` on
PATH. The rustup GNU toolchain ships `dlltool` without `as`, so it fails with `CreateProcess`. Fix used here: the
MSYS2 `mingw-w64-x86_64-binutils` package (plus its zlib / zstd / libiconv / gettext / winpthread DLLs) extracted to
`E:/tools/mingw-binutils`, and `PATH=/e/tools/mingw-binutils/mingw64/bin:$PATH` for every cargo call. The MSVC
toolchain does not need this.

## What is in it

| Module | Shows |
|---|---|
| `model.rs` | the JSON schedule, WBS rows, dates from the day grid (no date crate), max over-allocation, float bins |
| `gantt.rs` | activity table (WBS bands collapse, ID, name, duration, start, finish, float) and timeline on one canvas: day / week / month header, Ctrl+wheel and buttons zoom about the pointer, Fit, wheel / Shift+wheel / scrollbar drag, weekend bands from the calendar, critical vs normal bars, milestones as diamonds, float bars, WBS summary bars, FS / SS / FF / SF elbow links with arrows, data-date and finish lines, tooltip, selection across both halves, draggable splitter. Only visible rows and days are drawn. |
| `histogram.rs` | daily usage of one resource against capacity (over-capacity in red), on the Gantt's day axis: zoom and horizontal scroll stay aligned |
| `dashboard.rs` | KPI cards (finish, duration, critical, max over-allocation) and the float distribution in the React float-gradient colours |
| `theme.rs` | the React palette (`styles.css`, `TL_THEMES.airl`, `PALETTE_DEFAULT`) and a dark variant on the ink chrome; Segoe UI / Consolas when Windows has them |

Screenshots (kittest + wgpu, 1360 x 820): `screenshots/gantt-week-light.png`, `gantt-day-light.png`,
`gantt-month-dark.png`, `gantt-week-dark.png`, `histogram-levelled-dark.png`, `dashboard-light.png`,
`dashboard-dark.png`, `gantt-j30-light.png`.

## Assessment

**Easy.** Painting a Gantt is short: `Painter` rects, polygons and lines, and one canvas with its own scroll state
gives row sync between table and chart and day sync with the histogram for free, which in the DOM took sticky
columns and scroll listeners. Immediate mode means no state mirroring: the frame reads the schedule and draws it.
The crate is about 1,600 lines after rustfmt, model and theme included. Release build starts in well under a second, idles at about
140 MB working set, and j30 / construction redraw at the monitor rate.

**Hard or missing.** Everything a browser gives the React Gantt has to be written: virtualised table cells, text
clipping per column, scrollbars on a custom canvas, column resize, a timescale. Text measuring is through the font
system, not CSS. Typography is the weak spot: egui 0.37 has HarfRust shaping but one weight per font file, no
CSS-like font stack, no letter-spacing, no `font-variant-numeric`. The bundled default face (Ubuntu Light) has no
bold and no ▾ / − glyphs; kittest panicked on a missing glyph, which is how it was found. The prototype loads
Segoe UI, Segoe UI Semibold and Consolas from `C:/Windows/Fonts`; to match the React look everywhere the app would
have to bundle Space Grotesk and IBM Plex Mono (about 1 MB).

**Accessibility (AccessKit).** Better than the brief assumed. Standard widgets get AccessKit nodes (UI Automation on
Windows) automatically, and painted rows can declare one with `Response::widget_info` (rows here are `Role::Row`
with "A7 Piling — zone A", WBS bands `Role::TreeItem`). kittest's built-in check failed the build on two combo boxes
without a name until they were `labelled_by` their captions, so a11y is testable in CI. Still missing compared with
the DOM: no grid / table semantics (row, column, header relations), no live regions, bars and links on the canvas
are invisible to a screen reader unless each is given a node, keyboard focus order is manual for custom painting.

**IME / i18n.** IME composition reaches `TextEdit` (`Event::Ime`); this prototype has no text input, so it was not
exercised. No bidi: `epaint` lays text left to right only, so an RTL locale is not possible today, while the React app
already carries `dir` handling. Indonesian / English need only fonts and strings; egui has no message-format or plural
layer, so the i18n tables of the React app would need a crate such as `fluent`.

**Text rendering.** Crisp at 100 % with the system fonts; hinting is lighter than ClearType, so small mono text
(10-11 px) looks softer than the same text in Chrome. Thin default face makes the UI look washed out until replaced.

**Web (wasm).** Feasible in principle: eframe has a web runner (WebGL via glow, or WebGPU) and egui's own demo ships
that way. Not built here: the `wasm32-unknown-unknown` target is not installed on this machine. A wasm egui page
is one `<canvas>`: no text selection, browser find, translation, zoom reflow, autofill or Playwright DOM queries.
The screen-reader story on web is weaker than on desktop (eframe's `web_screen_reader` speaks, it does not expose a
tree).

**Look vs the React app.** Colours, row rhythm, WBS bands, critical red, data-date tag and the KPI tiles match after
the review pass. It still reads as a tool: square egui buttons, no shadows or hover transitions, mono header text
without tracking, no Space Grotesk. Close to the P6-style table; the PlanLab timeline theme (violet bars) is a
palette swap away and was not added.

**Versus Dioxus / Tauri.** Tauri keeps the React app as is (DOM, Playwright, CSS, a11y, i18n) and adds a native shell;
Rust engine via commands or wasm. Dioxus gives Rust components over a real DOM (webview or web) so Playwright,
a11y and CSS stay, at the cost of rewriting the UI. egui gives the fastest custom-canvas Gantt and a single native
binary, at the cost of rebuilding everything the browser does for text, layout and semantics.

**Brief's reasons to reject egui, checked against this prototype.**

| Claim | Verdict | Evidence |
|---|---|---|
| No DOM for Playwright | Confirmed, with a replacement | Playwright cannot drive it. `egui_kittest` drives the app through AccessKit (`get_by_label(..).click()`), renders PNGs with wgpu and checks a11y names; `tests/ui.rs` does that in under a second. Existing Playwright suites would all need rewriting. |
| Weak a11y | Partly refuted | AccessKit nodes and a CI check exist and work; custom-painted content needs manual nodes and there are no table semantics. |
| Weak IME / i18n | Confirmed for i18n | No bidi, no i18n layer, fonts must be shipped for coverage. IME exists but was not tested here. |
| Tool-like look | Partly refuted | With the app palette, system fonts and summary bars it is recognisably Solvarium (see screenshots); matching the brand fonts and polish needs bundled fonts and custom widget styling. |
