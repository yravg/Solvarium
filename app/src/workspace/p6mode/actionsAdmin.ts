// P6 Mode Admin menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M5).

export interface P6AdminApp {
  wsOpen?: (id: string, props?: Record<string, unknown>) => void;
}

const open = (app: P6AdminApp | null | undefined, id: string): void => {
  if (app && app.wsOpen) app.wsOpen(id);
};

const actionsAdmin: Record<string, (app: P6AdminApp | null | undefined) => void> = {
  mnuAdminPreferences: (app) => open(app, 'F40'),
  mnuAdminCategories: (app) => open(app, 'F49'),
  mnuAdminCurrencies: (app) => open(app, 'F64'),
  p6FinPeriods: (app) => { if (app && app.wsOpen) app.wsOpen('F210', { tab: 'periods' }); },
};

export default actionsAdmin;
