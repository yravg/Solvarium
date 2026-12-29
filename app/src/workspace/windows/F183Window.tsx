// F183 Agent team (canvas S24): who leads, which specialists exist, what each does and how far its tools reach. Reads agent/roster.js and the tier table.
// Only rules the app enforces are listed. The board's run plan, per-agent settings, objection loop and Stop all need a multi-agent run, which does not exist.
import React from 'react';
import type { ReactElement } from 'react';
import { Btn as RawBtn, Chip as RawChip, Sec as RawSec } from './c07kit.tsx';
import { Table as RawTable, Th as RawTh } from '../../design/ui/index.jsx';
import { addStrings, getLocale } from '../../i18n/index.js';
import { ROSTER, LEAD, rosterText, tierRange } from '../../agent/roster.ts';
import skedy from '../../i18n/ws/skedy.json' with { type: 'json' };

addStrings(skedy);

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Table = RawTable as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Th = RawTh as unknown as (props: Record<string, unknown>) => ReactElement | null;

const RULES = ['voice', 'set', 'engine', 'rights'] as const;

interface RosterMember {
  id: string;
  name: string;
  kind: string;
  role: unknown;
}

function RouteDiagram({ t }: { t: (k: string, v?: Record<string, unknown>) => string }) {
  const box = (y: number, label: string, strong?: boolean) => <g key={label}><rect x="40" y={y} width="240" height="28" rx="6" fill="var(--card)" stroke={strong ? 'var(--text)' : 'var(--line-2)'} /><text x="160" y={y + 18} textAnchor="middle" fontSize="11" fontWeight={strong ? 700 : 400} fill="var(--text)">{label}</text></g>;
  return (
    <svg viewBox="0 0 320 188" role="img" aria-label={t('route_alt')} data-testid="f183-route" style={{ width: '100%', maxWidth: 360, display: 'block' }}>
      <path d="M160 32v14M160 78v14M160 124v14" stroke="var(--muted)" fill="none" />
      {box(4, t('you'))}{box(50, LEAD.name, true)}{box(96, t('specialist'))}{box(142, t('engine'))}
    </svg>
  );
}

export interface F183WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    goTab: (tab: string) => void;
    app: { agentMention: (id: string) => void };
  };
  close?: () => void;
}

export default function F183Window({ api, close }: F183WindowProps) {
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.skd.' + k, v);
  const lang = getLocale();
  const team = (ROSTER as RosterMember[]).filter((a) => a.kind === 'team');
  const call = (id: string) => { api.app.agentMention(id); if (close) close(); };
  return (
    <div className="c7" data-testid="f183">
      <div className="c7-head">
        <span className="c7-title">{t('title')}</span>
        <span className="c7-sub">{t('sub', { n: team.length })}</span>
        <span className="c7-grow" />
        <Btn onClick={() => api.goTab('models')} title={t('models_tip')} data-testid="f183-models">{t('models')}</Btn>
      </div>
      <div className="c7-body">
        <Sec testid="f183-lead"><b>{LEAD.name}</b> <Chip>{t('leader')}</Chip><div style={{ marginTop: 4 }}>{rosterText(LEAD.role, lang)}</div></Sec>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12, alignItems: 'start' }}>
          <Sec title={t('team')} testid="f183-team">
            <Table label={t('team')} dense>
              <colgroup><col style={{ width: 104 }} /><col /><col style={{ width: 68 }} /><col style={{ width: 84 }} /></colgroup>
              <thead><tr><Th>{t('th_agent')}</Th><Th>{t('th_does')}</Th><Th>{t('th_tier')}</Th><Th>{t('th_call')}</Th></tr></thead>
              <tbody>{team.map((a) => (
                <tr key={a.id} data-testid={'f183-row-' + a.id}>
                  <td style={{ whiteSpace: 'normal' }}><b>{a.name}</b></td>
                  <td style={{ whiteSpace: 'normal' }}>{rosterText(a.role, lang)}</td>
                  <td><Chip title={t('tier_tip')}>{tierRange(a)}</Chip></td>
                  <td><Btn onClick={() => call(a.id)} title={t('call_tip', { id: a.id })} aria-label={t('call') + ' ' + a.name} data-testid={'f183-call-' + a.id}>{t('call')}</Btn></td>
                </tr>
              ))}</tbody>
            </Table>
          </Sec>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Sec title={t('route')}><RouteDiagram t={t} /></Sec>
            <Sec title={t('rules')} testid="f183-rules">
              <dl style={{ margin: 0 }}>{RULES.map((r) => <div key={r} style={{ marginBottom: 6 }}><dt style={{ fontWeight: 600 }}>{t('r_' + r)}</dt><dd style={{ margin: 0 }}>{t('r_' + r + '_d')}</dd></div>)}</dl>
              <p className="c7-sub" data-testid="f183-today" style={{ margin: '8px 0 0' }}>{t('today')}</p>
            </Sec>
          </div>
        </div>
      </div>
    </div>
  );
}
