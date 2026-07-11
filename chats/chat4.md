# Chat

_Started 2026-07-10 22:14 UTC_

---

## User

please add options to tweak the options of searching optimization (how many, etc)
So can be simple by default but can be edited as well

## Assistant

_[tool: read_file]_

_[tool: grep]_

_[tool: list_files]_

_[tool: read_file]_

_[tool: grep]_

_[tool: grep]_

_[tool: read_file]_

Adding search-tweak props (effort preset + exact overrides) and wiring them into `runOptimize`:

_[tool: dc_set_props]_

_[tool: dc_js_str_replace]_

_[tool: ready_for_verification]_

Search tweaks added to the Tweaks panel under "Optimizer search":

- **searchEffort** — quick / standard / deep preset (0.25× / 1× / 4× the auto budget)
- **saIterations** — exact iteration count, overrides the preset (blank = auto)
- **saSamples** — sampling constructions before annealing (blank = auto 2000)
- **seed** — unchanged

Defaults keep current behavior; changes apply on the next Optimize run.

