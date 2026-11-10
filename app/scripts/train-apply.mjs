#!/usr/bin/env node
// Snapshot tracked agent files into the next live-train version.
// Usage:
//   node scripts/train-apply.mjs snapshot --summary "..." --source planlab-videos --learned-from "a,b,c"
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_TRACKED, APP_ROOT, snapshotFiles, getManifest, getAutoApply, setAutoApply,
} from '../src/agent/liveTrain.js';
import { checkGate, writeBaseline } from './lib-holdout.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'help';

function flag(name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  return args[i + 1] || '';
}

if (cmd === 'gate') {
  const r = await checkGate();
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 2);
}

if (cmd === 'baseline') {
  console.log(JSON.stringify({ ok: true, pass: await writeBaseline() }));
  process.exit(0);
}

if (cmd === 'snapshot') {
  const held = await checkGate();
  if (!held.ok) { // a change that loses a holdout case never becomes a version
    console.error(JSON.stringify({ ok: false, refused: 'holdout', error: held.error, lost: held.lost }, null, 2));
    process.exit(2);
  }
  const summary = flag('--summary') || 'trained agent snapshot';
  const source = flag('--source') || 'manual';
  const learned = (flag('--learned-from') || '').split(',').map(s => s.trim()).filter(Boolean);
  const autoFlag = flag('--auto-apply');
  if (autoFlag === 'true') setAutoApply(true);
  if (autoFlag === 'false') setAutoApply(false);
  const files = DEFAULT_TRACKED.filter(f => fs.existsSync(path.join(APP_ROOT, f)));
  const result = snapshotFiles(files, {
    summary, source, learnedFrom: learned,
    verification: { note: 'created by train-apply.mjs' },
    autoApplied: getAutoApply(),
  });
  const baselined = await writeBaseline(); // the next change must beat this version on the holdout
  console.log(JSON.stringify({ ok: true, id: result.id, files: result.log.files, current: getManifest().current, autoApply: getAutoApply(), gained: held.gained, baseline: baselined }, null, 2));
  process.exit(0);
}

if (cmd === 'status') {
  const m = getManifest();
  console.log(JSON.stringify({ current: m.current, autoApply: getAutoApply(), versions: m.versions }, null, 2));
  process.exit(0);
}

console.log(`Usage:
  node scripts/train-apply.mjs snapshot --summary "..." --source planlab-videos --learned-from "vid1,vid2"
  node scripts/train-apply.mjs status
  node scripts/train-apply.mjs gate       (the holdout check; snapshot runs it first)
  node scripts/train-apply.mjs baseline   (store what the rule path passes now, on purpose)
`);
process.exit(1);
