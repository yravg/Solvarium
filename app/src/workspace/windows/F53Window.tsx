// F53 "Why?" trace and detailed schedule. One activity, one field (start, finish, cost): the driving link, the controlling constraint, the calendar and the
// resource reason, read from the schedule on screen (workspace/logic/whyTrace.js through App.whyModel); the reason of delay of every activity; the working
// intervals of every activity with their gaps. The panel is the same component the Gantt opens beside the chart when a date cell is clicked.
import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import RawWhyPanel from '../../views/WhyPanel.tsx';
const WhyPanel = RawWhyPanel as unknown as (props: Record<string, unknown>) => ReactElement | null;
import { reasonText, workingIntervals } from '../logic/whyTrace.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { Seg, Badge, Section, WinFrame, inputStyle, C, mono, useAppRev, thStyle, tdStyle } from './c03ui.tsx';
import type { C03Api } from './c03ui.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

const REASONS = ['resource', 'limit', 'link', 'constraint', 'empty'];

interface Activity {
  id: string;
  name: string;
  dur: number;
}

interface WhyProject {
  activities?: Activity[];
  currency?: string;
  calendars?: Record<string, unknown>;
  defaultCal?: string;
}

interface WhyReason {
  kind?: string;
  [k: string]: unknown;
}

interface WhyReasons {
  counts: Record<string, number>;
  byId: Map<string, WhyReason>;
}

interface WhyPlan {
  levelled?: boolean;
  project: WhyProject;
  plan: { mode?: string; S: Record<string, number> };
}

interface WorkingIv {
  runs: { from: number; to: number; days: number }[];
  days: number;
  hours: number;
  gaps: unknown[];
}

export interface F53WindowProps {
  api: C03Api & {
    t: (k: string, v?: Record<string, unknown>) => string;
    goTab: (tab: string) => void;
    app: C03Api['app'] & {
      state: { selection?: string | string[]; gantt?: Record<string, unknown> };
      fmtDate: (d: number) => string;
      whyModel: (id: string | undefined, field: string) => unknown;
      whyReasons: () => WhyReasons | null;
      whyPlan: () => WhyPlan | null;
      whyGoReports: (id: string | undefined) => void;
      whyGoForensics: () => void;
      whyGoGantt: (id: string | undefined) => void;
      gtSet: (k: string, v: unknown) => void;
      setState: (fn: (s: { selection?: string | string[] }) => { selection: string } | null) => void;
    };
  };
  props?: { tab?: string; id?: string; field?: string };
}

export default function F53Window({ api, props }: F53WindowProps) {
  const t = api.t, app = api.app;
  const [project] = useAppRev(api) as [WhyProject | null, number];
  const acts = (project && project.activities) || [];
  const first = (acts.find(a => a.dur > 0) || acts[0] || { id: undefined }).id;
  const selNow = (() => { const s = app.state.selection; return Array.isArray(s) ? s[0] : s; })();
  const [tab, setTab] = useState((props && props.tab) || 'why');
  const [id, setId] = useState<string | undefined>((props && props.id) || (acts.some(a => a.id === selNow) ? selNow : first));
  const [field, setField] = useState((props && props.field) || 'start');
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (props && props.id) setId(props.id); if (props && props.field) setField(props.field); }, [props && props.id, props && props.field]); // eslint-disable-line react-hooks/exhaustive-deps
  const gs = normalizeSettings(app.state.gantt || {}) as { whyClick?: boolean; whyCol?: boolean; minGap: number };
  const fmt = (d: number) => app.fmtDate(d);
  const model = app.whyModel(id, field);
  const reasons = app.whyReasons();
  const w = app.whyPlan();
  const counts = reasons ? reasons.counts : null;
  const kinds = counts && counts.alap ? [...REASONS, 'alap'] : REASONS; // ALAP (F19, day grid) only when some activity slid late

  const jump = (nid: string) => { setId(nid); setTab('why'); app.setState(s => (s.selection === nid ? null : { selection: nid })); };
  const rows = acts.filter(a => reasons && reasons.byId.has(a.id)).map(a => ({ a, r: reasons!.byId.get(a.id)! })).filter(x => filter === 'all' || (x.r.kind || 'empty') === filter);

  const planName = w ? (w.levelled ? (w.plan.mode === 'spider-rsc' ? 'Spider RSC' : 'AIRL') : 'CPM') : '';
  const setGantt = (k: string, v: unknown) => app.gtSet(k, v);

  // detailed schedule: every activity's working intervals on a day axis
  const detail = useMemo(() => {
    if (!w) return null;
    const plan = w.plan, list = acts.filter(a => plan.S[a.id] !== undefined && a.dur > 0);
    const rowsD = list.map(a => ({ a, iv: workingIntervals(w.project, plan, a.id) as WorkingIv }));
    const maxD = Math.max(1, ...rowsD.map(r => (r.iv.runs.length ? r.iv.runs[r.iv.runs.length - 1].to : 0)));
    return { rows: rowsD, max: maxD };
  }, [w && w.plan, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const cal = project && project.calendars && project.defaultCal ? project.calendars[project.defaultCal] : null;
  const PPD = 7;
  const th: CSSProperties = { ...thStyle, textAlign: 'left' }, td: CSSProperties = { ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };

  return (
    <WinFrame testid="f53-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
        <Seg testid="f53-tab" value={tab} onChange={setTab} options={[{ value: 'why', label: t('ws.f53.tab_why') }, { value: 'reasons', label: t('ws.f53.tab_reasons') }, { value: 'detail', label: t('ws.f53.tab_detail') }]} />
        {tab === 'why' ? (
          <select aria-label={tr('ws.au.activity')} data-testid="f53-activity" style={{ ...inputStyle, maxWidth: 280 }} value={id || ''} onChange={e => setId(e.target.value)}>
            {acts.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
          </select>
        ) : null}
        <span style={{ flex: 1 }} />
        <Badge tone="muted" testid="f53-plan" title={t('ws.f53.plan_title')}>{t('ws.f53.plan', { plan: planName })}</Badge>
        <button type="button" className="btn ink" data-testid="f53-open-gantt" onClick={() => api.goTab('gantt')}>{t('ws.f53.open_gantt')}</button>
      </div>

      {tab === 'why' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px', display: 'grid', gridTemplateColumns: 'minmax(360px, 560px) minmax(240px, 1fr)', gap: 22, alignContent: 'start' }}>
          <WhyPanel model={model} fmt={fmt} currency={(project && project.currency) || ''} onField={setField} onJump={jump}
            onReports={() => app.whyGoReports(id)} onForensics={() => app.whyGoForensics()} onGantt={() => { app.whyGoGantt(id); }} />
          <div>
            <Section title={t('ws.f53.summary')} hint={t('ws.f53.summary_hint', { n: counts ? counts.total : 0 })}>
              {counts ? (
                <div data-testid="f53-counts" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {kinds.map(k => <Badge key={k} tone={k === 'resource' || k === 'limit' ? 'bad' : k === 'constraint' ? 'warn' : k === 'link' || k === 'alap' ? 'muted' : 'ok'} testid={'f53-count-' + k}>{t('ws.f53.r_' + (k === 'empty' ? 'none_short' : k))} {counts[k]}</Badge>)}
                </div>) : null}
              <div style={{ fontSize: 11.5, color: C.muted, marginTop: 8 }}>{t('ws.f53.summary_note')}</div>
            </Section>
            <Section title={t('ws.f53.gantt_title')} hint={t('ws.f53.gantt_hint')}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className={'pill' + (gs.whyClick ? ' on' : '')} aria-pressed={gs.whyClick} data-testid="f53-gantt-click" onClick={() => setGantt('whyClick', !gs.whyClick)}>{t('ws.f53.gantt_click')}</button>
                <button type="button" className={'pill' + (gs.whyCol ? ' on' : '')} aria-pressed={gs.whyCol} data-testid="f53-gantt-col" onClick={() => setGantt('whyCol', !gs.whyCol)}>{t('ws.f53.gantt_col')}</button>
                <button type="button" className={'pill' + (gs.minGap > 0 ? ' on' : '')} aria-pressed={gs.minGap > 0} data-testid="f53-gantt-detailed" onClick={() => setGantt('minGap', gs.minGap > 0 ? 0 : 1)}>{t('ws.f53.gantt_detailed')}</button>
              </div>
            </Section>
          </div>
        </div>
      ) : null}

      {tab === 'reasons' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px' }} data-testid="f53-reasons">
          <Section title={t('ws.f53.reasons_title')} hint={counts ? t('ws.f53.reasons_hint', { n: counts.total, r: counts.resource + (counts.limit || 0), l: counts.link, c: counts.constraint, e: counts.empty, a: counts.alap ? ' · ALAP ' + counts.alap : '' }) : ''}
            right={<Seg testid="f53-filter" value={filter} onChange={setFilter} options={[{ value: 'all', label: t('ws.f53.f_all') }, ...kinds.map(k => ({ value: k, label: t('ws.f53.r_' + (k === 'empty' ? 'none_short' : k)) }))]} />}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>{t('ws.f53.col_id')}</th><th style={th}>{t('ws.f53.col_name')}</th><th style={th}>{t('ws.f53.col_start')}</th><th style={th}>{t('ws.f53.col_reason')}</th></tr></thead>
              <tbody>{rows.map(({ a, r }) => (
                <tr key={a.id} data-testid={'f53-row-' + a.id} data-reason={r.kind || ''} onClick={() => jump(a.id)} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(() => jump(a.id))}>
                  <td style={{ ...td, fontFamily: mono, fontWeight: 600 }}>{a.id}</td><td style={td}>{a.name}</td>
                  <td style={{ ...td, fontFamily: mono }}>{w ? fmt(w.plan.S[a.id]) : ''}</td>
                  <td style={{ ...td, fontFamily: mono, fontSize: 11, color: r.kind === 'resource' || r.kind === 'limit' ? '#B4451F' : r.kind === 'constraint' ? '#7A5314' : C.soft }} data-testid={'f53-reason-' + a.id}>{reasonText(r, fmt) || '—'}</td>
                </tr>))}
              </tbody>
            </table>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 8 }}>{t('ws.f53.reasons_legend')}</div>
          </Section>
        </div>
      ) : null}

      {tab === 'detail' && detail ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px' }} data-testid="f53-detail">
          <Section title={t('ws.f53.detail_title')} hint={t('ws.f53.detail_hint')}>
            <div style={{ overflowX: 'auto' }}>
              <div style={{ minWidth: 220 + detail.max * PPD }}>
                {detail.rows.map(({ a, iv }) => (
                  <div key={a.id} data-testid={'f53-iv-' + a.id} data-runs={iv.runs.length} style={{ display: 'flex', alignItems: 'center', height: 22, borderBottom: '1px solid ' + C.line, background: a.id === id ? '#F7F7F7' : 'transparent', cursor: 'pointer' }} onClick={() => setId(a.id)} role="button" tabIndex={0} onKeyDown={keyActivate(() => setId(a.id))}>
                    <span style={{ width: 220, flex: 'none', fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><b style={{ fontFamily: mono }}>{a.id}</b> {a.name}</span>
                    <span style={{ position: 'relative', width: detail.max * PPD, height: 14, flex: 'none',
                      background: cal ? 'repeating-linear-gradient(90deg, transparent 0, transparent ' + (PPD * 5) + 'px, #F0F0F0 ' + (PPD * 5) + 'px, #F0F0F0 ' + (PPD * 7) + 'px)' : 'transparent' }}>
                      {iv.runs.map((r, i) => <i key={i} data-testid={'f53-run-' + a.id + '-' + i} title={fmt(r.from) + (r.days > 1 ? ' – ' + fmt(r.to - 1) : '') + ' · ' + r.days + ' wd'} style={{ position: 'absolute', left: r.from * PPD, width: Math.max(2, (r.to - r.from) * PPD - 1), top: 2, height: 10, background: 'var(--ink)', borderRadius: 2 }} />)}
                    </span>
                  </div>))}
              </div>
            </div>
            {(() => {
              const sel = detail.rows.find(r => r.a.id === id);
              if (!sel) return null;
              const iv = sel.iv;
              return (
                <div data-testid="f53-iv-summary" style={{ marginTop: 10, fontSize: 12 }}>
                  <b style={{ fontFamily: mono }}>{sel.a.id}</b> {sel.a.name}: {t('ws.f53.iv_count', { n: iv.runs.length })}: {iv.runs.map(r => fmt(r.from) + (r.days > 1 ? '–' + fmt(r.to - 1) : '') + ' (' + r.days + 'd)').join(', ')} = {iv.days} wd · {iv.hours} h
                  <div style={{ color: C.muted, marginTop: 2 }}>{iv.gaps.length ? t('ws.f53.iv_gaps', { n: iv.gaps.length }) : t('ws.f53.iv_nogaps')}</div>
                </div>);
            })()}
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 8 }}>{t('ws.f53.detail_note')}</div>
          </Section>
        </div>
      ) : null}
    </WinFrame>
  );
}
