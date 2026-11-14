<!-- Blueprint by the planning agent, 14 Nov 2026. Spec: docs/requirements/nav-merge.prd.md. Stage 6 (top bar) was added after this was written. -->
# Navigation redesign (signed off 14 Nov 2026): 5-stage implementation blueprint

## 0. Two baseline problems and the cross-cutting decisions

**Baseline problems (checked by running the suites):**
- **`test-mode-tab.mjs` already fails.** `eq(HN.visibleGroups(1280).more, [])` fails because `slotsFor(1280)` gives 6 slots for 14 groups, so 8 groups fold into More. This contradicts `test-ws-w2.mjs:297` ("all groups only from 1600 px"). Stage 1 fixes it: rule R5 makes the new 9 groups fit from 1280 px.
- **A stale table in `panels.js`.** `GROUP_TABS` at `panels.js:108` still uses old ids (`rescost`, `control`, `lab`). As a result, the "last screen used" memory for Schedule, Assist and others is thrown away on every reload. Stage 1 replaces this table with the 9 groups. It stays a literal table, because importing `headerNav.js` would pull in `analysis/context.js`.

**Decisions that apply to every stage:**
- **D1. Keep the internal tab keys.** `src/ids.js` says ids are "stored in URLs and localStorage, never rename". So `assurance` stays the key behind Health, `forensics` behind Delay, `timecost` behind Resources & cost, and `sim` behind Placement tour. New keys are added only for places that are new: `generate`, `whatsnew`, `featuremap` (Stages 1-2) and `logic`, `compare`, `parity` (Stage 4). Old keys that become redirects: `valid`, `planlab` (Stage 4).
- **D2. One alias table for old group ids,** in `headerNav.js`: `export const GROUP_ALIAS = { resources:'schedule', risk:'analyse', fuse:'analyse', model:'schedule', new:'learn', mode:null }` and `canonGroup(g)`. It is used by:
  - `plugins/commands.js placedAt` (`p.tab === gid`, line 39), so installed add-ins placed on `risk` or `resources` do not vanish;
  - `onboarding/UpdatesTour.jsx jumpTo` (line 73);
  - the `ribbonGrp` writers in `spidermode/Bar.jsx:45` and `p6mode/menuItems.js:116`.
- **D3. Keep the toolbar ids that are saved in user prefs.** `ribbonPref` stores toolbar ids in `order`, `hidden`, `off` and `edges`. The `model.*`, `fuse.*` and `p6.*` bars keep their `gid` in `tbId`.
  - `resources.views` and `resources.calc` repeat buttons that Schedule already has (`gv:res` is in `schedule.display`; level/peaks/costs are in `CALC` of `schedule.calc`), so they are simply not drawn any more. No command is lost.
  - `risk.run` becomes `analyse.run`. A saved hidden or docked state for it is lost once. Accepted.
- **D4. Remove the page lines from `App.jsx`.** `App.jsx` has 784 lines and the cap is 800 (`test-shell.mjs:67`). Move the four `ws-page` lines (`App.jsx:748-752`, plus the `F90` planlab line) into a new `src/views/PageTabs.jsx` holding a map `{contract:F189, addins:F171, community:F174, tutorials:F201, whatsnew:F102, generate:GeneratePage, featuremap:F202}`. `App.jsx` gets one line: `{PAGE_TABS[tab] ? <PageTab .../> : null}`. Net change: about -8 lines.
- **D5. Keep test ids.** Every `fuse-*`, `model-*`, `mode-*`, `rb-new-*`, `sub-*` and `rb-sub-*` id stays where its control survives. Only ids whose control really goes are recorded in `docs/registry/surface.json` `removed`, with the reason.
- **D6. Files only the lead edits** (no work package touches them): `headerNav.js`, `ribbon.js`, `shell/Ribbon.jsx`, `App.jsx`, `state/viewUrl.js`, `ids.js`, `panels.js`, `state/didUpdate.js`, `analysis/context.js` (Stage 4), `package.json`, `.github/workflows/test.yml`, `scripts/ci-suites.mjs`, `logic/whatsNew.js`, `i18n/ws/w2.js` and `i18n/ws/a11y.js` (the `ws.hdr.*` and `ws.tab.*` keys), `docs/registry/surface.json`, `docs/registry/features.json`. Work packages report their What's new text and their surface.json rows to the lead.
- **D7. Every new suite** goes into `package.json`, `test.yml` and `ci-suites.mjs` in the same commit (`node scripts/test-ci-suites.mjs`). UI smokes go on `NOT_IN_CI` with the reason "needs dev server".

## 1. What the spec makes impossible or more expensive than it looks, and the cheapest correct alternative

1. **"Guided review never leaves Analyse"** conflicts with "no control removed".
   - Assure has 10 buttons (`ribbon.js:51 FLOW`) and 33 Fuse-style buttons (`styleBars.js:26-60`). Projects, Accelerate (crash), Dashboard and Fields, plus the `s1-*`, `s4-*`, `s5-*` and `fi-*` toolbars, act on Plan and Schedule screens.
   - Alternative: the stepper has the 4 in-group steps (Diagnose, Fix logic, Risk, Compare). The other 4 stay as labelled **Tools** ("Projects · Plan"). They leave the group openly (R2) and are covered by the Back chip.
   - The guided flag stays sticky across the FLOW screens, as `fuseMode` is today. But `ribbonGroup` then returns `groupOf(tab)`, never `'fuse'`, so the header always shows the true group.
   - The Fuse bars are shown while guided is on, and only the bars of the current Acumen step (`fuseStep`, unchanged).
2. **"Generate screen" is not a screen today.** Its 7 steps open floating windows (`F185`, `F186`, `F194`-`F197`, `F90`, `F12`, `F187`), and 3 views are not built (`ingantt` S3, `bimzones` B2, `skedy` S3; `ribbon.js:99-113`). The shell can only be a page holding the existing stepper and launcher cards that still open the windows. Putting the windows inside the page is later work.
3. **"Health replaces Validation".** `ValidationTab` also holds engine self-tests, j30/j120 benchmarks, the Spider comparison, audit rows and translation coverage. Those are not health checks.
   - Cheapest correct: the Solvarium metric set renders the whole `ValidationTab` body inside Health > Checks, with no redesign.
   - Two hidden couplings must follow: `App.jsx:608` (`spiderParity: st.tab === 'valid'`) and `App.jsx:616` (`validVisible`) must also be true for Health with the Solvarium set.
4. **The two "Benchmark" screens are different engines.** Library quartiles (`quality/Benchmark.jsx`) and the risk check against a reference tool's export (`risk/Benchmark.jsx`) cannot become one view. In Parity & benchmark, the Benchmark sub gets a segmented switch hosting both.
5. **Stage order 3 before 4 mislabels a screen for one release.** If `forensics` is called "Delay" in Stage 3, it still holds Compare and Trend until Stage 4. Cheapest: in Stage 3 label it "Delay & compare" and drop "& compare" in Stage 4. Or swap the two stages.
6. **Stage 3 is not quite i18n-only.**
   - The `ws.hdr.*` and `ws.tab.*` keys exist only in en and id (`ws/*` tables are `[en, id]` pairs). The 10 other locales hold none of them today and fall back to English. Drafting them means about 40 keys in each of 10 files.
   - The URL names are code: `viewUrl.js:16 HASH_NAME`.
   - English literals: `AREAS` labels at `context.js:61-83`, used by `ganttBack`, and the hard-coded `'DCMA'` at `dashboard.js:192`.
   - `test-ids.mjs` pins `'SolvaCost'`.
7. **R2 on 86 in-screen links** (54 `ctx.go(` calls in `views/analysis`, 32 window files using `api.goTab`) means editing each call site's string. Cheapest:
   - ribbon items labelled automatically from the shared model (one place);
   - one generic Back chip for every cross-group jump;
   - a static audit with an allow-list that may only shrink, so the in-screen links get labelled folder by folder.
8. **Feature map data.** `build-matrix.mjs` regex-scans all of `src`.
   - A committed JSON with a freshness gate would fail every other agent's unrelated commit.
   - `readdir` order differs between machines, so the output must be sorted to be deterministic.
   - `coverage.json` lives in the scratchpad, so `newGroup` and `newScreen` must come from `headerNav` and `CAT_GROUP`, not from that file.
   - Plan: commit the generated data; make the script deterministic; no freshness gate (a missing feature id shows as "not mapped yet"); the lead regenerates when needed.
9. **Mode in the top bar.** P6 and Spider modes replace the whole `gt-tabs` row with `BarComp` (`Header.jsx:372`). So the switch must sit in `gt-row` (`Header.jsx:~300`, beside the switcher). There it shows in every mode, which is an improvement. `ModeChip` moves into the switch button.

## 2. Smallest Stage 1 that already fixes the complaints ("Stage 1a")

- `GROUPS` becomes 9 ids: Home, Plan, Schedule, Analyse, Report, Assist, Add-ins, Community, Learn. Learn holds `['tutorials','how']`. `risk` moves into Analyse and `timecost` into Schedule.
- Mode switch in the top bar.
- The forced Projects jump goes. `Ribbon.jsx:95-96` `{ g:'fuse', tab:'projects' }` becomes a "Guided review" button (`rb-guided`) in the Analyse screens cluster that turns the stepper on.
- Model: a "Generate" button (`rb-generate`) in Schedule turns on the existing `ModelFlow` and `ModelSubs` (`Ribbon.jsx:443-466`), keyed on `st.modelOn && groupOf(tab) === 'schedule'`.
- New: its `since` / `newest` clusters (`ribbon.js:190-195`) move onto the Learn ribbon.
- 1a needs no new tab key, so `ids.js`, `viewUrl.js`, `PageTabs.jsx` and the `App.jsx` render lines are untouched.
- Stage 1b then adds the `generate` and `whatsnew` page tabs.

## Stage 1: 14 groups become 9 (no screen body redesign)

**Files and anchors**
- **`headerNav.js`**
  - `GROUPS` (l.12): `home['home']`, `plan[projects,dash,data,contract]`, `schedule[gantt,timecost,generate,sim]`, `analyse[assurance,forensics,drag,valid,risk,planlab]`, `report[reports]`, `assist[agent,models]`, `addins`, `community`, `learn[tutorials,how,whatsnew]`. `generate` and `whatsnew` arrive in 1b.
  - `BAR_GROUPS` = header groups minus `home`, plus the command set `{id:'model', tabs:[]}`, so Maintain still carries the model bars and `test-ribbon-model` stays valid.
  - `slotsFor`: `w >= 1280 ? n : max(2, floor((w - 560) / 80))`.
  - `GO_KEYS`: every letter kept; add `generate:'Z'`, `whatsnew:'J'`.
  - New: `GROUP_ALIAS`, `canonGroup`.
- **`ribbon.js`**
  - `EXTRA`: delete `resources` (duplicates, see D3); move `risk.run` to `analyse.run`; Learn gets the New clusters (keep the `rb-new-*` test ids).
  - `CAT_GROUP`: `resources` and `cost` → `schedule`; `risk` → `analyse`; `help` → `learn`.
  - `ribbonGroup` (l.74): drop the `'fuse'` return; guided returns `groupOf(tab)`.
  - `fuseActive` becomes `guidedActive(st) = !!st.fuseMode && fuseFlowTab(st.tab)`. The state field name stays.
  - `ASSURE` (l.90) gets the 4 in-group steps: `diagnose[sub:assurance:fuse, sub:assurance:metrics, sub:assurance:benchmark]`, `logic[sub:assurance:cleanse]`, `risk[sub:risk:acumen]`, `compare[sub:forensics:compare]`. `ASSURE_TOOLS` = `tab:projects`, `sub:timecost:crash`, `tab:dash`, `tab:data`, each tip "· <group>".
  - `screens` cluster: add `guided` and `generate` toggles. `toolbarBars('fuse')` is no longer called.
- **`shell/Ribbon.jsx`**
  - `GroupTabs.pick` (l.93-97): no special case for fuse.
  - `ModeChip` / `ModeBar` (l.481-523) move out.
  - `flow` (l.605): guided → `AssureFlow` (labels `ws.as.*`), `modelOn` → `ModelFlow`.
  - The l.92 effect clears `fuseMode` and `modelOn` when the group changes.
  - 1b: `ModelFlow` follows `tab === 'generate'`.
- **`styleBars.js`**: `show()` (l.~108) treats home `'fuse'` as "on when `ctx.guided`"; `ctx.guided` is passed in from `ribbonBars`. Bar ids unchanged.
- **`views/Header.jsx`**: mount `<ModeSwitch/>` after `switcher-box` (l.~300). Pass `fuseOk` through (`fusePref` now hides `rb-guided`). Relabel the `hdr-fuse` checkbox in `HeaderNav.jsx:47` "Guided review".
- **New `shell/ModeSwitch.jsx`**: a button (`hdr-mode`) with the mode label (old `hdr-mode-chip` text) and a popover holding the old `ModeBar` markup verbatim (`mode-<id>`, `mode-note`, `mode-act-*`). Drawn only from `modeOptions()`.
- **`spidermode/Bar.jsx:45`, `p6mode/menuItems.js:116`**: `ribbonGrp: null` (was `{g:'mode'}`).
- **`state/didUpdate.js:15`**: delete `newTab` (it opened F102 docked when `ribbonGrp.g === 'new'`). 1b: the What's new page replaces it.
- **`panels.js:108`**: `GROUP_TABS` = the 9 groups.
- **`quickPins.js:22`**: iterate `BAR_GROUPS` (`model:*` pins survive).
- **`whatsNewTree.js:8,15`**: new `GROUPS` (areas re-bucket).
- **`whatsNew.js:366`**: tour step `hdr-group-model` → `rb-generate`. Line 541's text "first ribbon tab" is stale.
- **1b only**: `ids.js TAB` and `viewUrl.js TABS` add `generate` and `whatsnew`; `TAB_ALIAS` adds `learn:'tutorials'`, `model:'generate'`, `new:'whatsnew'`, `assure:'assurance'`, `fuse:'assurance'`; new `views/PageTabs.jsx`; new `views/GeneratePage.jsx` (step cards from `ribbonModel('model').flow`, the same `runAct`); `F102Window` accepts `props.page`.

**Compatibility**
- Every `#tab=` still resolves: no key is renamed, and the old group names become aliases.
- `G`+letter unchanged.
- Alt+Shift+1..9 now follows the visible row (Mode, Assure, Model and New had no number target anyway).
- `surface.json` `removed`: `hdr-group-mode`, `hdr-group-fuse`, `hdr-group-resources`, `hdr-group-risk`, `hdr-group-model`, `hdr-group-new` (reason: "merged into <group>, owner IA 14 Nov 2026"). `surface-crawl.mjs:57` also clicks `rb-guided`, `rb-generate` and `hdr-mode`.

**Write first:** `scripts/test-nav-ia.mjs` (CI). Asserts:
- 9 ids in ia.json order;
- `groupOf` for all 23 tabs, and every group has at least 1 screen (R3);
- `visibleGroups(1280).more = []`;
- every old `#tab=` name and old group name resolves;
- `GO_KEYS` superset of the old one;
- `canonGroup`;
- the guided steps all have `groupOf === 'analyse'`;
- `ribbonGroup` never returns `fuse`, `mode`, `model` or `new`.

**Pinned tests that change, and why**

| Test | New assertion | Product reason |
|---|---|---|
| `test-ws-w2` l.288-297 | 9 groups; `groupOf(timecost)='schedule'`, `groupOf(risk)='analyse'`; `visibleGroups(1100)` = 6 shown + 3 more; all 9 from 1280 | owner merge Q1/Q2, R5 |
| `test-ws-w2` l.396 | `groupByNumber` 1..9 in the new order, 10 → null | numbers follow the visible row |
| `test-ws-w2` l.435 | `rememberLast(.., 'timecost')` → `{schedule:...}` | Resources folded into Schedule |
| `test-ws-w2` l.573 | `barOrder` = new `BAR_GROUPS` + `model` + `edit` | toolbar sets follow the groups |
| `test-ws-w2` l.615-621 | guided gives `ribbonGroup` = `groupOf(tab)` | R2: the header never lies |
| `test-mode-tab` l.16-24 | no `mode` group; the switch file draws `modeOptions()`; no mode literal in `ModeSwitch.jsx` | Q4: the app type is chrome, not a place |
| `test-ribbon-model` l.18 | `BAR_GROUPS` has the `model` command set; no `GROUPS` entry `model`; (1b) `groupOf('generate')='schedule'` | Q5 |
| `test-style-bars` l.12-13 | Fuse bars show only with `guided:true` | Assure merged |
| `test-fuse-ribbon-ui` l.31,41,47 | click `hdr-group-analyse` then `rb-guided`; `data-group` = `groupOf(screen)`; same `fuse.*` bar lists | stepper inside Analyse |
| `test-ws-w2-ui` l.425,464,488,506 | 9 tabs; `reach` uses the new groups; 1100 px = 6 + More | merge |
| `test-ribbon-menus` l.162 | loop `['plan','schedule','analyse']` | merge |
| `test-home-tab`, `test-ws-planlab` | unchanged (Home first; planlab in Analyse) | |

**Risks**
- Fuse bars on Plan screens while guided is on: the test covers it.
- The KeyTips (`KeyTips.jsx:7`) letter set changes.
- The tenant-hidden `risk` keeps hiding the Risk screen (unchanged).

**Work packages (disjoint files)**
- **L (lead):** the D6 files plus `test-nav-ia.mjs`, `test-ws-w2.mjs`, `test-ribbon-model.mjs`.
- **A (Mode):** `ModeSwitch.jsx`, `Header.jsx`, `spidermode/Bar.jsx`, `p6mode/menuItems.js`, `i18n/ws/modetab.js`, `test-mode-tab.mjs`.
- **B (Guided):** `styleBars.js`, `fusePref.js`, `HeaderNav.jsx`, `i18n/ws/fuse.js`, `test-style-bars.mjs`, `test-fuse-ribbon-ui.mjs`, `surface-crawl.mjs`.
- **C (1b pages):** `PageTabs.jsx`, `GeneratePage.jsx`, `F102Window.jsx`, `whatsNewTree.js`, `quickPins.js`.
- **D (compat and UI tests):** `plugins/commands.js`, `UpdatesTour.jsx`, `test-ws-w2-ui.mjs`, `test-ribbon-menus.mjs`, `test-navtree-ui.mjs`, `test-home-tab-ui.mjs`.

## Stage 2: Feature map (Learn > Feature map, window F202)

**Write first:** `scripts/test-feature-map.mjs` (CI). It uses a synthetic 3-feature × 4-domain data object and a synthetic project, with hand-computed `lv`, `has` and gaps. It also runs the generator twice on a temporary fixture tree under the scratchpad and asserts byte-identical output.

**New files**
- **`src/workspace/logic/featureMap.js`**: a pure core with a contract header (input, output, refusals, source "static analysis, not telemetry").
  - `projectHas(project)`: counts per domain, the same 18 domains as `heatmap-data.json` (lift the rules from `proto/count-demo.mjs`).
  - `heatRows(data, {group, sort, q})`.
  - `gaps(feature, has)`: domains with level ≥ 3 that the project lacks.
  - Returns `{ok, value}` or `{error}`; JSON only, stable sort with id tie-break.
- **`scripts/build-feature-map.mjs`**: a port of `build-matrix.mjs` plus `build-heatmap.mjs`.
  - Repo-relative root; sorted walks.
  - `newGroup`/`newScreen` from `headerNav.groupOf` / `CAT_GROUP` and features from `lib-workspace.mjs`; no `coverage.json`.
  - Writes `src/workspace/logic/featureMap.data.js`. Use the compact `lv` string `"4444443..."`, about 15 KB instead of 51 KB, for `test:singlefile-size`.
- **`features/F202.js`** and **`windows/F202Window.jsx`**: a heatmap grid copied from the `proto/index.html` `FM` object, with tokens from `styles.css` and no new hex. Accessible table semantics (`role=grid`, a cell `title` with level and domain). It reads `api.project()` for `has`. `data-testid`s: `fm-grid`, `fm-cell-<id>-<dom>`, `fm-group`, `fm-sort`. It also renders as a page.
- **`i18n/ws/featuremap.js`** (en + id).
- **`scripts/test-feature-map-ui.mjs`** (`NOT_IN_CI`: needs a dev server).

**Lead:** `featuremap` added to Learn and `TAB`/`TABS`; `GO_KEYS featuremap:'Y'`; `PageTabs` entry; registry record F202; What's new entry with a tour step on `fm-grid`; CI wiring.

**Risk:** the regex scan undercounts tabs whose values are built in `App.jsx`. Show the `limits[]` text in the view; the owner already accepted these limits.

**Work packages:** F1 core + test; F2 generator + data; F3 descriptor, window, strings, UI smoke. The lead takes `PageTabs.jsx` from C.

## Stage 3: plain names

**Values only (en + id) in `ws/a11y.js` `ws.tab.*`:**
- `assurance` 'Health' (`checksName` tenant override still wins);
- `forensics` 'Delay & compare' (becomes 'Delay' in Stage 4);
- `drag` 'Drag & float', `risk` 'Risk', `timecost` 'Resources & cost', `sim` 'Placement tour';
- `planlab` stays 'PlanLab parity'.

**Other keys and tables**
- `ws/w2.js`: `ws.hdr.h_*` hints and `ws.hdr.g_learn`.
- `en.js` / `id.js`: `shell.sub_*` pill labels (e.g. `sub_assurance_quality` 'Checks'). `shell.area_*` stay the product titles (Solva* in titles).
- 10 locale files: machine drafts of the same about 40 keys. Glossary terms stay English.
- Code tables (lead):
  - `viewUrl.js:16 HASH_NAME`: `assurance:'health'`, `forensics:'delay'`, `drag:'drag-float'`, `timecost:'resources-cost'`, `sim:'placement-tour'`, `risk` dropped (writes `risk`);
  - `TAB_ALIAS` keeps every old value (`solvahealth`, `solvarisk`, `validation`, `simulate`, ...);
  - `dashboard.js:192` `'DCMA'` → `tr()`.

**Pinned tests:**
- `test-ids.mjs:26`: `en['ws.tab.timecost'] === 'Resources & cost'` (Q6 plain names).
- New cases in `test-nav-ia.mjs`: each old hash still resolves, and `hashName` writes the plain name.

**Work packages:** I1 `en.js` + `id.js`; I2 `zh-CN`, `ja`, `hi`, `es`, `ar`; I3 `fr`, `bn`, `pt`, `ru`, `ur`. The lead owns `a11y.js`, `w2.js` and `viewUrl.js`.

## Stage 4: Health, Logic, Delay, Compare, Parity & benchmark

**Write first**
- **`src/workspace/logic/navRoutes.js`**, pure: `canonRoute(tab, sub, an)` with a legacy table:
  - `assurance:parity` → `parity:parity`
  - `assurance:benchmark` → `parity:benchmark`
  - `risk:benchmark` → `parity:benchmark` (view `risk`)
  - `assurance:cleanse` → `logic:cleanse`
  - `assurance:fuse` → `assurance:quality` (set `fuse`)
  - `assurance:ribbon` → `assurance:metrics` (view `ribbon`)
  - `forensics:compare` → `compare:compare`
  - `forensics:trend` → `compare:trend`
  - `valid` → `assurance:quality` (set `solvarium`)
  - `planlab` → `parity:planlab`
- **`scripts/test-nav-routes.mjs`** (CI): every old (tab, sub) pair lands on a sub that exists; the result is idempotent; every `SUB_ALIAS` and `GO_KEYS` entry resolves.

**Code changes**
- **`analysis/context.js` `AREAS`** (lead). Sub keys reused, so `sub-cleanse`, `sub-compare` etc. survive:
  - `assurance` = `[quality(Checks), scorecard, metrics]`
  - `forensics` = `[windows, halfstep, tia, eot]`
  - new `logic` = `[cleanse(quality), review(F191 host)]`
  - new `compare` = `[compare(forensics), trend(forensics)]`
  - new `parity` = `[parity(parity), benchmark(quality: switch), planlab(F90 host)]`
  - `ANALYSIS_TABS` += `logic`, `compare`, `parity`
  - `risk` drops `benchmark`.
- **`state/didUpdate.js`**: a `legacyRoute` entry that rewrites `state.tab`/`sub` through `canonRoute`. This one place catches all 75 literal `tab:'assurance'`/`go('valid')` call sites. `viewUrl.resolveTab` and `plugins/host.js:310 ui.navigate` call it too.
- **`ids.js`**: add `LEGACY_TABS = ['valid','planlab']`. `test-ids` asserts `TABS = MAIN + LAB + LEGACY`.
- **`GO_KEYS`**: `logic:'Q'`, `compare:'X'`, `parity:'B'`; plus a `GO_ALIAS {V:'valid'}` that is redirected.
- **`barActions.js`**: `case 'sub'` accepts `act.set` / `act.view` (an `an` patch).
- **`styleBars.js`, `p6Toolbars.js`**: spec strings `sub:assurance:cleanse` → `sub:logic:cleanse`; `fuse` → `sub:assurance:quality` with set `fuse`.
- **`ribbon.js`**: `SUB_ICON`, `FLOW`/`ASSURE` keys, `AN.dcma` → health with set `dcma`.
- **`App.jsx:608,616`**: true for Health with the Solvarium set (see section 1 item 3).

**New components:** `views/analysis/quality/HealthChecks.jsx` with the set picker `health-set-{dcma|solvarium|fuse}`:
- `dcma` → `Quality.jsx`;
- `fuse` → `FuseMetrics.jsx`;
- `solvarium` → lazy `ValidationTab`.

The default set is `dcma` (the strict DCMA default), stored in `an.assurance.set`. `Metrics.jsx` gets a Ribbon view toggle, `parity/BenchmarkSwitch.jsx` and `parity/PlanLabHost.jsx`.

**Pinned tests:**
- `test-ws-w2` l.561: subs = the new `AREAS.assurance` (one place per screen, R1).
- `test-style-bars` l.31-41: `step('logic','cleanse')` (Cleanse is Logic).
- `test-ws-planlab:152`: `planlab` resolves to `parity:planlab`, PlanLab parity now a sub of Parity & benchmark (Q7 / R1).
- `test-fuse-ribbon-ui`: the `fuse-*` keys follow the new acts.
- `test-agent` and `test-dcma-strict` unchanged, because the engines stay.

**`surface.json` removed:** `sub-fuse`, `rb-sub-fuse`, `sub-ribbon`, `rb-sub-ribbon` ("now the Fuse metric set / Ribbon view of Health"). The dynamic ids `hdr-item-valid` and `hdr-item-planlab` are dropped.

**Work packages:**
- H: `quality/index.js`, `HealthChecks.jsx`, `Metrics.jsx`;
- G: `forensics/index.js`, new `views/analysis/logic/index.js`, `compare` registration;
- P: `parity/index.js`, `BenchmarkSwitch.jsx`, `PlanLabHost.jsx`;
- S: `styleBars.js`, `p6Toolbars.js`, `barActions.js`, `test-style-bars.mjs`;
- Lead: the rest.

## Stage 5: no silent jump (R2) and the Back chip

**Write first:** `scripts/test-nav-jumps.mjs` (CI), driving a new pure **`src/workspace/logic/navJump.js`**:
- `destOf(act)` → `{g, tab, sub}`;
- `leaves(gid, act)`;
- `jumpLabel(dest, t)` → "Opens in Schedule › Gantt".

The test also statically scans `views/**` and `windows/**` for `ctx.go(` / `api.goTab(` calls whose target group differs from the file's group. Each one needs `data-dest` or an entry on `NAV_OPEN` (a list that may only shrink, like `auditOpen.mjs`).

**Code changes**
- `ribbon.js` and `styleBars.js`: decorate every item for which `leaves()` is true with `dest`, a tip suffix, `aria-description` and a small arrow glyph. This covers 56 ribbon rows in one place.
- `runAct` (`tab`/`sub`/`gantt-*`), `ctx.go` and `api.goTab` set `state.jumpFrom = {tab, sub, g}` when the group changes. `GroupTabs.pick` clears it.
- New `shell/BackChip.jsx` (`back-chip`, "Back to <screen>") in `Header.jsx`'s `rb-row`. It is suppressed while the Gantt focus chip (`gtFocus.back`, `ganttView.js:778`) is showing, so there is never a double chip. The Gantt chip and its ids stay. Keyboard and Alt+Left keep using `navHistory` (`BackNav.jsx`).

**Pinned tests:** `test-ws-w2` ribbon tips gain the destination suffix (R2).

**Work packages:**
- R: `ribbon.js` decoration (lead);
- K: `BackChip.jsx`, `Header.jsx`, a `state/navJump.js` mixin (one `App.jsx` mixin line, lead);
- one package per folder for in-screen labels: quality, forensics, risk, timecost, reports, projects, windows. Each owns only its folder and reports its strings to the lead's i18n tables.

**Risk:** `jumpFrom` must use functional `setState` (React 18 batching).

**Every stage** ends with:
- `node scripts/run-suites.mjs`, `test-ci-suites.mjs`, `test-surface.mjs`, `test-whatsnew.mjs`, `test-jsx-literals.mjs`, `test-i18n-parity-rows.mjs`, `check-dead.mjs`, the vite build and `test:singlefile-size`;
- a What's new entry through `node scripts/whatsnew-add.mjs`.

### Critical Files for Implementation
- /home/user/dev/Solvarium/yravgSolvarium/app/src/workspace/logic/headerNav.js
- /home/user/dev/Solvarium/yravgSolvarium/app/src/workspace/logic/ribbon.js
- /home/user/dev/Solvarium/yravgSolvarium/app/src/workspace/shell/Ribbon.jsx
- /home/user/dev/Solvarium/yravgSolvarium/app/src/state/viewUrl.js
- /home/user/dev/Solvarium/yravgSolvarium/app/src/analysis/context.js
