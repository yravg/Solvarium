// Portfolio suite: snapshot shape and values (src/portfolio/schema.js, portfolioRow). Usage: npm run test:portfolio
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { portfolioRow } from '../src/analysis/reports/portfolio.js';
import { SNAPSHOT_FIELDS, TREND_MAX, makeSnapshot, failedSnapshot, checkSnapshot } from '../src/portfolio/schema.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const load = async (st, row) => Promise.all(row.cutoffs.map(async c => ({ cutoff: c, ...(await st.loadVersion(c.id)) })));

const st = createStore({ E, storage: mem() });
const pr = await st.createProject({ project: E.datasets.construction(), code: 'RIV', name: 'Riv', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
const p2 = E.datasets.construction(); p2.activities = p2.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a));
await st.saveVersion(pr.cutoffs[0].id, { project: p2, startDate: '2024-07-01' });
const row = (await st.projects()).find(r => r.id === pr.id);

console.log('snapshot shape');
const snap = portfolioRow(E, row, await load(st, row), null);
ok(SNAPSHOT_FIELDS.every(k => k in snap) && checkSnapshot(snap) === null, 'portfolioRow returns every snapshot field and passes checkSnapshot');
ok(snap.code === 'RIV' && snap.version.label === 'Update 2' && /^\d{4}-\d{2}-\d{2}$/.test(snap.version.dataDate) && snap.updatedAt === row.updated_at, 'code, latest version with its data date, last update');
ok(snap.score >= 0 && snap.score <= 100 && snap.trend.length === 2 && snap.slipWd > 0 && ['red', 'amber', 'green'].includes(snap.rag), `score ${snap.score}, trend of 2, slip ${snap.slipWd} wd, ${snap.rag}`);
ok(snap.next && snap.next.id && /^\d{4}-/.test(snap.next.date), 'next milestone with a date: ' + (snap.next && snap.next.id));
ok(snap.p80 === null && snap.exposure === null, 'no simulation → P80 and exposure null');
const sim = portfolioRow(E, row, await load(st, row), { p80: '2024-12-12', exposure: 5 });
ok(sim.p80 === '2024-12-12' && sim.exposure === 5 && checkSnapshot(sim) === null, 'with a simulation → P80 and exposure carried');
ok(makeSnapshot({ trend: [1, 2, 3, 4, 5, 6, 7, 8] }).trend.join() === '3,4,5,6,7,8' && TREND_MAX === 6, 'trend keeps the last ' + TREND_MAX);

console.log('refused shapes');
const f = failedSnapshot(row, 'bad file');
ok(f.error === 'bad file' && f.score === null && f.name === 'Riv' && checkSnapshot(f) === null, 'failed snapshot: name and error, no figures');
ok(/score/.test(checkSnapshot({ ...snap, score: 140 })) && /data date/.test(checkSnapshot({ ...snap, version: { dataDate: 'soon' } })) && /exposure/.test(checkSnapshot({ ...snap, exposure: 3 })) && /missing/.test(checkSnapshot({ name: 'x' })), 'bad score, data date, exposure without P80 and missing fields are named');

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ portfolio suite passed');
process.exit(fails ? 1 : 0);
