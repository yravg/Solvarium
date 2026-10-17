//! egui prototype of the Solvarium Gantt and dashboard (RS-UI.1). See README.md for the assessment.

pub mod dashboard;
pub mod gantt;
pub mod histogram;
pub mod model;
pub mod theme;

use eframe::egui::{self, ComboBox, Frame, Margin, Panel, RichText, Ui};
use model::{Plan, SAMPLES, Schedule};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Screen {
    Gantt,
    Dashboard,
}

pub struct App {
    pub schedules: Vec<Schedule>,
    pub error: Option<String>,
    pub current: usize,
    pub screen: Screen,
    pub plan: Plan,
    pub dark: bool,
    pub view: gantt::View,
    pub selected: Option<usize>,
    pub resource: usize,
    themed: Option<bool>,
}

impl App {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        theme::install_fonts(&cc.egui_ctx);
        let mut schedules = Vec::new();
        let mut error = None;
        for (label, json) in SAMPLES {
            match Schedule::parse(json) {
                Ok(s) => schedules.push(s),
                Err(e) => error = Some(format!("{label}: {e}")),
            }
        }
        Self {
            schedules,
            error,
            current: 0,
            screen: Screen::Gantt,
            plan: Plan::Cpm,
            dark: false,
            view: gantt::View::default(),
            selected: None,
            resource: 0,
            themed: None,
        }
    }

    fn toolbar(&mut self, ui: &mut Ui) {
        let p = theme::pal(self.dark);
        ui.horizontal(|ui| {
            ui.label(
                RichText::new("Solvarium")
                    .font(theme::bold(16.0))
                    .color(p.ink),
            );
            ui.separator();
            ui.selectable_value(&mut self.screen, Screen::Gantt, "Gantt");
            ui.selectable_value(&mut self.screen, Screen::Dashboard, "Dashboard");
            ui.separator();
            let before = self.current;
            let lab = ui.label(
                RichText::new("PROJECT")
                    .monospace()
                    .size(11.0)
                    .color(p.muted),
            );
            ComboBox::from_id_salt("dataset")
                .selected_text(SAMPLES[self.current].0)
                .show_ui(ui, |ui| {
                    for (k, (label, _)) in SAMPLES.iter().enumerate().take(self.schedules.len()) {
                        ui.selectable_value(&mut self.current, k, *label);
                    }
                })
                .response
                .labelled_by(lab.id);
            if before != self.current {
                self.selected = None;
                self.resource = 0;
                self.view = gantt::View {
                    scale: self.view.scale,
                    ppd: self.view.ppd,
                    table_w: self.view.table_w,
                    ..Default::default()
                };
            }
            ui.selectable_value(&mut self.plan, Plan::Cpm, "CPM");
            ui.selectable_value(&mut self.plan, Plan::Levelled, "Levelled (AIRL)");
            if self.screen == Screen::Gantt {
                ui.separator();
                for (scale, label) in [
                    (gantt::Scale::Day, "Day"),
                    (gantt::Scale::Week, "Week"),
                    (gantt::Scale::Month, "Month"),
                ] {
                    if ui
                        .selectable_label(self.view.scale == scale, label)
                        .clicked()
                    {
                        self.view.scale = scale;
                        self.view.ppd = scale.default_ppd();
                    }
                }
                let half = self.view.chart_w / 2.0;
                if ui
                    .button("-")
                    .on_hover_text("Zoom out (Ctrl + wheel)")
                    .clicked()
                {
                    self.view.zoom(1.0 / 1.25, half);
                }
                if ui
                    .button("+")
                    .on_hover_text("Zoom in (Ctrl + wheel)")
                    .clicked()
                {
                    self.view.zoom(1.25, half);
                }
                if ui.button("Fit").clicked()
                    && let Some(s) = self.schedules.get(self.current)
                {
                    self.view.fit(s);
                }
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui
                    .button(if self.dark {
                        "Light theme"
                    } else {
                        "Dark theme"
                    })
                    .clicked()
                {
                    self.dark = !self.dark;
                }
            });
        });
    }
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
        if self.themed != Some(self.dark) {
            theme::apply(ui.ctx(), self.dark);
            self.themed = Some(self.dark);
        }
        let p = theme::pal(self.dark);
        let bar = Frame::new()
            .fill(p.head)
            .inner_margin(Margin::symmetric(12, 8))
            .stroke(egui::Stroke::new(1.0, p.line));
        Panel::top("toolbar")
            .frame(bar)
            .show(ui, |ui| self.toolbar(ui));
        let Some(s) = self.schedules.get(self.current) else {
            egui::CentralPanel::default().show(ui, |ui| {
                ui.label(self.error.as_deref().unwrap_or("no schedule loaded"));
            });
            return;
        };
        match self.screen {
            Screen::Gantt => {
                let names: Vec<&str> = s.resources.iter().map(|r| r.name.as_str()).collect();
                let hist = Frame::new()
                    .fill(p.bg)
                    .stroke(egui::Stroke::new(1.0, p.line));
                Panel::bottom("histogram")
                    .resizable(true)
                    .default_size(170.0)
                    .min_size(110.0)
                    .frame(hist)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.add_space(8.0);
                            let lab = ui.label(
                                RichText::new("RESOURCE")
                                    .monospace()
                                    .size(11.0)
                                    .color(p.muted),
                            );
                            ComboBox::from_id_salt("resource")
                                .selected_text(names.get(self.resource).copied().unwrap_or(""))
                                .show_ui(ui, |ui| {
                                    for (k, n) in names.iter().enumerate() {
                                        ui.selectable_value(&mut self.resource, k, *n);
                                    }
                                })
                                .response
                                .labelled_by(lab.id);
                        });
                        histogram::show(ui, s, self.plan, p, &self.view, self.resource);
                    });
                egui::CentralPanel::default()
                    .frame(Frame::new().fill(p.bg))
                    .show(ui, |ui| {
                        let before = self.selected;
                        gantt::show(ui, s, self.plan, p, &mut self.view, &mut self.selected);
                        // selecting an activity shows its first resource in the histogram
                        if let Some(i) = self.selected.filter(|_| self.selected != before)
                            && let Some(d) = s.activities[i].req.first()
                            && let Some(k) = s.resources.iter().position(|r| r.id == d.res)
                        {
                            self.resource = k;
                        }
                    });
            }
            Screen::Dashboard => {
                egui::CentralPanel::default()
                    .frame(Frame::new().fill(p.bg).inner_margin(Margin::same(16)))
                    .show(ui, |ui| {
                        dashboard::show(ui, s, self.plan, p);
                    });
            }
        }
    }
}
