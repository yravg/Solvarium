//! Port of `subdomainOf` and `orgOf` from `server/tenantHost.mjs` (WS-001): on `<label>.<SCHEDMATE_BASE_DOMAIN>` only the
//! organisation with that subdomain is reachable. Not ported here: `info` (GET /api/tenant) and `set` (PUT /api/orgs/:org/subdomain),
//! routes of a later slice.

use crate::db::{Db, DbError, SqlValue};

/// The operator's own host labels, never an organisation.
const RESERVED: [&str; 10] = [
    "www", "api", "app", "admin", "mail", "alert", "main", "preview", "static", "status",
];

/// The organisation of a tenant host.
#[derive(Debug, Clone, PartialEq)]
pub struct Org {
    /// accounts.id
    pub id: i64,
    /// accounts.name
    pub name: String,
    /// accounts.subdomain
    pub subdomain: String,
}

/// `subdomainOf(host, baseDomain)`: `acme.base:443` on base `base` gives `acme`; the base itself, a reserved label or another domain
/// gives `None` (the plain host).
pub fn subdomain_of(host: &str, base_domain: &str) -> Option<String> {
    let lower = host.to_lowercase();
    let h = match lower.rfind(':') {
        Some(i) if i + 1 < lower.len() && lower[i + 1..].bytes().all(|b| b.is_ascii_digit()) => {
            &lower[..i]
        }
        _ => &lower[..],
    };
    let b = base_domain.to_lowercase();
    if b.is_empty() {
        return None;
    }
    let label = h.strip_suffix(&format!(".{b}"))?;
    if RESERVED.contains(&label) {
        return None;
    }
    Some(label.to_string())
}

/// `orgOf(host)`: `Ok(None)` on the plain host (JS `undefined`), `Ok(Some(None))` when no organisation has the subdomain (JS `null`,
/// answered 404 `Workspace not found.`), else the organisation.
pub async fn org_of(
    db: &Db,
    host: Option<&str>,
    base_domain: &str,
) -> Result<Option<Option<Org>>, DbError> {
    let Some(s) = subdomain_of(host.unwrap_or(""), base_domain).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let row = db
        .get(
            "SELECT id, name, subdomain FROM accounts WHERE subdomain = ?",
            vec![SqlValue::Text(s)],
        )
        .await?;
    Ok(Some(row.map(|r| {
        Org {
            id: r.get("id").and_then(SqlValue::as_i64).unwrap_or(0),
            name: r.get("name").map(SqlValue::to_text).unwrap_or_default(),
            subdomain: r
                .get("subdomain")
                .map(SqlValue::to_text)
                .unwrap_or_default(),
        }
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn subdomain_rules() {
        assert_eq!(
            subdomain_of("Acme.Solvarium.test:443", "solvarium.TEST").as_deref(),
            Some("acme")
        );
        assert_eq!(subdomain_of("solvarium.test", "solvarium.test"), None);
        assert_eq!(subdomain_of("www.solvarium.test", "solvarium.test"), None);
        assert_eq!(subdomain_of("acme.other.test", "solvarium.test"), None);
        assert_eq!(
            subdomain_of("a.b.solvarium.test", "solvarium.test").as_deref(),
            Some("a.b")
        );
        assert_eq!(subdomain_of("acme.solvarium.test", ""), None);
        assert_eq!(
            subdomain_of("acme.solvarium.test:", "solvarium.test"),
            None,
            "':' without digits stays, so no suffix match"
        );
    }
}
