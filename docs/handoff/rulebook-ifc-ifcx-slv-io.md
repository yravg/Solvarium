# Rule Book model exchange and portable SLV1

> Continue prompt: Open yravg/Solvarium on yravg/feat-rule-book-delivery. Read this handoff, app/src/io/ifcExchange.ts and the PR5 flow inputs in app/src/analysis/quality/model4dFlowEngine.ts. The tested app code is 37738008e on main 647e273d0. Resolve the open Aside/Bombadil completion gate described below before marking PR 296 ready. Repeat the unchanged randomized assertions and confirm the terminal action has a recorded state. To check the integration, import IFCX and IFC STEP in F12, re-import the exported .slv in a fresh Aside.app context, and consume the model and controls contract in PR5. Keep item 214 and the private overlay outside this change.

## Integration contract

| Concern | Entry point | Contract |
| --- | --- | --- |
| Import | `importIfcOrIfcx(bytes, filename)` after `engineApi.load()` | Returns a typed BIM snapshot, STEP schedule when present, a source checksum and base64 source bytes. Keep the three together. |
| Viewer | `openSnapshot(model)` from `bim/ifcClient.ts` | Returns the existing viewer handle with spatial tree, triangle meshes, units, element index and properties. STEP can still use the existing CadCraft worker for complex geometry. |
| Controls | `modelElementsToFlowInputs(model, controls)` | Supplies model IDs, binding keys, area/deck, discipline, commissioning system, and exclusion flags for item 319. Pass explicit activity links to the 4D engine using the same element IDs. Item 317 can pass its own synthetic viewer geometry independently. |
| Archive | `packProjectToSlv(project, { bimModel, rulebookControls, sourceBytesBase64, sourceFormat, sourceFilename, sourceSha256 })` and `unpackProjectFromSlv(bytes)` | Keep the original project, Rule Book payload, original source, and model footprint together. Put reconciliation, completeness, mappings, baselines, criticality/float and views in `rulebookControls`; extension fields persist. Legacy SLV1 fields remain optional. F12 reads the archived binding and snapshot. |
| Re-export | `exportModelToIfcStep`, `exportModelToIfcx` and `recoverModelSource(project)` | STEP conversion targets IFC4X3_ADD2. IFCX uses ifcx_alpha and preserves imported data records, with optional Solvarium schedule metadata. Use the original download to recover identical bytes. |

## Audit and versions

- The STEP model reader reuses the Rust IFC 4.3 schedule reader/writer, statement and comment tokenization, STEP strings and GUID encoding. The model projection handles geometry and properties alongside the schedule path. The existing CadCraft worker still handles its own viewer tessellation. The app keeps its existing portable SLV1 writer and its Rust canonical codec.
- [Open BIM Studio](https://github.com/OpenAEC-Foundation/open-bim-studio/blob/main/docs/architecture/decisions/0010-ifcx-as-the-reference-schema.md) is MPL-2.0. It writes IFC4 and IFC4X3_ADD2 STEP and alpha IFCX, including a native compact binary variant. Its DynLex and native UI stack are outside this integration.
- [IFC-Lite](https://github.com/LTplus-AG/ifc-lite/blob/main/docs/guide/parsing.md) is MPL-2.0 and has IFC2X3, IFC4 and IFC4X3 STEP support and a separate IFCX beta path. A second viewer/WASM dependency would overlap the existing STEP path.
- buildingSMART's [Hello Wall fixture at the pinned IFC5 development revision](https://github.com/buildingSMART/IFC5-development/blob/1a63082ada967c683cfacee2005f8f749c8e1b79/examples/Hello%20Wall/hello-wall.ifcx) defines the tested alpha composition behavior. The [upstream README](https://github.com/buildingSMART/IFC5-development) identifies the example viewer source as MIT. No upstream source code, schema or fixture is bundled. The supported IFCX marker is `ifcx_alpha` with the IFC core `v5a.ifcx` namespace.

## Status

| State | Scope | Evidence |
| --- | --- | --- |
| Done | Rust/WASM import, conversion, snapshot, and optional SLV1 fields | Golden tests exercise synthetic IFC and IFCX. The Node probe inspects original bytes and the reopened controls, model, properties and schedule. |
| Done | IFCX layered records and child geometry | The optional Node probe runs buildingSMART Hello Wall from a local copy of the pinned upstream file. |
| Done locally | Aside import, canvas, downloads and fresh reopen | F12 rendered IFCX, rejected an unsupported version, exported IFCX, STEP and SLV, and recovered identical source bytes. A fresh context with external requests blocked reopened the archive, rendered the model, and downloaded the original IFCX byte-for-byte again. Re-export from that context matched the original archive’s normalized BIM model, Rule Book controls, and F12 bindings. The converted STEP was also re-imported in F12. |
| Done locally | Independent IFC STEP validation | IfcOpenShell 0.9.0.post1 reported zero schema issues and independently checked a two-site model, same-named storeys, remote tank and footing types, rotated/translated placement, transformed mesh vertex, typed quantities, scalar properties and tasks. |
| Done locally | Cold and warm uploads | Holding the WASM response reproduced a cold malformed-file rejection before the fix. After the fix, the original Bombadil typing and malformed XER actions were replayed through Aside with WASM held and then released. The cold XER and warm SLV displayed their own error panels with zero page errors. |
| Done locally | Grid, navigation, and module diagnosis | Both current main and PR 296 reached the visible Data Grid and rendered the Simple shell in isolated Aside profiles. HTTP request captures show the hashed release-notes modules returned 200 with JavaScript MIME types. The prior live Vite module-fetch error did not recur on either static bundle. The old grid wait targeted the toolbar, which appeared before data rows. |
| Done locally | Shell property correction | The pre-fix randomized trace entered Simple mode, which correctly hid the Full toolbar, and the Full-only shell assertion then failed. Main and PR 296 both reproduced the legitimate Simple shell transition. The property recognizes the three visible workspace shell variants while retaining the same visibility and 15-second checks. |
| Open | Full randomized UI gate | The merged harness passed signed-out entry and scripted Undo. The first random run hit an exception from Aside Agent Manager, confirmed by the installed extension ID. An isolated-profile rerun disabled component background extensions and used an empty extension allowlist. Scripted Undo recorded 1,104 states with zero violations. Random recorded 674 states with zero violations and reached the 45-second budget, but the merged runner correctly returned 1 because it was still waiting for a CDP driver acknowledgement. This run does not clear the full gate. |
| Verified interface | PR5 integration | A strict TypeScript assignment using PR 295 at 4497d3428 accepted the model adapter result as ModelElementInput[], LinkableElementInput[] and FourDElementInput[]. The branches produce a conflict-free Git trial tree and the two bridges have no cross-import. PR5 product integration remains pending. |

## Aside terminal-action diagnosis

The last recorded states were a 178-code-point `TypeText` and `importMalformed`. The full runner log also shows a second, 76-code-point `TypeText` dispatched at 44.332 seconds, after the last recorded state. The earlier typing burst took 6.43 seconds to reach a recorded state. The malformed upload reached its recorded state about 88 ms later. The trace captured an active text input without a field identifier, so the exact focused field in the original run is unknown.

The warm replay on main `647e273d0` and PR 296 code `37738008e` used the same 32-activity J30 schedule in P6, F218, and the same two typing bursts with the malformed XER dispatched between them. Both loaded WASM over HTTP 200 and displayed the Rust error summary in a primer import before recording the replay. With the F218 Remaining Duration field focused, main and PR 296 each acknowledged all 254 CDP insertions, completed the final frame, settled the upload promise in about 1.1 ms, and ended with no pending upload, ARIA modal or page exception. The controlled replay completed in 242 ms on main and 289 ms on PR 296.

With F218 visible and the Data Grid duration text field `dur-J1` focused on main, the same actions lasted 4.17 seconds. The longest renderer task was 1.43 seconds, the first burst took 2.76 seconds to acknowledge fully, and the second took 1.28 seconds. The malformed upload promise resolved between them in about 1.3 ms. The candidate text-field comparison did not reach the replay during setup. One diagnostic observed the F218 JavaScript response finish with HTTP 200 while its module import promise stayed pending. The live document reported complete and acknowledged both a synchronous CDP evaluation and an animation frame. This is a separate setup finding, and the exact text-field timing remains unverified on PR 296. The Data Grid editor files in this path are identical to main. Route a renderer performance investigation separately from the upload issue.

The runner deadline is reproducible with Aside 2.0.2653.51 and Bombadil 0.7.10 at tag `4caf7967ef641e6042f058b03158f947b83e4aba` on a static page. No Solvarium modules are used. A custom action sets the page's state to pending and resolves three seconds later. At the two-second test deadline, Bombadil logs `time limit reached while waiting for driver, stopping` and exits 0 with only the initial state recorded. The page reported pending at driver exit and completed about 1.18 seconds later. The strict Solvarium harness converts that warning to exit 1, preserving the requirement to evaluate the terminal state. The [upstream runner's timeout branch](https://github.com/antithesishq/bombadil/blob/v0.7.10/lib/bombadil/src/runner.rs) stops on the elapsed deadline during the driver wait, and its [browser strategy](https://github.com/antithesishq/bombadil/blob/v0.7.10/lib/bombadil-browser/src/strategy.rs) assigns the same time-limit reason to both exit paths.

To reproduce the driver behavior, create `deadline.spec.ts` in a temporary copy of `app` with its Node 24 dependencies and run against an empty static page on a dedicated loopback port:

```ts
import { always } from '@antithesishq/bombadil';
import { actions, extract, registerCustomAction } from '@antithesishq/bombadil/browser';

const step = extract(state => state.document.documentElement.getAttribute('data-step'));
const delay = registerCustomAction('completeAfterDeadline', async (document, window) => {
  document.documentElement.setAttribute('data-step', 'pending');
  await new Promise(resolve => window.setTimeout(resolve, 3000));
  document.documentElement.setAttribute('data-step', 'complete');
});
export const sequence = actions(() => step.current == null ? [delay()] : []);
export const alive = always(() => true);
```

```sh
profile=$(mktemp -d)
mkdir "$profile/allowed-extensions"
"$HOME/Applications/Aside.app/Contents/MacOS/Aside" --headless \
  --user-data-dir="$profile" --remote-debugging-port=0 \
  --disable-component-extensions-with-background-pages \
  --disable-extensions-except="$profile/allowed-extensions" about:blank &
aside_pid=$!
# Wait for the profile's DevToolsActivePort file. Serve the static page on port 42503.
port=$(head -n 1 "$profile/DevToolsActivePort")
npx --no-install bombadil browser test-external --remote-debugger "http://127.0.0.1:$port" \
  --instrument-javascript inline --exit-on-violation --time-limit 2s \
  http://127.0.0.1:42503/ deadline.spec.ts
kill "$aside_pid"
```

The local evidence directory `evidence/pr296-driver-replay` contains the standalone test with timestamped HTTP start and completion markers, the instrumented F218 replay and exact synthetic text inputs, per-command CDP acknowledgements, upload promise transitions, visible error-panel and modal state, long-task measurements and the passing overlay applicability check. The separate Aside Agent Manager exception came from its extension content script. The deadline probe needs no extension error to reproduce the incomplete run. PR 293 independently reported the same strict deadline after dispatching native typing near the budget. A clean merge gate requires a runner that can stop scheduling at the budget and still evaluate the final in-flight action, or equivalent verified driver behavior. The prior complete invocation of the unchanged gate remains red on PR 296. The diagnostics added no product or property assertion changes.

## Checks

Use Node 24. Run `node app/scripts/build-engine-wasm.mjs` then `node app/scripts/test-ifc-ifcx-slv.mjs`. Set `SOLV_IFCX_REFERENCE` to a local copy of the pinned Hello Wall file for the interoperability probe. Set `SOLV_IFC_TEST_EXPORT` to an output path and validate it with `python -m ifcopenshell.validate <file> --json`. Run `cargo test --manifest-path engine-rs/Cargo.toml --release -p solvarium-core -p solvarium-io -p solvarium-wasm`. From `app`, run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine` and `npm run build`. Run `node app/scripts/test-ifc-ifcx-slv-ui.mjs` with Aside.app. With local Vite and Aside, run `ASIDE_EXECUTABLE=<Aside binary> UI_URL=http://127.0.0.1:<port> node scripts/test-cold-model-upload-ui.mjs`. Adding `SOLV_COLD_UPLOAD_TRACE=<trace.jsonl>` replays the two recorded Bombadil actions. Run `git apply --check /Users/ricodmarlon/.local/share/solvarium/bin/simple-private.patch` locally.

Final screenshots, network proof, model conversion results and archive assertions are under the local Rule Book handoff `evidence/pr296-final`. The first cold-upload and independent STEP coordinate probes are in `evidence/pr296-resume`. The final evidence includes exact build and WASM digests, main and candidate request/state logs, the extension failure, the isolated-profile rerun, and normalized archive and replay results. The run used isolated loopback ports 42399 and 42401. The temporary harness used the merged profile with `--disable-component-extensions-with-background-pages` and `--disable-extensions-except=<empty directory inside the temporary profile>` alongside its existing remote-debugging port. The browser and product assertions were unchanged. Prior verification logs are `/tmp/rorqual-resume-aside.log`, `/tmp/rorqual-resume-rust.log`, `/tmp/rorqual-resume-ifcopenshell.log`, `/tmp/rorqual-resume-action-replay.log` and `/tmp/rorqual-resume-full-props.log`.

## Limits

IFC source archives retain the exact bytes even when the model projection cannot tessellate a geometry class. The Rust STEP projection covers boxes, simple extrusions and triangle meshes. STEP conversion preserves supported spatial aggregation and containment by model ID, valid GlobalIds, storey elevations, rigid world placements and triangle vertices. It generates a spatial container for elements without containment. It regenerates entity references, omits native parametric solids, materials, styles, georeferencing, explicit property/quantity unit references, and unsupported relationships. Legacy or unsupported product classes use a supported base or proxy with source class metadata. Scalar properties remain IFC values and numeric quantities become IFC quantity entities. Non-scalar properties and nonnumeric quantity values are recoverable as Solvarium text metadata. Predefined enums, type definitions, nonrigid or unsupported placement definitions, and non-SI exports require recovering the original or using SLV. F12 shows these conversion limits and geometry fallback counts before exporting. IFCZIP, ifcXML, layered external IFCX imports, IFC5 packs, IFCX binary and NDJSON are outside this implementation. IFCX external schema resources are never fetched by the application, and the internal check verifies structure rather than schema conformance. Imported IFCX data records are re-exported as supplied with optional schedule metadata; edits to those original records are outside the model export contract. The model size ceiling is 100 MiB. Production scale and live access were not exercised. PR 296 remains a draft while the full Aside property gate is open. GitHub Actions is manual and no checks were dispatched. The frontend build succeeded with Vite’s large-chunk advisory. The Rust tests passed with a local rust-objcopy library warning. The Spider workspace owns the shared root AGENTS.md claim, so this branch carries its continue prompt here.
