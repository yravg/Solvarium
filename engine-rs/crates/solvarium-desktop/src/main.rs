// RS-DESK.1: a window around the React build. RS-DESK.2: the `solvarium-server` sidecar (sidecar/server.mjs, deploy/serve.mjs as a
// Node single executable) gives it the web build's /api: it runs on 127.0.0.1 with the keys in the app data dir, and the window moves
// to it once /healthz answers.
// RS-DESK.4: the window first shows ui/index.html (a start page, so app/dist ships once: as the sidecar's resources), and the updater
// needs the release public key (SOLVARIUM_UPDATE_PUBKEY) next to the feed.
// RS-DESK.3: the sidecar also runs the updater (sidecar/update.mjs) on the release feed baked in at build time (SOLVARIUM_UPDATE_FEED);
// after it has started a verified installer it exits with EXIT_FOR_INSTALL and the app quits so the installer can replace it.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent};

struct Sidecar(Mutex<Option<Child>>);

const EXIT_FOR_INSTALL: i32 = 75; // sidecar/update.mjs
const DEFAULT_UPDATE_MANIFEST: &str =
    "https://github.com/yravg/Solvarium/releases/latest/download/desktop-latest.json";

fn resolve_update_manifest(compiled: Option<&str>, runtime: Option<&str>) -> Option<String> {
    let pick = |raw: &str| {
        let trimmed = raw.trim();
        if matches!(
            trimmed.to_ascii_lowercase().as_str(),
            "" | "0" | "off" | "none" | "false"
        ) {
            None
        } else {
            Some(trimmed.to_string())
        }
    };
    if let Some(rt) = runtime {
        return pick(rt);
    }
    if let Some(baked) = compiled.filter(|s| !s.trim().is_empty()) {
        return pick(baked);
    }
    Some(DEFAULT_UPDATE_MANIFEST.to_string())
}

/// The port is kept in the data dir: localStorage (the planner's projects) belongs to the origin, port included.
fn pick_port(data: &Path) -> Option<u16> {
    let file = data.join("server-port");
    if let Some(p) = fs::read_to_string(&file)
        .ok()
        .and_then(|s| s.trim().parse::<u16>().ok())
        && TcpListener::bind(("127.0.0.1", p)).is_ok()
    {
        return Some(p);
    }
    // ponytail: the free port is released before the sidecar binds it; a rare race just means the fallback window
    let p = TcpListener::bind(("127.0.0.1", 0))
        .ok()?
        .local_addr()
        .ok()?
        .port();
    let _ = fs::write(&file, p.to_string());
    Some(p)
}

fn healthy(port: u16) -> bool {
    let Ok(mut s) =
        TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(300))
    else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let req =
        format!("GET /healthz HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    let mut head = [0u8; 12];
    s.write_all(req.as_bytes()).is_ok() && s.read_exact(&mut head).is_ok() && &head[9..12] == b"200"
}

fn start_sidecar(app: &tauri::AppHandle) -> Option<(Child, u16)> {
    // SOLVARIUM_DATA_DIR: a test (test-desktop-e2e.mjs) keeps its files out of the user's app data dir
    let data = match std::env::var_os("SOLVARIUM_DATA_DIR") {
        Some(d) => PathBuf::from(d),
        None => app.path().app_data_dir().ok()?,
    };
    fs::create_dir_all(&data).ok()?;
    let exe = std::env::current_exe()
        .ok()?
        .with_file_name(if cfg!(windows) {
            "solvarium-server.exe"
        } else {
            "solvarium-server"
        });
    let port = pick_port(&data)?;
    let log = fs::File::create(data.join("server.log")).ok()?;
    let mut cmd = Command::new(exe);
    cmd.env("HOST", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("SCHEDMATE_DATA_DIR", &data)
        .env(
            "SOLVARIUM_APP_VERSION",
            app.package_info().version.to_string(),
        )
        .env(
            "SCHEDMATE_DIST_DIR",
            app.path().resource_dir().ok()?.join("dist"),
        )
        .stdin(Stdio::piped()) // the sidecar exits when this pipe closes, so a crash here leaves nothing running
        .stdout(log.try_clone().ok()?)
        .stderr(log);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    // baked in by the release build; an unset one leaves the environment as it is (the e2e test sets both)
    for (k, v) in [
        (
            "SOLVARIUM_UPDATE_FEED",
            option_env!("SOLVARIUM_UPDATE_FEED"),
        ),
        (
            "SOLVARIUM_UPDATE_PUBKEY",
            option_env!("SOLVARIUM_UPDATE_PUBKEY"),
        ),
    ] {
        if let Some(v) = v.filter(|v| !v.is_empty()) {
            cmd.env(k, v);
        }
    }
    let runtime_manifest = std::env::var("SOLVARIUM_UPDATE_MANIFEST").ok();
    match resolve_update_manifest(
        option_env!("SOLVARIUM_UPDATE_MANIFEST"),
        runtime_manifest.as_deref(),
    ) {
        Some(url) => {
            cmd.env("SOLVARIUM_UPDATE_MANIFEST", url);
        }
        None => {
            cmd.env_remove("SOLVARIUM_UPDATE_MANIFEST");
        }
    }
    let mut child = cmd.spawn().ok()?;
    let t = Instant::now();
    while t.elapsed() < Duration::from_secs(20) {
        if healthy(port) {
            return Some((child, port));
        }
        if !matches!(child.try_wait(), Ok(None)) {
            return None;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    let _ = child.kill();
    None
}

fn main() {
    let app = tauri::Builder::default()
        .manage(Sidecar(Mutex::new(None)))
        .setup(|app| {
            let handle = app.handle().clone();
            // the title row of the app is the frame on Windows (WinControls.jsx); macOS and Linux keep theirs
            #[cfg(windows)]
            if let Some(w) = handle.get_webview_window("main") {
                let _ = w.set_decorations(false);
            }
            std::thread::spawn(move || {
                let Some((child, port)) = start_sidecar(&handle) else {
                    return;
                };
                *handle
                    .state::<Sidecar>()
                    .0
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(child);
                if let (Some(w), Ok(url)) = (
                    handle.get_webview_window("main"),
                    format!("http://127.0.0.1:{port}/").parse(),
                ) {
                    let _ = w.navigate(url);
                }
                // the sidecar exits on its own only to let an installer run
                let state = handle.state::<Sidecar>();
                loop {
                    std::thread::sleep(Duration::from_millis(500));
                    let code = {
                        let mut guard = state
                            .0
                            .lock()
                            .unwrap_or_else(std::sync::PoisonError::into_inner);
                        match guard.as_mut().map(Child::try_wait) {
                            Some(Ok(None)) => continue,
                            Some(Ok(Some(st))) => {
                                guard.take();
                                st.code()
                            }
                            _ => return,
                        }
                    };
                    if code == Some(EXIT_FOR_INSTALL) {
                        handle.exit(0);
                    }
                    return;
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|app, ev| {
            if let RunEvent::Exit = ev
                && let Some(mut c) = app
                    .state::<Sidecar>()
                    .0
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .take()
            {
                let _ = c.kill();
            }
        }),
        Err(e) => {
            eprintln!("solvarium-desktop: {e}");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d =
            std::env::temp_dir().join(format!("solvarium-desktop-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).expect("temp dir");
        d
    }

    #[test]
    fn pick_port_saves_and_reuses_a_free_port() {
        let d = temp_dir("reuse");
        let p = pick_port(&d).expect("a port");
        assert_eq!(
            fs::read_to_string(d.join("server-port")).expect("saved"),
            p.to_string()
        );
        assert_eq!(pick_port(&d), Some(p));
    }

    #[test]
    fn pick_port_replaces_a_busy_or_garbled_port() {
        let d = temp_dir("busy");
        let busy = TcpListener::bind(("127.0.0.1", 0)).expect("bind");
        let bp = busy.local_addr().expect("addr").port();
        fs::write(d.join("server-port"), bp.to_string()).expect("write");
        let p = pick_port(&d).expect("a port");
        assert_ne!(p, bp);
        assert_eq!(
            fs::read_to_string(d.join("server-port")).expect("saved"),
            p.to_string()
        );
        fs::write(d.join("server-port"), "not a port").expect("write");
        assert!(pick_port(&d).is_some());
    }

    fn one_answer(status: &'static str) -> u16 {
        let l = TcpListener::bind(("127.0.0.1", 0)).expect("bind");
        let port = l.local_addr().expect("addr").port();
        std::thread::spawn(move || {
            if let Ok((mut s, _)) = l.accept() {
                let mut buf = [0u8; 512];
                let _ = s.read(&mut buf);
                let _ = s.write_all(
                    format!(
                        "HTTP/1.1 {status}
Content-Length: 0

"
                    )
                    .as_bytes(),
                );
            }
        });
        port
    }

    #[test]
    fn healthy_needs_a_200() {
        assert!(healthy(one_answer("200 OK")));
        assert!(!healthy(one_answer("403 Forbidden")));
        let closed = TcpListener::bind(("127.0.0.1", 0))
            .expect("bind")
            .local_addr()
            .expect("addr")
            .port();
        assert!(!healthy(closed));
    }

    #[test]
    fn resolve_update_manifest_defaults_overrides_and_disables() {
        assert_eq!(
            resolve_update_manifest(None, None).as_deref(),
            Some(DEFAULT_UPDATE_MANIFEST)
        );
        assert_eq!(
            resolve_update_manifest(Some("https://example.com/desktop-latest.json"), None)
                .as_deref(),
            Some("https://example.com/desktop-latest.json")
        );
        assert_eq!(
            resolve_update_manifest(
                Some("https://example.com/baked.json"),
                Some("http://127.0.0.1:9999/desktop-latest.json")
            )
            .as_deref(),
            Some("http://127.0.0.1:9999/desktop-latest.json")
        );
        assert_eq!(resolve_update_manifest(None, Some("off")), None);
        assert_eq!(resolve_update_manifest(Some("none"), None), None);
    }
}
