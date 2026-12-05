import React from 'react';
import { tr } from '../../i18n/index.js';
import { LOGIN_PRESET, isCliLoginKind, modelLabel, presetById, providerFor, readModelConfig } from '../../agent/models.js';
import { filterModels, savePatch } from '../../workspace/logic/cliModels.js';
import { cliPickRows } from '../../workspace/logic/homeCli.js';
import { deskJson } from '../homeDesk.js';
import { bestEffort } from '../../util/safe.js';
import { setPick } from './useChatShell.js';
import './model-chooser.css';

const MAX_ROWS = 60, CLI_DEFAULT = '';

function Chooser({ title, items, selected, saving, error, onSelect, onBack, onDefault }) {
  const [q, setQ] = React.useState(''), [act, setAct] = React.useState(0);
  const list = React.useRef(null);
  const f = filterModels(items, q, MAX_ROWS);
  const rows = f.customId ? [...f.matches, f.customId] : f.matches;
  const at = Math.min(act, Math.max(0, rows.length - 1));
  React.useEffect(() => { const el = list.current && list.current.querySelector('.act'); if (el) el.scrollIntoView({ block: 'nearest' }); }, [at]);
  const keys = (e) => {
    if (!['Escape', 'ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
    e.stopPropagation();
    if (e.key === 'Enter' && e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    if (e.key === 'Escape') onBack();
    else if (e.key === 'Enter') { if (rows[at] && !saving) onSelect(rows[at]); }
    else if (rows.length) setAct((at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
  };
  return (
    <div className="hc-mch" onKeyDown={keys} data-testid="hc-mch">
      <div className="hc-mch-h">
        <button type="button" className="hc-mx-b" data-testid="hc-mch-back" onClick={onBack}>{tr('ws.chat.mc_back')}</button>
        <b title={title}>{title}</b>
        <span className="hc-mch-n">{tr('ws.chat.mc_count', { n: f.total })}</span>
      </div>
      <input className="hc-mch-q" autoFocus value={q} onChange={e => { setQ(e.target.value); setAct(0); }} placeholder={tr('ws.chat.mc_search')}
        aria-label={tr('ws.chat.mc_search')} data-testid="hc-mch-search" autoComplete="off" spellCheck={false} />
      {error ? <div className="hc-mch-err" role="alert" data-testid="hc-mch-error">{error}</div> : null}
      {onDefault ? <button type="button" className="hc-mx-b" disabled={saving} data-testid="hc-mch-default" onClick={onDefault}>{tr('ws.chat.mc_cli_default')}</button> : null}
      <div className="hc-mch-l" ref={list} role="listbox" aria-label={tr('ws.chat.mc_list', { name: title })}>
        {rows.map((id, i) => {
          const custom = !!f.customId && i === rows.length - 1;
          return (
            <button key={(custom ? 'c:' : 'm:') + id} type="button" role="option" aria-selected={id === selected} disabled={saving}
              className={'hc-mch-o' + (i === at ? ' act' : '') + (id === selected ? ' on' : '')} data-testid={custom ? 'hc-mch-custom' : 'hc-mch-item'} data-model={id}
              onMouseMove={() => setAct(i)} onClick={() => onSelect(id)}>{custom ? tr('ws.chat.mc_custom', { id }) : modelLabel(id)}</button>
          );
        })}
        {rows.length ? null : <div className="hc-mch-note">{tr('ws.chat.mc_empty')}</div>}
        {f.truncated ? <div className="hc-mch-note">{tr('ws.chat.mc_more', { n: f.matches.length, total: f.total })}</div> : null}
      </div>
      {saving ? <div className="hc-mch-note" role="status">{tr('ws.chat.mc_saving')}</div> : null}
    </div>
  );
}

export default function ModelSection({ app, agChat, local, clis, online, close }) {
  const [open, setOpen] = React.useState(null), [saving, setSaving] = React.useState(false), [error, setError] = React.useState('');
  const [cliInfo, setCliInfo] = React.useState({});
  const was = React.useRef(null), root = React.useRef(null);
  React.useLayoutEffect(() => {
    if (open || !was.current) return;
    const el = root.current && root.current.querySelector('[data-testid="hc-mx-open-' + was.current + '"]');
    was.current = null; if (el) el.focus();
  }, [open]);
  React.useEffect(() => {
    if (!local) return undefined;
    let live = true;
    deskJson('/api/agents/cli/models').then(j => { if (live) setCliInfo(Object.fromEntries((j.clis || []).map(c => [c.id, c]))); })
      .catch((e) => { bestEffort('no CLI model list: the chooser still takes a typed id')(e); });
    return () => { live = false; };
  }, [local]);
  const cfg = app.state.agent.model || readModelConfig(window.localStorage);
  const options = (agChat && agChat.options) || [];
  const providers = options.filter(o => o.ok && o.id !== 'rules' && !isCliLoginKind(presetById(o.id).kind)).map(o => {
    const p = providerFor(cfg, o.id);
    return { key: o.id, id: o.id, name: presetById(o.id).name, model: p.model, items: [p.model, ...(p.models || [])], ready: true };
  });
  const engines = local ? cliPickRows(clis, options, agChat && agChat.value, LOGIN_PRESET).filter(r => r.installed && r.provider).map(r => {
    const saved = ((cfg.providers || {})[r.provider] || {}).model || '';
    const info = cliInfo[r.id] || {}, picked = info.picked || '';
    return { key: 'cli-' + r.id, cli: r.id, id: r.provider, name: r.name, model: picked || saved, items: [picked, saved, ...(info.models || [])], ready: r.ready, picked };
  }) : [];
  const rows = [...providers, ...engines];
  if (!rows.length) return null;
  const cur = rows.find(r => r.key === open);
  const back = () => { was.current = open; setOpen(null); setError(''); };
  const save = async (model) => {
    const patch = model === CLI_DEFAULT ? null : savePatch(cur.id, model, cur.ready);
    if (patch) {
      await app.agentModelSet(patch);
      await new Promise(done => app.setState({}, done));
      const now = app.state.agent.model;
      if (!now || ((now.providers || {})[cur.id] || {}).model !== model) throw new Error(((app.state.agent.modelTests || {})[cur.id] || {}).detail || tr('ws.chat.mc_failed'));
    }
    if (cur.cli) {
      await deskJson('/api/agents/cli/models', { method: 'PUT', body: JSON.stringify({ cli: cur.cli, model }) });
      setCliInfo(i => ({ ...i, [cur.cli]: { ...i[cur.cli], picked: model } }));
    }
    if (patch && cur.ready && !online) setPick({ model: 'local:' + cur.id, last: 'local:' + cur.id });
  };
  const select = async (model) => {
    setSaving(true); setError('');
    try { await save(model); setSaving(false); close(); }
    catch (e) { setSaving(false); setError(e.message || tr('ws.chat.mc_failed')); }
  };
  return (
    <div className="hc-mx" ref={root} data-testid="hc-pk-models">
      {cur ? <Chooser title={cur.name} items={cur.items} selected={cur.model} saving={saving} error={error} onSelect={select} onBack={back} onDefault={cur.cli && cur.picked ? () => select(CLI_DEFAULT) : null} /> : <>
        <span className="hc-cap">{tr('ws.chat.mc_title')}</span>
        {rows.map(r => (
          <div key={r.key} className="hc-mx-r">
            <span className="hc-mx-n"><b>{r.name}</b><span data-testid={'hc-mx-cur-' + r.key}>{r.model ? modelLabel(r.model) : tr('ws.chat.mc_default')}</span></span>
            <button type="button" className="hc-mx-b" data-testid={'hc-mx-open-' + r.key} aria-label={tr('ws.chat.mc_change', { name: r.name })} onClick={() => setOpen(r.key)}>{tr('ws.chat.mc_model')}</button>
          </div>))}
      </>}
    </div>
  );
}
