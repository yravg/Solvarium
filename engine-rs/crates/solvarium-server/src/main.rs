//! `solvarium-server [db file]`: the Rust API on PORT (default 33034), as `node server/index.mjs [db file]`. Opens and migrates the
//! SQLite file (default `schedmate.db`) or PostgreSQL (`DATABASE_URL=postgres://...`), binds HOST (default 127.0.0.1; `::` is
//! dual stack like Node: libuv clears IPV6_V6ONLY, sets SO_REUSEADDR on Unix, backlog 511; 0.0.0.0 when IPv6 is missing) and prints
//! `Solvarium API <version> on :<port> (<dialect>)`. `solvarium-server --routes` prints the route table as JSON (the parity gate reads it).

use socket2::{Domain, Socket, Type};
use solvarium_server::{config, db, migrate, pipeline, routes};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::process::ExitCode;
use std::sync::Arc;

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
    match rt.block_on(serve(args.first().cloned())) {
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

async fn serve(file: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let env = config::env_now();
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
    .await?;
    Ok(())
}
