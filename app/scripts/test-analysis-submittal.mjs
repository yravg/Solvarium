// Submittal gate suite (T-57-06): scheme scores → disposition and deficiency list. Usage: npm run test:submittal
import * as E from '../src/engine/engine.js';
import { runHealth } from '../src/agent/dcma.js';
import { scoreSubmission, deficiencyCsv, deficiencyMd, deficiencyText, DEFAULT_GATES, submittalStore, submittalRecord, checkGates, SUBMITTAL_CAP } from '../src/analysis/reports/portfolio.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = E.datasets.construction(), f0 = runHealth(P, E.solveCPM(P));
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
{ const tx = deficiencyText(hs, { name: 'X', rev: 'r1' }); ok(/^Deficiencies · X · r1/.test(tx) && tx.split('\n')[3].startsWith('[Hard stop]') && /IDs: A1 A2 .* \+4/.test(tx) && !/[|*]/.test(tx), 'plain-text copy: hard stop first, IDs, no Markdown marks (' + tx.length + ' characters)'); }
ok(/\*\*Hard stop\*\*/.test(md) && md.split('\n').filter(l => l.startsWith('| ')).length === hs.deficiencies.length + 1, 'Markdown table: one row per deficiency, hard stop tagged');

console.log('stored records');
{ const m = {}, st = submittalStore({ getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } });
  const rec = submittalRecord({ rev: 'Update 3', file: 'u3.xer', received: '01/10/2026 09:00', res: hs });
  ok(rec.id && rec.scheme === DEFAULT_GATES.name && rec.disposition === 'Return' && rec.res.deficiencies[0].hardStop && 'threshold' in rec.res.deficiencies[0], 'submittal record keeps file, scheme, score, disposition and the deficiency records');
  for (let i = 0; i < SUBMITTAL_CAP + 3; i++) st.add('p1', { ...rec, id: 'x' + i });
  ok(st.list('p1').length === SUBMITTAL_CAP && st.list('p1')[0].id === 'x' + (SUBMITTAL_CAP + 2) && st.list('p2').length === 0, `newest first, ${SUBMITTAL_CAP} kept per project, projects kept apart`);
  ok(st.gates('p1') === DEFAULT_GATES && /minimum score/.test(st.saveGates('p1', { ...DEFAULT_GATES, minScore: 140 }).error) && /unknown hard-stop/.test(checkGates({ ...DEFAULT_GATES, hardStops: [{ check: 'nope' }] })) && st.gates('p1') === DEFAULT_GATES, 'gate rule set: defaults until saved; invalid sets refused and not stored');
  const mine = { name: 'contract B', minScore: 80, hardStops: [{ check: 'dcma-leads', label: 'leads' }], categoryMin: { logic: 90 } };
  ok(st.saveGates('p1', mine).ok && st.gates('p1').minScore === 80 && scoreSubmission(pass, st.gates('p1')).disposition === 'Pass', 'a saved rule set reads back and scores');
  ok(submittalStore({ getItem: () => null, setItem: () => { throw new Error('quota'); } }).add('p', rec) === null, 'full storage → add reports null'); }

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ submittal suite passed');
process.exit(fails ? 1 : 0);
