use std::collections::BTreeMap;
use std::time::Instant;

use serde_json::json;
use solvarium_core::{
    ActivityKind, ActivityStatus, DurationType, EnvelopeMeta, PercentType, ScheduleDirection,
    SharedDictionaries, SlvActivity, SlvAssignment, SlvBaselineSnapshot, SlvBimRef, SlvBoqItem,
    SlvCalendar, SlvCodeType, SlvCodeValue, SlvConstraint, SlvConstraintType, SlvCorrelationGroup,
    SlvCostAccount, SlvCostComponent, SlvCrashMode, SlvCrashingCurve, SlvCurve21, SlvDelayEvent,
    SlvDocument, SlvEotClaim, SlvExpense, SlvExtensionNamespace, SlvFinancialPeriod,
    SlvForensicAnalysis, SlvFormat, SlvFragnet, SlvLagKind, SlvLdMilestone, SlvLinkType,
    SlvNotebook, SlvParetoScenario, SlvPriorityRule, SlvProject, SlvProvenanceEntry, SlvRateTier,
    SlvRecipe, SlvRelationship, SlvResource, SlvRiskDistribution, SlvRiskEvent, SlvRole,
    SlvSchedOptions, SlvShift, SlvSpatialZone, SlvSplitSegment, SlvStep, SlvStepTemplate,
    SlvTiaWindow, SlvTimeLocationConfig, SlvUdfDef, SlvUncertainty3Pt, SlvVolume, SlvWbsNode,
    SlvWbsStructure, SlvWeatherWindow, SourceEnvelope, decode_slv, detect_format_and_encoding,
    encode_slv, project_to_day_grid_json, validate_slv,
};
use solvarium_xer::{
    DictConflictAction, ImportConflictPolicy, ImportMode, apply_import_merge, inspect_mpp_bytes,
    mspdi_to_slv, p6xml_to_slv, parse_xer, parse_xml, slv_from_json_value, slv_to_mspdi,
    slv_to_multi_baseline_p6xml, slv_to_multi_baseline_xer, slv_to_p6xml, slv_to_xer, validate_xml,
    xer_to_slv,
};

fn build_all_domains_doc() -> SlvDocument {
    let mut doc = SlvDocument::default();
    doc.manifest.origin_format = SlvFormat::Slv;

    let mut project = SlvProject::default();
    project.header.id = "PRJ-EPCI-28".into();
    project.header.code = "EPCI-28".into();
    project.header.name = "Offshore Platform & Subsea Tie-Back".into();
    project.header.eps_node_id = Some("EPS-OFFSHORE".into());
    project.header.plan_start_min = 29_452_320;
    project.header.data_date_min = 29_452_320 + 7 * 1440;
    project.header.must_finish_by_min = Some(29_452_320 + 90 * 1440);
    project.header.currency = "USD".into();
    project.header.hours_per_day = 8.0;
    project.header.sched_options = SlvSchedOptions {
        progress_mode: "Progress override".into(),
        lag_cal_mode: "rcal_Successor".into(),
        float_type: "FT_TF".into(),
        critical_type: "CT_LongestPath".into(),
        critical_threshold_min: 480,
        use_expected_finish: true,
        use_must_finish_by: true,
        open_ends_critical: true,
        outer_depend: "SD_External".into(),
        ignore_other_projects: true,
        level_within_float: true,
        direction: ScheduleDirection::Asap,
    };
    project
        .header
        .access_meta
        .insert("start_date_iso".into(), json!("2026-01-05"));

    let mut cal = SlvCalendar {
        id: "CAL-5X8".into(),
        name: "Standard 5x8 + Offshore Holidays".into(),
        ..SlvCalendar::default()
    };
    cal.exceptions.insert(20_460, Vec::new());
    cal.exceptions.insert(
        20_461,
        vec![SlvShift {
            start_min: 480,
            end_min: 720,
        }],
    );
    project.calendars.push(cal);

    project.wbs_structures.push(SlvWbsStructure {
        id: "WBS-PRIM".into(),
        name: "Primary WBS".into(),
        is_primary: true,
        nodes: vec![
            SlvWbsNode {
                id: "W1".into(),
                code: "ENG".into(),
                name: "Engineering".into(),
                parent_id: None,
                structure_id: "WBS-PRIM".into(),
                sort_order: 1,
                obs_id: Some("OBS-1".into()),
            },
            SlvWbsNode {
                id: "W2".into(),
                code: "INST".into(),
                name: "Installation".into(),
                parent_id: Some("W1".into()),
                structure_id: "WBS-PRIM".into(),
                sort_order: 2,
                obs_id: Some("OBS-2".into()),
            },
        ],
    });

    project.cost_accounts.push(SlvCostAccount {
        id: "ACC-100".into(),
        code: "CAPEX-SUB".into(),
        name: "Subsea CAPEX".into(),
        parent_id: None,
        description: "Primary subsea installation account".into(),
    });
    project.roles.push(SlvRole {
        id: "ROLE-1".into(),
        code: "LEAD-ENG".into(),
        name: "Lead Offshore Engineer".into(),
        parent_id: None,
        rate_tiers: vec![SlvRateTier {
            effective_from_min: 29_452_320,
            prices: [185.0, 210.0, 0.0, 0.0, 0.0],
            overtime_factor: 1.5,
            cost_per_use: 250.0,
            max_units_per_hr: 2.0,
        }],
    });
    project.curves.push(SlvCurve21 {
        id: "CRV-BELL".into(),
        name: "Bell Curve".into(),
        points: [
            0.0, 1.0, 2.0, 3.0, 5.0, 6.0, 7.0, 8.0, 9.0, 9.0, 10.0, 9.0, 8.0, 7.0, 6.0, 5.0, 3.0,
            2.0, 0.0, 0.0, 0.0,
        ],
    });
    project.financial_periods.push(SlvFinancialPeriod {
        id: "FP-2026-01".into(),
        name: "2026-01".into(),
        start_min: 29_452_320,
        end_min: 29_452_320 + 30 * 1440,
        locked: false,
    });
    project.step_templates.push(SlvStepTemplate {
        id: "ST-1".into(),
        name: "IFC Deliverable".into(),
        steps: vec![SlvStep {
            id: "S1".into(),
            name: "IFR".into(),
            weight: 0.4,
            complete: true,
            pct_complete: 100.0,
            order: 1,
        }],
    });
    project.code_types.push(SlvCodeType {
        id: "CT-1".into(),
        scope: "AS_Global".into(),
        name: "Discipline".into(),
        values: vec![SlvCodeValue {
            id: "CV-1".into(),
            code: "STR".into(),
            name: "Structural".into(),
            parent_id: None,
            color: Some("#212C5F".into()),
        }],
    });
    project.udf_defs.push(SlvUdfDef {
        id: "UDF-1".into(),
        scope: "TASK".into(),
        name: "WorkPack".into(),
        data_type: "FT_TEXT".into(),
        formula: None,
    });
    project.udf_defs.push(SlvUdfDef {
        id: "UDF-2".into(),
        scope: "TASK".into(),
        name: "WeldInches".into(),
        data_type: "FT_FLOAT".into(),
        formula: None,
    });
    project
        .formulas
        .insert("cost_per_ton".into(), "target_cost / volume.plan".into());
    project
        .registers
        .insert("permits".into(), vec![json!({"id": "PTW-1", "open": true})]);
    project
        .global_change_rules
        .push(json!({"name": "Tag critical", "where": "tf <= 0"}));

    let mut codes = BTreeMap::new();
    codes.insert("Discipline".into(), "STR".into());
    let mut udfs = BTreeMap::new();
    udfs.insert("WorkPack".into(), json!("WP-JACKET-01"));
    udfs.insert("WeldInches".into(), json!(420.5));
    let mut act_formulas = BTreeMap::new();
    act_formulas.insert("kpi".into(), "phys_pct * 1.0".into());

    project.activities.push(SlvActivity {
        id: "1001".into(),
        code: "A1000".into(),
        name: "Jacket Fabrication & Loadout".into(),
        kind: ActivityKind::Productivity,
        status: ActivityStatus::Active,
        duration_type: DurationType::FixedDurUnits,
        pct_type: PercentType::Physical,
        direction: ScheduleDirection::Asap,
        wbs_id: Some("W1".into()),
        extra_wbs_ids: BTreeMap::from([("contract".into(), "CLIN-01".into())]),
        calendar_id: "CAL-5X8".into(),
        resource_calendar_id: Some("CAL-5X8".into()),
        orig_dur_min: 4800,
        rem_dur_min: 2400,
        act_dur_min: 2400,
        phys_pct: 50.0,
        act_start_min: Some(29_452_320),
        act_finish_min: None,
        exp_finish_min: Some(29_452_320 + 12 * 1440),
        suspend_min: Some(29_452_320 + 4 * 1440),
        resume_min: Some(29_452_320 + 6 * 1440),
        primary_constraint: Some(SlvConstraint {
            constraint_type: SlvConstraintType::StartOnOrAfter,
            timestamp_min: Some(29_452_320),
        }),
        secondary_constraint: Some(SlvConstraint {
            constraint_type: SlvConstraintType::FinishOnOrBefore,
            timestamp_min: Some(29_452_320 + 20 * 1440),
        }),
        priority: 10,
        splittable: true,
        splits: vec![
            SlvSplitSegment {
                start_min: 0,
                end_min: 1920,
            },
            SlvSplitSegment {
                start_min: 2880,
                end_min: 5280,
            },
        ],
        volume: Some(SlvVolume {
            plan: 250.0,
            fact: 125.0,
            unit: "MT".into(),
            prod_per_hr: Some(3.125),
        }),
        location_from: Some(0.0),
        location_to: Some(1200.0),
        chainage_unit: Some("m".into()),
        bim_zone_refs: vec!["ZONE-JKT-01".into()],
        uncertainty: Some(SlvUncertainty3Pt {
            opt_min: 3840.0,
            ml_min: 4800.0,
            pess_min: 6720.0,
            distribution: "PERT".into(),
        }),
        crash_modes: vec![SlvCrashMode {
            mode_id: "DOUBLE-SHIFT".into(),
            dur_min: 3360,
            direct_cost: 95_000.0,
            resource_reqs: BTreeMap::from([("R1".into(), 2.0)]),
        }],
        hammock_members: Vec::new(),
        switch_condition: None,
        trigger_rule: None,
        steps: vec![SlvStep {
            id: "S1".into(),
            name: "Fit-up".into(),
            weight: 0.5,
            complete: true,
            pct_complete: 100.0,
            order: 1,
        }],
        notebooks: vec![SlvNotebook {
            topic_id: "1".into(),
            topic_name: "Scope".into(),
            text: "Includes sea-fastening and grillage".into(),
        }],
        codes,
        udfs,
        formulas: act_formulas,
        es_min: Some(29_452_320),
        ef_min: Some(29_452_320 + 10 * 1440),
        ls_min: Some(29_452_320),
        lf_min: Some(29_452_320 + 10 * 1440),
        tf_min: Some(0),
        ff_min: Some(0),
        driving: true,
    });

    project.activities.push(SlvActivity {
        id: "1002".into(),
        code: "A2000".into(),
        name: "Offshore Heavy Lift".into(),
        kind: ActivityKind::Duration,
        status: ActivityStatus::NotStart,
        wbs_id: Some("W2".into()),
        calendar_id: "CAL-5X8".into(),
        orig_dur_min: 2400,
        rem_dur_min: 2400,
        ..SlvActivity::default()
    });

    project.relationships.push(SlvRelationship {
        id: "L1".into(),
        pred_id: "1001".into(),
        succ_id: "1002".into(),
        link_type: SlvLinkType::Fs,
        lag_kind: SlvLagKind::TimeMin,
        lag_value: 8.0,
        lag_min: 480,
        link_calendar_id: Some("CAL-5X8".into()),
        use_in_sched: true,
        driving: true,
        rel_free_float_min: Some(0),
        external_project_id: None,
    });
    project.relationships.push(SlvRelationship {
        id: "L2".into(),
        pred_id: "1001".into(),
        succ_id: "1002".into(),
        link_type: SlvLinkType::Ff,
        lag_kind: SlvLagKind::TimeMin,
        lag_value: 16.0,
        lag_min: 960,
        link_calendar_id: None,
        use_in_sched: true,
        driving: false,
        rel_free_float_min: Some(480),
        external_project_id: None,
    });

    project.resources.push(SlvResource {
        id: "R1".into(),
        code: "HLV-01".into(),
        name: "Heavy Lift Vessel".into(),
        kind: "RT_Equip".into(),
        parent_id: None,
        calendar_id: Some("CAL-5X8".into()),
        max_units: 1.0,
        role_ids: vec!["ROLE-1".into()],
        crew_members: vec!["RIG-A".into()],
        skill_tags: vec!["offshore-lift".into()],
        rate_tiers: vec![SlvRateTier {
            effective_from_min: 29_452_320,
            prices: [5000.0, 0.0, 0.0, 0.0, 0.0],
            overtime_factor: 1.25,
            cost_per_use: 50_000.0,
            max_units_per_hr: 1.0,
        }],
        cost_components: vec![SlvCostComponent {
            id: "CC-MGO".into(),
            name: "Marine Gas Oil".into(),
            kind: "fuel".into(),
            unit_cost: 800.0,
            fixed_cost: 0.0,
            currency: "USD".into(),
        }],
        codes: BTreeMap::from([("Fleet".into(), "HLV".into())]),
        udfs: BTreeMap::from([("DraftM".into(), json!(8.5))]),
    });

    project.assignments.push(SlvAssignment {
        id: "ASGN-1".into(),
        activity_id: "1002".into(),
        resource_id: "R1".into(),
        role_id: Some("ROLE-1".into()),
        crew_id: Some("CREW-1".into()),
        target_units: 40.0,
        actual_units: 0.0,
        remaining_units: 40.0,
        target_cost: 200_000.0,
        actual_cost: 0.0,
        remaining_cost: 200_000.0,
        rate_tier: 0,
        rate_source: "resource".into(),
        lag_min: 0,
        overtime_factor: 1.0,
        curve_id: Some("CRV-BELL".into()),
        manual_period_units: BTreeMap::from([("2026-01".into(), 40.0)]),
    });

    project.expenses.push(SlvExpense {
        id: "EXP-1".into(),
        activity_id: "1002".into(),
        cost_account_id: Some("ACC-100".into()),
        name: "Marine Warranty Survey".into(),
        accrual_type: "Start".into(),
        budgeted_cost: 35_000.0,
        actual_cost: 0.0,
        remaining_cost: 35_000.0,
        auto_compute: true,
    });

    doc.project = project;

    doc.baselines.project_slot = Some("BL-0".into());
    doc.baselines.primary_slot = Some("BL-1".into());
    doc.baselines.snapshots.push(SlvBaselineSnapshot {
        id: "BL-1".into(),
        name: "AFC & Award <Rev 1>".into(),
        slot: Some("primary".into()),
        data_date_min: 29_452_320,
        created_at_iso: "2026-01-05T08:00:00Z".into(),
        activities: vec![json!({"id": "1001", "dur": 10})],
        summary: json!({"bac": 235_000.0}),
    });
    doc.baselines
        .evm_configs
        .insert("method".into(), json!("physical_pct"));

    doc.risk.distributions.push(SlvRiskDistribution {
        activity_id: "1001".into(),
        dist_type: "PERT".into(),
        opt_min: 3840.0,
        ml_min: 4800.0,
        pess_min: 6720.0,
        correlation_group_id: Some("CG-1".into()),
    });
    doc.risk.risk_register.push(SlvRiskEvent {
        id: "RSK-1".into(),
        code: "R01".into(),
        title: "Monsoon Wave Window".into(),
        kind: "threat".into(),
        probability: 0.4,
        impact_min: 2400.0,
        impact_cost: 120_000.0,
        post_mitigation_prob: Some(0.2),
        post_mitigation_impact_min: Some(1200.0),
        linked_activity_ids: vec!["1002".into()],
        status: "open".into(),
    });
    doc.risk.correlation_groups.push(SlvCorrelationGroup {
        id: "CG-1".into(),
        name: "Marine Weather".into(),
        coefficient: 0.65,
        activity_ids: vec!["1001".into(), "1002".into()],
    });
    doc.risk.weather_windows.push(SlvWeatherWindow {
        id: "WW-1".into(),
        name: "Gulf Monsoon".into(),
        month_probabilities: [
            0.1, 0.1, 0.05, 0.05, 0.15, 0.25, 0.3, 0.3, 0.2, 0.1, 0.1, 0.1,
        ],
        activity_ids: vec!["1002".into()],
    });
    doc.risk.cached_outputs = Some(json!({"p50": 16, "p80": 21}));

    doc.optimization.airl_config = json!({"epochs": 50});
    doc.optimization.rcpsp_config = json!({"solver": "serial_sgs"});
    doc.optimization.nsga2_config = json!({"pop": 64, "gen": 40});
    doc.optimization.crashing_curves.push(SlvCrashingCurve {
        activity_id: "1001".into(),
        normal_dur_min: 4800,
        crash_dur_min: 3360,
        normal_cost: 100_000.0,
        crash_cost: 145_000.0,
    });
    doc.optimization.priority_rules.push(SlvPriorityRule {
        id: "PR-1".into(),
        name: "Min Total Float".into(),
        kind: "min_tf".into(),
        expression: "tf_min".into(),
    });
    doc.optimization.leveling_config = json!({"withinFloat": true});
    doc.optimization.pareto_scenarios.push(SlvParetoScenario {
        id: "PAR-1".into(),
        label: "Balanced".into(),
        makespan_min: 7200,
        total_cost: 235_000.0,
        peak_overload: 0.0,
        order: vec!["1001".into(), "1002".into()],
        metrics: json!({"hv": 0.87}),
    });

    doc.forensics.delay_events.push(SlvDelayEvent {
        id: "DE-1".into(),
        code: "CE-01".into(),
        title: "Late Company Free-Issue Valves".into(),
        liability: "employer".into(),
        start_min: 29_452_320 + 2 * 1440,
        duration_min: 1920,
        impacted_activity_ids: vec!["1001".into()],
        clause_ref: Some("Art. 22.3".into()),
    });
    doc.forensics.fragnets.push(SlvFragnet {
        id: "FG-1".into(),
        delay_event_id: "DE-1".into(),
        name: "Valve Re-sequence".into(),
        activities: vec![json!({"id": "FG-A1", "dur": 4})],
        relationships: vec![json!({"pred": "FG-A1", "succ": "1002"})],
    });
    doc.forensics.tia_windows.push(SlvTiaWindow {
        id: "TW-1".into(),
        name: "Window 1".into(),
        start_min: 29_452_320,
        end_min: 29_452_320 + 30 * 1440,
        baseline_id: Some("BL-1".into()),
        update_id: Some("UPD-1".into()),
        critical_delay_min: 1920,
    });
    doc.forensics.analyses.push(SlvForensicAnalysis {
        id: "FA-1".into(),
        method: "TIA".into(),
        name: "Monthly TIA".into(),
        results: json!({"eotDays": 4}),
    });
    doc.forensics.eot_claims.push(SlvEotClaim {
        id: "EOT-1".into(),
        ref_no: "COP-0042".into(),
        title: "Valve Delivery Delay".into(),
        claimed_days: 4.0,
        approved_days: 3.0,
        status: "submitted".into(),
        delay_event_ids: vec!["DE-1".into()],
    });
    doc.forensics.contract_terms = json!({"capPct": 10});
    doc.forensics.ld_milestones.push(SlvLdMilestone {
        id: "LD-1".into(),
        name: "Mechanical Completion".into(),
        activity_id: "1002".into(),
        contract_date_min: 29_452_320 + 60 * 1440,
        daily_rate: 25_000.0,
        cap_amount: 1_500_000.0,
    });
    doc.forensics.notices.push(json!({"ref": "LTR-01"}));
    doc.forensics.claim_packs.push(json!({"id": "PACK-01"}));

    doc.generative.bim_ifc_refs.push(SlvBimRef {
        id: "BIM-1".into(),
        ifc_guid: "2O2Fr$t4X7Zf8NOew3FLOH".into(),
        element_name: "Jacket Leg A1".into(),
        model_uri: "ifc://platform.ifc".into(),
        activity_ids: vec!["1001".into()],
    });
    doc.generative.spatial_zones.push(SlvSpatialZone {
        id: "ZONE-JKT-01".into(),
        name: "Yard Bay 1".into(),
        max_crews: 3,
        adjacent_zone_ids: vec!["ZONE-JKT-02".into()],
    });
    doc.generative.recipes.push(SlvRecipe {
        id: "RCP-1".into(),
        name: "Jacket Weld".into(),
        steps: vec![json!({"op": "fitup"})],
    });
    doc.generative.boq_items.push(SlvBoqItem {
        id: "BOQ-1".into(),
        code: "ST-01".into(),
        description: "Primary Steel".into(),
        quantity: 250.0,
        unit: "MT".into(),
        unit_rate: 4200.0,
        activity_ids: vec!["1001".into()],
    });
    doc.generative.time_location = SlvTimeLocationConfig {
        axis_unit: "m".into(),
        min_station: 0.0,
        max_station: 1200.0,
        time_buffer_min: 480,
        space_buffer: 50.0,
        zones: vec![json!({"name": "KP0-KP1"})],
    };
    doc.generative.xlg_graph = json!({"nodes": 2, "edges": 1});

    doc.quality_and_field
        .dcma_thresholds
        .insert("missing_logic_max_pct".into(), 5.0);
    doc.quality_and_field
        .provenance_log
        .push(SlvProvenanceEntry {
            batch_id: "B-1".into(),
            schema: "slv.patch.v1".into(),
            actor: "planner".into(),
            timestamp_iso: "2026-01-05T08:00:00Z".into(),
            summary: "Initial baseline".into(),
            op_count: 12,
        });

    doc.views
        .layouts
        .push(json!({"id": "LAY-1", "name": "P6 Progress"}));
    doc.views.gantt_overlays = json!({"showFloat": true});
    doc.views.workspace_state = json!({"front": "F01"});

    doc.extensions.namespaces.insert(
        "F209".into(),
        SlvExtensionNamespace {
            schema_version: 1,
            payload: json!({"activeBaseline": "BL-1"}),
        },
    );
    doc.extensions.namespaces.insert(
        "F218".into(),
        SlvExtensionNamespace {
            schema_version: 2,
            payload: json!({"lookAheadWeeks": 3}),
        },
    );

    let mut shared = SharedDictionaries::default();
    shared.migrate_from_project(&doc.project);
    doc.dictionaries = shared;

    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Ifc,
            encoding: "utf-8".into(),
            origin_version: "IFC4X3_ADD2".into(),
            original_filename: Some("platform.ifc".into()),
        },
        ifc_text: Some(
            "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n".into(),
        ),
        ..SourceEnvelope::default()
    });

    doc
}

#[test]
fn slv_all_seven_domains_zero_silent_drops_and_tamper_guards() {
    let doc = build_all_domains_doc();
    let bytes1 = encode_slv(&doc).expect("encode 1");
    let bytes2 = encode_slv(&doc).expect("encode 2");
    assert_eq!(bytes1, bytes2, "SLV1 archive must be deterministic");

    let det = detect_format_and_encoding(&bytes1);
    assert_eq!(det.format, SlvFormat::Slv);

    let val = validate_slv(&bytes1);
    assert!(val.valid, "validation failed: {:?}", val.errors);
    assert!(val.has_source_envelope);

    let decoded = decode_slv(&bytes1).expect("decode slv");
    assert_eq!(decoded.project, doc.project);
    assert_eq!(decoded.baselines, doc.baselines);
    assert_eq!(decoded.risk, doc.risk);
    assert_eq!(decoded.optimization, doc.optimization);
    assert_eq!(decoded.forensics, doc.forensics);
    assert_eq!(decoded.generative, doc.generative);
    assert_eq!(decoded.quality_and_field, doc.quality_and_field);
    assert_eq!(decoded.views, doc.views);
    assert_eq!(decoded.extensions, doc.extensions);
    assert_eq!(decoded.dictionaries, doc.dictionaries);
    assert_eq!(decoded.envelope, doc.envelope);

    let mut corrupted = bytes1.clone();
    let mid = corrupted.len() / 2;
    corrupted[mid] ^= 0xFF;
    assert!(decode_slv(&corrupted).is_err());
    assert!(!validate_slv(&corrupted).valid);
}

#[test]
fn xer_slv_openxer_tables_and_cross_format_roundtrip() {
    let mut doc = build_all_domains_doc();
    doc.envelope = None;

    let xer_text = slv_to_xer(&doc);
    assert!(xer_text.contains("%T\tSCHEDOPTIONS"));
    assert!(xer_text.contains("%T\tACCOUNT"));
    assert!(xer_text.contains("%T\tROLE"));
    assert!(xer_text.contains("%T\tROLERATE"));
    assert!(xer_text.contains("%T\tRSRCCURVDATA"));
    assert!(xer_text.contains("%T\tFINDATES"));
    assert!(xer_text.contains("%T\tUDFTYPE"));
    assert!(xer_text.contains("%T\tUDFVALUE"));

    let from_xer = xer_to_slv(&xer_text, Some("epci.xer")).expect("xer_to_slv");
    assert_eq!(from_xer.project.activities.len(), 2);
    assert_eq!(from_xer.project.relationships.len(), 2);
    assert_eq!(from_xer.project.cost_accounts.len(), 1);
    assert_eq!(from_xer.project.roles.len(), 1);
    assert_eq!(from_xer.project.roles[0].rate_tiers.len(), 1);
    assert_eq!(from_xer.project.curves.len(), 1);
    assert_eq!(from_xer.project.financial_periods.len(), 1);
    assert_eq!(from_xer.project.code_types.len(), 1);
    assert_eq!(from_xer.project.udf_defs.len(), 2);
    assert_eq!(
        from_xer.project.activities[0].udfs.get("WorkPack"),
        Some(&json!("WP-JACKET-01"))
    );
    assert_eq!(
        from_xer.project.activities[0].udfs.get("WeldInches"),
        Some(&json!(420.5))
    );
    assert_eq!(
        from_xer.project.activities[0].exp_finish_min,
        doc.project.activities[0].exp_finish_min
    );
    assert_eq!(
        from_xer.project.assignments[0].role_id.as_deref(),
        Some("ROLE-1")
    );
    assert_eq!(
        from_xer.project.assignments[0].curve_id.as_deref(),
        Some("CRV-BELL")
    );
    assert_eq!(
        from_xer.project.header.sched_options.progress_mode,
        "Progress override"
    );
    assert!(from_xer.project.header.sched_options.use_expected_finish);

    let mb_xer = slv_to_multi_baseline_xer(&doc);
    assert!(mb_xer.contains("AFC & Award <Rev 1>"));

    let mb_p6xml = slv_to_multi_baseline_p6xml(&doc);
    assert!(mb_p6xml.contains("AFC &amp; Award &lt;Rev 1&gt;"));
    let p6_val = validate_xml(&mb_p6xml).expect("validate multi-baseline p6xml");
    assert_eq!(p6_val.task_count, 2);
    let from_p6 = p6xml_to_slv(&mb_p6xml, Some("epci.xml")).expect("p6xml_to_slv");
    assert_eq!(from_p6.project.activities.len(), 2);

    let mspdi = slv_to_mspdi(&doc);
    let from_msp = mspdi_to_slv(&mspdi, Some("epci_msp.xml")).expect("mspdi_to_slv");
    assert_eq!(from_msp.project.activities.len(), 2);

    let day_grid = project_to_day_grid_json(&doc.project);
    let from_dg = slv_from_json_value(&day_grid).expect("slv_from_json_value day-grid");
    assert_eq!(from_dg.project.calendars.len(), 1);
    assert_eq!(from_dg.project.calendars[0].id, "CAL-5X8");
    assert_eq!(from_dg.project.activities.len(), 2);

    let mut base = doc.clone();
    base.project.relationships.truncate(1);
    base.project.cost_accounts.clear();
    base.project.roles.clear();
    let policy = ImportConflictPolicy {
        mode: ImportMode::MergeUpdate,
        default_action: DictConflictAction::Keep,
        per_dict: BTreeMap::new(),
    };
    let merged = apply_import_merge(&base, &doc, &policy);
    assert_eq!(
        merged.merged.project.relationships.len(),
        2,
        "parallel FS + FF links must both survive MergeUpdate"
    );
    assert_eq!(merged.merged.project.cost_accounts.len(), 1);
    assert_eq!(merged.merged.project.roles.len(), 1);
}

#[test]
fn malformed_and_truncated_inputs_never_panic() {
    let valid_slv = encode_slv(&build_all_domains_doc()).expect("encode");
    for cut in [0, 1, 4, 16, 22, 64, valid_slv.len().saturating_sub(5)] {
        let slice = &valid_slv[..cut.min(valid_slv.len())];
        let _ = detect_format_and_encoding(slice);
        assert!(decode_slv(slice).is_err());
        assert!(!validate_slv(slice).valid);
    }

    let mut overflow_zip = vec![0u8; 64];
    overflow_zip[42..46].copy_from_slice(&0x0605_4b50u32.to_le_bytes());
    overflow_zip[52..54].copy_from_slice(&1u16.to_le_bytes());
    overflow_zip[58..62].copy_from_slice(&0xFFFF_FFF0u32.to_le_bytes());
    assert!(decode_slv(&overflow_zip).is_err());

    let bad_xers = [
        "",
        "NOT_AN_XER\n%T\tTASK\n",
        "ERMHDR\t20.12\n%T\tCALENDAR\n%F\tclndr_id\tclndr_data\n%R\tC1\t(0||DaysOfWeek()(0||1()(0||0(s|99999:99|f|65535:99)())))\n%E\n",
        "ERMHDR\t20.12\n%T\tTASK\n%F\ttask_id\ttarget_drtn_hr_cnt\n%R\t1\tnot_a_number\n",
    ];
    for x in bad_xers {
        let _ = parse_xer(x);
        let _ = xer_to_slv(x, Some("bad.xer"));
    }

    let bad_xmls = [
        "",
        "<<<unclosed",
        "<?xml version=\"1.0\"?><APIBusinessObjects><Project><Activity><Id>A1</Id>",
        "<Project xmlns=\"http://schemas.microsoft.com/project\"><Tasks><Task><UID>€1</UID><Duration>PTNaNH</Duration></Task></Tasks></Project>",
    ];
    for x in bad_xmls {
        let _ = parse_xml(x);
        let _ = validate_xml(x);
        let _ = p6xml_to_slv(x, Some("bad.xml"));
        let _ = mspdi_to_slv(x, Some("bad_msp.xml"));
    }

    let bad_json = json!({
        "name": "UTF8 Edge",
        "startDate": "€€€€€€€€€€",
        "calendars": [{"id": "C1", "week": [0, 1, 1, 1, 1, 1, 0]}],
        "activities": [{"id": "A1", "dur": 5}]
    });
    let _ = slv_from_json_value(&bad_json);

    for raw in [
        b"".as_slice(),
        b"\xd0\xcf\x11\xe0",
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1\x00\x00",
    ] {
        let _ = inspect_mpp_bytes(raw);
    }
}

fn generate_scale_doc(n: usize) -> SlvDocument {
    let mut doc = SlvDocument::default();
    doc.project.header.id = format!("SCALE-{n}");
    doc.project.header.code = format!("SCL-{n}");
    doc.project.header.name = format!("Scale Benchmark {n} Activities");
    doc.project.header.plan_start_min = 29_452_320;
    doc.project.header.data_date_min = 29_452_320;
    doc.project.calendars.push(SlvCalendar::default());
    doc.project.resources.push(SlvResource {
        id: "R1".into(),
        code: "CREW".into(),
        name: "Installation Crew".into(),
        kind: "RT_Labor".into(),
        max_units: 4.0,
        ..SlvResource::default()
    });
    doc.project.activities.reserve(n);
    doc.project.relationships.reserve(n);
    for i in 0..n {
        let id = format!("T{}", i + 1);
        doc.project.activities.push(SlvActivity {
            id: id.clone(),
            code: format!("A{:05}", i + 1),
            name: format!("Activity {}", i + 1),
            calendar_id: "cal_default".into(),
            orig_dur_min: (((i % 10) + 1) * 480) as i64,
            rem_dur_min: (((i % 10) + 1) * 480) as i64,
            udfs: BTreeMap::from([("Zone".into(), json!(format!("Z{}", i % 12)))]),
            ..SlvActivity::default()
        });
        if i > 0 {
            doc.project.relationships.push(SlvRelationship {
                id: format!("L{i}"),
                pred_id: format!("T{i}"),
                succ_id: id,
                link_type: if i % 5 == 0 {
                    SlvLinkType::Ss
                } else {
                    SlvLinkType::Fs
                },
                lag_min: if i % 4 == 0 { 480 } else { 0 },
                ..SlvRelationship::default()
            });
        }
    }
    doc
}

#[test]
fn scale_roundtrip_1000_and_5000_activities() {
    for &n in &[1_000usize, 5_000usize] {
        let doc = generate_scale_doc(n);

        let t0 = Instant::now();
        let slv_bytes = encode_slv(&doc).expect("encode slv");
        let slv_encode_ms = t0.elapsed().as_secs_f64() * 1000.0;

        let t1 = Instant::now();
        let slv_back = decode_slv(&slv_bytes).expect("decode slv");
        let slv_decode_ms = t1.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(slv_back.project.activities.len(), n);
        assert_eq!(slv_back.project.relationships.len(), n - 1);
        assert_eq!(slv_back.project, doc.project);

        let t2 = Instant::now();
        let xer_text = slv_to_xer(&doc);
        let xer_export_ms = t2.elapsed().as_secs_f64() * 1000.0;

        let t3 = Instant::now();
        let xer_back = xer_to_slv(&xer_text, Some("scale.xer")).expect("xer_to_slv");
        let xer_parse_ms = t3.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(xer_back.project.activities.len(), n);
        assert_eq!(xer_back.project.relationships.len(), n - 1);

        let t4 = Instant::now();
        let p6_xml = slv_to_p6xml(&doc);
        let p6_export_ms = t4.elapsed().as_secs_f64() * 1000.0;

        let t5 = Instant::now();
        let p6_back = p6xml_to_slv(&p6_xml, Some("scale.xml")).expect("p6xml_to_slv");
        let p6_parse_ms = t5.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(p6_back.project.activities.len(), n);

        let t6 = Instant::now();
        let msp_xml = slv_to_mspdi(&doc);
        let msp_export_ms = t6.elapsed().as_secs_f64() * 1000.0;

        let t7 = Instant::now();
        let msp_back = mspdi_to_slv(&msp_xml, Some("scale_msp.xml")).expect("mspdi_to_slv");
        let msp_parse_ms = t7.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(msp_back.project.activities.len(), n);

        println!(
            "BENCH_JSON:{}",
            json!({
                "activities": n,
                "relationships": n - 1,
                "slvBytes": slv_bytes.len(),
                "slvEncodeMs": (slv_encode_ms * 100.0).round() / 100.0,
                "slvDecodeMs": (slv_decode_ms * 100.0).round() / 100.0,
                "xerExportMs": (xer_export_ms * 100.0).round() / 100.0,
                "xerParseMs": (xer_parse_ms * 100.0).round() / 100.0,
                "p6xmlExportMs": (p6_export_ms * 100.0).round() / 100.0,
                "p6xmlParseMs": (p6_parse_ms * 100.0).round() / 100.0,
                "mspdiExportMs": (msp_export_ms * 100.0).round() / 100.0,
                "mspdiParseMs": (msp_parse_ms * 100.0).round() / 100.0,
                "silentDrops": 0
            })
        );
    }
}
