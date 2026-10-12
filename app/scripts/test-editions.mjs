// W-58 editions (EDN-001/002/004/007): the pure model in workspace/logic/editions.js. Every expected value is worked out by hand.
// Run from app/: node scripts/test-editions.mjs
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.js';
import * as E from '../src/workspace/logic/editions.js';
import { EDITION_MATRIX } from '../src/workspace/logic/plansView.js';
import { tr } from '../src/i18n/index.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mk = (k, extra = {}) => ({ name: 'P', activities: Array.from({ length: k }, (_, i) => ({ id: 'A' + (i + 1), name: 'Act ' + (i + 1), dur: 5, ...extra })) });
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

// defaults and cleaning: the default edition is 'open' = no behaviour change
eq(E.DEFAULTS, { edition: 'open', cap: 40, progressEntry: false });
eq(E.clean(null), E.DEFAULTS);
eq(E.clean({ edition: 'nope', cap: 'x' }), E.DEFAULTS);
eq(E.clean({ edition: 'free', cap: 12.4 }).cap, 12);
eq(E.clean({ cap: 0 }).cap, 1);
eq(E.clean({ cap: 9999999 }).cap, 100000);
eq(E.clean({ edition: 'viewer', progressEntry: true }), { edition: 'viewer', cap: 40, progressEntry: true });
eq(E.EDITIONS, ['open', 'free', 'viewer', 'pro', 'standard', 'lite']);

// persistence: write merges, a damaged record reads as the defaults, a refused write still returns the values
const st = store();
eq(E.readEdition(st), E.DEFAULTS);
eq(E.writeEdition(st, { edition: 'free' }).edition, 'free');
eq(E.writeEdition(st, { cap: 5 }), { edition: 'free', cap: 5, progressEntry: false });
eq(E.readEdition(st).cap, 5);
st.setItem(E.KEY, '{broken');
eq(E.readEdition(st), E.DEFAULTS);
eq(E.writeEdition({ getItem: () => null, setItem() { throw new Error('quota'); } }, { edition: 'free' }).edition, 'free');
eq(E.readEdition(null), E.DEFAULTS);

// cap: only the free edition has one
eq(E.capOf({ edition: 'free', cap: 40 }), 40);
eq(E.capOf({ edition: 'open', cap: 40 }), null);
eq(E.capOf({ edition: 'pro', cap: 40 }), null);

// edit under a cap of 3 (every activity counts, a milestone too: dur 0)
const free3 = E.clean({ edition: 'free', cap: 3 });
eq(E.checkEdit(free3, mk(2), mk(3)), { ok: true });
let r = E.checkEdit(free3, mk(3), mk(4));
eq([r.ok, r.code, r.cap, r.count], [false, 'cap', 3, 4]);
const ms = mk(3); ms.activities.push({ id: 'M1', name: 'Done', dur: 0 });
eq(E.checkEdit(free3, mk(3), ms).code, 'cap'); // ASSUMED: milestones count
// an over-limit file: no edit that keeps it over, deleting is allowed (delete to fit)
r = E.checkEdit(free3, mk(5), mk(5));
eq([r.ok, r.code, r.count], [false, 'cap', 5]);
eq(E.checkEdit(free3, mk(5), mk(4)), { ok: true });
eq(E.checkEdit(free3, mk(5), mk(3)), { ok: true });
// other editions and the default never refuse a growing project
for (const e of ['open', 'pro', 'standard', 'lite']) eq(E.checkEdit(E.clean({ edition: e, cap: 3 }), mk(3), mk(500)), { ok: true }, e);
// a first load (no project before) counts as 0
eq(E.checkEdit(free3, null, mk(3)), { ok: true });
eq(E.checkEdit(free3, null, mk(4)).code, 'cap');

// Free Viewer: nothing changes, except progress when enabled
const view = E.clean({ edition: 'viewer' }), viewP = E.clean({ edition: 'viewer', progressEntry: true });
const base = mk(2);
base.activities[0].p6 = { phys: 10, wbs: 'X' };
const clone = () => JSON.parse(JSON.stringify(base));
eq(E.checkEdit(view, base, clone()), { ok: true }, 'no change is no edit');
const prog = clone(); prog.activities[0].pct = 40; prog.activities[0].status = 'Active'; prog.activities[0].actStart = 3; prog.activities[1].remain = 2; prog.activities[0].p6.phys = 40; prog.dataDate = 7;
eq(E.checkEdit(view, base, prog).code, 'viewer');
eq(E.checkEdit(viewP, base, prog), { ok: true });
const rename = clone(); rename.activities[0].name = 'x';
eq(E.checkEdit(viewP, base, rename).code, 'viewer');
const dur = clone(); dur.activities[1].dur = 9;
eq(E.checkEdit(viewP, base, dur).code, 'viewer');
const p6 = clone(); p6.activities[0].p6.wbs = 'Y';
eq(E.checkEdit(viewP, base, p6).code, 'viewer');
eq(E.checkEdit(viewP, base, mk(3)).code, 'viewer', 'add');
eq(E.checkEdit(viewP, base, mk(1)).code, 'viewer', 'delete');
const proj = clone(); proj.name = 'Other';
eq(E.checkEdit(viewP, base, proj).code, 'viewer', 'project field');
const swap = clone(); swap.activities.reverse();
eq(E.checkEdit(viewP, base, swap).code, 'viewer', 'reorder');
// progress made before is not a violation: the diff only looks at before vs after
eq(E.progressOnly(base, prog), true);
eq(E.progressOnly(base, rename), false);

// save: the viewer saves only with progress entry on; a free project over its cap does not save
eq(E.checkSave(view, mk(2)).code, 'viewer_save');
eq(E.checkSave(viewP, mk(2)), { ok: true });
r = E.checkSave(free3, mk(4));
eq([r.ok, r.code, r.cap, r.count], [false, 'cap', 3, 4]);
eq(E.checkSave(free3, mk(3)), { ok: true });
eq(E.checkSave(E.DEFAULTS, mk(500)), { ok: true });
eq(E.checkSave(free3, null), { ok: true });

// feature flags: the F37 matrix columns pro, plus (= Standard, ASSUMED), desktop, lite
const col = { pro: 0, standard: 1, lite: 3 };
for (const [ed, i] of Object.entries(col)) for (const row of EDITION_MATRIX) eq(E.featureOn(E.clean({ edition: ed }), row.id), row.flags[i], ed + ' ' + row.id);
eq(E.featureOn(E.clean({ edition: 'lite' }), 'crews'), false);
eq(E.featureOn(E.clean({ edition: 'pro' }), 'optimisation'), true);
eq(E.featureOn(E.clean({ edition: 'standard' }), 'optimisation'), false);
for (const ed of ['open', 'free', 'viewer']) eq(E.featureOn(E.clean({ edition: ed }), 'optimisation'), true, ed);
eq(E.featureOn(E.clean({ edition: 'lite' }), 'not-a-flag'), true, 'unknown flag stays on');

// refusal text: named cap and delete-to-fit; resolved in the active language
const t1 = E.refusalText({ ok: false, code: 'cap', cap: 3, count: 4 });
ok(t1.includes('3') && !t1.startsWith('ws.ed.'), t1);
for (const c of ['viewer', 'viewer_save']) ok(!E.refusalText({ ok: false, code: c }).startsWith('ws.ed.'), c);
eq(E.refusalText({ ok: true }), '');
ok(tr('ws.ed.banner_cap', { cap: 3, n: 5 }).includes('5'), 'banner text');

// installed edition, read from a storage: refusal strings for the hooks (null when allowed)
const s2 = store(); E.writeEdition(s2, { edition: 'free', cap: 3 });
eq(E.editRefusal(mk(3), mk(3), s2), null);
ok(E.editRefusal(mk(3), mk(4), s2).includes('3'));
eq(E.editRefusal(mk(3), mk(400), store()), null);
eq(E.saveRefusal(mk(4), s2) !== null, true);
eq(E.saveRefusal(mk(4), store()), null);
// banner: Free Viewer always, a free project only when over its cap
ok(E.bannerText(view, mk(1)).includes('Viewer'));
ok(E.bannerText(viewP, mk(1)).includes('progress'));
eq(E.bannerText(free3, mk(3)), null);
ok(E.bannerText(free3, mk(5)).includes('5') && E.bannerText(free3, mk(5)).includes('3'));
eq(E.bannerText(E.DEFAULTS, mk(500)), null);
console.log('test-editions: ' + n + ' checks passed');
