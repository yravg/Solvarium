//! The secrets of `server/auth.mjs` in Node's exact formats, so a database file works under both servers: `hashPassword`
//! (`<salt>:<hex>`: 16 random bytes as 32 hex characters, scrypt N=16384 r=8 p=1 into 32 bytes with the salt TEXT as the salt bytes,
//! as `scryptSync(pw, salt, 32)`), `checkPassword` (Node's lenient hex reading, constant-time compare), `hash` (SHA-256 hex of the
//! token text), `token` (32 random bytes, base64url without padding), `newCode` (6 digits, uniform), `randomUUID` (v4, lower case),
//! and the Google sign-in state (24 random bytes, base64url). Randomness: the OS generator (getrandom), as `node:crypto`.

use sha2::{Digest, Sha256};
use std::fmt::Write;

/// The OS random generator failed (`getrandom`).
#[derive(Debug, Clone)]
pub struct RandomError(pub String);

impl std::fmt::Display for RandomError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "random: {}", self.0)
    }
}

impl std::error::Error for RandomError {}

/// `randomBytes(n)`.
pub fn random_bytes(n: usize) -> Result<Vec<u8>, RandomError> {
    let mut b = vec![0u8; n];
    getrandom::fill(&mut b).map_err(|e| RandomError(e.to_string()))?;
    Ok(b)
}

/// Lower-case hex of bytes (`toString('hex')`).
pub fn hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        let _infallible = write!(s, "{b:02x}");
    }
    s
}

/// `Buffer.from(s, 'hex')`: pairs of hex digits up to the first pair that is not one (Node stops there, it does not fail).
pub fn from_hex_lenient(s: &str) -> Vec<u8> {
    s.as_bytes()
        .as_chunks::<2>()
        .0
        .iter()
        .map_while(|p| {
            std::str::from_utf8(p)
                .ok()
                .and_then(|t| u8::from_str_radix(t, 16).ok())
        })
        .collect()
}

/// `toString('base64url')`: RFC 4648 URL-safe alphabet, no padding.
pub fn base64url(bytes: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = c
            .iter()
            .enumerate()
            .fold(0u32, |acc, (i, &b)| acc | (u32::from(b) << (16 - 8 * i)));
        for i in 0..=c.len() {
            let idx = (n >> (18 - 6 * i)) & 63;
            out.push(char::from(A.get(idx as usize).copied().unwrap_or(b'A')));
        }
    }
    out
}

/// `hash(t)`: SHA-256 of the text, lower-case hex.
pub fn sha256_hex(text: &str) -> String {
    hex(&Sha256::digest(text.as_bytes()))
}

/// `token()`: 32 random bytes, base64url (43 characters).
pub fn token() -> Result<String, RandomError> {
    Ok(base64url(&random_bytes(32)?))
}

/// `randomInt(0, max)`: uniform in `0..max` by rejection sampling over 32-bit draws.
pub fn random_below(max: u32) -> Result<u32, RandomError> {
    let zone = u32::MAX - (u32::MAX % max.max(1));
    loop {
        let b = random_bytes(4)?;
        let v = b.iter().fold(0u32, |acc, &x| (acc << 8) | u32::from(x));
        if v < zone {
            return Ok(v % max.max(1));
        }
    }
}

/// `newCode()`: six digits, leading zeros kept.
pub fn new_code() -> Result<String, RandomError> {
    Ok(format!("{:06}", random_below(1_000_000)?))
}

/// `randomUUID()`: version 4, variant 10, lower case with hyphens.
pub fn uuid_v4() -> Result<String, RandomError> {
    let mut b = random_bytes(16)?;
    if let Some(x) = b.get_mut(6) {
        *x = (*x & 0x0f) | 0x40;
    }
    if let Some(x) = b.get_mut(8) {
        *x = (*x & 0x3f) | 0x80;
    }
    let h = hex(&b);
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &h[0..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..32]
    ))
}

/// `scryptSync(password, salt, 32)` with Node's defaults (N=16384, r=8, p=1).
fn scrypt32(password: &str, salt: &str) -> Vec<u8> {
    let mut out = vec![0u8; 32];
    if let Ok(params) = scrypt::Params::new(14, 8, 1, 32) {
        let _same_as_node = scrypt::scrypt(password.as_bytes(), salt.as_bytes(), &params, &mut out);
    }
    out
}

/// `hashPassword(pw)`: `<32 hex salt>:<64 hex scrypt>`.
pub fn hash_password(password: &str) -> Result<String, RandomError> {
    let salt = hex(&random_bytes(16)?);
    Ok(hash_password_with(password, &salt))
}

/// `hashPassword(pw, salt)` with a given salt text.
pub fn hash_password_with(password: &str, salt: &str) -> String {
    format!("{salt}:{}", hex(&scrypt32(password, salt)))
}

/// `checkPassword(pw, stored)`: the stored `<salt>:<hex>` (only the first two `:` parts count) matches the password.
pub fn check_password(password: &str, stored: &str) -> bool {
    let mut parts = stored.split(':');
    let (Some(salt), Some(h)) = (parts.next(), parts.next()) else {
        return false;
    };
    if salt.is_empty() || h.is_empty() {
        return false;
    }
    let a = from_hex_lenient(h);
    let b = scrypt32(password, salt);
    a.len() == b.len() && a.iter().zip(&b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_match_node() {
        // node -e "const c=require('crypto');console.log(c.createHash('sha256').update('abc').digest('hex'))"
        assert_eq!(
            sha256_hex("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(base64url(&[0xfb, 0xff]), "-_8");
        assert_eq!(base64url(b"hello"), "aGVsbG8");
        assert_eq!(base64url(&[0u8; 32]).len(), 43);
        assert_eq!(from_hex_lenient("0a0bzz0c"), vec![10, 11]);
        assert_eq!(from_hex_lenient("abc"), vec![0xab]);
        let u = uuid_v4().unwrap();
        assert_eq!((u.len(), &u[14..15]), (36, "4"));
        assert!(matches!(&u[19..20], "8" | "9" | "a" | "b"));
        assert_eq!(new_code().unwrap().len(), 6);
    }

    #[test]
    fn scrypt_equals_node() {
        // node -e "console.log(require('crypto').scryptSync('pw', 'salt', 32).toString('hex'))"
        let h = hash_password_with("pw", "salt");
        assert_eq!(
            h,
            "salt:c0b515908e61334cae6d6003c00be60e2e675878c9ac8ba282e1d70c335d3012"
        );
        assert!(check_password("pw", &h));
        assert!(!check_password("pW", &h));
        assert!(!check_password("pw", "salt"));
        assert!(!check_password("pw", ":abc"));
    }
}
