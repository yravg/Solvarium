//! Self-contained `.slv` (`SLV1`) round-trip tests preserving:
//! - IFC STEP & IFCX raw source bytes + SHA-256 + unknown fields
//! - Embedded `ir/bim_model.json` snapshot (reopenable offline with zero source files)
//! - Embedded `ir/rulebook_controls.json` (Rule Book + all 6 controls: exclusions, checks, links,
//!   baselines, Monte Carlo criticality + float, area/deck vs commissioning system views)
//! - Full backward compatibility with legacy `SLV1` archives lacking those optional entries.

use serde_json::json;
use solvarium_core::{
    SlvDocument, SlvFormat, SlvProject, decode_slv, detect_format_and_encoding, encode_slv,
    source_envelope::{EnvelopeMeta, SourceEnvelope},
    validate_slv,
};

#[test]
fn slv_roundtrip_preserves_ifcx_bim_model_rulebook_and_six_controls() {
    let mut doc = SlvDocument::from_project(SlvProject::default(), SlvFormat::Ifcx);
    doc.project.header.name = "Synthetic FPU 4D".to_string();

    let bim_snapshot = json!({
        "format": "ifcx",
        "schema": "ifcx_alpha",
        "ifcxVersion": "ifcx_alpha",
        "sourceFile": "fpu.ifcx",
        "sourceSha256": "deadbeef",
        "units": { "length": 1.0, "area": 1.0, "volume": 1.0, "weight": 1000.0 },
        "elements": [
            {
                "id": "FPU-TOP-STR-001",
                "guid": "1000000000000000000201",
                "cls": "IfcColumn",
                "name": "Topsides Main Deck Column",
                "storey": "Main Deck",
                "discipline": "Structure",
                "commissioningSystem": "SYS-TOP-01",
                "unknownAttrs": { "custom::rev": "R2" }
            }
        ]
    });
    let rb_controls = json!({
        "rulebook": {
            "id": "SOLV-EPCC-RB",
            "norms": [{ "code": "WELD_CRW", "rate": 14.0, "source": "Benchmark" }],
            "creditRules": [{ "code": "RC-WELD", "steps": [20, 40, 40] }]
        },
        "exclusions": [
            { "elementId": "CLR-BOX-01", "category": "Clearance Envelope", "reason": "Non-installable clash zone", "count": 1 }
        ],
        "reconciliation": { "parentCount": 21, "countedElements": 20, "excludedElements": 1, "delta": 0 },
        "completeness": { "scorePct": 100, "missing": [] },
        "links": {
            "byElementId": { "FPU-TOP-STR-001": "FPU-STR-01" },
            "unmatchedElements": [],
            "unmatchedActivities": []
        },
        "baselines": { "activeSlot": "BL1", "lateActivityIds": ["FPU-STR-01"] },
        "criticality": {
            "byActivityId": { "FPU-STR-01": { "ci": 0.78, "totalFloat": 3, "floatNotSafe": true } }
        },
        "views": {
            "groupingMode": "commissioning_system",
            "overlayMode": "mc_criticality"
        }
    });

    doc.bim_model = Some(bim_snapshot.clone());
    doc.rulebook_controls = Some(rb_controls.clone());
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Ifcx,
            encoding: "utf-8".to_string(),
            origin_version: "ifcx_alpha".to_string(),
            original_filename: Some("fpu.ifcx".to_string()),
        },
        ifcx_text: Some(r#"{"header":{"ifcxVersion":"ifcx_alpha"},"data":[]}"#.to_string()),
        source_sha256: Some("deadbeef".to_string()),
        unknown_fields: Some(json!({ "x-origin-tool": "synthetic" })),
        ..SourceEnvelope::default()
    });

    let bytes = encode_slv(&doc).expect("encode slv");
    let report = validate_slv(&bytes);
    assert!(report.valid, "errors: {:?}", report.errors);
    assert!(report.has_source_envelope);

    let decoded = decode_slv(&bytes).expect("decode slv");
    assert_eq!(decoded.bim_model, Some(bim_snapshot));
    assert_eq!(decoded.rulebook_controls, Some(rb_controls));
    let env = decoded.envelope.expect("envelope");
    assert_eq!(env.meta.source_format, SlvFormat::Ifcx);
    assert!(env.ifcx_text.as_deref().unwrap().contains("ifcx_alpha"));
    assert_eq!(env.source_sha256.as_deref(), Some("deadbeef"));
    assert_eq!(
        env.unknown_fields,
        Some(json!({ "x-origin-tool": "synthetic" }))
    );
}

#[test]
fn detect_format_recognizes_ifcx_and_legacy_slv_remains_compatible() {
    let ifcx_bytes = br#"{"header":{"ifcxVersion":"ifcx_alpha"},"imports":[],"data":[]}"#;
    let det = detect_format_and_encoding(ifcx_bytes);
    assert_eq!(det.format, SlvFormat::Ifcx);
    assert_eq!(det.confidence, "exact");

    // Legacy SLV1 document without bim_model or rulebook_controls still encodes/decodes cleanly
    let legacy = SlvDocument::from_project(SlvProject::default(), SlvFormat::Slv);
    let bytes = encode_slv(&legacy).expect("encode legacy");
    let decoded = decode_slv(&bytes).expect("decode legacy");
    assert!(decoded.bim_model.is_none());
    assert!(decoded.rulebook_controls.is_none());
}
