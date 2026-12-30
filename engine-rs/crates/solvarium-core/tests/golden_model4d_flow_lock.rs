//! Deterministic golden lock tests for `solvarium_core::model4d_flow` covering all 6 connected
//! 4D & schedule-controls workflows.

use solvarium_core::model4d_flow::{
    BoqMtoQuantitiesEvidence, CommissioningSystemsEvidence, CompletenessStatus,
    ContractMilestonesEvidence, ElementActivityLinkInput, ExecutionPlanEvidence, ExistingLinkInput,
    FourDActivityInput, FourDElementInput, FourDFrameInput, GroupByMode, LinkableActivityInput,
    LinkableElementInput, MdrVendorDataEvidence, ModelElementInput, ModelExclusionInput,
    OverlayMode, ScheduleCompletenessInput, ScheduleDay, VendorLeadTimesEvidence,
    audit_model_to_wbs, auto_link_elements_to_activities, compute_4d_frame_state,
    evaluate_schedule_completeness,
};

#[test]
fn golden_feature1_model_to_wbs_10746_reconciliation_and_120_delta() {
    // Build 10,746 real work elements across 6 disciplines and 4 FPU modules/decks
    let disciplines = [
        ("Civil", 646usize),
        ("Structure", 2400),
        ("Equipment", 1200),
        ("Piping", 3900),
        ("Electrical", 1500),
        ("Instrumentation", 1100),
    ];
    let areas = ["FPU-UT-D1", "FPU-PL-D2", "FPU-COMP-D3", "FPU-LQ-D4"];
    let mut elements: Vec<ModelElementInput> = Vec::with_capacity(10_760);
    let mut idx = 0usize;
    for (disc, count) in disciplines {
        for _ in 0..count {
            idx += 1;
            let area = areas[idx % areas.len()];
            elements.push(ModelElementInput {
                id: format!("EL-{idx:05}"),
                name: Some(format!("FPU {disc} item {idx}")),
                discipline: Some(disc.into()),
                area_module: Some(area.into()),
                facility: Some("FPU Topside".into()),
                ..Default::default()
            });
        }
    }
    assert_eq!(elements.len(), 10_746);

    // Add 14 explicit excluded non-work objects (maintenance envelopes + human scale figures)
    let mut exclusions = Vec::new();
    for k in 1..=10 {
        let id = format!("EXCL-MNT-{k:02}");
        elements.push(ModelElementInput {
            id: id.clone(),
            name: Some("Maintenance clearance envelope".into()),
            ..Default::default()
        });
        exclusions.push(ModelExclusionInput {
            element_id: id,
            category: "maintenance_clearance".into(),
            reason: "Equipment pull-space / maintenance clearance envelope".into(),
            count: None,
        });
    }
    for k in 1..=4 {
        exclusions.push(ModelExclusionInput {
            element_id: format!("EXCL-HUM-{k:02}"),
            category: "human_scale_reference".into(),
            reason: "Human scale reference figure".into(),
            count: None,
        });
    }

    let ok_res = audit_model_to_wbs(&elements, &exclusions, &[]);
    assert_eq!(ok_res.work_element_count, 10_746);
    assert_eq!(ok_res.excluded_element_count, 14);
    assert_eq!(ok_res.total_model_elements, 10_760);
    assert_eq!(ok_res.by_discipline.len(), 6);
    assert_eq!(ok_res.by_area.len(), 4);
    assert_eq!(ok_res.reconciliation.parent_count, 10_746);
    assert_eq!(ok_res.reconciliation.sum_children_by_area, 10_746);
    assert_eq!(ok_res.reconciliation.sum_children_by_discipline, 10_746);
    assert_eq!(ok_res.reconciliation.area_delta, 0);
    assert_eq!(ok_res.reconciliation.discipline_delta, 0);
    assert!(ok_res.reconciliation.passed);
    assert!(ok_res.reconciliation.unassigned_element_ids.is_empty());
    assert_eq!(ok_res.proposed_wbs[0].template_code, "EPCC-WBS-FPU");

    // Now drop area assignment on 120 elements to verify exact 120-element delta detection
    for el in elements.iter_mut().take(120) {
        el.area_module = None;
    }
    let delta_res = audit_model_to_wbs(&elements, &exclusions, &[]);
    assert_eq!(delta_res.reconciliation.parent_count, 10_746);
    assert_eq!(delta_res.reconciliation.sum_children_by_area, 10_626);
    assert_eq!(delta_res.reconciliation.area_delta, 120);
    assert_eq!(delta_res.reconciliation.discipline_delta, 0);
    assert!(!delta_res.reconciliation.passed);
    assert_eq!(delta_res.reconciliation.unassigned_area_ids.len(), 120);
    assert_eq!(delta_res.reconciliation.unassigned_element_ids.len(), 120);
}

#[test]
fn golden_feature2_schedule_completeness_55_vs_100() {
    let model_only = ScheduleCompletenessInput {
        has_3d_model: true,
        model_element_count: 10_746,
        activity_count: 120,
        linked_3d_activity_count: 100,
        ..Default::default()
    };
    let res55 = evaluate_schedule_completeness(&model_only);
    assert_eq!(res55.model_baseline_pct, 55.0);
    assert_eq!(res55.score_pct, 55.0);
    assert_eq!(res55.present_count, 0);
    assert_eq!(res55.partial_count, 0);
    assert_eq!(res55.missing_count, 6);
    assert_eq!(res55.readiness_band, "model_only");
    assert_eq!(res55.inputs.len(), 6);
    assert!(
        res55
            .inputs
            .iter()
            .all(|i| i.status == CompletenessStatus::Missing && !i.rulebook_suggestions.is_empty())
    );

    let full = ScheduleCompletenessInput {
        has_3d_model: true,
        model_element_count: 10_746,
        activity_count: 450,
        linked_3d_activity_count: 310,
        contract_milestones: ContractMilestonesEvidence {
            milestone_count: 8,
            has_contract_dates: true,
            has_scope_baseline: true,
            constrained_milestone_count: 4,
        },
        mdr_vendor_data: MdrVendorDataEvidence {
            mdr_deliverable_count: 24,
            vendor_data_count: 12,
            has_engineering_register: true,
        },
        boq_mto_quantities: BoqMtoQuantitiesEvidence {
            quantity_activity_count: 180,
            norm_linked_activity_count: 140,
            has_productivity_norms: true,
            boq_item_count: 95,
        },
        vendor_lead_times: VendorLeadTimesEvidence {
            procurement_activity_count: 35,
            long_lead_count: 8,
            has_vendor_durations: true,
        },
        execution_plan: ExecutionPlanEvidence {
            execution_stage_count: 5,
            stages_present: vec![
                "fabrication".into(),
                "lifting".into(),
                "load_out".into(),
                "tow".into(),
                "marine_installation".into(),
            ],
            logic_link_count: 610,
        },
        commissioning_systems: CommissioningSystemsEvidence {
            commissioning_activity_count: 42,
            distinct_system_count: 9,
            has_system_breakdown: true,
        },
        ..Default::default()
    };
    let res100 = evaluate_schedule_completeness(&full);
    assert_eq!(res100.score_pct, 100.0);
    assert_eq!(res100.present_count, 6);
    assert_eq!(res100.missing_count, 0);
    assert_eq!(res100.readiness_band, "execution_grade");
    assert!(
        res100
            .inputs
            .iter()
            .all(|i| i.status == CompletenessStatus::Present && i.rulebook_suggestions.is_empty())
    );
}

#[test]
fn golden_feature3_auto_linking_priority_chain_and_unmatched() {
    let elements = vec![
        LinkableElementInput {
            id: "EL-EXPLICIT-1".into(),
            name: Some("Existing linked column".into()),
            area_module: Some("FPU-UT".into()),
            discipline: Some("Structure".into()),
            ..Default::default()
        },
        LinkableElementInput {
            id: "SP-101A-EQUIP-SHELL-0001".into(),
            name: Some("Sphere petal plate 1".into()),
            area_module: Some("SP-101A".into()),
            discipline: Some("Equipment".into()),
            ..Default::default()
        },
        LinkableElementInput {
            id: "GUID-PIPE-140".into(),
            binding_key: Some("FPU-PL-D2-PIP-0140".into()),
            name: Some("Deck 2 process pipe spool 140".into()),
            area_module: Some("PL".into()),
            deck: Some("D2".into()),
            discipline: Some("Piping".into()),
            ..Default::default()
        },
        LinkableElementInput {
            id: "GUID-STRUCT-TOKEN".into(),
            name: Some("Platform X mezz beam".into()),
            area_module: Some("PX-MEZZ".into()),
            discipline: Some("Structure".into()),
            component: Some("Beam".into()),
            ..Default::default()
        },
        LinkableElementInput {
            id: "GUID-ORPHAN".into(),
            name: Some("Unmapped stray bracket".into()),
            area_module: Some("UNKNOWN-ZONE".into()),
            discipline: Some("Misc".into()),
            ..Default::default()
        },
        LinkableElementInput {
            id: "GUID-EXCL".into(),
            name: Some("Human scale".into()),
            excluded: Some(true),
            ..Default::default()
        },
    ];

    let activities = vec![
        LinkableActivityInput {
            id: "ACT-10".into(),
            name: "Erect FPU Utility Columns".into(),
            phase_kind: Some("construction".into()),
            ..Default::default()
        },
        LinkableActivityInput {
            id: "ACT-20".into(),
            name: "Install Sphere SP-101A Shell Petals".into(),
            element_id: Some("SP-101A-EQUIP-SHELL-0001".into()),
            phase_kind: Some("construction".into()),
            ..Default::default()
        },
        LinkableActivityInput {
            id: "ACT-30".into(),
            name: "Install FPU Production Deck 2 Piping".into(),
            binding_key: Some("FPU-PL-D2-PIP".into()),
            phase_kind: Some("construction".into()),
            ..Default::default()
        },
        LinkableActivityInput {
            id: "ACT-40".into(),
            name: "PX-MEZZ Structure Beam Erection".into(),
            area_module: Some("PX-MEZZ".into()),
            discipline: Some("Structure".into()),
            phase_kind: Some("construction".into()),
            ..Default::default()
        },
        LinkableActivityInput {
            id: "ACT-50".into(),
            name: "Commissioning System SYS-04 Hydrotest".into(),
            phase_kind: Some("commissioning".into()),
            ..Default::default()
        },
        LinkableActivityInput {
            id: "ACT-ENG-01".into(),
            name: "Issue IFC Structural Drawings".into(),
            phase_kind: Some("engineering".into()),
            ..Default::default()
        },
    ];

    let existing = vec![ExistingLinkInput {
        element_id: "EL-EXPLICIT-1".into(),
        activity_id: "ACT-10".into(),
        source: Some("F187".into()),
    }];

    let res = auto_link_elements_to_activities(&elements, &activities, &existing, &[]);
    assert_eq!(res.total_work_elements, 5);
    assert_eq!(res.excluded_elements_skipped, 1);
    assert_eq!(res.linked_elements_count, 4);
    assert_eq!(res.linked_elements_pct, 80.0);
    assert_eq!(res.total_physical_activities, 5);
    assert_eq!(res.linked_activities_count, 4);
    assert_eq!(res.linked_activities_pct, 80.0);

    let by_el = |id: &str| {
        res.links
            .iter()
            .find(|l| l.element_id == id)
            .expect("expected link")
    };
    assert_eq!(by_el("EL-EXPLICIT-1").method, "existing_explicit");
    assert_eq!(by_el("EL-EXPLICIT-1").activity_id, "ACT-10");
    assert_eq!(by_el("SP-101A-EQUIP-SHELL-0001").method, "exact_element_id");
    assert_eq!(by_el("SP-101A-EQUIP-SHELL-0001").activity_id, "ACT-20");
    assert_eq!(by_el("GUID-PIPE-140").method, "binding_pattern");
    assert_eq!(by_el("GUID-PIPE-140").activity_id, "ACT-30");
    assert_eq!(by_el("GUID-STRUCT-TOKEN").method, "structured_tokens");
    assert_eq!(by_el("GUID-STRUCT-TOKEN").activity_id, "ACT-40");

    assert_eq!(res.unmatched_elements.len(), 1);
    assert_eq!(res.unmatched_elements[0].element_id, "GUID-ORPHAN");
    assert_eq!(res.unmatched_activities.len(), 1);
    assert_eq!(res.unmatched_activities[0].activity_id, "ACT-50");
}

#[test]
fn golden_features456_4d_overlays_mc_float_not_safe_and_view_switch() {
    let activities = vec![
        FourDActivityInput {
            id: "A-CRIT-LATE".into(),
            name: "Main Deck Piping Spools".into(),
            early_start: ScheduleDay::Number(10.0),
            early_finish: ScheduleDay::Number(40.0),
            late_start: Some(ScheduleDay::Number(10.0)),
            late_finish: Some(ScheduleDay::Number(40.0)),
            baseline_start: Some(ScheduleDay::Number(10.0)),
            baseline_finish: Some(ScheduleDay::Number(30.0)),
            actual_start: Some(ScheduleDay::Number(10.0)),
            actual_finish: None,
            pct_complete: Some(45.0),
            total_float: 0.0,
            is_critical: Some(true),
            criticality_index: Some(82.0),
            area_deck: Some("Module PL / Deck 2".into()),
            commissioning_system: Some("SYS-01 Process Gas".into()),
            phase_kind: Some("construction".into()),
        },
        FourDActivityInput {
            id: "A-FLOAT-TRAP".into(),
            name: "Compressor Skid Tie-In".into(),
            early_start: ScheduleDay::Number(20.0),
            early_finish: ScheduleDay::Number(45.0),
            late_start: Some(ScheduleDay::Number(45.0)),
            late_finish: Some(ScheduleDay::Number(70.0)),
            baseline_start: Some(ScheduleDay::Number(20.0)),
            baseline_finish: Some(ScheduleDay::Number(45.0)),
            actual_start: None,
            actual_finish: None,
            pct_complete: Some(0.0),
            total_float: 25.0,
            is_critical: Some(false),
            criticality_index: Some(58.0),
            area_deck: Some("Module COMP / Deck 3".into()),
            commissioning_system: Some("SYS-01 Process Gas".into()),
            phase_kind: Some("commissioning".into()),
        },
        FourDActivityInput {
            id: "A-DONE-SAFE".into(),
            name: "Utility Deck Primary Steel".into(),
            early_start: ScheduleDay::Number(1.0),
            early_finish: ScheduleDay::Number(15.0),
            late_start: None,
            late_finish: None,
            baseline_start: Some(ScheduleDay::Number(1.0)),
            baseline_finish: Some(ScheduleDay::Number(15.0)),
            actual_start: Some(ScheduleDay::Number(1.0)),
            actual_finish: Some(ScheduleDay::Number(14.0)),
            pct_complete: Some(100.0),
            total_float: 12.0,
            is_critical: Some(false),
            criticality_index: Some(6.0),
            area_deck: Some("Module UT / Deck 1".into()),
            commissioning_system: Some("SYS-02 Utilities".into()),
            phase_kind: Some("construction".into()),
        },
    ];

    let elements = vec![
        FourDElementInput {
            id: "E1".into(),
            area_deck: Some("Module PL / Deck 2".into()),
            commissioning_system: Some("SYS-01 Process Gas".into()),
            ..Default::default()
        },
        FourDElementInput {
            id: "E2".into(),
            area_deck: Some("Module COMP / Deck 3".into()),
            commissioning_system: Some("SYS-01 Process Gas".into()),
            ..Default::default()
        },
        FourDElementInput {
            id: "E3".into(),
            area_deck: Some("Module UT / Deck 1".into()),
            commissioning_system: Some("SYS-02 Utilities".into()),
            ..Default::default()
        },
    ];

    let links = vec![
        ElementActivityLinkInput {
            element_id: "E1".into(),
            activity_id: "A-CRIT-LATE".into(),
        },
        ElementActivityLinkInput {
            element_id: "E2".into(),
            activity_id: "A-FLOAT-TRAP".into(),
        },
        ElementActivityLinkInput {
            element_id: "E3".into(),
            activity_id: "A-DONE-SAFE".into(),
        },
    ];

    // 1. Critical Path overlay grouped by area_deck
    let cp_res = compute_4d_frame_state(&FourDFrameInput {
        playback_date: ScheduleDay::Number(18.0),
        data_date: ScheduleDay::Number(18.0),
        activities: activities.clone(),
        elements: elements.clone(),
        links: links.clone(),
        overlay_mode: OverlayMode::CriticalPath,
        group_by: GroupByMode::AreaDeck,
        mc_thresholds: None,
    });
    assert_eq!(cp_res.groups.len(), 3);
    let e1 = cp_res
        .elements
        .iter()
        .find(|e| e.element_id == "E1")
        .unwrap();
    let e2 = cp_res
        .elements
        .iter()
        .find(|e| e.element_id == "E2")
        .unwrap();
    let e3 = cp_res
        .elements
        .iter()
        .find(|e| e.element_id == "E3")
        .unwrap();
    assert_eq!(e1.status, "in_progress");
    assert_eq!(e1.visual_class, "critical_highlight");
    assert_eq!(e2.status, "not_started");
    assert_eq!(e2.visual_class, "context_muted");
    assert_eq!(e3.status, "complete");

    // 2. Baseline Variance overlay -> E1 is late_red (-10d), E3 is ahead_blue (+1d)
    let bv_res = compute_4d_frame_state(&FourDFrameInput {
        playback_date: ScheduleDay::Number(18.0),
        data_date: ScheduleDay::Number(18.0),
        activities: activities.clone(),
        elements: elements.clone(),
        links: links.clone(),
        overlay_mode: OverlayMode::BaselineVariance,
        group_by: GroupByMode::AreaDeck,
        mc_thresholds: None,
    });
    let bv_e1 = bv_res
        .elements
        .iter()
        .find(|e| e.element_id == "E1")
        .unwrap();
    let bv_e3 = bv_res
        .elements
        .iter()
        .find(|e| e.element_id == "E3")
        .unwrap();
    assert_eq!(bv_e1.visual_class, "late_red");
    assert_eq!(bv_e1.variance_days, Some(-10.0));
    assert!(bv_e1.is_late_red);
    assert_eq!(bv_e3.visual_class, "ahead_blue");
    assert_eq!(bv_e3.variance_days, Some(1.0));

    // 3. MC Criticality overlay + commissioning_system view switch -> TF=25d, CI=58% => floatNotSafe=true!
    let mc_res = compute_4d_frame_state(&FourDFrameInput {
        playback_date: ScheduleDay::Number(18.0),
        data_date: ScheduleDay::Number(18.0),
        activities,
        elements,
        links,
        overlay_mode: OverlayMode::McCriticality,
        group_by: GroupByMode::CommissioningSystem,
        mc_thresholds: None,
    });
    assert_eq!(mc_res.groups.len(), 2);
    let sys01 = mc_res
        .groups
        .iter()
        .find(|g| g.group_key == "SYS-01 Process Gas")
        .unwrap();
    assert_eq!(sys01.total_elements, 2);
    assert_eq!(sys01.hotspot_count, 2);
    assert_eq!(sys01.float_not_safe_count, 1);

    let mc_e2 = mc_res
        .elements
        .iter()
        .find(|e| e.element_id == "E2")
        .unwrap();
    assert_eq!(mc_e2.total_float, Some(25.0));
    assert_eq!(mc_e2.criticality_index, Some(58.0));
    assert_eq!(mc_e2.visual_class, "hotspot");
    assert!(mc_e2.float_not_safe);

    let mc_e3 = mc_res
        .elements
        .iter()
        .find(|e| e.element_id == "E3")
        .unwrap();
    assert_eq!(mc_e3.visual_class, "low");
    assert!(!mc_e3.float_not_safe);
}
