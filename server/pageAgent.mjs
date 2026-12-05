// POST /api/page-agent/step (the "Do it" page agent, app/src/agent/pageAgent.js; Rust twin routes/pageagent.rs).
// The page sends its visible controls as refs e1..eN; this asks the organisation's model for ONE next action through
// ai.chat (so the role gate, egress controls and request limit of /api/ai/chat all apply) and hands it back checked:
// a control that would change the schedule (accept, apply, undo, level, optimise, commit, import, delete, publish,
// send, save to P6) is refused here, whatever the model says. No chat session is written: a page step is not a turn.
//   body {goal, id?, model?, snapshot:{screen?, title?, text?, elements:[{ref, role, name, value?, state?}], screens?:[{id, name}]},
//         history?:[{action, result}], readOnly?}
//   -> 200 {action, thought, needs_confirm, parsed, blocked}; 400 bad request; 403 viewer/approver (ai_role_denied); 429/502 as /api/ai/chat.
import { readStep, buildPrompt, parseAction } from '../app/src/agent/pageAgent.js';
import { assertChatRole } from './ai.mjs';
import { HttpError } from './auth.mjs';

export async function pageAgentStep({ ai, org, role, body }) {
  const r = readStep(body); // the request is checked before the role, as the Rust route does
  if (!r.ok) throw new HttpError(r.status, r.error);
  assertChatRole(role);
  const readOnly = body.readOnly === true;
  const id = typeof body.id === 'string' ? body.id : '';
  const model = typeof body.model === 'string' ? body.model : '';
  const out = await ai.chat(org, { id, model, system: '', messages: [{ role: 'user', content: buildPrompt(r.goal, r.snapshot, r.history, { readOnly }) }] });
  return parseAction(out && typeof out.text === 'string' ? out.text : '', r.snapshot, { readOnly });
}
