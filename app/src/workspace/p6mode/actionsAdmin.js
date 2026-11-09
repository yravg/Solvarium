// P6 Mode Admin menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M5).
const open = (app, id) => { if (app && app.wsOpen) app.wsOpen(id); };

export default {
  mnuAdminPreferences: (app) => open(app, 'F40'),
  mnuAdminCategories: (app) => open(app, 'F49'),
  mnuAdminCurrencies: (app) => open(app, 'F64'),
  p6FinPeriods: (app) => open(app, 'F77'), // the cost and material periods (read-only), as the P6 Administrator toolbar's Financial Period Calendars
};
