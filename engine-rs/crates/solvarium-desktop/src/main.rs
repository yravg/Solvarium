// RS-DESK.1: a window around the React build. RS-DESK.2: the `solvarium-server` sidecar (sidecar/server.mjs, deploy/serve.mjs as a
// Node single executable) gives it the web build's /api: it runs on 127.0.0.1 with the keys in the app data dir, and the window moves
// to it once /healthz answers. If it cannot start, the window stays on the bundled build (no /api, as RS-DESK.1).
// RS-DESK.3: the sidecar also runs the updater (sidecar/update.mjs) on the release feed baked in at build time (SOLVARIUM_UPDATE_FEED);
// after it has started a verified installer it exits with EXIT_FOR_INSTALL and the app quits so the installer can replace it.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent};

struct Sidecar(Mutex<Option<Child>>);

const EXIT_FOR_INSTALL: i32 = 75; // sidecar/update.mjs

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
    let data = app.path().app_data_dir().ok()?;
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
    if let Some(feed) = option_env!("SOLVARIUM_UPDATE_FEED") {
        cmd.env("SOLVARIUM_UPDATE_FEED", feed);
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
