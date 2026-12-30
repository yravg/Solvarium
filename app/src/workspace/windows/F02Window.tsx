// F02 Project shell: the window title as the browser tab carries it, the status bar toggle, grouped view launchers (Spider main
// window), the View menu sections (same registry as the header menu) and the window navigation keys.
import React from 'react';
import type { ReactElement } from 'react';
import { CATALOG } from '../catalog.ts';
import * as SH from '../logic/shell.js';
import { buildViewMenu } from '../logic/viewMenu.js';
import { Icon as RawIcon } from '../icons.jsx';
import css from './w1win.css?inline';
import { injectCss } from './injectCss.ts';

injectCss('w1win', css);

const Icon = RawIcon as (props: { n: string; s?: number }) => ReactElement | null;

const NAV: [string, string][] = [['F6', 'ws.wm.key_views'], ['F2 · Ctrl+Alt+U', 'ws.wm.key_pw'], ['Ctrl+Alt+1..9', 'ws.wm.key_focus'], ['Esc', 'ws.wm.key_esc']];

interface LauncherItem {
  key: string;
  label: string;
  available: boolean;
  tab?: string;
  feature?: string;
}

interface LauncherGroup {
  id: string;
  items: LauncherItem[];
}

interface ViewMenuSection {
  id: string;
  title: string;
  items: { key: string; label: string; on?: boolean; disabled?: boolean; onClick?: () => void }[];
}

export interface F02WindowProps {
  api: {
    t: (key: string) => string;
    goTab: (tab: string) => void;
    open: (feature: string) => void;
    app: {
      state: { ws?: { panels: { status?: boolean } } };
      wsShellInfo: () => { code: string; version: string; name: string; count: number };
      wsFeatures: () => unknown;
      wsSetPanel: (panel: string, on: boolean) => void;
    };
  };
}

export default function F02Window({ api }: F02WindowProps) {
  const app = api.app;
  const t = api.t;
  const ws = app.state.ws;
  const info = app.wsShellInfo();
  const statusOn = !ws || ws.panels.status !== false;
  const title = typeof document !== 'undefined' ? document.title : '';
  const menu = buildViewMenu({ app, t }) as ViewMenuSection[];
  const launch = SH.launcherModel(app.wsFeatures(), CATALOG) as LauncherGroup[];
  const go = (it: LauncherItem) => { if (!it.available) return; if (it.tab) api.goTab(it.tab); else if (it.feature) api.open(it.feature); };
  return (
    <div className="wsw" data-testid="shell">
      <section>
        <h4>{t('ws.shell.title')}</h4>
        <div className="card mono" data-testid="shell-title" style={{ color: 'var(--text)' }}>{title || SH.windowTitle({ code: info.code, version: info.version, name: info.name, count: info.count })}</div>
        <div className="note" style={{ marginTop: 6 }}>{t('ws.shell.title_note')}</div>
      </section>

      <section>
        <h4>{t('ws.shell.status')}</h4>
        <label className="row" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={statusOn} onChange={() => app.wsSetPanel('status', !statusOn)} data-testid="shell-status-toggle" />
          <span className="grow">{t('ws.shell.status_on')}</span>
          <span className="mono">{statusOn ? t('ws.shell.on') : t('ws.shell.off')}</span>
        </label>
        <div className="note">{t('ws.shell.status_note')}</div>
      </section>

      <section>
        <h4>{t('ws.shell.launchers')}</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>
          {launch.map((g) => (
            <div key={g.id} className="card" data-testid={'shell-launch-' + g.id}>
              <div className="mono" style={{ textTransform: 'uppercase', letterSpacing: '.12em', fontSize: 9.5, marginBottom: 4 }}>{t('ws.shell.l_' + g.id)}</div>
              {g.items.map((it) => (
                <button type="button" key={it.key} className="pw-ent" style={{ padding: '3px 4px' }} disabled={!it.available} title={it.available ? '' : t('ws.shell.not_available')} onClick={() => go(it)}>
                  <span className="tx"><span className="nm" style={{ color: it.available ? 'var(--text)' : 'var(--dim)', fontWeight: it.available ? 600 : 500 }}>{it.label}</span>
                    {it.available ? null : <span className="meta">{t('ws.shell.not_available')}</span>}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h4>{t('ws.shell.view_menu')}</h4>
        {menu.map((sec) => (
          <div key={sec.id} style={{ marginBottom: 8 }}>
            <div className="mono" style={{ marginBottom: 2 }}>{sec.title}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {sec.items.map((it) => <button type="button" key={it.key} className={'pill' + (it.on ? ' on' : '')} disabled={it.disabled} onClick={it.onClick}>{it.on ? <Icon n="check" s={11} /> : null}{it.label}</button>)}
            </div>
          </div>
        ))}
        <div className="note">{t('ws.shell.view_note')}</div>
      </section>

      <section>
        <h4>{t('ws.shell.nav')}</h4>
        <table><tbody>{NAV.map(([k, s]) => <tr key={k}><td><span className="ws-kbd">{k}</span></td><td>{t(s)}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
