//! Port of `server/transport.mjs`:
//! - `GET /api/orgs/:org/transport/status` -> `{ ftp: true, sftp: false }`
//! - `POST /api/orgs/:org/transport/ftp` -> pure-Rust async FTP upload / testOnly with passive bounce protection, active mode,
//!   control-char/path/base64 validation, and local/private IP refusal (unless `SCHEDMATE_TRANSPORT_ALLOW_PRIVATE=1`)
//! - `POST /api/orgs/:org/transport/sftp` -> 501 when `ssh2` is not installed (matching Node)

use crate::account::{E, R};
use crate::auth::{self, Auth, User};
use crate::connectors::unbase64;
use crate::db::{SqlValue, Tx};
use crate::js;
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::Value;
use std::net::{IpAddr, Ipv4Addr};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;

/// Maximum uploaded payload in bytes (5 MB).
pub const MAX_BYTES: usize = 5 * 1024 * 1024;
const TIMEOUT_MS: u64 = 30_000;

/// The routes of `server/transport.mjs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/orgs/:org/transport/status
    Status,
    /// POST /api/orgs/:org/transport/ftp
    Ftp,
    /// POST /api/orgs/:org/transport/sftp
    Sftp,
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn no_ctrl(s: &str) -> bool {
    !s.chars().any(|c| (c as u32) <= 0x1f || (c as u32) == 0x7f)
}

fn check_text(v: Option<&Value>, name: &str, max: usize, required: bool) -> Result<String, Fail> {
    let Some(val) = v else {
        return if required {
            Err(http(400, format!("{name} is required.")))
        } else {
            Ok(String::new())
        };
    };
    if val.is_null() {
        return if required {
            Err(http(400, format!("{name} is required.")))
        } else {
            Ok(String::new())
        };
    }
    if let Some(s) = val.as_str() {
        if s.is_empty() {
            return if required {
                Err(http(400, format!("{name} is required.")))
            } else {
                Ok(String::new())
            };
        }
        if js::utf16_len(s) > max || !no_ctrl(s) {
            return Err(http(400, format!("{name} is not valid.")));
        }
        Ok(s.to_string())
    } else {
        Err(http(400, format!("{name} is not valid.")))
    }
}

fn port_of(v: Option<&Value>, dflt: u16) -> Result<u16, Fail> {
    let Some(val) = v else {
        return Ok(dflt);
    };
    if val.is_null() || val.as_str() == Some("") {
        return Ok(dflt);
    }
    let n = js::number_of(Some(val));
    if !n.is_finite() || n.fract() != 0.0 || !(1.0..=65535.0).contains(&n) {
        return Err(http(400, "port must be 1-65535."));
    }
    Ok(n as u16)
}

fn remote_dir(v: Option<&Value>) -> Result<String, Fail> {
    let p = match v {
        Some(val) if js::truthy(val) => check_text(Some(val), "remotePath", 512, false)?,
        _ => "/".to_string(),
    };
    if p.contains('\\') || p.split('/').any(|seg| seg == "..") {
        return Err(http(400, "remotePath is not valid."));
    }
    Ok(p)
}

fn file_name_of(v: Option<&Value>) -> Result<String, Fail> {
    let f = check_text(v, "fileName", 128, true)?;
    let valid_chars = f.bytes().all(|b| {
        b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'(' | b')' | b' ' | b'+' | b'-')
    });
    if !valid_chars || f == "." || f.contains("..") {
        return Err(http(400, "fileName must be a plain file name."));
    }
    Ok(f)
}

fn is_base64_text(s: &str) -> bool {
    let mut eq = 0usize;
    let mut seen_eq = false;
    for b in s.bytes() {
        if b.is_ascii_whitespace() {
            continue;
        }
        if b == b'=' {
            seen_eq = true;
            eq += 1;
            if eq > 2 {
                return false;
            }
            continue;
        }
        if seen_eq {
            return false;
        }
        if !(b.is_ascii_alphanumeric() || b == b'+' || b == b'/') {
            return false;
        }
    }
    true
}

fn data_of(v: Option<&Value>) -> Result<Vec<u8>, Fail> {
    let Some(s) = v.and_then(Value::as_str).filter(|s| !s.is_empty()) else {
        return Err(http(400, "bytes (base64) is required."));
    };
    let max_b64 = (MAX_BYTES * 4).div_ceil(3) + 4;
    if js::utf16_len(s) > max_b64 {
        return Err(http(413, format!("At most {MAX_BYTES} bytes.")));
    }
    if !is_base64_text(s) {
        return Err(http(400, "bytes must be base64."));
    }
    let d = unbase64(s);
    if d.is_empty() {
        return Err(http(400, "bytes (base64) is required."));
    }
    if d.len() > MAX_BYTES {
        return Err(http(413, format!("At most {MAX_BYTES} bytes.")));
    }
    Ok(d)
}

/// `isLocalAddress(ip)` of `server/transport.mjs`.
pub fn is_local_address(ip: IpAddr) -> bool {
    let v4_local = |a: Ipv4Addr| {
        let [o0, o1, _, _] = a.octets();
        o0 == 0
            || o0 == 10
            || o0 == 127
            || (o0 == 100 && (64..=127).contains(&o1))
            || (o0 == 169 && o1 == 254)
            || (o0 == 172 && (16..=31).contains(&o1))
            || (o0 == 192 && o1 == 168)
            || o0 >= 224
    };
    match ip {
        IpAddr::V4(v4) => v4_local(v4),
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return v4_local(v4);
            }
            let seg = v6.segments();
            v6.is_unspecified()
                || v6.is_loopback()
                || (seg[0] & 0xfe00) == 0xfc00
                || (seg[0] & 0xffc0) == 0xfe80
                || (seg[0] & 0xff00) == 0xff00
        }
    }
}

fn valid_hostname(h: &str) -> bool {
    let b = h.as_bytes();
    if b.is_empty() || !b[0].is_ascii_alphanumeric() {
        return false;
    }
    if b.len() == 1 {
        return true;
    }
    b[b.len() - 1].is_ascii_alphanumeric()
        && b.iter()
            .all(|c| c.is_ascii_alphanumeric() || *c == b'.' || *c == b'-')
}

async fn safe_address(host: Option<&Value>, allow_private: bool) -> Result<IpAddr, Fail> {
    let h = check_text(host, "host", 253, true)?;
    let ip_lit = h.parse::<IpAddr>().ok();
    if ip_lit.is_none() && !valid_hostname(&h) {
        return Err(http(400, "host is not valid."));
    }
    let addrs: Vec<IpAddr> = match ip_lit {
        Some(ip) => vec![ip],
        None => tokio::net::lookup_host((h.as_str(), 0))
            .await
            .map_err(|_| http(502, "host could not be resolved."))?
            .map(|a| a.ip())
            .collect(),
    };
    if addrs.is_empty() {
        return Err(http(502, "host could not be resolved."));
    }
    if !allow_private && addrs.iter().any(|ip| is_local_address(*ip)) {
        return Err(http(400, "host is not allowed (local or private address)."));
    }
    Ok(addrs[0])
}

fn parse_pasv_port(line: &str) -> Option<u16> {
    let start = line.find('(')?;
    let end = line[start + 1..].find(')')?;
    let parts: Vec<u16> = line[start + 1..start + 1 + end]
        .split(',')
        .map(|s| s.trim().parse::<u16>().ok())
        .collect::<Option<Vec<_>>>()?;
    if parts.len() != 6 {
        return None;
    }
    let p = u32::from(parts[4]) * 256 + u32::from(parts[5]);
    (1024..=65535).contains(&p).then_some(p as u16)
}

async fn ftp_upload(body: &Value, allow_private: bool) -> Result<String, Fail> {
    let test = body.get("testOnly").and_then(Value::as_bool) == Some(true);
    let user_raw = check_text(body.get("user"), "user", 256, false)?;
    let user = if user_raw.is_empty() {
        "anonymous".to_string()
    } else {
        user_raw
    };
    let password = check_text(body.get("password"), "password", 256, false)?;
    let remote_path = remote_dir(body.get("remotePath"))?;
    let mode = match body.get("mode") {
        None | Some(Value::Null) => "passive".to_string(),
        Some(Value::String(s)) if s.is_empty() => "passive".to_string(),
        Some(Value::String(s)) => s.clone(),
        _ => return Err(http(400, "mode must be passive or active.")),
    };
    if mode != "passive" && mode != "active" {
        return Err(http(400, "mode must be passive or active."));
    }
    let file_name = if test {
        String::new()
    } else {
        file_name_of(body.get("fileName"))?
    };
    let port = port_of(body.get("port"), 21)?;
    let data = if test {
        vec![]
    } else {
        data_of(body.get("bytes"))?
    };
    let address = safe_address(body.get("host"), allow_private).await?;

    let fut = async move {
        let stream = TcpStream::connect((address, port))
            .await
            .map_err(|_| http(502, "FTP connection failed."))?;
        let local_ip = stream
            .local_addr()
            .map(|a| a.ip())
            .unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
        let (read_half, mut write_half) = stream.into_split();
        let mut reader = BufReader::new(read_half);
        let mut line = String::new();
        let mut stage = "";
        let mut active_task: Option<tokio::task::JoinHandle<Result<(), Fail>>> = None;

        loop {
            line.clear();
            let n = reader
                .read_line(&mut line)
                .await
                .map_err(|_| http(502, "FTP connection failed."))?;
            if n == 0 {
                return Err(http(502, "FTP connection failed."));
            }
            let trimmed = line.trim_end_matches(['\r', '\n']);
            if trimmed.trim().is_empty() {
                continue;
            }
            if trimmed.as_bytes().get(3) == Some(&b'-') {
                continue;
            }
            let code: u16 = trimmed.get(..3).and_then(|s| s.parse().ok()).unwrap_or(0);
            let cmd_to_send: Option<String> = match code {
                220 => Some(format!("USER {user}")),
                331 => Some(format!("PASS {password}")),
                230 => Some("TYPE I".into()),
                200 => {
                    if stage == "port" {
                        stage = "stor";
                        Some(format!("STOR {file_name}"))
                    } else {
                        Some(format!("CWD {remote_path}"))
                    }
                }
                250 => {
                    if test {
                        Some("QUIT".into())
                    } else if mode == "active" {
                        let IpAddr::V4(v4) = local_ip else {
                            return Err(http(502, "FTP active mode needs an IPv4 connection."));
                        };
                        let listener = TcpListener::bind((v4, 0))
                            .await
                            .map_err(|_| http(502, "FTP data connection failed."))?;
                        let lport = listener
                            .local_addr()
                            .map_err(|_| http(502, "FTP data connection failed."))?
                            .port();
                        let oct = v4.octets();
                        let payload = data.clone();
                        let expected_peer = address;
                        active_task = Some(tokio::spawn(async move {
                            loop {
                                let (mut sock, peer) = listener
                                    .accept()
                                    .await
                                    .map_err(|_| http(502, "FTP data connection failed."))?;
                                let peer_ip = match peer.ip() {
                                    IpAddr::V6(v6) => {
                                        v6.to_ipv4_mapped().map_or(peer.ip(), IpAddr::V4)
                                    }
                                    other => other,
                                };
                                if peer_ip != expected_peer {
                                    drop(sock);
                                    continue;
                                }
                                sock.write_all(&payload)
                                    .await
                                    .map_err(|_| http(502, "FTP data connection failed."))?;
                                sock.shutdown()
                                    .await
                                    .map_err(|_| http(502, "FTP data connection failed."))?;
                                return Ok(());
                            }
                        }));
                        stage = "port";
                        Some(format!(
                            "PORT {},{},{},{},{},{}",
                            oct[0],
                            oct[1],
                            oct[2],
                            oct[3],
                            lport >> 8,
                            lport & 255
                        ))
                    } else {
                        Some("PASV".into())
                    }
                }
                227 => {
                    let Some(dport) = parse_pasv_port(trimmed) else {
                        let has_parens = trimmed.contains('(') && trimmed.contains(')');
                        return Err(http(
                            502,
                            if has_parens {
                                "FTP: bad PASV port."
                            } else {
                                "FTP: bad PASV reply."
                            },
                        ));
                    };
                    // Connect to the control address, never the IP advertised in PASV (FTP bounce protection)
                    let mut dconn = TcpStream::connect((address, dport))
                        .await
                        .map_err(|_| http(502, "FTP data connection failed."))?;
                    write_half
                        .write_all(format!("STOR {file_name}\r\n").as_bytes())
                        .await
                        .map_err(|_| http(502, "FTP connection failed."))?;
                    dconn
                        .write_all(&data)
                        .await
                        .map_err(|_| http(502, "FTP data connection failed."))?;
                    dconn
                        .shutdown()
                        .await
                        .map_err(|_| http(502, "FTP data connection failed."))?;
                    None
                }
                150 | 125 => None,
                226 => {
                    if let Some(h) = active_task.take() {
                        let _ = h.await;
                    }
                    Some("QUIT".into())
                }
                221 => {
                    let res = if test {
                        JsValue::Obj(vec![
                            ("ok".into(), JsValue::Bool(true)),
                            ("tested".into(), JsValue::Bool(true)),
                        ])
                    } else {
                        JsValue::Obj(vec![
                            ("ok".into(), JsValue::Bool(true)),
                            ("fileName".into(), JsValue::Str(file_name)),
                        ])
                    };
                    return Ok(res.stringify());
                }
                c if c >= 400 => return Err(http(502, format!("FTP error {c}."))),
                _ => None,
            };
            if let Some(cmd) = cmd_to_send {
                write_half
                    .write_all(format!("{cmd}\r\n").as_bytes())
                    .await
                    .map_err(|_| http(502, "FTP connection failed."))?;
            }
        }
    };

    timeout(Duration::from_millis(TIMEOUT_MS), fut)
        .await
        .map_err(|_| http(504, "FTP timed out."))?
}

fn check_member(t: &Tx<'_>, user: &User, org: &SqlValue, write: bool) -> R<()> {
    let Some(r) = Auth::role_in(t, &user.id, org)? else {
        return Err(E::Http(404, "Not found.".into()));
    };
    if write && r != "owner" && r != "editor" {
        return Err(E::Http(
            403,
            "Only an owner or editor sends files out.".into(),
        ));
    }
    Ok(())
}

/// Dispatch all 3 routes of `server/transport.mjs`.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let org = auth::num(m.get(1).map_or("", String::as_str));
    let write = !matches!(op, Op::Status);
    app.db
        .call(move |t| check_member(t, &user, &org, write))
        .await?;
    let allow_private = std::env::var("SCHEDMATE_TRANSPORT_ALLOW_PRIVATE").is_ok_and(|v| v == "1");
    match op {
        Op::Status => Ok(ok(r#"{"ftp":true,"sftp":false}"#.into())),
        Op::Ftp => Ok(ok(ftp_upload(&ctx.body, allow_private).await?)),
        Op::Sftp => Err(http(
            501,
            "SFTP is not available on this server (ssh2 not installed).",
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transport_validators_match_js() {
        assert!(is_local_address("127.0.0.1".parse().unwrap()));
        assert!(is_local_address("10.0.0.1".parse().unwrap()));
        assert!(is_local_address("100.64.0.1".parse().unwrap()));
        assert!(is_local_address("192.168.1.1".parse().unwrap()));
        assert!(is_local_address("::1".parse().unwrap()));
        assert!(is_local_address("::ffff:127.0.0.1".parse().unwrap()));
        assert!(!is_local_address("93.184.216.34".parse().unwrap()));
        assert_eq!(
            parse_pasv_port("227 Entering Passive Mode (127,0,0,1,195,80)."),
            Some(50000)
        );
        assert_eq!(
            parse_pasv_port("227 Entering Passive Mode (127,0,0,1,0,80)."),
            None
        );
        assert!(file_name_of(Some(&serde_json::json!("report (1).pdf"))).is_ok());
        assert!(file_name_of(Some(&serde_json::json!("../etc/passwd"))).is_err());
        assert!(remote_dir(Some(&serde_json::json!("/out/../etc"))).is_err());
        assert!(remote_dir(Some(&serde_json::json!("/out/reports"))).is_ok());
    }
}
