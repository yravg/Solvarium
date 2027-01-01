// F40 Workspace options: startup page and web port (Wave D). Logic: logic/startupOptions.js. Strings: i18n/ws/hwd.js (ws.hwd.su_*).
import React, { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import * as SO from '../logic/startupOptions.ts';
import { copyText } from './c11kit.tsx';
import { Chip as RawChip, Btn as RawBtn, Sec as RawSec, Num as RawNum, Sel as RawSel } from './c12kit.tsx';
import type { C12Api } from './c12kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as JsxComp;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Num = RawNum as unknown as JsxComp;
const Sel = RawSel as unknown as JsxComp;

export interface F40StartupProps {
  api: C12Api;
}

export default function Startup({ api }: F40StartupProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const P = useMemo(() => api.prefs('F40'), [api]);
  const [tab, setTab] = useState<string>(() => SO.normStartTab(P.get('startTab', 'dash')));
  const [boot, setBoot] = useState<boolean>(() => SO.normBool(P.get('webStartup', false)));
  const [port, setPort] = useState<number>(() => SO.normPort(P.get('webPort', SO.DEFAULT_PORT)));
  const setT = (v: string) => { const n = SO.normStartTab(v); P.set('startTab', n); setTab(n); };
  const setP = (v: number | string) => { const n = SO.normPort(v); P.set('webPort', n); setPort(n); };
  const setB = (v: boolean) => { const n = SO.normBool(v); P.set('webStartup', n); setBoot(n); };
  const cmd = SO.webStartCommand(port);
  const win = SO.webStartCommand(port, true);
  return (
    <Sec title={h('su_title')} testid="f40-startup">
      <table className="c4-tbl">
        <thead><tr><th scope="col">{api.t('ws.c12.f40_opt')}</th><th scope="col">{api.t('ws.c12.f40_value')}</th><th scope="col">{api.t('ws.c12.f40_default')}</th></tr></thead>
        <tbody>
          <tr data-testid="f40-row-startTab">
            <td><b>{h('su_tab')}</b><div className="c4-note">{h('su_tab_note')}</div></td>
            <td><Sel label={h('su_tab')} value={tab} testid="f40-opt-startTab" options={(SO.START_TABS as string[]).map((v) => ({ v, label: h('su_t_' + v) }))} onChange={setT} /></td>
            <td className="c4-mono">{h('su_t_dash')}{tab !== 'dash' ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td>
          </tr>
          <tr data-testid="f40-row-webPort">
            <td><b>{h('su_port')}</b><div className="c4-note">{h('su_port_note')}</div></td>
            <td><Num label={h('su_port')} value={port} min={1024} max={65535} step={1} width={90} testid="f40-opt-webPort" onChange={setP} /></td>
            <td className="c4-mono">{SO.DEFAULT_PORT}{port !== SO.DEFAULT_PORT ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td>
          </tr>
          <tr data-testid="f40-row-webStartup">
            <td><b>{h('su_boot')}</b><div className="c4-note">{h('su_boot_note')}</div></td>
            <td><input type="checkbox" checked={boot} aria-label={h('su_boot')} onChange={(e) => setB(e.target.checked)} data-testid="f40-opt-webStartup" /></td>
            <td className="c4-mono">{boot ? <Chip kind="warn">{h('su_changed')}</Chip> : null}</td>
          </tr>
        </tbody>
      </table>
      <div className="c4-note" data-testid="f40-web-cmd">
        <span className="c4-mono">{cmd}</span> <Btn kind="link" onClick={() => copyText(api, cmd)} data-testid="f40-web-copy">{h('su_copy')}</Btn><br />
        <span className="c4-mono">{win}</span>
      </div>
      <div className="c4-note">{h('su_web_note')}</div>
    </Sec>
  );
}
