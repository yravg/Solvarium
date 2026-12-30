//! Pure-Rust PresentationML `.pptx` deck builder (port of `app/src/io/pptxWrite.ts`).
//!
//! Produces identical 16:9 PresentationML XML parts (`pptx_parts`) and deterministic
//! PKZIP `.pptx` bytes (`to_pptx`) with fixed DOS mtime `2000-01-01`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use solvarium_core::safe_zip::zip_write;

pub const PPTX_MIME: &str =
    "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const W: f64 = 12_192_000.0;
const H: f64 = 6_858_000.0;
const IN: f64 = 914_400.0;
const M: f64 = IN / 2.0;
const MAX_ROWS: usize = 14;
const NS: &str = "xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"";
const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const CT: &str = "application/vnd.openxmlformats-officedocument.";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PptxKpiItem {
    pub label: String,
    pub value: Value,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PptxImagePlaceholder {
    pub alt: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PptxSectionModel {
    #[serde(default)]
    pub heading: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub kpis: Vec<PptxKpiItem>,
    #[serde(default)]
    pub cols: Vec<String>,
    #[serde(default)]
    pub rows: Vec<Vec<Value>>,
    #[serde(default)]
    pub bullets: Vec<String>,
    #[serde(default)]
    pub image: Option<PptxImagePlaceholder>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PptxReportModel {
    pub title: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub sections: Vec<PptxSectionModel>,
}

fn txt_val(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                i.to_string()
            } else if let Some(u) = n.as_u64() {
                u.to_string()
            } else if let Some(f) = n.as_f64() {
                let r = (f * 1e6).round() / 1e6;
                if r.fract() == 0.0 && r.abs() < 1e15 {
                    (r as i64).to_string()
                } else {
                    format!("{r}")
                }
            } else {
                n.to_string()
            }
        }
        other => other.to_string(),
    }
}

fn xml_esc_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let cp = ch as u32;
        if cp <= 0x08 || cp == 0x0b || cp == 0x0c || (0x0e..=0x1f).contains(&cp) {
            continue;
        }
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

fn rels(list: &[(&str, &str, String)]) -> String {
    let mut s = String::from(HEAD);
    s.push_str(
        "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">",
    );
    for (id, typ, target) in list {
        s.push_str("<Relationship Id=\"");
        s.push_str(id);
        s.push_str("\" Type=\"");
        s.push_str(REL);
        s.push_str(typ);
        s.push_str("\" Target=\"");
        s.push_str(target);
        s.push_str("\"/>");
    }
    s.push_str("</Relationships>");
    s
}

fn run_xml(t: &str, sz: u32, bold: bool, color: &str) -> String {
    let b_attr = if bold { " b=\"1\"" } else { "" };
    format!(
        "<a:r><a:rPr lang=\"en-US\" sz=\"{sz}\"{b_attr} dirty=\"0\"><a:solidFill><a:srgbClr val=\"{color}\"/></a:solidFill></a:rPr><a:t>{}</a:t></a:r>",
        xml_esc_str(t)
    )
}

fn fill_xml(c: Option<&str>) -> String {
    match c {
        Some(hex) => format!("<a:solidFill><a:srgbClr val=\"{hex}\"/></a:solidFill>"),
        None => "<a:noFill/>".to_owned(),
    }
}

fn xfrm(ox: f64, oy: f64, cx: f64, cy: f64, tag: &str) -> String {
    format!(
        "<{tag}:xfrm><a:off x=\"{}\" y=\"{}\"/><a:ext cx=\"{}\" cy=\"{}\"/></{tag}:xfrm>",
        ox.round() as i64,
        oy.round() as i64,
        cx.round() as i64,
        cy.round() as i64
    )
}

#[allow(clippy::too_many_arguments)]
fn box_xml(
    id: usize,
    name: &str,
    ox: f64,
    oy: f64,
    cx: f64,
    cy: f64,
    paras: &[String],
    bg: Option<&str>,
    line: Option<&str>,
    dash: bool,
    anchor: &str,
    center: bool,
) -> String {
    let ln = match line {
        Some(l) => {
            let d = if dash {
                "<a:prstDash val=\"dash\"/>"
            } else {
                ""
            };
            format!(
                "<a:ln w=\"9525\"><a:solidFill><a:srgbClr val=\"{l}\"/></a:solidFill>{d}</a:ln>"
            )
        }
        None => String::new(),
    };
    let mut ps = String::new();
    for r in paras {
        ps.push_str("<a:p>");
        if center {
            ps.push_str("<a:pPr algn=\"ctr\"/>");
        }
        ps.push_str(r);
        ps.push_str("</a:p>");
    }
    format!(
        "<p:sp><p:nvSpPr><p:cNvPr id=\"{id}\" name=\"{}\"/><p:cNvSpPr txBox=\"1\"/><p:nvPr/></p:nvSpPr><p:spPr>{}<a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom>{}{ln}</p:spPr><p:txBody><a:bodyPr wrap=\"square\" lIns=\"91440\" tIns=\"45720\" rIns=\"91440\" bIns=\"45720\" anchor=\"{anchor}\"><a:normAutofit/></a:bodyPr><a:lstStyle/>{ps}</p:txBody></p:sp>",
        xml_esc_str(name),
        xfrm(ox, oy, cx, cy, "a"),
        fill_xml(bg)
    )
}

fn table_xml(id: usize, ox: f64, oy: f64, cx: f64, cols: &[String], rows: &[Vec<Value>]) -> String {
    let n = cols.len().max(1);
    let rh = 300_000i64;
    let sz = if n > 7 || rows.len() > 10 { 900 } else { 1100 };
    let lens: Vec<usize> = cols
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let mut m = 4usize.max(c.chars().count());
            for r in rows {
                if let Some(v) = r.get(i) {
                    m = m.max(txt_val(v).chars().count());
                }
            }
            m.min(40)
        })
        .collect();
    let sum: usize = lens.iter().sum::<usize>().max(1);
    let cws: Vec<i64> = lens
        .iter()
        .map(|&l| ((cx * l as f64) / sum as f64).floor() as i64)
        .collect();
    let total_w: i64 = cws.iter().sum();

    let cell = |v: &str, head: bool| -> String {
        format!(
            "<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>{}</a:p></a:txBody><a:tcPr marL=\"45720\" marR=\"45720\" marT=\"22860\" marB=\"22860\">{}</a:tcPr></a:tc>",
            run_xml(v, sz, head, if head { "FFFFFF" } else { "1F2A24" }),
            fill_xml(if head { Some("2F5347") } else { None })
        )
    };

    let mut grid = String::new();
    for w in &cws {
        grid.push_str(&format!("<a:gridCol w=\"{w}\"/>"));
    }
    let mut trs = String::new();
    trs.push_str(&format!("<a:tr h=\"{rh}\">"));
    for c in cols {
        trs.push_str(&cell(c, true));
    }
    trs.push_str("</a:tr>");
    for r in rows {
        trs.push_str(&format!("<a:tr h=\"{rh}\">"));
        for c_idx in 0..cols.len() {
            let t = r.get(c_idx).map(txt_val).unwrap_or_default();
            trs.push_str(&cell(&t, false));
        }
        trs.push_str("</a:tr>");
    }

    format!(
        "<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id=\"{id}\" name=\"Table {id}\"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp=\"1\"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>{}<a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/table\"><a:tbl><a:tblPr firstRow=\"1\" bandRow=\"1\"/><a:tblGrid>{grid}</a:tblGrid>{trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>",
        xfrm(
            ox,
            oy,
            total_w as f64,
            (rh * (rows.len() as i64 + 1)) as f64,
            "p"
        )
    )
}

fn slide_xml(shapes: &str) -> String {
    format!(
        "{HEAD}<p:sld {NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/><a:chOff x=\"0\" y=\"0\"/><a:chExt cx=\"0\" cy=\"0\"/></a:xfrm></p:grpSpPr>{shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"
    )
}

fn title_slide(m: &PptxReportModel) -> String {
    let mut shapes = box_xml(
        2,
        "Title",
        M,
        H * 0.32,
        W - 2.0 * M,
        IN * 1.2,
        &[run_xml(&m.title, 3600, true, "1F2A24")],
        None,
        None,
        false,
        "b",
        false,
    );
    if let Some(sub) = m.subtitle.as_deref()
        && !sub.is_empty()
    {
        shapes.push_str(&box_xml(
            3,
            "Subtitle",
            M,
            H * 0.32 + IN * 1.3,
            W - 2.0 * M,
            IN * 1.2,
            &[run_xml(sub, 1600, false, "4A5750")],
            None,
            None,
            false,
            "t",
            false,
        ));
    }
    slide_xml(&shapes)
}

fn section_slide(s: &PptxSectionModel) -> String {
    let mut id = 2usize;
    let mut y = M;
    let mut out = String::new();
    out.push_str(&box_xml(
        id,
        "Title",
        M,
        y,
        W - 2.0 * M,
        IN * 0.7,
        &[run_xml(
            s.heading.as_deref().unwrap_or(""),
            2800,
            true,
            "1F2A24",
        )],
        None,
        None,
        false,
        "b",
        false,
    ));
    id += 1;
    y += IN * 0.8;

    if let Some(note) = s.note.as_deref()
        && !note.is_empty()
    {
        out.push_str(&box_xml(
            id,
            "Note",
            M,
            y,
            W - 2.0 * M,
            IN * 0.4,
            &[run_xml(note, 1200, false, "4A5750")],
            None,
            None,
            false,
            "t",
            false,
        ));
        id += 1;
        y += IN * 0.45;
    }

    if !s.kpis.is_empty() {
        let gap = IN * 0.15;
        let k = s.kpis.len() as f64;
        let bw = (W - 2.0 * M - gap * (k - 1.0)) / k;
        for (i, kp) in s.kpis.iter().enumerate() {
            let val_s = txt_val(&kp.value);
            out.push_str(&box_xml(
                id,
                &format!("KPI {}", i + 1),
                M + (i as f64) * (bw + gap),
                y,
                bw,
                IN * 0.95,
                &[
                    run_xml(&kp.label, 1200, false, "4A5750"),
                    run_xml(&val_s, 2400, true, "1F2A24"),
                ],
                Some("F4EFE3"),
                Some("CFC6B2"),
                false,
                "t",
                false,
            ));
            id += 1;
        }
        y += IN * 1.1;
    }

    if !s.cols.is_empty() {
        let take_n = s.rows.len().min(MAX_ROWS);
        let rows = &s.rows[..take_n];
        let more = s.rows.len().saturating_sub(take_n);
        out.push_str(&table_xml(id, M, y, W - 2.0 * M, &s.cols, rows));
        id += 1;
        y += 300_000.0 * (take_n as f64 + 1.0) + IN * 0.1;
        if more > 0 {
            out.push_str(&box_xml(
                id,
                "More rows",
                M,
                H - IN * 0.45,
                W - 2.0 * M,
                IN * 0.35,
                &[run_xml(
                    &format!("+{more} more rows in the Word / PDF report"),
                    1100,
                    false,
                    "7A7360",
                )],
                None,
                None,
                false,
                "t",
                false,
            ));
            id += 1;
        }
    }

    if !s.bullets.is_empty() {
        let img_pad = if s.image.is_some() { IN * 1.2 } else { 0.0 };
        let cy = (IN * 0.5).max(H - M - y - img_pad);
        let paras: Vec<String> = s
            .bullets
            .iter()
            .map(|b| run_xml(&format!("•  {b}"), 1400, false, "1F2A24"))
            .collect();
        out.push_str(&box_xml(
            id,
            "Bullets",
            M,
            y,
            W - 2.0 * M,
            cy,
            &paras,
            None,
            None,
            false,
            "t",
            false,
        ));
        id += 1;
        y += IN * 0.5 * (s.bullets.len().min(6) as f64);
    }

    if let Some(img) = s.image.as_ref() {
        out.push_str(&box_xml(
            id,
            "Image placeholder",
            M,
            y.min(H - M - IN),
            W - 2.0 * M,
            IN,
            &[run_xml(&img.alt, 1400, false, "7A7360")],
            None,
            Some("A89F88"),
            true,
            "ctr",
            true,
        ));
    }

    slide_xml(&out)
}

fn theme_xml() -> String {
    let clr = |n: &str, v: &str| format!("<a:{n}><a:srgbClr val=\"{v}\"/></a:{n}>");
    let solid = "<a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill>";
    let ln = |w: u32| {
        format!("<a:ln w=\"{w}\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:ln>")
    };
    let font = "<a:latin typeface=\"Calibri\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/>";
    format!(
        "{HEAD}<a:theme xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" name=\"Solvarium\"><a:themeElements><a:clrScheme name=\"Solvarium\">{}{}{}{}{}{}{}{}{}{}{}{}</a:clrScheme><a:fontScheme name=\"Solvarium\"><a:majorFont>{font}</a:majorFont><a:minorFont>{font}</a:minorFont></a:fontScheme><a:fmtScheme name=\"Solvarium\"><a:fillStyleLst>{solid}{solid}{solid}</a:fillStyleLst><a:lnStyleLst>{}{}{}</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>{solid}{solid}{solid}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>",
        clr("dk1", "1F2A24"),
        clr("lt1", "FFFFFF"),
        clr("dk2", "2F5347"),
        clr("lt2", "F4EFE3"),
        clr("accent1", "2F5347"),
        clr("accent2", "D9482B"),
        clr("accent3", "C88A2D"),
        clr("accent4", "3E7CB1"),
        clr("accent5", "2F6B4F"),
        clr("accent6", "7D5BA6"),
        clr("hlink", "3E7CB1"),
        clr("folHlink", "7D5BA6"),
        ln(6350),
        ln(12700),
        ln(19050),
    )
}

/// Build all PresentationML XML package parts (`path -> xml`).
pub fn pptx_parts(m: &PptxReportModel) -> BTreeMap<String, String> {
    let mut slides = Vec::with_capacity(1 + m.sections.len());
    slides.push(title_slide(m));
    for s in &m.sections {
        slides.push(section_slide(s));
    }

    let mut parts = BTreeMap::new();
    let slide_overrides: String = (0..slides.len())
        .map(|i| {
            format!(
                "<Override PartName=\"/ppt/slides/slide{}.xml\" ContentType=\"{CT}presentationml.slide+xml\"/>",
                i + 1
            )
        })
        .collect();
    parts.insert(
        "[Content_Types].xml".to_owned(),
        format!(
            "{HEAD}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/ppt/presentation.xml\" ContentType=\"{CT}presentationml.presentation.main+xml\"/><Override PartName=\"/ppt/slideMasters/slideMaster1.xml\" ContentType=\"{CT}presentationml.slideMaster+xml\"/><Override PartName=\"/ppt/slideLayouts/slideLayout1.xml\" ContentType=\"{CT}presentationml.slideLayout+xml\"/><Override PartName=\"/ppt/theme/theme1.xml\" ContentType=\"{CT}theme+xml\"/><Override PartName=\"/ppt/presProps.xml\" ContentType=\"{CT}presentationml.presProps+xml\"/><Override PartName=\"/ppt/viewProps.xml\" ContentType=\"{CT}presentationml.viewProps+xml\"/><Override PartName=\"/ppt/tableStyles.xml\" ContentType=\"{CT}presentationml.tableStyles+xml\"/>{slide_overrides}</Types>"
        ),
    );
    parts.insert(
        "_rels/.rels".to_owned(),
        rels(&[("rId1", "officeDocument", "ppt/presentation.xml".to_owned())]),
    );
    let sld_ids: String = (0..slides.len())
        .map(|i| format!("<p:sldId id=\"{}\" r:id=\"rId{}\"/>", 256 + i, 10 + i))
        .collect();
    parts.insert(
        "ppt/presentation.xml".to_owned(),
        format!(
            "{HEAD}<p:presentation {NS} saveSubsetFonts=\"1\"><p:sldMasterIdLst><p:sldMasterId id=\"2147483648\" r:id=\"rId1\"/></p:sldMasterIdLst><p:sldIdLst>{sld_ids}</p:sldIdLst><p:sldSz cx=\"{}\" cy=\"{}\"/><p:notesSz cx=\"6858000\" cy=\"9144000\"/></p:presentation>",
            W as i64, H as i64
        ),
    );

    let mut pres_rels: Vec<(String, &'static str, String)> = vec![
        (
            "rId1".into(),
            "slideMaster",
            "slideMasters/slideMaster1.xml".into(),
        ),
        ("rId2".into(), "theme", "theme/theme1.xml".into()),
        ("rId3".into(), "presProps", "presProps.xml".into()),
        ("rId4".into(), "viewProps", "viewProps.xml".into()),
        ("rId5".into(), "tableStyles", "tableStyles.xml".into()),
    ];
    for i in 0..slides.len() {
        pres_rels.push((
            format!("rId{}", 10 + i),
            "slide",
            format!("slides/slide{}.xml", i + 1),
        ));
    }
    let pres_rels_refs: Vec<(&str, &str, String)> = pres_rels
        .iter()
        .map(|(a, b, c)| (a.as_str(), *b, c.clone()))
        .collect();
    parts.insert(
        "ppt/_rels/presentation.xml.rels".to_owned(),
        rels(&pres_rels_refs),
    );
    parts.insert(
        "ppt/presProps.xml".to_owned(),
        format!("{HEAD}<p:presentationPr {NS}/>"),
    );
    parts.insert(
        "ppt/viewProps.xml".to_owned(),
        format!("{HEAD}<p:viewPr {NS}/>"),
    );
    parts.insert(
        "ppt/tableStyles.xml".to_owned(),
        format!("{HEAD}<a:tblStyleLst xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" def=\"{{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}}\"/>"),
    );
    parts.insert(
        "ppt/slideMasters/slideMaster1.xml".to_owned(),
        format!(
            "{HEAD}<p:sldMaster {NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val=\"FFFFFF\"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1=\"lt1\" tx1=\"dk1\" bg2=\"lt2\" tx2=\"dk2\" accent1=\"accent1\" accent2=\"accent2\" accent3=\"accent3\" accent4=\"accent4\" accent5=\"accent5\" accent6=\"accent6\" hlink=\"hlink\" folHlink=\"folHlink\"/><p:sldLayoutIdLst><p:sldLayoutId id=\"2147483649\" r:id=\"rId1\"/></p:sldLayoutIdLst></p:sldMaster>"
        ),
    );
    parts.insert(
        "ppt/slideMasters/_rels/slideMaster1.xml.rels".to_owned(),
        rels(&[
            (
                "rId1",
                "slideLayout",
                "../slideLayouts/slideLayout1.xml".into(),
            ),
            ("rId2", "theme", "../theme/theme1.xml".into()),
        ]),
    );
    parts.insert(
        "ppt/slideLayouts/slideLayout1.xml".to_owned(),
        format!(
            "{HEAD}<p:sldLayout {NS} type=\"blank\" preserve=\"1\"><p:cSld name=\"Blank\"><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"
        ),
    );
    parts.insert(
        "ppt/slideLayouts/_rels/slideLayout1.xml.rels".to_owned(),
        rels(&[(
            "rId1",
            "slideMaster",
            "../slideMasters/slideMaster1.xml".into(),
        )]),
    );
    parts.insert("ppt/theme/theme1.xml".to_owned(), theme_xml());
    for (i, s) in slides.into_iter().enumerate() {
        parts.insert(format!("ppt/slides/slide{}.xml", i + 1), s);
        parts.insert(
            format!("ppt/slides/_rels/slide{}.xml.rels", i + 1),
            rels(&[(
                "rId1",
                "slideLayout",
                "../slideLayouts/slideLayout1.xml".into(),
            )]),
        );
    }
    parts
}

/// Serialize a [`PptxReportModel`] into deterministic `.pptx` ZIP bytes.
pub fn to_pptx(m: &PptxReportModel) -> Vec<u8> {
    let parts = pptx_parts(m);
    let entries: Vec<(&str, &[u8])> = parts
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_bytes()))
        .collect();
    zip_write(&entries, 6)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip};

    #[test]
    fn builds_valid_pptx_zip_deterministically() {
        let model = PptxReportModel {
            title: "Weekly Status".into(),
            subtitle: Some("Data Date 2027-01-04".into()),
            sections: vec![PptxSectionModel {
                heading: Some("DCMA 14".into()),
                note: Some("All checks".into()),
                kpis: vec![PptxKpiItem {
                    label: "Score".into(),
                    value: json!("92%"),
                }],
                cols: vec!["Check".into(), "Value".into()],
                rows: vec![vec![json!("Missing Logic"), json!(0)]],
                bullets: vec!["On track".into()],
                image: Some(PptxImagePlaceholder {
                    alt: "S-Curve".into(),
                }),
            }],
        };
        let b1 = to_pptx(&model);
        let b2 = to_pptx(&model);
        assert_eq!(b1, b2);
        let unzipped = safe_unzip(&b1, SafeUnzipOpts::default()).expect("unzip");
        assert!(unzipped.contains_key("ppt/slides/slide1.xml"));
        assert!(unzipped.contains_key("ppt/slides/slide2.xml"));
    }
}
