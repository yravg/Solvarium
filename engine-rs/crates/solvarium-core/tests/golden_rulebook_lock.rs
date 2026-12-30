use serde_json::json;
use solvarium_core::rulebook::{
    CreditRuleDef, CreditStepDef, NormRowInput, RiskDurationRangeDef, RiskEventDef,
    RiskTemplateDef, RulebookActivityInput, RulebookBookDef, RulebookBundle, RulebookFragnetDef,
    RulebookState, WbsTemplateOptions, WbsTemplateRow, apply_norm_durations_to_activities,
    apply_wbs_template, compute_norm_duration, validate_and_merge_rulebook,
};

#[test]
fn weld_crew_daily_rate_and_manhours() {
    let r2 = compute_norm_duration(1086.9, Some(14.0), 2.0, Some(10.0), Some(11.0));
    assert_eq!(r2.status, "computed");
    assert_eq!(r2.duration_days, Some(39));
    assert_eq!(r2.manhours, Some(8580.0));

    let r1 = compute_norm_duration(1086.9, Some(14.0), 1.0, Some(10.0), Some(11.0));
    assert_eq!(r1.duration_days, Some(78));
    assert_eq!(r1.manhours, Some(8580.0));

    let r3 = compute_norm_duration(1086.9, Some(14.0), 3.0, Some(10.0), Some(11.0));
    assert_eq!(r3.duration_days, Some(26));
    assert_eq!(r3.manhours, Some(8580.0));
}

#[test]
fn pile_spread_computes_without_hours_per_day() {
    let r = compute_norm_duration(5.0, Some(2.0), 1.0, None, None);
    assert_eq!(r.status, "computed");
    assert_eq!(r.duration_days, Some(3));
    assert_eq!(r.manhours, None);
}

#[test]
fn open_norm_slot_non_panicking_then_filled() {
    let open = compute_norm_duration(312.5, None, 1.0, None, None);
    assert_eq!(open.status, "open_norm");
    assert_eq!(open.duration_days, None);

    let acts = vec![
        RulebookActivityInput {
            id: "A-WELD".into(),
            duration: 10,
            quantity: Some(1086.9),
            norm_key: Some("WELD_CRW".into()),
            crews: Some(2.0),
            hours_per_day: None,
            crew_size: None,
            unit: Some("m2".into()),
        },
        RulebookActivityInput {
            id: "A-PILE".into(),
            duration: 1,
            quantity: Some(5.0),
            norm_key: Some("PILE_SPD".into()),
            crews: Some(1.0),
            hours_per_day: None,
            crew_size: None,
            unit: Some("piles".into()),
        },
        RulebookActivityInput {
            id: "A-CONC".into(),
            duration: 15,
            quantity: Some(312.5),
            norm_key: Some("CONC_GNG".into()),
            crews: Some(1.0),
            hours_per_day: None,
            crew_size: None,
            unit: Some("m3".into()),
        },
    ];

    let norms_open = vec![
        NormRowInput {
            key: "WELD_CRW".into(),
            rate_per_day: Some(14.0),
            unit: Some("m2/day".into()),
            crews: Some(2.0),
            crew_size: Some(11.0),
            hours_per_day: Some(10.0),
            source_kind: Some("benchmark_assumption".into()),
        },
        NormRowInput {
            key: "PILE_SPD".into(),
            rate_per_day: Some(2.0),
            unit: Some("piles/day".into()),
            crews: Some(1.0),
            crew_size: None,
            hours_per_day: None,
            source_kind: Some("benchmark".into()),
        },
        NormRowInput {
            key: "CONC_GNG".into(),
            rate_per_day: None,
            unit: Some("m3/day".into()),
            crews: Some(1.0),
            crew_size: None,
            hours_per_day: None,
            source_kind: Some("default".into()),
        },
    ];

    let res1 = apply_norm_durations_to_activities(&acts, &norms_open);
    assert_eq!(res1.updated_count, 2);
    assert_eq!(res1.open_norm_count, 1);
    assert_eq!(res1.activities[0].after_duration, 39);
    assert_eq!(res1.activities[0].manhours, Some(8580.0));
    assert_eq!(res1.activities[1].after_duration, 3);
    assert_eq!(res1.activities[1].manhours, None);
    assert_eq!(res1.activities[2].status, "open_norm");
    assert_eq!(res1.activities[2].after_duration, 15);
    assert!(!res1.activities[2].changed);

    let mut norms_filled = norms_open;
    norms_filled[2].rate_per_day = Some(25.0);
    let res2 = apply_norm_durations_to_activities(&acts, &norms_filled);
    assert_eq!(res2.updated_count, 3);
    assert_eq!(res2.open_norm_count, 0);
    assert_eq!(res2.activities[2].status, "computed");
    assert_eq!(res2.activities[2].after_duration, 13);
    assert!(res2.activities[2].changed);
}

#[test]
fn wbs_template_preserves_codes_replace_and_branch() {
    let fpu_rows = vec![
        WbsTemplateRow {
            code: "FPU3D".into(),
            name: "FPU 3D EPCC".into(),
            parent: None,
        },
        WbsTemplateRow {
            code: "FPU3D.E".into(),
            name: "Engineering".into(),
            parent: Some("FPU3D".into()),
        },
    ];
    let sph_rows = vec![
        WbsTemplateRow {
            code: "1".into(),
            name: "Sphere Tank Project".into(),
            parent: None,
        },
        WbsTemplateRow {
            code: "1.3".into(),
            name: "Construction".into(),
            parent: Some("1".into()),
        },
        WbsTemplateRow {
            code: "1.3.1.3.2.1".into(),
            name: "Sphere shell".into(),
            parent: Some("1.3".into()),
        },
    ];
    let jet_rows = vec![
        WbsTemplateRow {
            code: "CTJ".into(),
            name: "Coal Terminal Jetty".into(),
            parent: None,
        },
        WbsTemplateRow {
            code: "CTJ.C.MJ".into(),
            name: "Main Jetty".into(),
            parent: Some("CTJ".into()),
        },
    ];
    let plt_rows = vec![
        WbsTemplateRow {
            code: "PXY".into(),
            name: "Platform X + Y".into(),
            parent: None,
        },
        WbsTemplateRow {
            code: "PXY.02".into(),
            name: "Yard construction".into(),
            parent: Some("PXY".into()),
        },
    ];

    for (rows, expected_code) in [
        (&fpu_rows, "FPU3D.E"),
        (&sph_rows, "1.3.1.3.2.1"),
        (&jet_rows, "CTJ.C.MJ"),
        (&plt_rows, "PXY.02"),
    ] {
        let rep = apply_wbs_template(
            &[],
            rows,
            &WbsTemplateOptions {
                mode: "replace".into(),
                parent_code: None,
                code_prefix: None,
            },
        );
        assert!(rep.ok);
        assert!(rep.phases.iter().any(|p| p.code == expected_code));
    }

    let base = apply_wbs_template(
        &[],
        &fpu_rows,
        &WbsTemplateOptions {
            mode: "replace".into(),
            parent_code: None,
            code_prefix: None,
        },
    );
    let branched = apply_wbs_template(
        &base.phases,
        &plt_rows,
        &WbsTemplateOptions {
            mode: "branch".into(),
            parent_code: Some("FPU3D".into()),
            code_prefix: None,
        },
    );
    assert!(branched.ok);
    assert_eq!(branched.phases.len(), 4);
    assert_eq!(
        branched
            .phases
            .iter()
            .find(|p| p.code == "PXY")
            .and_then(|p| p.parent.as_deref()),
        Some("FPU3D")
    );

    let dup_branch = apply_wbs_template(
        &branched.phases,
        &plt_rows,
        &WbsTemplateOptions {
            mode: "branch".into(),
            parent_code: Some("FPU3D".into()),
            code_prefix: None,
        },
    );
    assert!(dup_branch.ok);
    assert_eq!(dup_branch.phases.len(), 6);
    assert_eq!(
        dup_branch.code_map.get("PXY").map(String::as_str),
        Some("B2-PXY")
    );
    assert_eq!(
        dup_branch.code_map.get("PXY.02").map(String::as_str),
        Some("B2-PXY.02")
    );
}

#[test]
fn credit_rule_validation_and_idempotent_bundle_merge() {
    let bad_bundle = RulebookBundle {
        code: Some("SOLV-EPCC-RB".into()),
        name: Some("EPCC & Offshore Reference Rule Book".into()),
        books: vec![],
        fragnets: vec![],
        rules_of_credit: vec![CreditRuleDef {
            key: "sphere shell".into(),
            name: Some("Sphere shell".into()),
            steps: vec![
                CreditStepDef {
                    name: "erect".into(),
                    w: 40.0,
                },
                CreditStepDef {
                    name: "weld".into(),
                    w: 40.0,
                },
            ],
            source_kind: Some("benchmark".into()),
            source_note: None,
        }],
        risk_template: None,
    };
    let bad_res = validate_and_merge_rulebook(&RulebookState::default(), &bad_bundle);
    assert!(!bad_res.ok);
    assert!(bad_res.errors.iter().any(|e| e.contains("expected 100")));

    let good_bundle = RulebookBundle {
        code: Some("SOLV-EPCC-RB".into()),
        name: Some("EPCC & Offshore Reference Rule Book".into()),
        books: vec![
            RulebookBookDef {
                code: "EPCC-CREDIT".into(),
                name: Some("Rules of Credit".into()),
                kind: "credit".into(),
                version: Some(1),
                organisation: Some("Solvarium Reference".into()),
                source_kind: Some("benchmark".into()),
                source_note: None,
                rows: vec![
                    json!({ "key": "SPHERE_SHELL", "value": "column erection 10, petal aligning 40, welding & radiography 30, hydrotest 5, finishing 15", "sourceKind": "benchmark" }),
                ],
            },
            RulebookBookDef {
                code: "EPCC-RISK".into(),
                name: Some("Risk & Monte Carlo Template".into()),
                kind: "risk".into(),
                version: Some(1),
                organisation: Some("Solvarium Reference".into()),
                source_kind: Some("benchmark_assumption".into()),
                source_note: None,
                rows: vec![
                    json!({ "key": "RISK-01", "value": "Compressor vendor delay: 30%, 20-60 wd", "sourceKind": "benchmark_assumption" }),
                ],
            },
        ],
        fragnets: vec![RulebookFragnetDef {
            id: "epcc-jetty-axis".into(),
            name: "Jetty axis piling and pile cap".into(),
            version: Some(1),
            phase: Some("Construction / Main jetty".into()),
            source_kind: Some("benchmark".into()),
            source_note: None,
            items: vec![
                json!({ "id": "C-MJ-19-PIL", "name": "Drive 5 steel pipe piles", "dur": 3, "preds": [], "sourceKind": "benchmark" }),
            ],
            resources: vec![],
            tie_in: None,
        }],
        rules_of_credit: vec![CreditRuleDef {
            key: "sphere shell".into(),
            name: Some("Sphere shell".into()),
            steps: vec![
                CreditStepDef {
                    name: "column erection".into(),
                    w: 10.0,
                },
                CreditStepDef {
                    name: "petal aligning".into(),
                    w: 40.0,
                },
                CreditStepDef {
                    name: "welding & radiography".into(),
                    w: 30.0,
                },
                CreditStepDef {
                    name: "hydrotest".into(),
                    w: 5.0,
                },
                CreditStepDef {
                    name: "finishing".into(),
                    w: 15.0,
                },
            ],
            source_kind: Some("benchmark".into()),
            source_note: None,
        }],
        risk_template: Some(RiskTemplateDef {
            iterations: Some(3000),
            distribution: Some("tri".into()),
            source_kind: Some("benchmark_assumption".into()),
            source_note: None,
            duration_ranges: vec![RiskDurationRangeDef {
                bucket: "Engineering".into(),
                wbs: "FPU3D.E.*".into(),
                min_pct: -10.0,
                max_pct: 30.0,
                source_kind: Some("benchmark_assumption".into()),
            }],
            risk_events: vec![RiskEventDef {
                id: "RISK-01".into(),
                name: "Compressor vendor delay".into(),
                probability_pct: 30.0,
                impact_min_wd: 20.0,
                impact_ml_wd: Some(40.0),
                impact_max_wd: 60.0,
                wbs: Some("FPU3D.P.LL".into()),
                source_kind: Some("benchmark_assumption".into()),
            }],
        }),
    };

    let m1 = validate_and_merge_rulebook(&RulebookState::default(), &good_bundle);
    assert!(m1.ok, "errors: {:?}", m1.errors);
    assert_eq!(m1.stats.books_added, 2);
    assert_eq!(m1.stats.fragnets_added, 1);
    assert_eq!(m1.stats.credit_rules_merged, 1);
    assert_eq!(m1.stats.risk_ranges_merged, 1);
    assert_eq!(m1.stats.risk_events_merged, 1);

    let m2 = validate_and_merge_rulebook(&m1.state, &good_bundle);
    assert!(m2.ok);
    assert_eq!(m2.state, m1.state);
    assert_eq!(m2.stats.books_added, 0);
    assert_eq!(m2.stats.books_updated, 2);
    assert_eq!(m2.stats.fragnets_added, 0);
    assert_eq!(m2.stats.fragnets_updated, 1);
}
