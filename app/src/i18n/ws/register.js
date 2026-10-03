// Adds the feature-window strings to the live tables. The app imports this lazily (workspace/strings.js); node tests that call tr() on ws keys import it.
import lazy from './lazy.js';
import { addStrings } from '../index.js';
addStrings(lazy);
