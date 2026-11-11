// Deterministic synthetic sample generator for CLAIMS cluster tutorial workflows.
// Usage: node scripts/tutorials/make-samples-claims.mjs (from app/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeXlsx } from '../../src/analysis/quality/xlsx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../public/samples/tutorials/claims');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. claims-01-delay-letter.txt: Letter stating delay event and affected activity
const letter01 = `Date: 3 February 2025
Subject: Late access to Area B

Dear Sir,
Access to Area B was delayed from 20/01/2025 to 31/01/2025 by the Employer, holding up activity A3 (Site clearing) for 9 working days.
Under Clause 20.1 we give notice of delay and request an Extension of Time.
Yours faithfully,
Contractor Lead
`;
fs.writeFileSync(path.join(OUT_DIR, 'claims-01-delay-letter.txt'), letter01, 'utf8');

// 2. claims-03-site-instruction.txt: Site instruction with delay event details
const si03 = `Site Instruction SI-014
Date: 12 August 2024
Subject: Exceptional ground condition in Zone B

To the Contractor:
Proceed with rock breaking in Zone B. Bulk excavation zone B (activity A5) is suspended for 6 working days.
Engineer Representative
`;
fs.writeFileSync(path.join(OUT_DIR, 'claims-03-site-instruction.txt'), si03, 'utf8');

// 3. claims-04-conditions.txt: Contract conditions with notice periods and key dates
const cond04 = `Conditions of Contract (synthetic sample)
Date: 3 June 2024
Clause 20.1 Notice of claims. The Contractor shall give notice to the Engineer within 28 days of becoming aware of the event.
If the Contractor fails to give notice within 28 days, the Time for Completion shall not be extended and the Contractor shall not be entitled to additional payment.
Within 42 days of becoming aware of the event the Contractor shall send a fully detailed claim.
Clause 8.2 Key dates.
Key Date 1: Steel frame A complete by 30/08/2024.
Milestone 2: Roof covering complete by 4 October 2024.
Taking-Over of the Works shall be achieved by 30/10/2024 (Clause 10.1).
Clause 8.7 Delay damages for the Works: GBP 15,000 per day, capped at GBP 500,000.
`;
fs.writeFileSync(path.join(OUT_DIR, 'claims-04-conditions.txt'), cond04, 'utf8');

// 4. claims-13-contract.txt: Contract terms for LDs vs acceleration
const contract13 = `Contract Agreement (synthetic sample)
Clause 8.7 Delay damages for the Works: GBP 15,000 per working day, capped at GBP 500,000.
Clause 10.1 Taking-Over of the Works shall be achieved by 30/10/2024.
`;
fs.writeFileSync(path.join(OUT_DIR, 'claims-13-contract.txt'), contract13, 'utf8');

// 5. claims-15-risk-register.xlsx: Schedule risk register workbook
const reg15 = writeXlsx([{
  name: 'Register',
  rows: [
    ['Project risk register'],
    ['Risk ID', 'Risk Title', 'Likelihood (%)', 'Min (days)', 'Most likely (days)', 'Max (days)', 'Affected activities', 'Risk Owner'],
    ['R-01', 'Late steel', '40', '2', '4', '8', 'A14', 'QS'],
    ['R-02', 'Permit delay', '30%', '1', '2', '5', 'Site clearing', 'PM'],
    ['R-03', 'Ground conditions', '50', '3', '5', '10', 'A4', 'CM'],
    ['R-04', 'Crane breakdown', '20', '2', '4', '6', 'A5', 'PE'],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'claims-15-risk-register.xlsx'), Buffer.from(reg15));

// 6. claims-18-metocean.csv: Metocean weather series
const rows18 = ['Date,Hs (m)'];
for (let d = 1; d <= 20; d++) {
  const dt = `2024-07-${String(d).padStart(2, '0')}`;
  const hs = d === 6 || d === 7 ? '2.0' : '1.0';
  rows18.push(`${dt},${hs}`);
}
fs.writeFileSync(path.join(OUT_DIR, 'claims-18-metocean.csv'), rows18.join('\n') + '\n', 'utf8');

// 7. claims-19-labour-hours.xlsx: Measured mile production workbook
const mile19 = writeXlsx([{
  name: 'Weekly',
  rows: [
    ['Week', 'Quantity (m3)', 'Labour hours', 'Impacted'],
    ['W1', '100', '50', 'no'],
    ['W2', '120', '60', 'no'],
    ['W3', '80', '60', 'yes'],
    ['W4', '90', '90', 'yes'],
  ],
}]);
fs.writeFileSync(path.join(OUT_DIR, 'claims-19-labour-hours.xlsx'), Buffer.from(mile19));

console.log('CLAIMS synthetic samples generated in ' + OUT_DIR);
