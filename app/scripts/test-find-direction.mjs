// Search / replace window, Direction and start (Spider help topic Search/replace window): Forward / Backward and Entire scope / From cursor.
// "Entire scope: the search starts from the top row; From cursor: from the cell BELOW the cell where the cursor is." Backward mirrors it:
// Entire scope starts at the last row, From cursor at the cell ABOVE the cursor. ASSUMED: no match beyond the cursor wraps to the other end.
// Usage: node scripts/test-find-direction.mjs
import assert from 'node:assert/strict';
import { findStart, findStepDir } from '../src/workspace/logic/selectionOps.js';
let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ok ' + m); };
const order = [10, 20, 30, 40, 50, 60];   // row order of the table
const matches = [20, 40, 60];             // rows that contain the text
eq(findStart(matches, order, null, 'fwd', 'all'), 0, 'forward, entire scope: first match from the top');
eq(findStart(matches, order, null, 'back', 'all'), 2, 'backward, entire scope: last match');
eq(findStart(matches, order, 20, 'fwd', 'cursor'), 1, 'forward from cursor on row 20: the match BELOW it (40), not the cursor row itself');
eq(findStart(matches, order, 30, 'fwd', 'cursor'), 1, 'forward from cursor on row 30 (no match): next match 40');
eq(findStart(matches, order, 60, 'fwd', 'cursor'), 0, 'forward from the last row: wraps to the first match');
eq(findStart(matches, order, 40, 'back', 'cursor'), 0, 'backward from cursor on row 40: the match ABOVE it (20)');
eq(findStart(matches, order, 50, 'back', 'cursor'), 1, 'backward from row 50: match 40');
eq(findStart(matches, order, 20, 'back', 'cursor'), 2, 'backward from the first match: wraps to the last');
eq(findStart(matches, order, null, 'fwd', 'cursor'), 0, 'no cursor row: same as entire scope');
eq(findStart(matches, order, 999, 'back', 'cursor'), 2, 'cursor row not in the table: entire scope');
eq(findStart([], order, 20, 'fwd', 'cursor'), 0, 'no matches: 0');
eq(findStepDir('fwd', false), 1, 'Enter steps forward'); eq(findStepDir('fwd', true), -1, 'Shift+Enter steps back');
eq(findStepDir('back', false), -1, 'Enter with Backward direction steps back'); eq(findStepDir('back', true), 1, 'Shift+Enter with Backward steps forward');
console.log(n + ' checks');
