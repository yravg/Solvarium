// P6 Mode Enterprise menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M4).
import { runAct } from '../shell/barActions.js';

export default {
  mnuProjects: (app) => { if (app && app.wsOpen) runAct(app, { do: 'home' }); },
  mnuEPSDictionary: (app) => { if (app && app.wsOpen) app.wsOpen('F214', { tab: 'eps' }); },
  mnuProjectTracking: (app) => { if (app && app.wsOpen) app.wsOpen('F54'); },
  mnuProjectPortfolios: (app) => { if (app && app.wsOpen) app.wsOpen('F75'); },
  mnuConfigureResources: (app) => { if (app && app.wsOpen) app.wsOpen('F17'); },
  mnuConfigureRoles: (app) => { if (app && app.wsOpen) app.wsOpen('F51'); },
  mnuProjectOBS: (app) => { if (app && app.wsOpen) app.wsOpen('F21', { type: 'OBS' }); }, // the OBS tree (F21 Structures on its OBS); user access is its link to F74, as the P6 Enterprise toolbar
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
