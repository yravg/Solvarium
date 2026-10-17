//! kittest: a smoke test through AccessKit (no GPU) and, with `--ignored`, the review screenshots (wgpu).

use egui_kittest::Harness;
use egui_kittest::kittest::Queryable;
use solvarium_ui_egui::{App, Screen, gantt::Scale, model::Plan};

fn harness() -> Harness<'static, App> {
    Harness::builder()
        .with_size([1360.0, 820.0])
        .build_eframe(|cc| App::new(cc))
}

#[test]
fn click_row_and_toggle_theme() {
    let mut h = harness();
    h.run();
    h.get_by_label("A7 Piling — zone A").click();
    h.run();
    let a7 = h.state().schedules[0].index["A7"];
    assert_eq!(h.state().selected, Some(a7));
    assert_eq!(
        h.state().resource,
        2,
        "the histogram follows the row's first resource (piling rig)"
    );
    h.get_by_label("Dark theme").click();
    h.run();
    assert!(h.state().dark);
    h.get_by_label("Light theme").click();
    h.run();
    assert!(!h.state().dark);
    h.get_by_label("Groundworks & foundations").click();
    h.run();
    assert!(
        h.state()
            .view
            .collapsed
            .contains("Groundworks & foundations")
    );
}

#[test]
#[ignore = "renders with wgpu; run with --ignored to refresh screenshots/"]
fn screenshots() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("screenshots");
    std::fs::create_dir_all(&dir).expect("screenshots dir");
    let mut h = harness();
    type Shot = (&'static str, fn(&mut App));
    let shots: [Shot; 7] = [
        ("gantt-week-light", |a| a.selected = Some(6)),
        ("gantt-day-light", |a| {
            a.view.scale = Scale::Day;
            a.view.ppd = Scale::Day.default_ppd();
        }),
        ("gantt-month-dark", |a| {
            a.dark = true;
            a.view.scale = Scale::Month;
            a.view.ppd = Scale::Month.default_ppd();
        }),
        ("gantt-week-dark", |a| {
            a.view.scale = Scale::Week;
            a.view.ppd = Scale::Week.default_ppd();
        }),
        ("histogram-levelled-dark", |a| {
            a.plan = Plan::Levelled;
            a.resource = 1;
        }),
        ("dashboard-dark", |a| a.screen = Screen::Dashboard),
        ("dashboard-light", |a| {
            a.dark = false;
            a.plan = Plan::Cpm;
        }),
    ];
    for (name, setup) in shots {
        setup(h.state_mut());
        h.run();
        let img = h.render().expect("wgpu render");
        img.save(dir.join(format!("{name}.png")))
            .expect("write png");
    }
    // j30: the RCPSP benchmark without WBS
    let s = h.state_mut();
    s.current = 1;
    s.screen = Screen::Gantt;
    s.view.collapsed.clear();
    h.run();
    h.render()
        .expect("wgpu render")
        .save(dir.join("gantt-j30-light.png"))
        .expect("write png");
}
