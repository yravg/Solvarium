//! Sidecar: one JSON request per stdin line, one JSON reply or event per stdout line. Stdin closing stops every session.

use solvarium_cli_pty::Manager;
use std::io::{BufRead, Write};

fn main() {
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        let stdout = std::io::stdout();
        for line in rx {
            let mut o = stdout.lock();
            if writeln!(o, "{line}").and_then(|_| o.flush()).is_err() {
                break;
            }
        }
    });
    let path = std::env::var_os("PATH");
    let fake = std::env::var("SOLV_CLI_PTY_FAKE").ok();
    let mcp = match (
        std::env::var("SOLV_CLI_PTY_MCP_NODE"),
        std::env::var("SOLV_CLI_PTY_MCP_SCRIPT"),
    ) {
        (Ok(n), Ok(s)) => Some((n, s)),
        _ => None,
    };
    let mut m = Manager::new(
        tx.clone(),
        Manager::default_allow(path.as_deref(), fake.as_deref()),
    )
    .with_mcp(mcp);
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = m.handle(&line);
        if tx.send(reply.to_string()).is_err() {
            break;
        }
    }
    m.kill_all();
}
