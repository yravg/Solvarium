#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const engineDir = path.join(repoRoot, 'engine-rs');

function runCargo(args, label) {
  const res = spawnSync('cargo', args, {
    cwd: engineDir,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.status !== 0) {
    console.error(`[FAIL] ${label} (exit ${res.status})`);
    if (res.stdout) console.error(res.stdout.slice(-2000));
    if (res.stderr) console.error(res.stderr.slice(-2000));
    process.exit(1);
  }
  return res.stdout || '';
}

const outXer = runCargo(
  [
    'test',
    '--release',
    '-p',
    'solvarium-xer',
    '--test',
    'slv_roundtrip_hardening',
    '--',
    '--nocapture',
  ],
  'solvarium-xer slv_roundtrip_hardening',
);

runCargo(
  ['test', '--release', '-p', 'solvarium-io', 'import_check::tests', '--quiet'],
  'solvarium-io import_check malformed-input tests',
);

runCargo(
  ['test', '--release', '-p', 'solvarium-sprj', 'truncated_sprj_payloads', '--quiet'],
  'solvarium-sprj truncated payload tests',
);

const benches = [];
for (const line of outXer.split(/\r?\n/)) {
  const idx = line.indexOf('BENCH_JSON:');
  if (idx !== -1) {
    benches.push(JSON.parse(line.slice(idx + 'BENCH_JSON:'.length)));
  }
}

if (benches.length < 2) {
  console.error('[FAIL] Expected 1,000+ and 5,000+ activity benchmark entries, got:', benches);
  process.exit(1);
}

for (const b of benches) {
  if (b.silentDrops !== 0) {
    console.error(`[FAIL] Silent field drops detected for ${b.activities} activities:`, b);
    process.exit(1);
  }
}

const has1k = benches.some((b) => b.activities >= 1000 && b.activities < 5000);
const has5k = benches.some((b) => b.activities >= 5000);
if (!has1k || !has5k) {
  console.error('[FAIL] Missing 1,000+ or 5,000+ benchmark coverage:', benches);
  process.exit(1);
}

console.log('PASS: Parity Swarm #28 Rust .slv & IO round-trip hardening + scale gate');
for (const b of benches) {
  console.log(
    `  ${b.activities} acts (${b.relationships} links, ${b.slvBytes} B .slv): ` +
      `SLV enc=${b.slvEncodeMs}ms dec=${b.slvDecodeMs}ms | ` +
      `XER exp=${b.xerExportMs}ms parse=${b.xerParseMs}ms | ` +
      `P6XML exp=${b.p6xmlExportMs}ms parse=${b.p6xmlParseMs}ms | ` +
      `MSPDI exp=${b.mspdiExportMs}ms parse=${b.mspdiParseMs}ms | silentDrops=${b.silentDrops}`,
  );
}
