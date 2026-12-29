//! Pure-Rust ZIP reader/writer with zip-bomb guard (port of `app/src/io/safeZip.ts`).
//!
//! Uses only workspace-existing `flate2` and `crc32fast` (zero new Cargo dependencies).
//! Checks declared uncompressed sizes and compression ratios before inflating any entry
//! so malicious or corrupted archives cannot exhaust memory or panic.

use std::collections::BTreeMap;
use std::fmt;
use std::io::{Read, Write};

use flate2::Compression;
use flate2::read::{DeflateDecoder, GzDecoder};
use flate2::write::DeflateEncoder;
use sha2::{Digest, Sha256};

pub const MAX_UNZIP_MB: usize = 256;
pub const MAX_ENTRY_MB: usize = 128;
pub const MAX_RATIO: usize = 100;
const MB: usize = 1024 * 1024;

const SIG_LFH: u32 = 0x0403_4b50;
const SIG_CDH: u32 = 0x0201_4b50;
const SIG_EOCD: u32 = 0x0605_4b50;

/// Metadata of a single ZIP central-directory entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ZipEntryMeta {
    pub name: String,
    pub original_size: usize,
    pub size: usize,
    pub method: u16,
    pub crc32: u32,
    pub local_header_offset: usize,
}

/// Options for [`safe_unzip`].
#[derive(Debug, Clone, Copy)]
pub struct SafeUnzipOpts {
    pub max_mb: usize,
    pub max_entry_mb: usize,
}

impl Default for SafeUnzipOpts {
    fn default() -> Self {
        Self {
            max_mb: MAX_UNZIP_MB,
            max_entry_mb: MAX_ENTRY_MB,
        }
    }
}

/// Typed errors returned by [`zip_names`], [`zip_entries`], and [`safe_unzip`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SafeZipError {
    InvalidArchive(String),
    ZipBomb { total_mb: usize, max_mb: usize },
    UnsupportedMethod(u16),
    DecompressFailed(String),
}

impl SafeZipError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::ZipBomb { .. } => "zip_bomb",
            Self::InvalidArchive(_) => "invalid_zip",
            Self::UnsupportedMethod(_) => "unsupported_method",
            Self::DecompressFailed(_) => "decompress_failed",
        }
    }
}

impl fmt::Display for SafeZipError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidArchive(m) => write!(f, "invalid ZIP archive: {m}"),
            Self::ZipBomb { total_mb, max_mb } => {
                write!(
                    f,
                    "ZIP archive exceeds unpack limit ({total_mb} MB > {max_mb} MB)"
                )
            }
            Self::UnsupportedMethod(m) => write!(f, "unsupported ZIP compression method {m}"),
            Self::DecompressFailed(m) => write!(f, "ZIP decompression failed: {m}"),
        }
    }
}

impl std::error::Error for SafeZipError {}

fn read_u16(b: &[u8], off: usize) -> Option<u16> {
    let s = b.get(off..off + 2)?;
    Some(u16::from_le_bytes([s[0], s[1]]))
}

fn read_u32(b: &[u8], off: usize) -> Option<u32> {
    let s = b.get(off..off + 4)?;
    Some(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn find_eocd(b: &[u8]) -> Option<usize> {
    if b.len() < 22 {
        return None;
    }
    let max_back = b.len().min(22 + 65_535);
    let start = b.len() - max_back;
    let mut pos = b.len() - 22;
    loop {
        if read_u32(b, pos) == Some(SIG_EOCD) {
            let comment_len = usize::from(read_u16(b, pos + 20)?);
            if pos + 22 + comment_len == b.len() {
                return Some(pos);
            }
        }
        if pos == start {
            break;
        }
        pos -= 1;
    }
    None
}

/// Inspect all central directory entries without inflating any payload.
pub fn zip_entries(bytes: &[u8]) -> Result<Vec<ZipEntryMeta>, SafeZipError> {
    let eocd = find_eocd(bytes)
        .ok_or_else(|| SafeZipError::InvalidArchive("end of central directory not found".into()))?;
    let total_entries = usize::from(
        read_u16(bytes, eocd + 10)
            .ok_or_else(|| SafeZipError::InvalidArchive("truncated EOCD".into()))?,
    );
    let cd_size = read_u32(bytes, eocd + 12)
        .ok_or_else(|| SafeZipError::InvalidArchive("truncated EOCD".into()))?
        as usize;
    let cd_offset = read_u32(bytes, eocd + 16)
        .ok_or_else(|| SafeZipError::InvalidArchive("truncated EOCD".into()))?
        as usize;
    let cd_end = cd_offset
        .checked_add(cd_size)
        .ok_or_else(|| SafeZipError::InvalidArchive("central directory overflow".into()))?;
    if cd_end > bytes.len() {
        return Err(SafeZipError::InvalidArchive(
            "central directory extends past end of file".into(),
        ));
    }

    let mut out = Vec::with_capacity(total_entries.min(4096));
    let mut pos = cd_offset;
    for _ in 0..total_entries {
        if pos + 46 > cd_end {
            return Err(SafeZipError::InvalidArchive(
                "truncated central directory header".into(),
            ));
        }
        if read_u32(bytes, pos) != Some(SIG_CDH) {
            return Err(SafeZipError::InvalidArchive(
                "bad central directory signature".into(),
            ));
        }
        let method = read_u16(bytes, pos + 10).unwrap_or(0);
        let crc32 = read_u32(bytes, pos + 16).unwrap_or(0);
        let comp_size = read_u32(bytes, pos + 20).unwrap_or(0) as usize;
        let uncomp_size = read_u32(bytes, pos + 24).unwrap_or(0) as usize;
        let name_len = usize::from(read_u16(bytes, pos + 28).unwrap_or(0));
        let extra_len = usize::from(read_u16(bytes, pos + 30).unwrap_or(0));
        let comment_len = usize::from(read_u16(bytes, pos + 32).unwrap_or(0));
        let lfh_off = read_u32(bytes, pos + 42).unwrap_or(0) as usize;
        let name_end = pos + 46 + name_len;
        let next_pos = name_end + extra_len + comment_len;
        if next_pos > cd_end {
            return Err(SafeZipError::InvalidArchive(
                "central directory entry overflows directory".into(),
            ));
        }
        let name = String::from_utf8_lossy(&bytes[pos + 46..name_end]).into_owned();
        out.push(ZipEntryMeta {
            name,
            original_size: uncomp_size,
            size: comp_size,
            method,
            crc32,
            local_header_offset: lfh_off,
        });
        pos = next_pos;
    }
    Ok(out)
}

/// Return all entry names in a ZIP archive without decompressing any entry.
pub fn zip_names(bytes: &[u8]) -> Result<Vec<String>, SafeZipError> {
    Ok(zip_entries(bytes)?.into_iter().map(|e| e.name).collect())
}

/// Unzip all entries matching `filter`, enforcing `max_mb`, `max_entry_mb`, and `MAX_RATIO`
/// before inflating any bytes.
pub fn safe_unzip_filtered<F>(
    bytes: &[u8],
    opts: SafeUnzipOpts,
    mut filter: F,
) -> Result<BTreeMap<String, Vec<u8>>, SafeZipError>
where
    F: FnMut(&ZipEntryMeta) -> bool,
{
    let max_total = opts.max_mb.max(1).saturating_mul(MB);
    let max_entry = opts.max_entry_mb.max(1).saturating_mul(MB);
    let entries = zip_entries(bytes)?;

    let mut selected = Vec::new();
    let mut total: usize = 0;
    let mut packed: usize = 0;
    let mut bad_entry = false;

    for e in entries {
        if !filter(&e) {
            continue;
        }
        total = total.saturating_add(e.original_size);
        packed = packed.saturating_add(e.size);
        if e.original_size > max_entry {
            bad_entry = true;
        }
        selected.push(e);
    }

    if bad_entry
        || total > max_total
        || (total > 32 * MB && total > packed.saturating_mul(MAX_RATIO))
    {
        return Err(SafeZipError::ZipBomb {
            total_mb: total / MB,
            max_mb: max_total / MB,
        });
    }

    let mut out = BTreeMap::new();
    for e in selected {
        let lfh = e.local_header_offset;
        if lfh + 30 > bytes.len() || read_u32(bytes, lfh) != Some(SIG_LFH) {
            return Err(SafeZipError::InvalidArchive(format!(
                "invalid local file header for {}",
                e.name
            )));
        }
        let lfh_name_len = usize::from(read_u16(bytes, lfh + 26).unwrap_or(0));
        let lfh_extra_len = usize::from(read_u16(bytes, lfh + 28).unwrap_or(0));
        let data_start = lfh
            .checked_add(30)
            .and_then(|v| v.checked_add(lfh_name_len))
            .and_then(|v| v.checked_add(lfh_extra_len))
            .ok_or_else(|| SafeZipError::InvalidArchive("local header offset overflow".into()))?;
        let data_end = data_start
            .checked_add(e.size)
            .ok_or_else(|| SafeZipError::InvalidArchive("compressed data overflow".into()))?;
        if data_end > bytes.len() {
            return Err(SafeZipError::InvalidArchive(format!(
                "truncated entry payload for {}",
                e.name
            )));
        }
        let payload = &bytes[data_start..data_end];
        let inflated = match e.method {
            0 => payload.to_vec(),
            8 => {
                let cap = e.original_size.min(max_entry).saturating_add(1);
                let mut dec = DeflateDecoder::new(payload).take(cap as u64);
                let mut buf = Vec::with_capacity(e.original_size.min(1024 * 1024));
                dec.read_to_end(&mut buf)
                    .map_err(|err| SafeZipError::DecompressFailed(err.to_string()))?;
                if buf.len() > max_entry {
                    return Err(SafeZipError::ZipBomb {
                        total_mb: buf.len() / MB,
                        max_mb: max_entry / MB,
                    });
                }
                buf
            }
            m => return Err(SafeZipError::UnsupportedMethod(m)),
        };
        out.insert(e.name, inflated);
    }
    Ok(out)
}

/// Unzip all entries with default or custom [`SafeUnzipOpts`].
pub fn safe_unzip(
    bytes: &[u8],
    opts: SafeUnzipOpts,
) -> Result<BTreeMap<String, Vec<u8>>, SafeZipError> {
    safe_unzip_filtered(bytes, opts, |_| true)
}

/// Build a deterministic standard PKZIP archive (fixed DOS mtime `2000-01-01 00:00:00`).
pub fn zip_write(entries: &[(&str, &[u8])], level: u32) -> Vec<u8> {
    // DOS date for 2000-01-01: ((2000 - 1980) << 9) | (1 << 5) | 1 = 0x2821
    const DOS_TIME: u16 = 0x0000;
    const DOS_DATE: u16 = 0x2821;

    let mut out = Vec::new();
    let mut cd = Vec::new();
    let count = entries.len().min(u16::MAX as usize);

    for &(name, data) in entries.iter().take(count) {
        let name_bytes = name.as_bytes();
        let crc = crc32fast::hash(data);
        let (method, comp): (u16, Vec<u8>) = if level == 0 {
            (0, data.to_vec())
        } else {
            let mut enc = DeflateEncoder::new(Vec::new(), Compression::new(level.min(9)));
            if enc.write_all(data).is_ok() {
                match enc.finish() {
                    Ok(c) => (8, c),
                    Err(_) => (0, data.to_vec()),
                }
            } else {
                (0, data.to_vec())
            }
        };

        let lfh_offset = out.len() as u32;
        out.extend_from_slice(&SIG_LFH.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed
        out.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 filename flag
        out.extend_from_slice(&method.to_le_bytes());
        out.extend_from_slice(&DOS_TIME.to_le_bytes());
        out.extend_from_slice(&DOS_DATE.to_le_bytes());
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&(comp.len() as u32).to_le_bytes());
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra len
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(&comp);

        cd.extend_from_slice(&SIG_CDH.to_le_bytes());
        cd.extend_from_slice(&20u16.to_le_bytes()); // version made by
        cd.extend_from_slice(&20u16.to_le_bytes()); // version needed
        cd.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 flag
        cd.extend_from_slice(&method.to_le_bytes());
        cd.extend_from_slice(&DOS_TIME.to_le_bytes());
        cd.extend_from_slice(&DOS_DATE.to_le_bytes());
        cd.extend_from_slice(&crc.to_le_bytes());
        cd.extend_from_slice(&(comp.len() as u32).to_le_bytes());
        cd.extend_from_slice(&(data.len() as u32).to_le_bytes());
        cd.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        cd.extend_from_slice(&0u16.to_le_bytes()); // extra len
        cd.extend_from_slice(&0u16.to_le_bytes()); // comment len
        cd.extend_from_slice(&0u16.to_le_bytes()); // disk number
        cd.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
        cd.extend_from_slice(&0u32.to_le_bytes()); // external attrs
        cd.extend_from_slice(&lfh_offset.to_le_bytes());
        cd.extend_from_slice(name_bytes);
    }

    let cd_offset = out.len() as u32;
    let cd_size = cd.len() as u32;
    out.extend_from_slice(&cd);

    out.extend_from_slice(&SIG_EOCD.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // disk
    out.extend_from_slice(&0u16.to_le_bytes()); // start disk
    out.extend_from_slice(&(count as u16).to_le_bytes());
    out.extend_from_slice(&(count as u16).to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // comment len
    out
}

/// Inflate a gzip stream with an upper bound on uncompressed bytes (zero-panic).
pub fn gunzip_limited(bytes: &[u8], max_bytes: usize) -> Result<Vec<u8>, SafeZipError> {
    if bytes.len() < 2 || bytes[0] != 31 || bytes[1] != 139 {
        return Ok(bytes.to_vec());
    }
    let mut dec = GzDecoder::new(bytes);
    let mut out = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
        let n = dec
            .read(&mut chunk)
            .map_err(|e| SafeZipError::DecompressFailed(e.to_string()))?;
        if n == 0 {
            break;
        }
        if out.len().saturating_add(n) > max_bytes {
            return Err(SafeZipError::ZipBomb {
                total_mb: (out.len().saturating_add(n)) / MB,
                max_mb: max_bytes / MB,
            });
        }
        out.extend_from_slice(&chunk[..n]);
    }
    Ok(out)
}

/// Compute SHA-256 digest of a byte slice (32 bytes).
pub fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(data);
    let d = h.finalize();
    let mut out = [0u8; 32];
    out.copy_from_slice(&d);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_stored_and_deflated() {
        let entries = vec![
            ("a.txt", b"hello world".as_slice()),
            ("sub/b.xml", b"<root><item>123</item></root>".as_slice()),
        ];
        for level in [0, 6] {
            let z = zip_write(&entries, level);
            let names = zip_names(&z).expect("names");
            assert_eq!(names, vec!["a.txt", "sub/b.xml"]);
            let unpacked = safe_unzip(&z, SafeUnzipOpts::default()).expect("unzip");
            assert_eq!(unpacked["a.txt"], b"hello world");
            assert_eq!(unpacked["sub/b.xml"], b"<root><item>123</item></root>");
        }
    }

    #[test]
    fn zip_bomb_guard_blocks_declared_oversize() {
        let mut z = zip_write(&[("big.bin", b"tiny")], 6);
        // Patch declared uncompressed size in central directory to 200 MB
        let eocd = find_eocd(&z).expect("eocd");
        let cd_off = read_u32(&z, eocd + 16).expect("cd_off") as usize;
        let fake_size: u32 = 200 * 1024 * 1024;
        z[cd_off + 24..cd_off + 28].copy_from_slice(&fake_size.to_le_bytes());
        let err = safe_unzip(&z, SafeUnzipOpts::default()).expect_err("must reject zip bomb");
        assert_eq!(err.code(), "zip_bomb");
    }

    #[test]
    fn malformed_zip_returns_err_never_panics() {
        for bad in [
            b"".as_slice(),
            b"PK\x03\x04",
            b"not a zip file at all 12345678901234567890",
            &[
                0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
                0, 0, 0, 0, 0, 0,
            ],
        ] {
            assert!(zip_names(bad).is_err());
            assert!(safe_unzip(bad, SafeUnzipOpts::default()).is_err());
        }
    }
}
