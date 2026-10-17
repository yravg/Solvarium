//! Tables 142 / 143 on synthetic files built here (no client data). The values are made up for the test.
//! Optional: `SPRJ_LOGIN_FILE=<path to a .sprj with users>` reads a real file and prints only counts.

use solvarium_sprj::{Login, NotSprj, Value, read_access};

const MAGIC: [u8; 4] = 0x2E53_9A16u32.to_le_bytes();
const TRAILER: [u8; 9] = [0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0A];

fn s(tag: u16, typ: u16, v: &str) -> Vec<u8> {
    let mut o = [
        tag.to_le_bytes(),
        typ.to_le_bytes(),
        (v.len() as u16).to_le_bytes(),
    ]
    .concat();
    o.extend_from_slice(v.as_bytes());
    o
}

fn i(tag: u16, v: i32) -> Vec<u8> {
    [
        &tag.to_le_bytes()[..],
        &3u16.to_le_bytes(),
        &v.to_le_bytes(),
    ]
    .concat()
}

/// record: `kind u16, slots * 12 u32`, the tags, then `tail` (marker + blob, or the rights body)
fn rec(kind: u16, slots: u32, tags: &[Vec<u8>], tail: &[u8]) -> Vec<u8> {
    let mut o = [&kind.to_le_bytes()[..], &(slots * 12).to_le_bytes()].concat();
    tags.iter().for_each(|t| o.extend_from_slice(t));
    o.extend_from_slice(tail);
    o
}

/// table header `60 00 0a <4N> 04 00 00`, then the records
fn table(n: u32, recs: &[Vec<u8>]) -> Vec<u8> {
    let mut o = vec![0x60, 0x00, 0x0A];
    o.extend_from_slice(&(n * 4).to_le_bytes());
    o.extend_from_slice(&[0x04, 0, 0]);
    recs.iter().for_each(|r| o.extend_from_slice(r));
    o
}

fn file(tables: &[Vec<u8>]) -> Vec<u8> {
    let mut o = MAGIC.to_vec();
    o.resize(80, 0);
    for t in tables {
        o.extend_from_slice(t);
        o.extend_from_slice(&[0, 0, 0x80, 0x10]);
        o.extend_from_slice(&TRAILER);
        o.extend_from_slice(&[0; 16]);
    }
    o
}

const USER_TAIL: [u8; 12] = [0, 0xC0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0];
const PW_A: &str = "pw-alpha";
const PW_B: &str = "pw-beta";
const HASH: &str = "123456789 -987654321";

fn users_table(n: u32) -> Vec<u8> {
    table(
        n,
        &[
            // plain password under tag 6, the hash under 0x40
            rec(
                143,
                5,
                &[
                    s(1, 5, "U1"),
                    s(2, 5, "First"),
                    i(0xAD, 7),
                    s(6, 0x105, PW_A),
                    s(0x40, 5, HASH),
                ],
                &USER_TAIL,
            ),
            // plain password under tag 0xA, a hidden tag 0 this reader does not name, an address
            rec(
                143,
                5,
                &[
                    s(1, 5, "U2"),
                    s(2, 5, "Second"),
                    s(0, 0x105, "zz"),
                    s(0xA, 0x105, PW_B),
                    s(0x60, 5, "C:/in"),
                ],
                &USER_TAIL,
            ),
            // only the hash
            rec(
                143,
                3,
                &[s(1, 5, "U3"), s(2, 5, "Third"), s(0x40, 5, HASH)],
                &USER_TAIL,
            ),
            // no password at all
            rec(143, 2, &[s(1, 5, "U4"), s(2, 5, "Fourth")], &USER_TAIL),
        ],
    )
}

/// a rights record like Spider's: 3 tags, a length field that announces more slots, then a rights body
fn rights_table(n: u32) -> Vec<u8> {
    let body: Vec<u8> = [
        0u8, 0, 2, 0, 0, 0, 0, 0x0B, 0, 0, 0, 0x0B, 0x5E, 0x01, 3, 0, 0, 0, 0, 0,
    ]
    .to_vec();
    table(
        n,
        &[
            rec(
                142,
                20,
                &[s(1, 5, "R1"), s(2, 5, "Everything"), i(0xAD, 1)],
                &body,
            ),
            rec(
                142,
                17,
                &[s(1, 5, "R2"), s(2, 5, "Read only"), i(0xAD, 2)],
                &body,
            ),
            rec(
                142,
                3,
                &[s(1, 5, "R3"), s(2, 5, "None"), i(0xAD, 3)],
                &[0, 0x40, 0x80, 0x10, 0, 0, 0, 0],
            ),
        ],
    )
}

#[test]
fn users_typed_and_passwords_checked() {
    let a = read_access(&file(&[users_table(4)])).expect("sprj");
    assert!(a.warnings.is_empty(), "{:?}", a.warnings);
    let codes: Vec<_> = a
        .users
        .iter()
        .map(|u| u.code.as_deref().unwrap_or(""))
        .collect();
    assert_eq!(codes, ["U1", "U2", "U3", "U4"]);
    let [u1, u2, u3, u4] = &a.users[..] else {
        panic!("4 users")
    };
    assert_eq!((u1.name.as_deref(), u1.uni_id), (Some("First"), Some(7)));
    assert_eq!(u1.password.as_ref().map(|p| p.expose()), Some(PW_A));
    assert_eq!(
        u2.password.as_ref().map(|p| p.expose()),
        Some(PW_B),
        "tag 0xA is the plain password too"
    );
    assert_eq!(u2.address_in.as_deref(), Some("C:/in"));
    assert!(
        matches!(&u2.other[..], [(0, Value::Hidden(_))]),
        "unknown hidden tag kept as a secret"
    );
    assert_eq!(u1.hash_pair(), Some((123_456_789, -987_654_321)));
    assert_eq!(u4.hash_pair(), None);

    assert_eq!(u1.check_password(PW_A), Login::Accepted);
    assert_eq!(u1.check_password(PW_B), Login::Refused);
    assert_eq!(u2.check_password(PW_B), Login::Accepted);
    assert_eq!(u3.check_password("anything"), Login::Unverifiable);
    assert_eq!(u4.check_password(""), Login::Accepted);
    assert_eq!(u4.check_password("x"), Login::Refused);
}

#[test]
fn secrets_never_printed() {
    let a = read_access(&file(&[users_table(4)])).expect("sprj");
    let debug = format!("{a:?}");
    let json = serde_json::to_string(&a).expect("json");
    for out in [&debug, &json] {
        for secret in [PW_A, PW_B, HASH, "zz"] {
            assert!(
                !out.contains(secret),
                "a secret leaked into Debug / serde output"
            );
        }
        assert!(out.contains("<redacted>"));
    }
}

#[test]
fn rights_records_found_by_header() {
    let a = read_access(&file(&[rights_table(3)])).expect("sprj");
    assert!(a.warnings.is_empty(), "{:?}", a.warnings);
    let got: Vec<_> = a
        .rights
        .iter()
        .map(|r| {
            (
                r.code.as_deref().unwrap_or(""),
                r.name.as_deref().unwrap_or(""),
                r.uni_id,
            )
        })
        .collect();
    assert_eq!(
        got,
        [
            ("R1", "Everything", Some(1)),
            ("R2", "Read only", Some(2)),
            ("R3", "None", Some(3))
        ]
    );
    assert_eq!(a.rights[0].rights_raw.len(), 20);
    assert!(a.rights.iter().all(|r| r.other.is_empty()));
}

#[test]
fn count_mismatch_is_a_warning() {
    let a = read_access(&file(&[rights_table(4), users_table(6)])).expect("sprj");
    assert_eq!((a.rights.len(), a.users.len()), (3, 4));
    assert_eq!(
        a.warnings,
        [
            "table kind 142: header announces 4 records, 3 read",
            "table kind 143: header announces 6 records, 4 read"
        ]
    );
}

#[test]
fn not_sprj_and_truncated_input() {
    assert_eq!(read_access(&[0; 100]).err(), Some(NotSprj));
    assert_eq!(read_access(&MAGIC).err(), Some(NotSprj));
    let f = file(&[rights_table(3), users_table(4)]);
    for n in 64..f.len() {
        let a = read_access(&f[..n]).expect("magic kept");
        assert!(a.users.len() <= 4 && a.rights.len() <= 3);
    }
    let mut empty = MAGIC.to_vec();
    empty.resize(64, 0);
    let a = read_access(&empty).expect("sprj");
    assert!(a.users.is_empty() && a.rights.is_empty() && a.warnings.is_empty());
}

#[test]
fn real_file_counts_only() {
    let Ok(path) = std::env::var("SPRJ_LOGIN_FILE") else {
        println!("SKIP real file: SPRJ_LOGIN_FILE not set");
        return;
    };
    let a = read_access(&std::fs::read(&path).expect("read SPRJ_LOGIN_FILE")).expect("sprj");
    let plain = a
        .users
        .iter()
        .filter(|u| u.password.as_ref().is_some_and(|p| !p.expose().is_empty()))
        .count();
    let pairs = a.users.iter().filter(|u| u.hash_pair().is_some()).count();
    println!(
        "users {}, with a plain password {plain}, hash pairs {pairs}, rights {}, warnings {}",
        a.users.len(),
        a.rights.len(),
        a.warnings.len()
    );
    for w in &a.warnings {
        println!("warning: {w}");
    }
    assert!(!a.users.is_empty(), "the file has users");
    let json = serde_json::to_string(&a).expect("json");
    for u in &a.users {
        if let Some(p) = u.password.as_ref().filter(|p| p.expose().len() > 2) {
            assert!(
                !json.contains(&format!("\"{}\"", p.expose())),
                "a password leaked into serde output"
            );
        }
    }
}
