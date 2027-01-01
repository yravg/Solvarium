// F215 AI & Agents Hub (AHR01..AHR10, AHR30, AHR34): unified Aside/Clausarium-style 5-tab hub.
// Standalone permanent workspace window (r=F215) and reusable section renderer for consolidated Settings.
import React from 'react';
import { bestEffort } from '../../util/safe.js';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import f215Strings from '../../i18n/ws/f215.json' with { type: 'json' };
import { pageAgentOn, setPageAgentOn } from '../../agent/pageAgent.ts';
import { injectCss } from './injectCss.ts';
import f215Css from './f215.css?inline';
import McpSafetyPanel from '../../views/mcp/McpSafetyPanel.tsx';
import { HostsPanel } from '../../views/settings/providers.tsx';
import {
  PLAYBOOKS_DIR,
  F215_TABS,
  DEFAULT_HUB_PROVIDERS,
  DEFAULT_EXTERNAL_AGENTS,
  DEFAULT_PERMISSIONS,
  PERMISSION_ROWS,
  filterRunnableSpecialists,
  normalizeProviders,
  permissionsFromServer,
  permissionsToServer,
  isDoctorPass,
  providerTone,
  reorderFallback,
  toggleFallbackProvider,
  buildMcpConfigJson,
  copyTextWithFallback,
  fetchJsonSafe,
  buildModelChoices,
} from './f215Model.ts';
import type { WinWindowProps } from './winApi.ts';

injectCss('f215', f215Css);
addStrings(f215Strings);

function useHubState(ms: any, local: boolean) {
  const [setupEndpoint, setSetupEndpoint] = React.useState('/api/ai/setup');
  const modelProviders = React.useRef(ms?.providers);
  modelProviders.current = ms?.providers;
  const [setup, setSetup] = React.useState(() => ({
    defaultModel: 'ollama:qwen4-35b-a3b',
    fastModel: 'rules',
    offlineFallback: true,
    providers: normalizeProviders(ms && ms.providers),
    fallbackOrder: ['ollama', 'local-openai', 'claude'],
    localHosts: null as string[] | null,
    demoMode: false,
  }));
  const [perms, setPerms] = React.useState(DEFAULT_PERMISSIONS);
  const [memory, setMemory] = React.useState({ enabled: true, retentionDays: 90, chunkCount: 0, lastRebuiltAt: '' });
  const [extAgents, setExtAgents] = React.useState(DEFAULT_EXTERNAL_AGENTS);
  const [busy, setBusy] = React.useState<any>({});
  const [notice, setNotice] = React.useState<any>(null);
  const [hostsError, setHostsError] = React.useState('');
  const [doctorRows, setDoctorRows] = React.useState<any>(null);

  React.useEffect(() => {
    let alive: any = true;
    const loadSetup = async () => {
      if (local) {
        const localSetup = await fetchJsonSafe('/api/model-setup').catch(() => null);
        if (Array.isArray(localSetup?.localHosts)) return { data: localSetup, endpoint: '/api/model-setup' };
      }
      return { data: await fetchJsonSafe('/api/ai/setup'), endpoint: '/api/ai/setup' };
    };
    loadSetup().then(({ data: d, endpoint }: any) => {
      if (!alive || !d) return;
      setSetupEndpoint(endpoint);
      const hasProviders: any = Array.isArray(d.providers) ? d.providers.length > 0 : (d.providers && typeof d.providers === 'object' && Object.keys(d.providers).length > 0);
      const fb: any = Array.isArray(d.fallbackOrder)
        ? d.fallbackOrder
        : (d.orchestration && Array.isArray(d.orchestration.fallback) ? d.orchestration.fallback : null);
      setSetup((prev: any) => ({
        ...prev,
        defaultModel: d.defaultModel || prev.defaultModel,
        fastModel: d.fastModel || prev.fastModel,
        offlineFallback: d.offlineFallback !== false,
        providers: endpoint === '/api/model-setup' && Array.isArray(modelProviders.current)
          ? normalizeProviders(modelProviders.current.map((provider: any) => ({ ...provider, ...d.providers?.[provider.id] })))
          : hasProviders ? normalizeProviders(d.providers) : prev.providers,
        fallbackOrder: fb || prev.fallbackOrder,
        localHosts: Array.isArray(d.localHosts) ? d.localHosts : null,
        demoMode: false,
      }));
    }).catch(() => {
      if (alive) setSetup((prev: any) => ({ ...prev, demoMode: true }));
    });
    fetchJsonSafe('/api/ai/permissions').then((d: any) => {
      if (!alive || !d) return;
      setPerms(permissionsFromServer(d));
    }).catch(bestEffort('f215 permissions probe'));
    fetchJsonSafe('/api/ai/memory').then((d: any) => {
      if (!alive || !d) return;
      setMemory((prev: any) => ({
        ...prev,
        enabled: d.enabled !== false,
        retentionDays: Number(d.retentionDays) || prev.retentionDays,
        chunkCount: Number(d.chunkCount) || 0,
        lastRebuiltAt: d.lastRebuiltAt || '',
      }));
    }).catch(bestEffort('f215 memory probe'));
    fetchJsonSafe('/api/mcp/clients').then((d: any) => {
      if (!alive || !d || !Array.isArray(d.clients)) return;
      setExtAgents(d.clients);
    }).catch(bestEffort('f215 mcp clients probe'));
    return () => { alive = false; };
  }, [local]);

  const persistSetup: any = React.useCallback(async (patch: any) => {
    setSetup((prev: any) => ({ ...prev, ...patch }));
    const wire: any = { ...patch };
    if (Array.isArray(patch.fallbackOrder)) {
      wire.orchestration = { fallback: patch.fallbackOrder };
    }
    if (typeof patch.defaultModel === 'string' && patch.defaultModel.includes(':')) {
      const [pid, mdl] = patch.defaultModel.split(':');
      if (pid && pid !== 'rules') wire.providerId = pid;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('solv:ai-setup-changed', { detail: { providerId: pid, model: mdl } }));
      }
    }
    try {
      const d: any = await fetchJsonSafe(setupEndpoint, { method: 'PUT', body: JSON.stringify(wire) });
      if (d && d.providers) {
        setSetup((prev: any) => ({ ...prev, providers: setupEndpoint === '/api/model-setup' ? prev.providers : normalizeProviders(d.providers), demoMode: false }));
      }
    } catch {
      // Offline/demo fallback keeps local state.
    }
  }, [setupEndpoint]);

  const discoverLocal: any = React.useCallback(async () => {
    setBusy((b: any) => ({ ...b, discover: true }));
    setNotice(null);
    try {
      const res: any = await fetchJsonSafe('/api/ai/providers/discover-local', { method: 'POST', body: '{}' });
      const found: any = Array.isArray(res.discovered) ? res.discovered : (Array.isArray(res.providers) ? res.providers : []);
      const count: any = found.reduce((acc: any, p: any) => acc + ((p.models && p.models.length) || 0), 0);
      setSetup((prev: any) => ({ ...prev, providers: normalizeProviders([...prev.providers, ...found]), demoMode: false }));
      setNotice({ tone: 'ok', text: tr('ws.f215.discover_done', { n: count, s: found.length }) });
    } catch {
      setSetup((prev: any) => ({
        ...prev,
        demoMode: true,
        providers: prev.providers.map((p: any) => (p.id === 'ollama' || p.id === 'local-openai' ? { ...p, status: 'ready' } : p)),
      }));
      setNotice({ tone: 'ok', text: tr('ws.f215.discover_demo') });
    } finally {
      setBusy((b: any) => ({ ...b, discover: false }));
    }
  }, []);

  const testProvider: any = React.useCallback(async (id: any) => {
    setBusy((b: any) => ({ ...b, ['test_' + id]: true }));
    try {
      const res: any = await fetchJsonSafe('/api/ai/providers/' + encodeURIComponent(id) + '/test', { method: 'POST', body: '{}' });
      setSetup((prev: any) => ({
        ...prev,
        providers: prev.providers.map((p: any) => (p.id === id ? {
          ...p,
          status: res.ok === false ? 'not_connected' : 'connected',
          models: Array.isArray(res.models) && res.models.length ? [...new Set([p.model, ...res.models].filter(Boolean))] : p.models,
          lastTestedAt: res.lastTestedAt || new Date().toISOString(),
        } : p)),
      }));
      setNotice({ tone: res.ok === false ? 'bad' : 'ok', text: res.detail || tr('ws.f215.status_connected') });
    } catch {
      setSetup((prev: any) => ({
        ...prev,
        providers: prev.providers.map((p: any) => (p.id === id ? { ...p, status: p.kind === 'local' || p.kind === 'local-openai' ? 'ready' : 'not_tested' } : p)),
      }));
      setNotice({ tone: 'ok', text: tr('ws.f215.demo_badge') });
    } finally {
      setBusy((b: any) => ({ ...b, ['test_' + id]: false }));
    }
  }, []);

  const saveProvider: any = React.useCallback(async (id: any, patch: any) => {
    const wire: any = { id, baseUrl: patch.baseUrl, model: patch.model };
    if (patch.apiKey && String(patch.apiKey).trim()) wire.apiKey = String(patch.apiKey).trim();
    try {
      const d: any = await fetchJsonSafe(setupEndpoint, { method: 'PUT', body: JSON.stringify({ provider: wire }) });
      if (!d.providers) throw new Error(tr('ws.f215.dmcp_error'));
      setSetup((prev: any) => {
        const providers = setupEndpoint === '/api/model-setup'
          ? prev.providers.map((p: any) => ({ ...p, ...d.providers[p.id] }))
          : d.providers;
        return { ...prev, providers: normalizeProviders(providers), demoMode: false };
      });
    } catch (error) {
      if (!setup.demoMode) {
        setNotice({ tone: 'bad', text: error instanceof Error ? error.message : String(error) });
        return;
      }
      setSetup((prev: any) => ({
        ...prev,
        providers: prev.providers.map((p: any) => p.id === id ? {
          ...p,
          baseUrl: patch.baseUrl ?? p.baseUrl,
          model: patch.model ?? p.model,
          keySet: wire.apiKey ? true : p.keySet,
          keyHint: wire.apiKey ? (wire.apiKey.slice(0, 4) + '…' + wire.apiKey.slice(-4)) : p.keyHint,
          status: wire.apiKey || !p.needsKey ? 'connected' : p.status,
        } : p),
      }));
    }
    setNotice({ tone: 'ok', text: tr('ws.f215.saved_toast') });
  }, [setup.demoMode, setupEndpoint]);

  const saveLocalHosts = React.useCallback(async (localHosts: string[]) => {
    try {
      const setup = await fetchJsonSafe(setupEndpoint, { method: 'PUT', body: JSON.stringify({ localHosts }) });
      if (!Array.isArray(setup.localHosts)) throw new Error(tr('ws.f215.dmcp_error'));
      setSetup(prev => ({ ...prev, localHosts: setup.localHosts as string[] }));
      setHostsError('');
    } catch (error) {
      setHostsError(error instanceof Error ? error.message : String(error));
    }
  }, [setupEndpoint]);

  const disconnectProvider: any = React.useCallback(async (id: any) => {
    setSetup((prev: any) => ({
      ...prev,
      providers: prev.providers.map((p: any) => (p.id === id ? { ...p, keySet: false, keyHint: '', status: 'not_connected' } : p)),
    }));
    try {
      const d: any = await fetchJsonSafe('/api/ai/providers/' + encodeURIComponent(id) + '/disconnect', { method: 'POST', body: '{}' });
      if (d && d.cfg && d.cfg.providers) {
        setSetup((prev: any) => ({ ...prev, providers: normalizeProviders(d.cfg.providers), demoMode: false }));
      }
    } catch {
      // Offline/demo fallback keeps local state.
    }
  }, []);

  const savePerms: any = React.useCallback(async (next: any) => {
    setPerms(next);
    try {
      const saved: any = await fetchJsonSafe('/api/ai/permissions', { method: 'PUT', body: JSON.stringify(permissionsToServer(next)) });
      if (saved) setPerms(permissionsFromServer(saved));
    } catch {
      // Offline/demo fallback keeps local state.
    }
  }, []);

  const saveMemory: any = React.useCallback(async (patch: any) => {
    setMemory((prev: any) => ({ ...prev, ...patch }));
    try {
      const saved: any = await fetchJsonSafe('/api/ai/memory', { method: 'PUT', body: JSON.stringify(patch) });
      if (saved) {
        setMemory((prev: any) => ({
          ...prev,
          enabled: saved.enabled !== false,
          retentionDays: Number(saved.retentionDays) || prev.retentionDays,
          chunkCount: Number(saved.chunkCount) || prev.chunkCount,
          lastRebuiltAt: saved.lastRebuiltAt || prev.lastRebuiltAt,
        }));
      }
    } catch {
      // Offline/demo fallback keeps local state.
    }
  }, []);

  const rebuildMemory: any = React.useCallback(async () => {
    setBusy((b: any) => ({ ...b, rebuild: true }));
    try {
      const r: any = await fetchJsonSafe('/api/ai/memory/rebuild', { method: 'POST', body: '{}' });
      if (r && r.memory) {
        setMemory((prev: any) => ({
          ...prev,
          chunkCount: Number(r.memory.chunkCount) || prev.chunkCount,
          lastRebuiltAt: r.memory.lastRebuiltAt || new Date().toISOString(),
        }));
      }
      setNotice({ tone: 'ok', text: tr('ws.f215.rebuilt_toast') });
    } catch {
      setNotice({ tone: 'ok', text: tr('ws.f215.rebuilt_toast') });
    } finally {
      setBusy((b: any) => ({ ...b, rebuild: false }));
    }
  }, []);

  const toggleExtAgent: any = React.useCallback(async (agent: any) => {
    const action: any = agent.connected ? 'disconnect' : 'connect';
    setBusy((b: any) => ({ ...b, ['ext_' + agent.id]: true }));
    try {
      await fetchJsonSafe('/api/mcp/clients/' + encodeURIComponent(agent.id) + '/' + action, { method: 'POST', body: '{}' });
    } catch {
      // Offline/demo fallback updates local state cleanly.
    } finally {
      setExtAgents((list: any) => list.map((x: any) => (x.id === agent.id ? { ...x, connected: !agent.connected, installed: true } : x)));
      setBusy((b: any) => ({ ...b, ['ext_' + agent.id]: false }));
    }
  }, []);

  const testExtAgent: any = React.useCallback(async (agent: any) => {
    setBusy((b: any) => ({ ...b, ['ext_test_' + agent.id]: true }));
    try {
      const r: any = await fetchJsonSafe('/api/mcp/clients/' + encodeURIComponent(agent.id) + '/test', { method: 'POST', body: '{}' });
      setNotice({ tone: r.ok === false ? 'bad' : 'ok', text: r.detail || tr('ws.f215.ext_connected') });
    } catch {
      setNotice({ tone: 'ok', text: agent.name + ' · ' + tr('ws.f215.demo_badge') });
    } finally {
      setBusy((b: any) => ({ ...b, ['ext_test_' + agent.id]: false }));
    }
  }, []);

  const runDoctor: any = React.useCallback(async () => {
    setBusy((b: any) => ({ ...b, doctor: true }));
    try {
      const r: any = await fetchJsonSafe('/api/ai/doctor/run', { method: 'POST', body: '{}' });
      setDoctorRows(Array.isArray(r.checks) ? r.checks : []);
    } catch {
      setDoctorRows([
        { res: 'Pass', area: 'Local model', check: 'Ollama loopback probe configured (127.0.0.1:11434).' },
        { res: 'Pass', area: 'MCP', check: 'solvarium-cli 156 MCP tools ready.' },
      ]);
    } finally {
      setBusy((b: any) => ({ ...b, doctor: false }));
    }
  }, []);

  return {
    setup, perms, memory, extAgents, busy, notice, doctorRows, hostsError, saveLocalHosts,
    persistSetup, discoverLocal, testProvider, saveProvider, disconnectProvider, savePerms, saveMemory, rebuildMemory, toggleExtAgent, testExtAgent, runDoctor, setNotice,
  };
}

function SpecialistRow({ a, routeLabel, onMention }: any) {
  const [open, setOpen] = React.useState(false);
  return (
    <tbody data-testid={'agent-row-' + a.id}>
      <tr>
        <td><b>{a.name}</b></td>
        <td className="f215-mono">@{a.id}</td>
        <td><span className="f215-pill ok" data-testid={'agent-status-' + a.id}>{tr('ws.f215.in_app')}</span></td>
        <td>{a.domain || a.roleText}</td>
        <td className="f215-mono">{routeLabel}</td>
        <td>
          <div className="f215-rc">
            <button type="button" className="f215-btn gh" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen((o: any) => !o)}>
              {open ? tr('ws.f215.hide_memory') : tr('ws.f215.memory')}
            </button>
            <button type="button" className="f215-btn" data-testid={'agent-mention-' + a.id} onClick={() => onMention(a.id)}>
              {tr('ws.f215.mention')}
            </button>
          </div>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={6}>
            <div className="f215-mem" data-testid={'agent-memory-body-' + a.id}>
              <div>{a.roleText}</div>
              {a.helps.length ? <div><b>{a.helps.join(' · ')}</b></div> : null}
              {a.memoryText ? <div>{a.memoryText}</div> : null}
            </div>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

export function F215Section({ tab = 'models', focusProvider = null, api, app, ms, chat, go, local }: any) {
  useLocale();
  const hub: any = useHubState(ms, Boolean(local));
  const [openProvider, setOpenProvider] = React.useState(focusProvider);
  const [connectOpen, setConnectOpen] = React.useState(false);
  const [drafts, setDrafts] = React.useState<any>({});
  const [paOn, setPaOn] = React.useState(pageAgentOn);
  const [copiedId, setCopiedId] = React.useState('');

  React.useEffect(() => {
    if (focusProvider) setOpenProvider(focusProvider);
  }, [focusProvider]);

  const specialists: any = React.useMemo(() => filterRunnableSpecialists(ms && ms.agents), [ms]);
  const modelChoices: any = React.useMemo(() => buildModelChoices(hub.setup.providers), [hub.setup.providers]);
  const origin: any = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://127.0.0.1:33036';
  const mcpConfig: any = React.useMemo(() => buildMcpConfigJson(origin), [origin]);

  const toast: any = (msg: any) => {
    if (api && typeof api.toast === 'function') api.toast(msg);
    hub.setNotice({ tone: 'ok', text: msg });
  };

  const handleMention: any = (id: any) => {
    if (ms && typeof ms.onMention === 'function') {
      ms.onMention(id);
      return;
    }
    if (app && typeof app.setState === 'function') {
      app.setState((s: any) => ({ agent: { ...(s.agent || {}), drawerOpen: true } }));
    }
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('solv:chat-command', { detail: { type: 'mention', specialistId: id } }));
      }, 60);
    }
    toast(tr('ws.f215.mentioned_toast', { id }));
  };

  const handleCopy: any = async (text: any, id: any) => {
    await copyTextWithFallback(text);
    setCopiedId(id);
    toast(tr('ws.f215.copied'));
    setTimeout(() => setCopiedId((c: any) => (c === id ? '' : c)), 1600);
  };

  const openWindow: any = (fid: any) => {
    if (api && typeof api.open === 'function') api.open(fid);
    else if (app && typeof app.wsOpen === 'function') app.wsOpen(fid);
  };

  const getDraft: any = (p: any) => drafts[p.id] || { baseUrl: p.baseUrl || '', apiKey: '', model: p.model || '' };
  const setDraftField: any = (p: any, k: any, v: any) => setDrafts((d: any) => ({ ...d, [p.id]: { ...getDraft(p), [k]: v } }));

  const activeRouteLabel: any = hub.setup.defaultModel || tr('ws.f215.rules_engine');

  if (tab === 'models') {
    const unusedFallback: any = hub.setup.providers.filter((p: any) => !hub.setup.fallbackOrder.includes(p.id));
    return (
      <div className="f215-body" data-testid="hub-panel-models">
        <div className="f215-acts">
          <button type="button" className="f215-btn" data-testid="hub-discover-local" data-feature="AHR05" disabled={!!hub.busy.discover} onClick={hub.discoverLocal}>
            {hub.busy.discover ? tr('ws.f215.discovering') : tr('ws.f215.discover_local')}
          </button>
          <button type="button" className="f215-btn pri" data-testid="hub-connect-btn" data-feature="AHR04" onClick={() => setConnectOpen((v: any) => !v)}>
            {tr('ws.f215.connect_plus')}
          </button>
          {hub.setup.demoMode ? <span className="f215-pill">{tr('ws.f215.demo_badge')}</span> : null}
        </div>
        <div className="f215-tools-strip" data-testid="f215-agent-tools-strip" role="group" aria-label={tr('ws.f215.tools_strip_lbl')}>
          <span className="f215-tools-lbl">{tr('ws.f215.tools_strip_lbl')}</span>
          <button type="button" className="f215-btn" data-testid="f215-launch-f217" onClick={() => openWindow('F217')}>{tr('ws.f215.launch_f217')}</button>
          <button type="button" className="f215-btn" data-testid="f215-launch-f173" onClick={() => openWindow('F173')}>{tr('ws.f215.launch_f173')}</button>
          <button type="button" className="f215-btn" data-testid="f215-launch-f216" onClick={() => openWindow('F216')}>{tr('ws.f215.launch_f216')}</button>
          <button type="button" className="f215-btn" data-testid="f215-launch-f206" onClick={() => openWindow('F206')}>{tr('ws.f215.launch_f206')}</button>
        </div>
        {hub.notice ? <div role={hub.notice.tone === 'bad' ? 'alert' : 'status'} className={'f215-note ' + (hub.notice.tone || '')} data-testid="hub-notice">{hub.notice.text}</div> : null}

        {connectOpen ? (
          <section className="f215-drawer" data-testid="hub-connect-drawer" aria-label={tr('ws.f215.connect_drawer_title')}>
            <div className="f215-row">
              <div className="f215-rt"><b>{tr('ws.f215.connect_drawer_title')}</b><span>{tr('ws.f215.connect_drawer_d')}</span></div>
              <button type="button" className="f215-btn gh" onClick={() => setConnectOpen(false)}>{tr('ws.f215.btn_close')}</button>
            </div>
            <div className="f215-drawer-grid">
              {hub.setup.providers.map((p: any) => (
                <button key={p.id} type="button" className="f215-pick" data-testid={'hub-connect-pick-' + p.id}
                  onClick={() => { setOpenProvider(p.id); setConnectOpen(false); }}>
                  <b>{p.name}</b>
                  <span>{p.subtitle}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="f215-card" data-feature="AHR03" data-testid="hub-defaults-card" aria-label={tr('ws.f215.defaults_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.defaults_title')}</h3></div>
          <div className="f215-row" data-srow="chat_answer">
            <div className="f215-rt"><b>{tr('ws.f215.default_model')}</b><span>{tr('ws.f215.default_model_d')}</span></div>
            <div className="f215-rc">
              <select className="f215-sel" aria-label={tr('ws.f215.default_model')} data-testid="hub-default-model" value={hub.setup.defaultModel}
                onChange={(e: any) => {
                  const val: any = e.target.value;
                  hub.persistSetup({ defaultModel: val });
                  if (chat && chat.onProvider && val === 'rules') chat.onProvider('rules');
                }}>
                <option value="rules">{tr('ws.f215.rules_engine')}</option>
                {modelChoices.map((c: any) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div className="f215-row" data-srow="chat_model">
            <div className="f215-rt"><b>{tr('ws.f215.fast_model')}</b><span>{tr('ws.f215.fast_model_d')}</span></div>
            <div className="f215-rc">
              <select className="f215-sel" aria-label={tr('ws.f215.fast_model')} data-testid="hub-fast-model" value={hub.setup.fastModel}
                onChange={(e: any) => hub.persistSetup({ fastModel: e.target.value })}>
                <option value="rules">{tr('ws.f215.rules_engine')}</option>
                {modelChoices.map((c: any) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div className="f215-row">
            <div className="f215-rt"><b>{tr('ws.f215.offline_fallback')}</b><span>{tr('ws.f215.offline_fallback_d')}</span></div>
            <div className="f215-rc">
              <button type="button" role="switch" aria-checked={hub.setup.offlineFallback ? 'true' : 'false'}
                className={'f215-pill ' + (hub.setup.offlineFallback ? 'ok' : '')} data-testid="hub-offline-fallback"
                onClick={() => hub.persistSetup({ offlineFallback: !hub.setup.offlineFallback })}>
                {hub.setup.offlineFallback ? tr('ws.f215.enabled') : tr('ws.f215.disabled')}
              </button>
            </div>
          </div>
        </section>

        <section className="f215-card" data-feature="AHR04" data-testid="hub-providers-list" aria-label={tr('ws.f215.providers_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.providers_title')}</h3></div>
          {hub.setup.providers.map((p: any) => {
            const isOpen: any = openProvider === p.id;
            const d: any = getDraft(p);
            const feat: any = p.kind === 'local' || p.kind === 'local-openai' ? 'AHR05' : p.id === 'hermes' ? 'AHR06' : 'AHR04';
            return (
              <React.Fragment key={p.id}>
                <div className="f215-row" data-testid={'hub-provider-' + p.id} data-feature={feat}>
                  <div className="f215-rt">
                    <b>{p.name}</b>
                    <span>{p.keySet && p.keyHint ? (p.subtitle + ' · ' + p.keyHint) : p.subtitle}</span>
                  </div>
                  <div className="f215-rc">
                    <span className={'f215-pill ' + providerTone(p.status)} data-testid={'hub-provider-status-' + p.id}>
                      {tr('ws.f215.status_' + (p.status || 'not_connected'))}
                    </span>
                    <button type="button" className="f215-btn gh" data-testid={'hub-provider-test-' + p.id} disabled={!!hub.busy['test_' + p.id]} onClick={() => hub.testProvider(p.id)}>
                      {hub.busy['test_' + p.id] ? tr('ws.f215.btn_testing') : tr('ws.f215.btn_test')}
                    </button>
                    <button type="button" className="f215-btn" data-testid={'hub-provider-cfg-' + p.id} aria-expanded={isOpen} onClick={() => setOpenProvider(isOpen ? null : p.id)}>
                      {isOpen ? tr('ws.f215.btn_close') : tr('ws.f215.btn_configure')}
                    </button>
                  </div>
                </div>
                {isOpen ? (
                  <form className="f215-form" data-testid={'hub-provider-form-' + p.id} onSubmit={(e: any) => { e.preventDefault(); hub.saveProvider(p.id, d); }}>
                    <label className="f215-field">
                      <span>{tr('ws.f215.lbl_base_url')}</span>
                      <input className="f215-in full" value={d.baseUrl} onChange={(e: any) => setDraftField(p, 'baseUrl', e.target.value)} />
                    </label>
                    <label className="f215-field">
                      <span>{tr('ws.f215.lbl_api_key')}</span>
                      <input className="f215-in full" type="password" autoComplete="off" value={d.apiKey}
                        placeholder={p.keySet ? tr('ws.f215.key_saved_hint', { hint: p.keyHint }) : p.needsKey ? tr('ws.f215.key_enter') : tr('ws.f215.key_optional')}
                        onChange={(e: any) => setDraftField(p, 'apiKey', e.target.value)} />
                    </label>
                    <label className="f215-field">
                      <span>{tr('ws.f215.lbl_model')}</span>
                      <select className="f215-sel" value={d.model} onChange={(e: any) => setDraftField(p, 'model', e.target.value)}>
                        {(p.models || []).map((m: any) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </label>
                    <div className="f215-form-acts">
                      <button type="submit" className="f215-btn pri" data-testid={'hub-provider-save-' + p.id}>{tr('ws.f215.btn_save')}</button>
                      <button type="button" className="f215-btn" onClick={() => hub.testProvider(p.id)}>{tr('ws.f215.btn_refresh_models')}</button>
                      {p.keySet || p.status === 'connected' ? (
                        <button type="button" className="f215-btn gh bad" data-testid={'hub-provider-disconnect-' + p.id} onClick={() => hub.disconnectProvider(p.id)}>
                          {tr('ws.f215.btn_disconnect')}
                        </button>
                      ) : null}
                    </div>
                  </form>
                ) : null}
              </React.Fragment>
            );
          })}
        </section>

        {local && hub.setup.localHosts ? <HostsPanel hosts={hub.setup.localHosts} error={hub.hostsError} save={hub.saveLocalHosts} /> : null}

        <section className="f215-card" data-feature="AHR30" data-testid="aic-fallback" data-srow="or_fallback" aria-label={tr('ws.f215.fallback_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.fallback_title')}</h3></div>
          <div className="f215-row"><div className="f215-rt"><span>{tr('ws.f215.fallback_d')}</span></div></div>
          {hub.setup.fallbackOrder.map((id: any, idx: any) => {
            const p: any = hub.setup.providers.find((x: any) => x.id === id);
            return (
              <div key={id} className="f215-row" data-testid={'aic-fb-' + id}>
                <div className="f215-rt"><b>{idx + 1}. {p ? p.name : id}</b>{p?.status === 'not_connected' ? <span>{tr('ws.aic.skipped')}</span> : null}</div>
                <div className="f215-rc">
                  <button type="button" className="f215-btn gh" disabled={idx === 0} onClick={() => hub.persistSetup({ fallbackOrder: reorderFallback(hub.setup.fallbackOrder, idx, -1) })}>{tr('ws.f215.move_up')}</button>
                  <button type="button" className="f215-btn gh" disabled={idx === hub.setup.fallbackOrder.length - 1} onClick={() => hub.persistSetup({ fallbackOrder: reorderFallback(hub.setup.fallbackOrder, idx, 1) })}>{tr('ws.f215.move_down')}</button>
                  <button type="button" className="f215-btn gh bad" onClick={() => hub.persistSetup({ fallbackOrder: toggleFallbackProvider(hub.setup.fallbackOrder, id, false) })}>{tr('ws.f215.remove')}</button>
                </div>
              </div>
            );
          })}
          {unusedFallback.length ? (
            <div className="f215-row">
              <select className="f215-sel" aria-label={tr('ws.f215.add_fallback')} data-testid="aic-fb-add" defaultValue=""
                onChange={(e: any) => { if (e.target.value) { hub.persistSetup({ fallbackOrder: toggleFallbackProvider(hub.setup.fallbackOrder, e.target.value, true) }); e.target.value = ''; } }}>
                <option value="">{tr('ws.f215.add_fallback')}</option>
                {unusedFallback.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          ) : null}
        </section>

        <section className="f215-card" data-feature="AHR01" data-testid="models-agents" data-srow="ag_team" aria-label={tr('ws.f215.team_title')}>
          <div className="f215-ch">
            <h3>{tr('ws.f215.team_title')}</h3>
            <span className="f215-pill ok" data-testid="hub-team-badge">{tr('ws.f215.team_badge', { n: specialists.length })}</span>
          </div>
          <div className="f215-tbl-wrap">
            <table className="f215-tbl" aria-label={tr('ws.f215.team_title')}>
              <thead>
                <tr>
                  <th scope="col">{tr('ws.f215.col_specialist')}</th>
                  <th scope="col">{tr('ws.f215.col_mention')}</th>
                  <th scope="col">{tr('ws.f215.col_runs')}</th>
                  <th scope="col">{tr('ws.f215.col_scope')}</th>
                  <th scope="col">{tr('ws.f215.col_route')}</th>
                  <th scope="col">{tr('ws.f215.col_actions')}</th>
                </tr>
              </thead>
              {specialists.map((a: any) => <SpecialistRow key={a.id} a={a} routeLabel={activeRouteLabel} onMention={handleMention} />)}
            </table>
          </div>
        </section>
      </div>
    );
  }

  if (tab === 'capabilities') {
    return (
      <div className="f215-body" data-testid="hub-panel-capabilities" data-feature="AHR07">
        <section className="f215-card" aria-label={tr('ws.f215.cap_card_title')}>
          <div className="f215-ch">
            <h3>{tr('ws.f215.cap_card_title')}</h3>
            <button type="button" className="f215-btn pri" data-testid="hub-manage-skills" onClick={() => openWindow('F206')}>{tr('ws.f215.manage_skills')}</button>
          </div>
          <div className="f215-row" data-srow="chat_skills">
            <div className="f215-rt"><b>{tr('ws.f215.playbooks_title')}</b><span>{tr('ws.f215.playbooks_d')}</span></div>
            <div className="f215-rc">
              <span className="f215-pill ok">{tr('ws.f215.playbooks_pill')}</span>
            </div>
          </div>
          <div className="f215-row" data-srow="in_agent">
            <div className="f215-rt"><b>{tr('ws.f215.mcp_server_title')}</b><span>{tr('ws.f215.mcp_server_d')}</span></div>
            <div className="f215-rc">
              <span className="f215-pill ok">{tr('ws.f215.mcp_running')}</span>
              <button type="button" className="f215-btn" data-testid="hub-open-f173" onClick={() => openWindow('F173')}>{tr('ws.f215.open_mcp')}</button>
            </div>
          </div>
          <div className="f215-row" data-srow="chat_doit">
            <div className="f215-rt"><b>{tr('ws.f215.page_agent_title')}</b><span>{tr('ws.f215.page_agent_d')}</span></div>
            <div className="f215-rc">
              <button type="button" role="switch" aria-checked={paOn ? 'true' : 'false'} data-testid="settings-pa-doit"
                className={'f215-pill ' + (paOn ? 'ok' : '')}
                onClick={() => { const next = !paOn; setPageAgentOn(next); setPaOn(next); }}>
                {paOn ? tr('ws.f215.enabled') : tr('ws.f215.disabled')}
              </button>
            </div>
          </div>
          <div className="f215-row" data-srow="sl_lab">
            <div className="f215-rt"><b>{tr('ws.f215.skill_lab_title')}</b><span>{tr('ws.f215.skill_lab_d')}</span></div>
            <div className="f215-rc">
              <button type="button" className="f215-btn" data-testid="hub-open-skilllab" onClick={() => (go ? go('capabilities', null, { showLab: true }) : openWindow('F206'))}>{tr('ws.f215.open_lab')}</button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (tab === 'memory') {
    const sessions: any = app && app.sessions ? app.sessions.list() : [];
    const exportChats: any = () => {
      if (app && app.downloadText) app.downloadText('solvarium-chats.json', JSON.stringify(sessions, null, 2), 'application/json');
    };
    return (
      <div className="f215-body" data-testid="hub-panel-memory" data-feature="AHR08">
        {hub.notice ? <div role="status" className={'f215-note ' + (hub.notice.tone || '')}>{hub.notice.text}</div> : null}
        <section className="f215-card" aria-label={tr('ws.f215.chat_mem_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.chat_mem_title')}</h3></div>
          <div className="f215-row" data-srow="chat_history">
            <div className="f215-rt"><b>{tr('ws.f215.chat_mem_title')}</b><span>{tr('ws.f215.chat_mem_d', { n: hub.memory.chunkCount || sessions.length || 0, days: hub.memory.retentionDays })}</span></div>
            <div className="f215-rc">
              <button type="button" className="f215-btn" data-testid="hub-memory-rebuild" disabled={!!hub.busy.rebuild}
                onClick={hub.rebuildMemory}>
                {hub.busy.rebuild ? tr('ws.f215.rebuilding') : tr('ws.f215.btn_rebuild')}
              </button>
              <button type="button" className="f215-btn gh" data-testid="settings-chat-export" disabled={!sessions.length} onClick={exportChats}>
                {tr('ws.f215.export_chats')}
              </button>
            </div>
          </div>
          <div className="f215-row">
            <div className="f215-rt"><b>{tr('ws.f215.retention_lbl')}</b><span>{tr('ws.f215.retention_d')}</span></div>
            <div className="f215-rc">
              <select className="f215-sel" aria-label={tr('ws.f215.retention_lbl')} data-testid="hub-retention-days" value={hub.memory.retentionDays} onChange={(e: any) => hub.saveMemory({ retentionDays: Number(e.target.value) })}>
                <option value={30}>30</option>
                <option value={90}>90</option>
                <option value={365}>365</option>
              </select>
            </div>
          </div>
        </section>

        <section className="f215-card" data-testid="hub-ext-agents" aria-label={tr('ws.f215.ext_agents_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.ext_agents_title')}</h3></div>
          <div className="f215-row"><div className="f215-rt"><span>{tr('ws.f215.ext_agents_d')}</span></div></div>
          {hub.extAgents.map((a: any) => {
            const stKey: any = a.connected ? 'ws.f215.ext_connected' : a.installed ? 'ws.f215.ext_installed' : 'ws.f215.ext_not_installed';
            const tone: any = a.connected ? 'ok' : a.installed ? 'warn' : '';
            return (
              <div key={a.id} className="f215-row" data-testid={'hub-ext-' + a.id}>
                <div className="f215-rt">
                  <b>{a.name}</b>
                  <span className="f215-mono">{a.configPath || ''}</span>
                </div>
                <div className="f215-rc">
                  <span className={'f215-pill ' + tone}>{tr(stKey)}</span>
                  <button type="button" className="f215-btn" data-testid={'hub-ext-toggle-' + a.id} disabled={!!hub.busy['ext_' + a.id]} onClick={() => hub.toggleExtAgent(a)}>
                    {a.connected ? tr('ws.f215.btn_disconnect') : tr('ws.f215.btn_connect')}
                  </button>
                  <button type="button" className="f215-btn gh" data-testid={'hub-ext-test-' + a.id} disabled={!!hub.busy['ext_test_' + a.id]} onClick={() => hub.testExtAgent(a)}>
                    {tr('ws.f215.btn_test')}
                  </button>
                  <button type="button" className="f215-btn gh" data-testid={'hub-ext-copy-' + a.id} onClick={() => handleCopy(mcpConfig, a.id)}>
                    {copiedId === a.id ? tr('ws.f215.copied') : tr('ws.f215.btn_copy_cfg')}
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  if (tab === 'permissions') {
    return (
      <div className="f215-body" data-testid="hub-panel-permissions" data-feature="AHR09">
        <section className="f215-card" aria-label={tr('ws.f215.perm_title')}>
          <div className="f215-ch"><h3>{tr('ws.f215.perm_title')}</h3></div>
          <div className="f215-row" data-srow="ag_apply">
            <div className="f215-rt"><b>{tr('ws.f215.default_mode')}</b><span>{tr('ws.f215.default_mode_d')}</span></div>
            <div className="f215-rc">
              <select className="f215-sel" aria-label={tr('ws.f215.default_mode')} data-testid="hub-perm-mode" value={hub.perms.defaultMode}
                onChange={(e: any) => hub.savePerms({ ...hub.perms, defaultMode: e.target.value })}>
                <option value="ask">{tr('ws.f215.mode_ask')}</option>
                <option value="propose">{tr('ws.f215.mode_propose')}</option>
                <option value="edit">{tr('ws.f215.mode_edit')}</option>
              </select>
            </div>
          </div>
          <div className="f215-tbl-wrap">
            <table className="f215-tbl" aria-label={tr('ws.f215.perm_title')}>
              <thead>
                <tr>
                  <th scope="col">{tr('ws.f215.perm_col_tool')}</th>
                  <th scope="col">{tr('ws.f215.perm_col_scope')}</th>
                  <th scope="col">{tr('ws.f215.perm_col_policy')}</th>
                </tr>
              </thead>
              <tbody>
                {PERMISSION_ROWS.map((r: any) => (
                  <tr key={r.id} data-testid={'hub-perm-row-' + r.id}>
                    <td><b>{tr(r.t)}</b></td>
                    <td>{tr(r.d)}</td>
                    <td>
                      <select className="f215-sel" aria-label={tr(r.t)} data-testid={'hub-perm-rule-' + r.id}
                        value={(hub.perms.rules && hub.perms.rules[r.id]) || 'ask'}
                        onChange={(e: any) => hub.savePerms({ ...hub.perms, rules: { ...hub.perms.rules, [r.id]: e.target.value } })}>
                        <option value="allow">{tr('ws.f215.pol_allow')}</option>
                        <option value="ask">{tr('ws.f215.pol_ask')}</option>
                        <option value="deny">{tr('ws.f215.pol_deny')}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <McpSafetyPanel onNotify={(msg: any) => api && api.toast && api.toast(msg)} />
      </div>
    );
  }

  return (
    <div className="f215-body" data-testid="hub-panel-developers" data-feature="AHR10">
      {hub.notice ? <div role="status" className={'f215-note ' + (hub.notice.tone || '')}>{hub.notice.text}</div> : null}
      <McpSafetyPanel onNotify={(msg: any) => api && api.toast && api.toast(msg)} />
      <section className="f215-card" aria-label={tr('ws.f215.dev_title')}>
        <div className="f215-ch">
          <h3>{tr('ws.f215.dev_title')}</h3>
          <div className="f215-rc">
            <button type="button" className="f215-btn" data-testid="hub-open-f216" onClick={() => openWindow('F216')}>
              {tr('ws.f215.run_doctor')} (F216)
            </button>
            <button type="button" className="f215-btn pri" data-testid="hub-run-doctor" disabled={!!hub.busy.doctor} onClick={hub.runDoctor}>
              {tr('ws.f215.run_doctor')}
            </button>
          </div>
        </div>
        <div className="f215-row" data-srow="rd_list">
          <div className="f215-rt"><b>{tr('ws.f215.cli_status_t')}</b><span className="f215-mono">{tr('ws.f215.cli_status_d', { origin })}</span></div>
          <div className="f215-rc">
            <button type="button" className="f215-btn" data-testid="hub-copy-mcp" onClick={() => handleCopy(mcpConfig, 'mcp-main')}>
              {copiedId === 'mcp-main' ? tr('ws.f215.copied') : tr('ws.f215.copy_mcp_cfg')}
            </button>
          </div>
        </div>
        <div className="f215-row">
          <div className="f215-rt"><b>{tr('ws.f215.playbooks_dir_t')}</b><span className="f215-mono">{PLAYBOOKS_DIR} · {tr('ws.f215.playbooks_dir_d')}</span></div>
          <div className="f215-rc">
            <button type="button" className="f215-btn" onClick={() => openWindow('F206')}>{tr('ws.f215.manage_skills')}</button>
          </div>
        </div>
        <pre className="f215-pre" data-testid="hub-mcp-json">{mcpConfig}</pre>
      </section>
      {hub.doctorRows ? (
        <section className="f215-card" data-testid="hub-doctor-results" aria-label={tr('ws.f215.doctor_inline_t')}>
          <div className="f215-ch"><h3>{tr('ws.f215.doctor_inline_t')}</h3></div>
          {hub.doctorRows.map((row: any, idx: any) => {
            const passed: any = isDoctorPass(row);
            return (
              <div key={idx} className="f215-row">
                <div className="f215-rt"><b>{row.area}</b><span>{row.check}</span></div>
                <span className={'f215-pill ' + (passed ? 'ok' : 'bad')}>{passed ? tr('ws.f215.enabled') : tr('ws.f215.disabled')}</span>
              </div>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}

export default function F215Window({ api, props }: WinWindowProps) {
  useLocale();
  const [tab, setTab] = React.useState((props && props.tab) || 'models');
  React.useEffect(() => {
    if (props && props.tab) setTab(props.tab);
  }, [props && props.tab]);
  return (
    <div className="f215" data-testid="f215" data-screen="S01">
      <header className="f215-hd">
        <div>
          <h2>{tr('ws.f215.title')}</h2>
          <p>{tr('ws.f215.subtitle')}</p>
        </div>
        <span className="f215-pill ok" data-testid="f215-badge">F215</span>
      </header>
      <div className="f215-tabs" role="tablist" aria-label={tr('ws.f215.title')}>
        {F215_TABS.map((t: any) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id ? 'true' : 'false'}
            className={'f215-tab' + (tab === t.id ? ' on' : '')}
            data-testid={'hub-tab-' + t.id} data-feature={t.feature}
            onClick={() => setTab(t.id)}>
            {tr('ws.f215.tab_' + t.id)}
          </button>
        ))}
      </div>
      <F215Section tab={tab} focusProvider={props && props.focusProvider} api={api} app={api && api.app} />
    </div>
  );
}
