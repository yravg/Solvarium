// CT-08: every Development folder item gets a valid synthetic agreement on its own form, dates follow the start.
import { devItems } from '../src/projects/devFolder.js';
import { devAgreement, withDevAgreement } from '../src/analysis/contract/devAgreement.js';
import { validate } from '../src/analysis/contract/model.js';
import { packById } from '../src/agent/industry/index.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
const items = devItems();
ok(items.length === 16, '16 development items (3 offshore + 12 packs + road): ' + items.length);
for (const it of items) {
  const r = devAgreement(it, '2026-11-02'), pack = packById(it.kind === 'pack' ? it.key.slice(5) : it.kind === 'cycle' ? 'road' : 'offshore-oil-gas');
  const v = validate(r);
  ok(Array.isArray(v) && v.length === 0, it.code + ': valid CT01');
  ok(pack && r.agreement.form === pack.contracts[0] && r.sample === true, it.code + ': form ' + r.agreement.form + ' is the pack default, labelled sample');
  ok(r.agreement.commencementDate === '2026-11-02' && r.milestones[0].contractDate === '2027-11-02', it.code + ': dates follow the start');
}
const p = withDevAgreement({ activities: [] }, items[0], '2026-11-02'), keep = { ext: { F189: { x: 1 } } };
ok(p.ext.F189.agreement && withDevAgreement(keep, items[0], '2026-11-02') === keep, 'existing agreement is kept');
console.log(fails ? fails + ' FAILED' : 'contract dev: all pass'); process.exit(fails ? 1 : 0);
