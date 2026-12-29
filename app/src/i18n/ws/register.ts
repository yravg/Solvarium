// Adds the feature-window strings to the live tables. The app imports this lazily (workspace/strings.js); node tests that call tr() on ws keys import it.
import lazy from './lazy.ts';
import { addStrings } from '../index.ts';
import './registerLate.ts'; // the late shell strings too: with this file every string of the app is in the tables
addStrings(lazy);
