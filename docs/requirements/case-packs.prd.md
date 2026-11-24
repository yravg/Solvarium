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
- **Value objective**: an `objective` extension that scores a plan by project value, not only finish date. OPVF and SDPM live here. Not specified yet (OPVF article was not readable, see 6).

## 3. Decisions

- D1 No new engine. A pack uses the existing points (`priority.rule`, `objective`, `duration.model`, `risk.model`, `import.format`). `engine.js` stays trusted and untouched.
- D2 A pack never edits a project. It runs on a copy and reports; any change goes through proposal and Accept as today.
- D3 Honest numbers: the proof gate prints the measured gap, win/loss and the sign-test p. A pack that fails its gate is shown as failed, never hidden. Evidence today (bench-engines, 1,500 evaluations): j30 +0.26 % over optimum, j60 +0.60 % over best-known, j120 +2.65 % over best-known.
- D4 Data licence: PSPLIB and DSLIB use in the commercial product confirmed by the owner (2026-11-24, no licence text found). Each pack records its data source and licence in the manifest; a pack without one cannot be listed.
- D5 Client data never enters a pack. Industry packs use synthetic or public data only.
- D6 Seeded and budgeted: a gate fixes seed and evaluation count, never wall-clock time.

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

Later slices (not in this spec): pack #2 job-shop (public instances); industry packs (hospital operating-room, aircraft turnaround, vessel campaign, logistics) each with a synthetic case and a hand-computed check; value objective (OPVF / SDPM).

## 6. Open questions

- OPVF and SDPM definitions: the LinkedIn article returned 403 and the repo has only Spider's SDPM risk branches. Owner to paste the article text or give a reference; the value objective is not specified until then.
- Which published algorithms to list as the "state of the art" table for j30 / j60 / j120, and from which papers (needs a cited survey; not from memory).
- Where case data lives: the repo already tracks j30 / j60 .sm under `app/public/uploads`; j120 is partial there.
- Pass bars (tolerancePct) are first guesses; set after the first run.

## 6a. Incoming scope: visualization add-ins (owner, 2026-11-24; not in slice 1)

A case pack may also ship a view, so a case can be seen as well as scored: a 3D map (site, vessel, aircraft, hospital floor), a network or Gantt variant, a value or risk chart.
- Fits the manifest as is: a `windows` entry (sandboxed frame, placed in a ribbon group or the Case board) reads the project through scopes such as `schedule:read`; it never writes. Existing 3D work to reuse before building any: [ifc-bim-3d.prd.md](ifc-bim-3d.prd.md) (BIM / IFC).
- Same rules as any pack: synthetic or public data only (D5), seeded and deterministic where it computes, accessible (keyboard, labels), and a visual claim never shows a result the gate did not prove.
- Open: which 3D map engine and data format (IFC only, or also GIS / glTF), and whether the Case board shows a thumbnail per pack. Decide when this slice is picked up; it needs its own tickets (CASE-1xx).

## 7. Non-goals

A neural scheduler; changing `engine.js`; auto-applying learned changes; client data; claiming state of the art before a gate proves it.
