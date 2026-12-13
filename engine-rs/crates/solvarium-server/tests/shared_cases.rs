//! EXT-009: the 99 shared People & Access / Feedback cases of the pinned yravg-extensions (`cases/access-feedback-cases.json`,
//! the JS answers) against the pinned Rust cores this server uses. The JS half runs in `app/scripts/test-shared-access.mjs`.
//! The file is read from the npm copy of the same pinned commit (`app/node_modules/@yravg/extensions`, `npm ci` in `app/`).

#![allow(
    clippy::expect_used,
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test helpers fail the test"
)]

use serde_json::{Value, json};
use yravg_access_core::crypto::is_passcode_shape;
use yravg_access_core::gate::{self, AdminRules, GuestRules};
use yravg_access_core::log::log_limit;
use yravg_access_core::model::{Access, sees_project, valid_user_id};
use yravg_access_core::policy::clean_hidden_basic;
use yravg_access_core::store::norm_emails;
use yravg_feedback_core::{clip, summary_of, valid_commit, valid_id, valid_status};

fn cases() -> Option<Value> {
    let p = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../app/node_modules/@yravg/extensions/cases/access-feedback-cases.json"
    );
    match std::fs::read_to_string(p) {
        Ok(t) => Some(serde_json::from_str(&t).expect("cases json")),
        Err(_) if std::env::var_os("CI").is_some() => None,
        Err(e) => panic!("{p}: {e} (run npm ci in app/)"),
    }
}

fn strs(v: &Value) -> Vec<String> {
    v.as_array()
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

#[test]
fn the_99_shared_cases_match_the_js_answers() {
    let Some(c) = cases() else {
        println!("SKIP  shared cases: no app/node_modules in CI");
        return;
    };
    let mut n = 0;
    let s = |v: &Value| v.as_str().unwrap().to_string();
    for (g, list) in c.as_object().unwrap() {
        for t in list.as_array().unwrap() {
            let i = &t["in"];
            let got = match g.as_str() {
                "userId" => json!(valid_user_id(&s(i))),
                "emails" => match norm_emails(&strs(i)) {
                    Ok(e) => json!({"ok": true, "emails": e}),
                    Err(e) => json!({"ok": false, "error": e}),
                },
                "seesProject" => {
                    json!(sees_project(
                        Access::parse(i["access"].as_str().unwrap()).unwrap(),
                        &strs(&i["projects"]),
                        i["id"].as_str().unwrap()
                    ))
                }
                "guestAllows" => {
                    let r = GuestRules {
                        get_prefixes: strs(&t["rules"]["get_prefixes"]),
                        post_exact: strs(&t["rules"]["post_exact"]),
                    };
                    json!(gate::guest_allows(
                        &r,
                        i[0].as_str().unwrap(),
                        i[1].as_str().unwrap()
                    ))
                }
                "adminOnly" => {
                    let r = AdminRules {
                        prefixes: strs(&t["rules"]["prefixes"]),
                        exempt: strs(&t["rules"]["exempt"]),
                        write_prefixes: strs(&t["rules"]["write_prefixes"]),
                    };
                    json!(gate::admin_only(
                        &r,
                        i[0].as_str().unwrap(),
                        i[1].as_str().unwrap()
                    ))
                }
                "logLimit" => json!(log_limit(i.as_str())),
                "hidden" => {
                    let known = strs(&i["known"]);
                    let k: Vec<&str> = known.iter().map(String::as_str).collect();
                    match clean_hidden_basic(
                        &strs(&i["list"]),
                        if k.is_empty() { None } else { Some(&k) },
                    ) {
                        Ok(h) => json!({"ok": true, "hidden": h}),
                        Err(e) => json!({"ok": false, "error": e}),
                    }
                }
                "passcodeShape" => json!(is_passcode_shape(&s(i))),
                "fbId" => json!(valid_id(&s(i))),
                "fbStatus" => json!(valid_status(&s(i))),
                "fbCommit" => json!(valid_commit(&s(i))),
                "fbClip" => json!(clip(&s(&i["s"]), i["n"].as_u64().unwrap() as usize)),
                "fbSummary" => json!(summary_of(&s(i))),
                other => panic!("no runner for case group {other}"),
            };
            assert_eq!(got, t["out"], "{g} {i}");
            n += 1;
        }
    }
    assert_eq!(n, 99, "the pinned cases file has 99 shared cases");
}
