//! Daily usage of one resource against its capacity, on the Gantt's day axis (same table width, zoom and scroll).

use crate::gantt::View;
use crate::model::{Plan, Schedule};
use crate::theme::Pal;
use eframe::egui::{Align2, FontId, Rect, Sense, Stroke, Ui, pos2};

pub fn show(ui: &mut Ui, s: &Schedule, plan: Plan, p: &Pal, v: &View, res: usize) {
    let (rect, _) = ui.allocate_exact_size(ui.available_size(), Sense::hover());
    let Some(r) = s.resources.get(res) else {
        return;
    };
    let usage = s.usage(r, plan);
    let painter = ui.painter_at(rect);
    painter.rect_filled(rect, 0.0, p.bg);
    let left = rect.left() + v.table_w + 4.0;
    let plot = Rect::from_min_max(
        pos2(left, rect.top() + 8.0),
        pos2(rect.right() - 10.0, rect.bottom() - 6.0),
    );
    let peak = usage.iter().copied().fold(0.0_f32, f32::max);
    let top = peak.max(r.cap) * 1.15;
    let y = |u: f32| plot.bottom() - u / top * plot.height();

    // left legend in the table column
    let font = FontId::proportional(12.0);
    let mono = FontId::monospace(11.0);
    painter.text(
        pos2(rect.left() + 10.0, rect.top() + 16.0),
        Align2::LEFT_CENTER,
        &r.name,
        font,
        p.ink,
    );
    let over_days = usage.iter().filter(|&&u| u > r.cap).count();
    let lines = [
        format!("capacity {}", r.cap),
        format!("peak {peak}"),
        if over_days > 0 {
            format!("{over_days} days over")
        } else {
            "within capacity".into()
        },
    ];
    for (k, l) in lines.into_iter().enumerate() {
        let col = if k == 2 && over_days > 0 {
            p.crit
        } else {
            p.muted
        };
        painter.text(
            pos2(rect.left() + 10.0, rect.top() + 36.0 + k as f32 * 16.0),
            Align2::LEFT_CENTER,
            l,
            mono.clone(),
            col,
        );
    }
    painter.vline(left - 4.0, rect.y_range(), Stroke::new(1.0, p.line));

    let pp = ui.painter_at(plot.with_min_y(rect.top()));
    let d0 = (v.scroll_x / v.ppd).floor().max(0.0) as usize;
    let d1 = (((v.scroll_x + plot.width()) / v.ppd).ceil() as usize).min(usage.len());
    let gap = if v.ppd >= 4.0 { 1.0 } else { 0.0 };
    for (d, &u) in usage.iter().enumerate().take(d1).skip(d0) {
        if u <= 0.0 {
            continue;
        }
        let x0 = v.x(plot.left(), d as f32);
        let x1 = x0 + v.ppd - gap;
        let ok = u.min(r.cap);
        pp.rect_filled(
            Rect::from_min_max(pos2(x0, y(ok)), pos2(x1, plot.bottom())),
            0.0,
            p.bar.gamma_multiply(0.8),
        );
        if u > r.cap {
            pp.rect_filled(
                Rect::from_min_max(pos2(x0, y(u)), pos2(x1, y(r.cap))),
                0.0,
                p.crit,
            );
        }
    }
    pp.hline(plot.x_range(), plot.bottom(), Stroke::new(1.0, p.line));
    let cy = y(r.cap);
    pp.hline(plot.x_range(), cy, Stroke::new(1.5, p.accent));
    pp.text(
        pos2(plot.right() - 4.0, cy - 2.0),
        Align2::RIGHT_BOTTOM,
        format!("cap {}", r.cap),
        FontId::monospace(10.0),
        p.accent,
    );
}
