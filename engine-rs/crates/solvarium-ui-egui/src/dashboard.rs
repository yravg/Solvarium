//! KPI cards and the float distribution (the React Dashboard tab's first row and float card).

use crate::model::{FLOAT_BANDS, Plan, Schedule, finish_day, float_histogram};
use crate::theme::Pal;
use eframe::egui::{
    self, Align2, Color32, CornerRadius, FontId, Frame, Margin, RichText, Sense, Stroke, Ui, pos2,
    vec2,
};

pub fn show(ui: &mut Ui, s: &Schedule, plan: Plan, p: &Pal) {
    let ms = s.makespan(plan);
    let crit = s.activities.iter().filter(|a| a.critical).count();
    let over = s.max_over(plan);
    let plan_name = if plan == Plan::Cpm {
        "CPM, resources unlimited"
    } else {
        "AIRL levelled"
    };
    ui.add_space(8.0);
    ui.label(
        RichText::new(&s.name)
            .font(crate::theme::bold(22.0))
            .color(p.ink),
    );
    ui.label(
        RichText::new(format!(
            "{} activities · {plan_name} · start {}",
            s.activities.len(),
            s.date(0)
        ))
        .monospace()
        .color(p.muted),
    );
    ui.add_space(12.0);
    let cards = [
        (
            "FINISH",
            s.date(finish_day(ms)),
            format!("day {ms} of the grid"),
            p.ink,
        ),
        (
            "DURATION",
            format!("{} wd", s.working_days(ms)),
            format!("{ms} calendar days"),
            p.ink,
        ),
        (
            "CRITICAL",
            format!("{crit} / {}", s.activities.len()),
            "total float 0 (CPM)".to_string(),
            p.crit,
        ),
        match over {
            Some((ri, x, d)) => (
                "MAX OVER-ALLOCATION",
                format!("+{x}"),
                format!("{} on {}", s.resources[ri].name, s.date(d)),
                p.crit,
            ),
            None => (
                "MAX OVER-ALLOCATION",
                "0".into(),
                "every resource within capacity".into(),
                p.ink,
            ),
        },
    ];
    ui.horizontal_wrapped(|ui| {
        for (k, val, sub, col) in cards {
            card(p).show(ui, |ui| {
                ui.set_width(210.0);
                ui.vertical(|ui| {
                    ui.label(RichText::new(k).monospace().size(11.0).color(p.muted));
                    ui.label(RichText::new(val).font(crate::theme::bold(26.0)).color(col));
                    ui.label(RichText::new(sub).monospace().size(11.0).color(p.muted));
                });
            });
        }
    });
    ui.add_space(12.0);
    card(p).show(ui, |ui| {
        ui.set_width(ui.available_width().min(860.0));
        ui.label(
            RichText::new("FLOAT DISTRIBUTION")
                .monospace()
                .size(11.0)
                .color(p.muted),
        );
        ui.label(
            RichText::new("Activities with duration, by CPM total float")
                .size(12.0)
                .color(p.muted),
        );
        float_chart(ui, s, p);
    });
}

fn card(p: &Pal) -> Frame {
    Frame::new()
        .fill(p.head)
        .stroke(Stroke::new(1.0, p.line))
        .corner_radius(CornerRadius::same(10))
        .inner_margin(Margin::symmetric(14, 10))
}

fn float_chart(ui: &mut Ui, s: &Schedule, p: &Pal) {
    let bins = float_histogram(s);
    let (rect, _) = ui.allocate_exact_size(vec2(ui.available_width(), 220.0), Sense::hover());
    let painter = ui.painter_at(rect);
    let max = bins.iter().copied().max().unwrap_or(1).max(1) as f32;
    let base = rect.bottom() - 28.0;
    let h = base - rect.top() - 22.0;
    let slot = rect.width() / bins.len() as f32;
    for (k, (&n, &(label, _, [r, g, b]))) in bins.iter().zip(FLOAT_BANDS.iter()).enumerate() {
        let x0 = rect.left() + k as f32 * slot + slot * 0.18;
        let x1 = x0 + slot * 0.64;
        let top = base - n as f32 / max * h;
        painter.rect_filled(
            egui::Rect::from_min_max(pos2(x0, top), pos2(x1, base)),
            CornerRadius::same(3),
            Color32::from_rgb(r, g, b),
        );
        let cx = (x0 + x1) / 2.0;
        painter.text(
            pos2(cx, top - 4.0),
            Align2::CENTER_BOTTOM,
            n.to_string(),
            FontId::proportional(13.0),
            p.ink,
        );
        painter.text(
            pos2(cx, base + 6.0),
            Align2::CENTER_TOP,
            label,
            FontId::monospace(11.0),
            p.muted,
        );
    }
    painter.hline(rect.x_range(), base, Stroke::new(1.0, p.line));
}
