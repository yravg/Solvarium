#![allow(clippy::expect_used, clippy::unwrap_used)]

use std::fs;
use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{Value, json};

#[test]
fn binary_stdio_enforces_safety_modes_and_snapshots() {
    let bin = env!("CARGO_BIN_EXE_solvarium-mcp");
    let dir = std::env::temp_dir().join(format!("solvarium-mcp-bin-test-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("temp dir");
    let sched = dir.join("site.json");
    let backups = dir.join("backups");
    fs::write(
        &sched,
        serde_json::to_string_pretty(&solvarium_mcp::schedule::default_sample_project())
            .expect("json"),
    )
    .expect("write schedule");

    // 1. Read-only mode blocks apply_schedule_edit over stdio
    let mut ro = Command::new(bin)
        .args([
            "--mode",
            "read-only",
            "--schedule",
            sched.to_str().expect("sched"),
            "--backup-dir",
            backups.to_str().expect("backups"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn read-only");
    {
        let mut stdin = ro.stdin.take().expect("stdin");
        writeln!(
            stdin,
            "{}",
            json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}})
        )
        .expect("write init");
        writeln!(
            stdin,
            "{}",
            json!({
                "jsonrpc":"2.0","id":2,"method":"tools/call",
                "params":{"name":"apply_schedule_edit","arguments":{"operations":[{"op":"update_activity","id":"A200","dur":15}]}}
            })
        )
        .expect("write blocked apply");
    }
    let out = ro.wait_with_output().expect("wait read-only");
    assert!(
        out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let lines: Vec<Value> = String::from_utf8(out.stdout)
        .expect("utf8")
        .lines()
        .map(|l| serde_json::from_str(l).expect("json line"))
        .collect();
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0]["result"]["serverInfo"]["name"], "solvarium-mcp");
    assert_eq!(lines[1]["error"]["code"], -32001);

    // 2. Apply mode with Content-Length framing mutates and creates pre-edit backup
    let mut ap = Command::new(bin)
        .args([
            "--mode",
            "apply",
            "--schedule",
            sched.to_str().expect("sched"),
            "--backup-dir",
            backups.to_str().expect("backups"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn apply");
    {
        let mut stdin = ap.stdin.take().expect("stdin");
        let req = serde_json::to_string(&json!({
            "jsonrpc":"2.0","id":3,"method":"tools/call",
            "params":{"name":"apply_schedule_edit","arguments":{"operations":[{"op":"update_activity","id":"A200","dur":15}]}}
        }))
        .expect("req");
        write!(stdin, "Content-Length: {}\r\n\r\n{req}", req.len()).expect("write framed");
    }
    let out2 = ap.wait_with_output().expect("wait apply");
    assert!(
        out2.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&out2.stderr)
    );
    let raw = String::from_utf8(out2.stdout).expect("utf8");
    let body = raw
        .split_once("\r\n\r\n")
        .map(|(_, b)| b)
        .expect("Content-Length framing");
    let parsed: Value = serde_json::from_str(body).expect("parse framed body");
    assert_eq!(parsed["result"]["structuredContent"]["applied"], true);
    let bpath = parsed["result"]["structuredContent"]["backupPath"]
        .as_str()
        .expect("backupPath");
    assert!(std::path::Path::new(bpath).exists());

    let _ = fs::remove_dir_all(&dir);
}
