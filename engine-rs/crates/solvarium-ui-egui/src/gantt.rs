//! Activity table + timeline, painted on one canvas with its own scroll state so both halves share the rows
//! (vertical) and the histogram below shares the day axis (horizontal). Only visible rows and days are drawn.

use crate::model::{MONTHS, Plan, Row, Schedule, finish_day};
use crate::theme::Pal;
use eframe::egui::{
    self, Align2, Color32, CornerRadius, CursorIcon, FontId, Pos2, Rect, Role, Sense, Shape,
    Stroke, StrokeKind, Ui, WidgetInfo, pos2, vec2,
};
use std::collections::BTreeSet;

pub const ROW_H: f32 = 24.0;
pub const HEAD_H: f32 = 44.0;
const BAR: f32 = 6.0; // bar half height
const SCROLL_W: f32 = 10.0;
/// Fixed table columns after the name: (title, width, right aligned).
const COLS: [(&str, f32); 4] = [
    ("DUR", 46.0),
    ("START", 78.0),
    ("FINISH", 78.0),
    ("FLOAT", 50.0),
];
const ID_W: f32 = 48.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Scale {
    Day,
    Week,
    Month,
}

impl Scale {
    pub fn default_ppd(self) -> f32 {
        match self {
            Scale::Day => 24.0,
            Scale::Week => 8.0,
            Scale::Month => 3.0,
        }
    }
}

pub struct View {
    pub table_w: f32,
    pub ppd: f32,
    pub scale: Scale,
    pub scroll_x: f32,
    pub scroll_y: f32,
    pub chart_w: f32,
    pub collapsed: BTreeSet<String>,
}

impl Default for View {
    fn default() -> Self {
        Self {
            table_w: 520.0,
            ppd: Scale::Week.default_ppd(),
            scale: Scale::Week,
            scroll_x: 0.0,
            scroll_y: 0.0,
            chart_w: 600.0,
            collapsed: BTreeSet::new(),
        }
    }
}

impl View {
    pub fn days(s: &Schedule) -> i32 {
        s.makespan_cpm.max(s.makespan_lev) + 14
    }

    pub fn zoom(&mut self, factor: f32, anchor_x: f32) {
        let day = (self.scroll_x + anchor_x) / self.ppd;
        self.ppd = (self.ppd * factor).clamp(0.6, 80.0);
        self.scroll_x = (day * self.ppd - anchor_x).max(0.0);
    }

    pub fn fit(&mut self, s: &Schedule) {
        self.ppd = (self.chart_w / Self::days(s) as f32).clamp(0.6, 80.0);
        self.scroll_x = 0.0;
    }

    /// Screen x of a day boundary in a chart whose left edge is `left`.
    pub fn x(&self, left: f32, day: f32) -> f32 {
        left + day * self.ppd - self.scroll_x
    }
}

pub fn show(
    ui: &mut Ui,
    s: &Schedule,
    plan: Plan,
    p: &Pal,
    v: &mut View,
    selected: &mut Option<usize>,
) {
    let rows = s.rows(&v.collapsed);
    let (rect, resp) = ui.allocate_exact_size(ui.available_size(), Sense::hover());
    let table = Rect::from_min_max(rect.min, pos2(rect.left() + v.table_w, rect.bottom()));
    let chart = Rect::from_min_max(
        pos2(table.right() + 4.0, rect.top()),
        pos2(rect.right() - SCROLL_W, rect.bottom() - SCROLL_W),
    );
    let body_h = chart.height() - HEAD_H;
    v.chart_w = chart.width();

    // wheel: vertical scroll, shift+wheel horizontal (egui maps it), ctrl+wheel zoom about the pointer
    if resp.hovered() {
        let (delta, zoom, pointer) =
            ui.input(|i| (i.smooth_scroll_delta, i.zoom_delta(), i.pointer.hover_pos()));
        if zoom != 1.0 {
            let ax = pointer.map_or(chart.width() / 2.0, |q| {
                (q.x - chart.left()).clamp(0.0, chart.width())
            });
            v.zoom(zoom, ax);
        } else {
            v.scroll_y -= delta.y;
            v.scroll_x -= delta.x;
        }
    }
    let content_w = View::days(s) as f32 * v.ppd;
    let content_h = rows.len() as f32 * ROW_H;
    v.scroll_x = v.scroll_x.clamp(0.0, (content_w - chart.width()).max(0.0));
    v.scroll_y = v.scroll_y.clamp(0.0, (content_h - body_h).max(0.0));

    let painter = ui.painter_at(rect);
    painter.rect_filled(rect, 0.0, p.bg);
    let body_top = rect.top() + HEAD_H;
    let first = (v.scroll_y / ROW_H) as usize;
    let last = (((v.scroll_y + body_h) / ROW_H).ceil() as usize).min(rows.len());
    let row_y = |k: usize| body_top + k as f32 * ROW_H - v.scroll_y;

    // ---- chart background: weekend bands, row stripes, data date / finish lines
    let cp = ui.painter_at(Rect::from_min_max(pos2(chart.left(), body_top), chart.max));
    let d0 = (v.scroll_x / v.ppd).floor() as i32;
    let d1 = ((v.scroll_x + chart.width()) / v.ppd).ceil() as i32;
    if v.ppd >= 6.0 {
        for d in d0..=d1 {
            if !s.is_work(d) {
                let x = v.x(chart.left(), d as f32);
                cp.rect_filled(
                    Rect::from_min_max(pos2(x, body_top), pos2(x + v.ppd, chart.bottom())),
                    0.0,
                    p.band,
                );
            }
        }
    }
    for (k, row) in rows.iter().enumerate().take(last).skip(first) {
        let y = row_y(k);
        let full = Rect::from_min_max(pos2(rect.left(), y), pos2(chart.right(), y + ROW_H));
        if let Row::Group { name, .. } = row {
            painter.rect_filled(full, 0.0, p.group);
            let spans = (0..s.activities.len())
                .filter(|&i| s.activities[i].wbs == *name)
                .map(|i| s.span(i, plan));
            if let Some((a, b)) = spans.reduce(|x, y| (x.0.min(y.0), x.1.max(y.1))) {
                let (x0, x1, cy) = (
                    v.x(chart.left(), a as f32),
                    v.x(chart.left(), b as f32),
                    y + ROW_H / 2.0,
                );
                cp.rect_filled(
                    Rect::from_min_max(pos2(x0, cy - 3.0), pos2(x1, cy + 2.0)),
                    0.0,
                    p.ink,
                );
                for x in [x0, x1] {
                    cp.add(Shape::convex_polygon(
                        vec![
                            pos2(x - 4.0, cy + 2.0),
                            pos2(x + 4.0, cy + 2.0),
                            pos2(x, cy + 6.0),
                        ],
                        p.ink,
                        Stroke::NONE,
                    ));
                }
            }
        }
        if matches!(row, Row::Act(i) if Some(*i) == *selected) {
            painter.rect_filled(full, 0.0, p.sel);
        }
        painter.hline(
            rect.left()..=chart.right(),
            y + ROW_H,
            Stroke::new(1.0, p.soft),
        );
    }

    // ---- links, then bars on top
    let row_of: Vec<Option<usize>> = {
        let mut m = vec![None; s.activities.len()];
        for (k, r) in rows.iter().enumerate() {
            if let Row::Act(i) = r {
                m[*i] = Some(k);
            }
        }
        m
    };
    let view_rows = first.saturating_sub(1)..last + 1;
    for (ti, a) in s.activities.iter().enumerate() {
        let Some(tk) = row_of[ti] else { continue };
        for l in &a.preds {
            let Some(&pi) = s.index.get(&l.id) else {
                continue;
            };
            let Some(pk) = row_of[pi] else { continue };
            if !view_rows.contains(&tk) && !view_rows.contains(&pk) && (tk < first) == (pk < first)
            {
                continue;
            }
            let (ps, pf) = s.span(pi, plan);
            let (ts, tf) = s.span(ti, plan);
            let (from_fin, to_fin) = match l.kind.as_str() {
                "SS" => (false, false),
                "FF" => (true, true),
                "SF" => (false, true),
                _ => (true, false),
            };
            let sx = v.x(chart.left(), if from_fin { pf } else { ps } as f32);
            let tx = v.x(chart.left(), if to_fin { tf } else { ts } as f32);
            let crit = a.critical && s.activities[pi].critical && plan == Plan::Cpm;
            let col = if crit {
                p.crit
            } else {
                p.muted.gamma_multiply(0.7)
            };
            link(
                &cp,
                pos2(sx, row_y(pk) + ROW_H / 2.0),
                pos2(tx, row_y(tk) + ROW_H / 2.0),
                from_fin,
                to_fin,
                col,
            );
        }
    }
    let label_font = FontId::proportional(11.0);
    for (k, row) in rows.iter().enumerate().take(last).skip(first) {
        let Row::Act(i) = *row else { continue };
        let a = &s.activities[i];
        let (st, fi) = s.span(i, plan);
        let cy = row_y(k) + ROW_H / 2.0;
        let x0 = v.x(chart.left(), st as f32);
        let x1 = v.x(chart.left(), fi as f32);
        let crit = a.critical && plan == Plan::Cpm;
        let fill = if crit { p.crit } else { p.bar };
        if plan == Plan::Cpm && a.tf > 0 {
            let fx = v.x(chart.left(), a.lf as f32);
            let y = cy + BAR + 1.0;
            cp.line_segment([pos2(x1, y), pos2(fx, y)], Stroke::new(2.0, p.float));
            cp.line_segment(
                [pos2(fx, y - 3.0), pos2(fx, y + 3.0)],
                Stroke::new(1.5, p.float),
            );
        }
        if a.dur == 0 {
            let r = 6.0;
            let pts = vec![
                pos2(x0, cy - r),
                pos2(x0 + r, cy),
                pos2(x0, cy + r),
                pos2(x0 - r, cy),
            ];
            let ring = if crit {
                Stroke::new(1.5, p.bg)
            } else {
                Stroke::NONE
            };
            cp.add(Shape::convex_polygon(
                pts,
                if crit { p.crit } else { p.milestone },
                ring,
            ));
        } else {
            let bar = Rect::from_min_max(pos2(x0, cy - BAR), pos2(x1.max(x0 + 2.0), cy + BAR));
            cp.rect_filled(bar, CornerRadius::same(2), fill);
        }
        let lx = if a.dur == 0 {
            x0 + 10.0
        } else {
            x1.max(x0 + 2.0) + 6.0
        };
        let lx = if plan == Plan::Cpm && a.tf > 0 {
            lx.max(v.x(chart.left(), a.lf as f32) + 6.0)
        } else {
            lx
        };
        cp.text(
            pos2(lx, cy),
            Align2::LEFT_CENTER,
            &a.name,
            label_font.clone(),
            p.muted,
        );

        // chart half of the row: hover tooltip + click to select
        let hit = Rect::from_min_max(
            pos2(chart.left(), cy - ROW_H / 2.0),
            pos2(chart.right(), cy + ROW_H / 2.0),
        )
        .intersect(chart.with_min_y(body_top));
        let r = ui.interact(hit, ui.scope_id().with(("gantt-bar", i)), Sense::click());
        if r.clicked() {
            *selected = Some(i);
        }
        r.on_hover_ui_at_pointer(|ui| tooltip(ui, s, i, plan));
    }
    // data date (day 0) and project finish
    let dd = v.x(chart.left(), 0.0);
    cp.vline(dd, body_top..=chart.bottom(), Stroke::new(1.5, p.crit));
    let fx = v.x(chart.left(), s.makespan(plan) as f32);
    cp.vline(
        fx,
        body_top..=chart.bottom(),
        Stroke::new(1.0, p.ink.gamma_multiply(0.6)),
    );

    let head = Rect::from_min_size(chart.min, vec2(chart.width(), HEAD_H));
    let hp = ui.painter_at(head);
    timescale(&hp, s, v, p, head, d0, d1);
    if dd >= chart.left() && dd <= chart.right() {
        let r = Rect::from_min_size(pos2(dd, chart.top() + 24.0), vec2(56.0, 16.0));
        hp.rect_filled(r, CornerRadius::same(3), p.crit);
        hp.text(
            r.center(),
            Align2::CENTER_CENTER,
            "Data date",
            FontId::proportional(10.0),
            Color32::WHITE,
        );
    }

    // ---- table (drawn last so its own clip hides nothing of the chart)
    let tp = ui.painter_at(table);
    tp.rect_filled(
        Rect::from_min_size(table.min, vec2(table.width(), HEAD_H)),
        0.0,
        p.head,
    );
    let name_w = (table.width() - ID_W - COLS.iter().map(|c| c.1).sum::<f32>()).max(60.0);
    let head_font = FontId::monospace(10.0);
    let mut x = table.left();
    for (title, w, right) in [("ID", ID_W, false), ("ACTIVITY", name_w, false)]
        .into_iter()
        .chain(COLS.iter().map(|&(t, w)| (t, w, true)))
    {
        let pos = if right {
            pos2(x + w - 8.0, table.top() + HEAD_H / 2.0)
        } else {
            pos2(x + 8.0, table.top() + HEAD_H / 2.0)
        };
        tp.text(
            pos,
            if right {
                Align2::RIGHT_CENTER
            } else {
                Align2::LEFT_CENTER
            },
            title,
            head_font.clone(),
            p.muted,
        );
        x += w;
    }
    tp.hline(table.x_range(), body_top, Stroke::new(1.0, p.line));
    painter.hline(chart.x_range(), body_top, Stroke::new(1.0, p.line));
    let body_clip = tp.with_clip_rect(Rect::from_min_max(pos2(table.left(), body_top), table.max));
    let mono = FontId::monospace(11.0);
    let text = FontId::proportional(12.5);
    for (k, row) in rows.iter().enumerate().take(last).skip(first) {
        let y = row_y(k);
        let cy = y + ROW_H / 2.0;
        let row_rect = Rect::from_min_size(pos2(table.left(), y), vec2(table.width(), ROW_H))
            .intersect(body_clip.clip_rect());
        match row {
            Row::Group {
                name,
                count,
                collapsed,
            } => {
                let (tx, t) = (table.left() + 12.0, 4.0);
                let tri = if *collapsed {
                    vec![
                        pos2(tx - t / 2.0, cy - t),
                        pos2(tx + t, cy),
                        pos2(tx - t / 2.0, cy + t),
                    ]
                } else {
                    vec![
                        pos2(tx - t, cy - t / 2.0),
                        pos2(tx + t, cy - t / 2.0),
                        pos2(tx, cy + t),
                    ]
                };
                body_clip.add(Shape::convex_polygon(tri, p.muted, Stroke::NONE));
                body_clip.text(
                    pos2(table.left() + 22.0, cy),
                    Align2::LEFT_CENTER,
                    name,
                    crate::theme::bold(12.5),
                    p.ink,
                );
                body_clip.text(
                    pos2(table.right() - 8.0, cy),
                    Align2::RIGHT_CENTER,
                    format!("{count} act."),
                    mono.clone(),
                    p.muted,
                );
                let r = ui.interact(
                    row_rect,
                    ui.scope_id().with(("gantt-wbs", name)),
                    Sense::click(),
                );
                r.widget_info(|| WidgetInfo::selected(Role::TreeItem, true, !*collapsed, name));
                if r.clicked() && !v.collapsed.remove(name) {
                    v.collapsed.insert(name.clone());
                }
            }
            Row::Act(i) => {
                let a = &s.activities[*i];
                let (st, fi) = s.span(*i, plan);
                let crit = a.critical && plan == Plan::Cpm;
                let indent = if a.wbs.is_empty() { 8.0 } else { 18.0 };
                body_clip.text(
                    pos2(table.left() + indent, cy),
                    Align2::LEFT_CENTER,
                    &a.id,
                    mono.clone(),
                    p.muted,
                );
                let name_clip = body_clip.with_clip_rect(
                    Rect::from_min_size(pos2(table.left() + ID_W, y), vec2(name_w - 6.0, ROW_H))
                        .intersect(body_clip.clip_rect()),
                );
                name_clip.text(
                    pos2(table.left() + ID_W + indent - 8.0, cy),
                    Align2::LEFT_CENTER,
                    &a.name,
                    text.clone(),
                    p.ink,
                );
                let start = if a.dur == 0 { finish_day(st) } else { st };
                let cells = [
                    format!("{} d", a.dur),
                    s.date(start),
                    s.date(finish_day(fi)),
                    if plan == Plan::Cpm {
                        a.tf.to_string()
                    } else {
                        "-".into()
                    },
                ];
                let mut x = table.left() + ID_W + name_w;
                for (k, ((_, w), cell)) in COLS.iter().zip(cells).enumerate() {
                    let col = if k == 3 && crit { p.crit } else { p.ink };
                    body_clip.text(
                        pos2(x + w - 8.0, cy),
                        Align2::RIGHT_CENTER,
                        cell,
                        mono.clone(),
                        col,
                    );
                    x += w;
                }
                let r = ui.interact(
                    row_rect,
                    ui.scope_id().with(("gantt-row", *i)),
                    Sense::click(),
                );
                r.widget_info(|| {
                    WidgetInfo::selected(
                        Role::Row,
                        true,
                        *selected == Some(*i),
                        format!("{} {}", a.id, a.name),
                    )
                });
                if r.clicked() {
                    *selected = Some(*i);
                }
            }
        }
    }

    // ---- splitter and scrollbars
    let split = Rect::from_min_max(
        pos2(table.right(), rect.top()),
        pos2(table.right() + 4.0, rect.bottom()),
    );
    let sr = ui
        .interact(split, ui.scope_id().with("gantt-split"), Sense::drag())
        .on_hover_cursor(CursorIcon::ResizeHorizontal);
    if sr.dragged() {
        v.table_w = (v.table_w + sr.drag_delta().x).clamp(260.0, rect.width() - 200.0);
    }
    painter.rect_filled(
        split,
        0.0,
        if sr.hovered() || sr.dragged() {
            p.accent
        } else {
            p.line
        },
    );
    let vtrack = Rect::from_min_max(
        pos2(chart.right(), body_top),
        pos2(rect.right(), chart.bottom()),
    );
    scrollbar(
        ui,
        vtrack,
        "gantt-vs",
        &mut v.scroll_y,
        content_h,
        body_h,
        true,
        p,
    );
    let htrack = Rect::from_min_max(
        pos2(chart.left(), chart.bottom()),
        pos2(chart.right(), rect.bottom()),
    );
    scrollbar(
        ui,
        htrack,
        "gantt-hs",
        &mut v.scroll_x,
        content_w,
        chart.width(),
        false,
        p,
    );
}

/// Elbow link from a pred edge to a succ edge, arrow into the succ (start: from the left, finish: from the right).
fn link(cp: &egui::Painter, a: Pos2, b: Pos2, from_fin: bool, to_fin: bool, col: Color32) {
    let out = if from_fin { 5.0 } else { -5.0 };
    let inn = if to_fin { -5.0 } else { 5.0 };
    let (ox, ix) = (a.x + out, b.x - inn);
    let pts = if (inn > 0.0 && ix >= ox) || (inn < 0.0 && ix <= ox) {
        vec![a, pos2(ox, a.y), pos2(ox, b.y), b]
    } else {
        let my = b.y - (b.y - a.y).signum() * ROW_H / 2.0;
        vec![
            a,
            pos2(ox, a.y),
            pos2(ox, my),
            pos2(ix, my),
            pos2(ix, b.y),
            b,
        ]
    };
    cp.line(pts, Stroke::new(1.0, col));
    let d = if to_fin { -1.0 } else { 1.0 };
    let tip = pos2(b.x - d * 1.0, b.y);
    cp.add(Shape::convex_polygon(
        vec![
            tip,
            pos2(tip.x - d * 5.0, tip.y - 3.0),
            pos2(tip.x - d * 5.0, tip.y + 3.0),
        ],
        col,
        Stroke::NONE,
    ));
}

/// Two-tier header: months over days (Day), months over weeks (Week), years over months (Month).
fn timescale(cp: &egui::Painter, s: &Schedule, v: &View, p: &Pal, head: Rect, d0: i32, d1: i32) {
    cp.rect_filled(head, 0.0, p.head);
    let mid = head.top() + 22.0;
    cp.hline(head.x_range(), mid, Stroke::new(1.0, p.soft));
    let top_font = FontId::proportional(11.5);
    let sub_font = FontId::monospace(9.5);
    let tiers: [(f32, f32, bool); 2] = [(head.top(), mid, true), (mid, head.bottom(), false)];
    for (y0, y1, upper) in tiers {
        let mut seg_start = d0;
        for d in d0..=d1 + 1 {
            let (_, m, day) = s.civil(d);
            let boundary = d == d1 + 1
                || d > d0
                    && match (v.scale, upper) {
                        (Scale::Month, true) => m == 1 && day == 1,
                        (_, true) | (Scale::Month, false) => day == 1,
                        (Scale::Week, false) => s.weekday(d) == 0,
                        (Scale::Day, false) => true,
                    };
            if !boundary {
                continue;
            }
            let (sy, sm, sd) = s.civil(seg_start);
            let label = match (v.scale, upper) {
                (Scale::Month, true) => sy.to_string(),
                (_, true) => format!("{} {sy}", MONTHS[sm as usize - 1]),
                (Scale::Month, false) => MONTHS[sm as usize - 1].to_string(),
                _ => sd.to_string(),
            };
            let x0 = v.x(head.left(), seg_start as f32);
            let x1 = v.x(head.left(), d as f32);
            cp.vline(x0, y0..=y1, Stroke::new(1.0, p.soft));
            let font = if upper {
                top_font.clone()
            } else {
                sub_font.clone()
            };
            let w = cp.fonts_mut(|f| {
                f.layout_no_wrap(label.clone(), font.clone(), p.ink)
                    .size()
                    .x
            });
            if w + 8.0 <= x1 - x0 {
                let tx = x0.max(head.left()) + 6.0;
                let tx = if upper {
                    tx.min(x1 - w - 4.0)
                } else {
                    x0 + (x1 - x0 - w) / 2.0
                };
                cp.text(
                    pos2(tx, (y0 + y1) / 2.0),
                    Align2::LEFT_CENTER,
                    label,
                    font,
                    if upper { p.ink } else { p.muted },
                );
            }
            seg_start = d;
        }
    }
    cp.hline(head.x_range(), head.bottom(), Stroke::new(1.0, p.line));
}

#[allow(clippy::too_many_arguments)]
fn scrollbar(
    ui: &Ui,
    track: Rect,
    id: &str,
    off: &mut f32,
    content: f32,
    view: f32,
    vertical: bool,
    p: &Pal,
) {
    if content <= view {
        return;
    }
    let len = if vertical {
        track.height()
    } else {
        track.width()
    };
    let thumb_len = (len * view / content).max(24.0);
    let max = content - view;
    let pos = (*off / max) * (len - thumb_len);
    let thumb = if vertical {
        Rect::from_min_size(
            pos2(track.left() + 2.0, track.top() + pos),
            vec2(track.width() - 4.0, thumb_len),
        )
    } else {
        Rect::from_min_size(
            pos2(track.left() + pos, track.top() + 2.0),
            vec2(thumb_len, track.height() - 4.0),
        )
    };
    let r = ui.interact(thumb, ui.scope_id().with(id), Sense::drag());
    if r.dragged() {
        let d = if vertical {
            r.drag_delta().y
        } else {
            r.drag_delta().x
        };
        *off = (*off + d * max / (len - thumb_len)).clamp(0.0, max);
    }
    let col = if r.hovered() || r.dragged() {
        p.muted
    } else {
        p.line
    };
    ui.painter().rect(
        thumb,
        CornerRadius::same(4),
        col,
        Stroke::NONE,
        StrokeKind::Inside,
    );
}

fn tooltip(ui: &mut Ui, s: &Schedule, i: usize, plan: Plan) {
    let a = &s.activities[i];
    let (st, fi) = s.span(i, plan);
    ui.strong(format!("{}  {}", a.id, a.name));
    if !a.wbs.is_empty() {
        ui.label(&a.wbs);
    }
    ui.label(format!(
        "{} -> {}   ({} d)",
        s.date(st),
        s.date(finish_day(fi)),
        a.dur
    ));
    if plan == Plan::Cpm {
        ui.label(format!(
            "Total float {} d{}",
            a.tf,
            if a.critical { "   critical" } else { "" }
        ));
    }
    if !a.preds.is_empty() {
        let preds: Vec<String> = a
            .preds
            .iter()
            .map(|l| {
                if l.lag == 0 {
                    format!("{} {}", l.id, l.kind)
                } else {
                    format!("{} {}{:+}", l.id, l.kind, l.lag)
                }
            })
            .collect();
        ui.label(format!("Predecessors: {}", preds.join(", ")));
    }
    if !a.req.is_empty() {
        let req: Vec<String> = a
            .req
            .iter()
            .map(|d| format!("{} {}", d.qty, d.res))
            .collect();
        ui.label(format!("Resources: {}", req.join(", ")));
    }
}
