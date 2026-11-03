# test:engine-options-clash red on main (2026-11-02)

Status: resolved 2026-11-03. The owner accepted today's offshore plan; the `fixture:offshore` row was re-recorded (4 x `504a82c5` -> `bc0866a3`, makespan 42 unchanged) by recomputing every baseline key from the repo copies (`corpus({ keys })`), with no other row changed. `test:engine-options-clash` 329 pass, 0 fail.

## What failed

`node scripts/test-engine-options-clash.mjs` (from `app/`) on 5f09e49:

    FAIL corpus size 7 = baseline 98
    FAIL OFF: 84 levelled results identical to the frozen baseline (12 differ)

It fails the same way with `AIRL_P6_DIR=/tmp/synth-...` (the CI setup). The suite does not read `AIRL_P6_DIR`.

## Cause 1: corpus size (harness bug, fixed)

`docs/references/airl-engine-baseline.json` was captured on the owner's machine: 7 fixtures plus a seeded sample from the PSPLIB folder (`AIRL_PSPLIB_DIR`, default a Windows path): j30 30, j60 30, j120 31. Off that machine `corpus()` returned only the 7 fixtures. The size check then failed, even though the file header says "without it only the fixtures are checked".

The same `.sm` files ship in the repo: `app/public/uploads/j30.sm`, `j60.sm`, `j1201_j12050` and `j12051-j1260`. All 91 baseline keys are there. The seeded sample does not reproduce from these folders for j60 and j120, because the file lists differ. The test therefore no longer re-samples. It now does this:

- `corpus({ keys })` loads exactly the baseline's keys. It reads from `AIRL_PSPLIB_DIR` when that folder exists, otherwise from `public/uploads`.
- The test checks that the corpus keys equal the baseline keys, so a missing instance fails by name.

Result: 1,176 results compared (98 instances x 4 rules x 3 off variants), up from 84. These now run in CI too. Nothing is skipped. `capture-airl-baseline.mjs` is unchanged, because `corpus()` without `keys` behaves as before.

## Cause 2: the 12 differences (engine or fixture drift, cause not recoverable)

All 12 are `fixture:offshore` (`app/scripts/fixture-offshore.mjs`): 4 rules x 3 off variants. Makespan is unchanged and only the start / finish hash differs:

| item | rule | baseline | now |
|---|---|---|---|
| fixture:offshore | LST, LFT, SLK, MTS | [42, "504a82c5"] | [42, "bc0866a3"] |

What the evidence shows:

- Plain `E.airl(project, E.makeOrder(project, rule))` gives `bc0866a3` too. So the option code (`engineOptions.js`) is not the cause: with options off it equals plain AIRL.
- The other 97 instances (91 PSPLIB + 6 fixtures, 1,164 results) are byte-identical to the baseline. AIRL levelling is unchanged on everything except this one fixture.
- 20,000 random priority lists through `E.airl` on today's offshore fixture give 1,633 distinct schedules, and none hashes to `504a82c5`. I also tried every single and pairwise duration change, HUC cap / req variants, link variants, SIMOPS enforced as a resource, and changes to `ext`, the calendar and milestones. None of them hashes to `504a82c5`. So the baseline plan cannot be produced by today's engine on today's fixture. Either the fixture or the engine changed after the capture.
- Today's plan: HLV does all three jackets (0-18) and then the topsides. PLTB-TOP 18-22, PLTD-TOP 22-26, PLTF-TOP 26-30, PLTF-HUC 32-42, M9 42. The generative suites that share this fixture (`test:generative` 155/155) are green on it.
- Bisect is impossible. The history was rewritten on 2026-10-18, and the whole tree arrives in one import commit, d4fa837 (2026-11-01). `git log --all` has only that commit for `engine.js`, `fixture-offshore.mjs` and the baseline.
- Last known green: the 2026-10 w2 handoff (`test:engine-options-clash` 323). First known red: the 2026-10 w3 handoff ("12 levelled results differ from the frozen baseline").

Verdict: this is not a regression I can show. 97 of 98 instances are identical, and the one difference keeps the makespan on a synthetic fixture that other suites accept. It is also not a documented intentional change. `engine.js` is not touched.

## CI on main does not reach this step

`.github/workflows/test.yml`, job `test`, runs its steps one after another with no `continue-on-error`. `npm run test:pl5-worker` (line 256) fails deterministically earlier in the job:

    actual: [ 'agent/fuseDcma.js imports ../engine/engineApi.js' ], expected: []

So `test:engine-options-clash` (line 501) never runs there. That is a separate failure.

## Owner decision

If the offshore plan of today is accepted, recapture the baseline on the machine that has the PSPLIB folder. The capture re-samples, so without the folder it would write 7 items. From `app/`:

    node scripts/capture-airl-baseline.mjs
    git diff --stat docs/references/airl-engine-baseline.json
    node scripts/test-engine-options-clash.mjs

The diff must touch only the `fixture:offshore` row (4 x `504a82c5` -> `bc0866a3`). If anything else changes, do not commit.

## PSPLIB standard, online or offline (2026-11-03)

Owner asked: capture online or offline with the same standard, either side may improve it, always in sync.

- The standard is `docs/references/psplib-manifest.json`. It holds the 91 PSPLIB instances of the baseline, in baseline order, each with the sha256 of its text (CRLF read as LF) and its file id in the owner's shared Drive folder.
- `engine-options-corpus.mjs` `readSm(key)` reads the first source that has the file:
  1. `AIRL_PSPLIB_DIR` (offline). It accepts `<set> xer.tgz`, `<set>.sm` or the Drive / repo layout `j30.sm`, `j60.sm`, `j1201_j12050`, `j12051-j1260`.
  2. `app/.psplib-cache` (online, gitignored).
  3. `public/uploads`.

  A text whose hash differs throws with the key and the path. Nothing falls through to another source.
- `capture-airl-baseline.mjs` captures the manifest's instances by default, so it no longer re-samples. `--resample` draws a new seeded sample from `AIRL_PSPLIB_DIR` and records it in the manifest. Drive ids for any new instances are then added by hand.
- `npm run psplib:sync` (from `app/`) has these modes:
  - no flag: checks the offline sources;
  - `--online`: also downloads each Drive file and checks it;
  - `--pull`: downloads from Drive into the cache;
  - `--adopt local|drive|repo`: the standard takes that side's hashes. Then copy the corrected files to the other sides, recapture, and commit the manifest and the baseline together.

  Drive is read-only from scripts; uploads are done by hand.
- `test:engine-options-clash` checks that the manifest equals the baseline PSPLIB keys, in order, and that each instance has a hash and a Drive id. The corpus read hash-checks every text.
- Verified 2026-11-03:
  - all 91 Drive files equal the repo copies byte for byte;
  - capture from the repo copy, from the Drive cache and from a local folder in the Drive layout writes a baseline byte-identical to the committed one;
  - a changed local file fails both capture and sync by name;
  - `--adopt local` moves exactly that hash.
