// F18 Scheduling options page: teams in the levelling result (board L-13). Two tabs: which methods read the teams, and what the last run gave each team.
import React, { useState, useMemo, useEffect } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { teamsByMethod, teamAllocations } from '../logic/teamResults.js';
import { verifyTeams } from '../logic/teamVerify.js';
import { Btn as RawBtn, Chip as RawChip, Sec as RawSec, Tabs as RawTabs } from './c04kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as JsxComp;
const Chip = RawChip as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Tabs = RawTabs as unknown as JsxComp;

interface TeamMethodRow {
  method: string;
  honoured: boolean;
  why?: string;
}

interface TeamAllocationRow {
  act: string;
  name: string;
  team: string;
  members: Array<{ res: string; units: number }>;
  start: number;
  finish: number;
  load: number;
  cap: number;
  over?: boolean;
}

interface TeamVerifyResult {
  status: 'ok' | 'fail' | 'no-run' | 'no-teams' | string;
  checked: number;
  read: boolean;
  problems: string[];
  unread: string[];
}

export interface F18TeamsProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    open: (fid: string) => void;
    app: {
      project: unknown;
      leveled: unknown;
      spiderRunOf?: (leveled: unknown) => unknown;
    };
  };
  d: { teams?: boolean };
  spider: boolean;
  result?: { method?: string } | null;
}

const day = (ms: number): string =>
  Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—';

export default function F18Teams({ api, d, spider, result }: F18TeamsProps) {
  const t = api.t;
  const app = api.app;
  const [tab, setTab] = useState('tm-alloc');
  const [ver, setVer] = useState<TeamVerifyResult | null>(null);
  const run = spider && app.spiderRunOf ? app.spiderRunOf(app.leveled) : null;
  const model = useMemo(
    () => teamAllocations(app.project, run) as unknown as { defined: number; rows: TeamAllocationRow[] },
    [app.project, run],
  );
  useEffect(() => setVer(null), [run, app.project]); // a Verify result belongs to the plan and teams it was run on
  const over = model.rows.filter((r) => r.over);
  const note = !spider
    ? t('ws.opts.spider_only')
    : !model.defined
      ? null
      : !d.teams
        ? t('ws.rcs.tm_off')
        : !model.rows.length
          ? t('ws.rcs.tm_no_run')
          : null;
  return (
    <Sec title={t('ws.rcs.tm_hd')} testid="f18-teams-res">
      <Tabs
        tabs={[
          { v: 'tm-method', label: t('ws.rcs.tm_by_method') },
          { v: 'tm-alloc', label: t('ws.rcs.tm_alloc') },
          { v: 'tm-verify', label: t('ws.rcs.tm_verify') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'tm-method' ? (
        <table className="c4-tbl" data-testid="f18-tm-methods">
          <thead><tr><th>{t('ws.rcs.tm_method')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {(teamsByMethod(spider ? 'spider' : 'day', d.teams) as TeamMethodRow[]).map((r) => (
              <tr key={r.method} data-testid={'f18-tm-m-' + r.method}>
                <td>{t('ws.rcs.m_' + r.method.toLowerCase())}</td>
                <td>
                  {r.honoured ? <Chip kind="good">{t('ws.rcs.tm_honoured')}</Chip> : <Chip kind="na">{t('ws.rcs.tm_ignored')}</Chip>}{' '}
                  {r.why ? <span className="c4-muted">{t('ws.rcs.tm_why_' + r.why)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : tab === 'tm-verify' ? (
        <div data-testid="f18-tm-verify">
          <b>{t('ws.rcs.tm_verify_hd')}</b>
          {!spider ? <div className="c4-note" role="status" data-testid="f18-tm-v-day">{t('ws.opts.spider_only')}</div> : (
            <>
              <div><Btn onClick={() => setVer(verifyTeams(app.project, run) as TeamVerifyResult)} data-testid="f18-tm-verify-run">{t('ws.rcs.tm_verify_run')}</Btn></div>
              {ver ? (
                <div role={ver.status === 'fail' ? 'alert' : 'status'} data-testid="f18-tm-v-result">
                  <Chip kind={ver.status === 'ok' ? 'good' : ver.status === 'fail' ? 'bad' : 'na'}>
                    {t('ws.rcs.tm_verify_' + (ver.status === 'ok' ? 'ok' : ver.status === 'fail' ? 'fail' : ver.status === 'no-run' ? 'no_run' : 'no_teams'))}
                  </Chip>
                  {ver.checked ? (
                    <div className="c4-note" data-testid="f18-tm-v-checked">
                      {t('ws.rcs.tm_verify_checked', { n: ver.checked })}{' '}
                      {ver.status === 'no-run' ? null : t(ver.read ? 'ws.rcs.tm_verify_read' : 'ws.rcs.tm_verify_unread_run')}
                    </div>
                  ) : null}
                  {ver.problems.length ? (
                    <>
                      <div className="c4-note c4-bad">{t('ws.rcs.tm_verify_problems', { n: ver.problems.length })}</div>
                      <ul data-testid="f18-tm-v-problems">{ver.problems.map((m, i) => <li key={i} className="c4-mono">{m}</li>)}</ul>
                    </>
                  ) : null}
                  {ver.unread.length ? <div className="c4-note" data-testid="f18-tm-v-unread">{t('ws.rcs.tm_verify_unread', { list: ver.unread.join(', ') })}</div> : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div data-testid="f18-tm-alloc">
          <b>{t('ws.rcs.tm_alloc_hd')}</b> <Chip kind="good">{t('ws.props.tag_new')}</Chip>
          {note ? <div className="c4-note" role="status" data-testid="f18-tm-note">{note}</div> : null}
          {spider && !model.defined ? (
            <div className="c4-note" data-testid="f18-tm-none">
              {t('ws.rcs.tm_none_defined')} <Btn kind="link" onClick={() => api.open('F51')} data-testid="f18-tm-f51">{t('ws.rcs.tm_open_f51')}</Btn>
            </div>
          ) : null}
          {model.rows.length ? (
            <>
              <div className="c4-warnstrip" data-testid="f18-tm-from">
                {t('ws.rcs.tm_from', { method: result && result.method ? t('ws.rcs.m_' + String(result.method).toLowerCase()) : '—' })}
              </div>
              <table className="c4-tbl plain">
                <thead>
                  <tr>
                    <th>{t('ws.rcs.tm_col_team')}</th>
                    <th>{t('ws.rcs.tm_col_act')}</th>
                    <th>{t('ws.rcs.tm_col_members')}</th>
                    <th>{t('ws.rcs.tm_col_start')}</th>
                    <th>{t('ws.rcs.tm_col_finish')}</th>
                    <th className="n">{t('ws.rcs.tm_col_load')}</th>
                  </tr>
                </thead>
                <tbody>
                  {model.rows.map((r) => (
                    <tr key={r.act + '|' + r.team} data-testid={'f18-tm-row-' + r.act + '-' + r.team}>
                      <td><b>{r.team}</b></td>
                      <td>{r.act} <span className="c4-muted">{r.name}</span></td>
                      <td>{r.members.map((m) => m.res + (m.units !== 1 ? ' ×' + m.units : '')).join(', ')}</td>
                      <td>{day(r.start)}</td>
                      <td>{day(r.finish)}</td>
                      <td className={'n' + (r.over ? ' c4-bad' : '')}>{r.load} / {r.cap}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {over.map((r) => (
            <div key={r.act + r.team} className="c4-errstrip" role="alert" data-testid={'f18-tm-over-' + r.act + '-' + r.team}>
              {t('ws.rcs.tm_over', { team: r.team, load: r.load, cap: r.cap, on: Number.isFinite(r.start) ? ' ' + t('ws.rcs.tm_on') + ' ' + day(r.start) : '', rule: t('ws.calc.rule_teamcalendar') })}
            </div>
          ))}
        </div>
      )}
    </Sec>
  );
}
