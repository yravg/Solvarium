# Case packs: industries and public research as add-ins (CASE)

Status: DRAFT spec, 2026-11-24. Slice 1 chosen by the owner: framework plus PSPLIB as pack #1. Nothing is built.
Builds on [extensions-community.prd.md](../plans/extensions-community.prd.md) (manifest 6.1, engine points 6.10, Solver challenge F178). Does not change them.
Related: [learning-models roadmap](../roadmap/learning-models.md) (step 2 failed its gate on 2026-11-24, so benchmark claims below are measured, not assumed).

## 1. Problem

The owner wants Solvarium to be provably state of the art on public scheduling benchmarks and usable on real cases (hospital, aircraft, vessel, logistics), and wants public research re-made as add-ins. Today a benchmark is a script (`bench-engines.mjs`) and an industry is a template. Neither carries its own reference result and proof, so "state of the art" cannot be claimed or re-checked by a third party.

## 2. Glossary (domain terms, kept apart from standards)

- **Case pack**: an add-in (extension kind `case.pack`) made of data, a reference result and a proof gate. Installing it adds a case to the Case board; uninstalling removes exactly it.
- **Reference result**: what the literature or a proof says: a proven optimum, a best-known bound, or a published makespan, each with source and date.
- **Proof gate**: a deterministic check, same seed and budget give the same number, that compares Solvarium's result with the reference result and a stated tolerance.
- **Claim ladder** (what the UI may say): `reproduces` (equals a published value) > `at best-known` > `within x %` > `no claim`. The UI never shows a higher rung than the gate proved.
- **Value objective**: an `objective` extension that scores a plan by project value, not only finish date. "OPVF" is local shorthand for the idea in Aguado Quintero's article "One Project, One Value Function" (LinkedIn, 6 May 2026), which calls it Value-Based Planning. The article has no formula, algorithm or dataset and defines no OPVF acronym or standard; the maths in 5a is our own, built on NPV, drag (Devaux) and scenario expectation, with SDPM (Liberzon) as related work. See 5a.

## 3. Decisions

- D1 No new engine. A pack uses the existing points (`priority.rule`, `objective`, `duration.model`, `risk.model`, `import.format`). `engine.js` stays trusted and untouched.
- D2 A pack never edits a project. It runs on a copy and reports; any change goes through proposal and Accept as today.
- D3 Honest numbers: the proof gate prints the measured gap, win/loss and the sign-test p. A pack that fails its gate is shown as failed, never hidden. Evidence today (bench-engines, 1,500 evaluations): j30 +0.26 % over optimum, j60 +0.60 % over best-known, j120 +2.65 % over best-known.
- D4 Data licence: PSPLIB and DSLIB use in the commercial product confirmed by the owner (2026-11-24, no licence text found). Each pack records its data source and licence in the manifest; a pack without one cannot be listed.
- D5 Client data never enters a pack. Industry packs use synthetic or public data only.
- D6 Seeded and budgeted: a gate fixes seed and evaluation count, never wall-clock time.
- D7 Rust first (owner, 2026-11-24): every pack computation (gates, value objective, geometry processing) is a Rust crate in `engine-rs/`, run as WASM in the browser and native on the server, with a JS twin only as the fallback the repo already uses. A Rust result must equal its JS twin on the golden files (the RS-* method).

## 4. Pack manifest (extends 6.1; additions only)

```json
{ "kind": "case.pack", "id": "psplib-rcpsp", "version": "0.1.0",
  "data":      { "files": ["j30.sm.zip"], "source": "PSPLIB, TUM", "licence": "owner-confirmed 2026-11-24" },
  "reference": { "kind": "optimum", "file": "j30opt.json", "date": "2026-11-24" },
  "gate":      { "metric": "meanGapPct", "tolerancePct": 0.5, "seed": 12, "evaluations": 1500 } }
```
The validator rejects a pack with no `reference`, no `gate.seed`, or a gate that reads the clock.

## 5. Tickets (vertical slices, in order; each ends in something a person can see)

| Code | Slice | Observable acceptance |
|---|---|---|
| CASE-001 | Manifest kind `case.pack` plus validator rules | a pack missing reference, seed or licence is refused with a visible message; a valid one installs and uninstalls cleanly |
| CASE-002 | Pack runner: runs a gate headless, returns `{ measured, reference, gap, p, rung }` | same seed twice gives the same row; the order replays through plain `airl()`; j301_1 stays 43 |
| CASE-003 | Case board (extends F178 Solver challenge): one row per pack with the claim-ladder rung | board shows j30, j60, j120 rows with the numbers in D3; no row shows a rung above its proof |
| CASE-004 | Pack #1 PSPLIB j30 / j60 / j120 as a pack (data pointer, reference, gate) | the board row equals `bench/engines-summary.json` for the same seed |
| CASE-005 | Export a proof certificate (JSON + readable page): data hash, seed, evaluations, reference source, rung | a third party reruns it and gets identical numbers |
| CASE-006 | Close the j120 gap: forward-backward improvement and larger budget, measured on the same gate | j120 mean gap falls versus 2.65 %, or the pack says it did not; no claim above the rung proven |

Later slices (not in this spec): pack #2 job-shop (public instances); industry packs (hospital operating-room, aircraft turnaround, vessel campaign, logistics) each with a synthetic case and a hand-computed check.

## 5a. Value objective (OPVF) tickets: second slice

Sources (research package supplied by the owner from Grokbot, checked 2026-11-24; its arithmetic re-derived here and equal): S1 Aguado Quintero, LinkedIn 2026 (concept only); S2 Devaux, "The Drag Efficient", Defense AT&L 2012 (drag); S3 Liberzon et al., PMI 2008 (SDPM, success probability; cite, do not reproduce); S5 HM Treasury Green Book 2026 (principles only, not commercial rates); S6 UK Analysis Function MCDA guide 2024 (optional). The package's own build prompt for a separate `opvf` plugin in yra-skills is NOT approved and not part of this spec.

Rules the value objective follows: dated cash-flow ledger, explicit rate and day-count, `NPV = sum(CF_k / (1+r)^((date_k - valuation_date)/Y))`; recompute schedule and economics per scenario before weighting (never value the average schedule); joint success = all targets in the same scenario, not a product of marginals; never add a delay charge on top of an NPV that already shifts the receipts; drag is a diagnostic from network recomputation, never summed as total savings; no invented rates, weights or capacities (a gap list instead); a resource conflict excludes an alternative.

| Code | Slice | Observable acceptance |
|---|---|---|
| CASE-201 | Rust crate `solvarium-value`: ledger NPV, scenario expectation, joint target probability, with refusal rules | fixture NPV: 1,000,000 USD at year 1 vs 1.5, r = 0.10 gives 909090.9090909091 and 866784.1720414474, gap 42306.73704946169; rejects r <= -1, mixed currency, missing convention, probabilities not summing to 1 |
| CASE-202 | Toy-network fixture A5 -> (B8 // C10) -> D2: drag by recomputation | T = 17; drag A5 / B0 / C2 / D2 |
| CASE-203 | Delay model V = 300 - 12T - K (kUSD) with four crash alternatives | base T17 V96; C-only T15 V105 (+9); B-only T17 V87 (-9); both T14 V111 (+15) |
| CASE-204 | Two-state risk (p 0.7 / 0.3, C 10 / 14) | E[V] base 81.6, C-only 94.2, B-only 72.6, both 96.6; P(T <= 16) = 0, 0.7, 0, 0.7; no alternative reaches a required 0.8 |
| CASE-205 | `objective` extension "value" for the Case board and generative strategies (Pareto of value vs finish) | the board shows value, finish and the unmet-target flag; the order still replays through plain `airl()` |
| CASE-206 | Invariance tests: zero rate = cash sum; scaling money scales value not schedule; input order irrelevant; internal transfers cancel only inside a declared boundary | all pass in Rust and equal the JS twin |

Honest limit: these fixtures are synthetic teaching cases, so they prove the arithmetic, not that value-based planning improves real projects. A real-case claim needs a pack with a reference result (section 4) and the claim ladder.

## 6. Open questions

- OPVF: resolved enough to build (5a). The article itself was never read by this session (403); its content is known only through the Grokbot summary, so quote nothing from it. Owner decides whether a real case (not synthetic) should drive the first value pack, and whether SDPM success-probability trends join CASE-205.
- Which published algorithms to list as the "state of the art" table for j30 / j60 / j120, and from which papers (needs a cited survey; not from memory).
- Where case data lives: the repo already tracks j30 / j60 .sm under `app/public/uploads`; j120 is partial there.
- Pass bars (tolerancePct) are first guesses; set after the first run.

## 6a. Incoming scope: visualization add-ins (owner, 2026-11-24; not in slice 1)

A case pack may also ship a view, so a case can be seen as well as scored: a 3D map (site, vessel, aircraft, hospital floor), a network or Gantt variant, a value or risk chart.
- Fits the manifest as is: a `windows` entry (sandboxed frame, placed in a ribbon group or the Case board) reads the project through scopes such as `schedule:read`; it never writes. Existing 3D work to reuse before building any: [ifc-bim-3d.prd.md](ifc-bim-3d.prd.md) (BIM / IFC).
- Same rules as any pack: synthetic or public data only (D5), seeded and deterministic where it computes, accessible (keyboard, labels), and a visual claim never shows a result the gate did not prove.
- Formats (owner, 2026-11-24): IFC (BIM), GIS, glTF (3D), and 2D maritime-style maps like HiFleet. Parsing, geometry and any heavy computation run in Rust (D7); the browser only draws. Each format is an `import.format` plus a view, one ticket each (CASE-1xx), IFC first because it exists already.
- Open: the 3D / map drawing library (it must take Rust-produced buffers), licence and source of HiFleet-style vessel data (AIS data is not free to redistribute; use synthetic or licensed data only, D5), and whether the Case board shows a thumbnail per pack.

## 7. Non-goals

A neural scheduler; changing `engine.js`; auto-applying learned changes; client data; claiming state of the art before a gate proves it.
