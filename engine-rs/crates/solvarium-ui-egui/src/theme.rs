//! Colours of the React app (styles.css `:root`, TimelineView `TL_THEMES.airl`, ganttPanes `PALETTE_DEFAULT`) and a
//! dark variant on the app's ink chrome.

use eframe::egui::{
    Color32, Context, FontData, FontDefinitions, FontFamily, FontId, Stroke, Theme, Visuals,
};
use std::sync::Arc;

pub struct Pal {
    pub bg: Color32,
    pub head: Color32,
    pub group: Color32,
    pub ink: Color32,
    pub muted: Color32,
    pub line: Color32,
    pub soft: Color32,
    pub band: Color32,
    pub bar: Color32,
    pub crit: Color32,
    pub float: Color32,
    pub milestone: Color32,
    pub sel: Color32,
    pub accent: Color32,
}

const fn hex(v: u32) -> Color32 {
    Color32::from_rgb((v >> 16) as u8, (v >> 8) as u8, v as u8)
}

pub const LIGHT: Pal = Pal {
    bg: hex(0xFBF7EE),
    head: hex(0xF6F0E2),
    group: hex(0xEFE6D4),
    ink: hex(0x16261F),
    muted: hex(0x6A634B),
    line: hex(0xD8CDB8),
    soft: hex(0xEAE0CC),
    band: hex(0xEDE3D0),
    bar: hex(0x2F5347),
    crit: hex(0xD9482B),
    float: hex(0xC2B695),
    milestone: hex(0x16261F),
    sel: Color32::from_rgba_premultiplied(1, 16, 16, 36), // accent at 14 %
    accent: hex(0x0A7473),
};

pub const DARK: Pal = Pal {
    bg: hex(0x0E241F),
    head: hex(0x14332C),
    group: hex(0x1B3F37),
    ink: hex(0xE8DCC8),
    muted: hex(0x9DB4A8),
    line: hex(0x2C5247),
    soft: hex(0x1E3F37),
    band: hex(0x12302A),
    bar: hex(0x6FA58C),
    crit: hex(0xF07A5A),
    float: hex(0x4A6E62),
    milestone: hex(0xE8DCC8),
    sel: Color32::from_rgba_premultiplied(2, 32, 32, 50),
    accent: hex(0x0EA5A4),
};

pub fn pal(dark: bool) -> &'static Pal {
    if dark { &DARK } else { &LIGHT }
}

/// Map both egui themes onto the palettes, then pick one.
pub fn apply(ctx: &Context, dark: bool) {
    for (theme, p, mut v) in [
        (Theme::Light, &LIGHT, Visuals::light()),
        (Theme::Dark, &DARK, Visuals::dark()),
    ] {
        v.panel_fill = p.bg;
        v.window_fill = p.bg;
        v.faint_bg_color = p.head;
        v.extreme_bg_color = p.head;
        v.window_stroke = Stroke::new(1.0, p.line);
        v.selection.bg_fill = p.accent;
        v.selection.stroke = Stroke::new(
            1.0,
            if theme == Theme::Dark {
                p.bg
            } else {
                Color32::WHITE
            },
        );
        v.hyperlink_color = p.accent;
        v.widgets.noninteractive.fg_stroke = Stroke::new(1.0, p.ink);
        v.widgets.noninteractive.bg_stroke = Stroke::new(1.0, p.line);
        v.widgets.inactive.weak_bg_fill = p.head;
        v.widgets.inactive.bg_fill = p.head;
        v.widgets.inactive.bg_stroke = Stroke::new(1.0, p.line);
        v.widgets.inactive.fg_stroke = Stroke::new(1.0, p.ink);
        ctx.set_visuals_of(theme, v);
    }
    ctx.set_theme(if dark { Theme::Dark } else { Theme::Light });
}

/// Bold text: Segoe UI Semibold when the system has it, else egui's default face.
pub fn bold(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name("bold".into()))
}

/// Segoe UI / Consolas from the Windows font folder in front of egui's bundled faces (which have no bold and few
/// symbols); other systems keep the bundled faces. ponytail: no font files shipped, bundle IBM Plex if the look must match everywhere.
pub fn install_fonts(ctx: &Context) {
    let mut defs = FontDefinitions::default();
    let read = |f: &str| std::fs::read(format!("C:/Windows/Fonts/{f}")).ok();
    let mut bold = defs
        .families
        .get(&FontFamily::Proportional)
        .cloned()
        .unwrap_or_default();
    for (name, file, family) in [
        ("sans", "segoeui.ttf", FontFamily::Proportional),
        ("mono", "consola.ttf", FontFamily::Monospace),
    ] {
        if let Some(bytes) = read(file) {
            defs.font_data
                .insert(name.into(), Arc::new(FontData::from_owned(bytes)));
            defs.families
                .entry(family)
                .or_default()
                .insert(0, name.into());
        }
    }
    if let Some(bytes) = read("seguisb.ttf") {
        defs.font_data
            .insert("sans-bold".into(), Arc::new(FontData::from_owned(bytes)));
        bold.insert(0, "sans-bold".into());
    }
    defs.families.insert(FontFamily::Name("bold".into()), bold);
    ctx.set_fonts(defs);
}
