// Settings › AI & Quality pages (AHR02, AHR30, AHR31): cleaned Agents roster (0 Hermes-only, 0 personal bots),
// removed Orca coding-agent orchestration bloat, and single clean Quality views (no duplicate legacy bottom cards).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import { StatusPill } from '../../design/ui/index.jsx';
import { BenchmarkPage, SolversPage } from '../quality/index.ts';
import { SkillLabPage } from '../skilllab/index.ts';

const SkillLabPageView = SkillLabPage as (props: {
  key?: string;
  api?: unknown;
  onOpen?: (p: string, d?: SettingsDetail) => void;
  skillId?: string | null;
  tab?: string;
}) => ReactElement | null;

const SolversPageView = SolversPage as (props: {
  api?: unknown;
  solver?: string | null;
}) => ReactElement | null;

const BenchmarkPageView = BenchmarkPage as (props: {
  api?: unknown;
  onOpen?: (p: string, d?: SettingsDetail) => void;
}) => ReactElement | null;
import { Banner, Card, Ic, Pill, Row } from './parts.tsx';
import type { SettingsIconName } from './model.ts';
import {
  DEFAULT_EXTERNAL_AGENTS,
  buildMcpConfigJson,
  copyTextWithFallback,
  fetchJsonSafe,
  filterRunnableSpecialists,
} from '../../workspace/windows/f215Model.ts';
import { bestEffort } from '../../util/safe.ts';
import paStrings from '../../i18n/ws/pageagent.json' with { type: 'json' };
import f215Strings from '../../i18n/ws/f215.json' with { type: 'json' };
import markAnthropic from './marks/vendor-anthropic.svg';
import markOpenai from './marks/vendor-openai.svg';
addStrings(paStrings);
addStrings(f215Strings);

type McpGlyphSpec = { img: string; icon?: undefined } | { icon: SettingsIconName; img?: undefined };

const MCP_GLYPH: Record<string, McpGlyphSpec> = {
  'claude-desktop': { img: markAnthropic },
  'claude-code': { img: markAnthropic },
  codex: { img: markOpenai },
  hermes: { icon: 'mcp' },
  cursor: { icon: 'sliders' },
  opencode: { icon: 'cpu' },
  aside: { icon: 'globe' },
};

export interface AiCapConfig {
  localHosts?: string[];
  [key: string]: unknown;
}

export interface AiCapState {
  agents: unknown[] | null;
  cfg: AiCapConfig | null;
  err: string;
  rescanning: boolean;
}

export interface AiCapController extends AiCapState {
  load: () => void;
  rescan: () => Promise<void>;
  save: (patch: Record<string, unknown>) => Promise<void>;
  allow: (id: string) => Promise<void>;
}

interface SpecialistPack {
  version: string;
  refreshed: string;
  chars: number;
  sections: string[];
  sources: string[];
}

interface SpecialistAgent {
  id: string;
  name: string;
  roleText: string;
  brand?: string;
  helps: string[];
  memoryText: string;
  examples: string[];
  pack?: SpecialistPack | null;
  [key: string]: unknown;
}

interface ExternalAgent {
  id: string;
  name: string;
  configPath?: string;
  connected?: boolean;
  installed?: boolean;
  error?: string;
  detectError?: string;
}

interface MemoryState {
  enabled: boolean;
  retentionDays: number;
  chunkCount: number;
  lastRebuiltAt: string;
}

export interface SettingsApiLike {
  toast?: (text: string) => void;
  [key: string]: unknown;
}

export interface SettingsAppSessionsLike {
  sessions?: { list: () => unknown[] };
  downloadText?: (filename: string, text: string, mime: string) => void;
}

export interface SettingsDetail {
  skillId?: string | null;
  tab?: string;
  sub?: string;
  solver?: string | null;
  showLab?: boolean;
  page?: string;
  [key: string]: unknown;
}

const aicApi = async <T = Record<string, unknown>>(path: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
};

export function useAiCap(on: boolean): AiCapController {
  const [st, setSt] = useState<AiCapState>({ agents: null, cfg: null, err: '', rescanning: false });
  const load = useCallback(() => {
    if (!on) return;
    Promise.all([aicApi<{ agents: unknown[] }>('/api/model-setup/agents'), aicApi<AiCapConfig>('/api/model-setup')]).then(
      ([a, cfg]) => setSt({ agents: a.agents, cfg, err: '', rescanning: false }),
      (e: unknown) => setSt((s) => ({ ...s, err: e instanceof Error ? e.message : String(e), rescanning: false })),
    );
  }, [on]);
  useEffect(load, [load]);
  const rescan = (): Promise<void> => {
    setSt((s) => ({ ...s, rescanning: true, err: '' }));
    return aicApi<{ agents: unknown[]; cfg: AiCapConfig }>('/api/model-setup/agents/rescan', { method: 'POST', body: '{}' }).then(
      (r) => setSt((s) => ({ ...s, agents: r.agents, cfg: r.cfg, err: '', rescanning: false })),
      (e: unknown) => setSt((s) => ({ ...s, err: e instanceof Error ? e.message : String(e), rescanning: false })),
    );
  };
  const save = (patch: Record<string, unknown>): Promise<void> =>
    aicApi<AiCapConfig>('/api/model-setup', { method: 'PUT', body: JSON.stringify(patch) }).then(
      (cfg) => setSt((s) => ({ ...s, cfg, err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, err: e instanceof Error ? e.message : String(e) })),
    );
  const allow = (id: string): Promise<void> =>
    aicApi<AiCapConfig>('/api/model-setup/allow', { method: 'POST', body: JSON.stringify({ id }) }).then(
      (cfg) => setSt((s) => ({ ...s, cfg, err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, err: e instanceof Error ? e.message : String(e) })),
    );
  return { ...st, load, rescan, save, allow };
}

interface SelProps {
  value: string;
  onChange: (e: ChangeEvent<HTMLSelectElement>) => void;
  label: string;
  testid?: string;
  children?: ReactNode;
}

const Sel = ({ value, onChange, label, testid, children }: SelProps): ReactElement => (
  <select className="s-sl" aria-label={label} data-testid={testid} value={value} onChange={onChange}>{children}</select>
);

function AgentRow({ a, onMention }: { a: SpecialistAgent; onMention?: (id: string) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  const pk = a.pack;
  return (
    <tbody data-testid={'agent-row-' + a.id}>
      <tr>
        <td title={a.name}><b>{a.name}</b></td>
        <td title={'@' + a.id}>@{a.id}</td>
        <td><StatusPill tone="ok" dot={false}>{tr('roster.in_app')}</StatusPill></td>
        <td title={a.roleText}>{a.roleText}</td>
        <td>
          <div className="s-two">
            <button type="button" className="s-bt gh sm" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? tr('roster.hide_memory') : tr('roster.memory')}</button>
            <button type="button" className="s-bt sm" data-testid={'agent-mention-' + a.id} onClick={() => onMention && onMention(a.id)}>{tr('roster.mention')}</button>
          </div>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={5} className="wr">
            <div data-testid={'agent-memory-body-' + a.id} className="s-mem">
              <div>{a.roleText}{a.brand ? <span className="s-mu"> {a.brand}</span> : null}</div>
              {a.helps.length ? <div><b>{tr('roster.helps')}:</b> {a.helps.join(' · ')}</div> : null}
              <div className="s-mu">{a.memoryText}</div>
              {pk ? (
                <>
                  <div className="s-mu"><b>{tr('roster.pack')}:</b> {pk.version} · {tr('roster.refreshed')} {pk.refreshed} · {pk.chars.toLocaleString()} {tr('roster.chars')} · {pk.sections.length} {tr('roster.sections')}</div>
                  <div className="s-mu"><b>{tr('roster.contains')}:</b> {pk.sections.join(' · ')}</div>
                  <div className="s-mu"><b>{tr('roster.sources')}:</b> {pk.sources.join(' · ')}</div>
                </>
              ) : null}
              {a.examples.length ? <div className="s-mu"><b>{tr('roster.ask_for')}:</b></div> : null}
              {a.examples.map((e) => <div key={e} className="s-mu">· {e}</div>)}
            </div>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

interface AgentsPageMs {
  agents?: SpecialistAgent[];
  applyMode?: string;
  onApplyMode?: (mode: string) => void;
  onMention?: (id: string) => void;
}

export function AgentApplyModeCard({ ms }: { ms?: Pick<AgentsPageMs, 'applyMode' | 'onApplyMode'> | null }): ReactElement {
  return (
    <Card title={tr('agenttab.apply')} desc={tr('modelsetuptab.apply_explain')} testid="models-apply-card">
      <Row t={tr('agenttab.apply')} d={tr('agenttab.apply_tip')} srow="ag_apply">
        <Sel testid="models-apply-mode" label={tr('agenttab.apply')} value={ms?.applyMode ?? 'accept'} onChange={e => ms?.onApplyMode?.(e.target.value)}>
          <option value="accept">{tr('agenttab.apply_accept')}</option>
          <option value="auto">{tr('agenttab.apply_auto')}</option>
        </Sel>
      </Row>
    </Card>
  );
}

export function AgentsPage({ ms }: { ms?: AgentsPageMs | null }): ReactElement {
  const agents = filterRunnableSpecialists(ms?.agents) as SpecialistAgent[];
  return (
    <div data-testid="aic-agents">
      <AgentApplyModeCard ms={ms} />
      <Card title={tr('ws.aic.team')} right={<span className="s-mu">{agents.length}</span>} desc={tr('roster.intro')} testid="models-agents">
        <div data-srow="ag_team" className="s-tb">
          <table className="s-t" aria-label={tr('roster.title')}>
            <colgroup><col style={{ width: 130 }} /><col style={{ width: 125 }} /><col style={{ width: 96 }} /><col /><col style={{ width: 170 }} /></colgroup>
            <thead><tr><th scope="col">{tr('ws.asst.col_agent')}</th><th scope="col">{tr('ws.asst.col_mention')}</th><th scope="col">{tr('ws.asst.col_runs')}</th><th scope="col">{tr('ws.asst.col_role')}</th><th scope="col" aria-label={tr('ws.asst.col_actions')} /></tr></thead>
            {agents.map((a) => <AgentRow key={a.id} a={a} onMention={ms?.onMention} />)}
          </table>
        </div>
      </Card>
    </div>
  );
}

export function MemoryPage({ api, app }: { api?: SettingsApiLike | null; app?: SettingsAppSessionsLike | null }): ReactElement {
  const [memory, setMemory] = useState<MemoryState>({ enabled: true, retentionDays: 90, chunkCount: 0, lastRebuiltAt: '' });
  const [extAgents, setExtAgents] = useState<ExternalAgent[]>(DEFAULT_EXTERNAL_AGENTS as ExternalAgent[]);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{ tone: string; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState('');

  useEffect(() => {
    let alive = true;
    (fetchJsonSafe('/api/ai/memory') as Promise<Partial<MemoryState> | null>)
      .then((d) => {
        if (!alive || !d) return;
        setMemory((prev) => ({
          ...prev,
          enabled: d.enabled !== false,
          retentionDays: Number(d.retentionDays) || prev.retentionDays,
          chunkCount: Number(d.chunkCount) || 0,
          lastRebuiltAt: d.lastRebuiltAt || '',
        }));
      })
      .catch(bestEffort('settings memory probe'));
    (fetchJsonSafe('/api/mcp/clients') as Promise<{ clients?: ExternalAgent[] } | null>)
      .then((d) => {
        if (!alive || !d || !Array.isArray(d.clients)) return;
        setExtAgents(d.clients);
      })
      .catch(bestEffort('settings mcp clients probe'));
    return () => {
      alive = false;
    };
  }, []);

  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://127.0.0.1:33036';
  const mcpConfig = useMemo(() => buildMcpConfigJson(origin) as string, [origin]);
  const sessions = app && app.sessions ? app.sessions.list() : [];

  const showNotice = (tone: string, text: string): void => {
    if (api && typeof api.toast === 'function') api.toast(text);
    setNotice({ tone, text });
  };

  const saveMemory = async (patch: Partial<MemoryState>): Promise<void> => {
    setMemory((prev) => ({ ...prev, ...patch }));
    try {
      const saved = (await fetchJsonSafe('/api/ai/memory', { method: 'PUT', body: JSON.stringify(patch) })) as Partial<MemoryState> | null;
      if (saved) {
        setMemory((prev) => ({
          ...prev,
          enabled: saved.enabled !== false,
          retentionDays: Number(saved.retentionDays) || prev.retentionDays,
          chunkCount: Number(saved.chunkCount) || prev.chunkCount,
          lastRebuiltAt: saved.lastRebuiltAt || prev.lastRebuiltAt,
        }));
      }
    } catch (e) {
      bestEffort('settings ai saveMemory demo fallback')(e);
    }
  };

  const rebuildMemory = async (): Promise<void> => {
    setBusy((b) => ({ ...b, rebuild: true }));
    try {
      const r = (await fetchJsonSafe('/api/ai/memory/rebuild', { method: 'POST', body: '{}' })) as { memory?: Partial<MemoryState> } | null;
      if (r && r.memory) {
        setMemory((prev) => ({
          ...prev,
          chunkCount: Number(r.memory?.chunkCount) || prev.chunkCount,
          lastRebuiltAt: r.memory?.lastRebuiltAt || new Date().toISOString(),
        }));
      }
    } catch (e) {
      bestEffort('settings ai rebuildMemory demo fallback')(e);
    } finally {
      showNotice('ok', tr('ws.f215.rebuilt_toast'));
      setBusy((b) => ({ ...b, rebuild: false }));
    }
  };

  const exportChats = (): void => {
    if (app && app.downloadText) app.downloadText('solvarium-chats.json', JSON.stringify(sessions, null, 2), 'application/json');
  };

  const toggleExtAgent = async (agent: ExternalAgent): Promise<void> => {
    const action = agent.connected ? 'disconnect' : 'connect';
    setBusy((b) => ({ ...b, ['ext_' + agent.id]: true }));
    try {
      await fetchJsonSafe('/api/mcp/clients/' + encodeURIComponent(agent.id) + '/' + action, { method: 'POST', body: '{}' });
    } catch (e) {
      bestEffort('settings ai toggleExtAgent demo fallback')(e);
    } finally {
      setExtAgents((list) => list.map((x) => (x.id === agent.id ? { ...x, connected: !agent.connected, installed: true } : x)));
      setBusy((b) => ({ ...b, ['ext_' + agent.id]: false }));
    }
  };

  const testExtAgent = async (agent: ExternalAgent): Promise<void> => {
    setBusy((b) => ({ ...b, ['ext_test_' + agent.id]: true }));
    try {
      const r = (await fetchJsonSafe('/api/mcp/clients/' + encodeURIComponent(agent.id) + '/test', { method: 'POST', body: '{}' })) as { ok?: boolean; detail?: string };
      showNotice(r.ok === false ? 'bad' : 'ok', r.detail || tr('ws.f215.ext_connected'));
    } catch (e) {
      bestEffort('settings ai testExtAgent demo fallback')(e);
      showNotice('ok', agent.name + ' · ' + tr('ws.f215.demo_badge'));
    } finally {
      setBusy((b) => ({ ...b, ['ext_test_' + agent.id]: false }));
    }
  };

  const handleCopy = async (id: string): Promise<void> => {
    await copyTextWithFallback(mcpConfig);
    setCopiedId(id);
    showNotice('ok', tr('ws.f215.copied'));
    setTimeout(() => setCopiedId((c) => (c === id ? '' : c)), 1600);
  };

  return (
    <div className="s-stack" data-testid="hub-panel-memory" data-feature="AHR08">
      {notice ? <Banner tone={notice.tone || 'info'}>{notice.text}</Banner> : null}
      <Card title={tr('ws.f215.chat_mem_title')} desc={tr('ws.f215.chat_mem_d', { n: memory.chunkCount || sessions.length || 0, days: memory.retentionDays })} testid="settings-memory-card">
        <Row t={tr('ws.set.mem_index_t')} d={tr('ws.set.mem_index_d')} srow="chat_history">
          <button type="button" className="s-bt" data-testid="hub-memory-rebuild" disabled={!!busy.rebuild} onClick={rebuildMemory}>
            {busy.rebuild ? tr('ws.f215.rebuilding') : tr('ws.f215.btn_rebuild')}
          </button>
          <button type="button" className="s-bt quiet" data-testid="settings-chat-export" disabled={!sessions.length} onClick={exportChats}>
            {tr('ws.f215.export_chats')}
          </button>
        </Row>
        <Row t={tr('ws.f215.retention_lbl')} d={tr('ws.f215.retention_d')}>
          <select className="s-sl s-sl-sm" aria-label={tr('ws.f215.retention_lbl')} data-testid="hub-retention-days" value={memory.retentionDays} onChange={(e) => saveMemory({ retentionDays: Number(e.target.value) })}>
            <option value={30}>30</option>
            <option value={90}>90</option>
            <option value={365}>365</option>
          </select>
        </Row>
      </Card>

      <Card title={tr('ws.f215.ext_agents_title')} desc={tr('ws.f215.ext_agents_d')} testid="hub-ext-agents">
        <div className="s-mcp-list" role="list" data-srow="mem_external" aria-label={tr('ws.f215.ext_agents_title')}>
          {extAgents.map((a) => {
            const hasErr = Boolean(a.error || a.detectError);
            const stKey = hasErr ? 'ws.set.mem_detect_err' : a.connected ? 'ws.f215.ext_connected' : a.installed ? 'ws.f215.ext_installed' : 'ws.f215.ext_not_installed';
            const tone = hasErr ? 'warn' : a.connected ? 'ok' : a.installed ? 'info' : '';
            const glyph = MCP_GLYPH[a.id] || { icon: 'bot' as SettingsIconName };
            return (
              <div key={a.id} role="listitem" className="s-mcp-row" data-testid={'hub-ext-' + a.id}>
                <span className={'s-mcp-tile' + (glyph.img ? ' v' : '')} aria-hidden="true">
                  {glyph.img ? <img src={glyph.img} alt="" /> : <Ic n={glyph.icon ?? 'bot'} s={16} />}
                </span>
                <div className="s-mcp-info">
                  <b className="s-mcp-name">{a.name}</b>
                  <span className="s-mcp-path" title={a.configPath || ''}>{a.configPath || ''}</span>
                </div>
                <div className="s-mcp-status">
                  <Pill tone={tone} testid={'hub-ext-status-' + a.id}>{tr(stKey)}</Pill>
                </div>
                <div className="s-mcp-acts">
                  <button type="button" className={'s-bt sm' + (a.connected ? '' : ' pri')} data-testid={'hub-ext-toggle-' + a.id} disabled={!!busy['ext_' + a.id]} onClick={() => toggleExtAgent(a)}>
                    {a.connected ? tr('ws.f215.btn_disconnect') : tr('ws.f215.btn_connect')}
                  </button>
                  <button type="button" className="s-bt sm quiet" data-testid={'hub-ext-test-' + a.id} disabled={!!busy['ext_test_' + a.id]} onClick={() => testExtAgent(a)}>
                    {tr('ws.f215.btn_test')}
                  </button>
                  <button type="button" className="s-bt sm quiet" data-testid={'hub-ext-copy-' + a.id} onClick={() => handleCopy(a.id)}>
                    {copiedId === a.id ? tr('ws.f215.copied') : tr('ws.f215.btn_copy_cfg')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

export function LabPage({ api, onOpen, detail }: { api?: unknown; onOpen?: (p: string, d?: SettingsDetail) => void; detail?: SettingsDetail }): ReactElement {
  return (
    <div className="s-own" data-srow="sl_lab">
      <SkillLabPageView key={(detail && detail.skillId) || ''} api={api} onOpen={onOpen} skillId={(detail && detail.skillId) || null} tab={detail && detail.tab} />
    </div>
  );
}

export function QualityPage({ api, onOpen, detail }: { api?: unknown; onOpen?: (p: string, d?: SettingsDetail) => void; detail?: SettingsDetail }): ReactElement {
  const [sub, setSub] = useState<string>((detail && detail.sub) || (detail && detail.solver ? 'solvers' : 'bench'));
  return (
    <div data-testid="revamp-quality-clean" data-feature="AHR31">
      <div className="s-acts" style={{ padding: '0 0 12px' }}>
        <button type="button" className={'s-bt sm' + (sub === 'bench' ? ' pri' : '')} data-testid="quality-tab-bench" onClick={() => setSub('bench')}>{tr('ws.set.p_bench')}</button>
        <button type="button" className={'s-bt sm' + (sub === 'solvers' ? ' pri' : '')} data-testid="quality-tab-solvers" onClick={() => setSub('solvers')}>{tr('ws.set.p_solvers')}</button>
      </div>
      {sub === 'solvers' ? (
        <div className="s-own" data-srow="so_list"><SolversPageView api={api} solver={(detail && detail.solver) || null} /></div>
      ) : (
        <div className="s-own" data-srow="be_run"><BenchmarkPageView api={api} onOpen={onOpen} /></div>
      )}
    </div>
  );
}

export function ReadinessBadge({ r }: { r: { ok: boolean } }): ReactElement {
  return (
    <span className={'s-pill ' + (r.ok ? 'ok' : 'bad')}>
      <span aria-hidden="true">{r.ok ? '✓' : '!'}</span>
      <span className="sr-only">{tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')}</span>
    </span>
  );
}
