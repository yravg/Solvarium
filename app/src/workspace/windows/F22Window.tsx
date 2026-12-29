// F22 Gantt interactions: the control and reference window of the chart's editing layer (views/GanttInteract.jsx). It switches editing on the
// chart on or off, shows the interaction map and the modifier keys, lets the planner choose the tooltip fields (up to 12), shows exactly which
// menu items the planner's role gets, and offers Undo for the last edit. The gestures themselves live in the Gantt.
import React from 'react';
import { normalizeSettings, LABEL_FIELDS } from '../../analysis/gantt/settings.js';
import { menuModel, LINK_TYPES } from '../logic/ganttEdit.ts';
import { useRole } from '../../projects/role.ts';
import { Badge, Section, WinFrame, C, mono, useAppRev } from './c03ui.tsx';
import type { C03Api } from './c03ui.tsx';

const GESTURES: [string, string][] = [
  ['g_dblrow', 'r_dblrow'], ['g_dblbar', 'r_dblbar'], ['g_dblempty', 'r_dblempty'], ['g_drag', 'r_drag'], ['g_altdrag', 'r_altdrag'],
  ['g_link', 'r_link'], ['g_menu', 'r_menu'], ['g_hover', 'r_hover'], ['g_enter', 'r_enter'],
];
const TIP_FIELDS: string[] = [...(LABEL_FIELDS as string[]), 'es', 'ls', 'drv'];

interface MenuEntry {
  sep?: boolean;
  id?: string;
  disabled?: string | boolean;
  danger?: boolean;
  sub?: boolean;
  hotkey?: string;
}

export interface F22WindowProps {
  api: C03Api & {
    t: (key: string, params?: Record<string, unknown>) => string;
    goTab: (tab: string) => void;
    role: () => string;
    app: C03Api['app'] & {
      state: { gantt?: Record<string, unknown> };
      gtSet: (k: string, v: unknown) => void;
      _undo?: { label?: string } | null;
      undo: () => void;
    };
  };
}

export default function F22Window({ api }: F22WindowProps) {
  const t = api.t;
  const app = api.app;
  useAppRev(api);
  const roleName = useRole();
  const viewer = roleName === 'viewer' || api.role() === 'viewer';
  const gs = normalizeSettings(app.state.gantt || {}) as { chartEdit: boolean; tipFields: string[] };
  const set = (k: string, v: unknown) => app.gtSet(k, v);
  const last = app._undo ? app._undo.label : null;
  const role = viewer ? 'viewer' : 'planner';
  const toggleTip = (f: string) => {
    const cur = (normalizeSettings(app.state.gantt || {}) as { tipFields: string[] }).tipFields;
    if (!cur.includes(f) && cur.length >= 12) return;
    set('tipFields', cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]);
  };
  const items = (kind: string, o?: Record<string, unknown>): MenuEntry[] => menuModel(kind, { role, canProps: true, hasSel: true, hasPredLinks: true, hasSuccLinks: true, columnKey: 'ff', hideable: true, cellKey: 'dur', hasClip: true, ...o }) as MenuEntry[];
  const label = (it: MenuEntry) => t('ws.f22.m_' + (it.id || '').toLowerCase());
  const Menu = ({ kind, title }: { kind: string; title: string }) => (
    <div data-testid={'f22-menu-' + kind} style={{ border: '1px solid ' + C.line2, borderRadius: 8, background: 'var(--surface)', padding: '6px 0', minWidth: 170 }}>
      <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: C.muted, padding: '2px 12px 6px', textTransform: 'uppercase' }}>{title}</div>
      {items(kind).map((it, i) => (it.sep ? <div key={'s' + i} style={{ height: 1, background: C.line, margin: '4px 8px' }} /> : (
        <div key={it.id} data-testid={'f22-mi-' + kind + '-' + it.id} title={it.disabled ? t('ws.f22.reason_' + it.disabled) : undefined} style={{ display: 'flex', gap: 14, padding: '3px 12px', color: it.disabled ? C.dim : it.danger ? '#B4451F' : C.text }}>
          <span>{label(it)}{it.sub ? ' ▸' : ''}</span><span style={{ marginInlineStart: 'auto', fontFamily: mono, fontSize: 10, color: C.muted }}>{it.hotkey || ''}</span>
        </div>
      )))}
    </div>
  );

  return (
    <WinFrame testid="f22-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
        <button type="button" className="btn ink" data-testid="f22-open-gantt" onClick={() => api.goTab('gantt')}>{t('ws.f22w.open_gantt')}</button>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" data-testid="f22-enable" checked={gs.chartEdit} onChange={(e) => set('chartEdit', e.target.checked)} />{t('ws.f22w.enable')}
        </label>
        {viewer ? <Badge tone="warn" testid="f22-viewer" title={t('ws.f22.viewer_note')}>{t('ws.f22w.viewer')}</Badge> : <Badge tone="ok" testid="f22-planner">{t('ws.f22w.planner')}</Badge>}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11.5, color: C.soft }} data-testid="f22-undo-label">{last ? t('ws.f22w.last', { label: last }) : t('ws.f22w.nothing')}</span>
        <button type="button" className="btn" data-testid="f22-undo" disabled={!last} onClick={() => app.undo()}>{t('ws.f22w.undo')}</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(420px,1fr))', gap: '6px 22px', alignContent: 'start' }}>
        <Section title={t('ws.f22w.map')} hint={t('ws.f22w.map_hint')}>
          <table data-testid="f22-map" style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }}>
            <thead><tr><th style={{ textAlign: 'left', fontFamily: mono, fontSize: 9.5, color: C.muted, padding: '3px 6px' }}>{t('ws.f22w.gesture')}</th><th style={{ textAlign: 'left', fontFamily: mono, fontSize: 9.5, color: C.muted, padding: '3px 6px' }}>{t('ws.f22w.result')}</th></tr></thead>
            <tbody>{GESTURES.map(([g, r]) => <tr key={g}><td style={{ padding: '3px 6px', fontWeight: 600, borderTop: '1px solid ' + C.line, whiteSpace: 'nowrap' }}>{t('ws.f22w.' + g)}</td><td style={{ padding: '3px 6px', borderTop: '1px solid ' + C.line, color: C.soft }}>{t('ws.f22w.' + r)}</td></tr>)}</tbody>
          </table>
          <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }} data-testid="f22-linkkeys">
            {(LINK_TYPES as string[]).map((k) => <Badge key={k} tone="muted">{t('ws.f22w.key_' + k.toLowerCase())}</Badge>)}
          </div>
          <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>{t('ws.f22w.rules')}</div>
        </Section>

        <Section title={t('ws.f22w.tip')} hint={t('ws.f22w.tip_hint', { n: gs.tipFields.length })}>
          <div data-testid="f22-tipfields" style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {TIP_FIELDS.map((f) => {
              const on = gs.tipFields.includes(f);
              return <button key={f} type="button" data-testid={'f22-tip-' + f} className={'pill' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggleTip(f)}>{t('ws.f22w.f_' + f)}</button>;
            })}
          </div>
          <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>{t('ws.f22w.tip_note')}</div>
        </Section>

        <Section title={t('ws.f22w.menus')} hint={t('ws.f22w.menus_hint')}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start' }}>
            <Menu kind="row" title={t('ws.f22w.menu_row')} />
            <Menu kind="bar" title={t('ws.f22w.menu_bar')} />
            <Menu kind="column" title={t('ws.f22w.menu_column')} />
            <Menu kind="area" title={t('ws.f22w.menu_area')} />
          </div>
          {viewer ? <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--warn-ink)' }} data-testid="f22-viewer-note">{t('ws.f22.viewer_note')}</div> : null}
        </Section>
      </div>
    </WinFrame>
  );
}
