//! Lossless Source Preservation Envelope (`SLV-02`).
//!
//! Stores untouched foreign payloads inside `.slv` (`envelope/*`) so round-trip exports
//! never drop unknown `.sprj` binary tags, `.xer` `%T` tables, P6/MSPDI XML trees, or
//! raw Solvarium/Spider JSON extension tables.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::slv_ir::SlvFormat;

/// Metadata describing the original foreign file preserved inside `envelope/`.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct EnvelopeMeta {
    pub source_format: SlvFormat,
    pub encoding: String,
    pub origin_version: String,
    #[serde(default)]
    pub original_filename: Option<String>,
}

/// Untouched foreign format payloads embedded in `.slv` (`envelope/`).
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SourceEnvelope {
    pub meta: EnvelopeMeta,
    #[serde(default)]
    pub sprj_tags_bin: Option<Vec<u8>>,
    #[serde(default)]
    pub xer_tables: Option<Value>,
    #[serde(default)]
    pub source_xml: Option<String>,
    #[serde(default)]
    pub raw_json: Option<Value>,
    #[serde(default)]
    pub mpp_probe: Option<Value>,
    #[serde(default)]
    pub ifc_text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ifcx_text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub raw_source_bytes: Option<Vec<u8>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unknown_fields: Option<Value>,
}

impl SourceEnvelope {
    pub fn has_payload(&self) -> bool {
        self.sprj_tags_bin.is_some()
            || self.xer_tables.is_some()
            || self.source_xml.is_some()
            || self.raw_json.is_some()
            || self.mpp_probe.is_some()
            || self.ifc_text.is_some()
            || self.ifcx_text.is_some()
            || self.raw_source_bytes.is_some()
            || self.unknown_fields.is_some()
    }
}
