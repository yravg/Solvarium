//! Pure Rust port of `app/src/plugins/commands.ts` (PLG-011).
//! Command ID formatting, Spider-script command descriptor generation with
//! hotkey canonicalization & collision filtering, and surface placement filtering.

use std::collections::HashSet;

use serde_json::{Value, json};

const MOD_ORDER: &[&str] = &["Ctrl", "Alt", "Shift", "Meta"];
const GROUPS: &[&str] = &[
    "home",
    "plan",
    "schedule",
    "analyse",
    "report",
    "assist",
    "addins",
    "community",
    "teams",
    "learn",
];

fn canon_group(g: &str) -> Option<&'static str> {
    match g {
        "resources" | "model" => Some("schedule"),
        "risk" | "fuse" => Some("analyse"),
        "new" => Some("learn"),
        "mode" => None,
        other => GROUPS.iter().copied().find(|&id| id == other),
    }
}

fn key_alias(tok: &str, tc: &str) -> Option<&'static str> {
    for candidate in [tok, tc] {
        match candidate {
            "Bksp" | "Backspace" => return Some("BkSp"),
            "Control" | "Cmd" | "Command" => return Some("Ctrl"),
            "Option" | "Opt" => return Some("Alt"),
            "Delete" => return Some("Del"),
            "Insert" => return Some("Ins"),
            "Escape" => return Some("Esc"),
            "Return" => return Some("Enter"),
            "+" => return Some("Plus"),
            _ => {}
        }
    }
    None
}

/// Canonicalize a keyboard shortcut combo (matching `workspace/logic/keys.js::canon`).
#[must_use]
pub fn canon_hotkey(combo: &str) -> String {
    let trimmed = combo.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    // Collapse whitespace around '+'
    let mut s = String::with_capacity(trimmed.len());
    let chars: Vec<char> = trimmed.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '+' {
            while s.ends_with(char::is_whitespace) {
                s.pop();
            }
            s.push('+');
            i += 1;
            while i < chars.len() && chars[i].is_whitespace() {
                i += 1;
            }
        } else {
            s.push(chars[i]);
            i += 1;
        }
    }
    if s.ends_with("++") {
        s.truncate(s.len() - 2);
        s.push_str("+Plus");
    }
    let toks: Vec<&str> = s.split('+').filter(|t| !t.is_empty()).collect();
    if toks.is_empty() {
        return String::new();
    }
    let mut mods: HashSet<String> = HashSet::new();
    let mut key = String::new();
    for (idx, tok) in toks.iter().enumerate() {
        let mut chs = tok.chars();
        let tc = match chs.next() {
            Some(c) => format!("{}{}", c.to_uppercase(), chs.as_str().to_lowercase()),
            None => String::new(),
        };
        let t = key_alias(tok, &tc).map(String::from).unwrap_or(tc);
        if idx + 1 < toks.len() {
            if !MOD_ORDER.contains(&t.as_str()) {
                return String::new();
            }
            mods.insert(t);
        } else {
            key = t;
        }
    }
    if key.is_empty() || MOD_ORDER.contains(&key.as_str()) {
        return String::new();
    }
    if key.chars().count() == 1 {
        if let Some(c) = key.chars().next()
            && c.is_ascii_alphabetic()
        {
            key = c.to_ascii_uppercase().to_string();
        }
    } else if (key.starts_with('f') || key.starts_with('F'))
        && (2..=3).contains(&key.len())
        && key[1..].bytes().all(|b| b.is_ascii_digit())
    {
        key = key.to_ascii_uppercase();
    } else if let Some(first) = key.chars().next() {
        let rest = &key[first.len_utf8()..];
        key = format!("{}{rest}", first.to_uppercase());
    }
    if mods.contains("Shift") && key.chars().count() == 1 {
        let is_alnum = key
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
        if !is_alnum {
            if key == "/" {
                mods.remove("Shift");
                key = "?".to_string();
            } else {
                mods.remove("Shift");
            }
        }
    }
    let mut parts: Vec<String> = MOD_ORDER
        .iter()
        .filter(|&&m| mods.contains(m))
        .map(|&m| m.to_string())
        .collect();
    parts.push(key);
    parts.join("+")
}

#[must_use]
pub fn command_id(key: &str, id: &str) -> String {
    format!("x:{key}:{id}")
}

/// Build runtime descriptors for an extension record's Spider-script commands.
#[must_use]
pub fn command_descriptors(record: &Value, taken: &HashSet<String>) -> Vec<Value> {
    let Some(m) = record.get("manifest").and_then(Value::as_object) else {
        return Vec::new();
    };
    let m_key = m.get("key").and_then(Value::as_str).unwrap_or("");
    let m_name = m.get("name").and_then(Value::as_str).unwrap_or("");
    let m_ver = m.get("version").and_then(Value::as_str).unwrap_or("");
    let m_icon = m.get("icon").cloned().unwrap_or(Value::Null);
    let author_name = m
        .get("author")
        .and_then(|a| a.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let author_verified = m
        .get("author")
        .and_then(|a| a.get("verified"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let wins: HashSet<&str> = m
        .get("windows")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|w| w.get("id").and_then(Value::as_str))
                .collect()
        })
        .unwrap_or_default();

    m.get("commands")
        .and_then(Value::as_array)
        .map(|cmds| {
            cmds.iter()
                .filter(|c| {
                    c.get("kind").and_then(Value::as_str) == Some("spider-script")
                        && c.get("id")
                            .and_then(Value::as_str)
                            .is_some_and(|id| !wins.contains(id))
                })
                .map(|c| {
                    let cid = c.get("id").and_then(Value::as_str).unwrap_or("");
                    let pl = c
                        .get("placements")
                        .and_then(Value::as_array)
                        .cloned()
                        .unwrap_or_default();
                    let hk = pl.iter().find_map(|p| {
                        p.get("hotkey")
                            .and_then(Value::as_str)
                            .filter(|s| !s.is_empty())
                    });
                    let hotkey = hk
                        .filter(|h| !taken.contains(&canon_hotkey(h)))
                        .map(|h| Value::String(h.to_string()))
                        .unwrap_or(Value::Null);
                    let name = c
                        .get("name")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .map(String::from)
                        .or_else(|| {
                            pl.iter()
                                .find_map(|p| {
                                    p.get("label")
                                        .and_then(Value::as_str)
                                        .filter(|s| !s.is_empty())
                                })
                                .map(String::from)
                        })
                        .unwrap_or_else(|| format!("{m_name}: {cid}"));
                    let icon = c
                        .get("icon")
                        .filter(|v| !v.is_null() && v.as_str() != Some(""))
                        .cloned()
                        .unwrap_or_else(|| {
                            if m_icon.as_str() == Some("") {
                                Value::Null
                            } else {
                                m_icon.clone()
                            }
                        });
                    json!({
                        "id": command_id(m_key, cid),
                        "name": name,
                        "category": "automation",
                        "keywords": [m_key, m_name, cid, "extension", "command", "script"],
                        "hotkey": hotkey,
                        "size": { "w": 620, "h": 480 },
                        "icon": icon,
                        "placements": pl,
                        "ext": {
                            "pack": m_key,
                            "version": m_ver,
                            "command": cid,
                            "kind": "spider-script",
                            "file": c.get("file").cloned().unwrap_or(Value::Null),
                            "author": author_name,
                            "verified": author_verified,
                        }
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Filter descriptors placed on a specific surface (`ribbon.group`, `gantt.rowMenu`, `palette`).
#[must_use]
pub fn placed_at(
    features: &[Value],
    at: &str,
    gid: Option<&str>,
    activity: Option<&Value>,
) -> Vec<Value> {
    features
        .iter()
        .filter(|f| {
            let has_ext = f.get("ext").is_some_and(|e| {
                e.get("command")
                    .is_some_and(|v| !v.is_null() && v != &json!(false) && v != &json!(""))
                    || e.get("window")
                        .is_some_and(|v| !v.is_null() && v != &json!(false) && v != &json!(""))
            });
            if !has_ext {
                return false;
            }
            f.get("placements")
                .and_then(Value::as_array)
                .is_some_and(|pls| {
                    pls.iter().any(|p| {
                        if p.get("at").and_then(Value::as_str) != Some(at) {
                            return false;
                        }
                        if at == "ribbon.group" {
                            let tab = p
                                .get("tab")
                                .and_then(Value::as_str)
                                .filter(|s| !s.is_empty());
                            return match tab {
                                None => true,
                                Some(t) => Some(t) == gid || canon_group(t) == gid,
                            };
                        }
                        if at == "gantt.rowMenu" {
                            let Some(act) = activity.filter(|v| !v.is_null()) else {
                                return false;
                            };
                            let sel = p
                                .get("when")
                                .and_then(|w| w.get("selected"))
                                .and_then(Value::as_str);
                            return match sel {
                                None | Some("") | Some("activity") => true,
                                Some("milestone") => {
                                    act.get("dur").and_then(Value::as_f64).unwrap_or(0.0) <= 0.0
                                }
                                _ => false,
                            };
                        }
                        true
                    })
                })
        })
        .cloned()
        .collect()
}

#[must_use]
pub fn placement_label(feature: &Value, at: &str) -> String {
    feature
        .get("placements")
        .and_then(Value::as_array)
        .and_then(|pls| {
            pls.iter().find_map(|p| {
                if p.get("at").and_then(Value::as_str) == Some(at) {
                    p.get("label")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .map(String::from)
                } else {
                    None
                }
            })
        })
        .unwrap_or_else(|| {
            feature
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_descriptors_and_filters_placements() {
        let rec = json!({
            "manifest": {
                "key": "acme.tools",
                "name": "Acme",
                "version": "1.0.0",
                "author": {"name": "Alice", "verified": true},
                "commands": [
                    {
                        "id": "fix",
                        "kind": "spider-script",
                        "file": "fix.sps",
                        "placements": [
                            {"at": "ribbon.group", "tab": "risk", "label": "Fix Risks", "hotkey": "ctrl+shift+r"}
                        ]
                    }
                ]
            }
        });
        let descs = command_descriptors(&rec, &HashSet::new());
        assert_eq!(descs.len(), 1);
        assert_eq!(descs[0]["id"], json!("x:acme.tools:fix"));
        assert_eq!(descs[0]["hotkey"], json!("ctrl+shift+r"));
        let placed = placed_at(&descs, "ribbon.group", Some("analyse"), None);
        assert_eq!(placed.len(), 1);
        assert_eq!(placement_label(&placed[0], "ribbon.group"), "Fix Risks");
    }

    #[test]
    fn malformed_record_returns_empty() {
        assert!(command_descriptors(&Value::Null, &HashSet::new()).is_empty());
        assert!(placed_at(&[], "ribbon.group", None, None).is_empty());
    }
}
