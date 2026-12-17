// Contract tab Agreement + Milestones (CT-07): the sample agreement seed. Synthetic data, hand-checked against forms.js / scheduleReq.js.
import { makeAgreement } from '../src/analysis/contract/seed.js';
import { validate } from '../src/analysis/contract/model.js';
import { INDUSTRY_PACKS, CONTRACTS } from '../src/agent/industry/index.js';
import { formFor } from '../src/analysis/contract/forms.js';
import { readFileSync } from 'fs';
import { ldSheetRows } from '../src/analysis/contract/sheet.js';
import S from '../src/i18n/ws/contractAgreement.json' with { type: 'json' };

let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

// default pack: offshore, form epci-lstk (first of the pack's contracts)
let a = makeAgreement();
eq('default form', a.agreement.form, 'epci-lstk');
eq('sample flag and synthetic parties', [a.sample, a.agreement.parties], [true, { employer: 'Employer (sample)', contractor: 'Contractor (sample)' }]);
eq('valid record', validate(a), []);
eq('A scope, B price, C schedule exhibits', a.exhibits.map((e) => [e.letter, e.role]), [['A', 'scope'], ['B', 'price'], ['C', 'schedule']]);
eq('Exhibit A items come from the pack', a.exhibitA.items.length >= 6 && a.exhibitA.items[0].id.startsWith('A-offshore-oil-gas-'), true);
eq('one completion milestone, day unit', [a.milestones.map((m) => [m.id, m.type]), a.ld.rateUnit], [[['M-COMP', 'completion']], 'day']);
eq('EPCI notice periods empty (form states none)', [a.noticePeriods.delayNoticeDays, a.noticePeriods.detailedClaimDays], [undefined, undefined]);
eq('schedule requirement defaults', [a.scheduleReq.baselineDueDays, a.scheduleReq.updateInterval, a.scheduleReq.floatOwner], [60, 'monthly', 'silent']);

// FIDIC 2017: notice 28 / 84 calendar days, LD clause 8.8, edition
a = makeAgreement({ packId: 'road' });
eq('road -> FIDIC Red 2017', [a.agreement.form, a.agreement.edition, a.ld.ldClauseRef], ['fidic-red-2017', '2017', '8.8']);
eq('FIDIC notice 28 / 84, time bar', [a.noticePeriods.delayNoticeDays, a.noticePeriods.detailedClaimDays, a.noticePeriods.timeBar], [28, 84, true]);
eq('FIDIC schedule requirement 28 days', a.scheduleReq.baselineDueDays, 28);
// NEC4: 8 weeks -> 56 days, 3 weeks -> 21
a = makeAgreement({ packId: 'rail' });
eq('NEC4 weeks stored as days', [a.noticePeriods.delayNoticeDays, a.noticePeriods.detailedClaimDays], [56, 21]);
// explicit form wins over pack default
a = makeAgreement({ packId: 'building', formId: 'aia-a201-2017' });
eq('explicit form', a.agreement.form, 'aia-a201-2017');
// unknown ids fall back, never throw
eq('unknown pack falls back to default', makeAgreement({ packId: 'nope' }).agreement.form, 'epci-lstk');
eq('unknown form is kept blank-safe', makeAgreement({ formId: 'zzz' }).agreement.form, 'zzz');
// every pack and every library form yields a valid record
eq('every pack valid', INDUSTRY_PACKS.every((p) => validate(makeAgreement({ packId: p.id })).length === 0), true);
eq('every library form valid', CONTRACTS.every((c) => validate(makeAgreement({ formId: c.id })).length === 0), true);
eq('independent copies', (() => { const x = makeAgreement(), y = makeAgreement(); x.exhibits.push({}); return y.exhibits.length; })(), 3);
eq('forms row exists for default', !!formFor(makeAgreement().agreement.form), true);
const b = makeAgreement({ packId: 'road', sample: false });
eq('real create: blank facts, form defaults kept, valid', [b.sample, b.agreement.parties, b.agreement.contractPrice, b.agreement.form, b.milestones, b.noticePeriods.delayNoticeDays, validate(b)], [undefined, { employer: '', contractor: '' }, undefined, 'fidic-red-2017', [], 28, []]);
// strings: every key has English and Indonesian, section namespace
eq('strings both languages, same keys', [Object.keys(S.en).filter((k) => !k.startsWith('ws.ct.') || !S.en[k] || !S.id[k]), Object.keys(S.en).length === Object.keys(S.id).length], [[], true]);

// every key the two section files ask for exists (literal k('x') and the known dynamic families)
const used = [];
for (const [file, ns] of [['Agreement', 'agreement'], ['Milestones', 'milestones']]) {
  const src = readFileSync(new URL(`../src/workspace/windows/contract/${file}.jsx`, import.meta.url), 'utf8');
  for (const m of src.matchAll(/k\('([a-z_.\-]+)'/g)) if (!m[1].endsWith('_') && !m[1].endsWith('.')) used.push(`ws.ct.${ns}.${m[1]}`);
  for (const m of src.matchAll(/t\('ws\.ct\.(agreement|milestones)\.([a-z_]+)'/g)) used.push(`ws.ct.${m[1]}.${m[2]}`);
}
const dyn = (ns, pre, list) => list.map((x) => `ws.ct.${ns}.${pre}${x}`);
used.push(...dyn('agreement', 'col_', ['ltr', 'role', 'x_title', 'rev', 'date', 'file']), ...dyn('agreement', 'role.', ['scope', 'price', 'schedule', 'other']), ...dyn('agreement', 'v.', ['required', 'date', 'number', 'enum']),
  ...dyn('milestones', 'col_', ['id', 'name', 'type', 'contract', 'revised', 'activity', 'rate', 'unit', 'cap', 'refs', 'status']), ...dyn('milestones', 'type.', ['completion', 'section', 'key date', 'mechanical', 'sail-away', 'other']), ...dyn('milestones', 'unit.', ['day', 'week']));
eq('every used key exists', [...new Set(used)].filter((key) => !S.en[key]), []);
// CT-09 LD sheet: agreement block, LD block, one line per milestone
const sh = ldSheetRows(makeAgreement({ packId: 'road' }), [{ id: 'M1', name: 'Completion', contractDate: '2025-07-15', rate: 1000, rateUnit: 'day', cap: 8000, ldStatus: 'draft' }]);
eq('LD sheet: milestone line', sh[sh.length - 1], ['M1', 'Completion', '', '2025-07-15', '', '', '', 1000, 'day', 8000, '', 'draft']);
eq('LD sheet: blocks', sh.filter((r) => r.length === 1).map((r) => r[0]), ['Agreement', 'LD terms', 'Milestones']);
eq('LD sheet: empty record still has the blocks', ldSheetRows(null, null).filter((r) => r.length === 1).length, 3);
if (fail) { console.log(`${fail} FAILED`); process.exit(1); }
console.log('all passed');
