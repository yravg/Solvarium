use serde_json::{Value, json};
use solvarium_p6_cpm::solve_p6_input;

#[test]
fn hand_calculated_networks() {
    let matrix: Value = serde_json::from_str(include_str!("matrix.json")).unwrap();
    let mut failures = Vec::new();
    for case in matrix["cases"].as_array().unwrap() {
        let mut input = case.clone();
        input["cals"] = matrix["cals"].clone();
        input["unit"] = json!(60000);
        let result = solve_p6_input(serde_json::from_value(input).unwrap());
        assert!(result.ok, "{}", case["name"]);
        let mut actual = json!(result);
        actual["paths"] = json!(
            result
                .float_paths
                .iter()
                .enumerate()
                .map(|(i, p)| {
                    assert_eq!(p.path_no, i + 1);
                    &p.tasks
                })
                .collect::<Vec<_>>()
        );
        for (key, expected) in case["expect"].as_object().unwrap() {
            let mut want = expected.clone();
            if matches!(key.as_str(), "ES" | "EF" | "LS" | "LF" | "RS") {
                for v in want.as_array_mut().unwrap() {
                    if let Some(t) = v.as_i64() {
                        *v = json!(t * 60000);
                    }
                }
            }
            if actual[key] != want {
                failures.push(format!(
                    "{} {key}: expected {want}, got {}",
                    case["name"], actual[key]
                ));
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
