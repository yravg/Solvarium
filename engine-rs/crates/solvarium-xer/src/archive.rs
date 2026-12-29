//! Safe `.xer` ZIP archive extractor (port of `app/src/io/xerArchive.ts`).

use std::collections::BTreeSet;
use std::fmt;

use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip_filtered, zip_names};

pub const MAX_XER_ARCHIVE_ENTRIES: usize = 20;
pub const MAX_UPLOAD_MB: usize = 50;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XerArchiveEntry {
    pub name: String,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum XerArchiveError {
    InvalidZip,
    TooLarge(usize),
    InvalidPath,
    DuplicatePath,
    NoXerFiles,
    TooManyFiles(usize),
    UnzipFailed(String),
}

impl fmt::Display for XerArchiveError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidZip => write!(
                f,
                "Choose a valid ZIP containing XER schedules or a Solvarium scenario pack."
            ),
            Self::TooLarge(mb) => write!(f, "File is too large ({mb} MB > {MAX_UPLOAD_MB} MB)."),
            Self::InvalidPath => write!(
                f,
                "An XER path in the ZIP is invalid. Re-create the ZIP with relative file paths."
            ),
            Self::DuplicatePath => write!(
                f,
                "The ZIP contains duplicate XER paths. Give each schedule a unique path."
            ),
            Self::NoXerFiles => write!(
                f,
                "No XER schedules found in this ZIP. Add .xer files or choose a complete Solvarium scenario pack."
            ),
            Self::TooManyFiles(limit) => write!(
                f,
                "Import up to {limit} XER schedules per ZIP. Split this ZIP into smaller groups."
            ),
            Self::UnzipFailed(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for XerArchiveError {}

fn is_invalid_path(name: &str, parts: &[&str]) -> bool {
    if name.starts_with('/') || name.starts_with('\\') {
        return true;
    }
    let bytes = name.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return true;
    }
    if bytes.iter().any(|&b| b < 0x20 || b == 0x7f) {
        return true;
    }
    parts.contains(&"..")
}

/// Extract `.xer` entries from a ZIP archive.
/// Returns `Ok(None)` if the ZIP is a Solvarium scenario pack (`case.json` or `manifest.json` + `review.html` + `dates.xlsx`).
pub fn read_xer_archive(bytes: &[u8]) -> Result<Option<Vec<XerArchiveEntry>>, XerArchiveError> {
    let raw_names = zip_names(bytes).map_err(|_| XerArchiveError::InvalidZip)?;
    let mut names_order: Vec<String> = Vec::new();
    let mut names_set: BTreeSet<String> = BTreeSet::new();
    let mut pack = false;
    let mut manifest = false;
    let mut report = false;
    let mut register = false;
    let mut path_error = false;
    let mut duplicate = false;

    for name in raw_names {
        pack |= name == "case.json";
        manifest |= name == "manifest.json";
        report |= name == "review.html";
        register |= name == "dates.xlsx";
        let parts: Vec<&str> = name.split(['/', '\\']).collect();
        let leaf = parts.last().copied().unwrap_or("");
        let is_xer = name.len() >= 4 && name[name.len() - 4..].eq_ignore_ascii_case(".xer");
        if !is_xer || parts.contains(&"__MACOSX") || leaf.starts_with("._") {
            continue;
        }
        if is_invalid_path(&name, &parts) {
            path_error = true;
        }
        if names_set.contains(&name) {
            duplicate = true;
        } else if names_set.len() <= MAX_XER_ARCHIVE_ENTRIES {
            names_set.insert(name.clone());
            names_order.push(name);
        }
    }

    if pack || (manifest && report && register) {
        return Ok(None);
    }
    if bytes.len() > MAX_UPLOAD_MB * 1024 * 1024 {
        return Err(XerArchiveError::TooLarge(bytes.len() / (1024 * 1024)));
    }
    if path_error {
        return Err(XerArchiveError::InvalidPath);
    }
    if duplicate {
        return Err(XerArchiveError::DuplicatePath);
    }
    if names_set.is_empty() {
        return Err(XerArchiveError::NoXerFiles);
    }
    if names_set.len() > MAX_XER_ARCHIVE_ENTRIES {
        return Err(XerArchiveError::TooManyFiles(MAX_XER_ARCHIVE_ENTRIES));
    }

    let opts = SafeUnzipOpts {
        max_mb: MAX_UPLOAD_MB,
        max_entry_mb: MAX_UPLOAD_MB,
    };
    let files = safe_unzip_filtered(bytes, opts, |f| names_set.contains(&f.name))
        .map_err(|e| XerArchiveError::UnzipFailed(e.to_string()))?;

    let mut out = Vec::with_capacity(names_order.len());
    for name in names_order {
        if let Some(data) = files.get(&name) {
            out.push(XerArchiveEntry {
                name,
                bytes: data.clone(),
            });
        }
    }
    Ok(Some(out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use solvarium_core::safe_zip::zip_write;

    #[test]
    fn reads_xer_entries_and_ignores_macosx() {
        let z = zip_write(
            &[
                ("__MACOSX/._a.xer", b"junk"),
                ("sub/sched1.xer", b"ERMHDR\t20.12\r\n%E\r\n"),
                ("readme.txt", b"hi"),
            ],
            6,
        );
        let res = read_xer_archive(&z).expect("ok").expect("some");
        assert_eq!(res.len(), 1);
        assert_eq!(res[0].name, "sub/sched1.xer");
    }

    #[test]
    fn scenario_pack_returns_none() {
        let z = zip_write(&[("case.json", b"{}"), ("a.xer", b"ERMHDR")], 6);
        assert_eq!(read_xer_archive(&z).expect("ok"), None);
    }

    #[test]
    fn rejects_path_traversal() {
        let z = zip_write(&[("../evil.xer", b"ERMHDR")], 6);
        assert_eq!(read_xer_archive(&z), Err(XerArchiveError::InvalidPath));
    }
}
