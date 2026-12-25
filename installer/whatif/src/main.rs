#![cfg_attr(windows, windows_subsystem = "windows")]

mod http;
mod launch;

use hyper::body::Bytes;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use std::{
    env,
    fs::OpenOptions,
    io::{self, Read},
    path::Path,
    time::Duration,
};

const MAX: u64 = 50 * 1024 * 1024;
const UNRESERVED: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'.')
    .remove(b'_')
    .remove(b'~');
const INVALID: &str = "Select one local Excel, XER, SLV, CSV, XML or P6XML file up to 50 MiB.";
const FAILED: &str =
    "Could not start the private viewer. Check your default browser and try again.";

struct Document {
    name: String,
    contents: Bytes,
}

fn snapshot(path: &Path) -> io::Result<Document> {
    let bad = || io::Error::from(io::ErrorKind::InvalidInput);
    let ext = path.extension().and_then(|x| x.to_str()).ok_or_else(bad)?;
    let name = path.file_name().and_then(|x| x.to_str()).ok_or_else(bad)?;
    if !matches!(
        ext.to_ascii_lowercase().as_str(),
        "xlsx" | "xlsm" | "xer" | "slv" | "csv" | "xml" | "p6xml"
    ) {
        return Err(bad());
    }
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        let mut components = path.components();
        if !matches!(components.next(),Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_)))
            || !path.is_absolute()
            || components.any(|c| c.as_os_str().to_string_lossy().contains(':'))
        {
            return Err(bad());
        }
    }
    if !path.symlink_metadata()?.is_file() {
        return Err(bad());
    }
    let mut opts = OpenOptions::new();
    opts.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        opts.custom_flags(0x0020_0000); // FILE_FLAG_OPEN_REPARSE_POINT
    }
    let file = opts.open(path)?;
    let meta = file.metadata()?;
    if !meta.is_file() || meta.len() > MAX {
        return Err(bad());
    }
    let mut contents = Vec::with_capacity(meta.len() as usize);
    file.take(MAX + 1).read_to_end(&mut contents)?;
    if contents.len() as u64 != meta.len() {
        return Err(bad());
    }
    Ok(Document {
        name: utf8_percent_encode(name, UNRESERVED).to_string(),
        contents: contents.into(),
    })
}

fn run() -> Result<(), &'static str> {
    let mut args = env::args_os().skip(1);
    let path = args.next().ok_or(INVALID)?;
    if args.next().is_some() {
        return Err(INVALID);
    }
    let document = snapshot(Path::new(&path)).map_err(|_| INVALID)?;
    let mut random = [0u8; 32];
    getrandom::fill(&mut random).map_err(|_| FAILED)?;
    let token = random
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let test_path = env::var_os(launch::TEST_FILE);
    let expiry = test_path
        .as_ref()
        .and_then(|_| {
            env::var("SOLVARIUM_WHATIF_TEST_TTL_SECS")
                .ok()?
                .parse::<u64>()
                .ok()
        })
        .filter(|n| (1..=120).contains(n));
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|_| FAILED)?;
    runtime.block_on(async {
        let socket = tokio::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
            .await
            .map_err(|_| FAILED)?;
        let host = socket.local_addr().map_err(|_| FAILED)?.to_string();
        let url = format!("http://{host}/?whatif=1#open={token}");
        launch::open(&url, test_path.as_deref().map(Path::new)).map_err(|_| FAILED)?;
        http::serve(
            socket,
            host,
            token,
            document,
            Duration::from_secs(expiry.unwrap_or(120)),
            Duration::from_secs(expiry.unwrap_or(3600)),
        )
        .await;
        Ok(())
    })
}

fn main() {
    if let Err(reason) = run() {
        if env::var_os(launch::TEST_FILE).is_none() {
            launch::error(reason);
        }
        std::process::exit(if reason == INVALID { 2 } else { 1 });
    }
}
