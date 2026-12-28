//! Desktop app signed updater (`/api/desktop/update*`) ported from
//! `engine-rs/crates/solvarium-desktop/sidecar/update.mjs` (RSF-20, RSF-21).

use crate::outbound::{self, Policy};
use crate::static_serve::json_response;
use axum::body::Body;
use axum::http::{HeaderMap, Method, Response, StatusCode};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use url::Url;

/// Exit code signalling `solvarium-desktop` to close so the installer can run.
pub const EXIT_FOR_INSTALL: i32 = 75;
const APP_ID: &str = "solvarium";
const RECHECK_MS: u64 = 6 * 3600 * 1000;
const MAX_FEED: usize = 1024 * 1024;

/// Returns true for `https:` URLs or loopback `http:` URLs (used in tests).
pub fn allowed_url(raw: &str) -> bool {
    let Ok(u) = Url::parse(raw) else {
        return false;
    };
    if u.scheme() == "https" {
        return true;
    }
    if u.scheme() == "http" {
        return matches!(u.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
    }
    false
}

/// Semantic version comparison matching `sidecar/update.mjs#compareVersions`.
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    fn parse(v: &str) -> ([u64; 3], Vec<&str>) {
        let no_build = v.split('+').next().unwrap_or("");
        let (core, pre) = match no_build.split_once('-') {
            Some((c, p)) => (c, p.split('.').collect::<Vec<_>>()),
            None => (no_build, Vec::new()),
        };
        let mut nums = [0u64; 3];
        for (idx, part) in core.split('.').take(3).enumerate() {
            nums[idx] = part.parse::<u64>().unwrap_or(0);
        }
        (nums, pre)
    }
    let (xn, xp) = parse(a);
    let (yn, yp) = parse(b);
    for i in 0..3 {
        if xn[i] != yn[i] {
            return xn[i].cmp(&yn[i]);
        }
    }
    if xp.is_empty() || yp.is_empty() {
        return match (xp.is_empty(), yp.is_empty()) {
            (true, true) => Ordering::Equal,
            (false, true) => Ordering::Less,
            (true, false) => Ordering::Greater,
            (false, false) => Ordering::Equal,
        };
    }
    let len = xp.len().max(yp.len());
    for i in 0..len {
        match (xp.get(i), yp.get(i)) {
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(p), Some(q)) => {
                if p == q {
                    continue;
                }
                let pn = !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit());
                let qn = !q.is_empty() && q.bytes().all(|b| b.is_ascii_digit());
                if pn && qn {
                    let pv = p.parse::<u64>().unwrap_or(0);
                    let qv = q.parse::<u64>().unwrap_or(0);
                    return pv.cmp(&qv);
                }
                if pn != qn {
                    return if pn {
                        Ordering::Less
                    } else {
                        Ordering::Greater
                    };
                }
                return p.cmp(q);
            }
            (None, None) => {}
        }
    }
    Ordering::Equal
}

/// Canonical bytes signed by the release Ed25519 key.
pub fn signed_message(version: &str, platform: &str, sha256: &str) -> Vec<u8> {
    format!("{APP_ID}-update\n{version}\n{platform}\n{sha256}").into_bytes()
}

fn decode_b64_standard(s: &str) -> Option<Vec<u8>> {
    let bytes = s.as_bytes();
    if bytes.is_empty() || !bytes.len().is_multiple_of(4) {
        return None;
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for chunk in bytes.as_chunks::<4>().0 {
        let mut vals = [0u8; 4];
        let mut pad = 0usize;
        for (i, &b) in chunk.iter().enumerate() {
            if b == b'=' {
                if i < 2 {
                    return None;
                }
                pad += 1;
                vals[i] = 0;
            } else {
                if pad > 0 {
                    return None;
                }
                vals[i] = match b {
                    b'A'..=b'Z' => b - b'A',
                    b'a'..=b'z' => b - b'a' + 26,
                    b'0'..=b'9' => b - b'0' + 52,
                    b'+' => 62,
                    b'/' => 63,
                    _ => return None,
                };
            }
        }
        out.push((vals[0] << 2) | (vals[1] >> 4));
        if pad < 2 {
            out.push((vals[1] << 4) | (vals[2] >> 2));
        }
        if pad == 0 {
            out.push((vals[2] << 6) | vals[3]);
        }
    }
    Some(out)
}

/// Decodes a 32-byte base64 Ed25519 public key into a [`VerifyingKey`].
pub fn public_key_from(b64: &str) -> Option<VerifyingKey> {
    if b64.len() != 44 || !b64.ends_with('=') {
        return None;
    }
    let raw = decode_b64_standard(b64)?;
    let arr: [u8; 32] = raw.try_into().ok()?;
    VerifyingKey::from_bytes(&arr).ok()
}

/// Verifies a base64 Ed25519 signature over [`signed_message`].
pub fn verify_release_sig(
    key: &VerifyingKey,
    version: &str,
    platform: &str,
    sha256: &str,
    sig_b64: &str,
) -> bool {
    let Some(raw) = decode_b64_standard(sig_b64) else {
        return false;
    };
    let Ok(arr) = <[u8; 64]>::try_from(raw) else {
        return false;
    };
    let sig = Signature::from_bytes(&arr);
    let msg = signed_message(version, platform, sha256);
    key.verify(&msg, &sig).is_ok()
}

fn current_platform() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn same_origin_json(headers: &HeaderMap) -> bool {
    let h = |name: &str| {
        headers
            .get(name)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
    };
    let host = h("host");
    let site = h("sec-fetch-site");
    let origin = h("origin");
    let ct = h("content-type").to_ascii_lowercase();
    (site.is_empty() || site == "same-origin")
        && (origin.is_empty() || origin == format!("http://{host}"))
        && ct.starts_with("application/json")
}

/// Platform asset selected from a GitHub Releases `desktop-latest.json` manifest.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ManifestAsset {
    /// Asset filename (for example `Solvarium-Desktop-1.5.0-mac-universal.dmg`).
    pub name: String,
    /// Verified `https:` (or loopback `http:`) download URL.
    pub url: String,
    /// Asset size in bytes.
    pub size: u64,
    /// Lowercase SHA-256 hex digest when supplied by the manifest.
    pub sha256: String,
}

/// Active desktop updater mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum UpdaterMode {
    Off,
    Signed,
    Manifest,
}

impl UpdaterMode {
    fn as_str(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Signed => "signed",
            Self::Manifest => "manifest",
        }
    }
}

fn is_disabled_flag(raw: &str) -> bool {
    matches!(
        raw.trim().to_ascii_lowercase().as_str(),
        "" | "0" | "off" | "none" | "false"
    )
}

fn score_manifest_asset(name: &str, platform: &str) -> u32 {
    let lower = name.to_ascii_lowercase();
    if platform.starts_with("macos-") {
        if lower.ends_with("-mac-universal.dmg") {
            return 100;
        }
        if lower == "solvarium-desktop-mac.dmg" {
            return 90;
        }
        if platform.ends_with("aarch64")
            && (lower.ends_with("-mac-arm64.dmg")
                || lower.contains("aarch64") && lower.ends_with(".dmg"))
        {
            return 85;
        }
        if platform.ends_with("x86_64")
            && (lower.ends_with("-mac-x64.dmg")
                || lower.contains("x86_64") && lower.ends_with(".dmg"))
        {
            return 85;
        }
        if lower.ends_with(".dmg") {
            return 50;
        }
        return 0;
    }
    if platform.starts_with("windows-") {
        if lower.ends_with("-setup.exe") && lower != "solvarium-desktop-setup.exe" {
            return 100;
        }
        if lower == "solvarium-desktop-setup.exe" {
            return 90;
        }
        if lower.ends_with(".msi") {
            return 70;
        }
        if lower.ends_with(".exe") {
            return 50;
        }
        return 0;
    }
    if platform.starts_with("linux-") {
        if lower.ends_with(".appimage") && lower != "solvarium-desktop-x86_64.appimage" {
            return 100;
        }
        if lower.ends_with(".appimage") {
            return 90;
        }
        if lower.ends_with(".deb") {
            return 80;
        }
        return 0;
    }
    0
}

/// Picks the best validated download asset from `desktop-latest.json` for `platform`.
pub fn select_manifest_asset(
    assets: &serde_json::Map<String, Value>,
    platform: &str,
) -> Option<ManifestAsset> {
    let mut best: Option<(u32, ManifestAsset)> = None;
    for (name, meta) in assets {
        let score = score_manifest_asset(name, platform);
        if score == 0 {
            continue;
        }
        let Some(obj) = meta.as_object() else {
            continue;
        };
        let Some(url) = obj.get("url").and_then(Value::as_str) else {
            continue;
        };
        if !allowed_url(url) {
            continue;
        }
        let size = obj.get("size").and_then(Value::as_u64).unwrap_or(0);
        let sha256 = obj
            .get("sha256")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_ascii_lowercase();
        let candidate = ManifestAsset {
            name: name.clone(),
            url: url.to_string(),
            size,
            sha256,
        };
        let replace = match &best {
            None => true,
            Some((best_score, prev)) => {
                score > *best_score || (score == *best_score && candidate.name < prev.name)
            }
        };
        if replace {
            best = Some((score, candidate));
        }
    }
    best.map(|(_, asset)| asset)
}

fn derive_github_release_url(candidate_url: &str, tag: &str) -> Option<String> {
    if tag.is_empty() {
        return None;
    }
    let parsed = Url::parse(candidate_url).ok()?;
    if parsed.scheme() != "https" || parsed.host_str() != Some("github.com") {
        return None;
    }
    let mut segs = parsed.path_segments()?;
    let owner = segs.next()?;
    let repo = segs.next()?;
    let releases = segs.next()?;
    if owner.is_empty() || repo.is_empty() || releases != "releases" {
        return None;
    }
    Some(format!(
        "https://github.com/{owner}/{repo}/releases/tag/{tag}"
    ))
}

#[derive(Debug, Clone)]
struct LatestRelease {
    version: String,
    tag: Option<String>,
    published_at: Value,
    release_notes_url: Value,
    asset_name: Option<String>,
    url: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, Default)]
struct UpdaterState {
    state: String,
    latest: Option<LatestRelease>,
    error: Option<String>,
    checked_at: u64,
    file: Option<PathBuf>,
}

/// Stateful desktop updater mounted at `/api/desktop/update*`.
pub struct DesktopUpdater {
    data_dir: PathBuf,
    current: String,
    feed: String,
    manifest: String,
    platform: String,
    key: Option<VerifyingKey>,
    mode: UpdaterMode,
    enabled: bool,
    inner: Mutex<UpdaterState>,
}

impl DesktopUpdater {
    /// Creates an updater from signed-feed settings (`SOLVARIUM_APP_VERSION`, `SOLVARIUM_UPDATE_FEED`, `SOLVARIUM_UPDATE_PUBKEY`).
    pub fn new(data_dir: PathBuf, current: String, feed: String, pubkey: String) -> Arc<Self> {
        Self::with_manifest(data_dir, current, feed, pubkey, String::new())
    }

    /// Creates an updater supporting both the signed RS-DESK.3/4 release feed and the GitHub Releases `desktop-latest.json` manifest.
    pub fn with_manifest(
        data_dir: PathBuf,
        current: String,
        feed: String,
        pubkey: String,
        manifest: String,
    ) -> Arc<Self> {
        Self::with_manifest_for_platform(
            data_dir,
            current,
            feed,
            pubkey,
            manifest,
            current_platform(),
        )
    }

    fn with_manifest_for_platform(
        data_dir: PathBuf,
        current: String,
        feed: String,
        pubkey: String,
        manifest: String,
        platform: String,
    ) -> Arc<Self> {
        let key = public_key_from(&pubkey);
        let signed_enabled = !feed.is_empty()
            && allowed_url(&feed)
            && key.is_some()
            && platform.starts_with("windows-")
            && !current.is_empty();
        let manifest_trimmed = manifest.trim().to_string();
        let manifest_enabled = !signed_enabled
            && !is_disabled_flag(&manifest_trimmed)
            && allowed_url(&manifest_trimmed)
            && !current.is_empty();
        let mode = if signed_enabled {
            UpdaterMode::Signed
        } else if manifest_enabled {
            UpdaterMode::Manifest
        } else {
            UpdaterMode::Off
        };
        let enabled = mode != UpdaterMode::Off;
        Arc::new(Self {
            data_dir,
            current,
            feed,
            manifest: manifest_trimmed,
            platform,
            key,
            mode,
            enabled,
            inner: Mutex::new(UpdaterState {
                state: "idle".to_string(),
                ..UpdaterState::default()
            }),
        })
    }

    fn view(&self) -> Value {
        let guard = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let latest = guard.latest.as_ref().map(|l| {
            let mut obj = serde_json::Map::new();
            obj.insert("version".to_string(), json!(l.version));
            obj.insert("published_at".to_string(), l.published_at.clone());
            obj.insert("release_notes_url".to_string(), l.release_notes_url.clone());
            obj.insert("size".to_string(), json!(l.size));
            if self.mode == UpdaterMode::Manifest {
                if let Some(tag) = &l.tag {
                    obj.insert("tag".to_string(), json!(tag));
                }
                if let Some(name) = &l.asset_name {
                    obj.insert("asset_name".to_string(), json!(name));
                }
                obj.insert("download_url".to_string(), json!(l.url));
            }
            Value::Object(obj)
        });
        json!({
            "enabled": self.enabled,
            "mode": self.mode.as_str(),
            "canInstall": self.mode == UpdaterMode::Signed,
            "current": self.current,
            "platform": self.platform,
            "state": guard.state,
            "error": guard.error,
            "latest": latest,
        })
    }

    async fn check(&self) {
        match self.mode {
            UpdaterMode::Off => {}
            UpdaterMode::Signed => self.check_signed().await,
            UpdaterMode::Manifest => self.check_manifest().await,
        }
    }

    async fn check_manifest(&self) {
        {
            let mut guard = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            guard.checked_at = now_ms();
            guard.error = None;
        }
        let policy = Policy::fetch().within(Duration::from_secs(10));
        let ans = match outbound::send(
            "GET",
            &self.manifest,
            &[
                ("accept", "application/json"),
                ("user-agent", "Solvarium-Desktop"),
            ],
            None,
            &policy,
        )
        .await
        {
            Ok(a) => a,
            Err(_) => {
                let mut g = self
                    .inner
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                g.latest = None;
                g.state = "offline".to_string();
                g.error = Some("Could not reach the update server (offline)".to_string());
                return;
            }
        };
        if !allowed_url(ans.url.as_str()) {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "error".to_string();
            g.error = Some("Update manifest redirected to an insecure URL".to_string());
            return;
        }
        if !ans.ok() {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = if ans.status == 404 {
                "current".to_string()
            } else {
                "offline".to_string()
            };
            g.error = if ans.status == 404 {
                None
            } else {
                Some(format!("Update server answered HTTP {}", ans.status))
            };
            return;
        }
        let text = ans.text();
        if text.len() > MAX_FEED {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "error".to_string();
            g.error = Some("Update manifest is too large".to_string());
            return;
        }
        let Ok(doc) = serde_json::from_str::<Value>(&text) else {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "error".to_string();
            g.error = Some("Update manifest is not valid JSON".to_string());
            return;
        };
        let raw_version = doc
            .get("version")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .trim_start_matches('v')
            .to_string();
        if raw_version.is_empty()
            || compare_versions(&raw_version, &self.current) != Ordering::Greater
        {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "current".to_string();
            return;
        }
        let tag = doc
            .get("tag")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| format!("v{raw_version}"));
        let asset = doc
            .get("assets")
            .and_then(Value::as_object)
            .and_then(|a| select_manifest_asset(a, &self.platform));
        let explicit_notes = doc
            .get("releaseNotesUrl")
            .or_else(|| doc.get("release_notes_url"))
            .and_then(Value::as_str)
            .filter(|u| allowed_url(u))
            .map(|u| Value::String(u.to_string()));
        let derived_notes = asset
            .as_ref()
            .and_then(|a| derive_github_release_url(&a.url, &tag))
            .or_else(|| derive_github_release_url(&self.manifest, &tag))
            .map(Value::String);
        let release_notes_url = explicit_notes.or(derived_notes).unwrap_or(Value::Null);
        let download_url = asset
            .as_ref()
            .map(|a| a.url.clone())
            .or_else(|| release_notes_url.as_str().map(ToOwned::to_owned))
            .unwrap_or_default();
        if !allowed_url(&download_url) {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "current".to_string();
            return;
        }
        let published_at = doc
            .get("publishedAt")
            .or_else(|| doc.get("published_at"))
            .cloned()
            .unwrap_or(Value::Null);
        let mut g = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        g.latest = Some(LatestRelease {
            version: raw_version,
            tag: Some(tag),
            published_at,
            release_notes_url,
            asset_name: asset.as_ref().map(|a| a.name.clone()),
            url: download_url,
            size: asset.as_ref().map(|a| a.size).unwrap_or(0),
            sha256: asset.map(|a| a.sha256).unwrap_or_default(),
        });
        g.file = None;
        g.state = "available".to_string();
    }

    async fn check_signed(&self) {
        {
            let mut guard = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            if guard.state == "downloading" {
                return;
            }
            guard.checked_at = now_ms();
            guard.error = None;
        }
        let policy = Policy::fetch().within(Duration::from_secs(15));
        let ans = match outbound::send(
            "GET",
            &self.feed,
            &[("accept", "application/json")],
            None,
            &policy,
        )
        .await
        {
            Ok(a) => a,
            Err(e) => {
                let mut g = self
                    .inner
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                g.state = "error".to_string();
                g.error = Some(format!("no connection to the release feed ({e:?})"));
                return;
            }
        };
        if !ans.ok() {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(format!("the release feed answered {}", ans.status));
            return;
        }
        let text = ans.text();
        if text.len() > MAX_FEED {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some("the release feed is too large".to_string());
            return;
        }
        let Ok(doc) = serde_json::from_str::<Value>(&text) else {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some("the release feed is not JSON".to_string());
            return;
        };
        let apps = doc
            .get("apps")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let app = apps
            .into_iter()
            .find(|a| a.get("id").and_then(Value::as_str) == Some(APP_ID));
        let Some(app) = app else {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "current".to_string();
            return;
        };
        let version = app
            .get("version")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let Some(pl) = app
            .get("platforms")
            .and_then(Value::as_object)
            .and_then(|p| p.get(&self.platform))
            .and_then(Value::as_object)
        else {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "current".to_string();
            return;
        };
        let url = pl
            .get("url")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let sha256 = pl
            .get("sha256")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let sig = pl.get("sig").and_then(Value::as_str).unwrap_or("");
        let size = pl.get("size").and_then(Value::as_u64).unwrap_or(0);

        if !allowed_url(&url) || compare_versions(&version, &self.current) != Ordering::Greater {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "current".to_string();
            return;
        }
        let Some(key) = &self.key else {
            return;
        };
        if sig.is_empty() || !verify_release_sig(key, &version, &self.platform, &sha256, sig) {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.latest = None;
            g.state = "error".to_string();
            g.error = Some(format!(
                "release {version} is not signed with the Solvarium release key; it is not offered"
            ));
            return;
        }
        let mut g = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let same_ver = g
            .latest
            .as_ref()
            .map(|l| l.version == version)
            .unwrap_or(false);
        if !same_ver {
            g.latest = Some(LatestRelease {
                version,
                tag: None,
                published_at: app.get("published_at").cloned().unwrap_or(Value::Null),
                release_notes_url: app.get("release_notes_url").cloned().unwrap_or(Value::Null),
                asset_name: None,
                url,
                size,
                sha256,
            });
            g.file = None;
        }
        g.state = if g.file.is_some() {
            "ready".to_string()
        } else {
            "available".to_string()
        };
    }

    async fn download(self: Arc<Self>, want: LatestRelease) {
        let ext = Url::parse(&want.url)
            .ok()
            .and_then(|u| {
                let p = u.path();
                p.rfind('.').map(|i| p[i..].to_ascii_lowercase())
            })
            .unwrap_or_default();
        if ext != ".exe" && ext != ".msi" {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some("the installer is not an .exe or .msi".to_string());
            return;
        }
        let dir = self.data_dir.join("updates");
        let _ = std::fs::remove_dir_all(&dir);
        if let Err(e) = std::fs::create_dir_all(&dir) {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(e.to_string());
            return;
        }
        let file = dir.join(format!("Solvarium-{}-setup{ext}", want.version));
        let part = dir.join(format!("Solvarium-{}-setup{ext}.part", want.version));
        let policy = Policy::fetch().within(Duration::from_secs(30 * 60));
        let ans = match outbound::send("GET", &want.url, &[], None, &policy).await {
            Ok(a) => a,
            Err(e) => {
                let mut g = self
                    .inner
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                g.state = "error".to_string();
                g.error = Some(format!("no connection to the download server ({e:?})"));
                return;
            }
        };
        if !ans.ok() {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(format!("the download answered {}", ans.status));
            return;
        }
        if !allowed_url(ans.url.as_str()) {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some("the download was redirected to a URL that is not https".to_string());
            return;
        }
        let mut hasher = Sha256::new();
        hasher.update(&ans.body);
        let hex: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if ans.body.len() as u64 != want.size || hex != want.sha256 {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(
                "the download does not match the release feed (size or SHA-256); it was deleted"
                    .to_string(),
            );
            return;
        }
        if let Err(e) =
            std::fs::write(&part, &ans.body).and_then(|()| std::fs::rename(&part, &file))
        {
            let _ = std::fs::remove_file(&part);
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(e.to_string());
            return;
        }
        let mut g = self
            .inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        g.file = Some(file);
        g.state = "ready".to_string();
    }

    /// Handles `/api/desktop/update*` requests.
    pub async fn handle(
        self: Arc<Self>,
        method: &Method,
        pathname: &str,
        headers: &HeaderMap,
    ) -> Response<Body> {
        let Some(action) = pathname.strip_prefix("/api/desktop/update") else {
            return json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }));
        };
        if !matches!(action, "" | "/check" | "/download" | "/install") {
            return json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }));
        }
        if action.is_empty() {
            if method != Method::GET {
                return json_response(
                    StatusCode::METHOD_NOT_ALLOWED,
                    &json!({ "error": "GET only" }),
                );
            }
            let should_check = {
                let g = self
                    .inner
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                self.enabled
                    && g.state != "downloading"
                    && now_ms().saturating_sub(g.checked_at) > RECHECK_MS
            };
            if should_check {
                self.check().await;
            }
            return json_response(StatusCode::OK, &self.view());
        }
        if method != Method::POST {
            return json_response(
                StatusCode::METHOD_NOT_ALLOWED,
                &json!({ "error": "POST only" }),
            );
        }
        if !same_origin_json(headers) {
            return json_response(StatusCode::FORBIDDEN, &json!({ "error": "cross-site" }));
        }
        if !self.enabled {
            return json_response(
                StatusCode::CONFLICT,
                &json!({ "error": "updates are off in this build" }),
            );
        }
        if action == "/check" {
            self.check().await;
            return json_response(StatusCode::OK, &self.view());
        }
        if self.mode != UpdaterMode::Signed {
            return json_response(
                StatusCode::CONFLICT,
                &json!({
                    "error": "automatic install requires a signed release feed; download the installer from GitHub Releases"
                }),
            );
        }
        if action == "/download" {
            let want = {
                let mut g = self
                    .inner
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                if g.latest.is_none() || (g.state != "available" && g.state != "error") {
                    let mut v = self.view();
                    if let Some(obj) = v.as_object_mut() {
                        obj.insert(
                            "error".to_string(),
                            Value::String("no update to download".to_string()),
                        );
                    }
                    return json_response(StatusCode::CONFLICT, &v);
                }
                g.state = "downloading".to_string();
                g.error = None;
                g.latest.clone()
            };
            if let Some(w) = want {
                let me = Arc::clone(&self);
                tokio::spawn(async move {
                    me.download(w).await;
                });
            }
            return json_response(StatusCode::ACCEPTED, &self.view());
        }
        // /install
        let file = {
            let g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            if g.state != "ready" {
                None
            } else {
                g.file.clone()
            }
        };
        let Some(file) = file else {
            return json_response(
                StatusCode::CONFLICT,
                &json!({ "error": "the installer is not downloaded and checked yet" }),
            );
        };
        let is_msi = file
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("msi"))
            .unwrap_or(false);
        let spawn_res = if is_msi {
            std::process::Command::new("msiexec")
                .arg("/i")
                .arg(&file)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
        } else {
            std::process::Command::new(&file)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
        };
        if let Err(e) = spawn_res {
            let mut g = self
                .inner
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            g.state = "error".to_string();
            g.error = Some(format!("the installer did not start: {e}"));
            return json_response(StatusCode::INTERNAL_SERVER_ERROR, &self.view());
        }
        let mut v = self.view();
        if let Some(obj) = v.as_object_mut() {
            obj.insert("state".to_string(), Value::String("installing".to_string()));
        }
        tokio::spawn(async {
            tokio::time::sleep(Duration::from_millis(150)).await;
            std::process::exit(EXIT_FOR_INSTALL);
        });
        json_response(StatusCode::OK, &v)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_ordering_matches_js() {
        assert_eq!(compare_versions("1.2.0", "1.2.0"), Ordering::Equal);
        assert_eq!(compare_versions("1.2.1", "1.2.0"), Ordering::Greater);
        assert_eq!(compare_versions("1.2.0-beta.1", "1.2.0"), Ordering::Less);
        assert_eq!(
            compare_versions("1.2.0-beta.2", "1.2.0-beta.10"),
            Ordering::Less
        );
        assert_eq!(compare_versions("1.2.0+abc", "1.2.0+def"), Ordering::Equal);
    }

    #[test]
    fn allowed_url_enforces_https_or_loopback() {
        assert!(allowed_url(
            "https://solvarium.yraveragehub.io/v1/apps/release_info"
        ));
        assert!(allowed_url("http://127.0.0.1:8080/feed.json"));
        assert!(allowed_url("http://localhost:8080/feed.json"));
        assert!(!allowed_url("http://evil.example/feed.json"));
        assert!(!allowed_url("file:///etc/passwd"));
    }

    #[test]
    fn signed_message_format_matches_js() {
        assert_eq!(
            signed_message("1.3.0", "windows-x86_64", "deadbeef"),
            b"solvarium-update\n1.3.0\nwindows-x86_64\ndeadbeef"
        );
    }

    #[test]
    fn select_manifest_asset_picks_universal_mac_windows_and_linux() {
        let doc: Value = serde_json::from_str(
            r#"{
              "Solvarium-Desktop-1.5.0-setup.exe": { "size": 10, "sha256": "aaa", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-setup.exe" },
              "Solvarium-Desktop-Setup.exe": { "size": 10, "sha256": "aaa", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-Setup.exe" },
              "Solvarium-Desktop-1.5.0-mac-arm64.dmg": { "size": 20, "sha256": "bbb", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-mac-arm64.dmg" },
              "Solvarium-Desktop-1.5.0-mac-universal.dmg": { "size": 30, "sha256": "ccc", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-mac-universal.dmg" },
              "Solvarium-Desktop-Mac.dmg": { "size": 30, "sha256": "ccc", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-Mac.dmg" },
              "Solvarium-Desktop-1.5.0-x86_64.AppImage": { "size": 40, "sha256": "ddd", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-x86_64.AppImage" },
              "Solvarium-Desktop-1.5.0-amd64.deb": { "size": 41, "sha256": "eee", "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-amd64.deb" }
            }"#,
        )
        .expect("assets json");
        let map = doc.as_object().expect("assets object");
        let mac_arm = select_manifest_asset(map, "macos-aarch64").expect("mac arm");
        assert_eq!(mac_arm.name, "Solvarium-Desktop-1.5.0-mac-universal.dmg");
        let mac_x64 = select_manifest_asset(map, "macos-x86_64").expect("mac x64");
        assert_eq!(mac_x64.name, "Solvarium-Desktop-1.5.0-mac-universal.dmg");
        let win = select_manifest_asset(map, "windows-x86_64").expect("win");
        assert_eq!(win.name, "Solvarium-Desktop-1.5.0-setup.exe");
        let linux = select_manifest_asset(map, "linux-x86_64").expect("linux");
        assert_eq!(linux.name, "Solvarium-Desktop-1.5.0-x86_64.AppImage");
    }

    #[tokio::test]
    async fn manifest_mode_checks_newer_version_and_handles_offline_gracefully() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind");
        let port = listener.local_addr().expect("addr").port();
        let manifest_body = r#"{
          "version": "1.5.0",
          "tag": "v1.5.0",
          "publishedAt": "2026-12-28T12:00:00Z",
          "assets": {
            "Solvarium-Desktop-1.5.0-mac-universal.dmg": {
              "size": 123456,
              "sha256": "deadbeef",
              "url": "https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-mac-universal.dmg"
            }
          }
        }"#
        .to_string();
        let body_clone = manifest_body.clone();
        tokio::spawn(async move {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut req = [0u8; 512];
                let _ = sock.read(&mut req).await;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body_clone.len(),
                    body_clone
                );
                let _ = sock.write_all(resp.as_bytes()).await;
            }
        });

        let up = DesktopUpdater::with_manifest_for_platform(
            PathBuf::from("/tmp/solv-upd-test"),
            "1.4.0".to_string(),
            String::new(),
            String::new(),
            format!("http://127.0.0.1:{port}/desktop-latest.json"),
            "macos-aarch64".to_string(),
        );
        up.check().await;
        let view = up.view();
        assert_eq!(view["enabled"], json!(true));
        assert_eq!(view["mode"], json!("manifest"));
        assert_eq!(view["canInstall"], json!(false));
        assert_eq!(view["state"], json!("available"));
        assert_eq!(view["latest"]["version"], json!("1.5.0"));
        assert_eq!(view["latest"]["tag"], json!("v1.5.0"));
        assert_eq!(
            view["latest"]["asset_name"],
            json!("Solvarium-Desktop-1.5.0-mac-universal.dmg")
        );
        assert_eq!(
            view["latest"]["release_notes_url"],
            json!("https://github.com/yravg/Solvarium/releases/tag/v1.5.0")
        );

        let closed = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("closed bind");
        let closed_port = closed.local_addr().expect("closed addr").port();
        drop(closed);
        let offline = DesktopUpdater::with_manifest_for_platform(
            PathBuf::from("/tmp/solv-upd-offline"),
            "1.4.0".to_string(),
            String::new(),
            String::new(),
            format!("http://127.0.0.1:{closed_port}/desktop-latest.json"),
            "macos-aarch64".to_string(),
        );
        offline.check().await;
        let off_view = offline.view();
        assert_eq!(off_view["enabled"], json!(true));
        assert_eq!(off_view["mode"], json!("manifest"));
        assert_eq!(off_view["state"], json!("offline"));
        assert!(off_view["latest"].is_null());
        assert!(off_view["error"].as_str().is_some());
    }

    #[test]
    fn manifest_disabled_flag_keeps_updater_off() {
        let up = DesktopUpdater::with_manifest_for_platform(
            PathBuf::from("/tmp/solv-upd-off"),
            "1.4.0".to_string(),
            String::new(),
            String::new(),
            "off".to_string(),
            "macos-aarch64".to_string(),
        );
        let view = up.view();
        assert_eq!(view["enabled"], json!(false));
        assert_eq!(view["mode"], json!("off"));
        assert_eq!(view["state"], json!("idle"));
    }
}
