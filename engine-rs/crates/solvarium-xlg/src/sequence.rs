//! Standard installation sequence check, equal to `app/src/analysis/xlg/sequence.js` (RS-XLG.1).

use serde_json::{Map, Value, json};

/// Phase keys in the order a label is tested (removal first: "Remove TS & JKT" is a removal)
pub const PHASES: [&str; 8] = [
    "REMOVE", "HYDRO", "TIEIN", "PIPELAY", "PAINT", "HKP", "JKT", "TS",
];

/// The default rules: `(before, after)` phase pairs
pub const DEFAULT_RULES: [(&str, &str); 6] = [
    ("REMOVE", "JKT"),
    ("JKT", "TS"),
    ("TS", "HKP"),
    ("HKP", "PAINT"),
    ("PIPELAY", "HYDRO"),
    ("PIPELAY", "TIEIN"),
];

fn alnum(c: Option<&u8>) -> bool {
    c.is_some_and(u8::is_ascii_alphanumeric)
}

fn low_alnum(c: Option<&u8>) -> bool {
    c.is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

/// Byte offsets of every occurrence of `needle` in `hay` (overlapping, as JS `indexOf(needle, i + 1)` walks)
fn occurrences<'a>(hay: &'a str, needle: &'a str) -> impl Iterator<Item = usize> + 'a {
    let (h, n) = (hay.as_bytes(), needle.as_bytes());
    (0..h.len()).filter(move |&i| !n.is_empty() && h[i..].starts_with(n))
}

fn has_word(s: &str, word: &str) -> bool {
    let b = s.as_bytes();
    occurrences(s, word)
        .any(|i| !alnum(i.checked_sub(1).and_then(|j| b.get(j))) && !alnum(b.get(i + word.len())))
}

fn key(phase: &str, l: &str) -> bool {
    match phase {
        "REMOVE" => l.contains("remov"),
        "HYDRO" => l.contains("hydro"),
        "TIEIN" => l.contains("tie-in") || l.contains("tie in") || l.contains("tiein"),
        "PIPELAY" => l.contains("pipelay") || l.contains("pipe lay"),
        "PAINT" => l.contains("paint"),
        "HKP" => {
            l.contains("hook up")
                || l.contains("hookup")
                || l.contains("hook-up")
                || has_word(l, "hkp")
        }
        "JKT" => l.contains("jacket") || l.contains("jkt"),
        "TS" => l.contains("topside") || has_word(l, "ts"),
        _ => false,
    }
}

/// The phase of a bar label, or `None`
pub fn phase_of(label: &str) -> Option<&'static str> {
    let l = crate::low(label);
    PHASES.into_iter().find(|p| key(p, &l))
}

/// One platform as the check takes it: its code and the donor platform a removal names
#[derive(Debug, Clone)]
pub struct Platform {
    /// platform code
    pub code: String,
    /// the platform a topside / jacket is taken from
    pub donor: Option<String>,
}

struct Tok<'a> {
    tok: &'a str,
    code: &'a str,
}

fn tokens(platforms: &[Platform]) -> Vec<Tok<'_>> {
    let mut out: Vec<(usize, u8, usize, Tok<'_>)> = Vec::new();
    for (i, p) in platforms.iter().enumerate() {
        if !p.code.is_empty() {
            out.push((
                p.code.encode_utf16().count(),
                0,
                i,
                Tok {
                    tok: &p.code,
                    code: &p.code,
                },
            ));
        }
        if let Some(d) = p.donor.as_deref().filter(|d| !d.is_empty()) {
            out.push((
                d.encode_utf16().count(),
                1,
                i,
                Tok {
                    tok: d,
                    code: &p.code,
                },
            ));
        }
    }
    out.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
    out.into_iter().map(|t| t.3).collect()
}

fn platform_by<'a>(label: &str, toks: &[Tok<'a>]) -> Option<&'a str> {
    let b = label.as_bytes();
    toks.iter()
        .find(|t| {
            occurrences(label, t.tok).any(|i| {
                !alnum(i.checked_sub(1).and_then(|j| b.get(j)))
                    && !low_alnum(b.get(i + t.tok.len()))
            })
        })
        .map(|t| t.code)
}

/// The platform code a label names (its code or its donor's), or `None`
pub fn platform_of(label: &str, platforms: &[Platform]) -> Option<String> {
    platform_by(label, &tokens(platforms)).map(str::to_string)
}

/// `platforms` JSON (`[{ code, donor }]`) to [`Platform`]s
pub fn platforms_from_json(v: &Value) -> Vec<Platform> {
    v.as_array()
        .map(|a| {
            a.iter()
                .map(|p| Platform {
                    code: p["code"].as_str().unwrap_or_default().to_string(),
                    donor: p["donor"].as_str().map(str::to_string),
                })
                .collect()
        })
        .unwrap_or_default()
}

struct Act<'a> {
    id: &'a str,
    start: i64,
    end: i64,
}

/// one platform's acts by phase, phases in first-seen order
type ByPhase<'a> = Vec<(&'static str, Vec<Act<'a>>)>;

fn int(v: &Value) -> Option<i64> {
    let f = v.as_f64()?;
    #[allow(
        clippy::cast_possible_truncation,
        reason = "checked: finite with no fraction"
    )]
    (f.is_finite() && f.fract() == 0.0).then_some(f as i64)
}

/// One rule or exception as given: phases as JS would print them, the gap (`None` = not set), and for an exception its platform and skip
struct Rule {
    before: String,
    after: String,
    gap: Option<i64>,
    platform: Option<String>,
    skip: bool,
}

/// JS truthiness of a JSON value
fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn rule_of(r: &Value) -> Result<Rule, String> {
    let s = |k: &str| match &r[k] {
        Value::String(s) => s.clone(),
        Value::Null => "undefined".to_string(),
        v => v.to_string(),
    };
    let (before, after) = (s("before"), s("after"));
    if !PHASES.contains(&before.as_str()) || !PHASES.contains(&after.as_str()) {
        return Err(format!(
            "sequenceCheck: unknown phase in rule {before} -> {after}"
        ));
    }
    let gap =
        match &r["gap"] {
            Value::Null => None,
            g => Some(int(g).filter(|n| *n >= 0).ok_or_else(|| {
                format!("sequenceCheck: bad gap {g} in rule {before} -> {after}")
            })?),
        };
    Ok(Rule {
        before,
        after,
        gap,
        platform: r["platform"].as_str().map(str::to_string),
        skip: truthy(&r["skip"]),
    })
}

/// `sequenceCheck({ acts, platforms, rules, exceptions })`: the JSON in and out of the JS function; `Err` = the JS error text
pub fn sequence_check(input: &Value) -> Result<Value, String> {
    let rules: Vec<Rule> = match input.get("rules").and_then(Value::as_array) {
        Some(r) => r.iter().map(rule_of).collect::<Result<_, _>>()?,
        None => DEFAULT_RULES
            .iter()
            .map(|(a, b)| Rule {
                before: (*a).to_string(),
                after: (*b).to_string(),
                gap: None,
                platform: None,
                skip: false,
            })
            .collect(),
    };
    let exceptions: Vec<Rule> = match input.get("exceptions").and_then(Value::as_array) {
        Some(x) => x.iter().map(rule_of).collect::<Result<_, _>>()?,
        None => Vec::new(),
    };
    let platforms = platforms_from_json(&input["platforms"]);
    let toks = tokens(&platforms);
    let empty = Vec::new();
    let acts = input["acts"].as_array().unwrap_or(&empty);
    // platform code -> phase -> acts, platforms in first-seen order of the list
    let mut by: Vec<(&str, ByPhase<'_>)> = Vec::new();
    let mut skipped = 0_i64;
    for a in acts {
        let (id, label, start, end) = (
            a["id"].as_str(),
            a["label"].as_str(),
            int(&a["start"]),
            int(&a["end"]),
        );
        let (Some(id), Some(label), Some(start), Some(end)) = (id, label, start, end) else {
            let shown = match a.get("id") {
                None => "undefined".to_string(),
                Some(v) => v.to_string(),
            };
            return Err(format!("sequenceCheck: bad act {shown}"));
        };
        let Some(phase) = phase_of(label) else {
            skipped += 1;
            continue;
        };
        let Some(pf) = platform_by(label, &toks) else {
            skipped += 1;
            continue;
        };
        let slot = match by.iter().position(|(p, _)| *p == pf) {
            Some(i) => i,
            None => {
                by.push((pf, Vec::new()));
                by.len() - 1
            }
        };
        let phases = &mut by[slot].1;
        match phases.iter_mut().find(|(p, _)| *p == phase) {
            Some((_, v)) => v.push(Act { id, start, end }),
            None => phases.push((phase, vec![Act { id, start, end }])),
        }
    }
    let first = |code: &str| {
        platforms
            .iter()
            .position(|p| p.code == code)
            .unwrap_or(usize::MAX)
    };
    by.sort_by_key(|(p, _)| first(p));
    let mut violations = Vec::new();
    for (pf, phases) in &by {
        let get = |k: &str| phases.iter().find(|(p, _)| *p == k).map(|(_, v)| v);
        for r in &rules {
            let (rb, ra) = (&r.before, &r.after);
            let (Some(bs), Some(as_)) = (get(rb), get(ra)) else {
                continue;
            };
            let x = exceptions
                .iter()
                .find(|e| e.platform.as_deref() == Some(*pf) && e.before == *rb && e.after == *ra);
            if x.is_some_and(|x| x.skip) {
                continue;
            }
            let gap = x.and_then(|x| x.gap).or(r.gap).unwrap_or(0);
            let b = bs.iter().reduce(|best, x| {
                if x.end > best.end || (x.end == best.end && x.id < best.id) {
                    x
                } else {
                    best
                }
            });
            let a = as_.iter().reduce(|best, x| {
                if x.start < best.start || (x.start == best.start && x.id < best.id) {
                    x
                } else {
                    best
                }
            });
            if let (Some(b), Some(a)) = (b, a)
                && a.start < b.end + gap
            {
                violations.push(json!({
                    "platform": pf,
                    "before": { "id": b.id, "phase": rb, "end": b.end },
                    "after": { "id": a.id, "phase": ra, "start": a.start },
                    "overlap": b.end + gap - a.start,
                    "gap": gap,
                }));
            }
        }
    }
    let n = i64::try_from(acts.len()).unwrap_or(i64::MAX);
    let mut checked = Map::new();
    checked.insert("acts".into(), json!(n - skipped));
    checked.insert("skipped".into(), json!(skipped));
    Ok(json!({ "violations": violations, "checked": checked }))
}
