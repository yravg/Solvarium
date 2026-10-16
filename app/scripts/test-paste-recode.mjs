// Change activity and phase codes on paste (Spider help: Copying phases / Copy and move activities): prefix, postfix, coefficient on volume and
// duration, "Replace from Nth symbol by". Hand-computed on a three-activity project.
import { copyRows, pasteRows, insertAtPhaseLevel } from '../src/workspace/logic/bulkEdit.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
const act = (id, dur, volume, preds = []) => ({ id, name: 'Act ' + id, dur, volume, wbs: 'P', preds, req: {} });
const P = { name: 'T', activities: [act('A10', 4, 10), act('A20', 3, 5, [{ id: 'A10', type: 'FS', lag: 0 }]), act('M30', 0, 0, [{ id: 'A20', type: 'FS', lag: 0 }])], resources: [], calendars: [] };
const clip = copyRows(P, ['A10', 'A20', 'M30']);
let r = pasteRows(P, clip, 'M30', { recode: { prefix: 'X-', postfix: '-b' } });
eq(r.ids, ['X-A10-b', 'X-A20-b', 'X-M30-b'], 'prefix and postfix are added to every code');
eq(r.project.activities.find(a => a.id === 'X-A20-b').preds.map(l => l.id), ['X-A10-b'], 'links between pasted rows follow the new codes');
r = pasteRows(P, clip, 'M30', { recode: { prefix: 'Y', volK: 2, durK: 1.5 } });
const a1 = r.project.activities.find(a => a.id === r.ids[0]), a2 = r.project.activities.find(a => a.id === r.ids[1]), m = r.project.activities.find(a => a.id === r.ids[2]);
eq([a1.volume, a1.dur, a2.volume, a2.dur, m.dur], [20, 6, 10, 5, 0], 'volume x2, duration x1.5 rounded (3 x 1.5 = 4.5 -> 5), a milestone stays 0');
eq(pasteRows(P, clip, 'M30', { recode: { prefix: 'Y', durK: 0.1 } }).project.activities.find(a => a.id === 'YA20').dur, 1, 'a duration never rounds down to 0 for a working activity');
r = pasteRows(P, clip, 'M30', { recode: { fromN: 2, repl: 'Z' } });
eq([r.error, r.project === P], ['dup', true], 'Replace from the 2nd symbol: A10 and A20 both become AZ0, so the paste is refused and nothing changes');
eq(pasteRows(P, copyRows(P, ['A10']), 'M30', { recode: { fromN: 2, repl: 'Q' } }).ids, ['AQ0'], 'Replace from the 2nd symbol overwrites one character: A10 -> AQ0');
eq(pasteRows(P, copyRows(P, ['A10']), 'M30', { recode: { fromN: 1, repl: 'A10' } }).error, 'dup', 'a new code equal to an existing one is refused');
eq(pasteRows(P, clip, 'M30', { recode: { volK: 2 } }).error, 'dup', 'factors alone keep the old codes, which are taken: refused');
eq(pasteRows(P, clip, 'M30').ids, ['A21', 'A22', 'A23'], 'no recode: the project id pattern is used as before');
// Insert at the level of the phase: an activity in 'P / Q' goes into 'P', after the last row of 'P / Q'
const N = { name: 'N', activities: [{ id: 'T1', name: 't', dur: 1, wbs: 'P', preds: [], req: {} }, { id: 'S1', name: 's', dur: 1, wbs: 'P / Q', preds: [], req: {} }, { id: 'S2', name: 's', dur: 1, wbs: 'P / Q / R', preds: [], req: {} }, { id: 'U1', name: 'u', dur: 1, wbs: 'P / W', preds: [], req: {} }], resources: [], calendars: [] };
const il = insertAtPhaseLevel(N, 'S1');
eq([il.project.activities.map(a => a.id).indexOf(il.id), il.project.activities.find(a => a.id === il.id).wbs], [3, 'P'], 'Insert at the phase level: new row sits in P right after the last row of P / Q (incl. P / Q / R)');
eq(insertAtPhaseLevel(N, 'T1').error, 'top', 'a row in a top-level phase has no phase above: refused');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');
