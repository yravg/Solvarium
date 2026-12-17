// Shell strings no first paint draws (menus, window dialogs, undo prompts): a lazy chunk the app loads right
// after start (workspace/strings.js loadShellStrings), and every lazy window awaits it before it renders. ./first.js has the rest.
import rpt from './rpt.json' with { type: 'json' };
import srisk from './srisk.json' with { type: 'json' };
import sscript from './sscript.json' with { type: 'json' };
import sproject from './sproject.json' with { type: 'json' };
import a11yAudit from './a11yAudit.json' with { type: 'json' };
import datatransfer from './datatransfer.json' with { type: 'json' };
import asst from './asst.json' with { type: 'json' };
import props from './props.json' with { type: 'json' };
import hwd from './hwd.json' with { type: 'json' }; // help-wave-D
import e4 from './e4.json' with { type: 'json' }; // help-wave-E4
import acurisk from './acurisk.json' with { type: 'json' };
import aicap from './aicap.json' with { type: 'json' }; // AI Capabilities on the Models page
import gds from './gds.json' with { type: 'json' }; // Google Drive and Sheets (F188)
import p6bp10 from './p6bp10.json' with { type: 'json' }; // Import a P6 layout file
import p6bp11 from './p6bp11.json' with { type: 'json' }; // Export a P6 layout and save layouts
import p6bp230 from './p6bp230.json' with { type: 'json' }; // Open Layout dialog
import p6bp232 from './p6bp232.json' with { type: 'json' }; // Copy, recommend and export layouts in Open Layout
const ALL = [rpt, srisk, sscript, sproject, a11yAudit, asst, datatransfer, props, hwd, e4, acurisk, aicap, gds, p6bp10, p6bp11, p6bp230, p6bp232];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
