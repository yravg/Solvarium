//! Core domain invariants: working-day calendars, RNG determinism, SLV1 IR/WBS/constraints,
//! SharedDictionaries, SourceEnvelope, and lossless SLV1 encode/decode/validate round-trips.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use serde_json::json;
use solvarium_core::{
    ActivityKind, ActivityStatus, Calendar, EnvelopeMeta, Mulberry32, SharedDictionaries,
    SlvActivity, SlvCalendar, SlvConstraint, SlvConstraintType, SlvDocument, SlvFormat,
    SlvLinkType, SlvProject, SlvRelationship, SlvWbsNode, SlvWbsStructure, SourceEnvelope,
    decode_slv, encode_slv, validate_slv,
};

#[test]
fn calendar_5day_weekends_and_exceptions_invariants() {
    let cal = Calendar::with_exceptions(
        "wd5",
        "Standard 5d",
        [true, true, true, true, true, false, false],
        0,
        120,
        &[2], // Wednesday day 2 is a holiday
        &[5], // Saturday day 5 is an overtime workday
    );
    assert!(cal.has_exceptions());
    // Day 2 is non-working -> snap_start snaps to 3
    assert!(!cal.is_work[2]);
    assert_eq!(cal.snap_start(2, 1), 3);
    // Day 5 (Saturday) is overridden as working
    assert!(cal.is_work[5]);
    // Day 6 (Sunday) is non-working
    assert!(!cal.is_work[6]);
    assert_eq!(cal.snap_start(6, 1), 7);

    // Mon(0) + 5 working days: 0(Mon), 1(Tue), [2 holiday], 3(Thu), 4(Fri), 5(Sat work) -> finishes at 6
    let finish = cal.add_work(0, 5);
    assert_eq!(finish, 6);
    assert_eq!(cal.wd_between(0, finish), 5);
}

#[test]
fn calendar_add_and_max_start_roundtrip_on_working_days() {
    let cal = Calendar::new(
        "wd5",
        "Standard 5d",
        [true, true, true, true, true, false, false],
        0,
        200,
    );
    for start in [0_i64, 1, 4, 7, 14, 21] {
        for dur in [1_i64, 3, 5, 10, 22] {
            let end = cal.add_work(start, dur);
            assert_eq!(cal.wd_between(start, end), dur);
            let back = cal.max_start_for_finish(end, dur);
            assert_eq!(back, cal.snap_start(start, dur));
        }
    }
}

#[test]
fn mulberry32_is_deterministic_and_bounded() {
    let mut a = Mulberry32::new(2026);
    let mut b = Mulberry32::new(2026);
    let mut c = Mulberry32::new(2027);
    let mut same_as_c = 0;
    for _ in 0..1000 {
        let va = a.next_f64();
        let vb = b.next_f64();
        let vc = c.next_f64();
        assert_eq!(va.to_bits(), vb.to_bits());
        assert!((0.0..1.0).contains(&va));
        if va.to_bits() == vc.to_bits() {
            same_as_c += 1;
        }
    }
    assert!(same_as_c < 5);
}

#[test]
fn slv_document_wbs_constraints_and_codec_roundtrip() {
    let mut proj = SlvProject::default();
    proj.header.id = "PRJ-CORE-01".to_string();
    proj.header.name = "Clean-Room Core Integration Fixture".to_string();
    proj.calendars.push(SlvCalendar {
        id: "wd5".to_string(),
        name: "Standard 5d".to_string(),
        ..SlvCalendar::default()
    });
    proj.wbs_structures.push(SlvWbsStructure {
        id: "WBS-DEFAULT".to_string(),
        name: "Default WBS".to_string(),
        is_primary: true,
        nodes: vec![SlvWbsNode {
            id: "W1".to_string(),
            code: "1".to_string(),
            name: "Phase 1".to_string(),
            parent_id: None,
            ..SlvWbsNode::default()
        }],
    });
    proj.activities.push(SlvActivity {
        id: "A1".to_string(),
        name: "Start Milestone".to_string(),
        kind: ActivityKind::StartMilestone,
        status: ActivityStatus::NotStart,
        wbs_id: Some("W1".to_string()),
        calendar_id: "wd5".to_string(),
        orig_dur_min: 0,
        rem_dur_min: 0,
        primary_constraint: Some(SlvConstraint {
            constraint_type: SlvConstraintType::StartOnOrAfter,
            timestamp_min: Some(29_459_520),
        }),
        ..SlvActivity::default()
    });
    proj.activities.push(SlvActivity {
        id: "A2".to_string(),
        name: "Civil Foundation".to_string(),
        kind: ActivityKind::default(),
        status: ActivityStatus::NotStart,
        wbs_id: Some("W1".to_string()),
        calendar_id: "wd5".to_string(),
        orig_dur_min: 5 * 480,
        rem_dur_min: 5 * 480,
        ..SlvActivity::default()
    });
    proj.relationships.push(SlvRelationship {
        pred_id: "A1".to_string(),
        succ_id: "A2".to_string(),
        link_type: SlvLinkType::Fs,
        lag_min: 480,
        ..SlvRelationship::default()
    });

    let mut doc = SlvDocument::from_project(proj, SlvFormat::Json);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Json,
            encoding: "utf-8".to_string(),
            origin_version: "1.0".to_string(),
            original_filename: Some("clean-room-fixture.json".to_string()),
        },
        raw_json: Some(json!({ "synthetic": true })),
        ..SourceEnvelope::default()
    });
    assert!(doc.envelope.as_ref().unwrap().has_payload());

    let bytes = encode_slv(&doc).expect("encode_slv");
    let report = validate_slv(&bytes);
    assert!(report.valid, "validate_slv errors: {:?}", report.errors);

    let decoded = decode_slv(&bytes).expect("decode_slv");
    assert_eq!(decoded.project.header.id, "PRJ-CORE-01");
    assert_eq!(decoded.project.activities.len(), 2);
    assert_eq!(decoded.project.relationships.len(), 1);
    assert_eq!(decoded.project.wbs_structures.len(), 1);
    assert!(decoded.envelope.is_some());
}

#[test]
fn shared_dictionaries_defaults_and_roundtrip_invariants() {
    let dicts = SharedDictionaries::default();
    let json = serde_json::to_string(&dicts).expect("serialize SharedDictionaries");
    let back: SharedDictionaries = serde_json::from_str(&json).expect("deserialize");
    assert_eq!(back.calendars.len(), dicts.calendars.len());
    assert_eq!(back.resources.len(), dicts.resources.len());
}
