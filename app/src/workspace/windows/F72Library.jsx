// F72 "From schedule" tab: make a time-location chart from where the schedule already records positions (UDFs, then codes, then names), show the mapping used,
// save it to the chart library as a new chart, open one in the chart tab, rename or delete it, and write its positions back as UDFs (one named, undoable change).
// Maths and rules: analysis/tlchart/derive.js. A schedule with no position data gets a refusal and one question, never an invented axis.
import React from 'react';
import { parseGeometry, deriveChart, libraryOf, addChart, removeChart, renameChart, toF72, writeBackUdfs } from '../../analysis/tlchart/derive.js';
import { Section, Badge, C, thStyle, tdStyle, inputStyle } from './c03ui.jsx';

export default function F72Library({ api, project, viewer, onOpened }) {
  const t = api.t, ext = (project && project.ext) || {}, lib = libraryOf(ext);
  const [text, setText] = React.useState(''), [draft, setDraft] = React.useState(null), [msg, setMsg] = React.useState(null), [rename, setRename] = React.useState({});
  const th = { ...thStyle, textAlign: 'left' }, td = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  const make = () => {
    let geometry = null;
    if (text.trim()) { geometry = parseGeometry(text); if (!geometry) { setDraft(null); setMsg({ tone: 'bad', s: t('ws.f72.lib_bad_geometry') }); return; } }
    const r = deriveChart(project, { geometry });
    setDraft(r); setMsg(r.ok ? null : { tone: 'warn', s: r.message });
  };
  const save = () => {
    const r = addChart(lib, draft); api.setExt('TLC', r.lib, t('ws.f72.lib_save_label', { name: r.name }));
    setMsg({ tone: 'ok', s: t('ws.f72.lib_saved', { name: r.name }) }); setDraft(null);
  };
  const open = (c) => { api.setExt('F72', toF72(c), t('ws.f72.lib_open_label', { name: c.name })); onOpened(); };
  const write = (c) => {
    const w = writeBackUdfs(project, c), r = api.commit(w.project, w.label);
    setMsg(r && r.ok === false ? { tone: 'bad', s: String(r.error) } : { tone: 'ok', s: t('ws.f72.lib_written', { n: w.written }) });
  };
  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px' }} data-testid="f72-library">
      <Section title={t('ws.f72.lib_make')} hint={t('ws.f72.lib_make_hint')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input style={{ ...inputStyle, flex: 1, minWidth: 260 }} value={text} onChange={e => setText(e.target.value)} placeholder={t('ws.f72.lib_geometry_ph')} aria-label={t('ws.f72.lib_geometry')} data-testid="f72-geometry" />
          <button type="button" className="btn ink" onClick={make} disabled={viewer} data-testid="f72-make">{t('ws.f72.lib_create')}</button>
        </div>
        {msg ? <div role="status" style={{ marginTop: 8, color: msg.tone === 'bad' ? '#B4451F' : C.text }} data-testid="f72-lib-msg"><Badge tone={msg.tone}>{t('ws.f72.lib_note')}</Badge> {msg.s}</div> : null}
      </Section>
      {draft && draft.ok ? (
        <Section title={t('ws.f72.lib_draft')} hint={draft.summary} right={<button type="button" className="btn ink" onClick={save} disabled={viewer} data-testid="f72-lib-save">{t('ws.f72.lib_save')}</button>}>
          <div style={{ marginBottom: 6 }}><Badge tone={draft.dataSource === 'udf' ? 'ok' : 'warn'} testid="f72-draft-source">{t('ws.f72.lib_source_' + (draft.dataSource === 'udf' ? 'udf' : 'internal'))}</Badge></div>
          <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f72-mapping">
            <thead><tr><th style={th}>{t('ws.f72.col_id')}</th><th style={th}>{t('ws.f72.col_name')}</th><th style={th}>{t('ws.f72.lib_from')}</th><th style={th}>{t('ws.f72.lib_pos')}</th></tr></thead>
            <tbody>{draft.mapping.slice(0, 200).map(m => <tr key={m.id}><td style={td}><b>{m.id}</b></td><td style={td}>{m.name}</td><td style={td}>{m.source}: {m.token}</td><td style={td}>{m.xs} → {m.xf}</td></tr>)}</tbody>
          </table>
          {draft.excluded.length ? <div style={{ marginTop: 6, color: C.muted }} data-testid="f72-excluded">{t('ws.f72.lib_excluded', { n: draft.excluded.length })}: {draft.excluded.slice(0, 12).map(x => x.id + ' (' + x.reason + ')').join(', ')}{draft.excluded.length > 12 ? ', …' : ''}</div> : null}
        </Section>
      ) : null}
      <Section title={t('ws.f72.lib_title')} hint={t('ws.f72.lib_hint')}>
        {lib.charts.length ? (
          <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f72-lib-list">
            <thead><tr><th style={th}>{t('ws.f72.col_name')}</th><th style={th}>{t('ws.f72.lib_source')}</th><th style={th} /></tr></thead>
            <tbody>{lib.charts.map(c => (
              <tr key={c.id} data-testid={'f72-lib-' + c.id}>
                <td style={td}><input style={{ ...inputStyle, width: '100%' }} value={rename[c.id] ?? c.name} aria-label={t('ws.f72.lib_rename')} disabled={viewer} onChange={e => setRename({ ...rename, [c.id]: e.target.value })}
                  onBlur={() => { if (rename[c.id] != null && rename[c.id] !== c.name) api.setExt('TLC', renameChart(lib, c.id, rename[c.id]), t('ws.f72.lib_rename')); setRename({ ...rename, [c.id]: undefined }); }} /></td>
                <td style={td}>{t('ws.f72.lib_source_' + (c.dataSource === 'udf' ? 'udf' : 'internal'))}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn" onClick={() => open(c)} disabled={viewer} data-testid={'f72-lib-open-' + c.id}>{t('ws.f72.lib_open')}</button>{' '}
                  <button type="button" className="btn" onClick={() => write(c)} disabled={viewer} title={t('ws.f72.lib_write_tip')} data-testid={'f72-lib-write-' + c.id}>{t('ws.f72.lib_write')}</button>{' '}
                  <button type="button" className="btn" onClick={() => api.setExt('TLC', removeChart(lib, c.id), t('ws.f72.lib_delete'))} disabled={viewer} data-testid={'f72-lib-del-' + c.id}>{t('ws.f72.lib_delete')}</button>
                </td>
              </tr>))}</tbody>
          </table>
        ) : <div style={{ color: C.muted }} data-testid="f72-lib-empty">{t('ws.f72.lib_empty')}</div>}
      </Section>
    </div>
  );
}
