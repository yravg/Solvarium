// Optimize screen (F192, G32) strings, English and Indonesian, keys ws.opt.*. Self-registering like views/analysis/timecost/toStrings.js:
// the window imports this file, so the strings load with the lazy window and not with the main bundle.
import { addStrings } from '../index.ts';
import data from './optimize.strings.json' with { type: 'json' };

addStrings(data);
