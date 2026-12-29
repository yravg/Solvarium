//! JSON-RPC 2.0 protocol types and stdio framing for MCP (`2024-11-05`).

use std::io::{BufRead, Write};

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// MCP protocol version advertised during `initialize`.
pub const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

/// JSON-RPC 2.0 error codes (standard + Solvarium safety boundary).
pub const ERR_PARSE: i64 = -32700;
pub const ERR_INVALID_REQUEST: i64 = -32600;
pub const ERR_METHOD_NOT_FOUND: i64 = -32601;
pub const ERR_INVALID_PARAMS: i64 = -32602;
pub const ERR_INTERNAL: i64 = -32603;
pub const ERR_SAFETY_BLOCKED: i64 = -32001;

/// Incoming JSON-RPC 2.0 message.
#[derive(Debug, Clone, Deserialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,
    #[serde(default)]
    pub id: Option<Value>,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

/// Outgoing JSON-RPC 2.0 error object.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

/// Outgoing JSON-RPC 2.0 response envelope.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: String,
    pub id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcError>,
}

impl JsonRpcResponse {
    /// Build a successful JSON-RPC 2.0 response.
    #[must_use]
    pub fn ok(id: Value, result: Value) -> Self {
        Self {
            jsonrpc: "2.0".to_owned(),
            id,
            result: Some(result),
            error: None,
        }
    }

    /// Build an error JSON-RPC 2.0 response.
    #[must_use]
    pub fn err(id: Value, code: i64, message: impl Into<String>, data: Option<Value>) -> Self {
        Self {
            jsonrpc: "2.0".to_owned(),
            id,
            result: None,
            error: Some(JsonRpcError {
                code,
                message: message.into(),
                data,
            }),
        }
    }
}

/// Framing mode detected on the transport stream.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Framing {
    LineDelimited,
    ContentLength,
}

/// Maximum allowed JSON-RPC frame size (8 MiB) to prevent OOM on oversized payloads.
pub const MAX_MESSAGE_BYTES: usize = 8 * 1024 * 1024;

/// Result of reading one frame from stdio with size and UTF-8 bounds enforced.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReadOutcome {
    Message(String, Framing),
    Oversized { len: usize, framing: Framing },
    InvalidUtf8 { framing: Framing },
}

fn read_line_bounded<R: BufRead>(
    reader: &mut R,
    max_bytes: usize,
) -> Result<(Vec<u8>, bool, bool), String> {
    let mut buf = Vec::new();
    let mut oversized = false;
    let mut saw_any = false;
    loop {
        let avail = reader.fill_buf().map_err(|e| format!("read stdin: {e}"))?;
        if avail.is_empty() {
            return Ok((buf, !saw_any, oversized));
        }
        saw_any = true;
        let nl = avail.iter().position(|&b| b == b'\n');
        let take = nl.map_or(avail.len(), |p| p + 1);
        if !oversized {
            if buf.len().saturating_add(take) > max_bytes {
                oversized = true;
                buf.clear();
            } else {
                buf.extend_from_slice(&avail[..take]);
            }
        }
        reader.consume(take);
        if nl.is_some() {
            return Ok((buf, false, oversized));
        }
    }
}

/// Read the next MCP JSON-RPC frame from `reader` with strict size and UTF-8 bounds.
pub fn read_message_checked<R: BufRead>(reader: &mut R) -> Result<Option<ReadOutcome>, String> {
    loop {
        let (raw_line, eof, oversized) = read_line_bounded(reader, MAX_MESSAGE_BYTES)?;
        if eof {
            return Ok(None);
        }
        if oversized {
            return Ok(Some(ReadOutcome::Oversized {
                len: MAX_MESSAGE_BYTES + 1,
                framing: Framing::LineDelimited,
            }));
        }
        let Ok(line) = String::from_utf8(raw_line) else {
            return Ok(Some(ReadOutcome::InvalidUtf8 {
                framing: Framing::LineDelimited,
            }));
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with('{') || trimmed.starts_with('[') {
            return Ok(Some(ReadOutcome::Message(
                trimmed.to_owned(),
                Framing::LineDelimited,
            )));
        }
        if let Some(len) = parse_content_length(trimmed) {
            let mut hdr = String::new();
            loop {
                hdr.clear();
                let n = reader
                    .read_line(&mut hdr)
                    .map_err(|e| format!("read header: {e}"))?;
                if n == 0 || hdr.trim().is_empty() {
                    break;
                }
            }
            if len > MAX_MESSAGE_BYTES {
                return Ok(Some(ReadOutcome::Oversized {
                    len,
                    framing: Framing::ContentLength,
                }));
            }
            let mut buf = vec![0u8; len];
            reader
                .read_exact(&mut buf)
                .map_err(|e| format!("read content-length body: {e}"))?;
            return match String::from_utf8(buf) {
                Ok(text) => Ok(Some(ReadOutcome::Message(text, Framing::ContentLength))),
                Err(_) => Ok(Some(ReadOutcome::InvalidUtf8 {
                    framing: Framing::ContentLength,
                })),
            };
        }
        return Ok(Some(ReadOutcome::Message(
            trimmed.to_owned(),
            Framing::LineDelimited,
        )));
    }
}

/// Read the next MCP JSON-RPC payload from `reader`, supporting both newline-delimited JSON
/// (MCP stdio default) and `Content-Length: N\r\n\r\n` framing.
pub fn read_message<R: BufRead>(reader: &mut R) -> Result<Option<(String, Framing)>, String> {
    match read_message_checked(reader)? {
        None => Ok(None),
        Some(ReadOutcome::Message(text, framing)) => Ok(Some((text, framing))),
        Some(ReadOutcome::Oversized { len, .. }) => Err(format!(
            "message size {len} exceeds maximum allowed {MAX_MESSAGE_BYTES} bytes"
        )),
        Some(ReadOutcome::InvalidUtf8 { .. }) => Err("invalid utf-8 body".to_owned()),
    }
}

/// Write a JSON-RPC response using the matching transport framing.
pub fn write_response<W: Write>(
    writer: &mut W,
    response: &JsonRpcResponse,
    framing: Framing,
) -> Result<(), String> {
    let body = serde_json::to_string(response).map_err(|e| format!("serialize response: {e}"))?;
    match framing {
        Framing::LineDelimited => {
            writeln!(writer, "{body}").map_err(|e| format!("write stdout: {e}"))?;
        }
        Framing::ContentLength => {
            write!(writer, "Content-Length: {}\r\n\r\n{body}", body.len())
                .map_err(|e| format!("write framed stdout: {e}"))?;
        }
    }
    writer.flush().map_err(|e| format!("flush stdout: {e}"))
}

fn parse_content_length(header_line: &str) -> Option<usize> {
    let (name, value) = header_line.split_once(':')?;
    if !name.trim().eq_ignore_ascii_case("content-length") {
        return None;
    }
    value.trim().parse::<usize>().ok()
}
