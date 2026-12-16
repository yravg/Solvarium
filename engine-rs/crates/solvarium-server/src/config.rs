//! What the API reads at start, as `server/index.mjs` and `app/buildinfo.mjs` read it: the repo root (`SOLVARIUM_ROOT`, else the
//! nearest folder above the binary or the working folder that holds `server/db/migrations` and `app/package.json`), the version and
//! commit of GET /health (`buildInfo`: `app/package.json` version; `SCHEDMATE_COMMIT`, `GITHUB_SHA` or `git rev-parse HEAD` in `app/`,
//! else `dev`; first 7 characters), `PORT` (default 33034), `HOST` (default 127.0.0.1), `APP_URL`, `NODE_ENV`, `SCHEDMATE_TRUST_PROXY` / `TRUST_PROXY`,
//! `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, `SCHEDMATE_BASE_DOMAIN`. Env vars of later slices (mail, AI, billing, SSO, backups)
//! are not read yet.

use crate::{hardening, js};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// A snapshot of the environment (`process.env`); values that are not UTF-8 are read lossily.
pub type Env = BTreeMap<String, String>;

/// The current process environment.
pub fn env_now() -> Env {
    std::env::vars_os()
        .map(|(k, v)| {
            (
                k.to_string_lossy().into_owned(),
                v.to_string_lossy().into_owned(),
            )
        })
        .collect()
}

/// `process.env[name] || ''`.
fn var<'a>(env: &'a Env, name: &str) -> &'a str {
    env.get(name).map_or("", String::as_str)
}

/// The start configuration of the pipeline.
#[derive(Debug, Clone, Default)]
pub struct Config {
    /// `Number(PORT) || 33034`
    pub port: u16,
    /// `HOST`, the bind address (`bind_ip`; empty = 127.0.0.1). A container behind Caddy sets 0.0.0.0.
    pub host: String,
    /// `APP_URL` (empty when unset)
    pub app_url: String,
    /// `NODE_ENV === 'production'`: HSTS and the Secure cookie flag
    pub production: bool,
    /// `trustProxyFrom()`
    pub trust_proxy: bool,
    /// Google sign-in configured: both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set
    pub google: bool,
    /// `GOOGLE_CLIENT_ID` (the consent URL of /api/auth/google/start, the `aud` of the id token)
    pub google_client_id: String,
    /// `GOOGLE_CLIENT_SECRET` (the token exchange)
    pub google_client_secret: String,
    /// The Google token endpoint (`crate::google::TOKEN_URL`; not read from the env, as Node hardcodes it; tests set it)
    pub google_token_url: String,
    /// `SCHEDMATE_BASE_DOMAIN`
    pub base_domain: String,
    /// `SCHEDMATE_SIGNUP === 'invite'`
    pub signup_invite: bool,
    /// `SCHEDMATE_ADMIN_EMAILS` split on `,` (raw items)
    pub admins: Vec<String>,
    /// `SCHEDMATE_PRIVILEGED_EMAILS` split on `,` (Aside / bot accounts allowed non-demo project & library reads)
    pub privileged: Vec<String>,
    /// `APP_NAME || 'Solvarium'`
    pub brand: String,
    /// `MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM` (`None` when unset)
    pub mail: [Option<String>; 3],
}

impl Config {
    /// Reads the configuration from an environment snapshot.
    pub fn from_env(env: &Env) -> Config {
        Config {
            port: port_of(var(env, "PORT")),
            host: var(env, "HOST").trim().to_string(),
            app_url: var(env, "APP_URL").to_string(),
            production: var(env, "NODE_ENV") == "production",
            trust_proxy: hardening::trust_proxy_from(
                env.get("SCHEDMATE_TRUST_PROXY").map(String::as_str),
                env.get("TRUST_PROXY").map(String::as_str),
            ),
            google: !var(env, "GOOGLE_CLIENT_ID").is_empty()
                && !var(env, "GOOGLE_CLIENT_SECRET").is_empty(),
            google_client_id: var(env, "GOOGLE_CLIENT_ID").to_string(),
            google_client_secret: var(env, "GOOGLE_CLIENT_SECRET").to_string(),
            google_token_url: crate::google::TOKEN_URL.to_string(),
            base_domain: var(env, "SCHEDMATE_BASE_DOMAIN").to_string(),
            signup_invite: var(env, "SCHEDMATE_SIGNUP") == "invite",
            admins: var(env, "SCHEDMATE_ADMIN_EMAILS")
                .split(',')
                .map(str::to_string)
                .collect(),
            privileged: var(env, "SCHEDMATE_PRIVILEGED_EMAILS")
                .split(',')
                .map(str::to_string)
                .collect(),
            brand: Some(var(env, "APP_NAME"))
                .filter(|b| !b.is_empty())
                .unwrap_or("Solvarium")
                .to_string(),
            mail: ["MAIL_PROVIDER", "MAIL_API_KEY", "MAIL_FROM"].map(|k| env.get(k).cloned()),
        }
    }
}

/// The listen address for `HOST`: empty or `localhost` -> 127.0.0.1 (local runs answer this computer only); an IP literal
/// (`0.0.0.0`, `::`, `[::1]`) as given; anything else is an error, so a typo never binds a public interface by accident.
pub fn bind_ip(host: &str) -> Result<std::net::IpAddr, String> {
    let h = host.trim();
    match h {
        "" | "localhost" => Ok(std::net::Ipv4Addr::LOCALHOST.into()),
        _ => h
            .trim_start_matches('[')
            .trim_end_matches(']')
            .parse()
            .map_err(|_| format!("HOST must be an IP address or localhost, not {h:?}")),
    }
}

/// `Number(v) || 33034` for a port: a trimmed decimal port other than 0, else the default.
fn port_of(v: &str) -> u16 {
    js::trim(v)
        .parse::<u16>()
        .ok()
        .filter(|p| *p != 0)
        .unwrap_or(33034)
}

/// A start failure, printed before the process exits with status 1.
#[derive(Debug)]
pub enum ConfigError {
    /// No folder with `server/db/migrations` and `app/package.json` found.
    NoRoot,
    /// `app/package.json` unreadable or without a version.
    Version(String),
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConfigError::NoRoot => write!(
                f,
                "cannot find the repo root (server/db/migrations and app/package.json): set SOLVARIUM_ROOT to the repo folder"
            ),
            ConfigError::Version(m) => write!(f, "app/package.json: {m}"),
        }
    }
}

impl std::error::Error for ConfigError {}

fn is_root(p: &Path) -> bool {
    p.join("server").join("db").join("migrations").is_dir()
        && p.join("app").join("package.json").is_file()
}

/// The repo root: `SOLVARIUM_ROOT`, else the first folder above the binary, else above the working folder, that is a root.
pub fn find_root(env: &Env) -> Result<PathBuf, ConfigError> {
    if let Some(r) = env.get("SOLVARIUM_ROOT").filter(|r| !r.is_empty()) {
        let p = PathBuf::from(r);
        return if is_root(&p) {
            Ok(p)
        } else {
            Err(ConfigError::NoRoot)
        };
    }
    let starts = [std::env::current_exe().ok(), std::env::current_dir().ok()];
    starts
        .into_iter()
        .flatten()
        .find_map(|s| s.ancestors().find(|a| is_root(a)).map(Path::to_path_buf))
        .ok_or(ConfigError::NoRoot)
}

/// The migrations folder of a root.
pub fn migrations_dir(root: &Path) -> PathBuf {
    root.join("server").join("db").join("migrations")
}

/// `buildInfo()`: `{ version, commit }`.
#[derive(Debug, Clone, PartialEq)]
pub struct BuildInfo {
    /// `app/package.json` version
    pub version: String,
    /// the commit, at most 7 characters
    pub commit: String,
}

/// `buildInfo(env)` for a repo root.
pub fn build_info(root: &Path, env: &Env) -> Result<BuildInfo, ConfigError> {
    let text = std::fs::read_to_string(root.join("app").join("package.json"))
        .map_err(|e| ConfigError::Version(e.to_string()))?;
    let pkg: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| ConfigError::Version(e.to_string()))?;
    let version = pkg
        .get("version")
        .and_then(serde_json::Value::as_str)
        .ok_or(ConfigError::Version("no version string".into()))?
        .to_string();
    let mut commit = [var(env, "SCHEDMATE_COMMIT"), var(env, "GITHUB_SHA")]
        .into_iter()
        .find(|c| !c.is_empty())
        .map(str::to_string);
    if commit.is_none() {
        let out = Command::new("git")
            .args(["rev-parse", "HEAD"])
            .current_dir(root.join("app"))
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output();
        commit = Some(match out {
            Ok(o) if o.status.success() => {
                js::trim(&String::from_utf8_lossy(&o.stdout)).to_string()
            }
            _ => "dev".to_string(),
        });
    }
    Ok(BuildInfo {
        version,
        commit: js::slice_utf16(&commit.unwrap_or_default(), 7),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(pairs: &[(&str, &str)]) -> Env {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn config_reads_like_index_mjs() {
        let c = Config::from_env(&env(&[
            ("PORT", " 4100 "),
            ("NODE_ENV", "production"),
            ("GOOGLE_CLIENT_ID", "x"),
        ]));
        assert_eq!((c.port, c.production, c.google), (4100, true, false));
        assert_eq!(Config::from_env(&env(&[("PORT", "abc")])).port, 33034);
        assert_eq!(Config::from_env(&env(&[("PORT", "0")])).port, 33034);
        let g = Config::from_env(&env(&[
            ("GOOGLE_CLIENT_ID", "x"),
            ("GOOGLE_CLIENT_SECRET", "y"),
            ("TRUST_PROXY", "1"),
        ]));
        assert!(g.google && g.trust_proxy && !g.production);
    }

    #[test]
    fn host_defaults_to_loopback() {
        use std::net::IpAddr;
        let ip = |s: &str| s.parse::<IpAddr>().unwrap();
        assert_eq!(Config::from_env(&env(&[])).host, "");
        assert_eq!(
            bind_ip(&Config::from_env(&env(&[])).host),
            Ok(ip("127.0.0.1"))
        );
        assert_eq!(bind_ip("localhost"), Ok(ip("127.0.0.1")));
        assert_eq!(bind_ip(" 0.0.0.0 "), Ok(ip("0.0.0.0")));
        assert_eq!(bind_ip("::"), Ok(ip("::")));
        assert_eq!(bind_ip("[::1]"), Ok(ip("::1")));
        assert!(bind_ip("example.com").is_err());
        assert!(bind_ip("0.0.0.0:80").is_err());
    }

    #[test]
    fn build_info_takes_the_env_commit() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
        let b = build_info(&root, &env(&[("GITHUB_SHA", "0123456789abcdef")])).unwrap();
        assert_eq!(b.commit, "0123456");
        assert!(!b.version.is_empty());
    }
}
