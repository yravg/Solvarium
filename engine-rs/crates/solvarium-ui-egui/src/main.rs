fn main() -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_inner_size([1360.0, 820.0])
            .with_title("Solvarium · egui prototype"),
        ..Default::default()
    };
    eframe::run_native(
        "solvarium-egui",
        options,
        Box::new(|cc| Ok(Box::new(solvarium_ui_egui::App::new(cc)))),
    )
}
