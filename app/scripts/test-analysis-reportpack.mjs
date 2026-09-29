// F37 report pack: source block, manifest, recent exports. Usage: node scripts/test-analysis-reportpack.mjs
import { sourceBlock, checkSource, sourceRows, sourceHtml, sourceMd, manifest, recentExports, parityLabel, RECENT_CAP, MANIFEST_SCHEMA } from '../src/analysis/reports/manifest.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const meta = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00' };

console.log('T-59-04 source block');
const sb = sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ['A1', 'A2', 'A1'], now: T(2026, 9, 29, 10, 12) });
ok(checkSource(sb) === null && sb.projectCode === 'RIV30' && sb.revision === 'Update 2' && sb.parity === 'Passed' && sb.generated === '29/09/2026 10:12' && sb.activityIds.join() === 'A1,A2', 'block: project code, revision, data date, parity, generated, activity IDs (deduplicated)');
ok(parityLabel({ state: 'failed' }) === 'Failed' && parityLabel(null) === 'Not run' && parityLabel({ state: 'idle' }) === 'Not run', 'parity reads Passed, Failed or Not run');
ok(/no revision/.test(checkSource({ ...sb, revision: '' })) && /parity/.test(checkSource({ ...sb, parity: 'ok' })), 'incomplete block refused');
ok(sourceRows(sb).length === 6 && /<th>Parity<\/th><td>Passed<\/td>/.test(sourceHtml(sb)) && /\*\*Activity IDs:\*\* A1 A2/.test(sourceMd(sb)), 'rendered as sheet rows, HTML table and Markdown');

console.log('T-59-04 manifest');
const mf = manifest(sb, [{ report: 'exec', name: 'riv-summary.html' }, { report: 'risk', ok: false, error: 'Run a Monte Carlo simulation first' }]);
ok(mf.schema === MANIFEST_SCHEMA && mf.revision === 'Update 2' && mf.parity === 'Passed' && /^SchedMate /.test(mf.version), 'manifest: revision, parity, version');
ok(mf.files[0].ok && mf.files[0].name === 'riv-summary.html' && !mf.files[1].ok && mf.files[1].error === 'Run a Monte Carlo simulation first' && mf.files[1].name === null, 'files listed; a failed report named with its reason');

console.log('T-59-04 recent exports');
const st = mem(); const re = recentExports(st);
ok(re.list().length === 0, 'empty at first');
re.add({ report: 'exec', name: 'a.html', revision: 'Update 2', parity: 'Passed', at: '2026-09-29T10:00:00Z' });
re.add({ report: 'risk', ok: false, error: 'no run', at: '2026-09-29T10:01:00Z' });
const l = recentExports(st).list();
ok(l.length === 2 && l[0].report === 'risk' && l[0].ok === false && l[1].name === 'a.html', 'newest first, survives a new reader, failures kept with reason');
for (let i = 0; i < 30; i++) re.add({ report: 'exec', name: i + '.html' });
ok(re.list().length === RECENT_CAP && re.list()[0].name === '29.html', 'capped at ' + RECENT_CAP);
ok(recentExports({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } }).add({ report: 'exec' }).length === 1, 'blocked storage: no throw');
st.setItem('schedmate.reports.recent', '{bad'); ok(re.list().length === 0, 'corrupt value reads as empty');
ok(re.clear().length === 0 && re.list().length === 0, 'clear');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
