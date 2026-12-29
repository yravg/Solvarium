// Adds the late shell strings (./late.ts) to the live tables and redraws the screens that drew before they arrived.
// The app imports this lazily (workspace/strings.js loadShellStrings).
import late from './late.ts';
import { addStrings, refreshStrings } from '../index.ts';
addStrings(late);
refreshStrings();
