//! `zipSync(files)` of fflate (the data export of `server/account.mjs`): the same layout (local headers in order, the central
//! directory, the end record; version 20, deflate, the UTF-8 flag on a non-ASCII name, no extra fields or comments). The
//! deflate bytes are flate2's at level 6, not fflate's, so the archive is equal entry by entry, not byte by byte; the entry
//! time is the UTC time of the export (fflate writes local time).

use flate2::{Compression, Crc, write::DeflateEncoder};
use std::io::Write;

fn dos_time(iso: &str) -> u32 {
    let n = |a: usize, b: usize| {
        iso.get(a..b)
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0)
    };
    let y = n(0, 4).saturating_sub(1980);
    (y << 25)
        | (n(5, 7) << 21)
        | (n(8, 10) << 16)
        | (n(11, 13) << 11)
        | (n(14, 16) << 5)
        | (n(17, 19) >> 1)
}

/// The archive of `files` (name, bytes) in that order; `iso` is the entry time (`new Date().toISOString()`).
pub fn zip(files: &[(String, Vec<u8>)], iso: &str) -> std::io::Result<Vec<u8>> {
    let time = dos_time(iso);
    let mut out: Vec<u8> = Vec::new();
    let mut central: Vec<u8> = Vec::new();
    for (name, data) in files {
        let mut z = DeflateEncoder::new(Vec::new(), Compression::new(6));
        z.write_all(data)?;
        let packed = z.finish()?;
        let mut crc = Crc::new();
        crc.update(data);
        let utf8: u16 = if name.is_ascii() { 0 } else { 0x0800 };
        let size = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        let offset = size(out.len());
        let head = |b: &mut Vec<u8>, central: bool| {
            b.extend_from_slice(
                &(if central { 0x0201_4b50u32 } else { 0x0403_4b50 }).to_le_bytes(),
            );
            if central {
                b.extend_from_slice(&20u16.to_le_bytes());
            }
            b.extend_from_slice(&20u16.to_le_bytes());
            b.extend_from_slice(&utf8.to_le_bytes());
            b.extend_from_slice(&8u16.to_le_bytes());
            b.extend_from_slice(&time.to_le_bytes());
            b.extend_from_slice(&crc.sum().to_le_bytes());
            b.extend_from_slice(&size(packed.len()).to_le_bytes());
            b.extend_from_slice(&size(data.len()).to_le_bytes());
            b.extend_from_slice(&u16::try_from(name.len()).unwrap_or(u16::MAX).to_le_bytes());
            b.extend_from_slice(&0u16.to_le_bytes());
            if central {
                b.extend_from_slice(&[0; 8]); // comment length, disk, internal and external attributes
                b.extend_from_slice(&[0; 2]);
                b.extend_from_slice(&offset.to_le_bytes());
            }
            b.extend_from_slice(name.as_bytes());
        };
        head(&mut out, false);
        out.extend_from_slice(&packed);
        head(&mut central, true);
    }
    let (cd_at, cd_len) = (out.len(), central.len());
    out.extend_from_slice(&central);
    let count = u16::try_from(files.len()).unwrap_or(u16::MAX).to_le_bytes();
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(&count);
    out.extend_from_slice(&count);
    out.extend_from_slice(&u32::try_from(cd_len).unwrap_or(u32::MAX).to_le_bytes());
    out.extend_from_slice(&u32::try_from(cd_at).unwrap_or(u32::MAX).to_le_bytes());
    out.extend_from_slice(&[0; 2]);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::read::DeflateDecoder;
    use std::io::Read;

    #[test]
    fn entries_read_back() {
        let files = vec![
            ("a.txt".to_string(), b"hello hello hello".to_vec()),
            ("r/\u{e9}.json".to_string(), vec![]),
        ];
        let z = zip(&files, "2026-11-28T13:45:10.000Z").unwrap();
        let le16 = |i: usize| usize::from(u16::from_le_bytes([z[i], z[i + 1]]));
        let le32 = |i: usize| u32::from_le_bytes([z[i], z[i + 1], z[i + 2], z[i + 3]]) as usize;
        let end = z.len() - 22;
        assert_eq!(le32(end), 0x0605_4b50);
        assert_eq!(le16(end + 10), 2);
        let mut at = le32(end + 16);
        for (name, data) in &files {
            assert_eq!(le32(at), 0x0201_4b50);
            let (csize, nlen, local) = (le32(at + 20), le16(at + 28), le32(at + 42));
            assert_eq!(&z[at + 46..at + 46 + nlen], name.as_bytes());
            assert_eq!(le16(at + 8), if name.is_ascii() { 0 } else { 0x0800 });
            let start = local + 30 + le16(local + 26);
            let mut back = Vec::new();
            DeflateDecoder::new(&z[start..start + csize])
                .read_to_end(&mut back)
                .unwrap();
            assert_eq!(&back, data);
            let mut crc = Crc::new();
            crc.update(data);
            assert_eq!(le32(at + 16) as u32, crc.sum());
            at += 46 + nlen;
        }
        assert_eq!(
            dos_time("1980-01-01T00:00:02.000Z"),
            (1 << 21) | (1 << 16) | 1
        );
    }
}
