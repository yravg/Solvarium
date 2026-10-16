// Help wave E1 (Earned Value, help idh_costanal, audit 413): the indicator formulas as the Spider help states them.
//   VAC% = VAC / EAC x 100    TCPI = (BAC - BCWP) / (EAC - ACWP) x 100    PSc = BCWS / BAC x 100 (percent scheduled)    PSp = BCWP / BAC x 100 (percent performed)
// Hand-computed: BAC 1,000, BCWS 500, BCWP 460, ACWP 470 -> CPI 460/470, PF 470/460, EAC = 470 + 540 x 470/460 = 1,021.739, VAC = -21.739,
// VAC% = -21.739 / 1,021.739 = -2.1277 %, TCPI = 540 / 551.739 = 0.97872 (= CPI while PF = 1/CPI), PSc 50 %, PSp 46 %. With PF typed as 1: EAC 1,010, TCPI 540 / 540 = 1.
// Usage: node scripts/test-help-e1-eva.mjs   (npm run test:help-e1-eva)
import assert from 'node:assert/strict';
import { indicators } from '../src/workspace/logic/eva.js';

let n = 0; const near = (a, b, m, tol = 1e-9) => { assert.ok(a != null && Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const base = { bac: 1000, bcws: 500, bcwp: 460, acwp: 470 };
const i = indicators(base);
near(i.eac, 470 + 540 * 470 / 460, 'EAC = ACWP + PF x (BAC - BCWP)', 1e-4);
near(i.vacPct, (1000 - i.eac) / i.eac, 'VAC% is VAC over EAC');
near(i.tcpi, 540 / (i.eac - 470), 'TCPI is (BAC - BCWP) / (EAC - ACWP)');
near(i.tcpi, 460 / 470, 'with PF = 1 / CPI the TCPI equals the CPI', 1e-9);
near(i.psc, 0.5, 'PSc percent scheduled = BCWS / BAC'); near(i.psp, 0.46, 'PSp percent performed = BCWP / BAC');
const j = indicators({ ...base, pf: 1 });
near(j.eac, 1010, 'a typed PF of 1: EAC 1,010'); near(j.tcpi, 1, 'TCPI = 540 / 540'); near(j.vacPct, -10 / 1010, 'VAC% -10 / 1,010');
const z = indicators({ bac: 1000, bcws: 500, bcwp: 460, acwp: 0 });
assert.equal(z.tcpi, null); assert.equal(z.vacPct, null); n += 2; // without actual cost there is no forecast
console.log('help-e1-eva: ' + n + ' checks passed');
