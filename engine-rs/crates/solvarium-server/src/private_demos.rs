use super::{Reply, error};
use std::path::{Path, PathBuf};

fn root() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("SOLV_PRIVATE_DEMOS").filter(|s| !s.is_empty()) {
        return Some(PathBuf::from(dir));
    }
    Some(PathBuf::from(std::env::var_os("HOME")?).join(".local/share/solvarium/private-demos"))
}

fn children(root: &Path, dirs: bool) -> Vec<String> {
    let mut names = Vec::new();
    if let Ok(entries) = std::fs::read_dir(root) {
        for e in entries.flatten() {
            let Ok(kind) = e.file_type() else { continue };
            let Ok(name) = e.file_name().into_string() else {
                continue;
            };
            if name.starts_with('.')
                || name.contains(['/', '\\'])
                || name.chars().any(char::is_control)
            {
                continue;
            }
            if (dirs && kind.is_dir())
                || (!dirs
                    && kind.is_file()
                    && matches!(
                        name.rsplit_once('.')
                            .map(|(_, s)| s.to_ascii_lowercase())
                            .as_deref(),
                        Some("sprj" | "sdoc")
                    ))
            {
                names.push(name);
            }
        }
    }
    names.sort();
    names
}

pub(super) fn serve(method: &str, allowed: bool, optional: bool, url: &url::Url) -> Reply {
    let missing = || error(404, "Not found.");
    if !allowed && optional && method == "GET" && url.query().is_none() {
        return Reply {
            status: 200,
            body: Some("[]".into()),
            headers: vec![("cache-control", "private, no-store".into())],
        };
    }
    if !allowed || method != "GET" {
        return missing();
    }
    let Some(base) = root() else { return missing() };
    serve_from(&base, url)
}

fn serve_from(base: &Path, url: &url::Url) -> Reply {
    let missing = || error(404, "Not found.");
    let folders = children(base, true);
    if url.query().is_none() {
        let list: Vec<_> = folders
            .iter()
            .map(|name| serde_json::json!({"folder":name,"files":children(&base.join(name),false)}))
            .collect();
        return Reply {
            status: 200,
            body: Some(serde_json::json!(list).to_string()),
            headers: vec![("cache-control", "private, no-store".into())],
        };
    }
    let get = |key: &str| {
        url.query_pairs()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.into_owned())
            .unwrap_or_default()
    };
    let dir = get("folder");
    let name = get("file");
    if !folders.contains(&dir) || !children(&base.join(&dir), false).contains(&name) {
        return missing();
    }
    let file = base.join(dir).join(name);
    if !file.metadata().is_ok_and(|m| m.len() <= 64 * 1024 * 1024) {
        return missing();
    }
    let Ok(bytes) = std::fs::read(file) else {
        return missing();
    };
    Reply {
        status: 200,
        body: Some(bytes.into_iter().map(char::from).collect()),
        headers: vec![
            ("content-type", "application/octet-stream".into()),
            ("content-disposition", "attachment".into()),
            ("cache-control", "private, no-store".into()),
            ("x-content-type-options", "nosniff".into()),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn denies_unauthorized_list_and_download() {
        for url in [
            "http://x/api/store/private-demos",
            "http://x/api/store/private-demos?folder=Test&file=one.sprj",
        ] {
            assert_eq!(
                serve("GET", false, false, &url.parse().unwrap()).status,
                404
            );
        }
    }
    #[test]
    fn optional_lookup_returns_no_entries_and_never_downloads() {
        let list = "http://x/api/store/private-demos".parse().unwrap();
        let file = "http://x/api/store/private-demos?folder=Test&file=one.sprj"
            .parse()
            .unwrap();
        let reply = serve("GET", false, true, &list);
        assert_eq!(reply.status, 200);
        assert_eq!(reply.body.as_deref(), Some("[]"));
        assert_eq!(serve("GET", false, true, &file).status, 404);
        assert_eq!(serve("POST", false, true, &list).status, 404);
    }
    #[test]
    fn enumerates_and_reads_only_schedule_files() {
        let root = std::env::temp_dir().join(format!("solv-demos-{}", std::process::id()));
        std::fs::create_dir(&root).unwrap();
        let dir = root.join("Sample");
        std::fs::create_dir(&dir).unwrap();
        for file in ["a.sprj", "b.sdoc", "c.ini", ".hidden.sprj"] {
            std::fs::write(dir.join(file), [0, 128, 255]).unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(dir.join("c.ini"), dir.join("linked.sprj")).unwrap();
        let call = |query: &str| {
            serve_from(
                &root,
                &format!("http://x/api/store/private-demos{query}")
                    .parse()
                    .unwrap(),
            )
        };
        let result = call("").body.unwrap();
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&result).unwrap(),
            serde_json::json!([{"folder":"Sample","files":["a.sprj","b.sdoc"]}])
        );
        for name in ["a.sprj", "b.sdoc"] {
            let reply = call(&format!("?folder=Sample&file={name}"));
            assert_eq!(reply.status, 200);
            assert_eq!(
                reply
                    .body
                    .unwrap()
                    .chars()
                    .map(|c| c as u8)
                    .collect::<Vec<_>>(),
                [0, 128, 255]
            );
        }
        for name in [
            "c.ini",
            ".hidden.sprj",
            "linked.sprj",
            "..%2FSample%2Fa.sprj",
        ] {
            assert_eq!(call(&format!("?folder=Sample&file={name}")).status, 404);
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}
