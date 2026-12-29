// F89 Workspace home (WS-002, UI-004, WS-001). The sections of PlanLab's workspace home (PRD 5.1) each opening the screen or window that already holds
// the content, what this workspace shows (screens in the header, checks name, Optimize, Alerts, sections: hidden per tenant), the Upload project and AI
// buttons, and the workspace address (subdomain). Rules: workspace/logic/tenantConfig.js. A viewer sees the home and cannot change what it shows.
import React, { useEffect, useReducer, useState } from 'react';
import './c04.css';
import { Sec, Chip, Btn, Check, Radio } from './c04kit.tsx';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/ui6.json' with { type: 'json' };
import * as T from '../logic/tenantConfig.js';
import { tabLabelKey } from '../../ids.ts';
addStrings(S);

interface TenantConfig {
  sections: string[];
  hidden: string[];
  checks: string;
  optimize: boolean;
  alerts: boolean;
}

interface HomeSection {
  id: string;
  hidden?: boolean;
  open: { feature?: string; props?: Record<string, unknown>; tab?: string };
}

interface TeamState {
  source?: string;
  role?: string;
}

export interface F89WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    role: () => string;
    tip: (text: string) => Record<string, unknown>;
    app: {
      tenantCfg: () => TenantConfig;
      tenantSave: (cfg: TenantConfig) => void;
      teamState?: () => TeamState;
      teamLoad?: () => void;
      teamSetSubdomain: (v: string) => Promise<{ ok: boolean; host?: string; error?: string }>;
      wsOpen: (feature: string, props?: Record<string, unknown>) => void;
      setState: (patch: Record<string, unknown>) => void;
      projFileRef?: { current?: HTMLInputElement | null };
      agentDock: (open: boolean) => void;
    };
  };
}

export default function F89Window({ api }: F89WindowProps) {
  const t = api.t;
  const app = api.app;
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const cfg = app.tenantCfg();
  const canEdit = api.role() !== 'viewer';
  const team = app.teamState ? app.teamState() : {};
  useEffect(() => { if (app.teamLoad) app.teamLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch: Partial<TenantConfig>) => { if (!canEdit) return; app.tenantSave({ ...cfg, ...patch }); bump(); };
  const toggle = (list: string[], id: string, on: boolean) => (on ? list.filter((x) => x !== id) : [...new Set([...list, id])]);
  const open = (o: HomeSection['open']) => (o.feature ? app.wsOpen(o.feature, o.props) : app.setState({ tab: o.tab }));

  const [addr, setAddr] = useState('');
  const [addrMsg, setAddrMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const setAddress = async (v: string) => {
    if (T.subdomainProblem(v)) return setAddrMsg({ bad: true, text: t('ws.ui6.addr_invalid') });
    const r = await app.teamSetSubdomain(v);
    setAddrMsg(r.ok ? { text: !v ? t('ws.ui6.addr_cleared') : r.host ? t('ws.ui6.addr_saved', { host: r.host }) : t('ws.ui6.addr_nohost') } : { bad: true, text: r.error || '' });
  };

  return (
    <div className="c4" data-testid="f89" data-help="F89">
      <div className="c4-head">
        <span className="c4-title">{t('ws.ui6.title')}</span>
        <span className="c4-grow" />
        <Btn kind="primary" onClick={() => (app.projFileRef && app.projFileRef.current ? app.projFileRef.current.click() : app.setState({ tab: 'projects' }))} data-testid="f89-upload">{t('ws.ui6.upload')}</Btn>
        <Btn onClick={() => app.agentDock(true)} data-testid="f89-ai">{t('ws.ui6.ai')}</Btn>
      </div>
      <div className="c4-body">
        <Sec title={t('ws.ui6.sections')} testid="f89-sections">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
            {(T.homeSections(cfg) as HomeSection[]).filter((s) => !s.hidden || canEdit).map((s) => (
              <div key={s.id} className="c4-card" data-testid={'f89-sec-' + s.id} data-hidden={s.hidden ? '1' : '0'} style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 8, opacity: s.hidden ? 0.55 : 1, display: 'grid', gap: 6 }}>
                <b>{t('ws.ui6.sec_' + s.id)}</b>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Btn onClick={() => open(s.open)} disabled={s.hidden} data-testid={'f89-open-' + s.id}>{t('ws.ui6.open')}</Btn>
                  {s.id === 'projects' ? <span className="c4-muted">{t('ws.ui6.locked')}</span>
                    : <Check checked={s.hidden} off={!canEdit} onChange={(on) => save({ sections: toggle(cfg.sections, s.id, !on) })} label={t('ws.ui6.hide')} testid={'f89-hide-' + s.id} />}
                </div>
              </div>
            ))}
          </div>
        </Sec>
        <Sec title={t('ws.ui6.tabs')} testid="f89-tabs">
          {!canEdit ? <div className="c4-note">{t('ws.ui6.owner_only')}</div> : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {(T.HIDEABLE as string[]).map((k) => <Check key={k} checked={T.visibleTab(cfg, k)} off={!canEdit} onChange={(on) => save({ hidden: toggle(cfg.hidden, k, on) })} label={t(tabLabelKey(k))} testid={'f89-tab-' + k} />)}
            {(T.LOCKED as string[]).map((k) => <Check key={k} checked off label={t(tabLabelKey(k)) + ' (' + t('ws.ui6.locked') + ')'} testid={'f89-tab-' + k} />)}
          </div>
          <div className="c4-row" style={{ marginTop: 8 }}>
            <span>{t('ws.ui6.checks_name')}</span>
            <Radio value={cfg.checks} onChange={(v) => save({ checks: v })} testid="f89-checks" options={[{ v: 'default', label: t(tabLabelKey('assurance')) }, { v: 'health', label: t('ws.ui6.checks_health') }, { v: 'dcma', label: t('ws.ui6.checks_dcma') }]} />
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 6 }}>
            <Check checked={cfg.optimize} off={!canEdit} onChange={(on) => save({ optimize: on })} label={t('ws.ui6.optimize')} testid="f89-optimize" />
            <Check checked={cfg.alerts} off={!canEdit} onChange={(on) => save({ alerts: on })} label={t('ws.ui6.alerts')} testid="f89-alerts" />
          </div>
        </Sec>
        <Sec title={t('ws.ui6.addr')} testid="f89-address">
          {team.source !== 'api' ? <div className="c4-note" data-testid="f89-addr-local">{t('ws.ui6.addr_local')}</div> : (
            <div className="c4-row" {...api.tip(t('ws.ui6.addr_tip'))}>
              <input type="text" value={addr} placeholder={t('ws.ui6.addr_ph')} aria-label={t('ws.ui6.addr')} disabled={team.role !== 'owner'} maxLength={32} onChange={(e) => { setAddr(e.target.value.toLowerCase()); setAddrMsg(null); }} data-testid="f89-addr" />
              <Btn kind="primary" disabled={team.role !== 'owner'} onClick={() => setAddress(addr.trim())} data-testid="f89-addr-save">{t('ws.ui6.addr_save')}</Btn>
              <Btn disabled={team.role !== 'owner'} onClick={() => { setAddr(''); setAddress(''); }} data-testid="f89-addr-clear">{t('ws.ui6.addr_clear')}</Btn>
              {addrMsg ? <Chip kind={addrMsg.bad ? 'bad' : 'good'} testid="f89-addr-msg">{addrMsg.text}</Chip> : null}
            </div>
          )}
        </Sec>
      </div>
    </div>
  );
}
