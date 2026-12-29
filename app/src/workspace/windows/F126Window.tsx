// F126 Field reports (XLG-100..104, 118..119; boards 46 and 50). Inbox: pick the field-report folder; files are classified by name and folder
// only (fieldInbox), personal-data files are listed as excluded and never opened. Review: the findings the F127 readers sent, in 7 queues
// sorted by impact (fieldReview); a decision needs a reason, keeps both values and adds to the audit trail. Source files are never edited.
import React, { useState } from 'react';
import { useAppRev } from './c08kit.tsx';
import { ROOT, muted, Tabs, Table, FilePick, Btn, Err, Note } from './fieldkit.tsx';
import { inbox, records, CLASSES } from '../../analysis/xlg/fieldInbox.ts';
import { reviewQueue, openBy, decide, downstream, recordValue } from '../../analysis/xlg/fieldReview.ts';
import { vesselFolders, fieldData } from '../logic/fieldView.js';
import { useHostView } from '../logic/hostView.js';

const TABS = ['inbox', 'review'];
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface InboxResult {
  ib: {
    files: unknown[];
    typed: number;
    unknown: { vessel: string; name: string }[];
    excluded: unknown[];
    classes: Record<string, number>;
    vessels: { vessel: string; files: number; days: number }[];
  };
  recs: number;
}

interface ReviewItem {
  id: string;
  queue: string;
  report: string;
  day: string;
  field: string;
  impact: string | number;
  a: { value: string; source: string };
  b?: { value: string; source: string } | null;
  rule?: string;
}

interface DecidedItem {
  id: string;
  field: string;
  status: string;
  audit: unknown[];
  [k: string]: unknown;
}

export interface F126Api {
  t: TranslateFn;
  role: () => string;
  setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: string } | undefined;
  [k: string]: unknown;
}

function Inbox({ t }: { api?: F126Api; t: TranslateFn }) {
  const [res, setRes] = useState<InboxResult | null>(null);
  const take = (files: (File & { webkitRelativePath?: string })[]) => {
    const folders = vesselFolders(files.map(f => f.webkitRelativePath || f.name)), ib = inbox(folders) as InboxResult['ib'];
    setRes({ ib, recs: (records(ib.files) as unknown[]).length });
  };
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f126-inbox">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <FilePick dir label={t('ws.xlgfield.pick_folder')} title={t('ws.xlgfield.pick_folder_tip')} onFiles={take} testid="f126-folder" />
        <span style={muted}>{t('ws.xlgfield.inbox_note')}</span>
      </div>
      {res ? <>
        <div data-testid="f126-totals" style={{ fontSize: 12 }}>
          {t('ws.xlgfield.inbox_totals', { files: res.ib.files.length, typed: res.ib.typed, unknown: res.ib.unknown.length, records: res.recs, excluded: res.ib.excluded.length })}
        </div>
        <Table testid="f126-classes" caption={t('ws.xlgfield.classes')} cols={[['cls', t('ws.xlgfield.class')], ['n', t('ws.xlgfield.files')]]}
          rows={(CLASSES as string[]).map(k => ({ cls: k, n: res.ib.classes[k] })).filter(r => r.n)} empty={t('ws.xlgfield.none')} />
        <Table testid="f126-vessels" caption={t('ws.xlgfield.vessels')} cols={[['vessel', t('ws.xlgfield.vessel')], ['files', t('ws.xlgfield.files')], ['days', t('ws.xlgfield.dpr_days')]]}
          rows={res.ib.vessels} empty={t('ws.xlgfield.none')} />
        {res.ib.excluded.length ? <Note testid="f126-excluded" msg={t('ws.xlgfield.excluded', { n: res.ib.excluded.length })} /> : null}
        <Table testid="f126-unknown" caption={t('ws.xlgfield.unknown')} cols={[['vessel', t('ws.xlgfield.vessel')], ['name', t('ws.xlgfield.file')]]}
          rows={res.ib.unknown.slice(0, 50)} empty={t('ws.xlgfield.none')} />
      </> : <div style={muted} data-testid="f126-inbox-empty">{t('ws.xlgfield.inbox_empty')}</div>}
    </div>
  );
}

function Review({ api, t }: { api: F126Api; t: TranslateFn }) {
  const data = fieldData(api) as { findings: ReviewItem[]; decided: Record<string, DecidedItem> };
  const [queue, setQueue] = useState<string | null>(null), [sel, setSel] = useState<string | null>(null);
  const [choice, setChoice] = useState('A'), [value, setValue] = useState(''), [reason, setReason] = useState(''), [err, setErr] = useState('');
  const Q = reviewQueue(data.findings.filter(f => !data.decided[f.id])) as { open: ReviewItem[]; openCount: number; closed: unknown[]; queues: { name: string; count: number }[]; log: string[] };
  const list = Q.open.filter(f => !queue || f.queue === queue), item = list.find(f => f.id === sel) || null;
  const apply = () => {
    setErr('');
    try {
      const by = t('ws.xlgfield.role_' + (api.role() || 'planner'));
      const d = decide(openBy(item, by, now()), { choice, value: choice === 'correct' ? value : undefined, reason, by, at: now() }) as DecidedItem;
      const r = api.setExt('F126', { ...data, decided: { ...data.decided, [d.id]: d } }, t('ws.xlgfield.decided_label', { id: d.id }));
      if (r && r.ok === false) { setErr(r.error || t('ws.xlgfield.refused')); return; }
      setSel(null); setReason(''); setValue('');
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const ds = item ? (downstream(item) as unknown as { logbook: { A: { value: string }; B?: { value: string } | null } }) : null;
  const decided = Object.values(data.decided);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 10, minHeight: 0, overflow: 'auto' }} data-testid="f126-review">
      <div style={{ display: 'grid', gap: 4, alignContent: 'start' }}>
        <div style={{ fontSize: 12, fontWeight: 600 }} data-testid="f126-open">{t('ws.xlgfield.open_n', { n: Q.openCount, auto: Q.closed.length })}</div>
        {Q.queues.map(q => (
          <button key={q.name} type="button" aria-pressed={queue === q.name} data-testid="f126-queue" title={t('ws.xlgfield.queue_tip')} onClick={() => { setQueue(queue === q.name ? null : q.name); setSel(null); }}
            style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 8px', border: '1px solid ' + (queue === q.name ? '#3F76A6' : '#D4D4D4'), borderRadius: 4, background: queue === q.name ? '#F0F0F0' : '#FFF', fontSize: 12 }}>
            <span>{q.name}</span><b>{q.count}</b>
          </button>))}
        {Q.log.map(l => <span key={l} style={muted} data-testid="f126-autolog">{l}</span>)}
        <span style={muted}>{t('ws.xlgfield.decided_n', { n: decided.length })}</span>
      </div>
      <div style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
        <Table testid="f126-items" cols={[['id', 'ID'], ['report', t('ws.xlgfield.report')], ['day', t('ws.xlgfield.day')], ['field', t('ws.xlgfield.field')], ['impact', t('ws.xlgfield.impact')]]}
          rows={list as unknown as Record<string, unknown>[]} sel={list.findIndex(f => f.id === sel)} onRow={(r) => { const ri = r as unknown as ReviewItem; setSel(ri.id); setChoice(ri.b ? 'B' : 'A'); setErr(''); }} empty={t('ws.xlgfield.review_empty')} />
        {item && ds ? <div data-testid="f126-item" style={{ display: 'grid', gap: 6, border: '1px solid var(--line-2)', borderRadius: 6, padding: 8 }}>
          <b style={{ fontSize: 12 }}>{item.id} · {item.report} · {item.field}</b>
          <Table testid="f126-cmp" cols={[['k', ''], ['value', t('ws.xlgfield.value')], ['source', t('ws.xlgfield.source')]]}
            rows={[{ k: 'A', ...item.a }, ...(item.b ? [{ k: 'B', ...item.b }] : [])]} empty="" />
          {item.rule ? <span style={muted} data-testid="f126-rule">{t('ws.xlgfield.needs_person', { rule: item.rule })}</span> : null}
          <span style={muted} data-testid="f126-down">{t('ws.xlgfield.downstream', { a: ds.logbook.A.value, b: ds.logbook.B ? ds.logbook.B.value : '-' })}</span>
          <div role="radiogroup" aria-label={t('ws.xlgfield.decision')} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
            {['A', 'B', 'correct', 'reject'].filter(c => c !== 'B' || item.b).map(c => (
              <label key={c}><input type="radio" name="f126-choice" checked={choice === c} onChange={() => setChoice(c)} data-testid={'f126-choice-' + c} /> {t('ws.xlgfield.c_' + c)}</label>))}
          </div>
          {choice === 'correct' ? <input value={value} onChange={e => setValue(e.target.value)} aria-label={t('ws.xlgfield.value')} data-testid="f126-value" /> : null}
          <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="f126-reason">{t('ws.xlgfield.reason')}</label>
          <textarea id="f126-reason" rows={2} value={reason} onChange={e => setReason(e.target.value)} data-testid="f126-reason" title={t('ws.xlgfield.reason_tip')} />
          <Err msg={err} testid="f126-error" />
          <span><Btn kind="primary" onClick={apply} data-testid="f126-decide" title={t('ws.xlgfield.decide_tip')}>{t('ws.xlgfield.decide')}</Btn></span>
          <span style={muted}>{t('ws.xlgfield.never_edited')}</span>
        </div> : null}
        {decided.length ? <Table testid="f126-decided" caption={t('ws.xlgfield.decisions')} cols={[['id', 'ID'], ['field', t('ws.xlgfield.field')], ['status', t('ws.xlgfield.status')], ['value', t('ws.xlgfield.value')], ['audit', t('ws.xlgfield.audit')]]}
          rows={decided.map(d => { const rv = recordValue(d) as { value: unknown } | null; return { ...d, value: rv ? rv.value : '-', audit: d.audit.length }; })} empty="" /> : null}
      </div>
    </div>
  );
}

export interface F126WindowProps {
  api: F126Api;
  props?: Record<string, unknown>;
}

export default function F126Window({ api, props }: F126WindowProps) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'inbox') as [string, (v: string) => void];
  return (
    <div className="c4" data-testid="f126" data-help="F126" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f126" />
      {tab === 'inbox' ? <Inbox api={api} t={t} /> : <Review api={api} t={t} />}
    </div>
  );
}
