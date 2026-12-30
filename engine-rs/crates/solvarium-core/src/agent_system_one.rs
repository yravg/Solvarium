//! TypeSafe Jev "System One" wire request & error formatter
//! (port of `app/src/agent/systemOne.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum SystemOneQuestion {
    Choice {
        instructions: String,
        criteria: BTreeMap<String, String>,
    },
    Noul {
        instructions: String,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SystemOneProviderConfig {
    #[serde(rename = "baseUrl", default)]
    pub base_url: Option<String>,
    #[serde(rename = "apiKey", default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SystemOneHeaders {
    #[serde(rename = "Content-Type")]
    pub content_type: String,
    #[serde(rename = "Authorization")]
    pub authorization: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SystemOneBody {
    pub model: String,
    pub state: Value,
    pub questions: BTreeMap<String, SystemOneQuestion>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SystemOneRequestPayload {
    pub url: String,
    pub headers: SystemOneHeaders,
    pub body: SystemOneBody,
}

#[must_use]
pub fn choice_q(instructions: &str, criteria: BTreeMap<String, String>) -> SystemOneQuestion {
    SystemOneQuestion::Choice {
        instructions: instructions.to_string(),
        criteria,
    }
}

#[must_use]
pub fn noul_q(instructions: &str) -> SystemOneQuestion {
    SystemOneQuestion::Noul {
        instructions: instructions.to_string(),
    }
}

#[must_use]
pub fn system_one_request(
    p: &SystemOneProviderConfig,
    state: Value,
    questions: BTreeMap<String, SystemOneQuestion>,
) -> SystemOneRequestPayload {
    let base = p.base_url.as_deref().unwrap_or("").trim_end_matches('/');
    let key = p.api_key.as_deref().unwrap_or("");
    let model = p
        .model
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or("jev-latest")
        .to_string();
    SystemOneRequestPayload {
        url: format!("{base}/systemone"),
        headers: SystemOneHeaders {
            content_type: "application/json".into(),
            authorization: format!("Bearer {key}"),
        },
        body: SystemOneBody {
            model,
            state,
            questions,
        },
    }
}

#[must_use]
pub fn http_error_message(status: u16, detail: &str) -> String {
    match status {
        401 => "Key rejected (HTTP 401). Create a new TypeSafe key and paste it.".into(),
        429 => "Rate limited by TypeSafe (HTTP 429). Retry later.".into(),
        529 => "TypeSafe is overloaded (HTTP 529). Retry later.".into(),
        _ => {
            if detail.is_empty() {
                format!("TypeSafe HTTP {status}")
            } else {
                let clipped: String = detail.chars().take(200).collect();
                format!("TypeSafe HTTP {status}: {clipped}")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn builds_request_and_formats_errors() {
        let mut qs = BTreeMap::new();
        qs.insert(
            "op".into(),
            choice_q(
                "Which op?",
                BTreeMap::from([("none".into(), "None".into())]),
            ),
        );
        qs.insert("shorter".into(), noul_q("Shorter?"));
        let req = system_one_request(
            &SystemOneProviderConfig {
                base_url: Some("https://api.typesafe.ai///".into()),
                api_key: Some("ts_123".into()),
                model: None,
            },
            json!({"request": "cut 2 days"}),
            qs,
        );
        assert_eq!(req.url, "https://api.typesafe.ai/systemone");
        assert_eq!(req.headers.authorization, "Bearer ts_123");
        assert_eq!(req.body.model, "jev-latest");
        assert_eq!(
            http_error_message(401, ""),
            "Key rejected (HTTP 401). Create a new TypeSafe key and paste it."
        );
    }
}
