// GridCraft mount (roadmap docs/roadmap/gridcraft-link.md): find it from the palette (step 1), the build pin (step 4), the bridge (step 5).
// Run: node scripts/test-gridcraft.mjs
import assert from 'node:assert/strict';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('step 1: the palette finds GridCraft');
{
  const C = await import('../src/workspace/logic/commands.js');
  const features = [];
  for (const id of ['F115', 'F127']) { const d = (await import('../src/workspace/features/' + id + '.js')).default; features.push({ ...d, state: 'ready' }); }
  const cmds = C.buildCommands({ app: {}, features, views: [], role: 'planner', projects: [] });
  eq(C.searchCommands(cmds, 'gridcraft').map(r => r.cmd.id).sort(), ['open:F115', 'open:F127'], '"gridcraft" lists the workbook viewer and the field extract');
}

console.log('\n' + n + ' checks passed');
