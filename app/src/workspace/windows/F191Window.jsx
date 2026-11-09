// G37 batch logic review. One button is one api.commit. Show driving path uses the Gantt focus filter (showInGantt); Show all clears it.
import React, { useState } from 'react';
import '../logic/logicStrings.js';
import { reviewLinks, removeLinks, addChain, setSoft, drivingPath, suggestSoftLinks } from '../logic/logicReview.js';
import { clearFilter } from '../logic/appOps.js';
import { Root, Strip, Panel, Btn, Note, Check } from './c02ui.jsx';

const rowStyle = { display: 'flex', gap: 8, alignItems: 'center', padding: '3px 6px', color: 'var(--text)' };
const softStyle = { ...rowStyle, borderLeft: '3px solid var(--warn)', background: 'var(--warn-soft)', color: 'var(--warn-ink)' };

export default function F191Window({ api }) {
  const t = (k, v) => api.t('ws.lr.' + k, v);
  const project = api.project();
  const [succ, setSucc] = useState(false);
  const [msg, setMsg] = useState(null);
  const [sugOn, setSugOn] = useState(false);
  if (!project) return <Root testid="f191"><div style={{ padding: 16 }}>{t('none')}</div></Root>;
  const ids = api.selection();
  const rev = reviewLinks(project, ids);
  const listed = [...rev.contained, ...rev.uncontained];
  const viewer = api.role() === 'viewer';
  const block = viewer ? t('viewer') : !ids.length ? t('none') : '';
  const say = (kind, text) => setMsg({ kind, text });
  const commit = (r, label, okKey = 'done') => {
    if (!r || r.error) {
      const text = !r ? t('none') : r.error === 'loop' ? t('loop', { path: (r.path || []).join(t('arr')) }) : r.error === 'none' ? t('none_add') : r.error === 'need-two' ? t('need_two') : t('none');
      say('bad', text);
      return;
    }
    if (!r.changed) { say('info', t('none_add')); return; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { say('bad', (c && c.error) || t('viewer')); return; }
    say('ok', t(okKey));
  };
  const line = (l) => (
    <div key={l.pred + '>' + l.succ + ':' + l.type + (l.off ? ':off' : '')} data-soft={l.soft ? '1' : '0'} style={l.soft ? softStyle : rowStyle}>
      <b>{l.pred}</b>{t('arr')}<b>{l.succ}</b>
      <span>{l.type}</span>
      <Check testid={'f191-soft-' + l.pred + '-' + l.succ} checked={l.soft} disabled={!!block} onChange={(v) => commit(setSoft(project, [l], v), t(v ? 'make_soft' : 'make_hard'))}>{l.soft ? t('soft') : t('hard')}</Check>
      {l.off ? <span>{t('off')}</span> : null}
    </div>
  );
  const cpm = sugOn ? api.cpm() : null;
  const sug = sugOn && cpm ? suggestSoftLinks(project, cpm) : [];
  const sugLine = (l) => (
    <div key={l.pred + '>' + l.succ} data-testid={'f191-sug-' + l.pred + '-' + l.succ} style={{ ...rowStyle, flexWrap: 'wrap' }}>
      <b>{l.pred}</b>{t('arr')}<b>{l.succ}</b>
      <span>{l.type}</span>
      <span style={{ flex: '1 1 160px', color: 'var(--muted)' }}>{t('sug_reason', { succ: l.succ })}</span>
      <Btn testid={'f191-accept-' + l.pred + '-' + l.succ} disabled={!!block} title={block} onClick={() => commit(setSoft(project, [l], true), t('make_soft'), 'accepted')}>{t('accept')}</Btn>
    </div>
  );
  const showPath = () => {
    if (ids.length !== 1) return;
    const path = drivingPath(project, ids[0], api.cpm(), { successors: succ });
    if (api.app && api.app.showInGantt) api.app.showInGantt(path, t('driving'));
    else api.goTab('gantt');
  };
  return (
    <Root testid="f191">
      <Strip title={t('title')} sub={t('sub')} />
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {sugOn ? (
          <Panel testid="f191-sug" title={t('sug_title')} sub={cpm ? String(sug.length) : ''} bodyStyle={{ maxHeight: 220, overflow: 'auto' }}
            right={sug.length > 1 ? <Btn testid="f191-accept-all" kind="primary" disabled={!!block} title={block} onClick={() => commit(setSoft(project, sug, true), t('make_soft'), 'accepted')}>{t('accept_all', { n: sug.length })}</Btn> : null}>
            {!cpm ? <Note kind="bad" testid="f191-sug-err">{t('sug_err')}</Note>
              : sug.length ? sug.map(sugLine) : <Note testid="f191-sug-none">{t('sug_none')}</Note>}
            <div style={{ color: 'var(--muted)', fontSize: 11, padding: '6px 6px 0' }}>{t('sug_note')}</div>
          </Panel>
        ) : null}
        {ids.length === 1 ? <Note testid="f191-one">{t('one')}</Note> : null}
        {!ids.length ? <Note testid="f191-none">{t('none')}</Note> : null}
        <Panel testid="f191-in" title={t('contained')} sub={String(rev.contained.length)}>
          {rev.contained.length ? rev.contained.map(line) : <span>{t('empty')}</span>}
        </Panel>
        <Panel testid="f191-out" title={t('uncontained')} sub={String(rev.uncontained.length)}>
          {rev.uncontained.length ? rev.uncontained.map(line) : <span>{t('empty')}</span>}
        </Panel>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn testid="f191-remove-in" disabled={!!block || !rev.contained.length} title={block || (!rev.contained.length ? t('no_in') : '')} onClick={() => commit(removeLinks(project, rev.contained), t('remove_in'))}>{t('remove_in')}</Btn>
          <Btn testid="f191-remove-out" disabled={!!block || !rev.uncontained.length} title={block || (!rev.uncontained.length ? t('no_out') : '')} onClick={() => commit(removeLinks(project, rev.uncontained), t('remove_out'))}>{t('remove_out')}</Btn>
          <Btn testid="f191-chain" kind="primary" disabled={!!block || ids.length < 2} title={block || (ids.length < 2 ? t('need_two') : '')} onClick={() => commit(addChain(project, ids), t('chain'))}>{t('chain')}</Btn>
          <Btn testid="f191-soft" disabled={!!block || !listed.length} title={block || (!listed.length ? t('no_links') : '')} onClick={() => commit(setSoft(project, listed, true), t('make_soft'))}>{t('make_soft')}</Btn>
          <Btn testid="f191-hard" disabled={!!block || !listed.length} title={block || (!listed.length ? t('no_links') : '')} onClick={() => commit(setSoft(project, listed, false), t('make_hard'))}>{t('make_hard')}</Btn>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn testid="f191-suggest" onClick={() => setSugOn(v => !v)}>{sugOn ? t('hide') : t('suggest')}</Btn>
          <Btn testid="f191-path" disabled={ids.length !== 1} title={ids.length === 1 ? t('driving') : t('need_one')} onClick={showPath}>{t('driving')}</Btn>
          <Btn testid="f191-all" onClick={() => { if (api.app) clearFilter(api.app); }}>{t('show_all')}</Btn>
          <Check testid="f191-succ" checked={succ} onChange={setSucc}>{t('succ')}</Check>
        </div>
        {msg ? <Note kind={msg.kind} testid="f191-msg">{msg.text}</Note> : null}
      </div>
    </Root>
  );
}
