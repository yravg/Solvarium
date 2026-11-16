// Host sign-in flow for vendor CLIs (Claude, Codex/ChatGPT). Dispatched by state/agentChat.js.
import { LOGIN_PRESET } from './models.js';

export async function runModelLogin(app, vendor) {
  const store = app.modelStore;
  if (!store || !store.loginStart) return;
  const setLogin = (patch) => app.setState(s => ({ agent: { ...s.agent, modelLogin: { ...(s.agent.modelLogin || {}), [vendor]: { ...(s.agent.modelLogin || {})[vendor], ...patch } } } }));
  setLogin({ busy: true, phase: 'starting', error: '' });
  try {
    let st = await store.loginStart(vendor);
    setLogin({ phase: st.phase, email: st.email || '', error: st.error || '', busy: st.phase === 'starting' || st.phase === 'waiting' });
    const settled = new Set(['signedIn', 'failed', 'cancelled']);
    let n = 0;
    while (!settled.has(st.phase) && n++ < 60) {
      st = await store.loginStatus({ afterRevision: st.revision || 0, provider: vendor });
      setLogin({ phase: st.phase, email: st.email || '', error: st.error || '', busy: !settled.has(st.phase) });
      if (st.cfg) app.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
    }
    if (st.cfg) app.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
    if (st.phase === 'signedIn') {
      const preset = LOGIN_PRESET[vendor];
      if (preset && vendor === 'claude' && st.cfg && !st.cfg.on) await app.agentModelSet({ on: true, providerId: preset });
    }
    setLogin({ busy: false, phase: st.phase, email: st.email || '', error: st.error || '' });
    return st;
  } catch (e) {
    setLogin({ busy: false, phase: 'failed', error: e.message });
    return { phase: 'failed', error: e.message };
  }
}

export async function runModelLogout(app, vendor) {
  const store = app.modelStore;
  if (!store || !store.loginRemove) return;
  const setLogin = (patch) => app.setState(s => ({ agent: { ...s.agent, modelLogin: { ...(s.agent.modelLogin || {}), [vendor]: { ...(s.agent.modelLogin || {})[vendor], ...patch } } } }));
  setLogin({ busy: true });
  try {
    const st = await store.loginRemove(vendor);
    if (st.cfg) app.setState(s => ({ agent: { ...s.agent, model: st.cfg } }));
    setLogin({ busy: false, phase: 'removed', email: '', error: '' });
    return st;
  } catch (e) {
    setLogin({ busy: false, phase: 'failed', error: e.message });
    return { phase: 'failed', error: e.message };
  }
}
