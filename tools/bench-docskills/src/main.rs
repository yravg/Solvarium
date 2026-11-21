// Speed test for docs/requirements/agent-doc-skills.prd.md: Rust paths that could replace LibreOffice in the
// document skills. Synthetic files only (tools/bench-docskills/gen.py), never client data.
//   bench-docskills grid  <in.xlsx> <out.xlsx>   gridcraft-calc: read, recalc all, write with cached values
//   bench-docskills iron  <in.xlsx> <out.xlsx>   IronCalc: load, evaluate, save
//   bench-docskills pdf   <in.docx|xlsx|pptx> <out.pdf>   office2pdf render
// Prints one JSON line: stage times in ms, check cells, error-cell count.
use std::time::Instant;

use gridcraft_core::Value as Cv;

const CHECKS: [&str; 3] = ["D5001", "I2", "I3"];

fn ms(t: Instant) -> f64 {
    (t.elapsed().as_secs_f64() * 1e5).round() / 100.0
}

fn grid(input: &str, output: &str) -> String {
    let t = Instant::now();
    let bytes = std::fs::read(input).expect("read");
    let (mut wb, _) = gridcraft_xlsx::read_xlsx(&bytes).expect("parse");
    let read = ms(t);
    let t = Instant::now();
    gridcraft_calc::Calc::new().recalc_all(&mut wb);
    let calc = ms(t);
    let mut errors = 0;
    let mut checks = Vec::new();
    let sh = &wb.sheets[0];
    for (at, _) in sh.cells.iter() {
        let v = sh.value(at);
        if matches!(v, Cv::Error(_)) {
            errors += 1;
        }
        let a1 = at.to_string();
        if CHECKS.contains(&a1.as_str()) {
            checks.push(format!("\"{a1}\":\"{v:?}\""));
        }
    }
    let t = Instant::now();
    std::fs::write(output, gridcraft_xlsx::write_xlsx(&wb).expect("write")).expect("save");
    let write = ms(t);
    checks.sort();
    format!(
        "{{\"tool\":\"gridcraft\",\"read_ms\":{read},\"calc_ms\":{calc},\"write_ms\":{write},\"errors\":{errors},{}}}",
        checks.join(",")
    )
}

fn iron(input: &str, output: &str) -> String {
    let t = Instant::now();
    let mut model = ironcalc::import::load_from_xlsx(input, "en", "UTC", "en").expect("load");
    let read = ms(t);
    let t = Instant::now();
    model.evaluate();
    let calc = ms(t);
    let mut errors = 0;
    for row in 1..=5001 {
        for col in 1..=9 {
            if let Ok(s) = model.get_formatted_cell_value(0, row, col)
                && s.starts_with('#')
            {
                errors += 1;
            }
        }
    }
    let checks: Vec<String> = [(5001, 4, "D5001"), (2, 9, "I2"), (3, 9, "I3")]
        .iter()
        .map(|(r, c, a1)| {
            let v = model.get_formatted_cell_value(0, *r, *c).unwrap_or_default();
            format!("\"{a1}\":\"{v}\"")
        })
        .collect();
    let t = Instant::now();
    let _ = std::fs::remove_file(output);
    ironcalc::export::save_to_xlsx(&model, output).expect("save");
    let write = ms(t);
    format!(
        "{{\"tool\":\"ironcalc\",\"read_ms\":{read},\"calc_ms\":{calc},\"write_ms\":{write},\"errors\":{errors},{}}}",
        checks.join(",")
    )
}

fn pdf(input: &str, output: &str) -> String {
    let t = Instant::now();
    let r = office2pdf::convert(input).expect("convert");
    let total = ms(t);
    std::fs::write(output, &r.pdf).expect("save");
    format!(
        "{{\"tool\":\"office2pdf\",\"file\":\"{input}\",\"total_ms\":{total},\"bytes\":{},\"warnings\":{}}}",
        r.pdf.len(),
        r.warnings.len()
    )
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let line = match a.get(1).map(String::as_str) {
        Some("grid") => grid(&a[2], &a[3]),
        Some("iron") => iron(&a[2], &a[3]),
        Some("pdf") => pdf(&a[2], &a[3]),
        _ => "usage: bench-docskills grid|iron|pdf <in> <out>".into(),
    };
    println!("{line}");
}
