// P6 Mode Tools menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M5).
import { runAct } from '../shell/barActions.js';

export default {
  mnuToolsScheduling: (app) => { if (app && app.wsOpen) app.wsOpen('F19'); else runAct(app, { do: 'open', id: 'F19' }); },
};
