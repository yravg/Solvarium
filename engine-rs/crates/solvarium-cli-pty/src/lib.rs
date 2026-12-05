//! Interactive terminal sessions for the Home CLI Terminal Studio (HOD P1, OD-Q1). Contract: docs/architecture/home-opendesign-cores.md#solvarium-cli-pty

use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::ffi::OsStr;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, MutexGuard};

pub const MAX_RUNNING: usize = 6;
pub const MAX_SCROLLBACK: usize = 512 * 1024;
pub const MAX_INPUT_BYTES: usize = 64 * 1024;
/// API keys never reach a terminal CLI: it runs on the person's own sign-in.
pub const STRIP_ENV: &[&str] = &[
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "OPENROUTER_API_KEY",
];
/// (id, name, binary): the only programs a session may start.
pub const CLIS: &[(&str, &str, &str)] = &[
    ("claude", "Claude Code", "claude"),
    ("codex", "Codex", "codex"),
    ("gemini", "Gemini CLI", "gemini"),
    ("opencode", "OpenCode", "opencode"),
];

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn clamp_size(rows: u64, cols: u64) -> (u16, u16) {
    let r = if rows == 0 { 30 } else { rows.clamp(5, 200) };
    let c = if cols == 0 { 110 } else { cols.clamp(20, 500) };
    (
        u16::try_from(r).unwrap_or(30),
        u16::try_from(c).unwrap_or(110),
    )
}

/// Scrollback kept for a reconnect: numbered chunks, oldest dropped past `cap` bytes.
#[derive(Default)]
pub struct Ring {
    chunks: VecDeque<(u64, String)>,
    bytes: usize,
    pub seq: u64,
}

impl Ring {
    pub fn push(&mut self, text: String, cap: usize) -> u64 {
        self.seq += 1;
        self.bytes += text.len();
        self.chunks.push_back((self.seq, text));
        while self.bytes > cap && self.chunks.len() > 1 {
            if let Some((_, t)) = self.chunks.pop_front() {
                self.bytes -= t.len();
            }
        }
        self.seq
    }
    pub fn since(&self, after: u64) -> String {
        self.chunks
            .iter()
            .filter(|(s, _)| *s > after)
            .map(|(_, t)| t.as_str())
            .collect()
    }
}

/// Bytes to text without splitting a character across two reads.
#[derive(Default)]
pub struct Utf8Carry {
    pending: Vec<u8>,
}

impl Utf8Carry {
    pub fn feed(&mut self, bytes: &[u8]) -> String {
        let mut buf = std::mem::take(&mut self.pending);
        buf.extend_from_slice(bytes);
        match std::str::from_utf8(&buf) {
            Ok(s) => s.to_string(),
            Err(e) if e.error_len().is_none() && buf.len() - e.valid_up_to() <= 3 => {
                let rest = buf.split_off(e.valid_up_to());
                self.pending = rest;
                String::from_utf8_lossy(&buf).into_owned()
            }
            Err(_) => String::from_utf8_lossy(&buf).into_owned(),
        }
    }
}

pub fn find_bin(bin: &str, path: Option<&OsStr>) -> Option<PathBuf> {
    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ".bat", ""]
    } else {
        &[""]
    };
    let path = path?;
    std::env::split_paths(path)
        .flat_map(|d| exts.iter().map(move |e| d.join(format!("{bin}{e}"))))
        .find(|p| p.is_file())
}

/// A requested folder is used only when it is an absolute, existing directory; otherwise the home folder.
pub fn resolve_cwd(requested: &str, home: Option<PathBuf>) -> PathBuf {
    let p = Path::new(requested.trim());
    if !requested.trim().is_empty() && p.is_absolute() && p.is_dir() {
        return p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    }
    home.filter(|h| h.is_dir())
        .unwrap_or_else(|| PathBuf::from("."))
}

struct Running {
    child: Box<dyn Child + Send + Sync>,
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
}

struct Session {
    id: String,
    cli: String,
    name: String,
    cwd: String,
    rows: u16,
    cols: u16,
    state: &'static str,
    exit_code: Option<u32>,
    mcp: bool,
    ring: Ring,
    run: Option<Running>,
}

impl Session {
    fn summary(&self) -> Value {
        json!({ "sid": self.id, "cli": self.cli, "name": self.name, "cwd": self.cwd, "rows": self.rows, "cols": self.cols,
                "state": self.state, "exit_code": self.exit_code, "seq": self.ring.seq, "mcp": self.mcp })
    }
}

pub struct Allowed {
    pub name: String,
    pub bin: PathBuf,
}

/// OD-Q6: the solv.* MCP server a CLI is started with when the request asks for it. Only Claude Code and Codex take it on the
/// command line; the program and script come from the sidecar's own environment, never from a request.
pub fn mcp_args(cli: &str, node: &str, script: &str) -> Vec<String> {
    let cfg = json!({ "mcpServers": { "solv": { "command": node, "args": [script, "mcp"] } } })
        .to_string();
    match cli {
        "claude" | "fake" => vec!["--mcp-config".into(), cfg],
        "codex" => vec![
            "-c".into(),
            format!("mcp_servers.solv.command={}", json!(node)),
            "-c".into(),
            format!("mcp_servers.solv.args={}", json!([script, "mcp"])),
        ],
        _ => Vec::new(),
    }
}

/// `--model <id>` for a CLI that takes it. None refuses the id: it must start with a letter or digit, so it can never be read as
/// another flag, and holds nothing a Windows `cmd.exe /c` start would interpret.
pub fn model_args(cli: &str, model: &str) -> Option<Vec<String>> {
    if model.is_empty() || !matches!(cli, "claude" | "codex" | "gemini" | "opencode" | "fake") {
        return Some(Vec::new());
    }
    let safe = model.len() <= 120
        && model.starts_with(|c: char| c.is_ascii_alphanumeric())
        && model
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._:/[]@-".contains(c));
    safe.then(|| vec!["--model".into(), model.into()])
}

/// Extra folders the CLI may read (the granted folders, checked by app/cliPty.mjs): `--add-dir` for Claude Code and Codex,
/// `--include-directories` for Gemini; absolute existing folders only, at most 8.
pub fn dir_args(cli: &str, dirs: Option<&Value>) -> Vec<String> {
    let flag = match cli {
        "claude" | "codex" => "--add-dir",
        "gemini" => "--include-directories",
        _ => return Vec::new(),
    };
    let list = dirs
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    list.iter()
        .filter_map(Value::as_str)
        .filter(|d| std::path::Path::new(d).is_absolute() && std::path::Path::new(d).is_dir())
        .take(8)
        .flat_map(|d| [flag.to_string(), d.to_string()])
        .collect()
}

pub struct Manager {
    sessions: HashMap<String, Arc<Mutex<Session>>>,
    allow: HashMap<String, Allowed>,
    next: u64,
    out: Sender<String>,
    mcp: Option<(String, String)>,
}

fn fail(re: &Value, status: u16, msg: impl Into<String>) -> Value {
    json!({ "re": re, "ok": false, "status": status, "error": msg.into() })
}

impl Manager {
    pub fn new(out: Sender<String>, allow: HashMap<String, Allowed>) -> Self {
        Self {
            sessions: HashMap::new(),
            allow,
            next: 1,
            out,
            mcp: None,
        }
    }

    /// The installed CLIs on PATH, plus a test-only `fake` program when `fake` names an existing file.
    pub fn default_allow(path: Option<&OsStr>, fake: Option<&str>) -> HashMap<String, Allowed> {
        let mut m = HashMap::new();
        for (id, name, bin) in CLIS {
            if let Some(b) = find_bin(bin, path) {
                m.insert(
                    (*id).to_string(),
                    Allowed {
                        name: (*name).to_string(),
                        bin: b,
                    },
                );
            }
        }
        if let Some(f) = fake
            .map(PathBuf::from)
            .filter(|p| p.is_absolute() && p.is_file())
        {
            m.insert(
                "fake".into(),
                Allowed {
                    name: "Fake CLI".into(),
                    bin: f,
                },
            );
        }
        m
    }

    fn running(&self) -> usize {
        self.sessions
            .values()
            .filter(|s| lock(s).state == "running")
            .count()
    }

    pub fn handle(&mut self, line: &str) -> Value {
        let Ok(req) = serde_json::from_str::<Value>(line) else {
            return fail(&Value::Null, 400, "request is not JSON");
        };
        let re = req.get("re").cloned().unwrap_or(Value::Null);
        let s = |k: &str| req.get(k).and_then(Value::as_str).unwrap_or("").to_string();
        let n = |k: &str| req.get(k).and_then(Value::as_u64).unwrap_or(0);
        match s("op").as_str() {
            "clis" => {
                let mut list: Vec<Value> = CLIS
                    .iter()
                    .map(|(id, name, _)| json!({ "id": id, "name": name, "installed": self.allow.contains_key(*id) }))
                    .collect();
                if let Some(f) = self.allow.get("fake") {
                    list.push(json!({ "id": "fake", "name": f.name, "installed": true }));
                }
                json!({ "re": re, "ok": true, "clis": list })
            }
            "list" => {
                let list: Vec<Value> = self.sessions.values().map(|x| lock(x).summary()).collect();
                json!({ "re": re, "ok": true, "sessions": list })
            }
            "spawn" => {
                let mcp = req.get("mcp").and_then(Value::as_bool).unwrap_or(false);
                let (cli, cwd) = (s("cli"), s("cwd"));
                match model_args(&cli, &s("model")) {
                    Some(mut model) => {
                        model.extend(dir_args(&cli, req.get("addDirs")));
                        self.spawn(&re, &cli, &cwd, (n("rows"), n("cols")), mcp, &model)
                    }
                    None => fail(&re, 400, "that model id is not allowed"),
                }
            }
            "input" => {
                let data = s("data");
                if data.len() > MAX_INPUT_BYTES {
                    return fail(&re, 413, format!("input over {MAX_INPUT_BYTES} bytes"));
                }
                let Some(sess) = self.sessions.get(&s("sid")) else {
                    return fail(&re, 404, "no such session");
                };
                let mut g = lock(sess);
                let Some(run) = g.run.as_mut() else {
                    return fail(&re, 409, "session has ended");
                };
                if run
                    .writer
                    .write_all(data.as_bytes())
                    .and_then(|_| run.writer.flush())
                    .is_err()
                {
                    return fail(&re, 500, "could not write to the terminal");
                }
                json!({ "re": re, "ok": true })
            }
            "resize" => {
                let Some(sess) = self.sessions.get(&s("sid")) else {
                    return fail(&re, 404, "no such session");
                };
                let (rows, cols) = clamp_size(n("rows"), n("cols"));
                let mut g = lock(sess);
                if let Some(run) = g.run.as_ref() {
                    let _ = run.master.resize(PtySize {
                        rows,
                        cols,
                        pixel_width: 0,
                        pixel_height: 0,
                    });
                }
                g.rows = rows;
                g.cols = cols;
                json!({ "re": re, "ok": true, "rows": rows, "cols": cols })
            }
            "snapshot" => {
                let Some(sess) = self.sessions.get(&s("sid")) else {
                    return fail(&re, 404, "no such session");
                };
                let g = lock(sess);
                json!({ "re": re, "ok": true, "data": g.ring.since(n("after")), "session": g.summary() })
            }
            "kill" => {
                let Some(sess) = self.sessions.remove(&s("sid")) else {
                    return fail(&re, 404, "no such session");
                };
                let mut g = lock(&sess);
                if let Some(run) = g.run.as_mut() {
                    let _ = run.child.kill();
                }
                if g.state == "running" {
                    g.state = "killed";
                }
                json!({ "re": re, "ok": true })
            }
            other => fail(&re, 400, format!("unknown op: {other}")),
        }
    }

    /// The solv.* MCP server (node binary, solv.mjs) a spawn with `mcp: true` passes to Claude Code or Codex.
    pub fn with_mcp(mut self, mcp: Option<(String, String)>) -> Self {
        self.mcp = mcp.filter(|(n, s)| !n.is_empty() && Path::new(s).is_file());
        self
    }

    fn spawn(
        &mut self,
        re: &Value,
        cli: &str,
        cwd: &str,
        size: (u64, u64),
        mcp: bool,
        model: &[String],
    ) -> Value {
        let (rows, cols) = size;
        let Some(allowed) = self.allow.get(cli) else {
            return fail(re, 404, format!("{cli} is not an installed CLI"));
        };
        if self.running() >= MAX_RUNNING {
            return fail(
                re,
                429,
                format!("At most {MAX_RUNNING} terminal sessions can run at once. Stop one first."),
            );
        }
        let (rows, cols) = clamp_size(rows, cols);
        let dir = resolve_cwd(
            cwd,
            std::env::var_os("HOME")
                .or_else(|| std::env::var_os("USERPROFILE"))
                .map(PathBuf::from),
        );
        let pair = match native_pty_system().openpty(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        }) {
            Ok(p) => p,
            Err(e) => return fail(re, 500, format!("could not open a terminal: {e}")),
        };
        let bin = allowed.bin.to_string_lossy().to_string();
        let is_script = cfg!(windows) && (bin.ends_with(".cmd") || bin.ends_with(".bat"));
        let mut cmd = if is_script {
            let mut c = CommandBuilder::new("cmd.exe");
            c.args(["/c", bin.as_str()]);
            c
        } else {
            CommandBuilder::new(&bin)
        };
        let extra = match (&self.mcp, mcp) {
            (Some((node, script)), true) => mcp_args(cli, node, script),
            _ => Vec::new(),
        };
        let mcp_on = !extra.is_empty();
        cmd.args(&extra);
        cmd.args(model);
        cmd.cwd(&dir);
        for k in STRIP_ENV {
            cmd.env_remove(k);
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        let child = match pair.slave.spawn_command(cmd) {
            Ok(c) => c,
            Err(e) => return fail(re, 500, format!("could not start {}: {e}", allowed.name)),
        };
        drop(pair.slave);
        let (reader, writer) = match (pair.master.try_clone_reader(), pair.master.take_writer()) {
            (Ok(r), Ok(w)) => (r, w),
            _ => return fail(re, 500, "could not attach to the terminal"),
        };
        let id = format!("pty-{}", self.next);
        self.next += 1;
        let sess = Arc::new(Mutex::new(Session {
            id: id.clone(),
            cli: cli.to_string(),
            name: allowed.name.clone(),
            cwd: dir.to_string_lossy().to_string(),
            rows,
            cols,
            state: "running",
            exit_code: None,
            mcp: mcp_on,
            ring: Ring::default(),
            run: Some(Running {
                child,
                writer,
                master: pair.master,
            }),
        }));
        self.sessions.insert(id.clone(), Arc::clone(&sess));
        let out = self.out.clone();
        let summary = lock(&sess).summary();
        std::thread::spawn(move || pump(reader, sess, out, id));
        json!({ "re": re, "ok": true, "session": summary })
    }

    pub fn kill_all(&mut self) {
        for (_, s) in self.sessions.drain() {
            if let Some(run) = lock(&s).run.as_mut() {
                let _ = run.child.kill();
            }
        }
    }
}

fn pump(
    mut reader: Box<dyn Read + Send>,
    sess: Arc<Mutex<Session>>,
    out: Sender<String>,
    sid: String,
) {
    let mut buf = [0u8; 8192];
    let mut carry = Utf8Carry::default();
    loop {
        match reader.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(n) => {
                let text = carry.feed(&buf[..n]);
                if text.is_empty() {
                    continue;
                }
                let seq = lock(&sess).ring.push(text.clone(), MAX_SCROLLBACK);
                let _ = out
                    .send(json!({ "ev": "out", "sid": sid, "seq": seq, "data": text }).to_string());
            }
        }
    }
    let mut g = lock(&sess);
    if let Some(mut run) = g.run.take() {
        g.exit_code = run.child.wait().ok().map(|st| st.exit_code());
    }
    if g.state == "running" {
        g.state = "exited";
    }
    let _ = out.send(
        json!({ "ev": "exit", "sid": sid, "state": g.state, "exit_code": g.exit_code }).to_string(),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_defaults_and_bounds() {
        assert_eq!(clamp_size(0, 0), (30, 110));
        assert_eq!(clamp_size(1, 1), (5, 20));
        assert_eq!(clamp_size(9999, 9999), (200, 500));
    }

    #[test]
    fn ring_keeps_newest_within_cap_and_replays_after_seq() {
        let mut r = Ring::default();
        r.push("aaaa".into(), 6);
        r.push("bbbb".into(), 6);
        assert_eq!(r.since(0), "bbbb");
        r.push("cc".into(), 6);
        assert_eq!(r.since(2), "cc");
        assert_eq!(r.seq, 3);
    }

    #[test]
    fn utf8_carry_joins_a_split_character() {
        let mut c = Utf8Carry::default();
        let bytes = "a\u{00b7}b".as_bytes();
        assert_eq!(c.feed(&bytes[..2]), "a");
        assert_eq!(c.feed(&bytes[2..]), "\u{00b7}b");
        assert_eq!(c.feed(&[0xff, b'x']), "\u{fffd}x");
    }

    #[test]
    fn cwd_must_be_an_absolute_existing_folder() {
        let tmp = std::env::temp_dir();
        let home = Some(tmp.clone());
        assert_eq!(resolve_cwd("relative/dir", home.clone()), tmp);
        assert_eq!(resolve_cwd("/no/such/dir/solv", home.clone()), tmp);
        assert_eq!(
            resolve_cwd(tmp.to_str().unwrap_or(""), None),
            tmp.canonicalize().unwrap_or(tmp.clone())
        );
    }

    #[test]
    fn requests_are_checked() {
        let (tx, _rx) = std::sync::mpsc::channel();
        let mut m = Manager::new(tx, HashMap::new());
        assert_eq!(m.handle("nope")["status"], 400);
        assert_eq!(
            m.handle(r#"{"re":1,"op":"spawn","cli":"bash"}"#)["status"],
            404
        );
        assert_eq!(
            m.handle(r#"{"re":2,"op":"input","sid":"pty-9","data":"x"}"#)["status"],
            404
        );
        let big = json!({ "re": 3, "op": "input", "sid": "pty-1", "data": "x".repeat(MAX_INPUT_BYTES + 1) }).to_string();
        assert_eq!(m.handle(&big)["status"], 413);
        assert_eq!(m.handle(r#"{"re":4,"op":"wat"}"#)["status"], 400);
        let clis = m.handle(r#"{"re":5,"op":"clis"}"#);
        assert_eq!(clis["re"], 5);
        assert_eq!(clis["clis"].as_array().map(Vec::len), Some(CLIS.len()));
        assert!(
            clis["clis"]
                .as_array()
                .is_some_and(|a| a.iter().all(|c| c["installed"] == false))
        );
    }

    #[test]
    fn dir_args_per_cli() {
        let tmp = std::env::temp_dir().to_string_lossy().into_owned();
        let v = json!([tmp.clone(), "relative", "/no/such/dir-xyz"]);
        assert_eq!(
            dir_args("claude", Some(&v)),
            vec!["--add-dir".to_string(), tmp.clone()]
        );
        assert_eq!(
            dir_args("gemini", Some(&v)),
            vec!["--include-directories".to_string(), tmp]
        );
        assert!(dir_args("opencode", Some(&v)).is_empty());
        assert!(dir_args("claude", None).is_empty());
    }

    #[test]
    fn model_args_only_for_a_safe_id() {
        assert_eq!(
            model_args("claude", "opus"),
            Some(vec!["--model".into(), "opus".into()])
        );
        assert_eq!(
            model_args("opencode", "anthropic/claude-sonnet-5.5"),
            Some(vec!["--model".into(), "anthropic/claude-sonnet-5.5".into()])
        );
        assert_eq!(model_args("claude", ""), Some(Vec::new()));
        assert_eq!(model_args("bash", "opus"), Some(Vec::new()));
        for bad in ["-p", "--model", "a b", "x;y", "x&y", "x|y", "$(x)", "é"] {
            assert_eq!(model_args("claude", bad), None, "{bad}");
        }
        assert_eq!(model_args("claude", &"a".repeat(121)), None);
    }

    #[test]
    fn a_bad_model_refuses_the_spawn() {
        let (tx, _rx) = std::sync::mpsc::channel();
        let allow = HashMap::from([(
            "claude".to_string(),
            Allowed {
                name: "Claude Code".into(),
                bin: PathBuf::from("/no/such/claude"),
            },
        )]);
        let mut m = Manager::new(tx, allow);
        let r = m.handle(r#"{"re":1,"op":"spawn","cli":"claude","model":"--yolo"}"#);
        assert_eq!(r["status"], 400);
    }

    #[test]
    fn mcp_args_only_for_claude_and_codex() {
        let c = mcp_args("claude", "/usr/bin/node", "/r/server/bridge/solv.mjs");
        assert_eq!(c[0], "--mcp-config");
        let v: Value = serde_json::from_str(&c[1]).unwrap_or(Value::Null);
        assert_eq!(v["mcpServers"]["solv"]["args"][1], "mcp");
        let x = mcp_args("codex", "/usr/bin/node", "/r/s.mjs");
        assert_eq!(
            x,
            vec![
                "-c",
                "mcp_servers.solv.command=\"/usr/bin/node\"",
                "-c",
                "mcp_servers.solv.args=[\"/r/s.mjs\",\"mcp\"]"
            ]
        );
        assert!(mcp_args("gemini", "n", "s").is_empty());
        assert!(mcp_args("opencode", "n", "s").is_empty());
    }

    #[test]
    fn fake_cli_needs_an_absolute_existing_file() {
        assert!(!Manager::default_allow(None, Some("relative")).contains_key("fake"));
        assert!(!Manager::default_allow(None, Some("/no/such/fake-cli")).contains_key("fake"));
    }
}
