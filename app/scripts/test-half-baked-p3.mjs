import assert from 'node:assert/strict';
import bim from '../src/i18n/ws/bim.json' with { type: 'json' };
import rpt from '../src/i18n/ws/rpt.json' with { type: 'json' };

assert.ok(bim.en['ws.bim.stage'].includes('Preview'), 'bim.en ws.bim.stage must say Preview');
assert.ok(!/stage \{s\}|row \{r\}/i.test(bim.en['ws.bim.stage']), 'bim.en ws.bim.stage must not expose internal stage/row codes');
assert.ok(bim.id['ws.bim.stage'].includes('Pratinjau'), 'bim.id ws.bim.stage must say Pratinjau');

assert.equal(rpt.en['ws.rpt.soon_hint'], 'Preview');
assert.equal(rpt.id['ws.rpt.soon_hint'], 'Pratinjau');
for (const k of ['ws.rpt.soon_R1', 'ws.rpt.soon_R2', 'ws.rpt.soon_R3', 'ws.rpt.soon_R4']) {
  assert.ok(rpt.en[k].startsWith('Preview'), `${k} en must start with Preview`);
  assert.ok(!/track R\d/i.test(rpt.en[k]), `${k} en must not expose internal track code`);
  assert.ok(rpt.id[k].startsWith('Pratinjau'), `${k} id must start with Pratinjau`);
}

console.log('PASS test-half-baked-p3: BIM & Reports Preview tooltips verified in EN and ID');
