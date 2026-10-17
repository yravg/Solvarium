// RS-DESK.1: a window around the React build; no commands, no plugins yet.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(e) = tauri::Builder::default().run(tauri::generate_context!()) {
        eprintln!("solvarium-desktop: {e}");
        std::process::exit(1);
    }
}
