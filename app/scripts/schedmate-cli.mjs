#!/usr/bin/env node
// schedmate-cli / product-cli (F30, SP-15-03 SP-15-04 SP-15-05 SP-20-36): runs a Spider-compatible script headless.
//   node scripts/schedmate-cli.mjs run nightly.pscript --macros site.pmac --quiet --root ./work
// Every path is relative to --root (default: the current folder); a path that climbs out of it is refused. Exit 0 clean, 1 warnings, 2 aborted / refused.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { cliExecute, parseArgs } from '../src/workspace/logic/cmdCli.js';
import { normPath } from '../src/workspace/logic/cmdSession.js';
import * as E from '../src/engine/engine.js';

/** a file system rooted at `root`: readFile / readDir / writeFile, the same shape the session takes */
export function rootedFs(root) {
  const abs = (p) => { const k = normPath(p); if (k == null) throw new Error('path refused (outside --root): ' + p); return join(root, k); };
  return {
    readFile: (p) => { try { const k = normPath(p); if (k == null) return null; return new Uint8Array(readFileSync(join(root, k))); } catch { return null; } },
    readDir: (d) => { try { const k = normPath(d); if (k == null) return []; const base = join(root, k); return readdirSync(base).filter(n => statSync(join(base, n)).isFile()).map(name => ({ name, bytes: new Uint8Array(readFileSync(join(base, name))) })); } catch { return []; } },
    writeFile: (p, bytes) => { const f = abs(p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, bytes); },
    deleteFile: (p) => unlinkSync(abs(p)),
  };
}

export function main(argv, out = (l) => console.log(l)) {
  const a = parseArgs(argv[0] === 'run' || argv[0] === 'commands' ? argv : ['run', ...argv]);
  const r = cliExecute(argv, { E, fs: rootedFs(a.root || process.cwd()) });
  for (const l of r.lines) out(l);
  return r.exit;
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
