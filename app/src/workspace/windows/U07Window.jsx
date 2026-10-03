// U07 Drag and drop everywhere: the six drags and the window dock drag, what each does (modifiers), its keyboard alternative (a button that runs it), whether it is
// live in this build, the reasons a drop is refused and the one-undo-step rule. The drags themselves live in workspace/kit/DropLayer.jsx and logic/dnd.js.
import React, { useReducer, useSyncExternalStore } from 'react';
import { useLocale } from '../../i18n/index.js';
import { getHotkeys, formatCombo, detectPlatform } from '../logic/hotkeys.js';
import { COMMANDS, commandState } from '../logic/commands.js';
import { ACCEPTED } from '../logic/dnd.js';
import { Btn, Chip, Sec, Check } from './c10kit.jsx';

// [id, command of the keyboard alternative or null, live | reused, where it works]
const DRAGS = [
  ['file', 'file.open-file', 'live'], ['resource', 'edit.assign', 'live'], ['rows', 'edit.move-down', 'live'],
  ['bar', 'edit.duration', 'reused'], ['link', 'edit.link', 'reused'], ['mention', null, 'live'], ['windows', 'view.windows', 'reused'],
];
const REASONS = [['viewer', 'no_resource_viewer'], ['phase', 'no_resource_phase'], ['self', 'no_row_self'], ['type', 'no_file_type']];

export default function U07Window({ api }) {
  useLocale();
  const t = api.t, hk = getHotkeys(), plat = detectPlatform(), prefs = api.prefs('U07'), app = api.app;
  useSyncExternalStore(hk.subscribe, hk.version, hk.version);
  const [, bump] = useReducer(n => n + 1, 0);
  const key = (id) => { const k = id && hk.keyOf(id); return k ? formatCombo(k, plat) : ''; };
  const strip = prefs.get('strip', true) !== false;
  const viewer = api.role() === 'viewer';
  const run = (id) => {
    const c = COMMANDS.find(x => x.id === id), ctx = { app, api, t }, s = commandState(c, ctx);
    if (s.disabled) api.toast(/^ws\./.test(s.reason) ? t(s.reason) : s.reason); else c.run(ctx);
  };
  const extra = { windows: 'ws.u07.alt_windows', mention: 'ws.u07.alt_mention', bar: 'ws.u07.alt_bar', link: 'ws.u07.alt_link', rows: 'ws.u07.alt_rows', resource: 'ws.u07.alt_resource', file: 'ws.u07.alt_file' };
  return (
    <div className="c4" data-testid="u07" data-ctx="U07" style={{ height: '100%' }}>
      <div className="c4-head"><span className="c4-title">{t('ws.u07.title')}</span><span className="c4-grow" /><Check checked={strip} onChange={(v) => { prefs.set('strip', v); bump(); }} label={t('ws.u07.strip_on')} testid="u07-strip-on" /></div>
      <div className="c4-body">
        <div className="c4-muted" data-testid="u07-rules">{t('ws.u07.rules')}</div>
        {viewer ? <Chip kind="warn" testid="u07-viewer">{t('ws.dnd.no_row_viewer')}</Chip> : null}
        <table className="c4-table" data-testid="u07-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead><tr style={{ textAlign: 'start', color: '#8A8264', fontSize: 10.5 }}><th>#</th><th>{t('ws.u07.h_drag')}</th><th>{t('ws.u07.h_what')}</th><th>{t('ws.u07.h_alt')}</th><th>{t('ws.u07.h_status')}</th></tr></thead>
          <tbody>
            {DRAGS.map(([id, cmd, st], i) => (
              <tr key={id} data-testid={'u07-row-' + id} style={{ borderTop: '1px solid #EAE0CC', verticalAlign: 'top' }}>
                <td className="c4-muted">{i + 1}</td>
                <td><b>{t('ws.u07.d_' + id)}</b></td>
                <td>{t('ws.u07.w_' + id)}</td>
                <td>{t(extra[id])} {cmd ? <><Btn testid={'u07-alt-' + id} onClick={() => run(cmd)}>{t('ws.u07.run')}</Btn> {key(cmd) ? <code>{key(cmd)}</code> : null}</> : <code>#</code>}</td>
                <td><Chip kind={st === 'live' ? 'good' : 'warn'} testid={'u07-st-' + id}>{t('ws.u07.st_' + st)}</Chip></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Sec title={t('ws.u07.refused_h')} testid="u07-refused">
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>{REASONS.map(([k, key2]) => <li key={k}>{t('ws.dnd.' + key2, { name: 'Riverside-notes.pdf', accepted: ACCEPTED.join(' ') })}</li>)}</ul>
        </Sec>
        <Sec title={t('ws.u07.files_h')} testid="u07-files"><code>{ACCEPTED.join('  ')}</code><div className="c4-muted" style={{ marginTop: 4 }}>{t('ws.u07.files_note')}</div></Sec>
      </div>
    </div>
  );
}
