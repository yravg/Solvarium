// Adds the late shell strings (./late.js) to the live tables and redraws the screens that drew before they arrived.
// The app imports this lazily (workspace/strings.js loadShellStrings).
import late from './late.js';
import { addStrings, refreshStrings } from '../index.js';
addStrings(late);
refreshStrings();
