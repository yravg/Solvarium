// OBS departments: same level / one level lower / delete (Spider help 220-223). Hand-computed.
import { addObsNode, removeObsNode } from '../src/workspace/logic/obsNodes.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
const N = [{ id: 'R', name: 'Team', parent: null }, { id: 'A', name: 'A', parent: 'R' }, { id: 'B', name: 'B', parent: 'A' }];
let r = addObsNode(N, { name: 'X', sameLevelAs: 'B' });
eq([r.id, r.nodes[3].parent], ['obs-n1', 'A'], 'same level as B = child of A');
r = addObsNode(N, { name: 'X', under: 'B' });
eq(r.nodes[3].parent, 'B', 'one level lower = child of B');
eq(addObsNode(N, { name: 'X', sameLevelAs: 'R' }).nodes[3].parent, 'R', 'same level as the root falls back to the root (it has no sibling)');
eq(addObsNode(N, { name: 'X' }).nodes[3].parent, 'R', 'no anchor = under the root');
eq([addObsNode(N, { name: 'X', under: 'Z' }).reason, addObsNode([], { name: 'X' }).reason], ['unknown', 'empty'], 'unknown anchor and empty chart are refused');
eq(addObsNode([...N, { id: 'obs-n1', name: 'k', parent: 'R' }], { name: 'X' }).id, 'obs-n2', 'the id skips one in use');
const d = removeObsNode(N, 'A');
eq(d.nodes.map(n => n.id + '>' + n.parent), ['R>null', 'B>R'], 'delete A: B goes up to R');
eq([removeObsNode(N, 'R').reason, removeObsNode(N, 'Q').reason], ['root', 'unknown'], 'root and unknown are refused');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');
