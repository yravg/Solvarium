//! Access restriction of a `.sprj`: table kind 142 (access rights) and kind 143 (users).
//!
//! Spider asks for a login before it opens a file with users. Evidence (owner's files, 354 with a users table):
//! - a user's plain password sits in a hidden string (type 0x105) under tag 6 or, in other files, tag 0xA (the
//!   same text as tag 6 for the same stored hash in 89 of 89 records); `Password` (tag 0x40) is a hash pair, two
//!   decimal `i32` separated by a space. The pair depends on the password only (3 passwords -> 3 pairs, the
//!   login is no salt); MD5 / SHA-1 / SHA-256 / MD4 / RIPEMD-160 (word pairs and folds, raw / NUL / length-prefixed /
//!   padded input, ANSI / UTF-16, case, login or project code as salt), CRC32 / CRC32C / CRC64, FNV, djb2,
//!   sdbm, ELF, Murmur3 and others do not produce it, so the pair stays opaque: a user with only the hash
//!   cannot be checked ([`Login::Unverifiable`]).
//! - an access-rights record is three tags (Code, Name, f_UniId) and a rights body this reader keeps as bytes;
//!   its length field is not `12 x tags`, so the record is found by its header and the Code tag that follows.
//!
//! A header count that differs from the records read is a warning in [`SprjAccess::warnings`], never an error.

use std::fmt;

use serde::{Serialize, Serializer};

use crate::tags::{Value, read_tag, u16_at, u32_at};

pub const SPRJ_MAGIC: u32 = 0x2E53_9A16;
const KIND_RIGHTS: u16 = 142;
const KIND_USERS: u16 = 143;
/// the tags of one record, in file order
type Tags = Vec<(u16, Value)>;
/// preamble of the dictionary that follows a table (`TRAILER` in sprj.js)
const TRAILER: [u8; 9] = [0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0A];

/// A password or password hash. No `Display`; `Debug` and serde print `<redacted>`; [`Secret::expose`] is the only
/// way to the text. Never log it, never write it into a fixture, a snapshot or test output.
#[derive(Clone)]
pub struct Secret(pub(crate) String);

impl Secret {
    /// The text itself: an explicit opt-in, for the login check only.
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(<redacted>)")
    }
}

impl Serialize for Secret {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str("<redacted>")
    }
}

/// Not a Spider Project file (magic or size).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NotSprj;

impl fmt::Display for NotSprj {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("not a Spider Project .sprj file")
    }
}

impl std::error::Error for NotSprj {}

/// One access-rights record (table 142). Field names = Spider's dictionary codes.
#[derive(Debug, Clone, Default, Serialize)]
pub struct AccessRight {
    pub code: Option<String>,
    pub name: Option<String>,
    pub folder: Option<String>,
    pub notes: Option<String>,
    pub content_names: Option<String>,
    pub content_codes: Option<String>,
    pub row_color: Option<i32>,
    pub font_color: Option<i32>,
    pub uni_id: Option<i32>,
    /// tags this reader does not name
    pub other: Vec<(u16, Value)>,
    /// the rights body after the tags, not decoded
    #[serde(skip)]
    pub rights_raw: Vec<u8>,
}

/// One user (table 143). `code` is the login.
#[derive(Debug, Clone, Default, Serialize)]
pub struct User {
    pub code: Option<String>,
    pub name: Option<String>,
    pub right_code: Option<String>,
    pub right_name: Option<String>,
    pub folder: Option<String>,
    pub notes: Option<String>,
    pub address_in: Option<String>,
    pub address_out: Option<String>,
    pub mail_address: Option<String>,
    /// plain password (hidden tag 6, else hidden tag 0xA)
    pub password: Option<Secret>,
    /// `Password` field (tag 0x40): the opaque hash pair, see [`User::hash_pair`]
    pub password_hash: Option<Secret>,
    pub notify: Option<String>,
    pub note_delay: Option<f64>,
    pub send_whole: Option<String>,
    pub remote_connect: Option<String>,
    pub remote_folder: Option<String>,
    pub open_portfolio: Option<String>,
    pub last_fact_ver: Option<i32>,
    pub row_color: Option<i32>,
    pub font_color: Option<i32>,
    pub uni_id: Option<i32>,
    pub other: Vec<(u16, Value)>,
}

/// Result of [`User::check_password`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Login {
    Accepted,
    Refused,
    /// only the hash is stored and its function is not known
    Unverifiable,
}

impl User {
    /// The stored hash as its two numbers (None: no hash, or not two `i32`).
    pub fn hash_pair(&self) -> Option<(i32, i32)> {
        let mut it = self
            .password_hash
            .as_ref()?
            .0
            .split_whitespace()
            .map(str::parse::<i32>);
        match (it.next(), it.next(), it.next()) {
            (Some(Ok(a)), Some(Ok(b)), None) => Some((a, b)),
            _ => None,
        }
    }

    /// Spider's login check (`checkSprjLogin` in sprj.js): the plain password if stored, else unverifiable when a
    /// hash is stored, else only the empty password.
    pub fn check_password(&self, typed: &str) -> Login {
        let plain = self
            .password
            .as_ref()
            .map(|s| s.0.trim())
            .filter(|s| !s.is_empty());
        match (plain, &self.password_hash) {
            (Some(p), _) => {
                if p == typed {
                    Login::Accepted
                } else {
                    Login::Refused
                }
            }
            (None, Some(h)) if !h.0.trim().is_empty() => Login::Unverifiable,
            _ => {
                if typed.is_empty() {
                    Login::Accepted
                } else {
                    Login::Refused
                }
            }
        }
    }
}

/// Access rights and users of one file; empty when the file has no such tables.
#[derive(Debug, Clone, Default, Serialize)]
pub struct SprjAccess {
    pub rights: Vec<AccessRight>,
    pub users: Vec<User>,
    pub warnings: Vec<String>,
}

/// Tables 142 and 143 of a `.sprj`.
pub fn read_access(b: &[u8]) -> Result<SprjAccess, NotSprj> {
    if b.len() < 64 || u32_at(b, 0) != Some(SPRJ_MAGIC) {
        return Err(NotSprj);
    }
    let mut out = SprjAccess::default();
    for t in find_tables(b) {
        let recs = records(b, &t);
        if recs.len() != t.n {
            out.warnings.push(format!(
                "table kind {}: header announces {} records, {} read",
                t.kind,
                t.n,
                recs.len()
            ));
        }
        for (tags, body) in recs {
            if t.kind == KIND_USERS {
                out.users.push(user(tags));
            } else {
                out.rights.push(right(tags, body.to_vec()));
            }
        }
    }
    Ok(out)
}

struct Table {
    kind: u16,
    n: usize,
    start: usize,
}

/// header `k 00 0a|2a <4N> 04 xx xx`, then `kind u16, len u32` of the first record (`findTables` in sprj.js)
fn header_at(b: &[u8], i: usize) -> Option<u32> {
    let h = b.get(i..i + 10)?;
    ((0x60..=0xB0).contains(&h[0]) && h[1] == 0 && (h[2] == 0x0A || h[2] == 0x2A) && h[7] == 0x04)
        .then(|| u32_at(b, i + 3))
        .flatten()
}

fn find_tables(b: &[u8]) -> Vec<Table> {
    let mut out = Vec::new();
    let mut i = 0;
    while i + 10 <= b.len() {
        let Some(n4) = header_at(b, i) else {
            i += 1;
            continue;
        };
        let p = i + 10;
        i = p; // like a global regex: the next match starts after this one
        if n4 == 0 || n4 % 4 != 0 || n4 > 80_000 || header_at(b, p).is_some() {
            continue; // a wrapper header: the real one follows
        }
        let (Some(kind), Some(ln)) = (u16_at(b, p), u32_at(b, p + 2)) else {
            continue;
        };
        if (kind == KIND_RIGHTS || kind == KIND_USERS) && ln != 0 && ln % 12 == 0 && ln <= 0x4000 {
            out.push(Table {
                kind,
                n: (n4 / 4) as usize,
                start: p,
            });
        }
    }
    out
}

/// a record header: `kind u16, len u32` (len a multiple of 12 below 0x4000), first tag = Code (tag 1, string)
fn record_at(b: &[u8], r: usize, kind: u16) -> bool {
    u16_at(b, r) == Some(kind)
        && u32_at(b, r + 2).is_some_and(|l| l != 0 && l % 12 == 0 && l < 0x4000)
        && b.get(r + 6..r + 10) == Some(&[1, 0, 5, 0])
}

/// The records of one table: up to `len / 12` leading tags, then the body up to the next record header (the last
/// one up to the next dictionary).
fn records<'a>(b: &'a [u8], t: &Table) -> Vec<(Tags, &'a [u8])> {
    let limit = b[t.start..]
        .windows(TRAILER.len())
        .position(|w| w == TRAILER)
        .map_or(b.len(), |i| (t.start + i).saturating_sub(4).max(t.start));
    let mut out = Vec::new();
    let mut p = t.start;
    while record_at(b, p, t.kind) {
        let slots = u32_at(b, p + 2).map_or(0, |l| l / 12);
        let (mut tags, mut q) = (Vec::new(), p + 6);
        while tags.len() < slots as usize {
            let Some((tag, v, next)) = read_tag(b, q, limit) else {
                break;
            };
            tags.push((tag, v));
            q = next;
        }
        let next = (q..limit.saturating_sub(10)).find(|&r| record_at(b, r, t.kind));
        out.push((tags, b.get(q..next.unwrap_or(limit)).unwrap_or_default()));
        match next {
            Some(r) => p = r,
            None => break,
        }
    }
    out
}

/// remove and return the first `tag` whose value `f` accepts
fn take<T>(t: &mut Tags, tag: u16, f: fn(&Value) -> Option<T>) -> Option<T> {
    let (i, x) = t.iter().enumerate().find_map(|(i, (g, v))| {
        if *g == tag {
            f(v).map(|x| (i, x))
        } else {
            None
        }
    })?;
    t.remove(i);
    Some(x)
}

fn text(v: &Value) -> Option<String> {
    if let Value::Str(s) = v {
        Some(s.clone())
    } else {
        None
    }
}

fn secret(v: &Value) -> Option<Secret> {
    match v {
        Value::Str(s) => Some(Secret(s.clone())),
        Value::Hidden(s) => Some(s.clone()),
        _ => None,
    }
}

fn int(v: &Value) -> Option<i32> {
    if let Value::Int(x) = v {
        Some(*x)
    } else {
        None
    }
}

fn num(v: &Value) -> Option<f64> {
    if let Value::Num(x) = v {
        Some(*x)
    } else {
        None
    }
}

fn right(mut t: Tags, rights_raw: Vec<u8>) -> AccessRight {
    AccessRight {
        code: take(&mut t, 0x1, text),
        name: take(&mut t, 0x2, text),
        folder: take(&mut t, 0x62, text),
        notes: take(&mut t, 0x32, text),
        content_names: take(&mut t, 0xA1, text),
        content_codes: take(&mut t, 0xA0, text),
        row_color: take(&mut t, 0x80, int),
        font_color: take(&mut t, 0x63, int),
        uni_id: take(&mut t, 0xAD, int),
        other: t,
        rights_raw,
    }
}

fn user(mut t: Tags) -> User {
    let plain6 = take(&mut t, 0x6, secret);
    let plain_a = take(&mut t, 0xA, secret);
    User {
        code: take(&mut t, 0x1, text),
        name: take(&mut t, 0x2, text),
        right_code: take(&mut t, 0x1F0, text),
        right_name: take(&mut t, 0x1F1, text),
        folder: take(&mut t, 0x62, text),
        notes: take(&mut t, 0x32, text),
        address_in: take(&mut t, 0x60, text),
        address_out: take(&mut t, 0x16F, text),
        mail_address: take(&mut t, 0x3E, text),
        password: plain6.filter(|s| !s.0.is_empty()).or(plain_a),
        password_hash: take(&mut t, 0x40, secret),
        notify: take(&mut t, 0x127, text),
        note_delay: take(&mut t, 0x193, num),
        send_whole: take(&mut t, 0x1CF, text),
        remote_connect: take(&mut t, 0x225, text),
        remote_folder: take(&mut t, 0x226, text),
        open_portfolio: take(&mut t, 0x1AD, text),
        last_fact_ver: take(&mut t, 0xDE, int),
        row_color: take(&mut t, 0x80, int),
        font_color: take(&mut t, 0x63, int),
        uni_id: take(&mut t, 0xAD, int),
        other: t,
    }
}
