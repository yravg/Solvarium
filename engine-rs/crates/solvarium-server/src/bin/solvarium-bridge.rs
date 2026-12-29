//! `solvarium-bridge`: Rust CLI, stdio MCP server, Streamable HTTP MCP server, and key manager for `server/bridge/`.
//! - `solvarium-bridge serve [--port 55190] [--host 127.0.0.1]`
//! - `solvarium-bridge mcp`
//! - `solvarium-bridge key add <label> [--plan free|pro] [--toolsets a,b] | list | revoke <id> | plan <id> <free|pro>`
//! - `solvarium-bridge <tool | tools | help | manifest | contract | registry> [...]`

use serde_json::json;
use solvarium_server::{bridge, config};
use std::process::{Command, ExitCode};

fn run_key_cmd(args: &[String]) -> ExitCode {
    let env = config::env_now();
    let root = match config::find_root(&env) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("solvarium-bridge: {e}");
            return ExitCode::from(1);
        }
    };
    let cfg = bridge::HttpConfig::from_env(&root, None, None);
    let ks = bridge::KeyStore::new(cfg.keys_file);
    let sub = args.first().map(String::as_str).unwrap_or("");
    match sub {
        "add" => {
            let label = args.get(1).map(String::as_str).unwrap_or("key");
            let mut plan = "free".to_string();
            let mut toolsets = vec!["*".to_string()];
            let mut i = 2;
            while i < args.len() {
                if args[i] == "--plan"
                    && let Some(p) = args.get(i + 1)
                {
                    plan = p.clone();
                    i += 2;
                } else if args[i] == "--toolsets"
                    && let Some(t) = args.get(i + 1)
                {
                    toolsets = t
                        .split(',')
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(String::from)
                        .collect();
                    i += 2;
                } else {
                    i += 1;
                }
            }
            match ks.add(label, &plan, &toolsets) {
                Ok((id, key, ts)) => {
                    println!(
                        "{}",
                        json!({ "id": id, "key": key, "plan": plan, "toolsets": ts })
                    );
                    ExitCode::SUCCESS
                }
                Err(e) => {
                    eprintln!("invalid_input: {e}");
                    ExitCode::from(2)
                }
            }
        }
        "list" | "usage" => {
            let list: Vec<_> = ks.list().into_iter().map(|k| k.to_json()).collect();
            println!("{}", serde_json::Value::Array(list));
            ExitCode::SUCCESS
        }
        "revoke" => {
            let Some(id) = args.get(1) else {
                eprintln!("usage: solvarium-bridge key revoke <id>");
                return ExitCode::from(1);
            };
            match ks.revoke(id) {
                Ok(()) => {
                    println!("{}", json!({ "id": id, "revoked": true }));
                    ExitCode::SUCCESS
                }
                Err(e) => {
                    eprintln!("not_found: {e}");
                    ExitCode::from(4)
                }
            }
        }
        "plan" => {
            let (Some(id), Some(p)) = (args.get(1), args.get(2)) else {
                eprintln!("usage: solvarium-bridge key plan <id> <free|pro>");
                return ExitCode::from(1);
            };
            match ks.set_plan(id, p) {
                Ok(()) => {
                    println!("{}", json!({ "id": id, "plan": p }));
                    ExitCode::SUCCESS
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    ExitCode::from(2)
                }
            }
        }
        _ => {
            eprintln!(
                "usage: solvarium-bridge key add <label> | list | revoke <id> | plan <id> <free|pro>"
            );
            ExitCode::from(1)
        }
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("");
    match cmd {
        "key" => run_key_cmd(&args[1..]),
        "serve" | "mcp" => {
            let rt = match tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()
            {
                Ok(rt) => rt,
                Err(e) => {
                    eprintln!("solvarium-bridge: {e}");
                    return ExitCode::FAILURE;
                }
            };
            if cmd == "mcp" {
                match rt.block_on(bridge::serve_stdio()) {
                    Ok(()) => ExitCode::SUCCESS,
                    Err(e) => {
                        eprintln!("solvarium-bridge: {e}");
                        ExitCode::FAILURE
                    }
                }
            } else {
                let mut port: Option<u16> = None;
                let mut host: Option<String> = None;
                let mut i = 1;
                while i < args.len() {
                    if args[i] == "--port"
                        && let Some(p) = args.get(i + 1).and_then(|s| s.parse().ok())
                    {
                        port = Some(p);
                        i += 2;
                    } else if args[i] == "--host"
                        && let Some(h) = args.get(i + 1)
                    {
                        host = Some(h.clone());
                        i += 2;
                    } else {
                        i += 1;
                    }
                }
                let env = config::env_now();
                let root = match config::find_root(&env) {
                    Ok(r) => r,
                    Err(e) => {
                        eprintln!("solvarium-bridge: {e}");
                        return ExitCode::FAILURE;
                    }
                };
                let cfg = bridge::HttpConfig::from_env(&root, host, port);
                match rt.block_on(bridge::serve_http(cfg)) {
                    Ok(()) => ExitCode::SUCCESS,
                    Err(e) => {
                        eprintln!("solvarium-bridge: {e}");
                        ExitCode::from(3)
                    }
                }
            }
        }
        _ => {
            // Forward tool CLI invocations directly to server/bridge/solv.mjs preserving exact flags and exit codes (0..7)
            let env = config::env_now();
            let root = match config::find_root(&env) {
                Ok(r) => r,
                Err(e) => {
                    eprintln!("solvarium-bridge: {e}");
                    return ExitCode::FAILURE;
                }
            };
            let node_bin = std::env::var("SCHEDMATE_NODE_BIN")
                .ok()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "node".into());
            let solv_js = root.join("server").join("bridge").join("solv.mjs");
            match Command::new(&node_bin)
                .arg("--no-warnings")
                .arg(&solv_js)
                .args(&args)
                .status()
            {
                Ok(s) => ExitCode::from(s.code().unwrap_or(1) as u8),
                Err(e) => {
                    eprintln!("solvarium-bridge: {e}");
                    ExitCode::FAILURE
                }
            }
        }
    }
}
