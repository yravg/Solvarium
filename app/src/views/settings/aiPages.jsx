// Settings › AI capabilities and Quality (CH10, CH11, CH22-CH24 seams): Chat, Agents, Orchestration, Accuracy benchmark, Solvers, Readiness.
// Moved from the Models tab (ModelSetupTab.jsx: AgentsPane, OrchPane, bench, solvers, readiness) with the same controls, test ids and calls:
// the chat default (chat.onProvider / onModel / onApply), the local model-setup server (/api/model-setup, agents, allow), ms.onBench, ms.onMention.
// Agents, Local hosts and the fallback order live on the local model-setup server (modelsetup.mjs); hosted and single-file builds say where they work.
import React from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import { modelLabel } from '../../agent/models.js';
import { PRESETS } from '../../agent/presets.js';
import { StatusPill } from '../../design/ui/index.jsx';
import { BenchmarkPage, SolversPage, ReadinessPage } from '../quality/index.js';
import { SkillLabPage } from '../skilllab/index.js';
import { Card, Ic, Pill, Row, Toggle } from './parts.jsx';
import { pageAgentOn, setPageAgentOn } from '../../agent/pageAgent.js';
import paStrings from '../../i18n/ws/pageagent.json' with { type: 'json' };
addStrings(paStrings);

const aicApi = (path, init) => fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; });
export function useAiCap(on) {
  const [st, setSt] = React.useState({ agents: null, cfg: null, orchSkill: null, err: '', rescanning: false });
  const load = React.useCallback(() => {
    if (!on) return;
    Promise.all([aicApi('/api/model-setup/agents'), aicApi('/api/model-setup'), aicApi('/api/model-setup/orchestration/skill').catch(() => null)])
      .then(([a, cfg, sk]) => setSt({ agents: a.agents, cfg, orchSkill: sk, err: '', rescanning: false }), e => setSt(s => ({ ...s, err: e.message, rescanning: false })));
  }, [on]);
  React.useEffect(load, [load]);
  const rescan = () => {
    setSt(s => ({ ...s, rescanning: true, err: '' }));
    return aicApi('/api/model-setup/agents/rescan', { method: 'POST', body: '{}' })
      .then(r => setSt(s => ({ ...s, agents: r.agents, cfg: r.cfg, err: '', rescanning: false })), e => setSt(s => ({ ...s, err: e.message, rescanning: false })));
  };
  const save = (patch) => aicApi('/api/model-setup', { method: 'PUT', body: JSON.stringify(patch) })
    .then(cfg => setSt(s => ({ ...s, cfg, err: '' })), e => setSt(s => ({ ...s, err: e.message })));
  const allow = (id) => aicApi('/api/model-setup/allow', { method: 'POST', body: JSON.stringify({ id }) })
    .then(cfg => setSt(s => ({ ...s, cfg, err: '' })), e => setSt(s => ({ ...s, err: e.message })));
  return { ...st, load, rescan, save, allow };
}

const Sel = ({ value, onChange, options, testid, label, disabled }) => (
  <select className="s-sl" value={value} onChange={e => onChange(e.target.value)} data-testid={testid} aria-label={label} disabled={disabled}>
    {options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
  </select>
);
const chatOpts = (chat) => chat.options.map(o => ({ value: o.id, label: o.label, disabled: !o.ok }));
const modelOpts = (chat) => chat.models.map(m => ({ value: m, label: modelLabel(m) }));
const See = ({ go }) => (
  <div className="s-res s-mu" data-testid="settings-see-quality">{tr('ws.set.see')} {[['bench', 'p_bench'], ['solvers', 'p_solvers'], ['ready', 'p_ready']].map(([p, k], i) => (
    <React.Fragment key={p}>{i ? ' · ' : ''}<button type="button" className="s-lk" onClick={() => go(p)}>{tr('ws.set.' + k)}</button></React.Fragment>))}</div>
);

// ---------------------------------------------------------------- Chat (CH11)
function DoItRow() {
  const [on, setOn] = React.useState(pageAgentOn);
  return <Row t={tr('pa.set_t')} d={tr('pa.set_d')} srow="chat_doit">
    <Toggle on={on} label={tr('pa.set_t')} testid="settings-pa-doit" onChange={v => { setPageAgentOn(v); setOn(v); }} /></Row>;
}
export function ChatPage({ chat, app, api, go }) {
  const list = app.sessions ? app.sessions.list() : [];
  const exportChats = () => app.downloadText('solvarium-chats.json', JSON.stringify(list, null, 2), 'application/json');
  const [all, setAll] = React.useState(false);
  const skills = all ? PRESETS : PRESETS.slice(0, 5);
  return <>
    <Card title={tr('ws.set.c_default')} desc={tr('ws.set.c_default_d')} testid="settings-chat-default">
      <Row t={tr('ws.set.r_chat_answer')} d={tr('ws.set.rd_chat_answer')} srow="chat_answer">
        <Sel value={chat.value} onChange={chat.onProvider} options={chatOpts(chat)} testid="settings-chat-provider" label={tr('ws.set.r_chat_answer')} /></Row>
      {chat.value !== 'rules' ? <Row t={tr('ws.set.r_chat_model')} d={tr('ws.set.rd_chat_model')} srow="chat_model">
        <Sel value={chat.model} onChange={chat.onModel} options={modelOpts(chat)} testid="settings-chat-model" label={tr('ws.set.r_chat_model')} /></Row> : null}
      <Row t={tr('ws.set.r_chat_next')} d={tr('ws.set.rd_chat_next')} srow="chat_next">
        <button type="button" className="s-bt sm" data-testid="settings-chat-orch" onClick={() => go('orch')}>{tr('ws.set.open_orch')}</button></Row>
      <DoItRow />
    </Card>
    <Card title={tr('ws.set.r_chat_skills')} desc={tr('ws.set.rd_chat_skills', { n: PRESETS.length })} testid="settings-chat-skills">
      <div data-srow="chat_skills">{skills.map(p => <Row key={p.id} t={p.label} d={p.hint} testid={'settings-skill-' + p.id} />)}</div>
      <Row t={tr('ws.set.all_skills')} d={tr('ws.set.all_skills_d', { n: PRESETS.length })}>
        <button type="button" className="s-bt sm" aria-expanded={all ? 'true' : 'false'} data-testid="settings-skills-all" onClick={() => setAll(a => !a)}>{all ? tr('ws.set.show_less') : tr('ws.set.view_all', { n: PRESETS.length })}</button></Row>
      <Row t={tr('ws.set.r_chat_skilllab')} d={tr('ws.set.rd_chat_skilllab')} srow="chat_skilllab">
        <button type="button" className="s-bt sm" data-testid="settings-chat-lab" onClick={() => go('lab')}>{tr('ws.set.open')}</button></Row>
    </Card>
    <Card title={tr('ws.set.c_history')} testid="settings-chat-history">
      <Row t={tr('ws.set.r_chat_history')} d={tr('ws.set.rd_chat_history')} srow="chat_history"><span className="s-mu" data-testid="settings-chat-count">{tr('ws.set.chats_kept', { n: list.length, max: 200 })}</span></Row>
      <Row t={tr('ws.set.r_chat_export')} d={tr('ws.set.rd_chat_export')} srow="chat_export">
        <button type="button" className="s-bt" disabled={!list.length} data-testid="settings-chat-export" onClick={exportChats}>{tr('ws.set.export')}</button></Row>
    </Card>
  </>;
}

// ---------------------------------------------------------------- Agents (CH10)
function AgentRow({ a, onMention }) {
  const [open, setOpen] = React.useState(false);
  const pk = a.pack, inApp = a.kind === 'app';
  return (
    <tbody data-testid={'agent-row-' + a.id}>
      <tr>
        <td title={a.name}><b>{a.name}</b></td>
        <td title={'@' + a.id}>@{a.id}</td>
        <td>{inApp ? <StatusPill tone="ok" dot={false}>{tr('roster.in_app')}</StatusPill> : <StatusPill dot={false}>{tr('roster.hermes_only')}</StatusPill>}</td>
        <td title={a.role}>{a.role}</td>
        <td><div className="s-two">
          <button type="button" className="s-bt gh sm" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? tr('roster.hide_memory') : tr('roster.memory')}</button>
          <button type="button" className="s-bt sm" data-testid={'agent-mention-' + a.id} onClick={() => onMention(a.id)}>{tr('roster.mention')}</button>
        </div></td>
      </tr>
      {open ? (
        <tr><td colSpan={5} className="wr">
          <div data-testid={'agent-memory-body-' + a.id} className="s-mem">
            <div>{a.role}{a.brand ? <span className="s-mu"> {a.brand}</span> : null}</div>
            <div><b>{tr('roster.helps')}:</b> {a.helps.join(' · ')}</div>
            <div className="s-mu">{a.memory}</div>
            {pk ? <>
              <div className="s-mu"><b>{tr('roster.pack')}:</b> {pk.version} · {tr('roster.refreshed')} {pk.refreshed} · {pk.chars.toLocaleString()} {tr('roster.chars')} · {pk.sections.length} {tr('roster.sections')}</div>
              <div className="s-mu"><b>{tr('roster.contains')}:</b> {pk.sections.join(' · ')}</div>
              <div className="s-mu"><b>{tr('roster.sources')}:</b> {pk.sources.join(' · ')}</div>
              <div className="s-mu"><b>{tr('roster.not_remember')}:</b> {tr('roster.not_remember_body')}</div>
              <div className="s-mu"><b>{tr('roster.updated')}:</b> {tr('roster.updated_body')}</div>
            </> : a.kind === 'hermes' ? <div className="s-mu">{tr('roster.hermes_note')}</div> : null}
            <div className="s-mu"><b>{tr('roster.ask_for')}:</b></div>
            {a.examples.map(e => <div key={e} className="s-mu">· {e}</div>)}
          </div>
        </td></tr>
      ) : null}
    </tbody>
  );
}

const AGENT_PROVIDER = { 'claude-code': 'claude-login', codex: 'codex-login', 'gemini-cli': 'gemini-login', opencode: 'opencode-login' };
export function AgentsPage({ ms, chat, aic, local, go }) {
  const byId = Object.fromEntries((ms.providers || []).map(p => [p.id, p]));
  const found = (aic.agents || []).filter(a => !a.builtIn && a.found).length;
  const agents = ms.agents || [];
  return (
    <div data-testid="aic-agents">
      {local ? <div className="s-top-acts" data-srow="ag_detected"><span className="s-mu" data-testid="aic-detected">{tr('ws.aic.detected', { n: found })}</span>
        <button type="button" className="s-bt sm" disabled={!!aic.rescanning} onClick={aic.rescan || aic.load} title={tr('ws.aic.refresh_tip')} data-testid="aic-refresh">{tr('ws.aic.refresh')}</button></div> : null}
      <Card title={tr('ws.aic.skedy')} right={<Pill tone="ok">{tr('ws.aic.built_in')}</Pill>} testid="aic-agent-skedy">
        <Row t={tr('modelsetuptab.answer_with')} srow="ag_skedy"><Sel value={chat.value} onChange={chat.onProvider} options={chatOpts(chat)} testid="models-default" label={tr('modelsetuptab.answer_with')} /></Row>
        {chat.value !== 'rules' ? <Row t={tr('modelsetuptab.model')}><Sel value={chat.model} onChange={chat.onModel} options={modelOpts(chat)} testid="models-default-model" label={tr('modelsetuptab.model')} /></Row> : null}
        {chat.onApply ? <Row t={tr('modelsetuptab.apply_mode')} d={tr('modelsetuptab.a_model_only_phrases_the_request_every') + ' ' + tr('modelsetuptab.apply_explain')} srow="ag_apply">
          <Sel value={chat.apply} onChange={chat.onApply} testid="models-apply-mode" label={tr('modelsetuptab.apply_mode')} options={[{ value: 'accept', label: tr('agenttab.apply_accept') }, { value: 'auto', label: tr('agenttab.apply_auto') }]} /></Row>
          : <div className="s-res s-mu">{tr('modelsetuptab.a_model_only_phrases_the_request_every')} {tr('modelsetuptab.apply_explain')}</div>}
      </Card>
      {!local ? <div className="s-ind" data-testid="aic-local-only">{tr('ws.aic.local_only')}</div> : null}
      {aic.err ? <div role="alert" className="s-ind bad">{aic.err}</div> : null}
      {(aic.agents || []).some(a => !a.builtIn) ? (
        <Card title={tr('ws.set.c_coding')} testid="settings-coding-agents">
          {(aic.agents || []).filter(a => !a.builtIn).map(a => {
            const pid = a.providerId || AGENT_PROVIDER[a.id], prov = pid ? byId[pid] : null;
            const on = !aic.cfg || !aic.cfg.agents || !aic.cfg.agents[a.id] || aic.cfg.agents[a.id].on !== false;
            const modelTid = a.id === 'claude-code' ? 'aic-agent-model-claude-code' : 'aic-agent-model-' + a.id;
            const onTid = a.id === 'claude-code' ? 'aic-agent-on-claude-code' : 'aic-agent-on-' + a.id;
            const note = prov ? (a.id === 'claude-code' ? tr('ws.aic.cc_note') : tr('ws.aic.cli_note', { provider: prov.name })) + ' ' + tr(prov.ready ? 'modelsetuptab.connected' : 'modelsetuptab.not_connected') + '.' : tr('ws.aic.not_run');
            return (
              <div key={a.id} className="s-r" data-testid={'aic-agent-' + a.id} data-found={a.found ? '1' : '0'} data-srow={a.id === 'claude-code' ? 'ag_cc' : undefined}>
                <span className={'s-dot' + (a.found ? ' ok' : '')} aria-hidden="true" />
                <div className="s-rt"><b>{a.name} <code className="s-mono s-mu">{a.bin}</code></b>
                  <span>{tr(a.found ? 'ws.aic.found' : 'ws.aic.not_found')}. {note}</span></div>
                {prov ? <div className="s-rc">
                  <Sel value={prov.model} testid={modelTid} disabled={!on} label={tr('modelsetuptab.model')}
                    onChange={m => prov.onSave({ model: m })} options={[...new Set([prov.model, ...(prov.models || [])].filter(Boolean))].map(m => ({ value: m, label: modelLabel(m) }))} />
                  <span className="s-mu">{tr('ws.aic.on')}</span>
                  <Toggle on={on} testid={onTid} label={tr('ws.aic.on_tip', { name: a.name })} onChange={v => aic.save({ agents: { [a.id]: { on: v } } })} />
                </div> : null}
              </div>
            );
          })}
        </Card>
      ) : null}
      <Card title={tr('ws.aic.team')} right={<span className="s-mu">{agents.length}</span>} desc={tr('roster.intro')} testid="models-agents">
        <div data-srow="ag_team" className="s-tb">
          <table className="s-t" aria-label={tr('roster.title')}>
            <colgroup><col style={{ width: 130 }} /><col style={{ width: 125 }} /><col style={{ width: 96 }} /><col /><col style={{ width: 170 }} /></colgroup>
            <thead><tr><th scope="col">{tr('ws.asst.col_agent')}</th><th scope="col">{tr('ws.asst.col_mention')}</th><th scope="col">{tr('ws.asst.col_runs')}</th><th scope="col">{tr('ws.asst.col_role')}</th><th scope="col" aria-label={tr('ws.asst.col_actions')} /></tr></thead>
            {agents.map(a => <AgentRow key={a.id} a={a} onMention={ms.onMention} />)}
          </table>
        </div>
      </Card>
      <See go={go} />
    </div>
  );
}

// ---------------------------------------------------------------- Orchestration (CH10)
const ORCH_CMD = '/orchestration';
const ORCH_EXAMPLES = [
  {
    id: 'handoff',
    icon: 'flow',
    title: 'ws.set.orx_handoff',
    summary: 'Move ownership to another agent with enough context to continue.',
    prompt: 'Use /orchestration to hand this billing settings task to the idle Claude agent. Include the goal, current context, and what they should finish next.',
  },
  {
    id: 'worktree-handoff',
    icon: 'flow',
    title: 'ws.set.orx_worktree',
    summary: 'Move work to an agent that is already running in a different branch.',
    prompt: 'Use /orchestration to hand this settings cleanup to the agent in the settings-polish worktree. Send the goal, relevant files, and expected result.',
  },
  {
    id: 'child-sequence',
    icon: 'list',
    title: 'ws.set.orx_sequence',
    summary: 'Use child agents one after another when each phase depends on the last.',
    prompt: 'Use /orchestration to run this auth refactor in phases: plan, backend, UI, then tests. Start each child agent after the previous phase is done.',
  },
  {
    id: 'child-parallel',
    icon: 'chart',
    title: 'ws.set.orx_parallel',
    summary: 'Split non-overlapping investigation or implementation tasks across child agents.',
    prompt: 'Use /orchestration to split this auth refactor across parallel child agents: API contract, backend call sites, UI flow, and test gaps.',
  },
  {
    id: 'child-worktrees',
    icon: 'cpu',
    title: 'ws.set.orx_prs',
    summary: 'Give each child agent its own worktree so parallel implementation stays reviewable.',
    prompt: 'Use /orchestration to split this onboarding update into smaller PRs, each in its own child worktree: setup state, settings UI, copy, and tests.',
  },
];

export function OrchPage({ ms, chat, aic, local, go }) {
  const [selectedEx, setSelectedEx] = React.useState(null);
  const [copiedPrompt, setCopiedPrompt] = React.useState(false);
  const [copiedCmd, setCopiedCmd] = React.useState(false);

  const byId = Object.fromEntries(ms.providers.map(p => [p.id, p]));
  const chatWho = chat.value === 'rules' ? tr('ws.aic.rules') : tr('ws.aic.skedy') + ' · ' + ((byId[chat.value] || {}).name || chat.value) + ' · ' + modelLabel(chat.model);
  const jev = byId.typesafe;
  const fb = ((aic.cfg && aic.cfg.orchestration) || {}).fallback || [];
  const pickable = ms.providers.filter(p => p.kind !== 'systemone' && p.kind !== 'claude-cli' && p.id !== chat.value && !fb.includes(p.id));
  const set = (list) => aic.save({ orchestration: { fallback: list } });
  const move = (i, d) => { const l = fb.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; set(l); };
  const pausedById = Object.fromEntries(((aic.cfg && aic.cfg.paused) || []).map(h => [h.id, h]));
  const pause = (id, name) => { const h = pausedById[id]; return h ? <><span className="s-mu s-badink" title={h.reason} data-testid={'aic-paused-' + id}>{tr('ws.aic.paused', { time: new Date(h.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</span>
    <button type="button" className="s-bt sm" onClick={() => aic.allow(id)} aria-label={tr('ws.aic.allow_tip', { name })} data-testid={'aic-allow-' + id}>{tr('ws.aic.allow')}</button></> : null; };

  const skillInfo = aic.orchSkill || { installed: true, command: 'npx skills@1.7.2 add https://github.com/stablyai/orca --skill orchestration --global', slashCommand: '/orchestration', agentsWithSkill: ['claude-code', 'cursor-agent', 'antigravity', 'opencode'] };
  const agents = aic.agents || [];
  const detectedAgents = agents.filter(a => !a.builtIn && a.found);
  const skillAgents = new Set(skillInfo.agentsWithSkill || []);
  const agentsWithCoverage = detectedAgents.filter(a => skillAgents.has(a.id));
  const coverageSummary = detectedAgents.length === 0
    ? 'No agent CLIs detected on PATH. Install agents in Settings › Agents, then re-check.'
    : agentsWithCoverage.length === detectedAgents.length
      ? `All ${detectedAgents.length} detected agents have the skill.`
      : `${agentsWithCoverage.length} of ${detectedAgents.length} detected agents have the skill.`;

  const depth = (aic.cfg && aic.cfg.orchestration && typeof aic.cfg.orchestration.nestedWorkerDepth === 'number') ? aic.cfg.orchestration.nestedWorkerDepth : 1;
  const autoRelease = !aic.cfg || !aic.cfg.orchestration || aic.cfg.orchestration.workerAutoRelease !== false;

  const onCopy = (text, setFlag) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(text);
        setFlag(true);
        setTimeout(() => setFlag(false), 2000);
      }
    } catch {
    }
  };

  return (
    <div data-testid="aic-orch">
      <Card title={tr('ws.set.r_or_skill')} desc={tr('ws.set.rd_or_skill')} testid="settings-orch-skill" right={<Pill tone={skillInfo.installed ? 'ok' : 'warn'}>{skillInfo.installed ? tr('ws.set.or_ready') : tr('ws.set.or_not_installed')}</Pill>}>
        <div data-srow="or_skill" style={{ padding: '4px 16px 12px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <button type="button" className="s-bt sm" data-testid="orch-copy-install" onClick={() => onCopy(skillInfo.command, setCopiedCmd)}>{copiedCmd ? tr('ws.set.or_copied_cmd') : tr('ws.set.or_copy_cmd')}</button>
            <button type="button" className="s-bt gh sm" data-testid="orch-recheck" onClick={aic.load}>{tr('ws.set.or_recheck')}</button>
            <span className="s-mu" style={{ fontSize: 12 }}>{skillInfo.installed ? tr('ws.set.or_detected') : tr('ws.set.or_run_cmd')}</span>
          </div>
          <div data-srow="or_coverage">
            <h3 style={{ margin: '10px 0 4px', fontSize: 13, fontWeight: 600 }}>{tr('ws.set.r_or_coverage')}</h3>
            <p className="s-mu" style={{ fontSize: 12, margin: '0 0 10px' }}>{coverageSummary}</p>
            <div className="s-cov-grid" style={{ padding: 0 }}>
              {(detectedAgents.length ? detectedAgents : agents.filter(a => !a.builtIn)).map(a => {
                const ok = skillAgents.has(a.id);
                return (
                  <span key={a.id} className={'s-cov-chip ' + (ok ? 'ok' : 'missing')} data-testid={'orch-cov-' + a.id}>
                    <span className={'s-dot' + (ok ? ' ok' : '')} aria-hidden="true" />
                    <b>{a.name}</b>
                    <span className="s-mu">{ok ? tr('ws.set.or_ready') : a.found ? tr('ws.set.or_missing') : tr('ws.set.or_not_found')}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      <Card title={tr('ws.set.or_runtime')} testid="settings-orch-runtime">
        <Row t={tr('ws.set.r_or_depth')} d={tr('ws.set.rd_or_depth')} srow="or_depth" testid="settings-orch-depth">
          <input type="number" min="1" max="10" className="s-in" style={{ width: 68 }} value={depth}
            onChange={e => aic.save({ orchestration: { nestedWorkerDepth: Math.max(1, parseInt(e.target.value, 10) || 1) } })}
            data-testid="orch-nested-depth" aria-label={tr('ws.set.r_or_depth')} />
        </Row>
        <Row t={tr('ws.set.r_or_release')} d={tr('ws.set.rd_or_release')} srow="or_release" testid="settings-orch-release">
          <Toggle on={autoRelease} label={tr('ws.set.r_or_release')} testid="orch-auto-release" onChange={v => aic.save({ orchestration: { workerAutoRelease: v } })} />
        </Row>
      </Card>

      <Card title={tr('ws.set.r_or_examples')} desc={tr('ws.set.rd_or_examples')} right={<span className="s-bd">{ORCH_CMD}</span>} testid="settings-orch-examples">
        <div data-srow="or_examples" className="s-ex-grid">
          {ORCH_EXAMPLES.map(ex => (
            <button key={ex.id} type="button" className="s-ex-card" data-testid={'orch-ex-' + ex.id} onClick={() => setSelectedEx(ex)}>
              <div className="s-ex-ic"><Ic n={ex.icon} s={16} /></div>
              <div className="s-ex-body">
                <div className="s-ex-title">{tr(ex.title)}</div>
                <div className="s-ex-sum">{ex.summary}</div>
              </div>
            </button>
          ))}
        </div>
      </Card>

      <Card title={tr('ws.set.c_tasks')} testid="settings-orch-tasks">
        <div data-srow="or_tasks" className="s-tb">
          <table className="s-t" aria-label={tr('ws.set.c_tasks')}>
            <colgroup><col style={{ width: 280 }} /><col /></colgroup>
            <thead><tr><th scope="col">{tr('ws.aic.col_task')}</th><th scope="col">{tr('ws.aic.col_who')}</th></tr></thead>
            <tbody>
              <tr data-testid="aic-task-chat"><td className="wr">{tr('ws.aic.t_chat')}</td><td className="wr">{chatWho}</td></tr>
              <tr data-testid="aic-task-decide"><td className="wr">{tr('ws.aic.t_decide')}</td><td className="wr">{jev && jev.ready ? jev.name : tr('ws.aic.rules')}</td></tr>
              <tr data-testid="aic-task-risk"><td className="wr">{tr('ws.aic.t_risk')}</td><td className="wr">{chatWho}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={tr('ws.aic.fallback')} testid="settings-orch-fallback">
        {!local ? <div className="s-res s-mu" data-testid="aic-local-only">{tr('ws.aic.local_only')}</div> : (
          <ol className="s-fb" data-testid="aic-fallback" data-srow="or_fallback">
            <li data-srow="or_pause"><span className="n">1</span><b>{chat.value === 'rules' ? tr('ws.aic.rules') : (byId[chat.value] || {}).name}</b><span className="s-mu">{tr('ws.aic.primary')}</span><span className="s-sp" />{pause(chat.value, (byId[chat.value] || {}).name)}</li>
            {fb.map((id, i) => { const p = byId[id] || { name: id }; return (
              <li key={id} data-testid={'aic-fb-' + id}><span className="n">{i + 2}</span><span className={'s-dot' + (p.ready ? ' ok' : '')} aria-hidden="true" /><b>{p.name}</b>
                {!p.ready ? <span className="s-mu">{tr('ws.aic.skipped')}</span> : null}<span className="s-sp" />{pause(id, p.name)}
                <button type="button" className="s-bt gh sm" disabled={!i} aria-label={tr('ws.aic.up', { name: p.name })} onClick={() => move(i, -1)}><Ic n="up" s={12} /></button>
                <button type="button" className="s-bt gh sm" disabled={i === fb.length - 1} aria-label={tr('ws.aic.down', { name: p.name })} onClick={() => move(i, 1)}><Ic n="down" s={12} /></button>
                <button type="button" className="s-bt gh sm" aria-label={tr('ws.aic.remove', { name: p.name })} onClick={() => set(fb.filter(x => x !== id))}>×</button>
              </li>); })}
            {chat.value === 'rules' ? <li className="s-mu" data-testid="aic-fb-idle">{tr('ws.aic.fb_idle')}</li>
              : <li><span className="n">{fb.length + 2}</span><b>{tr('ws.aic.rules')}</b><span className="s-mu">{tr('ws.aic.rules_last')}</span></li>}
            {pickable.length ? <li><select className="s-sl" value="" data-testid="aic-fb-add" aria-label={tr('ws.aic.add_fb')} onChange={e => e.target.value && set([...fb, e.target.value])}>
              {[{ value: '', label: tr('ws.aic.add_fb') }, ...pickable.map(p => ({ value: p.id, label: p.name + (p.ready ? '' : ' — ' + tr('modelsetuptab.not_connected')) }))].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select></li> : null}
          </ol>
        )}
        {aic.err ? <div role="alert" className="s-res s-ind bad">{aic.err}</div> : null}
      </Card>

      <See go={go} />

      {selectedEx ? (
        <div className="s-dialog-scrim" data-testid="orch-example-dialog" onClick={() => setSelectedEx(null)}>
          <div className="s-dialog" onClick={e => e.stopPropagation()}>
            <div className="s-dialog-hd">
              <div className="s-ex-ic"><Ic n={selectedEx.icon} s={16} /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600 }}>{tr(selectedEx.title)}</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--s-muted)' }}>{selectedEx.summary}</p>
              </div>
            </div>
            <div className="s-dialog-bd">
              <div className="s-prompt-box">
                {selectedEx.prompt.split(ORCH_CMD).map((part, idx, arr) => (
                  <React.Fragment key={idx}>
                    {part}
                    {idx < arr.length - 1 ? <b style={{ color: 'var(--s-text)', fontWeight: 700 }}>{ORCH_CMD}</b> : null}
                  </React.Fragment>
                ))}
              </div>
            </div>
            <div className="s-dialog-ft">
              <button type="button" className="s-bt gh sm" onClick={() => setSelectedEx(null)}>{tr('ws.set.or_done')}</button>
              <button type="button" className="s-bt sm" data-testid="orch-copy-prompt" onClick={() => onCopy(selectedEx.prompt, setCopiedPrompt)}>{copiedPrompt ? tr('ws.set.or_copied_prompt') : tr('ws.set.or_copy_prompt')}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Quality: the CH22-CH24 pages (quality/index.js) plus today's panels
function Score({ label, r, hint }) {
  if (!r) return null;
  return (
    <tr className={r.pct >= 95 ? 'ok' : r.pct >= 75 ? 'warn' : 'bad'}>
      <td title={label}><b>{label}</b></td><td className="wr">{hint}</td><td className="num">{r.pass}/{r.total}</td><td className="num">{r.pct}%</td>
    </tr>
  );
}
function Misses({ title, r }) {
  const bad = r ? r.rows.filter(x => !x.pass) : [];
  if (!bad.length) return null;
  return <details><summary>{tr('modelsetuptab.missed', { title, length: bad.length })}</summary>{bad.map(x => <div key={x.q} className="s-miss">{x.q}<small>{x.why}</small></div>)}</details>;
}
// Skill Lab (CH15-CH17): the views/skilllab page; detail.skillId (openSkillLab, "Send to Skill Lab") opens that skill's editor.
export function LabPage({ api, onOpen, detail }) {
  return <div className="s-own" data-srow="sl_lab"><SkillLabPage key={detail.skillId || ''} api={api} onOpen={onOpen} skillId={detail.skillId || null} tab={detail.tab} /></div>;
}

// The Quality pages (CH22-CH24, views/quality) are the approved design and come first; the Models tab's panels follow under them with
// every control and test id they had (models-bench and its Run, models-solvers, models-readiness).
export function BenchPage({ ms, api, onOpen }) {
  const b = ms.bench || {}, [benchId, setBenchId] = React.useState('');
  const ready = ms.providers.filter(p => p.ready && p.kind !== 'systemone'); // a decision model is benchmarked by scripts/bench-jev.mjs
  return <>
    <div className="s-own"><BenchmarkPage api={api} onOpen={onOpen} /></div>
    <div className="s-col wide"><Card title={tr('modelsetuptab.accuracy_benchmark')} desc={tr('modelsetuptab.planner_requests_on_the_riverside_depot', { benchCases: ms.benchCases }) + ' ' + tr('modelsetuptab.broad_set', { core: ms.benchCases, broad: ms.broadCases })} testid="models-bench"
      right={<span className="s-two" data-srow="be_run">
        <select className="s-sl" value={benchId} onChange={e => setBenchId(e.target.value)} aria-label={tr('ws.asst.bench_model')}>
          <option value="">{tr('modelsetuptab.rules_only')}</option>
          {ready.map(p => <option key={p.id} value={p.id}>{p.name} · {modelLabel(p.model)}</option>)}
        </select>
        <button type="button" className="s-bt pri" disabled={b.busy} onClick={() => ms.onBench(benchId)}>{b.busy ? tr('modelsetuptab.running') : tr('modelsetuptab.run')}</button></span>}>
      <div className="s-tb">
        <table className="s-t" aria-label={tr('modelsetuptab.accuracy_benchmark')}>
          <colgroup><col style={{ width: 220 }} /><col /><col style={{ width: 90 }} /><col style={{ width: 70 }} /></colgroup>
          <thead><tr><th scope="col">{tr('ws.asst.col_set')}</th><th scope="col">{tr('ws.asst.col_what')}</th><th scope="col" className="num">{tr('ws.asst.col_passed')}</th><th scope="col" className="num">{tr('ws.asst.col_score')}</th></tr></thead>
          <tbody>
            {!b.rules && !b.broad && !b.model && !b.pipeline ? <tr><td colSpan={4} className="s-mu">{tr('ws.asst.not_run')}</td></tr> : null}
            <Score label={tr('modelsetuptab.rule_parser')} hint={tr('modelsetuptab.built_in_offline')} r={b.rules} />
            <Score label={tr('modelsetuptab.broad_rules')} hint={b.broad ? tr('modelsetuptab.broad_hint', { pending: b.broad.pendingCount || 0 }) : ''} r={b.broad} />
            <Score label={tr('modelsetuptab.model_alone')} hint={tr('modelsetuptab.its_tool_call_before_any_rule_check')} r={b.model} />
            <Score label={tr('modelsetuptab.chat_pipeline')} hint={tr('modelsetuptab.model_rule_check_what_the_chat_proposes')} r={b.pipeline} />
          </tbody>
        </table>
      </div>
      {b.error ? <div role="alert" className="s-res s-ind bad">{b.error}</div> : null}
      <Misses title={tr('modelsetuptab.rule_parser')} r={b.rules} />
      <Misses title={tr('modelsetuptab.broad_rules')} r={b.broad ? { rows: b.broad.rows.filter(x => !x.pending) } : null} />
      <Misses title={tr('modelsetuptab.model_alone')} r={b.model} />
      <Misses title={tr('modelsetuptab.chat_pipeline')} r={b.pipeline} />
      {ms.autoresearch && ms.autoresearch.score != null ? <div data-testid="models-autoresearch" className="s-res s-mu">{tr('modelsetuptab.autoresearch_best', { score: ms.autoresearch.score, date: String(ms.autoresearch.at || '').slice(0, 10) })}</div> : null}
    </Card></div>
  </>;
}

const SOLVERS = ['cpm', 'level', 'opt', 'spider', 'gen'];
export function SolversListPage({ api, detail }) {
  return <>
    <div className="s-own"><SolversPage api={api} solver={detail.solver || null} /></div>
    <div className="s-col wide"><Card title={tr('ws.asst.solvers')} desc={tr('modelsetuptab.solvers')} testid="models-solvers">
      <div className="s-tb" data-srow="so_list">
        <table className="s-t" aria-label={tr('ws.asst.solvers')}>
          <colgroup><col style={{ width: 300 }} /><col /></colgroup>
          <thead><tr><th scope="col">{tr('ws.asst.col_solver')}</th><th scope="col">{tr('ws.asst.col_role')}</th></tr></thead>
          <tbody>{SOLVERS.map(k => <tr key={k} data-testid={'models-solver-' + k}><td className="wr"><b>{tr('modelsetuptab.solver_' + k)}</b></td><td className="wr">{tr('modelsetuptab.solver_' + k + '_d')}</td></tr>)}</tbody>
        </table>
      </div>
    </Card></div>
  </>;
}

export function ReadyPage({ ms, api, onOpen, detail }) {
  return <>
    <div className="s-own"><ReadinessPage api={api} onOpen={onOpen} focus={detail.focus || null} /></div>
    <div className="s-col wide"><Card title={tr('modelsetuptab.readiness')} testid="models-readiness">
      <div data-srow="rd_list">
        {ms.readiness.map(r => (
          <div key={r.label} className="s-r">
            <span className={'s-chk ' + (r.ok ? 'ok' : 'warn')} aria-hidden="true" data-ok={r.ok ? '1' : '0'}>{r.ok ? '✓' : '!'}</span>
            <span className="sr-only">{tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')}: </span>
            <div className="s-rt"><b>{r.label}</b><span>{r.detail}</span></div>
          </div>
        ))}
      </div>
    </Card></div>
  </>;
}
