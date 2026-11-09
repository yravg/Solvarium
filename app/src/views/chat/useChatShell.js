// Home chat: what the Solvarium server says about this user (GET me) and its model list (GET models), through src/chat/api.js.
// One answer per visit is shared by every caller. status: 'loading' | 'online' | 'offline'. Offline (no server, signed out, 404)
// is the normal local-first case: the composer keeps today's agent pipeline and model setup (chat-contract.md).
import React from 'react';
import * as A from '../../chat/api.js';

let me = null, status = 'loading', models = {}, asked = false;
const subs = new Set();
const emit = () => subs.forEach(f => f());

function load() {
  if (asked) return; asked = true;
  A.getMe().then(r => { if (r.ok && r.data) { me = r.data; status = 'online'; } else status = 'offline'; emit(); if (status === 'online') loadModels(me.mode); });
}
function loadModels(mode) {
  const m = mode === 'byok' ? 'byok' : 'credits';
  if (models[m]) return;
  models[m] = { list: [], loading: true };
  A.getModels(m).then(r => { models[m] = { list: r.ok && Array.isArray(r.data) ? r.data : [], loading: false }; emit(); });
}

// the picker's choice, shared by the composer and the compare columns (Continue with this model): model 'auto' | id, compare on/off,
// the ticked models, the last single model (Compare off brings it back, CHS-026)
let pick = { model: 'auto', compare: false, sel: [], last: 'auto' };
export const setPick = (patch) => { pick = { ...pick, ...(typeof patch === 'function' ? patch(pick) : patch) }; emit(); };

export function useChatShell() {
  const [, bump] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => { subs.add(bump); load(); return () => subs.delete(bump); }, []);
  const mode = me && me.mode === 'byok' ? 'byok' : 'credits';
  return {
    status, me, mode, pick,
    models: (models[mode] && models[mode].list) || [],
    // the billing switch (CHS-009): PUT me, then the other mode's model list; the composer stays mounted, the draft stays
    setMode: async (next) => {
      const r = await A.putMe({ mode: next });
      if (r.ok && r.data) { me = r.data; loadModels(me.mode); emit(); }
      return r;
    },
    setBalance: (wallet) => { if (me && wallet && me.balance) { me = { ...me, balance: { ...me.balance, [me.wallet === 'org' ? 'org' : 'personal']: wallet } }; emit(); } },
  };
}
