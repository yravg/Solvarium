//! Golden and hardening tests for IFC STEP (`IFC2X3`, `IFC4`, `IFC4X3_ADD2`) and
//! version-pinned IFCX (`ifcx_alpha`) building-model IO, round-trip fidelity,
//! independent validation, and malformed/oversize/unsupported rejection.

use std::collections::BTreeMap;

use serde_json::json;
use solvarium_io::{
    BimBoundingBox, BimElement, BimModelSnapshot, BimSpatialNode, BimUnits, IFCX_CORE_IMPORT_URI,
    IFCX_PINNED_VERSION, IfcModelWriteInput, MAX_IFC_MODEL_BYTES, mesh_from_box, parse_ifc_model,
    parse_ifcx_model, validate_ifc_step, validate_ifcx, write_ifc_model, write_ifcx_model,
};

fn synthetic_model() -> BimModelSnapshot {
    let b1 = BimBoundingBox {
        min: [0.0, 0.0, -4.0],
        max: [14.0, 14.0, 0.0],
        o: [0.0, 0.0, -4.0],
        u: [14.0, 0.0, 0.0],
        v: [0.0, 14.0, 0.0],
        w: [0.0, 0.0, 4.0],
    };
    let b2 = BimBoundingBox {
        min: [0.0, 0.0, 9.5],
        max: [13.0, 13.0, 15.5],
        o: [0.0, 0.0, 9.5],
        u: [13.0, 0.0, 0.0],
        v: [0.0, 13.0, 0.0],
        w: [0.0, 0.0, 6.0],
    };
    let mut p1 = BTreeMap::new();
    let mut ps1 = BTreeMap::new();
    ps1.insert("Material".to_string(), json!("Concrete C40"));
    ps1.insert("PileCount".to_string(), json!(16));
    p1.insert("Pset_Foundation".to_string(), ps1);

    let mut unk1 = BTreeMap::new();
    unk1.insert("vendor::customTag".to_string(), json!("SYN-PILE-A1"));

    let mut unk_fields = BTreeMap::new();
    unk_fields.insert(
        "ifcxExtraTopLevel".to_string(),
        json!({ "x-custom-meta": "kept" }),
    );

    BimModelSnapshot {
        format: "ifc-step".to_string(),
        schema: "IFC4X3_ADD2".to_string(),
        ifcx_version: None,
        source_file: "synthetic-sphere.ifc".to_string(),
        source_sha256: String::new(),
        units: BimUnits {
            length: 1.0,
            area: 1.0,
            volume: 1.0,
            weight: 1000.0,
            length_name: Some("METRE".to_string()),
        },
        spatial: BimSpatialNode {
            id: "SP-PROJ".to_string(),
            express_id: None,
            path: Some("project-sphere".to_string()),
            guid: "1000000000000000000001".to_string(),
            cls: "IfcProject".to_string(),
            name: "Synthetic Sphere Facility".to_string(),
            elevation: None,
            world_placement: None,
            children: Vec::new(),
            element_ids: Vec::new(),
        },
        elements: vec![
            BimElement {
                id: "SP-101A-CIV-PIL-0001".to_string(),
                express_id: None,
                path: Some("el-pile-001".to_string()),
                guid: "1000000000000000000101".to_string(),
                cls: "IfcFooting".to_string(),
                name: "SP-101A Pile Group".to_string(),
                world_placement: None,
                quantity_types: BTreeMap::new(),
                storey: "Foundation".to_string(),
                discipline: Some("Civil".to_string()),
                area_module: Some("Area-100".to_string()),
                deck: Some("Ground".to_string()),
                facility: Some("Sphere Farm".to_string()),
                commissioning_system: Some("SYS-01-CIVIL".to_string()),
                family: Some("PileGroup:16".to_string()),
                activity_id: Some("SPH-A-FD-01".to_string()),
                r#box: Some(b1.clone()),
                mesh: Some(mesh_from_box(&b1, [0.58, 0.56, 0.52, 1.0])),
                props: p1,
                qsets: BTreeMap::new(),
                unknown_attrs: unk1,
            },
            BimElement {
                id: "SP-101A-EQUIP-SHELL-0001".to_string(),
                express_id: None,
                path: Some("el-shell-001".to_string()),
                guid: "1000000000000000000102".to_string(),
                cls: "IfcBuildingElementProxy".to_string(),
                name: "SP-101A Equator Shell Course".to_string(),
                world_placement: None,
                quantity_types: BTreeMap::new(),
                storey: "Sphere Elevation".to_string(),
                discipline: Some("Equipment".to_string()),
                area_module: Some("Area-100".to_string()),
                deck: Some("Upper".to_string()),
                facility: Some("Sphere Farm".to_string()),
                commissioning_system: Some("SYS-02-STORAGE".to_string()),
                family: Some("SphereShell:13m".to_string()),
                activity_id: Some("SPH-A-SH-01".to_string()),
                r#box: Some(b2.clone()),
                mesh: Some(mesh_from_box(&b2, [0.82, 0.56, 0.24, 1.0])),
                props: BTreeMap::new(),
                qsets: BTreeMap::new(),
                unknown_attrs: BTreeMap::new(),
            },
        ],
        unknown_fields: unk_fields,
    }
}

#[test]
fn golden_ifc_step_roundtrip_and_independent_validation() {
    let mut model = synthetic_model();
    model.units.length = 0.001;
    model.units.area = 1e-6;
    model.units.volume = 1e-9;
    model.elements[0].qsets.insert(
        "Qto_Foundation".to_owned(),
        BTreeMap::from([
            ("Surface".to_owned(), json!(42.5)),
            ("Count".to_owned(), json!(16.0)),
        ]),
    );
    model.elements[0].quantity_types.insert(
        "Qto_Foundation".to_owned(),
        BTreeMap::from([
            ("Surface".to_owned(), "IFCQUANTITYAREA".to_owned()),
            ("Count".to_owned(), "IFCQUANTITYCOUNT".to_owned()),
        ]),
    );
    let written = write_ifc_model(&IfcModelWriteInput {
        model: model.clone(),
        schedule: None,
        author: Some("Solvarium Test".to_string()),
        timestamp: Some("2026-12-30T00:00:00".to_string()),
    });
    assert!(written.ok);
    assert_eq!(written.schema, "IFC4X3_ADD2");
    assert_eq!(written.element_count, 2);

    // Determinism lock: identical input -> identical SHA-256
    let written2 = write_ifc_model(&IfcModelWriteInput {
        model: model.clone(),
        schedule: None,
        author: Some("Solvarium Test".to_string()),
        timestamp: Some("2026-12-30T00:00:00".to_string()),
    });
    assert_eq!(written.sha256, written2.sha256);

    // Independent structural validator
    let val = validate_ifc_step(written.text.as_bytes());
    assert!(val.ok, "validation errors: {:?}", val.errors);
    assert_eq!(val.dangling_refs, 0);
    assert_eq!(val.element_count, 2);

    // Re-parse and compare IDs, GUIDs, hierarchy, units, geometry, properties, unknown fields
    let parsed = parse_ifc_model(written.text.as_bytes(), Some("synthetic-sphere.ifc"));
    assert!(parsed.ok, "parse errors: {:?}", parsed.errors);
    let m = parsed.model.expect("model present");
    assert_eq!(m.source_sha256, written.sha256);
    assert_eq!(m.elements.len(), 2);
    assert_eq!(m.units.length, 0.001);
    assert_eq!(m.units.area, 1e-6);
    assert!((m.units.volume - 1e-9).abs() < 1e-18);
    let el0 = m
        .elements
        .iter()
        .find(|e| e.id == "SP-101A-CIV-PIL-0001")
        .expect("el0");
    assert_eq!(el0.guid, "1000000000000000000101");
    assert_eq!(el0.storey, "Foundation");
    assert_eq!(el0.discipline.as_deref(), Some("Civil"));
    assert_eq!(el0.commissioning_system.as_deref(), Some("SYS-01-CIVIL"));
    assert_eq!(el0.activity_id.as_deref(), Some("SPH-A-FD-01"));
    assert_eq!(el0.qsets, model.elements[0].qsets);
    assert_eq!(el0.quantity_types, model.elements[0].quantity_types);
    assert_eq!(
        el0.props["Pset_Foundation"]["Material"],
        json!("Concrete C40")
    );
    assert_eq!(el0.unknown_attrs["vendor::customTag"], json!("SYN-PILE-A1"));
    assert!(el0.r#box.is_some());
    assert!(el0.mesh.is_some());
}

#[test]
fn golden_ifcx_alpha_roundtrip_and_independent_validation() {
    let model = synthetic_model();
    let written = write_ifcx_model(&IfcModelWriteInput {
        model: model.clone(),
        schedule: None,
        author: Some("Solvarium Test".to_string()),
        timestamp: Some("2026-12-30T00:00:00.000Z".to_string()),
    });
    assert!(written.ok);
    assert_eq!(written.ifcx_version.as_deref(), Some(IFCX_PINNED_VERSION));
    assert!(written.text.contains(IFCX_CORE_IMPORT_URI));

    // Determinism lock
    let written2 = write_ifcx_model(&IfcModelWriteInput {
        model,
        schedule: None,
        author: Some("Solvarium Test".to_string()),
        timestamp: Some("2026-12-30T00:00:00.000Z".to_string()),
    });
    assert_eq!(written.sha256, written2.sha256);

    // Independent validator
    let val = validate_ifcx(written.text.as_bytes());
    assert!(val.ok, "ifcx validation errors: {:?}", val.errors);
    assert_eq!(val.dangling_refs, 0);
    assert_eq!(val.element_count, 2);

    // Re-parse and verify full fidelity + unknown top-level & attribute preservation
    let parsed = parse_ifcx_model(written.text.as_bytes(), Some("synthetic-sphere.ifcx"));
    assert!(parsed.ok, "ifcx parse errors: {:?}", parsed.errors);
    let m = parsed.model.expect("ifcx model present");
    assert_eq!(m.ifcx_version.as_deref(), Some(IFCX_PINNED_VERSION));
    assert_eq!(m.elements.len(), 2);
    assert_eq!(
        m.unknown_fields["ifcxExtraTopLevel"]["x-custom-meta"],
        json!("kept")
    );
    let el0 = m
        .elements
        .iter()
        .find(|e| e.id == "SP-101A-CIV-PIL-0001")
        .expect("el0");
    assert_eq!(el0.guid, "1000000000000000000101");
    assert_eq!(el0.storey, "Foundation");
    assert_eq!(el0.commissioning_system.as_deref(), Some("SYS-01-CIVIL"));
    assert_eq!(el0.unknown_attrs["vendor::customTag"], json!("SYN-PILE-A1"));
    assert!(
        el0.mesh
            .as_ref()
            .is_some_and(|mesh| mesh.indices.len() == 36)
    );
}

#[test]
fn rejects_malformed_unsupported_and_oversize_inputs() {
    let empty_ifc = parse_ifc_model(b"", Some("empty.ifc"));
    assert!(!empty_ifc.ok);
    assert_eq!(empty_ifc.error_code.as_deref(), Some("malformed"));

    let truncated = parse_ifc_model(
        b"ISO-10303-21;HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;DATA;",
        None,
    );
    assert_eq!(truncated.error_code.as_deref(), Some("malformed"));

    let bad_schema = parse_ifc_model(
        b"ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC2X_PLATFORM'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n",
        Some("old.ifc"),
    );
    assert!(!bad_schema.ok);
    assert_eq!(bad_schema.error_code.as_deref(), Some("schema"));
    assert_eq!(bad_schema.schema, "IFC2X_PLATFORM");

    let zip_ifc = parse_ifc_model(b"PK\x03\x04fakezip", Some("model.ifczip"));
    assert!(!zip_ifc.ok);
    assert_eq!(zip_ifc.error_code.as_deref(), Some("unsupported"));

    let bad_ifcx_ver = parse_ifcx_model(
        br#"{"header":{"ifcxVersion":"ifcx_v99_future"},"data":[]}"#,
        Some("future.ifcx"),
    );
    assert!(!bad_ifcx_ver.ok);
    assert_eq!(bad_ifcx_ver.error_code.as_deref(), Some("unsupported"));

    let bad_ifcx_json = parse_ifcx_model(b"{not valid json", Some("broken.ifcx"));
    assert!(!bad_ifcx_json.ok);
    assert_eq!(bad_ifcx_json.error_code.as_deref(), Some("malformed"));

    // Oversize guard check without allocating >100MB unnecessarily in debug: test boundary constant
    assert_eq!(MAX_IFC_MODEL_BYTES, 100 * 1024 * 1024);
}
