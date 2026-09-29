// Progress rounds in the Projects store. Usage: node scripts/test-analysis-progress.mjs
import * as E from '../src/engine/engine.js';
import { assignLeads, leadOf, roundRecord, proposalRecord, LEAD_STATUS } from '../src/analysis/reports/progressStore.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const project = E.datasets.construction();

console.log('T-58-05 round, lead and proposal schema');
const wbsList = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
const leads = assignLeads({ [wbsList[0]]: 'Civils', [wbsList[1]]: 'Civils', [wbsList[2]]: 'MEP' }, { dueDate: '2024-10-20' });
ok(leads.length === 2 && leads[0].wbs.length === 2 && leads.every(l => l.status === 'not-sent' && l.dueDate === '2024-10-20'), 'one lead per discipline, Not sent, WBS prefixes grouped');
const r = roundRecord({ dataDate: '2024-10-15', leads, at: '2026-09-29T10:00:00Z' });
ok(r.status === 'open' && r.acceptedCid === null && r.leads.length === 2 && r.leads[0].wbs !== leads[0].wbs, 'round record: open, own copy of leads');
const a = project.activities.find(x => x.wbs === wbsList[2]);
ok(leadOf(r, a).discipline === 'MEP' && leadOf(r, { wbs: 'ZZ' }) === null, 'activity maps to its discipline lead by WBS');
ok(throws(() => roundRecord({ dataDate: '15/10/2024', leads }), /yyyy-mm-dd/) && throws(() => roundRecord({ dataDate: '2024-10-15', leads: [] }), /lead/), 'bad date or no leads refused');
const pr = proposalRecord(1, 2, { id: a.id, name: a.name, now: 0, prop: 40, var: 40 }, 'mep.csv', 't');
ok(pr.state === 'staged' && pr.actId === a.id && pr.roundId === 1 && LEAD_STATUS.length === 4, 'proposal record staged with its round and lead');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
