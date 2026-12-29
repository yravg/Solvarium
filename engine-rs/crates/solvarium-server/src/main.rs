//! `solvarium-server`: unified Rust API, static `app/dist`, local planner, and desktop sidecar server.
//!
//! Modes:
//! - `--routes`: prints the `NODE_ROUTES` table as JSON (read by the parity gate).
//! - `--dist <dir>` or `SCHEDMATE_DIST_DIR=<dir>`: serves precompressed static `app/dist` with
//!   security headers, per-path CSP (including `'wasm-unsafe-eval'`), `/healthz`, local planner
//!   endpoints (`/api/model-setup`, `/api/library`, `/api/storage-targets`, `/api/web-viewer`,
//!   `/view/*`), and `/api/desktop/update` (replacing `deploy/serve.mjs` and the Node SEA sidecar).
//! - `[db file]`: opens and migrates SQLite or PostgreSQL and serves the 228-route hosted API.

use axum::Router;
use axum::body::Body;
use axum::extract::{ConnectInfo, State};
use axum::http::{Request, Response, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use socket2::{Domain, Socket, Type};
use solvarium_server::{
    config, db, desktop_update, local_planner, migrate, pipeline, routes, static_serve,
};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use tokio::io::AsyncReadExt;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("--routes") {
        let table: Vec<serde_json::Value> = routes::NODE_ROUTES
            .iter()
            .map(|(m, p, s, port)| serde_json::json!({ "method": m, "pattern": p, "signedIn": s, "ported": port.is_some() }))
            .collect();
        println!("{}", serde_json::Value::Array(table));
        return ExitCode::SUCCESS;
    }

    if args.first().map(String::as_str) == Some("--healthcheck") {
        let port: u16 = std::env::var("PORT")
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .filter(|p| *p > 0)
            .unwrap_or(33033);
        let ok = std::net::TcpStream::connect_timeout(
            &([127, 0, 0, 1], port).into(),
            std::time::Duration::from_secs(2),
        )
        .ok()
        .and_then(|mut s| {
            use std::io::{Read, Write};
            let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(2)));
            let req = format!(
                "GET /healthz HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
            );
            s.write_all(req.as_bytes()).ok()?;
            let mut head = [0u8; 12];
            s.read_exact(&mut head).ok()?;
            Some(&head[9..12] == b"200")
        })
        .unwrap_or(false);
        return if ok {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        };
    }

    let mut cli_dist: Option<PathBuf> = None;
    let mut positional: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--dist" {
            if let Some(d) = args.get(i + 1) {
                cli_dist = Some(PathBuf::from(d));
                i += 2;
                continue;
            }
            eprintln!("solvarium-server: --dist requires a directory");
            return ExitCode::from(2);
        }
        if positional.is_none() {
            positional = Some(args[i].clone());
        }
        i += 1;
    }

    let env = config::env_now();
    let env_dist = env
        .get("SCHEDMATE_DIST_DIR")
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let dist_mode = cli_dist.clone().or(env_dist);

    let rt = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("solvarium-server: {e}");
            return ExitCode::FAILURE;
        }
    };

    if let Some(dist_dir) = dist_mode {
        let from_cli = cli_dist.is_some();
        return rt.block_on(serve_static_mode(dist_dir, from_cli, env));
    }

    match rt.block_on(serve_api(positional, env)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("solvarium-server: {e}");
            ExitCode::FAILURE
        }
    }
}

fn listener(ip: IpAddr, port: u16) -> std::io::Result<tokio::net::TcpListener> {
    let bind = |domain: Domain, addr: SocketAddr| -> std::io::Result<Socket> {
        let s = Socket::new(domain, Type::STREAM, None)?;
        if domain == Domain::IPV6 {
            s.set_only_v6(false)?;
        }
        #[cfg(unix)]
        s.set_reuse_address(true)?;
        s.bind(&addr.into())?;
        s.listen(511)?;
        s.set_nonblocking(true)?;
        Ok(s)
    };
    let s = match ip {
        IpAddr::V6(v6) if v6 == Ipv6Addr::UNSPECIFIED => bind(Domain::IPV6, (v6, port).into())
            .or_else(|_| bind(Domain::IPV4, (Ipv4Addr::UNSPECIFIED, port).into()))?,
        IpAddr::V6(_) => bind(Domain::IPV6, (ip, port).into())?,
        IpAddr::V4(_) => bind(Domain::IPV4, (ip, port).into())?,
    };
    tokio::net::TcpListener::from_std(s.into())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        } else {
            std::future::pending::<()>().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    solvarium_server::collab::close_all_streams();
}

async fn serve_api(
    file: Option<String>,
    env: config::Env,
) -> Result<(), Box<dyn std::error::Error>> {
    let cfg = config::Config::from_env(&env);
    let ip = config::bind_ip(&cfg.host)?;
    let target = db::database_target(file.as_deref(), env.get("DATABASE_URL").map(String::as_str))?;
    let root = config::find_root(&env)?;
    let build = config::build_info(&root, &env)?;
    let database = tokio::task::block_in_place(|| db::Db::open(&target))?;
    migrate::migrate(&database, &config::migrations_dir(&root)).await?;
    if let Some(refused) = solvarium_server::auth::seed_demo_users(&database, &env).await? {
        eprintln!("demo users refused: {refused}");
    }
    let (port, version, dialect) = (cfg.port, build.version.clone(), database.dialect());
    let app = Arc::new(pipeline::App::new(cfg, build, database)?);
    let l = listener(ip, port)?;
    println!("Solvarium API {version} on :{port} ({dialect})");
    axum::serve(
        l,
        pipeline::router(app).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;
    Ok(())
}

struct StaticState {
    dist_dir: PathBuf,
    site_dir: Option<PathBuf>,
    docs_dir: Option<PathBuf>,
    data_dir: PathBuf,
    library_dir: String,
    page_csp: String,
    version: String,
    commit: String,
    env: config::Env,
    host_port: Option<u16>,
    updater: Arc<desktop_update::DesktopUpdater>,
}

fn resolve_mounted_dir(env: &config::Env, key: &str, candidates: &[PathBuf]) -> Option<PathBuf> {
    if let Some(v) = env.get(key).filter(|s| !s.trim().is_empty()) {
        let p = PathBuf::from(v.trim());
        if p.is_dir() {
            return Some(p);
        }
    }
    candidates
        .iter()
        .find(|p| p.join("index.html").is_file())
        .cloned()
}

fn host_allowed_for_port(host_hdr: &str, port: u16) -> bool {
    let h = host_hdr.trim().to_ascii_lowercase();
    h == format!("127.0.0.1:{port}")
        || h == format!("localhost:{port}")
        || h == format!("[::1]:{port}")
}

fn resolve_version_commit(env: &config::Env) -> (String, String) {
    let repo_info = config::find_root(env)
        .ok()
        .and_then(|r| config::build_info(&r, env).ok());
    let version = env
        .get("SOLVARIUM_APP_VERSION")
        .filter(|s| !s.is_empty())
        .cloned()
        .or_else(|| repo_info.as_ref().map(|b| b.version.clone()))
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());
    let commit = env
        .get("SCHEDMATE_COMMIT")
        .or_else(|| env.get("GITHUB_SHA"))
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(7).collect::<String>())
        .or_else(|| repo_info.map(|b| b.commit))
        .unwrap_or_else(|| "dev".to_string());
    (version, commit)
}

async fn handle_static_request(
    State(st): State<Arc<StaticState>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    req: Request<Body>,
) -> Response<Body> {
    let (parts, body) = req.into_parts();
    if let Some(port) = st.host_port {
        let host = parts
            .headers
            .get("host")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !host_allowed_for_port(host, port) {
            return static_serve::json_response(
                StatusCode::FORBIDDEN,
                &json!({ "error": "bad host" }),
            );
        }
    }

    let pathname = parts.uri.path().to_string();
    let query = parts.uri.query().unwrap_or("").to_string();
    let method = parts.method;
    let headers = parts.headers;

    if pathname == "/healthz" {
        let front_auth = std::env::var("SCHEDMATE_FRONT_AUTH")
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let accounts = front_auth == "accounts" || front_auth == "on";
        return static_serve::json_response(
            StatusCode::OK,
            &json!({
                "ok": true,
                "version": st.version,
                "commit": st.commit,
                "mode": if accounts { "accounts" } else { "standalone" },
                "authEnabled": accounts,
                "localCli": false
            }),
        );
    }

    if local_planner::is_local_only_path(&pathname) {
        return static_serve::json_response(
            StatusCode::NOT_IMPLEMENTED,
            &json!({
                "error": "local_only",
                "detail": "The CLI Terminal and folder picker run in Solvarium Desktop or on this computer (start.bat), not on a hosted server."
            }),
        );
    }

    let read_json_body = async |body: Body| -> Value {
        let Ok(collected) = body.collect().await else {
            return Value::Object(serde_json::Map::new());
        };
        let bytes = collected.to_bytes();
        if bytes.is_empty() {
            return Value::Object(serde_json::Map::new());
        }
        serde_json::from_slice(&bytes).unwrap_or_else(|_| Value::Object(serde_json::Map::new()))
    };

    if pathname.starts_with("/api/library") {
        let val = read_json_body(body).await;
        let preq = local_planner::PlannerReq {
            method: &method,
            pathname: &pathname,
            query: &query,
            headers: &headers,
            body: &val,
            peer: Some(peer),
        };
        return local_planner::handle_library(&preq, &st.data_dir, &st.library_dir, &st.env);
    }

    if pathname.starts_with("/api/desktop/") {
        return Arc::clone(&st.updater)
            .handle(&method, &pathname, &headers)
            .await;
    }

    if pathname.starts_with("/api/storage-targets") {
        let val = read_json_body(body).await;
        let preq = local_planner::PlannerReq {
            method: &method,
            pathname: &pathname,
            query: &query,
            headers: &headers,
            body: &val,
            peer: Some(peer),
        };
        return local_planner::handle_storage_targets(&preq, &st.data_dir, &st.env);
    }

    if pathname.starts_with("/api/web-viewer")
        || pathname == "/view"
        || pathname.starts_with("/view/")
    {
        let val = read_json_body(body).await;
        return local_planner::handle_web_viewer(
            &method,
            &pathname,
            &headers,
            &val,
            Some(peer),
            &st.data_dir,
            &st.env,
        );
    }

    if pathname == "/api/mcp/connections" && method == axum::http::Method::GET {
        return static_serve::json_response(
            StatusCode::OK,
            &json!({ "connections": [], "relay": false }),
        );
    }

    if pathname.starts_with("/api/model-setup") {
        let val = read_json_body(body).await;
        return local_planner::handle_model_setup(
            &method,
            &pathname,
            &headers,
            &val,
            Some(peer),
            &st.data_dir,
            &st.env,
        );
    }

    if pathname == "/api/plugins/solver/list" || pathname == "/api/plugins/solver/run" {
        let val = read_json_body(body).await;
        return solvarium_server::solver_plugins::handle_static(
            &method,
            &pathname,
            &headers,
            &val,
            Some(peer),
            &st.env,
        )
        .await;
    }

    if pathname.starts_with("/api/") {
        return static_serve::json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "not found" }),
        );
    }

    if pathname == "/_landing" || pathname == "/_landing/" {
        if let Some(site_dir) = st.site_dir.as_deref() {
            return static_serve::serve_landing_html(site_dir, &method, &headers);
        }
        return static_serve::json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "landing page not found" }),
        );
    }

    if pathname == "/site" {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::MOVED_PERMANENTLY;
        res.headers_mut().insert(
            axum::http::HeaderName::from_static("location"),
            axum::http::HeaderValue::from_static("/site/"),
        );
        return res;
    }

    if let Some(sub) = pathname.strip_prefix("/site/") {
        if let Some(site_dir) = st.site_dir.as_deref() {
            let rel = format!("/{sub}");
            return static_serve::serve_mounted_dir(site_dir, &method, &rel, &headers);
        }
        return static_serve::json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "site directory not found" }),
        );
    }

    if matches!(pathname.as_str(), "/help" | "/help/" | "/howto" | "/howto/") {
        let from_demo = headers
            .get(axum::http::header::REFERER)
            .and_then(|v| v.to_str().ok())
            .map(|r| r.contains("/demo"))
            .unwrap_or(false);
        let has_session = headers
            .get(axum::http::header::COOKIE)
            .and_then(|v| v.to_str().ok())
            .map(|c| {
                let prefix = format!("{}=", solvarium_server::session::COOKIE);
                c.split(';').any(|p| {
                    p.trim()
                        .strip_prefix(&prefix)
                        .map(|v| !v.trim().is_empty())
                        .unwrap_or(false)
                })
            })
            .unwrap_or(false);
        let dest = if from_demo {
            "/demo?r=220"
        } else if has_session {
            "/?r=220"
        } else {
            "/docs/"
        };
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::FOUND;
        res.headers_mut().insert(
            axum::http::HeaderName::from_static("location"),
            axum::http::HeaderValue::from_static(dest),
        );
        return res;
    }

    if pathname == "/docs" || pathname.starts_with("/docs/") {
        if let Some(docs_dir) = st.docs_dir.as_deref() {
            let sub = pathname.strip_prefix("/docs").unwrap_or("");
            return static_serve::serve_mounted_dir(docs_dir, &method, sub, &headers);
        }
        return static_serve::json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "docs directory not found" }),
        );
    }

    static_serve::serve_static(&st.dist_dir, &method, &pathname, &headers, &st.page_csp)
}

async fn serve_static_mode(dist_dir: PathBuf, from_cli: bool, env: config::Env) -> ExitCode {
    let explicit_desktop = env
        .get("SOLVARIUM_DESKTOP_SIDECAR")
        .map(|v| v == "1")
        .unwrap_or(false);
    let direct_private = env
        .get("SCHEDMATE_DIRECT_PRIVATE")
        .map(|v| v == "1")
        .unwrap_or(false);
    let desktop_mode = explicit_desktop || (!from_cli && !direct_private);

    let host = env
        .get("HOST")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "127.0.0.1".to_string());

    if desktop_mode && !matches!(host.as_str(), "127.0.0.1" | "::1" | "localhost") {
        eprintln!("the desktop server binds a loopback address only, not {host}");
        return ExitCode::from(2);
    }

    let port: u16 = if desktop_mode {
        match env.get("PORT").and_then(|s| s.trim().parse::<u16>().ok()) {
            Some(p) if p > 0 => p,
            _ => {
                eprintln!(
                    "PORT missing or invalid: {}",
                    env.get("PORT").map_or("", String::as_str)
                );
                return ExitCode::from(2);
            }
        }
    } else {
        env.get("PORT")
            .and_then(|s| s.trim().parse::<u16>().ok())
            .filter(|p| *p > 0)
            .unwrap_or(33033)
    };

    let data_dir_str = env
        .get("SCHEDMATE_DATA_DIR")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if desktop_mode && data_dir_str.is_empty() {
        eprintln!("SCHEDMATE_DATA_DIR is required");
        return ExitCode::from(2);
    }
    let data_dir = if data_dir_str.is_empty() {
        PathBuf::from(".")
    } else {
        PathBuf::from(&data_dir_str)
    };
    if let Err(e) = std::fs::create_dir_all(&data_dir) {
        eprintln!("solvarium-server: cannot create data dir: {e}");
        return ExitCode::FAILURE;
    }

    if !dist_dir.join("index.html").is_file() {
        eprintln!(
            "solvarium-server: no build at {} (run npm run build in app/)",
            dist_dir.display()
        );
        return ExitCode::FAILURE;
    }

    let ip = match config::bind_ip(&host) {
        Ok(ip) => ip,
        Err(e) => {
            eprintln!("solvarium-server: {e}");
            return ExitCode::from(2);
        }
    };
    let l = match listener(ip, port) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("solvarium-server: {e}");
            return ExitCode::FAILURE;
        }
    };

    let (version, commit) = resolve_version_commit(&env);
    let extra_hashes = env
        .get("SCHEDMATE_CSP_SCRIPT_HASHES")
        .map(String::as_str)
        .unwrap_or("");
    let page_csp = static_serve::content_security_policy(extra_hashes);
    let library_dir = env
        .get("SCHEDMATE_LIBRARY_DIR")
        .cloned()
        .unwrap_or_default();
    let updater = desktop_update::DesktopUpdater::with_manifest(
        data_dir.clone(),
        env.get("SOLVARIUM_APP_VERSION")
            .cloned()
            .unwrap_or_default(),
        env.get("SOLVARIUM_UPDATE_FEED")
            .cloned()
            .unwrap_or_default(),
        env.get("SOLVARIUM_UPDATE_PUBKEY")
            .cloned()
            .unwrap_or_default(),
        env.get("SOLVARIUM_UPDATE_MANIFEST")
            .cloned()
            .unwrap_or_default(),
    );

    if desktop_mode {
        tokio::spawn(async {
            let mut stdin = tokio::io::stdin();
            let mut buf = [0u8; 64];
            loop {
                match stdin.read(&mut buf).await {
                    Ok(0) | Err(_) => std::process::exit(0),
                    Ok(_) => {}
                }
            }
        });
    }

    let lib_on = !local_planner::library_folders(&data_dir, &library_dir).is_empty();
    println!(
        "Solvarium {} ({}) on http://{}:{}  dist={}  library={}",
        version,
        commit,
        host,
        port,
        dist_dir.display(),
        if lib_on { "on" } else { "off" }
    );

    let mut site_candidates = Vec::new();
    let mut docs_candidates = Vec::new();
    if let Some(parent) = dist_dir.parent() {
        site_candidates.push(parent.join("site"));
        docs_candidates.push(parent.join("docs"));
        if let Some(grand) = parent.parent() {
            site_candidates.push(grand.join("site").join("public"));
            docs_candidates.push(grand.join("site").join("docs-dist"));
        }
    }
    let site_dir = resolve_mounted_dir(&env, "SCHEDMATE_SITE_DIR", &site_candidates);
    let docs_dir = resolve_mounted_dir(&env, "SCHEDMATE_DOCS_DIR", &docs_candidates);

    let state = Arc::new(StaticState {
        dist_dir,
        site_dir,
        docs_dir,
        data_dir,
        library_dir,
        page_csp,
        version,
        commit,
        env,
        host_port: if desktop_mode { Some(port) } else { None },
        updater,
    });

    let router = Router::new()
        .fallback(handle_static_request)
        .with_state(state);

    if let Err(e) = axum::serve(
        l,
        router.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    {
        eprintln!("solvarium-server: {e}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
