use serde::{Deserialize, Serialize};

const MAX_BYTES: usize = 5 * 1024 * 1024;
const MAX_DEPTH: usize = 40;

const CP1252_HIGH: [u16; 32] = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008D, 0x017D, 0x008F, 0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfNode {
    pub num: String,
    pub label: String,
    #[serde(rename = "labelRaw", skip_serializing_if = "Option::is_none")]
    pub label_raw: Option<String>,
    pub pairs: Vec<(String, Option<String>)>,
    #[serde(rename = "rawKeys", default, skip_serializing_if = "Vec::is_empty")]
    pub raw_keys: Vec<Option<String>>,
    #[serde(rename = "rawVals", default, skip_serializing_if = "Vec::is_empty")]
    pub raw_vals: Vec<Option<String>>,
    pub children: Vec<PlfNode>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum PlfDoc {
    #[serde(rename = "paren")]
    Paren {
        root: PlfNode,
        nul: bool,
        crlf: bool,
        encoding: String,
    },
    #[serde(rename = "xml")]
    Xml {
        text: String,
        nul: bool,
        crlf: bool,
        encoding: String,
    },
    #[serde(rename = "empty")]
    Empty {
        nul: bool,
        crlf: bool,
        encoding: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlfError {
    pub error: String,
    pub offset: usize,
}

impl std::fmt::Display for PlfError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} (offset {})", self.error, self.offset)
    }
}

impl std::error::Error for PlfError {}

fn fail(msg: impl Into<String>, offset: usize) -> PlfError {
    PlfError {
        error: msg.into(),
        offset,
    }
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn decode_plf_token(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 2 < bytes.len()
            && let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                let code = (h << 4) | l;
                out.push(char::from(code));
                i += 3;
                continue;
            }
        if let Some(ch) = s[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

fn encode_plf_token(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let c = ch as u32;
        if matches!(ch, '\\' | '|' | '(' | ')') || c < 32 {
            out.push_str(&format!("\\{c:02X}"));
        } else {
            out.push(ch);
        }
    }
    out
}

fn decode_bytes(buf: &[u8]) -> (String, String) {
    if let Ok(s) = std::str::from_utf8(buf) {
        return (s.to_string(), "utf-8".to_string());
    }
    let mut out = String::with_capacity(buf.len());
    for &b in buf {
        if (0x80..=0x9F).contains(&b) {
            let cp = u32::from(CP1252_HIGH[(b - 0x80) as usize]);
            out.push(char::from_u32(cp).unwrap_or('\u{FFFD}'));
        } else {
            out.push(char::from(b));
        }
    }
    (out, "cp1252".to_string())
}

fn encode_cp1252(s: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len());
    for ch in s.chars() {
        let c = ch as u32;
        if c < 0x80 || (0xA0..=0xFF).contains(&c) {
            out.push(c as u8);
        } else if let Some(idx) = CP1252_HIGH.iter().position(|&v| u32::from(v) == c) {
            out.push((0x80 + idx) as u8);
        } else {
            out.push(b'?');
        }
    }
    out
}

fn parse_paren(text: &str, base: usize, depth: usize) -> Result<PlfNode, PlfError> {
    if depth > MAX_DEPTH {
        return Err(fail("nesting too deep", base));
    }
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let n = chars.len();
    let mut idx = 0usize;

    let char_offset = |i: usize| -> usize { i };
    let byte_pos = |i: usize| -> usize {
        if i < n {
            chars[i].0
        } else {
            text.len()
        }
    };

    let expect = |idx: &mut usize, lit: &str| -> Result<(), PlfError> {
        let start_b = byte_pos(*idx);
        if !text[start_b..].starts_with(lit) {
            return Err(fail(
                format!("expected \"{lit}\" at {}", base + char_offset(*idx)),
                base + char_offset(*idx),
            ));
        }
        *idx += lit.chars().count();
        Ok(())
    };

    let group = |idx: &mut usize| -> Result<(&str, usize), PlfError> {
        let start_i = *idx;
        let mut depth_g: i32 = 0;
        while *idx < n {
            let c = chars[*idx].1;
            if c == '\\' {
                *idx = (*idx + 3).min(n);
                continue;
            }
            if c == '(' {
                depth_g += 1;
            } else if c == ')' {
                depth_g -= 1;
                if depth_g == 0 {
                    *idx += 1;
                    let inner_start_b = byte_pos(start_i + 1);
                    let inner_end_b = byte_pos(*idx - 1);
                    return Ok((&text[inner_start_b..inner_end_b], start_i + 1));
                }
            }
            *idx += 1;
        }
        Err(fail(
            format!("unbalanced group starting at {}", base + start_i),
            base + start_i,
        ))
    };

    expect(&mut idx, "(")?;
    let num_start = idx;
    while idx < n && chars[idx].1.is_ascii_digit() {
        idx += 1;
    }
    if idx == num_start {
        return Err(fail(
            format!("expected number at {}", base + idx),
            base + idx,
        ));
    }
    let num = text[byte_pos(num_start)..byte_pos(idx)].to_string();
    expect(&mut idx, "||")?;

    let label_start = idx;
    while idx < n {
        let c = chars[idx].1;
        if c == '\\' {
            idx = (idx + 3).min(n);
            continue;
        }
        if c == '(' {
            break;
        }
        if c == ')' {
            return Err(fail(
                format!("unexpected ) in label at {}", base + idx),
                base + idx,
            ));
        }
        idx += 1;
    }
    let label_raw_str = &text[byte_pos(label_start)..byte_pos(idx)];
    let (kv_inner, _) = group(&mut idx)?;
    let (ch_inner, ch_inner_at) = group(&mut idx)?;

    let mut pairs = Vec::new();
    let mut raw_keys = Vec::new();
    let mut raw_vals = Vec::new();
    if !kv_inner.is_empty() {
        let fields: Vec<&str> = kv_inner.split('|').collect();
        let mut i = 0;
        while i < fields.len() {
            let key_raw = fields[i];
            let has_val = i + 1 < fields.len();
            pairs.push((
                decode_plf_token(key_raw),
                if has_val {
                    Some(decode_plf_token(fields[i + 1]))
                } else {
                    None
                },
            ));
            raw_keys.push(Some(key_raw.to_string()));
            raw_vals.push(if has_val {
                Some(fields[i + 1].to_string())
            } else {
                None
            });
            i += 2;
        }
    }

    let mut children = Vec::new();
    let ch_chars: Vec<(usize, char)> = ch_inner.char_indices().collect();
    let ch_n = ch_chars.len();
    let ch_byte = |i: usize| -> usize {
        if i < ch_n {
            ch_chars[i].0
        } else {
            ch_inner.len()
        }
    };
    let mut p = 0usize;
    while p < ch_n {
        if ch_chars[p].1 != '(' {
            return Err(fail(
                format!("junk in children group at {}", base + ch_inner_at + p),
                base + ch_inner_at + p,
            ));
        }
        let mut depth_c: i32 = 0;
        let mut q = p;
        while q < ch_n {
            let c = ch_chars[q].1;
            if c == '\\' {
                q = (q + 3).min(ch_n);
                continue;
            }
            if c == '(' {
                depth_c += 1;
            } else if c == ')' {
                depth_c -= 1;
                if depth_c == 0 {
                    break;
                }
            }
            q += 1;
        }
        if q >= ch_n || ch_chars[q].1 != ')' {
            return Err(fail(
                format!("unbalanced child at {}", base + ch_inner_at + p),
                base + ch_inner_at + p,
            ));
        }
        let slice = &ch_inner[ch_byte(p)..ch_byte(q + 1)];
        children.push(parse_paren(slice, base + ch_inner_at + p, depth + 1)?);
        p = q + 1;
    }

    expect(&mut idx, ")")?;
    if idx != n {
        return Err(fail(
            format!("trailing text at {}", base + idx),
            base + idx,
        ));
    }

    Ok(PlfNode {
        num,
        label: decode_plf_token(label_raw_str),
        label_raw: Some(label_raw_str.to_string()),
        pairs,
        raw_keys,
        raw_vals,
        children,
    })
}

fn encode_tree(node: &PlfNode, out: &mut String) {
    out.push('(');
    out.push_str(&node.num);
    out.push_str("||");
    if let Some(raw) = &node.label_raw {
        out.push_str(raw);
    } else {
        out.push_str(&encode_plf_token(&node.label));
    }
    out.push('(');
    for (i, (k, v)) in node.pairs.iter().enumerate() {
        if i > 0 {
            out.push('|');
        }
        if let Some(Some(rk)) = node.raw_keys.get(i) {
            out.push_str(rk);
        } else {
            out.push_str(&encode_plf_token(k));
        }
        if let Some(val) = v {
            out.push('|');
            if let Some(Some(rv)) = node.raw_vals.get(i) {
                out.push_str(rv);
            } else {
                out.push_str(&encode_plf_token(val));
            }
        }
    }
    out.push_str(")(");
    for c in &node.children {
        encode_tree(c, out);
    }
    out.push_str("))");
}

pub fn parse_plf(input: &str) -> Result<PlfDoc, PlfError> {
    if input.len() > MAX_BYTES {
        return Err(fail("file exceeds 5 MB", 0));
    }
    let crlf = input.ends_with("\r\n");
    let mut body = if crlf {
        &input[..input.len() - 2]
    } else {
        input
    };
    let nul = body.ends_with('\0');
    if nul {
        body = &body[..body.len() - 1];
    }
    let encoding = "utf-8".to_string();
    if body.is_empty() {
        return Ok(PlfDoc::Empty {
            nul,
            crlf,
            encoding,
        });
    }
    if body.trim_start().starts_with('<') {
        return Ok(PlfDoc::Xml {
            text: body.to_string(),
            nul,
            crlf,
            encoding,
        });
    }
    let root = parse_paren(body, 0, 1)?;
    Ok(PlfDoc::Paren {
        root,
        nul,
        crlf,
        encoding,
    })
}

pub fn parse_plf_bytes(buf: &[u8]) -> Result<PlfDoc, PlfError> {
    if buf.len() > MAX_BYTES {
        return Err(fail("file exceeds 5 MB", 0));
    }
    let crlf = buf.len() >= 2 && buf[buf.len() - 2] == b'\r' && buf[buf.len() - 1] == b'\n';
    let mut body = if crlf { &buf[..buf.len() - 2] } else { buf };
    let nul = !body.is_empty() && body[body.len() - 1] == 0;
    if nul {
        body = &body[..body.len() - 1];
    }
    let (text, encoding) = decode_bytes(body);
    if text.is_empty() {
        return Ok(PlfDoc::Empty {
            nul,
            crlf,
            encoding,
        });
    }
    if text.trim_start().starts_with('<') {
        return Ok(PlfDoc::Xml {
            text,
            nul,
            crlf,
            encoding,
        });
    }
    let root = parse_paren(&text, 0, 1)?;
    Ok(PlfDoc::Paren {
        root,
        nul,
        crlf,
        encoding,
    })
}

pub fn write_plf(doc: &PlfDoc) -> String {
    let mut s = String::new();
    let (nul, crlf) = match doc {
        PlfDoc::Xml {
            text, nul, crlf, ..
        } => {
            s.push_str(text);
            (*nul, *crlf)
        }
        PlfDoc::Paren {
            root, nul, crlf, ..
        } => {
            encode_tree(root, &mut s);
            (*nul, *crlf)
        }
        PlfDoc::Empty { nul, crlf, .. } => (*nul, *crlf),
    };
    if nul {
        s.push('\0');
    }
    if crlf {
        s.push_str("\r\n");
    }
    s
}

pub fn write_plf_bytes(doc: &PlfDoc) -> Vec<u8> {
    let s = write_plf(doc);
    let encoding = match doc {
        PlfDoc::Paren { encoding, .. }
        | PlfDoc::Xml { encoding, .. }
        | PlfDoc::Empty { encoding, .. } => encoding.as_str(),
    };
    if encoding == "cp1252" {
        encode_cp1252(&s)
    } else {
        s.into_bytes()
    }
}

pub fn find_node<'a>(node: &'a PlfNode, path: &str) -> Option<&'a PlfNode> {
    let segs: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    let mut cur = node;
    let mut i = if !segs.is_empty() && segs[0] == cur.label {
        1
    } else {
        0
    };
    while i < segs.len() {
        cur = cur.children.iter().find(|c| c.label == segs[i])?;
        i += 1;
    }
    Some(cur)
}

pub fn get_pair<'a>(node: &'a PlfNode, key: &str) -> Option<Option<&'a str>> {
    node.pairs
        .iter()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.as_deref())
}

pub fn set_pair(node: &mut PlfNode, key: &str, value: Option<String>) {
    if let Some(idx) = node.pairs.iter().position(|(k, _)| k == key) {
        node.pairs[idx].1 = value;
        if node.raw_vals.len() <= idx {
            node.raw_vals.resize(idx + 1, None);
        }
        node.raw_vals[idx] = None;
    } else {
        node.pairs.push((key.to_string(), value));
        node.raw_keys.push(None);
        node.raw_vals.push(None);
    }
}
