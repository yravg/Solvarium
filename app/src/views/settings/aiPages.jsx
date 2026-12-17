// Settings › AI & Quality pages (AHR02, AHR30, AHR31): cleaned Agents roster (0 Hermes-only, 0 personal bots),
// removed Orca coding-agent orchestration bloat, and single clean Quality views (no duplicate legacy bottom cards).
import React from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import { StatusPill } from '../../design/ui/index.jsx';
import { BenchmarkPage, SolversPage } from '../quality/index.js';
import { SkillLabPage } from '../skilllab/index.js';
import { Card } from './parts.jsx';
import { filterRunnableSpecialists } from '../../workspace/windows/f215Model.js';
import paStrings from '../../i18n/ws/pageagent.json' with { type: 'json' };
addStrings(paStrings);

const aicApi = (path, init) => fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } })
  .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; });

export function useAiCap(on) {
  const [st, setSt] = React.useState({ agents: null, cfg: null, err: '', rescanning: false });
  const load = React.useCallback(() => {
    if (!on) return;
    Promise.all([aicApi('/api/model-setup/agents'), aicApi('/api/model-setup')])
      .then(([a, cfg]) => setSt({ agents: a.agents, cfg, err: '', rescanning: false }), e => setSt(s => ({ ...s, err: e.message, rescanning: false })));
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

function AgentRow({ a, onMention }) {
  const [open, setOpen] = React.useState(false);
  const pk = a.pack;
  return (
    <tbody data-testid={'agent-row-' + a.id}>
      <tr>
        <td title={a.name}><b>{a.name}</b></td>
        <td title={'@' + a.id}>@{a.id}</td>
        <td><StatusPill tone="ok" dot={false}>{tr('roster.in_app')}</StatusPill></td>
        <td title={a.roleText}>{a.roleText}</td>
        <td><div className="s-two">
          <button type="button" className="s-bt gh sm" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? tr('roster.hide_memory') : tr('roster.memory')}</button>
          <button type="button" className="s-bt sm" data-testid={'agent-mention-' + a.id} onClick={() => onMention && onMention(a.id)}>{tr('roster.mention')}</button>
        </div></td>
      </tr>
      {open ? (
        <tr><td colSpan={5} className="wr">
          <div data-testid={'agent-memory-body-' + a.id} className="s-mem">
            <div>{a.roleText}{a.brand ? <span className="s-mu"> {a.brand}</span> : null}</div>
            {a.helps.length ? <div><b>{tr('roster.helps')}:</b> {a.helps.join(' · ')}</div> : null}
            <div className="s-mu">{a.memoryText}</div>
            {pk ? <>
              <div className="s-mu"><b>{tr('roster.pack')}:</b> {pk.version} · {tr('roster.refreshed')} {pk.refreshed} · {pk.chars.toLocaleString()} {tr('roster.chars')} · {pk.sections.length} {tr('roster.sections')}</div>
              <div className="s-mu"><b>{tr('roster.contains')}:</b> {pk.sections.join(' · ')}</div>
              <div className="s-mu"><b>{tr('roster.sources')}:</b> {pk.sources.join(' · ')}</div>
            </> : null}
            {a.examples.length ? <div className="s-mu"><b>{tr('roster.ask_for')}:</b></div> : null}
            {a.examples.map(e => <div key={e} className="s-mu">· {e}</div>)}
          </div>
        </td></tr>
      ) : null}
    </tbody>
  );
}

function AgentsPage({ ms }) {
  const agents = filterRunnableSpecialists(ms && ms.agents);
  return (
    <div data-testid="aic-agents">
      <Card title={tr('ws.aic.team')} right={<span className="s-mu">{agents.length}</span>} desc={tr('roster.intro')} testid="models-agents">
        <div data-srow="ag_team" className="s-tb">
          <table className="s-t" aria-label={tr('roster.title')}>
            <colgroup><col style={{ width: 130 }} /><col style={{ width: 125 }} /><col style={{ width: 96 }} /><col /><col style={{ width: 170 }} /></colgroup>
            <thead><tr><th scope="col">{tr('ws.asst.col_agent')}</th><th scope="col">{tr('ws.asst.col_mention')}</th><th scope="col">{tr('ws.asst.col_runs')}</th><th scope="col">{tr('ws.asst.col_role')}</th><th scope="col" aria-label={tr('ws.asst.col_actions')} /></tr></thead>
            {agents.map(a => <AgentRow key={a.id} a={a} onMention={ms && ms.onMention} />)}
          </table>
        </div>
      </Card>
    </div>
  );
}

export function LabPage({ api, onOpen, detail }) {
  return <div className="s-own" data-srow="sl_lab"><SkillLabPage key={(detail && detail.skillId) || ''} api={api} onOpen={onOpen} skillId={(detail && detail.skillId) || null} tab={detail && detail.tab} /></div>;
}

export function QualityPage({ api, onOpen, detail }) {
  const [sub, setSub] = React.useState((detail && detail.sub) || (detail && detail.solver ? 'solvers' : 'bench'));
  return (
    <div data-testid="revamp-quality-clean" data-feature="AHR31">
      <div className="s-acts" style={{ padding: '0 0 12px' }}>
        <button type="button" className={'s-bt sm' + (sub === 'bench' ? ' pri' : '')} data-testid="quality-tab-bench" onClick={() => setSub('bench')}>{tr('ws.set.p_bench')}</button>
        <button type="button" className={'s-bt sm' + (sub === 'solvers' ? ' pri' : '')} data-testid="quality-tab-solvers" onClick={() => setSub('solvers')}>{tr('ws.set.p_solvers')}</button>
      </div>
      {sub === 'solvers'
        ? <div className="s-own" data-srow="so_list"><SolversPage api={api} solver={(detail && detail.solver) || null} /></div>
        : <div className="s-own" data-srow="be_run"><BenchmarkPage api={api} onOpen={onOpen} /></div>}
    </div>
  );
}

export function ReadinessBadge({ r }) {
  return (
    <span className={'s-pill ' + (r.ok ? 'ok' : 'bad')}>
      <span aria-hidden="true">{r.ok ? '✓' : '!'}</span>
      <span className="sr-only">{tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')}</span>
    </span>
  );
}
