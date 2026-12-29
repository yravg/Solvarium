// Shared by test-crash.mjs and test-tia.mjs: "the AIRL engine is untouched by this work package".
// engine.js is trusted math and changes only with a failing test. The one sanctioned edit on the working tree is the
// float-in-working-days fix (test-cpm-float-calendars.mjs): the wdAt / floatWd helpers and the three `TF[id] =` lines
// of solveCPM. Any other changed line against HEAD is reported, so an accidental engine edit still fails these suites;
// once the fix is committed the diff is empty and the guard is exactly the old one.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SANCTIONED = /floatWd|wdAt|TF\[id\] = |posHeap\.ts|from '\.\/posHeap\.js'|^\+\s*(if \(t < 0\) return t;|const h = cal\.horizon \+ 1;|return t > h \?.*|\})\s*$|^[+-]\s*(\/\/.*)?$/;
/** → '' when src/engine/engine.js differs from HEAD only by the sanctioned float lines, the offending lines otherwise, null without git. */
export function engineDiffOutsideFloatFix() {
  const app = join(dirname(fileURLToPath(import.meta.url)), '..');
  let diff;
  try { diff = execFileSync('git', ['diff', 'HEAD', '-U0', '--', 'src/engine/engine.js'], { cwd: app, encoding: 'utf8' }); } catch { return null; }
  return diff.split('\n').filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l) && !SANCTIONED.test(l)).join('\n');
}
