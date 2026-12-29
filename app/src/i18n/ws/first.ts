// Shell strings the first paint draws (header, tabs, rail, ribbon, inspector, status bar, Home, quick bar, the Gantt and its panes)
// and the ones exports stamp (engine rules): bundled with the app.
// The rest of the shell strings (menus, window dialogs, undo prompts) are in ./late.js and load right after start (workspace/strings.js).
import type { WsLocaleBundle } from './c06.ts';
import w1 from './w1.json' with { type: 'json' };
import w2 from './w2.json' with { type: 'json' };
import c04sb from './c04sb.json' with { type: 'json' };
import pl4g from './pl4g.json' with { type: 'json' };
import a11y from './a11y.json' with { type: 'json' };
import rvux from './rvux.json' with { type: 'json' };
import ui6 from './ui6.json' with { type: 'json' };
import p6d from './p6d.json' with { type: 'json' };
import v3nav from './v3nav.json' with { type: 'json' };
import v3quick from './v3quick.json' with { type: 'json' };
import dock from './dock.json' with { type: 'json' };
import undosave from './undosave.json' with { type: 'json' };
import uiaMenu from './uiaMenu.json' with { type: 'json' };
import edshell from './edshell.json' with { type: 'json' };
import whatsnew from './whatsnew.json' with { type: 'json' };
import viewback from './viewback.json' with { type: 'json' };
import comshell from './comshell.json' with { type: 'json' };
import favs from './favs.json' with { type: 'json' };
import pjhome from './pjhome.json' with { type: 'json' };
import devfolder from './devfolder.json' with { type: 'json' };
import sched from './sched.json' with { type: 'json' };
import ugg from './ugg.json' with { type: 'json' };
import resmat from './resmat.json' with { type: 'json' };
import panes from './panes.json' with { type: 'json' };
import wc from './wc.json' with { type: 'json' };
import dfsfmt from './dfsfmt.json' with { type: 'json' };
import e2 from './e2.json' with { type: 'json' }; // help-wave-E2
import bimshell from './bimshell.json' with { type: 'json' }; // F187 Gantt Elements column
import fuse from './fuse.json' with { type: 'json' };
import plgshell from './plgshell.json' with { type: 'json' }; // PLG-031..033 engine rules
import p6bars from './p6bars.ts'; // P6-style toolbars
import p6bp from './p6bp.json' with { type: 'json' }; // P6 Activity Details
import p6bp4 from './p6bp4.json' with { type: 'json' }; // P6 Activity Details wave W4
import p6bp7 from './p6bp7.json' with { type: 'json' }; // P6 activity-table layouts wave W7
import p6bp162 from './p6bp162.json' with { type: 'json' }; // P6 remaining-labor date grid
import p6bp13b from './p6bp13b.json' with { type: 'json' }; // P6 live-session-2 tab behaviour
import p6bpfix2 from './p6bpfix2.json' with { type: 'json' }; // P6 inner splitters
import modetab from './modetab.json' with { type: 'json' }; // Mode tab (PM-001)
import p6mode from './p6mode.json' with { type: 'json' }; // P6 Mode (PM-002..004)
import spidermode from './spidermode.json' with { type: 'json' }; // Spider Mode (SM-001..010)
import wfver from './wfver.json' with { type: 'json' }; // WF-T04 version chain (forensic screens' Save / Import, Save version on an unsaved schedule)
import cps from './cps.json' with { type: 'json' };
import plannerHelp from './plannerHelp.json' with { type: 'json' };
import coreScreens from './coreScreens.json' with { type: 'json' };
import vbp from './vbp.json' with { type: 'json' };
import printStudio from './printStudio.json' with { type: 'json' };
import appDialog from './appDialog.json' with { type: 'json' };

const ALL: readonly WsLocaleBundle[] = [
  appDialog, printStudio, bimshell, favs, pjhome, devfolder, w1, w2, c04sb, pl4g, a11y, rvux, ui6, p6d, v3nav,
  v3quick, dock, undosave, uiaMenu, edshell, whatsnew, viewback, comshell, p6bars as WsLocaleBundle, p6bp, p6bp4,
  p6bp7, p6bp162, p6bp13b, p6bpfix2, sched, ugg, resmat, panes, wc, dfsfmt, e2, fuse, plgshell, modetab, p6mode,
  spidermode, wfver, cps, plannerHelp, coreScreens, vbp,
];

const bundle: WsLocaleBundle = {
  en: Object.assign({}, ...ALL.map((m) => m.en)) as Record<string, string>,
  id: Object.assign({}, ...ALL.map((m) => m.id)) as Record<string, string>,
};

export default bundle;
