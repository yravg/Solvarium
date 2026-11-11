// SchedGen training (docs/handoff/schedgen.md): re-fit the pattern library from the corpus and gate it on the frozen holdout with the same gate
// as the agent models (scripts/lib-holdout.mjs gate(): no holdout case lost that the applied model passes, at least one gained). autoApply stays
// OFF: without --apply nothing is written; --apply writes only when the gate passes.
//   node scripts/schedgen-train.mjs                 committed model: report the verdict (dry run)
//   node scripts/schedgen-train.mjs --apply         write src/schedgen/model/library.js and its baseline when the gate passes
//   node scripts/schedgen-train.mjs --init --apply  first build (or a deliberate restart): write both without the gate
//   node scripts/schedgen-train.mjs --local [--apply|--init]   the local model from AIRL_P6_DIR / AIRL_SPIDER_DIR / SCHEDGEN_LOCAL_DIRS into
//                                                   app/schedgen.local/ (gitignored); prints counts only, never a file or project name
// Exit 0 applied or dry run, 2 refused by the gate, 1 usage.
import { runTraining } from './lib-schedgen.mjs';

const args = new Set(process.argv.slice(2));
if ([...args].some(a => !['--local', '--apply', '--init'].includes(a))) { console.error('usage: node scripts/schedgen-train.mjs [--local] [--apply] [--init]'); process.exit(1); }
const out = await runTraining({ local: args.has('--local'), apply: args.has('--apply'), init: args.has('--init') });
console.log(JSON.stringify(out, null, 1));
process.exit(args.has('--apply') && !out.applied ? 2 : 0);
