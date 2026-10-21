//! Report standard, MOM and POB (RS-XLG.19): `app/src/analysis/xlg/stdMomPob.js` (`momItems`, `saveAction`, `mom`,
//! `templateCheck`, `snapshotChecks`, `newBook`). A POB here is counts, roles and person refs only, never a name or an ID number.
//! Not ported: `readPob` (it wraps `fieldPob.js` `pobRoster`, row 11's reader). Same JSON in and out; golden-tested
//! (`golden/xlg-std.json`).

use serde_json::{Map, Value, json};

use crate::std_core::{
    arr, clock, day_no, file_name, is_identity, js_str, num_str, or_val, parse_file_name, put,
    refuse, same, text, truthy,
};

const MOM_ITEMS: [(&str, &str); 9] = [
    ("HSE", "DPR 2 · events, SORC, drills, man-hours"),
    ("Weather", "DPR 1 + WX hours of the time log"),
    ("Marine", "DPR 8 · spread, movement, ROB"),
    ("Progress", "DPR 4-5 · % and the profile block"),
    ("QA / QC", "punch, NDT and ITP registers"),
    ("PTW", "DPR 2 · permits by state"),
    ("Personnel", "DPR 9-10 · POB snapshot, in / out"),
    ("Subcon & MWS", "spread + MWS approvals"),
    ("AOB", "DPR 12 concerns flagged \"carry to MOM\""),
];
const OWNER_ROLES: [&str; 11] = [
    "OCM",
    "OIM",
    "Master",
    "Planner",
    "QA / QC lead",
    "HSE advisor",
    "Diving superintendent",
    "Construction manager",
    "Contractor A",
    "Operator B",
    "Surveyor D",
];

fn item(i: usize, (name, from): (&str, &str)) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("no".into(), json!(i + 1));
    m.insert("item".into(), json!(name));
    m.insert("from".into(), json!(from));
    m
}

/// `momItems(record)`: the 9 fixed MOM items, each with its value from the DPR record of the same cut-off
///
/// # Errors
/// `bad time ...` from a malformed log row of the record.
pub fn mom_items(rec: &Value) -> Result<Value, String> {
    let empty = json!({});
    let obj = |v: Option<&Value>| -> Value { or_val(v, empty.clone()) };
    let sum = |v: Option<&Value>| {
        obj(v).as_object().map_or(0.0, |o| {
            o.values().fold(0.0, |a, b| a + crate::std_core::f(Some(b)))
        })
    };
    let len = |v: Option<&Value>| arr(Some(&or_val(v, json!([])))).len();
    let hse = obj(rec.get("hse"));
    let wx = crate::std_core::class_hours(arr(Some(&or_val(rec.get("log"), json!([])))), "WX")?;
    let or_dash = |v: Option<&Value>| match v {
        None | Some(Value::Null) => "-".to_owned(),
        v => js_str(v),
    };
    let (pob, mv) = (obj(rec.get("pob")), obj(rec.get("movement")));
    let spread = len(rec.get("spread"));
    let concerns = arr(Some(&or_val(rec.get("concerns"), json!([]))))
        .iter()
        .filter(|c| truthy(c.get("mom")))
        .count();
    let values = [
        format!(
            "{} events · SORC {} · {} drills",
            num_str(sum(hse.get("counters"))),
            num_str(sum(hse.get("sorc"))),
            len(hse.get("drills"))
        ),
        format!("WX {} h", num_str(wx)),
        format!("{spread} spread vessels"),
        format!("{} activities", len(rec.get("progress"))),
        "-".into(),
        format!("{} permits", len(hse.get("ptw"))),
        format!(
            "POB {} · in {} / out {}",
            or_dash(pob.get("count")),
            or_dash(mv.get("in")),
            or_dash(mv.get("out"))
        ),
        format!("{spread} units"),
        format!("{concerns} concerns"),
    ];
    Ok(json!(
        MOM_ITEMS
            .iter()
            .zip(values)
            .enumerate()
            .map(|(i, (it, v))| {
                let mut m = item(i, *it);
                m.insert("value".into(), json!(v));
                Value::Object(m)
            })
            .collect::<Vec<_>>()
    ))
}

/// `saveAction(a)`: an action needs an item 1-9, a text, an owner that is a role (never a name) and a due day
pub fn save_action(a: &Value) -> Value {
    let it = crate::std_core::f(a.get("item"));
    if !((1.0..=9.0).contains(&it)) {
        return refuse("item 1-9 required");
    }
    if text(Some(&or_val(a.get("text"), json!(""))))
        .trim()
        .is_empty()
    {
        return refuse("action text required");
    }
    if !a
        .get("owner")
        .and_then(Value::as_str)
        .is_some_and(|o| OWNER_ROLES.contains(&o))
    {
        return refuse("owner role required");
    }
    if day_no(a.get("due")).is_err() {
        return refuse("due date required");
    }
    json!({ "ok": true })
}

/// `mom(no, register, { close, add })`: open actions carry into this MOM until a MOM closes them; new ones get `A-<nnnn>-<nn>`;
/// per item open, closed, new and carried counts
pub fn mom(no: &Value, register: &Value, changes: Option<&Value>) -> Value {
    let c = |k: &str| arr(changes.and_then(|x| x.get(k)));
    let (close, add) = (c("close"), c("add"));
    let n4 = js_str(Some(no));
    let n4 = n4.strip_prefix("MOM-").unwrap_or(&n4);
    let (mut actions, mut refused) = (vec![], vec![]);
    for a in arr(Some(register)) {
        if a.get("status").and_then(Value::as_str) != Some("open") {
            continue;
        }
        let mut m = a.as_object().cloned().unwrap_or_default();
        let closed = close.iter().any(|x| same(Some(x), a.get("id")));
        m.insert(
            "status".into(),
            json!(if closed { "closed" } else { "open" }),
        );
        m.insert("carried".into(), json!(true));
        actions.push(m);
    }
    let mut k = 0;
    for a in add {
        let chk = save_action(a);
        if let Some(reason) = chk.get("reason") {
            refused.push(json!({ "text": or_val(a.get("text"), json!("")), "reason": reason }));
            continue;
        }
        k += 1;
        let mut m = Map::new();
        m.insert("id".into(), json!(format!("A-{n4}-{k:02}")));
        put(&mut m, "item", a.get("item"));
        m.insert("text".into(), json!(js_str(a.get("text")).trim()));
        put(&mut m, "owner", a.get("owner"));
        put(&mut m, "due", a.get("due"));
        m.insert("status".into(), json!("open"));
        m.insert("from".into(), no.clone());
        m.insert("carried".into(), json!(false));
        actions.push(m);
    }
    let items: Vec<Value> = MOM_ITEMS
        .iter()
        .enumerate()
        .map(|(i, it)| {
            let on: Vec<&Map<String, Value>> = actions
                .iter()
                .filter(|a| same(a.get("item"), Some(&json!(i + 1))))
                .collect();
            let count =
                |p: &dyn Fn(&Map<String, Value>) -> bool| on.iter().filter(|a| p(a)).count();
            let status = |a: &Map<String, Value>, s: &str| {
                a.get("status").and_then(Value::as_str) == Some(s)
            };
            let carried = |a: &Map<String, Value>| truthy(a.get("carried"));
            let mut m = item(i, *it);
            m.insert("open".into(), json!(count(&|a| status(a, "open"))));
            m.insert("closed".into(), json!(count(&|a| status(a, "closed"))));
            m.insert("new".into(), json!(count(&|a| !carried(a))));
            m.insert("carried".into(), json!(count(&carried)));
            Value::Object(m)
        })
        .collect();
    json!({ "no": no, "items": items, "actions": actions, "refused": refused })
}

/// `templateCheck(templates)`: the identity columns found in the POB templates (none allowed)
pub fn template_check(templates: &Value) -> Value {
    let mut identity = vec![];
    for t in arr(Some(templates)) {
        for c in arr(t.get("columns")) {
            if is_identity(Some(c)) {
                let mut m = Map::new();
                put(&mut m, "template", t.get("name"));
                m.insert("column".into(), c.clone());
                identity.push(Value::Object(m));
            }
        }
    }
    json!({ "ok": identity.is_empty(), "identity": identity })
}

/// `snapshotChecks(roster, { date, capacity })`: the 4 checks at the cut-off (duplicate ref, expired certificate, capacity,
/// departure without arrival); a failed one blocks the issue of the DPR
pub fn snapshot_checks(roster: &Value, opts: &Value) -> Value {
    let roster = arr(Some(roster));
    let date = opts.get("date").and_then(Value::as_str).unwrap_or("");
    let has_date = opts.get("date").is_some_and(Value::is_string);
    let le = |v: Option<&Value>| has_date && v.and_then(Value::as_str).is_some_and(|x| x <= date);
    let on: Vec<&Value> = roster
        .iter()
        .filter(|p| {
            truthy(p.get("arrived"))
                && le(p.get("arrived"))
                && !(truthy(p.get("departed")) && le(p.get("departed")))
        })
        .collect();
    let (mut seen, mut dup): (Vec<Value>, Vec<Value>) = (vec![], vec![]);
    for p in &on {
        let r = p.get("ref").cloned().unwrap_or(Value::Null);
        if seen.contains(&r) && !dup.contains(&r) {
            dup.push(r.clone());
        }
        seen.push(r);
    }
    let rf = |p: &&Value| p.get("ref").cloned().unwrap_or(Value::Null);
    let expired: Vec<Value> = on
        .iter()
        .filter(|p| p.get("cert").and_then(Value::as_str) == Some("expired"))
        .map(rf)
        .collect();
    let no_arrival: Vec<Value> = roster
        .iter()
        .filter(|p| truthy(p.get("departed")) && !truthy(p.get("arrived")))
        .map(|p| rf(&p))
        .collect();
    let cap = crate::std_core::f(opts.get("capacity"));
    #[allow(clippy::cast_precision_loss, reason = "a head count")]
    let pob = on.len() as f64;
    let checks = [
        ("duplicate", dup.is_empty(), dup),
        ("expired", expired.is_empty(), expired),
        (
            "capacity",
            pob <= cap,
            vec![json!(format!(
                "{} / {}",
                on.len(),
                js_str(opts.get("capacity"))
            ))],
        ),
        ("noArrival", no_arrival.is_empty(), no_arrival),
    ];
    let blocks = checks.iter().any(|c| !c.1);
    json!({ "pob": on.len(), "checks": checks.into_iter().map(|(id, pass, detail)| json!({ "id": id, "pass": pass, "detail": detail })).collect::<Vec<_>>(),
        "blocksIssue": blocks })
}

const BOOK_DOCS: [(&str, &str); 4] = [
    ("DPR-0001", "xlsx"),
    ("MOM-0001", "docx"),
    ("POB", "xlsx"),
    ("BOOK", "xlsx"),
];

fn prj_ok(s: &str) -> bool {
    let b = s.as_bytes();
    (1..=8).contains(&b.len())
        && b.first().is_some_and(u8::is_ascii_uppercase)
        && b.iter()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
}

fn tz_ok(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 6
        && matches!(b.first(), Some(b'+' | b'-'))
        && matches!(b.get(1..3), Some([b'0', b'0'..=b'9'] | [b'1', b'0'..=b'4']))
        && b.get(3) == Some(&b':')
        && matches!(b.get(4..), Some(b"00" | b"30" | b"45"))
}

/// `newBook(project, existing)`: the R0 files of a new project (DPR, MOM, POB and book per vessel with a profile); lane-only
/// vessels get none; a name in `existing` is never overwritten
pub fn new_book(p: &Value, existing: Option<&Value>) -> Value {
    if !prj_ok(&text(Some(&or_val(p.get("prj"), json!(""))))) {
        return refuse("project code: capitals and digits, up to 8");
    }
    if !tz_ok(&text(Some(&or_val(p.get("tz"), json!(""))))) {
        return refuse("time zone as +07:00");
    }
    if clock(p.get("cutoff")).is_none() {
        return refuse("cut-off as hh:mm");
    }
    if day_no(p.get("first")).is_err() {
        return refuse("first cut-off date required");
    }
    let have = arr(existing);
    let (mut files, mut skipped, mut lanes, mut refused) = (vec![], vec![], vec![], vec![]);
    for v in arr(p.get("vessels")) {
        if !truthy(v.get("profile")) {
            lanes.push(v.get("name").cloned().unwrap_or(Value::Null));
            continue;
        }
        for (doc, ext) in BOOK_DOCS {
            let mut parts = Map::new();
            put(&mut parts, "prj", p.get("prj"));
            put(&mut parts, "vessel", v.get("name"));
            parts.insert("doc".into(), json!(doc));
            put(&mut parts, "cutoff", p.get("first"));
            parts.insert("rev".into(), json!(0));
            parts.insert("ext".into(), json!(ext));
            let name = file_name(&Value::Object(parts));
            if parse_file_name(&json!(name)).get("ok") != Some(&json!(true)) {
                refused.push(json!(name));
                continue;
            }
            let mut m = Map::new();
            put(&mut m, "vessel", v.get("name"));
            put(&mut m, "profile", v.get("profile"));
            m.insert("doc".into(), json!(doc));
            m.insert("name".into(), json!(name));
            let target = if have.iter().any(|x| x.as_str() == Some(name.as_str())) {
                &mut skipped
            } else {
                &mut files
            };
            target.push(Value::Object(m));
        }
    }
    json!({ "ok": refused.is_empty(), "files": files, "skipped": skipped, "lanes": lanes, "refused": refused })
}
