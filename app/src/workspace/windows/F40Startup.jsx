// F40 Workspace options: startup page and web port (Wave D). Logic: logic/startupOptions.js. Strings: i18n/ws/hwd.js (ws.hwd.su_*).
import React from 'react';
import * as SO from '../logic/startupOptions.js';
import { copyText } from './c11kit.jsx';
import { Chip, Btn, Sec, Num, Sel } from './c12kit.jsx';

export default function Startup({ api }) {
  const h = (k, v) => api.t('ws.hwd.' + k, v), P = React.useMemo(() => api.prefs('F40'), [api]);
  const [tab, setTab] = React.useState(() => SO.normStartTab(P.get('startTab', 'dash')));
  const [boot, setBoot] = React.useState(() => SO.normBool(P.get('webStartup', false)));
  const [port, setPort] = React.useState(() => SO.normPort(P.get('webPort', SO.DEFAULT_PORT)));
  const setT = (v) => { const n = SO.normStartTab(v); P.set('startTab', n); setTab(n); };
  const setP = (v) => { const n = SO.normPort(v); P.set('webPort', n); setPort(n); };
  const setB = (v) => { P.set('webStartup', SO.normBool(v)); setBoot(SO.normBool(v)); };
  const cmd = SO.webStartCommand(port), win = SO.webStartCommand(port, true);
  return (
    <Sec title={h('su_title')} testid="f40-startup">
      <table className="c4-tbl"><tbody>
        <tr data-testid="f40-row-startTab"><td><b>{h('su_tab')}</b><div className="c4-note">{h('su_tab_note')}</div></td>
          <td><Sel label={h('su_tab')} value={tab} testid="f40-opt-startTab" options={SO.START_TABS.map(v => ({ v, label: h('su_t_' + v) }))} onChange={setT} /></td>
          <td className="c4-mono">{h('su_t_dash')}{tab !== 'dash' ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td></tr>
        <tr data-testid="f40-row-webPort"><td><b>{h('su_port')}</b><div className="c4-note">{h('su_port_note')}</div></td>
          <td><Num label={h('su_port')} value={port} min={1024} max={65535} step={1} width={90} testid="f40-opt-webPort" onChange={setP} /></td>
          <td className="c4-mono">{SO.DEFAULT_PORT}{port !== SO.DEFAULT_PORT ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td></tr>
        <tr data-testid="f40-row-webStartup"><td><b>{h('su_boot')}</b><div className="c4-note">{h('su_boot_note')}</div></td>
          <td><input type="checkbox" checked={boot} aria-label={h('su_boot')} onChange={e => setB(e.target.checked)} data-testid="f40-opt-webStartup" /></td><td className="c4-mono">{boot ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td></tr>
      </tbody></table>
      <div className="c4-note" data-testid="f40-web-cmd"><span className="c4-mono">{cmd}</span> <Btn kind="link" onClick={() => copyText(api, cmd)} data-testid="f40-web-copy">{h('su_copy')}</Btn><br /><span className="c4-mono">{win}</span></div>
      <div className="c4-note">{h('su_web_note')}</div>
    </Sec>
  );
}
