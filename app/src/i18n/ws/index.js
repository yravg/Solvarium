// Shell strings (header buttons, window host, status bar, panels, palette): bundled with the app. Feature-window strings are lazy (./lazy.js).
import w1 from './w1.js';
import w2 from './w2.js';
import c04sb from './c04sb.js';
import pl4g from './pl4g.js';
import a11y from './a11y.js';
import rvux from './rvux.js';
import ui6 from './ui6.js';
import p6d from './p6d.js';
import rpt from './rpt.js';
import v3nav from './v3nav.js';
import v3quick from './v3quick.js';
import dock from './dock.js';
import sched from './sched.js';
import undosave from './undosave.js';
import ugg from './ugg.js';
import uiaMenu from './uiaMenu.js';
import srisk from './srisk.js';
import sscript from './sscript.js';
import sproject from './sproject.js';
import edshell from './edshell.js';
import a11yAudit from './a11yAudit.js';
import resmat from './resmat.js';
import whatsnew from './whatsnew.js';
import datatransfer from './datatransfer.js';
import viewback from './viewback.js';
import asst from './asst.js';
import panes from './panes.js';
import props from './props.js';
import hwd from './hwd.js'; // help-wave-D
import e4 from './e4.js'; // help-wave-E4
import wc from './wc.js';
import e2 from './e2.js'; // help-wave-E2
import fuse from './fuse.js';
import acurisk from './acurisk.js';
import plgshell from './plgshell.js'; // PLG-031..033 engine rules
import comshell from './comshell.js';
import favs from './favs.js';
import pjhome from './pjhome.js';
import p6bars from './p6bars.js'; // P6-style toolbars
const ALL = [sched, favs, pjhome, w1, w2, c04sb, pl4g, a11y, rvux, ui6, p6d, rpt, v3nav, v3quick, dock, undosave, ugg, uiaMenu, srisk, sscript, sproject, edshell, a11yAudit, resmat, whatsnew, viewback, asst, panes, datatransfer, props, hwd, wc, e4, e2, fuse, acurisk, plgshell, comshell, p6bars];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
