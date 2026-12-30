//! Deterministic `SLV1` ZIP + JSON + SHA-256 codec (`SLV-01`, `SLV-02`).
//!
//! Pure-Rust PKZIP (Store / Deflate via `flate2` + `crc32fast`) with fixed DOS timestamps
//! and sorted UTF-8 entry paths so identical `SlvDocument` values encode to identical bytes,
//! readable by any standard ZIP tool and safe on `wasm32-unknown-unknown`.

use std::collections::BTreeMap;
use std::fmt;
use std::io::{Read, Write};

use flate2::Compression;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::shared_dicts::SharedDictionaries;
use crate::slv_domains::{
    SLV_FORMAT_MAGIC, SLV_SCHEMA_VERSION, SlvBaselinesDomain, SlvDocument, SlvExtensionsDomain,
    SlvForensicsDomain, SlvGenerativeDomain, SlvManifest, SlvOptimizationDomain,
    SlvQualityAndFieldDomain, SlvRiskDomain, SlvViewsDomain,
};
use crate::slv_ir::SlvProject;
use crate::source_envelope::{EnvelopeMeta, SourceEnvelope};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SlvCodecError {
    InvalidZip(String),
    MissingEntry(String),
    InvalidManifest(String),
    ChecksumMismatch {
        path: String,
        expected: String,
        actual: String,
    },
    JsonError(String),
    CompressionError(String),
}

impl fmt::Display for SlvCodecError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidZip(m) => write!(f, "invalid SLV1 ZIP archive: {m}"),
            Self::MissingEntry(p) => write!(f, "missing required SLV1 entry: {p}"),
            Self::InvalidManifest(m) => write!(f, "invalid SLV1 manifest: {m}"),
            Self::ChecksumMismatch {
                path,
                expected,
                actual,
            } => write!(
                f,
                "SHA-256 checksum mismatch for {path}: expected {expected}, got {actual}"
            ),
            Self::JsonError(m) => write!(f, "SLV1 JSON error: {m}"),
            Self::CompressionError(m) => write!(f, "SLV1 deflate error: {m}"),
        }
    }
}

impl std::error::Error for SlvCodecError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlvValidationReport {
    pub valid: bool,
    pub format: String,
    pub schema_version: u32,
    pub entry_count: usize,
    pub checksums_verified: usize,
    pub has_source_envelope: bool,
    pub sha256_ir: String,
    pub errors: Vec<String>,
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for b in digest {
        let hi = b >> 4;
        let lo = b & 0x0F;
        let to_hex = |n: u8| if n < 10 { b'0' + n } else { b'a' + (n - 10) } as char;
        hex.push(to_hex(hi));
        hex.push(to_hex(lo));
    }
    hex
}

fn to_json_bytes<T: Serialize>(value: &T) -> Result<Vec<u8>, SlvCodecError> {
    serde_json::to_vec(value).map_err(|e| SlvCodecError::JsonError(e.to_string()))
}

fn from_json_bytes<T: for<'de> Deserialize<'de>>(
    entries: &BTreeMap<String, Vec<u8>>,
    path: &str,
) -> Result<T, SlvCodecError> {
    let bytes = entries
        .get(path)
        .ok_or_else(|| SlvCodecError::MissingEntry(path.to_owned()))?;
    serde_json::from_slice(bytes).map_err(|e| SlvCodecError::JsonError(format!("{path}: {e}")))
}

/// Encode a `SlvDocument` into deterministic `SLV1` ZIP bytes with SHA-256 integrity manifest.
pub fn encode_slv(doc: &SlvDocument) -> Result<Vec<u8>, SlvCodecError> {
    let mut entries: BTreeMap<String, Vec<u8>> = BTreeMap::new();

    entries.insert("ir/project.json".into(), to_json_bytes(&doc.project)?);
    entries.insert("ir/baselines.json".into(), to_json_bytes(&doc.baselines)?);
    entries.insert("ir/risk.json".into(), to_json_bytes(&doc.risk)?);
    entries.insert(
        "ir/optimization.json".into(),
        to_json_bytes(&doc.optimization)?,
    );
    entries.insert("ir/forensics.json".into(), to_json_bytes(&doc.forensics)?);
    entries.insert("ir/generative.json".into(), to_json_bytes(&doc.generative)?);
    entries.insert(
        "ir/quality_and_field.json".into(),
        to_json_bytes(&doc.quality_and_field)?,
    );
    entries.insert("ir/views.json".into(), to_json_bytes(&doc.views)?);
    entries.insert("ir/extensions.json".into(), to_json_bytes(&doc.extensions)?);
    entries.insert(
        "ir/dictionaries.json".into(),
        to_json_bytes(&doc.dictionaries)?,
    );
    if let Some(bim) = &doc.bim_model {
        entries.insert("ir/bim_model.json".into(), to_json_bytes(bim)?);
    }
    if let Some(rb) = &doc.rulebook_controls {
        entries.insert("ir/rulebook_controls.json".into(), to_json_bytes(rb)?);
    }

    let has_env = doc
        .envelope
        .as_ref()
        .is_some_and(SourceEnvelope::has_payload);
    if let Some(env) = &doc.envelope {
        entries.insert("envelope/meta.json".into(), to_json_bytes(&env.meta)?);
        if let Some(bin) = &env.sprj_tags_bin {
            entries.insert("envelope/sprj_tags.bin".into(), bin.clone());
        }
        if let Some(xer) = &env.xer_tables {
            entries.insert("envelope/xer_tables.json".into(), to_json_bytes(xer)?);
        }
        if let Some(xml) = &env.source_xml {
            entries.insert("envelope/source_xml.xml".into(), xml.as_bytes().to_vec());
        }
        if let Some(raw) = &env.raw_json {
            entries.insert("envelope/raw_json.json".into(), to_json_bytes(raw)?);
        }
        if let Some(mpp) = &env.mpp_probe {
            entries.insert("envelope/mpp_probe.json".into(), to_json_bytes(mpp)?);
        }
        if let Some(ifc) = &env.ifc_text {
            entries.insert("envelope/source_ifc.ifc".into(), ifc.as_bytes().to_vec());
        }
        if let Some(ifcx) = &env.ifcx_text {
            entries.insert("envelope/source_ifcx.ifcx".into(), ifcx.as_bytes().to_vec());
        }
        if let Some(sha) = &env.source_sha256 {
            entries.insert("envelope/source.sha256".into(), sha.as_bytes().to_vec());
        }
        if let Some(raw_bytes) = &env.raw_source_bytes {
            entries.insert("envelope/source_raw.bin".into(), raw_bytes.clone());
        }
        if let Some(unk) = &env.unknown_fields {
            entries.insert("envelope/unknown_fields.json".into(), to_json_bytes(unk)?);
        }
    }

    let mut ir_hasher = Sha256::new();
    let mut checksums = String::new();
    for (path, data) in &entries {
        let h = sha256_hex(data);
        checksums.push_str(&h);
        checksums.push_str("  ");
        checksums.push_str(path);
        checksums.push('\n');
        if path.starts_with("ir/") {
            ir_hasher.update(path.as_bytes());
            ir_hasher.update(b":");
            ir_hasher.update(h.as_bytes());
            ir_hasher.update(b"\n");
        }
    }
    let ir_digest = ir_hasher.finalize();
    let mut sha256_ir = String::with_capacity(64);
    for b in ir_digest {
        let hi = b >> 4;
        let lo = b & 0x0F;
        let to_hex = |n: u8| if n < 10 { b'0' + n } else { b'a' + (n - 10) } as char;
        sha256_ir.push(to_hex(hi));
        sha256_ir.push(to_hex(lo));
    }

    let manifest = SlvManifest {
        format: SLV_FORMAT_MAGIC.into(),
        schema_version: SLV_SCHEMA_VERSION,
        created_by: if doc.manifest.created_by.is_empty() {
            "solvarium-core/0.1.0".into()
        } else {
            doc.manifest.created_by.clone()
        },
        origin_format: doc.manifest.origin_format,
        sha256_ir,
        has_source_envelope: has_env,
    };

    entries.insert("manifest.json".into(), to_json_bytes(&manifest)?);
    entries.insert("checksums.sha256".into(), checksums.into_bytes());

    write_deterministic_zip(&entries)
}

/// Decode and SHA-256-verify a `.slv` (`SLV1`) archive into a `SlvDocument`.
pub fn decode_slv(bytes: &[u8]) -> Result<SlvDocument, SlvCodecError> {
    let entries = read_zip_entries(bytes)?;
    let manifest: SlvManifest = from_json_bytes(&entries, "manifest.json")?;
    if manifest.format != SLV_FORMAT_MAGIC {
        return Err(SlvCodecError::InvalidManifest(format!(
            "expected format {SLV_FORMAT_MAGIC}, got {}",
            manifest.format
        )));
    }
    if manifest.schema_version == 0 || manifest.schema_version > SLV_SCHEMA_VERSION {
        return Err(SlvCodecError::InvalidManifest(format!(
            "unsupported schema_version {} (supported: 1..={SLV_SCHEMA_VERSION})",
            manifest.schema_version
        )));
    }
    verify_checksums(&entries, &manifest.sha256_ir)?;

    let project: SlvProject = from_json_bytes(&entries, "ir/project.json")?;
    let baselines: SlvBaselinesDomain = from_json_bytes(&entries, "ir/baselines.json")?;
    let risk: SlvRiskDomain = from_json_bytes(&entries, "ir/risk.json")?;
    let optimization: SlvOptimizationDomain = from_json_bytes(&entries, "ir/optimization.json")?;
    let forensics: SlvForensicsDomain = from_json_bytes(&entries, "ir/forensics.json")?;
    let generative: SlvGenerativeDomain = from_json_bytes(&entries, "ir/generative.json")?;
    let quality_and_field: SlvQualityAndFieldDomain =
        from_json_bytes(&entries, "ir/quality_and_field.json")?;
    let views: SlvViewsDomain = from_json_bytes(&entries, "ir/views.json")?;
    let extensions: SlvExtensionsDomain = from_json_bytes(&entries, "ir/extensions.json")?;
    let dictionaries: SharedDictionaries = from_json_bytes(&entries, "ir/dictionaries.json")?;
    let bim_model = if entries.contains_key("ir/bim_model.json") {
        Some(from_json_bytes(&entries, "ir/bim_model.json")?)
    } else {
        None
    };
    let rulebook_controls = if entries.contains_key("ir/rulebook_controls.json") {
        Some(from_json_bytes(&entries, "ir/rulebook_controls.json")?)
    } else {
        None
    };

    let envelope = if entries.contains_key("envelope/meta.json") {
        let meta: EnvelopeMeta = from_json_bytes(&entries, "envelope/meta.json")?;
        let sprj_tags_bin = entries.get("envelope/sprj_tags.bin").cloned();
        let xer_tables = if entries.contains_key("envelope/xer_tables.json") {
            Some(from_json_bytes(&entries, "envelope/xer_tables.json")?)
        } else {
            None
        };
        let source_xml = entries
            .get("envelope/source_xml.xml")
            .map(|b| String::from_utf8_lossy(b).into_owned());
        let raw_json = if entries.contains_key("envelope/raw_json.json") {
            Some(from_json_bytes(&entries, "envelope/raw_json.json")?)
        } else {
            None
        };
        let mpp_probe = if entries.contains_key("envelope/mpp_probe.json") {
            Some(from_json_bytes(&entries, "envelope/mpp_probe.json")?)
        } else {
            None
        };
        let ifc_text = entries
            .get("envelope/source_ifc.ifc")
            .map(|b| String::from_utf8_lossy(b).into_owned());
        let ifcx_text = entries
            .get("envelope/source_ifcx.ifcx")
            .map(|b| String::from_utf8_lossy(b).into_owned());
        let source_sha256 = entries
            .get("envelope/source.sha256")
            .map(|b| String::from_utf8_lossy(b).trim().to_owned());
        let raw_source_bytes = entries.get("envelope/source_raw.bin").cloned();
        let unknown_fields = if entries.contains_key("envelope/unknown_fields.json") {
            Some(from_json_bytes(&entries, "envelope/unknown_fields.json")?)
        } else {
            None
        };
        Some(SourceEnvelope {
            meta,
            sprj_tags_bin,
            xer_tables,
            source_xml,
            raw_json,
            mpp_probe,
            ifc_text,
            ifcx_text,
            source_sha256,
            raw_source_bytes,
            unknown_fields,
        })
    } else {
        None
    };

    Ok(SlvDocument {
        manifest,
        project,
        baselines,
        risk,
        optimization,
        forensics,
        generative,
        quality_and_field,
        views,
        extensions,
        dictionaries,
        bim_model,
        rulebook_controls,
        envelope,
    })
}

/// Validate a `.slv` (`SLV1`) archive without throwing panics, returning a structured report.
pub fn validate_slv(bytes: &[u8]) -> SlvValidationReport {
    let mut errors = Vec::new();
    let entries = match read_zip_entries(bytes) {
        Ok(e) => e,
        Err(e) => {
            return SlvValidationReport {
                valid: false,
                format: String::new(),
                schema_version: 0,
                entry_count: 0,
                checksums_verified: 0,
                has_source_envelope: false,
                sha256_ir: String::new(),
                errors: vec![e.to_string()],
            };
        }
    };
    let manifest = match from_json_bytes::<SlvManifest>(&entries, "manifest.json") {
        Ok(m) => m,
        Err(e) => {
            return SlvValidationReport {
                valid: false,
                format: String::new(),
                schema_version: 0,
                entry_count: entries.len(),
                checksums_verified: 0,
                has_source_envelope: false,
                sha256_ir: String::new(),
                errors: vec![e.to_string()],
            };
        }
    };
    if manifest.format != SLV_FORMAT_MAGIC {
        errors.push(format!(
            "unexpected format '{}', expected '{SLV_FORMAT_MAGIC}'",
            manifest.format
        ));
    }
    let verified = match verify_checksums(&entries, &manifest.sha256_ir) {
        Ok(n) => n,
        Err(e) => {
            errors.push(e.to_string());
            0
        }
    };
    if let Err(e) = decode_slv(bytes) {
        errors.push(e.to_string());
    }
    SlvValidationReport {
        valid: errors.is_empty(),
        format: manifest.format,
        schema_version: manifest.schema_version,
        entry_count: entries.len(),
        checksums_verified: verified,
        has_source_envelope: manifest.has_source_envelope,
        sha256_ir: manifest.sha256_ir,
        errors,
    }
}

fn verify_checksums(
    entries: &BTreeMap<String, Vec<u8>>,
    expected_sha256_ir: &str,
) -> Result<usize, SlvCodecError> {
    let raw = entries
        .get("checksums.sha256")
        .ok_or_else(|| SlvCodecError::MissingEntry("checksums.sha256".into()))?;
    let text = String::from_utf8_lossy(raw);
    let mut verified_paths: std::collections::BTreeSet<&str> = std::collections::BTreeSet::new();
    let mut count = 0usize;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Some((expected, path)) = trimmed.split_once("  ") else {
            return Err(SlvCodecError::InvalidManifest(format!(
                "malformed checksum line: {trimmed}"
            )));
        };
        let data = entries
            .get(path)
            .ok_or_else(|| SlvCodecError::MissingEntry(path.to_owned()))?;
        let actual = sha256_hex(data);
        if actual != expected {
            return Err(SlvCodecError::ChecksumMismatch {
                path: path.to_owned(),
                expected: expected.to_owned(),
                actual,
            });
        }
        verified_paths.insert(path);
        count += 1;
    }
    let mut ir_hasher = Sha256::new();
    for (path, data) in entries {
        if path.starts_with("ir/") {
            if !verified_paths.contains(path.as_str()) {
                return Err(SlvCodecError::InvalidManifest(format!(
                    "entry missing from checksums.sha256: {path}"
                )));
            }
            let h = sha256_hex(data);
            ir_hasher.update(path.as_bytes());
            ir_hasher.update(b":");
            ir_hasher.update(h.as_bytes());
            ir_hasher.update(b"\n");
        }
    }
    if !expected_sha256_ir.is_empty() {
        let ir_digest = ir_hasher.finalize();
        let mut actual_ir = String::with_capacity(64);
        for b in ir_digest {
            let hi = b >> 4;
            let lo = b & 0x0F;
            let to_hex = |n: u8| if n < 10 { b'0' + n } else { b'a' + (n - 10) } as char;
            actual_ir.push(to_hex(hi));
            actual_ir.push(to_hex(lo));
        }
        if actual_ir != expected_sha256_ir {
            return Err(SlvCodecError::ChecksumMismatch {
                path: "manifest.sha256_ir".into(),
                expected: expected_sha256_ir.to_owned(),
                actual: actual_ir,
            });
        }
    }
    Ok(count)
}

struct CentralRecord {
    name: Vec<u8>,
    method: u16,
    crc: u32,
    comp_size: u32,
    uncomp_size: u32,
    local_offset: u32,
}

fn write_deterministic_zip(entries: &BTreeMap<String, Vec<u8>>) -> Result<Vec<u8>, SlvCodecError> {
    let mut out = Vec::new();
    let mut central = Vec::with_capacity(entries.len());
    const FIXED_TIME: u16 = 0;
    const FIXED_DATE: u16 = 0x0021; // 1980-01-01

    for (name, data) in entries {
        let name_bytes = name.as_bytes();
        let crc = crc32fast::hash(data);
        let uncomp_size = u32::try_from(data.len())
            .map_err(|_| SlvCodecError::InvalidZip("entry exceeds 4 GiB".into()))?;

        let mut encoder = DeflateEncoder::new(Vec::new(), Compression::default());
        encoder
            .write_all(data)
            .map_err(|e| SlvCodecError::CompressionError(e.to_string()))?;
        let compressed = encoder
            .finish()
            .map_err(|e| SlvCodecError::CompressionError(e.to_string()))?;

        let (method, payload): (u16, &[u8]) = if compressed.len() < data.len() {
            (8, &compressed)
        } else {
            (0, data)
        };
        let comp_size = u32::try_from(payload.len())
            .map_err(|_| SlvCodecError::InvalidZip("compressed entry exceeds 4 GiB".into()))?;
        let local_offset = u32::try_from(out.len())
            .map_err(|_| SlvCodecError::InvalidZip("archive exceeds 4 GiB".into()))?;
        let name_len = u16::try_from(name_bytes.len())
            .map_err(|_| SlvCodecError::InvalidZip("entry name too long".into()))?;

        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 filename flag
        out.extend_from_slice(&method.to_le_bytes());
        out.extend_from_slice(&FIXED_TIME.to_le_bytes());
        out.extend_from_slice(&FIXED_DATE.to_le_bytes());
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&comp_size.to_le_bytes());
        out.extend_from_slice(&uncomp_size.to_le_bytes());
        out.extend_from_slice(&name_len.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(payload);

        central.push(CentralRecord {
            name: name_bytes.to_vec(),
            method,
            crc,
            comp_size,
            uncomp_size,
            local_offset,
        });
    }

    let cd_offset = u32::try_from(out.len())
        .map_err(|_| SlvCodecError::InvalidZip("central directory offset overflow".into()))?;
    for rec in &central {
        let name_len = u16::try_from(rec.name.len())
            .map_err(|_| SlvCodecError::InvalidZip("entry name too long".into()))?;
        out.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&0x0800u16.to_le_bytes());
        out.extend_from_slice(&rec.method.to_le_bytes());
        out.extend_from_slice(&FIXED_TIME.to_le_bytes());
        out.extend_from_slice(&FIXED_DATE.to_le_bytes());
        out.extend_from_slice(&rec.crc.to_le_bytes());
        out.extend_from_slice(&rec.comp_size.to_le_bytes());
        out.extend_from_slice(&rec.uncomp_size.to_le_bytes());
        out.extend_from_slice(&name_len.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&rec.local_offset.to_le_bytes());
        out.extend_from_slice(&rec.name);
    }
    let cd_size = u32::try_from(out.len())
        .map_err(|_| SlvCodecError::InvalidZip("central directory size overflow".into()))?
        .saturating_sub(cd_offset);
    let count = u16::try_from(central.len())
        .map_err(|_| SlvCodecError::InvalidZip("too many ZIP entries".into()))?;

    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());

    Ok(out)
}

const MAX_SLV_ENTRY_BYTES: usize = 256 * 1024 * 1024;

fn read_u16(b: &[u8], off: usize) -> Result<u16, SlvCodecError> {
    let end = off
        .checked_add(2)
        .ok_or_else(|| SlvCodecError::InvalidZip("u16 offset overflow".into()))?;
    let slice = b
        .get(off..end)
        .ok_or_else(|| SlvCodecError::InvalidZip("unexpected EOF reading u16".into()))?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32(b: &[u8], off: usize) -> Result<u32, SlvCodecError> {
    let end = off
        .checked_add(4)
        .ok_or_else(|| SlvCodecError::InvalidZip("u32 offset overflow".into()))?;
    let slice = b
        .get(off..end)
        .ok_or_else(|| SlvCodecError::InvalidZip("unexpected EOF reading u32".into()))?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_zip_entries(bytes: &[u8]) -> Result<BTreeMap<String, Vec<u8>>, SlvCodecError> {
    if bytes.len() < 22 {
        return Err(SlvCodecError::InvalidZip(
            "file shorter than ZIP EOCD".into(),
        ));
    }
    let search_start = bytes.len().saturating_sub(65_557);
    let mut eocd_off = None;
    let mut pos = bytes.len() - 22;
    loop {
        if read_u32(bytes, pos)? == 0x0605_4b50 {
            eocd_off = Some(pos);
            break;
        }
        if pos == search_start {
            break;
        }
        pos -= 1;
    }
    let eocd =
        eocd_off.ok_or_else(|| SlvCodecError::InvalidZip("missing EOCD signature".into()))?;
    let entry_count = usize::from(read_u16(bytes, eocd + 10)?);
    let cd_offset = read_u32(bytes, eocd + 16)? as usize;

    let mut out = BTreeMap::new();
    let mut cur = cd_offset;
    for _ in 0..entry_count {
        if read_u32(bytes, cur)? != 0x0201_4b50 {
            return Err(SlvCodecError::InvalidZip(
                "corrupt central directory header".into(),
            ));
        }
        let method = read_u16(bytes, cur + 10)?;
        let expected_crc = read_u32(bytes, cur + 16)?;
        let comp_size = read_u32(bytes, cur + 20)? as usize;
        let expected_uncomp_size = read_u32(bytes, cur + 24)? as usize;
        if expected_uncomp_size > MAX_SLV_ENTRY_BYTES {
            return Err(SlvCodecError::InvalidZip(
                "entry uncompressed size exceeds safety cap".into(),
            ));
        }
        let name_len = usize::from(read_u16(bytes, cur + 28)?);
        let extra_len = usize::from(read_u16(bytes, cur + 30)?);
        let comment_len = usize::from(read_u16(bytes, cur + 32)?);
        let local_off = read_u32(bytes, cur + 42)? as usize;
        let name_start = cur
            .checked_add(46)
            .ok_or_else(|| SlvCodecError::InvalidZip("central header offset overflow".into()))?;
        let name_end = name_start
            .checked_add(name_len)
            .ok_or_else(|| SlvCodecError::InvalidZip("entry name length overflow".into()))?;
        let name_bytes = bytes
            .get(name_start..name_end)
            .ok_or_else(|| SlvCodecError::InvalidZip("truncated entry name".into()))?;
        let name = String::from_utf8(name_bytes.to_vec())
            .map_err(|e| SlvCodecError::InvalidZip(format!("non-UTF8 entry name: {e}")))?;
        cur = name_end
            .checked_add(extra_len)
            .and_then(|v| v.checked_add(comment_len))
            .ok_or_else(|| SlvCodecError::InvalidZip("central directory cursor overflow".into()))?;

        if read_u32(bytes, local_off)? != 0x0403_4b50 {
            return Err(SlvCodecError::InvalidZip(
                "corrupt local file header".into(),
            ));
        }
        let l_name_len = usize::from(read_u16(bytes, local_off + 26)?);
        let l_extra_len = usize::from(read_u16(bytes, local_off + 28)?);
        let data_start = local_off
            .checked_add(30)
            .and_then(|v| v.checked_add(l_name_len))
            .and_then(|v| v.checked_add(l_extra_len))
            .ok_or_else(|| SlvCodecError::InvalidZip("local header offset overflow".into()))?;
        let data_end = data_start
            .checked_add(comp_size)
            .ok_or_else(|| SlvCodecError::InvalidZip("entry data size overflow".into()))?;
        let payload = bytes
            .get(data_start..data_end)
            .ok_or_else(|| SlvCodecError::InvalidZip("truncated entry data".into()))?;

        let data = match method {
            0 => payload.to_vec(),
            8 => {
                let dec = DeflateDecoder::new(payload);
                let cap = expected_uncomp_size.min(MAX_SLV_ENTRY_BYTES);
                let mut buf = Vec::with_capacity(cap.min(1024 * 1024));
                dec.take((cap as u64).saturating_add(1))
                    .read_to_end(&mut buf)
                    .map_err(|e| SlvCodecError::CompressionError(e.to_string()))?;
                if buf.len() > cap {
                    return Err(SlvCodecError::InvalidZip(format!(
                        "decompressed size overflow on {name}"
                    )));
                }
                buf
            }
            m => {
                return Err(SlvCodecError::InvalidZip(format!(
                    "unsupported ZIP compression method {m}"
                )));
            }
        };
        if data.len() != expected_uncomp_size {
            return Err(SlvCodecError::InvalidZip(format!(
                "uncompressed size mismatch on {name}"
            )));
        }
        let actual_crc = crc32fast::hash(&data);
        if actual_crc != expected_crc {
            return Err(SlvCodecError::InvalidZip(format!(
                "CRC32 mismatch on {name}"
            )));
        }
        out.insert(name, data);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slv_domains::{SlvDelayEvent, SlvExtensionNamespace, SlvRiskEvent};
    use crate::slv_ir::{
        SlvActivity, SlvCalendar, SlvFormat, SlvVolume, detect_format_and_encoding,
    };
    use serde_json::json;

    #[test]
    fn deterministic_slv_roundtrip_and_checksum_validation() {
        let mut doc = SlvDocument::default();
        doc.manifest.origin_format = SlvFormat::Slv;
        doc.project.header.name = "Offshore Jacket EPCI".into();
        doc.project.calendars.push(SlvCalendar::default());
        doc.project.activities.push(SlvActivity {
            id: "A1".into(),
            code: "A100".into(),
            name: "Pile Driving".into(),
            orig_dur_min: 4800,
            rem_dur_min: 2400,
            volume: Some(SlvVolume {
                plan: 120.0,
                fact: 60.0,
                unit: "m".into(),
                prod_per_hr: Some(1.5),
            }),
            ..SlvActivity::default()
        });
        doc.risk.risk_register.push(SlvRiskEvent {
            id: "R1".into(),
            code: "RSK-01".into(),
            title: "Monsoon swell".into(),
            kind: "threat".into(),
            probability: 0.35,
            impact_min: 2400.0,
            impact_cost: 150_000.0,
            ..SlvRiskEvent::default()
        });
        doc.forensics.delay_events.push(SlvDelayEvent {
            id: "D1".into(),
            code: "DE-01".into(),
            title: "Late AFC drawings".into(),
            liability: "employer".into(),
            start_min: 1000,
            duration_min: 4800,
            impacted_activity_ids: vec!["A1".into()],
            clause_ref: Some("Clause 8.4".into()),
        });
        doc.extensions.namespaces.insert(
            "F200".into(),
            SlvExtensionNamespace {
                schema_version: 1,
                payload: json!({ "reviews": [{ "id": "REV-1", "status": "approved" }] }),
            },
        );
        doc.envelope = Some(SourceEnvelope {
            meta: EnvelopeMeta {
                source_format: SlvFormat::Sprj,
                encoding: "binary-sprj".into(),
                origin_version: "16.0".into(),
                original_filename: Some("jacket.sprj".into()),
            },
            sprj_tags_bin: Some(vec![1, 2, 3, 4, 5]),
            ..SourceEnvelope::default()
        });

        let bytes1 = encode_slv(&doc).expect("encode 1");
        let bytes2 = encode_slv(&doc).expect("encode 2");
        assert_eq!(bytes1, bytes2, "SLV1 encoding must be 100% deterministic");

        let detected = detect_format_and_encoding(&bytes1);
        assert_eq!(detected.format, SlvFormat::Slv);

        let report = validate_slv(&bytes1);
        assert!(report.valid, "validation errors: {:?}", report.errors);
        assert!(report.has_source_envelope);
        assert!(report.checksums_verified >= 10);

        let decoded = decode_slv(&bytes1).expect("decode");
        assert_eq!(decoded.project, doc.project);
        assert_eq!(decoded.risk, doc.risk);
        assert_eq!(decoded.forensics, doc.forensics);
        assert_eq!(decoded.extensions, doc.extensions);
        assert_eq!(decoded.envelope, doc.envelope);
    }

    #[test]
    fn shared_dictionaries_safe_delete_and_migration() {
        let mut proj = SlvProject::default();
        proj.header.id = "P1".into();
        proj.calendars.push(SlvCalendar::default());
        proj.activities.push(SlvActivity {
            id: "A1".into(),
            code: "A1".into(),
            name: "Task 1".into(),
            calendar_id: "cal_default".into(),
            ..SlvActivity::default()
        });
        let mut shared = SharedDictionaries::default();
        let rep = shared.migrate_from_project(&proj);
        assert_eq!(rep.calendars_migrated, 1);
        assert!(shared.can_delete("calendar", "cal_default").is_err());
        assert!(shared.detach_to_project(&mut proj, "calendar", "cal_default"));
        assert!(shared.can_delete("calendar", "cal_default").is_ok());
    }
}
