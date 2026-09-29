// Submittal gate suite (T-57-06): scheme scores → disposition and deficiency list. Usage: npm run test:submittal
import * as E from '../src/engine/engine.js';
import { runDcma } from '../src/agent/dcma.js';
import { scoreSubmission, deficiencyCsv, deficiencyMd, DEFAULT_GATES } from '../src/analysis/reports/portfolio.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = E.datasets.construction(), f0 = runDcma(P, E.solveCPM(P));
const pass = f0.map(f => ({ ...f, status: 'pass' }));
const set = (id, patch) => pass.map(f => (f.id === id ? { ...f, ...patch } : f));

console.log('dispositions');
ok(scoreSubmission(pass).disposition === 'Pass' && scoreSubmission(pass).deficiencies.length === 0, 'all checks pass → Pass, no deficiencies');
const ids = Array.from({ length: 14 }, (_, i) => 'A' + (i + 1));
const hs = scoreSubmission(set('dcma-negative-float', { status: 'fail', ids, metric: 14, threshold: 0 }).map(f => (f.id === 'dcma-fs-only' ? { ...f, status: 'warn' } : f)));
ok(hs.score >= DEFAULT_GATES.minScore && hs.disposition === 'Return' && /negative float/.test(hs.deciding), `hard-stop fail returns even at score ${hs.score} ≥ ${DEFAULT_GATES.minScore}`);
ok(scoreSubmission(pass.map(f => (/duration/.test(f.id) ? { ...f, status: 'fail' } : f))).disposition === 'Conditional', 'category minimum missed → Conditional');
ok(scoreSubmission(pass.map(f => (f.id.startsWith('dcma-') && !DEFAULT_GATES.hardStops.some(h => h.check === f.id) ? { ...f, status: 'fail' } : f))).disposition === 'Return', 'score under the minimum → Return');

console.log('deficiency list');
const d0 = hs.deficiencies[0];
ok(d0.hardStop && hs.deficiencies.slice(1).every(d => !d.hardStop), 'hard stop listed first');
ok(d0.threshold === 0 && d0.value === 14, 'line carries the threshold and the measured value');
ok(d0.ids.length === 10 && d0.more === 4, 'at most 10 example IDs, with the rest counted');
const csv = deficiencyCsv(hs, { name: 'X', rev: 'r1' }), md = deficiencyMd(hs, { name: 'X', rev: 'r1' });
ok(/Threshold,Measured/.test(csv) && /A1 A2 .* \+4/.test(csv), 'CSV has threshold, measured and IDs');
ok(/\*\*Hard stop\*\*/.test(md) && md.split('\n').filter(l => l.startsWith('| ')).length === hs.deficiencies.length + 1, 'Markdown table: one row per deficiency, hard stop tagged');

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ submittal suite passed');
process.exit(fails ? 1 : 0);
