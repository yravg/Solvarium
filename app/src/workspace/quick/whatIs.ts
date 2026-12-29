import { openHelp } from '../../help/open.js';
import { pickHelp } from '../logic/tips.js';

export interface HelpTargetResult {
  help?: string;
  open?: string;
  props?: Record<string, unknown>;
}

export interface WhatIsAppLike {
  wsOpen?: (id: string, props?: Record<string, unknown>) => unknown;
}

export async function whatIsThis(app: WhatIsAppLike, scopes: ReadonlyArray<string>): Promise<HelpTargetResult> {
  const { helpFor } = await import('../logic/helpFor.ts');
  const r = pickHelp(scopes, helpFor) as HelpTargetResult;
  if (r.help) (openHelp as (view?: string, section?: string | null) => void)('help', r.help);
  else if (app.wsOpen && r.open) app.wsOpen(r.open, r.props);
  return r;
}
