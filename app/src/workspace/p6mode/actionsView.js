// P6 Mode View menu actions: P6 item id -> (app) => void (docs/roadmap/p6-mode.md, wave M3).
import { runAct } from '../shell/barActions.js';

export default {
  dxBarButtonLayoutOpen: (app) => { if (app && app.wsOpen) runAct(app, { do: 'layout-open' }); },
};
