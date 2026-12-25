use std::{
    collections::BTreeMap,
    env, fs,
    path::{Path, PathBuf},
};

fn collect(root: &Path, dir: &Path, out: &mut BTreeMap<String, PathBuf>) {
    for entry in fs::read_dir(dir).expect("cannot read viewer build") {
        let entry = entry.unwrap();
        let path = entry.path();
        let name = entry.file_name().into_string().expect("non-UTF8 asset");
        if name.starts_with('.')
            || (dir == root
                && !matches!(
                    name.as_str(),
                    "index.html" | "favicon.svg" | "gridcraft" | "assets" | "fonts"
                ))
        {
            continue;
        }
        let kind = entry.file_type().unwrap();
        assert!(
            !kind.is_symlink(),
            "links in viewer assets are not supported"
        );
        if kind.is_dir() {
            collect(root, &path, out);
            continue;
        }
        if !kind.is_file() {
            continue;
        }
        let key = path
            .strip_prefix(root)
            .unwrap()
            .to_str()
            .unwrap()
            .replace('\\', "/");
        if key == "index.html"
            || key == "gridcraft/index.html"
            || matches!(
                path.extension().and_then(|x| x.to_str()),
                Some(
                    "js" | "mjs"
                        | "css"
                        | "wasm"
                        | "json"
                        | "woff"
                        | "woff2"
                        | "ttf"
                        | "png"
                        | "jpg"
                        | "jpeg"
                        | "webp"
                        | "ico"
                        | "gif"
                        | "svg"
                        | "avif"
                )
            )
        {
            out.insert(format!("/{key}"), path);
        }
    }
}

fn main() {
    println!("cargo:rerun-if-env-changed=SOLVARIUM_WHATIF_DIST");
    let root = PathBuf::from(
        env::var_os("SOLVARIUM_WHATIF_DIST")
            .expect("set SOLVARIUM_WHATIF_DIST to the built Vite dist directory"),
    )
    .canonicalize()
    .expect("missing dist");
    println!("cargo:rerun-if-changed={}", root.display());
    let mut files = BTreeMap::new();
    collect(&root, &root, &mut files);
    assert!(files.contains_key("/index.html"), "missing dist/index.html");
    assert!(
        files.contains_key("/gridcraft/index.html")
            && files
                .keys()
                .any(|k| k.starts_with("/gridcraft/") && k.ends_with(".wasm")),
        "missing bundled GridCraft frame or wasm"
    );
    let mut table = String::from("&[\n");
    for (key, path) in files {
        table.push_str(&format!("({key:?},include_bytes!({path:?}) as &[u8]),\n"));
    }
    table.push(']');
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("assets.rs"),
        table,
    )
    .unwrap();
}
