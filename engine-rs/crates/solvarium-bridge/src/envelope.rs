//! `SLV1` format detection, domain module preservation, and deterministic ZIP container
//! codec matching `server/bridge/slvEnvelope.mjs`.

use std::collections::{BTreeMap, HashSet};
use std::io::{Read, Write};

use flate2::Compression;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{BridgeError, BridgeResult, sha256_hex};

pub const SLV_FORMAT_ID: &str = "SLV1";

pub const SUPPORTED_FORMATS: &[&str] = &["slv", "sprj", "xer", "p6xml", "mspdi", "json"];

pub const SLV_DOMAIN_MODULES: &[&str] = &[
    "risk",
    "optimization",
    "forensics",
    "generative",
    "quality_and_field",
    "views",
    "extensions",
    "dictionaries",
    "envelope",
];

#[derive(Debug, Clone, Default)]
pub struct SlvModuleSnapshot {
    pub modules: BTreeMap<String, Value>,
    pub ext_f: BTreeMap<String, Value>,
    pub rec_envelope: Option<Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlvManifest {
    pub format: String,
    pub schema_version: u32,
    pub created_by: String,
    pub origin_format: String,
    pub sha256_ir: String,
    pub has_source_envelope: bool,
    pub slv_modules: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct DecodedSlv {
    pub manifest: SlvManifest,
    pub project: Value,
    pub meta: Value,
    pub envelope: Option<Value>,
}

pub fn detect_schedule_format(rec: &Value, explicit: Option<&str>) -> &'static str {
    let raw = match explicit {
        Some(s) if !s.is_empty() && s != "auto" => s,
        _ => rec.get("format").and_then(Value::as_str).unwrap_or("json"),
    };
    match raw.trim().to_ascii_lowercase().as_str() {
        "slv" | "slv1" => "slv",
        "sprj" | "spider" => "sprj",
        "xer" | "p6" => "xer",
        "p6xml" | "p6_xml" | "xml" => "p6xml",
        "mspdi" | "msp" | "mspxml" | "mpp" => "mspdi",
        _ => "json",
    }
}

fn is_f_key(k: &str) -> bool {
    let mut chars = k.chars();
    matches!(chars.next(), Some('F')) && matches!(chars.next(), Some(c) if c.is_ascii_digit())
}

pub fn snapshot_slv_modules(project: &Value, rec: &Value) -> SlvModuleSnapshot {
    let mut snap = SlvModuleSnapshot::default();
    if let Some(obj) = project.as_object() {
        for &key in SLV_DOMAIN_MODULES {
            if let Some(v) = obj.get(key) {
                snap.modules.insert(key.to_string(), v.clone());
            }
        }
        if let Some(ext) = obj.get("ext").and_then(Value::as_object) {
            for (k, v) in ext {
                if is_f_key(k) || SLV_DOMAIN_MODULES.contains(&k.as_str()) {
                    snap.ext_f.insert(k.clone(), v.clone());
                }
            }
        }
    }
    if let Some(env) = rec.get("envelope") {
        snap.rec_envelope = Some(env.clone());
    }
    snap
}

pub fn restore_slv_modules(
    project: &mut Value,
    rec: &mut Value,
    snap: &SlvModuleSnapshot,
    touched: &HashSet<String>,
) -> Vec<String> {
    let Some(pobj) = project.as_object_mut() else {
        return Vec::new();
    };
    let mut preserved = Vec::new();
    for (key, val) in &snap.modules {
        if !touched.contains(key) && !pobj.contains_key(key) {
            pobj.insert(key.clone(), val.clone());
        }
        if pobj.contains_key(key) {
            preserved.push(key.clone());
        }
    }
    if !snap.ext_f.is_empty() {
        let ext_entry = pobj
            .entry("ext".to_string())
            .or_insert_with(|| Value::Object(Map::new()));
        if !ext_entry.is_object() {
            *ext_entry = Value::Object(Map::new());
        }
        if let Some(ext) = ext_entry.as_object_mut() {
            for (k, v) in &snap.ext_f {
                let tk = format!("ext.{k}");
                if !touched.contains(&tk) && !ext.contains_key(k) {
                    ext.insert(k.clone(), v.clone());
                }
                if ext.contains_key(k) {
                    preserved.push(tk);
                }
            }
        }
    }
    if let Some(ref env) = snap.rec_envelope
        && let Some(robj) = rec.as_object_mut()
        && !robj.contains_key("envelope")
    {
        robj.insert("envelope".to_string(), env.clone());
    }
    if rec.get("envelope").is_some() && !preserved.iter().any(|x| x == "envelope") {
        preserved.push("envelope".to_string());
    }
    preserved
}

pub fn write_zip_deterministic(entries: &BTreeMap<String, Vec<u8>>) -> BridgeResult<Vec<u8>> {
    let mut local_parts: Vec<u8> = Vec::new();
    let mut central_parts: Vec<u8> = Vec::new();
    let mut offset: u32 = 0;

    for (name, raw) in entries {
        let name_bytes = name.as_bytes();
        let mut enc = DeflateEncoder::new(Vec::new(), Compression::default());
        enc.write_all(raw)
            .map_err(|e| BridgeError::invalid_input(format!("deflate failed: {e}")))?;
        let comp = enc
            .finish()
            .map_err(|e| BridgeError::invalid_input(format!("deflate finish failed: {e}")))?;
        let crc = crc32fast::hash(raw);
        let comp_len = u32::try_from(comp.len())
            .map_err(|_| BridgeError::invalid_input("zip entry too large"))?;
        let raw_len = u32::try_from(raw.len())
            .map_err(|_| BridgeError::invalid_input("zip entry too large"))?;
        let name_len = u16::try_from(name_bytes.len())
            .map_err(|_| BridgeError::invalid_input("zip entry name too long"))?;

        local_parts.extend_from_slice(&0x0403_4b50_u32.to_le_bytes());
        local_parts.extend_from_slice(&20_u16.to_le_bytes());
        local_parts.extend_from_slice(&0_u16.to_le_bytes());
        local_parts.extend_from_slice(&8_u16.to_le_bytes());
        local_parts.extend_from_slice(&0_u16.to_le_bytes());
        local_parts.extend_from_slice(&0_u16.to_le_bytes());
        local_parts.extend_from_slice(&crc.to_le_bytes());
        local_parts.extend_from_slice(&comp_len.to_le_bytes());
        local_parts.extend_from_slice(&raw_len.to_le_bytes());
        local_parts.extend_from_slice(&name_len.to_le_bytes());
        local_parts.extend_from_slice(&0_u16.to_le_bytes());
        local_parts.extend_from_slice(name_bytes);
        local_parts.extend_from_slice(&comp);

        central_parts.extend_from_slice(&0x0201_4b50_u32.to_le_bytes());
        central_parts.extend_from_slice(&20_u16.to_le_bytes());
        central_parts.extend_from_slice(&20_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&8_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&crc.to_le_bytes());
        central_parts.extend_from_slice(&comp_len.to_le_bytes());
        central_parts.extend_from_slice(&raw_len.to_le_bytes());
        central_parts.extend_from_slice(&name_len.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u16.to_le_bytes());
        central_parts.extend_from_slice(&0_u32.to_le_bytes());
        central_parts.extend_from_slice(&offset.to_le_bytes());
        central_parts.extend_from_slice(name_bytes);

        offset = offset
            .checked_add(30 + u32::from(name_len) + comp_len)
            .ok_or_else(|| BridgeError::invalid_input("zip archive overflow"))?;
    }

    let count = u16::try_from(entries.len())
        .map_err(|_| BridgeError::invalid_input("too many zip entries"))?;
    let central_len = u32::try_from(central_parts.len())
        .map_err(|_| BridgeError::invalid_input("zip central directory too large"))?;

    let mut out = Vec::with_capacity(local_parts.len() + central_parts.len() + 22);
    out.extend_from_slice(&local_parts);
    out.extend_from_slice(&central_parts);
    out.extend_from_slice(&0x0605_4b50_u32.to_le_bytes());
    out.extend_from_slice(&0_u16.to_le_bytes());
    out.extend_from_slice(&0_u16.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&central_len.to_le_bytes());
    out.extend_from_slice(&offset.to_le_bytes());
    out.extend_from_slice(&0_u16.to_le_bytes());
    Ok(out)
}

fn read_u16_le(buf: &[u8], off: usize) -> BridgeResult<u16> {
    let slice = buf
        .get(off..off + 2)
        .ok_or_else(|| BridgeError::invalid_input("truncated SLV1 container"))?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(buf: &[u8], off: usize) -> BridgeResult<u32> {
    let slice = buf
        .get(off..off + 4)
        .ok_or_else(|| BridgeError::invalid_input("truncated SLV1 container"))?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

pub fn read_zip_deterministic(buf: &[u8]) -> BridgeResult<BTreeMap<String, Vec<u8>>> {
    if buf.len() < 22 {
        return Err(BridgeError::invalid_input(
            "invalid SLV1 container: missing EOCD",
        ));
    }
    let min_i = buf.len().saturating_sub(65557);
    let mut eocd = None;
    for i in (min_i..=buf.len() - 22).rev() {
        if read_u32_le(buf, i)? == 0x0605_4b50 {
            eocd = Some(i);
            break;
        }
    }
    let eocd_off =
        eocd.ok_or_else(|| BridgeError::invalid_input("invalid SLV1 container: missing EOCD"))?;
    let count = usize::from(read_u16_le(buf, eocd_off + 10)?);
    let mut ptr = read_u32_le(buf, eocd_off + 16)? as usize;
    let mut out = BTreeMap::new();

    for _ in 0..count {
        if read_u32_le(buf, ptr)? != 0x0201_4b50 {
            return Err(BridgeError::invalid_input("invalid SLV1 central header"));
        }
        let method = read_u16_le(buf, ptr + 10)?;
        let comp_size = read_u32_le(buf, ptr + 20)? as usize;
        let name_len = usize::from(read_u16_le(buf, ptr + 28)?);
        let extra_len = usize::from(read_u16_le(buf, ptr + 30)?);
        let cmt_len = usize::from(read_u16_le(buf, ptr + 32)?);
        let local_off = read_u32_le(buf, ptr + 42)? as usize;
        let name_bytes = buf
            .get(ptr + 46..ptr + 46 + name_len)
            .ok_or_else(|| BridgeError::invalid_input("truncated SLV1 entry name"))?;
        let name = std::str::from_utf8(name_bytes)
            .map_err(|_| BridgeError::invalid_input("non-UTF8 SLV1 entry name"))?
            .to_string();

        let l_name_len = usize::from(read_u16_le(buf, local_off + 26)?);
        let l_extra_len = usize::from(read_u16_le(buf, local_off + 28)?);
        let data_start = local_off + 30 + l_name_len + l_extra_len;
        let comp_slice = buf
            .get(data_start..data_start + comp_size)
            .ok_or_else(|| BridgeError::invalid_input("truncated SLV1 entry data"))?;
        let data = if method == 8 {
            let mut dec = DeflateDecoder::new(comp_slice);
            let mut inflated = Vec::new();
            dec.read_to_end(&mut inflated)
                .map_err(|e| BridgeError::invalid_input(format!("SLV1 inflate failed: {e}")))?;
            inflated
        } else {
            comp_slice.to_vec()
        };
        out.insert(name, data);
        ptr += 46 + name_len + extra_len + cmt_len;
    }

    Ok(out)
}

pub fn encode_slv_container(project: &Value, rec: &Value) -> BridgeResult<(Vec<u8>, SlvManifest)> {
    let mut modules = Map::new();
    if let Some(obj) = project.as_object() {
        for &key in SLV_DOMAIN_MODULES {
            if let Some(v) = obj.get(key) {
                modules.insert(key.to_string(), v.clone());
            }
        }
    }
    let envelope = project
        .get("envelope")
        .or_else(|| rec.get("envelope"))
        .or_else(|| project.get("ext").and_then(|e| e.get("envelope")))
        .cloned();
    let origin_format = detect_schedule_format(rec, None).to_string();
    let name = rec
        .get("name")
        .and_then(Value::as_str)
        .or_else(|| project.get("name").and_then(Value::as_str))
        .unwrap_or("Project");

    let ir_project = json!({
        "name": name,
        "format": origin_format,
        "startDate": rec.get("startDate").cloned().unwrap_or(Value::Null),
        "dataDate": rec.get("dataDate").cloned().unwrap_or(Value::Null),
        "provenance": rec.get("provenance").cloned().unwrap_or_else(|| json!([])),
        "project": project,
    });
    let ir_modules = json!({
        "modules": Value::Object(modules.clone()),
        "ext": project.get("ext").cloned().unwrap_or_else(|| json!({})),
    });

    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let ir_project_bytes =
        serde_json::to_vec(&ir_project).map_err(|e| BridgeError::invalid_input(e.to_string()))?;
    let sha256_ir = sha256_hex(&ir_project_bytes);
    files.insert("ir/project.json".to_string(), ir_project_bytes);
    files.insert(
        "ir/modules.json".to_string(),
        serde_json::to_vec(&ir_modules).map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );
    files.insert(
        "ir/activities.json".to_string(),
        serde_json::to_vec(project.get("activities").unwrap_or(&json!([])))
            .map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );
    files.insert(
        "ir/calendars.json".to_string(),
        serde_json::to_vec(project.get("calendars").unwrap_or(&json!({})))
            .map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );
    let dicts = json!({
        "resources": project.get("resources").unwrap_or(&json!([])),
        "dictionaries": project
            .get("dictionaries")
            .or_else(|| project.get("ext").and_then(|e| e.get("dictionaries")))
            .unwrap_or(&json!({})),
    });
    files.insert(
        "ir/dictionaries.json".to_string(),
        serde_json::to_vec(&dicts).map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );
    let baselines = project
        .get("ext")
        .and_then(|e| e.get("baselines"))
        .cloned()
        .unwrap_or_else(|| json!({ "slots": {}, "items": [] }));
    files.insert(
        "ir/baselines.json".to_string(),
        serde_json::to_vec(&baselines).map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );

    if let Some(ref env_val) = envelope {
        files.insert(
            "envelope/meta.json".to_string(),
            serde_json::to_vec(&json!({ "source_format": origin_format, "preserved": true }))
                .map_err(|e| BridgeError::invalid_input(e.to_string()))?,
        );
        files.insert(
            "envelope/payload.json".to_string(),
            serde_json::to_vec(env_val).map_err(|e| BridgeError::invalid_input(e.to_string()))?,
        );
    }

    let manifest = SlvManifest {
        format: SLV_FORMAT_ID.to_string(),
        schema_version: 1,
        created_by: "solvarium-bridge/1.8.0".to_string(),
        origin_format,
        sha256_ir,
        has_source_envelope: envelope.is_some(),
        slv_modules: modules.keys().cloned().collect(),
    };
    files.insert(
        "manifest.json".to_string(),
        serde_json::to_vec_pretty(&manifest)
            .map_err(|e| BridgeError::invalid_input(e.to_string()))?,
    );
    let mut checksums = String::new();
    for (k, v) in &files {
        checksums.push_str(&sha256_hex(v));
        checksums.push_str("  ");
        checksums.push_str(k);
        checksums.push('\n');
    }
    files.insert("checksums.sha256".to_string(), checksums.into_bytes());

    let bytes = write_zip_deterministic(&files)?;
    Ok((bytes, manifest))
}

pub fn decode_slv_container(bytes: &[u8]) -> BridgeResult<DecodedSlv> {
    let entries = read_zip_deterministic(bytes)?;
    let manifest_bytes = entries.get("manifest.json").ok_or_else(|| {
        BridgeError::invalid_input(
            "invalid SLV1 container: missing manifest.json or ir/project.json",
        )
    })?;
    let ir_bytes = entries.get("ir/project.json").ok_or_else(|| {
        BridgeError::invalid_input(
            "invalid SLV1 container: missing manifest.json or ir/project.json",
        )
    })?;
    let manifest: SlvManifest = serde_json::from_slice(manifest_bytes)
        .map_err(|e| BridgeError::invalid_input(format!("invalid SLV1 manifest: {e}")))?;
    if manifest.format != SLV_FORMAT_ID {
        return Err(BridgeError::invalid_input(format!(
            "unsupported SLV format {}",
            manifest.format
        )));
    }
    if let Some(cs_bytes) = entries.get("checksums.sha256") {
        let cs_text = std::str::from_utf8(cs_bytes)
            .map_err(|_| BridgeError::invalid_input("invalid UTF-8 in checksums.sha256"))?;
        for line in cs_text.lines().filter(|l| !l.trim().is_empty()) {
            let mut parts = line.splitn(2, "  ");
            let expected = parts.next().unwrap_or("").trim();
            let file = parts.next().unwrap_or("").trim();
            match entries.get(file) {
                Some(data) if sha256_hex(data) == expected => {}
                _ => {
                    return Err(BridgeError::invalid_input(format!(
                        "SLV1 checksum mismatch on {file}"
                    )));
                }
            }
        }
    }

    let ir_project: Value = serde_json::from_slice(ir_bytes)
        .map_err(|e| BridgeError::invalid_input(format!("invalid ir/project.json: {e}")))?;
    let mut project = ir_project
        .get("project")
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new()));
    let envelope = match entries.get("envelope/payload.json") {
        Some(eb) => Some(
            serde_json::from_slice::<Value>(eb)
                .map_err(|e| BridgeError::invalid_input(format!("invalid envelope: {e}")))?,
        ),
        None => None,
    };
    if let Some(ref env) = envelope
        && let Some(pobj) = project.as_object_mut()
        && !pobj.contains_key("envelope")
    {
        pobj.insert("envelope".to_string(), env.clone());
    }
    let meta = json!({
        "name": ir_project.get("name").cloned().unwrap_or(Value::Null),
        "format": ir_project.get("format").cloned().unwrap_or(Value::Null),
        "startDate": ir_project.get("startDate").cloned().unwrap_or(Value::Null),
        "dataDate": ir_project.get("dataDate").cloned().unwrap_or(Value::Null),
        "provenance": ir_project.get("provenance").cloned().unwrap_or_else(|| json!([])),
    });
    Ok(DecodedSlv {
        manifest,
        project,
        meta,
        envelope,
    })
}
