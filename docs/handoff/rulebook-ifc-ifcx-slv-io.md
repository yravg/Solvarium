# Rule Book model exchange and portable SLV1

> Continue prompt: Open yravg/Solvarium on yravg/feat-rule-book-delivery. Read this handoff and app/src/io/ifcExchange.ts. Verify IFCX and IFC STEP in F12, re-import the exported .slv in a fresh Aside.app context, and consume the model and controls contract in PR5. Run the checks below and keep item 214 and the private overlay outside the change.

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
| Done locally | Aside import, canvas, downloads and fresh reopen | F12 rendered IFCX, rejected an unsupported version, exported IFCX, STEP and SLV, and recovered identical source bytes. A fresh context with external requests blocked reopened the archive and rendered the model. The converted STEP was also re-imported in F12. |
| Done locally | Independent IFC STEP validation | IfcOpenShell 0.9.0.post1 reported zero schema issues on the synthetic IFC4X3_ADD2 model and task export. |
| Open | Randomized UI gate | An Aside-only Bombadil run reached the existing generic schedule importer before WASM loaded. The malformed-upload error summary threw an unhandled rejection. The generic importer, summary, and WASM bridge are unchanged against main. The trace is outside the repository in `/tmp/rorqual-aside-props.trace` and the log is `/tmp/rorqual-aside-props.log`. |
| Open | Integration | PR5 consumes the contract above. The supporting branch is for review without merger or deployment. |

## Checks

Use Node 24. Run `node app/scripts/build-engine-wasm.mjs` then `node app/scripts/test-ifc-ifcx-slv.mjs`. Set `SOLV_IFCX_REFERENCE` to a local copy of the pinned Hello Wall file for the interoperability probe. Set `SOLV_IFC_TEST_EXPORT` to an output path and validate it with `python -m ifcopenshell.validate <file> --json`. Run `cargo test --manifest-path engine-rs/Cargo.toml --release -p solvarium-core -p solvarium-io -p solvarium-wasm`. From `app`, run `npm run test:rules`, `npm run typecheck`, `npm run test:cpm-props`, `npm run test:engine` and `npm run build`. Run `node app/scripts/test-ifc-ifcx-slv-ui.mjs` with Aside.app. The stock `test:ui-props` did not pass. The entry check timed out waiting for the auth response. The Aside-only Bombadil run reproduced the separate cold-import error described above. Run `git apply --check /Users/ricodmarlon/.local/share/solvarium/bin/simple-private.patch` locally.

Screenshots from the synthetic Aside run are in the local Rule Book handoff evidence directory as `pr296-aside-slv-reopen.png` and `pr296-aside-step-import.png`. Logs are in `/tmp/rorqual-aside-verified.log`, `/tmp/rorqual-rustverified.log` and `/tmp/rorqual-ifc-schema-final.log`.

## Limits

IFC source archives retain the exact bytes even when the model projection cannot tessellate a geometry class. The Rust STEP projection covers boxes, simple extrusions and triangle meshes. STEP conversion regenerates entity IDs and a reduced spatial structure. Recover the original to retain exact STEP records, product definitions, and unsupported entity and property types. IFCZIP, ifcXML, layered external IFCX imports, IFC5 packs, IFCX binary and NDJSON are outside this implementation. IFCX external schema resources are never fetched by the application, and the internal check verifies structure rather than schema conformance. Imported IFCX data records are re-exported as supplied with optional schedule metadata; edits to those original records are outside the model export contract. The model size ceiling is 100 MiB. Production scale and live access were not exercised. GitHub Actions is manual and no checks were dispatched. The frontend build succeeded with Vite’s large-chunk advisory. The Rust tests passed with a local rust-objcopy library warning. The Spider workspace owns the shared root AGENTS.md claim, so this branch carries its continue prompt here.
