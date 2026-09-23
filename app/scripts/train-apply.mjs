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

const args = process.argv.slice(2);
const cmd = args[0] || 'help';

function flag(name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  return args[i + 1] || '';
}

if (cmd === 'snapshot') {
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
  console.log(JSON.stringify({ ok: true, id: result.id, files: result.log.files, current: getManifest().current, autoApply: getAutoApply() }, null, 2));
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
`);
process.exit(1);
