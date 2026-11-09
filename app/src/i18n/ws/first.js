// Shell strings the first paint draws (header, tabs, rail, ribbon, inspector, status bar, Home, quick bar, the Gantt and its panes)
// and the ones exports stamp (engine rules): bundled with the app.
// The rest of the shell strings (menus, window dialogs, undo prompts) are in ./late.js and load right after start (workspace/strings.js).
import w1 from './w1.js';
import w2 from './w2.js';
import c04sb from './c04sb.js';
import pl4g from './pl4g.js';
import a11y from './a11y.js';
import rvux from './rvux.js';
import ui6 from './ui6.js';
import p6d from './p6d.js';
import v3nav from './v3nav.js';
import v3quick from './v3quick.js';
import dock from './dock.js';
import undosave from './undosave.js';
import uiaMenu from './uiaMenu.js';
import edshell from './edshell.js';
import whatsnew from './whatsnew.js';
import viewback from './viewback.js';
import comshell from './comshell.js';
import favs from './favs.js';
import pjhome from './pjhome.js';
import devfolder from './devfolder.js';
import sched from './sched.js';
import ugg from './ugg.js';
import resmat from './resmat.js';
import panes from './panes.js';
import wc from './wc.js';
import dfsfmt from './dfsfmt.js';
import e2 from './e2.js'; // help-wave-E2
import bimshell from './bimshell.js'; // F187 Gantt Elements column
import fuse from './fuse.js';
import plgshell from './plgshell.js'; // PLG-031..033 engine rules
import p6bars from './p6bars.js'; // P6-style toolbars
import p6bp from './p6bp.js'; // P6 Activity Details
import p6bp4 from './p6bp4.js'; // P6 Activity Details wave W4
import p6bp7 from './p6bp7.js'; // P6 activity-table layouts wave W7
import p6bp162 from './p6bp162.js'; // P6 remaining-labor date grid
import p6bp13b from './p6bp13b.js'; // P6 live-session-2 tab behaviour
import p6bpfix2 from './p6bpfix2.js'; // P6 inner splitters
import modetab from './modetab.js'; // Mode tab (PM-001)
import p6mode from './p6mode.js'; // P6 Mode (PM-002..004)
import spidermode from './spidermode.js'; // Spider Mode (SM-001..010)
import wfver from './wfver.js'; // WF-T04 version chain (forensic screens' Save / Import, Save version on an unsaved schedule)
const ALL = [bimshell, favs, pjhome, devfolder, w1, w2, c04sb, pl4g, a11y, rvux, ui6, p6d, v3nav, v3quick, dock, undosave, uiaMenu, edshell, whatsnew, viewback, comshell, p6bars, p6bp, p6bp4, p6bp7, p6bp162, p6bp13b, p6bpfix2, sched, ugg, resmat, panes, wc, dfsfmt, e2, fuse, plgshell, modetab, p6mode, spidermode, wfver];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
