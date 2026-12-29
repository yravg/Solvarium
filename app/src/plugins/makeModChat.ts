// Make a mod in the chat (home-hub PRD MOD-009): "make a mod: show a band when the finish slips more than 5 days" sent from the Home or the
// Assist composer. state/agentChat.js loads this module only on such a wording (one line, beside the extension and community turns).
// The rules pick an offline template (plugins/makeMod.js); with a model connected the model may fill the template's plan, which is coerced
// like any other untrusted input. The draft opens in Mods (F184, the work pane on Home) with its permissions and preview; nothing runs
// and the schedule is untouched until the planner installs it through the Store consent (F171).
//
//   makeModTurn(app, msg) -> Promise<null | reply>   null: not a make-a-mod wording (the turn goes on); reply: the agent message
import { tr, addStrings } from '../i18n/index.ts';
import strings from '../i18n/ws/mods.json' with { type: 'json' };
import { activeProvider, providerReady } from '../agent/models.js';
import { bestEffort } from '../util/safe.ts';
import { wantsMakeMod, planFromText, planFromModel, draftOf, MODEL_PROMPT } from './makeMod.ts';

addStrings(strings);

export async function makeModTurn(app: any, msg: string) {
  if (!wantsMakeMod(msg)) return null;
  let r: any = planFromText(msg), mode = 'rules';
  const ag = (app.state && app.state.agent) || {}, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
  if (r.code !== 'writes' && prov && providerReady(prov) && app.modelStore && app.modelStore.chat) {
    try {
      const plan = planFromModel((await app.modelStore.chat(prov.id, prov.model, MODEL_PROMPT, [{ role: 'user', content: msg }])).text);
      if (plan) { r = { ok: true, plan }; mode = 'llm:' + prov.id + '/' + prov.model; }
    } catch (e) { bestEffort('make a mod: the model did not answer, the offline template stays')(e); }
  }
  if (!r.ok) return { role: 'agent', text: tr('ws.mods.mk_no_' + r.code), chips: [], mode: 'rules', warn: r.code === 'writes' };
  const props = { make: r.plan, nonce: Date.now() };
  if (app.wsOpen) app.wsOpen('F184', props);
  return { role: 'agent', text: tr('ws.mods.mk_reply', { name: draftOf(r.plan).manifest.name }), chips: [], mode, opens: [{ feature: 'F184', props }] };
}
