//! `solvarium-mcp`: Dedicated Desktop MCP stdio JSON-RPC 2.0 server binary.

use std::env;
use std::io::{self, BufReader};
use std::path::PathBuf;
use std::process::ExitCode;

use solvarium_mcp::safety::SafetyMode;
use solvarium_mcp::{McpServer, ServerConfig};

const USAGE: &str = "\
solvarium-mcp — Solvarium Desktop Model Context Protocol (MCP) stdio server

USAGE:
  solvarium-mcp [OPTIONS]

OPTIONS:
  --mode <read-only|propose-only|apply>  Safety mode enforced at the Rust server boundary (default: read-only)
  --schedule <PATH>                      Path to a Solvarium schedule JSON file
  --backup-dir <DIR>                     Directory for automatic pre-edit backup snapshots
  --audit-log <PATH>                     Optional JSONL file recording every MCP tool call
  --config <PATH>                        Optional mcp-safety.json file watched for live safety-mode updates
  --version                              Print version and exit
  -h, --help                             Print help and exit

ENVIRONMENT:
  SOLVARIUM_MCP_MODE                     Default safety mode if --mode is not supplied
  SOLVARIUM_MCP_SCHEDULE                 Default schedule JSON path
  SOLVARIUM_MCP_BACKUP_DIR               Default backup snapshot directory
  SOLVARIUM_MCP_AUDIT_LOG                Default JSONL audit log path
  SOLVARIUM_MCP_CONFIG                   Default mcp-safety.json path";

fn parse_args() -> Result<Option<ServerConfig>, String> {
    let mut cfg = ServerConfig::default();

    if let Ok(raw_mode) = env::var("SOLVARIUM_MCP_MODE")
        && !raw_mode.trim().is_empty()
    {
        cfg.safety_mode = SafetyMode::parse(&raw_mode)?;
    }
    if let Ok(p) = env::var("SOLVARIUM_MCP_SCHEDULE")
        && !p.trim().is_empty()
    {
        cfg.schedule_path = Some(PathBuf::from(p));
    }
    if let Ok(p) = env::var("SOLVARIUM_MCP_BACKUP_DIR")
        && !p.trim().is_empty()
    {
        cfg.backup_dir = Some(PathBuf::from(p));
    }
    if let Ok(p) = env::var("SOLVARIUM_MCP_AUDIT_LOG")
        && !p.trim().is_empty()
    {
        cfg.audit_log_path = Some(PathBuf::from(p));
    }
    if let Ok(p) = env::var("SOLVARIUM_MCP_CONFIG")
        && !p.trim().is_empty()
    {
        cfg.safety_config_path = Some(PathBuf::from(p));
    }

    let mut args = env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "-h" | "--help" => {
                println!("{USAGE}");
                return Ok(None);
            }
            "--version" | "-V" => {
                println!("solvarium-mcp {}", env!("CARGO_PKG_VERSION"));
                return Ok(None);
            }
            "--mode" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--mode requires a value".to_owned())?;
                cfg.safety_mode = SafetyMode::parse(&val)?;
            }
            "--schedule" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--schedule requires a path".to_owned())?;
                cfg.schedule_path = Some(PathBuf::from(val));
            }
            "--backup-dir" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--backup-dir requires a directory".to_owned())?;
                cfg.backup_dir = Some(PathBuf::from(val));
            }
            "--audit-log" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--audit-log requires a path".to_owned())?;
                cfg.audit_log_path = Some(PathBuf::from(val));
            }
            "--config" => {
                let val = args
                    .next()
                    .ok_or_else(|| "--config requires a path".to_owned())?;
                cfg.safety_config_path = Some(PathBuf::from(val));
            }
            other => {
                return Err(format!("unknown argument '{other}' (run with --help)"));
            }
        }
    }

    Ok(Some(cfg))
}

fn main() -> ExitCode {
    let config = match parse_args() {
        Ok(Some(c)) => c,
        Ok(None) => return ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("solvarium-mcp: {e}");
            return ExitCode::from(2);
        }
    };

    let mut server = match McpServer::from_config(config) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("solvarium-mcp startup error: {e}");
            return ExitCode::FAILURE;
        }
    };

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut reader = BufReader::new(stdin.lock());
    let mut writer = stdout.lock();

    if let Err(e) = server.serve_stdio(&mut reader, &mut writer) {
        eprintln!("solvarium-mcp transport error: {e}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
