// P6 Mode Enterprise menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M4).
import { runAct } from '../shell/barActions.ts';

export interface P6EnterpriseApp {
  wsOpen?: (id: string, props?: Record<string, unknown>) => void;
}

const actionsEnterprise: Record<string, (app: P6EnterpriseApp | null | undefined) => void> = {
  mnuProjects: (app) => { if (app && app.wsOpen) runAct(app, { do: 'home' }); },
  mnuEPSDictionary: (app) => { if (app && app.wsOpen) app.wsOpen('F214', { tab: 'eps' }); },
  mnuProjectTracking: (app) => { if (app && app.wsOpen) app.wsOpen('F54'); },
  mnuProjectPortfolios: (app) => { if (app && app.wsOpen) app.wsOpen('F75'); },
  mnuConfigureResources: (app) => { if (app && app.wsOpen) app.wsOpen('F17'); },
  mnuConfigureRoles: (app) => { if (app && app.wsOpen) app.wsOpen('F51'); },
  mnuProjectOBS: (app) => { if (app && app.wsOpen) app.wsOpen('F21', { type: 'OBS' }); },
  mnuConfigureResourceCodes: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  mnuConfigureProjectCodes: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  mnuConfigureActivityCodes: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  mnuConfigureRoleCodes: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  mnuConfigureAssignmentCodes: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  UserDefinedFields1: (app) => { if (app && app.wsOpen) app.wsOpen('F49'); },
  mnuConfigureCalendars: (app) => { if (app && app.wsOpen) app.wsOpen('F03'); },
  mnuConfigureResourceShifts: (app) => { if (app && app.wsOpen) app.wsOpen('F57'); },
  mnuConfigureAccounts: (app) => { if (app && app.wsOpen) app.wsOpen('F58'); },
  mnuFundingSources: (app) => { if (app && app.wsOpen) app.wsOpen('F64'); },
  mnuRsrcCurve: (app) => { if (app && app.wsOpen) app.wsOpen('F210', { tab: 'curves' }); },
};

export default actionsEnterprise;
