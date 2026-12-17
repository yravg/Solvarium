//! Deterministic multi-industry synthetic schedule generator & structural evaluator
//! (`solvarium-schedgen`, port of `app/src/schedgen/`).

pub mod calendar;
pub mod eval;
pub mod generate;
pub mod knowledge;
pub mod rng;

pub use calendar::{BuiltCalendar, REGIONS, build_calendar};
pub use eval::{NetworkMetrics, evaluate_project};
pub use generate::{
    ActMeta, GenActivity, GenPred, GenProject, GenResource, GenResult, GenSpecInput,
    ProgressVersion, ResolvedSpec, ThreePoint, ZoneInfo, generate_project, resolve_spec, zones_of,
};
pub use knowledge::{
    DriverSpec, INDUSTRIES, IndustrySpec, ItemSpec, MATERIALS, MaterialSpec, ROLES, RoleSpec,
    TYPES, TypeSpec, ZoneSpec, industry_by_id, industry_of, material_by_id, phase_name, role_by_id,
    type_by_id,
};
pub use rng::{SchedRng, Stat, hash32, js_round};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rng_determinism_and_hash() {
        assert_eq!(hash32("hello"), 0x4f9f_2cab);
        let mut r1 = SchedRng::new(42);
        let mut r2 = SchedRng::new(42);
        for _ in 0..20 {
            assert_eq!(r1.next_f64(), r2.next_f64());
            assert_eq!(r1.normal(), r2.normal());
        }
    }

    #[test]
    fn generate_road_and_building_projects() {
        let road = generate_project(&GenSpecInput {
            industry: Some("road".to_string()),
            size: Some(2.0),
            seed: Some(7),
            versions: Some(3),
            ..Default::default()
        });
        assert!(road.ok);
        assert!(road.project.activities.len() > 20);
        assert!(road.makespan > 0);
        assert_eq!(road.versions.len(), 3);

        let metrics = evaluate_project(&road.project);
        assert_eq!(metrics.n, road.project.activities.len());
        assert!(metrics.fs_share >= 0.9);
        assert_eq!(metrics.negative_lags, 0);
    }

    #[test]
    fn generate_1000_plus_scale_schedule() {
        let big = generate_project(&GenSpecInput {
            industry: Some("building".to_string()),
            size: Some(120.0),
            seed: Some(1),
            versions: Some(0),
            max_zones: Some(120),
            skip_tighten: Some(true),
            ..Default::default()
        });
        assert!(big.ok);
        assert!(big.project.activities.len() >= 1000);
        assert!(big.makespan > 0);
    }
}
