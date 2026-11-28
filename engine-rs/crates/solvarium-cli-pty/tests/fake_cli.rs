//! Fake-CLI integration: the real sidecar binary drives /bin/cat in a real PTY.
#![cfg(unix)]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use serde_json::{Value, json};
use solvarium_cli_pty::{Allowed, MAX_RUNNING, Manager};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

fn lines_of(child: &mut std::process::Child) -> mpsc::Receiver<Value> {
    let out = child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        for l in BufReader::new(out).lines().map_while(Result::ok) {
            if tx.send(serde_json::from_str::<Value>(&l).unwrap()).is_err() {
                break;
            }
        }
    });
    rx
}

fn wait_for(rx: &mpsc::Receiver<Value>, what: &str, pred: impl Fn(&Value) -> bool) -> Value {
    let end = Instant::now() + Duration::from_secs(10);
    while Instant::now() < end {
        if let Ok(v) = rx.recv_timeout(Duration::from_millis(200))
            && pred(&v)
        {
            return v;
        }
    }
    panic!("timed out waiting for {what}");
}

#[test]
fn sidecar_spawns_echoes_replays_resizes_and_kills() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_solvarium-cli-pty"))
        .env("SOLV_CLI_PTY_FAKE", "/bin/cat")
        .env("ANTHROPIC_API_KEY", "must-not-leak")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let rx = lines_of(&mut child);
    let mut stdin = child.stdin.take().unwrap();
    let mut send = |v: Value| writeln!(stdin, "{v}").unwrap();

    send(json!({ "re": "c", "op": "clis" }));
    let clis = wait_for(&rx, "clis", |v| v["re"] == "c");
    assert_eq!(clis["ok"], true);

    send(json!({ "re": "s", "op": "spawn", "cli": "fake", "cwd": "/tmp", "rows": 24, "cols": 80 }));
    let sp = wait_for(&rx, "spawn", |v| v["re"] == "s");
    assert_eq!(sp["ok"], true, "{sp}");
    let sid = sp["session"]["sid"].as_str().unwrap().to_string();
    assert_eq!(sp["session"]["rows"], 24);

    send(json!({ "re": "i", "op": "input", "sid": sid, "data": "hello pty\r" }));
    assert_eq!(wait_for(&rx, "input ack", |v| v["re"] == "i")["ok"], true);
    let ev = wait_for(&rx, "echo", |v| {
        v["ev"] == "out" && v["data"].as_str().is_some_and(|d| d.contains("hello pty"))
    });
    assert_eq!(ev["sid"], sid.as_str());

    send(json!({ "re": "snap", "op": "snapshot", "sid": sid, "after": 0 }));
    let snap = wait_for(&rx, "snapshot", |v| v["re"] == "snap");
    assert!(snap["data"].as_str().unwrap().contains("hello pty"));

    send(json!({ "re": "rz", "op": "resize", "sid": sid, "rows": 40, "cols": 120 }));
    assert_eq!(wait_for(&rx, "resize", |v| v["re"] == "rz")["cols"], 120);

    send(json!({ "re": "k", "op": "kill", "sid": sid }));
    assert_eq!(wait_for(&rx, "kill", |v| v["re"] == "k")["ok"], true);
    wait_for(&rx, "exit event", |v| {
        v["ev"] == "exit" && v["sid"] == sid.as_str()
    });

    send(json!({ "re": "l", "op": "list" }));
    assert_eq!(
        wait_for(&rx, "list", |v| v["re"] == "l")["sessions"]
            .as_array()
            .map(Vec::len),
        Some(0)
    );

    drop(send);
    drop(stdin);
    let end = Instant::now() + Duration::from_secs(10);
    while child.try_wait().unwrap().is_none() {
        assert!(
            Instant::now() < end,
            "sidecar did not stop when stdin closed"
        );
        std::thread::sleep(Duration::from_millis(50));
    }
}

#[test]
fn api_keys_are_stripped_from_the_terminal_env() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_solvarium-cli-pty"))
        .env("SOLV_CLI_PTY_FAKE", "/usr/bin/env")
        .env("ANTHROPIC_API_KEY", "must-not-leak")
        .env("OPENAI_API_KEY", "must-not-leak")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let rx = lines_of(&mut child);
    let mut stdin = child.stdin.take().unwrap();
    writeln!(
        stdin,
        "{}",
        json!({ "re": 1, "op": "spawn", "cli": "fake" })
    )
    .unwrap();
    assert_eq!(wait_for(&rx, "spawn", |v| v["re"] == 1)["ok"], true);
    let mut all = String::new();
    let end = Instant::now() + Duration::from_secs(10);
    while Instant::now() < end {
        let Ok(v) = rx.recv_timeout(Duration::from_millis(200)) else {
            continue;
        };
        if v["ev"] == "out" {
            all.push_str(v["data"].as_str().unwrap());
        }
        if v["ev"] == "exit" {
            break;
        }
    }
    assert!(all.contains("TERM=xterm-256color"), "{all}");
    assert!(!all.contains("must-not-leak"), "{all}");
    drop(stdin);
    let _ = child.wait();
}

#[test]
fn at_most_six_sessions_run_at_once() {
    let (tx, _rx) = mpsc::channel();
    let mut allow = HashMap::new();
    allow.insert(
        "fake".to_string(),
        Allowed {
            name: "cat".into(),
            bin: "/bin/cat".into(),
        },
    );
    let mut m = Manager::new(tx, allow);
    for i in 0..MAX_RUNNING {
        let r = m.handle(&json!({ "re": i, "op": "spawn", "cli": "fake" }).to_string());
        assert_eq!(r["ok"], true, "{r}");
    }
    assert_eq!(
        m.handle(r#"{"re":"x","op":"spawn","cli":"fake"}"#)["status"],
        429
    );
    m.kill_all();
}

#[test]
fn mcp_flag_passes_the_solv_server_only_from_the_sidecar_env() {
    let script = std::env::current_dir().unwrap().join("Cargo.toml");
    let mut child = Command::new(env!("CARGO_BIN_EXE_solvarium-cli-pty"))
        .env("SOLV_CLI_PTY_FAKE", "/bin/echo")
        .env("SOLV_CLI_PTY_MCP_NODE", "/usr/bin/node")
        .env("SOLV_CLI_PTY_MCP_SCRIPT", &script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let rx = lines_of(&mut child);
    let mut stdin = child.stdin.take().unwrap();
    writeln!(
        stdin,
        "{}",
        json!({ "re": 1, "op": "spawn", "cli": "fake", "mcp": true })
    )
    .unwrap();
    let sp = wait_for(&rx, "spawn", |v| v["re"] == 1);
    assert_eq!(sp["session"]["mcp"], true);
    let sid = sp["session"]["sid"].as_str().unwrap().to_string();
    wait_for(&rx, "exit", |v| {
        v["ev"] == "exit" && v["sid"] == sid.as_str()
    });
    writeln!(
        stdin,
        "{}",
        json!({ "re": 9, "op": "snapshot", "sid": sid, "after": 0 })
    )
    .unwrap();
    let all = wait_for(&rx, "snapshot", |v| v["re"] == 9)["data"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        all.contains("--mcp-config") && all.contains("solv") && all.contains("mcp"),
        "{all}"
    );
    writeln!(
        stdin,
        "{}",
        json!({ "re": 2, "op": "spawn", "cli": "fake", "mcp": false })
    )
    .unwrap();
    assert_eq!(
        wait_for(&rx, "spawn 2", |v| v["re"] == 2)["session"]["mcp"],
        false
    );
    drop(stdin);
    let _ = child.wait();
}
