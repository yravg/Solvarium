# Case packs: industries and public research as add-ins (CASE)

Status: DRAFT spec, 2026-11-24. Slice 1 chosen by the owner: framework plus PSPLIB as pack #1. Nothing is built.
Builds on [extensions-community.prd.md](../plans/extensions-community.prd.md) (manifest 6.1, engine points 6.10, Solver challenge F178). Does not change them.
Related: [learning-models roadmap](../roadmap/learning-models.md) (step 2 failed its gate on 2026-11-24, so benchmark claims below are measured, not assumed).

## 1. Problem

The owner wants Solvarium to be provably state of the art on public scheduling benchmarks and usable on real cases (hospital, aircraft, vessel, logistics), and wants public research re-made as add-ins. Today a benchmark is a script (`bench-engines.mjs`) and an industry is a template. Neither carries its own reference result and proof, so "state of the art" cannot be claimed or re-checked by a third party.

## 2. Glossary (domain terms, kept apart from standards)

- **Case pack**: an add-in (an extension whose data lives in the `cases` asset kind) made of data, a reference result and a proof gate. Installing it adds a case to the Case board; uninstalling removes exactly it.
- **Reference result**: what the literature or a proof says: a proven optimum, a best-known bound, or a published makespan, each with source and date.
- **Proof gate**: a deterministic check, same seed and budget give the same number, that compares Solvarium's result with the reference result and a stated tolerance.
- **Claim ladder** (what the UI may say): `reproduces` (equals a published value) > `at best-known` > `within x %` > `no claim`. The UI never shows a higher rung than the gate proved.
- **Value objective**: an `objective` extension that scores a plan by project value, not only finish date. "OPVF" is local shorthand for the idea in Aguado Quintero's article "One Project, One Value Function" (LinkedIn, 6 May 2026), which calls it Value-Based Planning. The article's images give five formulas (5a) and a solar illustration, but no algorithm, dataset or OPVF acronym or standard. Our NPV, scenario and MCDA parts are adaptations of ours, not article formulas; SDPM (Liberzon) is related work. See 5a.

## 3. Decisions

- D1 No new engine. A pack uses the existing points (`priority.rule`, `objective`, `duration.model`, `risk.model`, `import.format`). `engine.js` stays trusted and untouched.
- D2 A pack never edits a project. It runs on a copy and reports; any change goes through proposal and Accept as today.
- D3 Honest numbers: the proof gate prints the measured gap, win/loss and the sign-test p. A pack that fails its gate is shown as failed, never hidden. Evidence today (bench-engines, 1,500 evaluations): j30 +0.26 % over optimum, j60 +0.60 % over best-known, j120 +2.65 % over best-known. At 50,000 iterations (measured 2026-11-25): j60 +0.33 % and j120 +1.62 % over best-known, 10.87 % and 31.54 % over the CPM bound, against 10.48 % and 30.42 % for the best published row we could read, so Solvarium is not state of the art yet on either set. Detail and caveats: [rcpsp-state-of-the-art.md](../references/rcpsp-state-of-the-art.md).
- D4 Data licence: PSPLIB and DSLIB use in the commercial product confirmed by the owner (2026-11-24, no licence text found). Each pack records its data source and licence in the manifest; a pack without one cannot be listed.
- D5 Client data never enters a pack. Industry packs use synthetic or public data only.
- D6 Seeded and budgeted: a gate fixes seed and evaluation count, never wall-clock time.
- D7 Rust first (owner, 2026-11-24): every pack computation (gates, value objective, geometry processing) is a Rust crate in `engine-rs/`, run as WASM in the browser and native on the server, with a JS twin only as the fallback the repo already uses. A Rust result must equal its JS twin on the golden files (the RS-* method).

## 4. Pack format (decision: [ADR 0012](../decisions/0012-case-packs-are-extension-data.md))

The manifest validator is a closed schema (unknown top-level keys are rejected), so a pack is an ordinary extension with one new asset kind, `cases`: `"assets": { "cases": ["cases/psplib-rcpsp.json"] }`. Views are `windows`; rules are `engine` entries at the existing points. The case file is:

```json
{ "id": "psplib-rcpsp", "version": "0.1.0",
  "data":      { "files": ["j30.sm.zip"], "source": "PSPLIB, TUM", "licence": "owner-confirmed 2026-11-24" },
  "reference": { "kind": "optimum", "file": "j30opt.json", "date": "2026-11-24" },
  "gate":      { "metric": "meanGapPct", "tolerancePct": 0.5, "seed": 12, "evaluations": 1500 } }
```
The validator rejects a case file with no `reference`, no `gate.seed`, no data licence, or a gate that reads the clock. Related: [ADR 0013](../decisions/0013-pack-computation-rust-first.md) (Rust first; third-party `.wasm` stays `priority.rule` only), [ADR 0014](../decisions/0014-claim-ladder-honest-numbers.md) (claim ladder).

## 5. Tickets (vertical slices, in order; each ends in something a person can see)

| Code | Slice | Observable acceptance |
|---|---|---|
| CASE-001 | Asset kind `cases` in `ASSET_KINDS` plus the case-file validator | a pack missing reference, seed or licence is refused with a visible message; a valid one installs and uninstalls cleanly |
| CASE-002 | Pack runner: runs a gate headless, returns `{ measured, reference, gap, p, rung }` | same seed twice gives the same row; the order replays through plain `airl()`; j301_1 stays 43 |
| CASE-003 | Case board (extends F178 Solver challenge): one row per pack with the claim-ladder rung | board shows j30, j60, j120 rows with the numbers in D3; no row shows a rung above its proof |
| CASE-004 | Pack #1 PSPLIB j30 / j60 / j120 as a pack (data pointer, reference, gate) | the board row equals `bench/engines-summary.json` for the same seed |
| CASE-005 | Export a proof certificate (JSON + readable page): data hash, seed, evaluations, reference source, rung | a third party reruns it and gets identical numbers |
| CASE-006 | Close the j120 gap: forward-backward improvement and larger budget, measured on the same gate | j120 mean gap falls versus 2.65 %, or the pack says it did not; no claim above the rung proven |

Later slices (not in this spec): pack #2 job-shop (public instances); industry packs (hospital operating-room, aircraft turnaround, vessel campaign, logistics) each with a synthetic case and a hand-computed check.

## 5a. Value objective (OPVF) tickets: second slice

Article formulas (visual transcription of the four article images, owner-supplied private bundle v0.2, 2026-11-25; the images are private study material and never enter this repo): `DRAG_i = ΔT_i` (days); `CI_i = P(activity i is critical)`, 0 <= CI_i <= 1; `pDRAG_i = CI_i x DRAG_i` (days); `V_d` = money impact per day; `ΔV_i = pDRAG_i x V_d`. The article's own solar illustration at V_d = 250,000 per day (currency not stated, so no "USD"): A has DRAG 10 d, CI 0.70, pDRAG 7 d, ΔV 1,750,000; B has DRAG 5 d, CI 0.20, pDRAG 1 d, ΔV 250,000. These are the author's illustrative numbers, not measured results. This session read the transcription, not the images themselves.

Reading rule (from the bundle's audit): `CI x DRAG x V_d` is an article-defined screening exposure, not proven equal to expected delay, recoverable savings or incremental NPV. If DRAG already is an unconditional expected impact, multiplying by CI weights the probability twice. Exposures of different activities overlap and are never summed as savings or added to an NPV that already holds the same time effect. CI is not the probability that an intervention succeeds.

Sources (research package supplied by the owner from Grokbot, checked 2026-11-24; its arithmetic re-derived here and equal): S1 Aguado Quintero, LinkedIn 2026 (the formulas above, in images); S2 Devaux, "The Drag Efficient", Defense AT&L 2012 (drag); S3 Liberzon et al., PMI 2008 (SDPM, success probability; cite, do not reproduce); S5 HM Treasury Green Book 2026 (principles only, not commercial rates); S6 UK Analysis Function MCDA guide 2024 (optional). The package's own build prompt for a separate `opvf` plugin in yra-skills is NOT approved and not part of this spec.

Rules the value objective follows: dated cash-flow ledger, explicit rate and day-count, `NPV = sum(CF_k / (1+r)^((date_k - valuation_date)/Y))`; recompute schedule and economics per scenario before weighting (never value the average schedule); joint success = all targets in the same scenario, not a product of marginals; never add a delay charge on top of an NPV that already shifts the receipts; drag is a diagnostic from network recomputation, never summed as total savings; no invented rates, weights or capacities (a gap list instead); a resource conflict excludes an alternative.

| Code | Slice | Observable acceptance |
|---|---|---|
| CASE-201 | Rust crate `solvarium-value`: ledger NPV, scenario expectation, joint target probability, with refusal rules | fixture NPV: 1,000,000 USD at year 1 vs 1.5, r = 0.10 gives 909090.9090909091 and 866784.1720414474, gap 42306.73704946169; rejects r <= -1, mixed currency, missing convention, probabilities not summing to 1 |
| CASE-202 | Toy-network fixture A5 -> (B8 // C10) -> D2: drag by recomputation | T = 17; drag A5 / B0 / C2 / D2 |
| CASE-203 | Delay model V = 300 - 12T - K (kUSD) with four crash alternatives | base T17 V96; C-only T15 V105 (+9); B-only T17 V87 (-9); both T14 V111 (+15) |
| CASE-204 | Two-state risk (p 0.7 / 0.3, C 10 / 14) | E[V] base 81.6, C-only 94.2, B-only 72.6, both 96.6; P(T <= 16) = 0, 0.7, 0, 0.7; no alternative reaches a required 0.8 |
| CASE-205 | `objective` extension "value" for the Case board and generative strategies (Pareto of value vs finish) | the board shows value, finish and the unmet-target flag; the order still replays through plain `airl()` |
| CASE-206 | Invariance tests: zero rate = cash sum; scaling money scales value not schedule; input order irrelevant; internal transfers cancel only inside a declared boundary | all pass in Rust and equal the JS twin |
| CASE-207 | Article formulas in `solvarium-value`: `pDRAG = CI x DRAG`, `ΔV = pDRAG x V_d`, always labelled "screening exposure" | the article's solar example gives pDRAG 7 d / 1,750,000 for A and 1 d / 250,000 for B; CI outside 0..1, negative or non-finite DRAG or V_d, missing currency or day unit are refused |
| CASE-208 | Expectation-versus-proxy counterexample, synthetic, on the toy network (C = 10 normal, 14 delayed, p 0.7 / 0.3) | C has CI 1; drag 2 d normal and 6 d delayed, so E[drag] = 3.2 d versus the baseline-DRAG proxy 1 x 2 = 2 d; at 12 kUSD/day that is 38.4 versus 24 kUSD; the tool shows both and says they differ |
| CASE-209 | Overlap guard: summing activity exposures is refused unless independence is declared with a reason; the sum is labelled "not savings" | summing A and B without the declaration is an error with a visible message |

Honest limit: these fixtures are synthetic teaching cases, so they prove the arithmetic, not that value-based planning improves real projects. A real-case claim needs a pack with a reference result (section 4) and the claim ladder.

## 6. Open questions

- OPVF: specified enough to build (5a). Open: whether a real case (not synthetic) should drive the first value pack, and whether SDPM success-probability trends join CASE-205. The separate OPVF plugin in yra-skills is being built by Cursor (owner, 2026-11-25); this repo does not build it.
- Which published algorithms to list as the "state of the art" table for j30 / j60 / j120, and from which papers (needs a cited survey; not from memory).
- Where case data lives: the repo already tracks j30 / j60 .sm under `app/public/uploads`; j120 is partial there.
- Pass bars (tolerancePct) are first guesses; set after the first run.

## 6a. Incoming scope: visualization add-ins (owner, 2026-11-24; not in slice 1)

A case pack may also ship a view, so a case can be seen as well as scored: a 3D map (site, vessel, aircraft, hospital floor), a network or Gantt variant, a value or risk chart.
- Fits the manifest as is: a `windows` entry (sandboxed frame, placed in a ribbon group or the Case board) reads the project through scopes such as `schedule:read`; it never writes. Existing 3D work to reuse before building any: [ifc-bim-3d.prd.md](ifc-bim-3d.prd.md) (BIM / IFC).
- Same rules as any pack: synthetic or public data only (D5), seeded and deterministic where it computes, accessible (keyboard, labels), and a visual claim never shows a result the gate did not prove.
- Formats (owner, 2026-11-24): IFC (BIM), GIS, glTF (3D), and 2D maritime-style maps like HiFleet. Parsing, geometry and any heavy computation run in Rust (D7); the browser only draws. Each format is an `import.format` plus a view, one ticket each (CASE-1xx), IFC first because it exists already.
- Reference (owner, 2026-11-25): github.com/bilawalsidhu/gods-eye-view, an MIT-licensed browser 3D globe of live public feeds (CesiumJS, Vite, Vue 3); renders behind real time with interpolation and dead reckoning, aircraft and ships by true heading. Unverified, from a model summary of its README: some of its data terms are restrictive (Cesium ion personal non-commercial, Google 3D tiles metered, some feeds non-commercial), so borrow patterns and read each source's licence before using any data. Open data to check first: OpenStreetMap, Natural Earth, Esri open data (owner mentioned ArcGIS open data).
- Open: the 3D / map drawing library (it must take Rust-produced buffers), licence and source of HiFleet-style vessel data (AIS data is not free to redistribute; use synthetic or licensed data only, D5), and whether the Case board shows a thumbnail per pack.

## 6b. Open-source and open-data restrictions (checked 2026-11-24 from official or primary pages; recheck before shipping, not legal advice)

| Item | Licence | What is restricted |
|---|---|---|
| OpenStreetMap data | ODbL | Commercial use allowed. Attribution when a produced work (a map) is used publicly. Share-alike applies to a derivative or collective database: keep OSM as a separate layer, never merged into a pack database shipped under other terms. Incompatible with CC BY-SA / BY-NC / BY-ND data. |
| Natural Earth | public domain | Nothing; credit "Made with Natural Earth" is suggested, not required. |
| Esri open data | per dataset | Each publisher sets its own licence: read the licence field of every dataset; nothing is assumed. (Not verified.) |
| CesiumJS | Apache-2.0 | Free for commercial use. Cesium ion assets (default terrain, imagery) need an ion account; the free Community tier is non-commercial or exploratory only. Bing assets from ion may not be combined with non-Bing imagery, including Google 3D Tiles. |
| Google Photorealistic 3D Tiles | Google terms | No caching, extraction or offline use. Google logo and data attribution must be shown. Different terms for EEA billing addresses. So: online display only, never inside a pack file. |
| MapLibre GL JS | BSD-3-Clause | Fine. Do not copy code from Mapbox GL JS v2 or later (non-open licence). Whether v2 needs a token: not verified. |
| web-ifc (IFC) | MPL-2.0 | Commercial use allowed. Weak copyleft: changes to its own files must be shared. Keep our code in separate files. |
| OR-Tools (CP-SAT), HiGHS | Apache-2.0, MIT | Commercial use allowed. |
| Timefold Solver | Community Apache-2.0, Enterprise proprietary | Multithreaded solving and nearby selection are Enterprise only, with a licence key from Enterprise 2.0. |
| PSPLIB instances | no terms page found | Owner confirmed commercial use (2026-11-24). Cite Kolisch and Sprecher, EJOR 96(1) 205-216, 1997. |
| AIS vessel feeds | per provider | AISStream terms not found. Comparable services restrict commercial use (Global Fishing Watch: not for commercial advantage; VesselFinder free access: no resale or redistribution). Synthetic or licensed data only (D5). |

Not checked: Gurobi and CPLEX (proprietary, licence per seat or server), three.js, deck.gl, glTF loaders, Mapbox GL JS v2 token terms.

## 7. Non-goals

A neural scheduler; changing `engine.js`; auto-applying learned changes; client data; claiming state of the art before a gate proves it.
