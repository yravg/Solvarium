// "What is this?": the help-centre page or the workspace window helpFor names for the first scope that has one. The help map is a lazy chunk.
import { openHelp } from '../../help/open.js';
import { pickHelp } from '../logic/tips.js';

export async function whatIsThis(app, scopes) {
  const { helpFor } = await import('../logic/helpFor.js');
  const r = pickHelp(scopes, helpFor);
  if (r.help) openHelp('help', r.help); else if (app.wsOpen) app.wsOpen(r.open, r.props);
  return r;
}
