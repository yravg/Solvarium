// T-DEMO-02 Run B (DEMO-R-003): our own Spider demo files, one .sprj per Spider slot, encoded by io/sprjWrite.js encodeSprj with
// demos/templates/spider-blank.sprj as the ONLY template (docs/plans/demo-recreation.prd.md s. 6). That blank file is owner step O1
// (an empty project saved by licensed Spider). Until it exists this module refuses: it never falls back to another .sprj, because the
// writer copies the blocks it does not decode from its template and any other template would carry someone else's content.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TEMPLATE = new URL('../templates/spider-blank.sprj', import.meta.url);
export const O1_PENDING = 'O1 pending: demos/templates/spider-blank.sprj is missing (owner saves an empty project from licensed Spider; see docs/plans/demo-recreation.prd.md s. 6)';

/** { ready, reason }: whether the Spider generator can run. */
export function spiderStatus() {
  return existsSync(TEMPLATE) ? { ready: true, reason: '' } : { ready: false, reason: O1_PENDING };
}

/** One Spider slot -> .sprj bytes. Throws while O1 is pending; the generator body lands with Run B's Spider part after O1. */
export function generateSpider(spec) {
  const st = spiderStatus();
  if (!st.ready) throw new Error(spec && spec.slot ? spec.slot + ': ' + st.reason : st.reason);
  throw new Error('spidergen: template present at ' + fileURLToPath(TEMPLATE) + ' but the Spider generator is not built yet (DEMO-R-003 resumes after O1)');
}
