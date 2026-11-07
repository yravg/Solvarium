// Shell strings no first paint draws (menus, window dialogs, undo prompts): a lazy chunk the app loads right
// after start (workspace/strings.js loadShellStrings), and every lazy window awaits it before it renders. ./first.js has the rest.
import rpt from './rpt.js';
import srisk from './srisk.js';
import sscript from './sscript.js';
import sproject from './sproject.js';
import a11yAudit from './a11yAudit.js';
import datatransfer from './datatransfer.js';
import asst from './asst.js';
import props from './props.js';
import hwd from './hwd.js'; // help-wave-D
import e4 from './e4.js'; // help-wave-E4
import acurisk from './acurisk.js';
import aicap from './aicap.js'; // AI Capabilities on the Models page
import gds from './gds.js'; // Google Drive and Sheets (F188)
import p6bp10 from './p6bp10.js'; // Import a P6 layout file
import p6bp11 from './p6bp11.js'; // Export a P6 layout and save layouts
import p6bp230 from './p6bp230.js'; // Open Layout dialog
import p6bp232 from './p6bp232.js'; // Copy, recommend and export layouts in Open Layout
const ALL = [rpt, srisk, sscript, sproject, a11yAudit, asst, datatransfer, props, hwd, e4, acurisk, aicap, gds, p6bp10, p6bp11, p6bp230, p6bp232];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
