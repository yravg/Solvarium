# Handoff: write defects from the aside test of 13 Dec 2026

Updated: 2026-12-13. Branch `fix/aside-write-defects` (from origin/main f95780a18), committed locally only: not pushed, no pull request, not deployed (main auto-deploys to the live desk; the owner has not approved a PR).

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch fix/aside-write-defects (local commits; do NOT push, open a PR, merge or deploy without the owner).
Read first: docs/handoff/aside-write-defects.md (this file), then app/src/projects/appStore.js, app/src/state/projects.js (projOpen),
app/src/state/commit.js (level notice), app/src/workspace/quick/UnsavedBanner.jsx, app/scripts/test-aside-write-ui.mjs.
Source report (owner machine, not in git): ~/Documents/AsideReviews/solvarium-write-2026-12-13/report.md, shots/, fix-shots/.
Checks (from app/, Node 24): npm run test:aside-write ; npm run test:commit-edit ; npm run test:analysis-timecost ; npm run test:rules ;
  npm run typecheck ; npm run test:design-tokens ; npm run test:dead ; npm run build ;
  node --no-warnings scripts/test-aside-write-ui.mjs   (built app + API on a throwaway DB, signed in, 1440x900; 15 checks)
Next: the owner decides on a PR. Open items: see "Left open" below.
```

## Status

| Defect | State | Root cause | Fix | Proof |
|---|---|---|---|---|
| P1-a LD milestone / Setup cannot be saved | done (25733005f, widened in the P2-c commit) | `analysis/timecost/model.js` `records()` built its own browser-only Projects store. Signed in, the app's store is the organisation's storage, so that store had no session ("Save this project to the Projects library first") and no such version (`store.js` findCut: "Version not found"). `App.jsx` also built `_tcBase` without the open version. | The app hands its store in (`useRecordStore` / `projects/appStore.js`), `_tcBase` gets `store: { openId, openCutoffId }`. | test:analysis-timecost; browser: M1 saved, Exposure 36 d x 5,000 capped 100,000, LD rate kept after reload, Setup "Setup saved" |
| P1-b Data grid shows the previous project | done (b667650a3) | Data inputs are uncontrolled, keyed `editRev:datasetKey`; two library projects share both, so the inputs kept the old values (App.jsx `rev`). | `initDataset` counts loads (`_loadRev`), the key carries it. | browser: J30 5000//0, Riverside 8500/105/15000, back to J30 by `#p=`: 5000//0 (before: 8500/105/15000) |
| P1-c Rename / Save-as name lost | done (90a10c938) | The library row holds the name (Project properties and Save as write it), but `projOpen` took the name from the version's stored copy. | `projOpen` uses the row name; a library project's rename is a stored row change, not an unsaved schedule edit; an unchanged F23 record is not written. | test:aside-write; browser: rename (new version off) kept after reload, no unsaved edit, no leave prompt; Save as name kept |
| P2-b Levelled plan dropped silently | done | `state/commit.js` sets `leveled: null` on every edit; only a Spider RSC plan is levelled again. | The edit toast appends "levelled plan cleared, run Level now again". Chosen over auto re-level: re-levelling runs the AIRL search on every edit and changes dates nobody asked for. | test:commit-edit 33/33; browser: Level now 29 -> 0, edit: toast names it, overloads back |
| P2-c Forensic Compare only the open version | done | Same class as P1-a: `forensics/revisions.js`, `stores.js`, `eot.js`, `Compare.jsx`, `HalfStep.jsx`, `Tia.jsx`, `useRevisions.js`, `Exposure.jsx`, `Acceleration.jsx` each made a private store. | All read `appStore()`; Compare's first pair is `defaultPair` (Base = baseline version, else the one before the latest; Compare = latest). | test:aside-write; browser: Update 1-3 listed, Base Update 1 (baseline), Compare Update 3 (before: only Update 3) |
| P2-d Save state contradicts | done | Banner said "changes are lost on refresh" while autosave (on unload too) and recovery keep them; status said "Not saved yet" on a stored version. | Banner says "kept as an autosave until you save a version" while autosave works ("lost on refresh" only when off or failing); status "Saved as Update N" for a stored version; P1-c removed the false unsaved edit after a rename. `statusLine` moved to `workspace/logic/saveStatus.js`. | test:aside-write; browser: banner and status give the same count |
| P3 finish milestone start a day after finish (Data grid) | done | `App.jsx` `dateOfS` printed S raw; other grids use `actStartDay`. | `dateOfS` uses `actStartDay`. | browser: A30 20-Nov-24 / 20-Nov-24 (before 21-Nov / 20-Nov) |
| P3 export names start with "-" | done | stems built from the display name "▤ CODE" with `replace(/\W+/g, '-')`. | `util/fileStem.js`, used by the 11 analysis downloads. | test:aside-write |

No server or Rust code changed (all fixes are in the browser app), so cargo, clippy and the parity gate were not needed.

## Left open

- The contract milestone row itself (dates, activity, name; `project.ext.F189` via `ctx.save`) is a schedule edit: it is kept by autosave / live co-editing and stored with Save version, like every schedule edit. The LD rate, cap and references (Project setup) are stored at once. Owner call: should the milestone list be stored at once too?
- P3 not done: blank project start date vs data date; XER import using the code as the name; P6 export "no baseline dates" with a baseline set; the sticky XER popup over Setup Save; Dashboard milestone card 12-Sep vs finish KPI 11-Sep (same off-by-one class as the Data grid fix, other screen); Gantt TF column vs levelled bar colour; health counts across screens.
- Not built (owner): Save version always making a new Update at data date +7; the "Simulate" name; Delete / Duplicate on cards and one tab per version; contract sample date / currency; browser Back (report item 4, not in this task).
- Pre-existing, same on origin/main: `test-analysis-ui.mjs` 26 failures (the "Save version" button in `version-picker` no longer exists, risk register checks), `test-analysis-i18n` (settings/aiPages.jsx literals).
