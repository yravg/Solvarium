// F101 Project menu dialogs (board S-06): Send notifications and Create standard reference books. Notices go through F74's own functions and its mail log, the books are F48's
// (user library, api.prefs('F48').books). Logic and every ASSUMED rule: logic/projectMenu.js. Opened from the Project menu with props { dlg: 'notify' | 'books' }.
import React, { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Chip, Btn, Sec, Check, Callout, lead, useRev } from './c07kit.tsx';
import type { C07Api } from './c07kit.tsx';
import { copyText } from './c11kit.tsx';
import * as P from '../logic/projectMenu.ts';
import { confirmDialog } from '../../util/appDialog.ts';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

const Note = ({ kind = 'info', id, children }: { kind?: string; id?: string; children?: ReactNode }) => (kind === 'good'
  ? <div className="c7-sec good" role="status" data-testid={id}>{children}</div>
  : <Callout kind={kind} testid={id}>{typeof children === 'string' ? lead(children) : children}</Callout>);

interface NotifyRow {
  id: string;
  name: string;
  email?: string;
  tasks: number;
  first: string;
  off?: boolean;
  message: string;
}

interface OrgData {
  users: { id: string; role: string }[];
  [k: string]: unknown;
}

interface F101Api extends C07Api {
  role: () => string;
  cpm: () => unknown;
  open: (id: string, props?: Record<string, unknown>) => void;
  close: (id: string) => void;
  toast: (msg: string) => void;
  prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
  app: C07Api['app'] & { fmtDate?: (d: number) => string; setState: (fn: (s: { editRev?: number }) => { editRev: number }) => void };
}

function Notify({ api, t, close }: { api: F101Api; t: TranslateFn; close: () => void }) {
  useRev(api);
  const project = api.project(), ext = (api.ext('F74') || {}) as { org?: OrgData; [k: string]: unknown }, org = ext.org || null, cpm = api.cpm(), viewer = api.role() === 'viewer';
  const fmt = (d: number) => (api.app.fmtDate ? api.app.fmtDate(d) : String(d));
  const [days, setDays] = useState(String(P.DAYS_DEFAULT)), [subj, setSubj] = useState<string | null>(null), [off, setOff] = useState<Record<string, boolean>>({}), [out, setOut] = useState<{ rows: NotifyRow[]; logged: number | null; skipped: number } | null>(null), [err, setErr] = useState('');
  const chk = P.checkDays(days) as { ok: true; n: number } | { ok: false; error: string; typed: string };
  const n = chk.ok ? chk.n : (P.DAYS_DEFAULT as number);
  const rows = useMemo<NotifyRow[]>(() => (chk.ok ? (P.notifyRows({ org, project, cpm, days: chk.n, fmt, intro: t('intro', { n: chk.n }) }) as NotifyRow[]) : []), [org, project, cpm, chk.ok, chk.ok ? chk.n : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const subject = subj == null ? (P.defaultSubject(n, project.name || '') as string) : subj;
  const picked = Object.fromEntries(rows.map(r => [r.id, !r.off && off[r.id] !== true]));
  const take = rows.filter(r => picked[r.id]), skipped = rows.filter(r => r.off);
  const by = org ? (org.users.find(u => u.id === api.prefs('F74').get('by', '')) || org.users.find(u => u.role === 'admin') || org.users[0] || { id: '' }).id : '';
  const why = !org ? t('no_org') : !cpm ? t('no_cpm') : !chk.ok ? '' : !rows.length ? t('empty_off') : !take.length ? t('off_none') : '';
  const go = () => {
    setErr('');
    if (!viewer) {
      const r = P.logNotices(org, rows, { picked, subject, by }) as { ok: boolean; error?: string; org?: OrgData; logged: number; skipped: unknown[] };
      if (!r.ok) { setErr(r.error || ''); return; }
      api.setExt('F74', { ...ext, org: r.org }, t('log_label', { n: r.logged }));
      setOut({ rows: take, logged: r.logged, skipped: r.skipped.length });
    } else setOut({ rows: take, logged: null, skipped: skipped.length });
  };
  const goLabel = viewer ? t('go_view', { n: take.length }) : take.length === 1 ? t('go_log1') : t('go_log', { n: take.length });
  return (
    <div data-testid="xp-notify">
      {viewer ? <Note kind="warn lock" id="xp-lock">{t('viewer_notify')}</Note> : null}
      <div className="c7-row">
        <label className="c7-lab" htmlFor="xp-days">{t('next_days')}</label>
        <input id="xp-days" type="text" inputMode="numeric" value={days} onChange={e => { setDays(e.target.value); setOut(null); }} aria-invalid={!chk.ok} aria-describedby={chk.ok ? undefined : 'xp-days-err'} style={{ width: 64 }} data-testid="xp-days" />
        <span className="c7-lab">{t('days')}</span>
      </div>
      {chk.ok ? null : <Note kind="bad" id="xp-days-err">{lead(t(chk.error === 'range' ? 'e_days_range' : 'e_days_whole', { typed: chk.typed }))}</Note>}
      {chk.ok && !rows.length && org && cpm ? <Note id="xp-empty"><b>{t('empty', { n })}</b>{' ' + t('empty2')}</Note> : null}
      {!org ? <Note kind="warn" id="xp-noorg">{t('no_org')}</Note> : null}
      {rows.length ? (
        <>
          <div className="c7-note">{t('rows_cap')}</div>
          <div className="c7-scroll">
            <table className="c7-tbl" data-testid="xp-table"><caption className="c7-vh">{t('rows_cap')}</caption>
              <thead><tr><th scope="col">{t('c_send')}</th><th scope="col">{t('c_person')}</th><th scope="col">{t('c_address')}</th><th scope="col">{t('c_tasks')}</th><th scope="col">{t('c_first')}</th></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.id} data-testid={'xp-row-' + r.id} data-off={r.off ? '1' : undefined}>
                  <td><Check checked={!!picked[r.id]} off={r.off} onChange={v => setOff(o => ({ ...o, [r.id]: !v }))} label={<span className="c7-vh">{r.name}</span>} testid={'xp-pick-' + r.id} /></td>
                  <th scope="row" className="c7-rowh">{r.name}</th>
                  <td className={r.email ? 'c7-mono' : 'c7-note'}>{r.email || t('no_address')}</td>
                  <td>{r.tasks}</td><td>{r.first}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
          {skipped.map(r => <Note kind="bad" id={'xp-skip-' + r.id} key={r.id}>{lead(t('skip_note', { name: r.name }))}</Note>)}
          <label className="c7-lab" htmlFor="xp-subject">{t('subject')}</label>
          <input id="xp-subject" type="text" value={subject} onChange={e => setSubj(e.target.value)} style={{ width: '100%' }} data-testid="xp-subject" />
        </>
      ) : null}
      <Note kind="warn" id="xp-nomail"><b>{t('nomail_h')}</b>{' ' + t('nomail')} <Chip kind="warn">{t('partial')}</Chip></Note>
      {err ? <Note kind="bad" id="xp-err">{lead(err)}</Note> : null}
      <div className="c7-row" style={{ marginTop: 10 }}>
        <Btn kind="primary" onClick={go} disabled={!!why || !chk.ok || !org} title={why || undefined} data-testid="xp-go">{goLabel}</Btn>
        <Btn onClick={() => copyText(api, P.noticesText(rows, picked, subject) as string)} disabled={!take.length} data-testid="xp-copy">{t('copy_all')}</Btn>
        <Btn onClick={close} data-testid="xp-cancel">{out ? t('close') : t('cancel')}</Btn>
      </div>
      {why ? <div className="c7-note" data-testid="xp-why">{why}</div> : null}
      {out ? (
        <Sec title={t('preview_h')} testid="xp-out">
          <div className="c7-note" data-testid="xp-out-line">{out.logged == null ? t('preview_only') : t('logged', { n: out.logged })}{out.skipped ? ' ' + t('logged_skip', { n: out.skipped }) : ''}</div>
          {out.rows.map(r => <pre className="c7-mono" key={r.id} style={{ whiteSpace: 'pre-wrap', margin: '6px 0' }} tabIndex={0} aria-label={r.name} data-testid={'xp-msg-' + r.id}>{'To: ' + r.name + ' <' + r.email + '>\nSubject: ' + subject + '\n\n' + r.message}</pre>)}
        </Sec>
      ) : null}
    </div>
  );
}

interface BookPlan {
  items: { code: string; name: string; exists: boolean }[];
  todo: string[];
  lost: number;
  none: boolean;
}

function Books({ api, t, close }: { api: F101Api; t: TranslateFn; close: () => void }) {
  useRev(api);
  const project = api.project(), pf = api.prefs('F48'), books = pf.get<unknown[]>('books', []), viewer = api.role() === 'viewer';
  const [want, setWant] = useState<string[]>(P.BOOK_KINDS as string[]), [mode, setMode] = useState('keep'), [made, setMade] = useState('');
  const plan = P.bookPlan(project, books, { want, mode }) as BookPlan, have = plan.items.filter(i => i.exists);
  const why = viewer ? t('off_viewer') : !want.length ? t('off_none') : plan.none ? t('off_both') : '';
  const go = async () => {
    if (plan.lost && !(await confirmDialog({ title: t('replace'), message: t('confirm_replace', { names: plan.todo.filter(c => have.some(i => i.code === c)).join(', '), n: plan.lost }), confirmLabel: t('replace'), tone: 'danger', testid: 'f101-replace' }))) return; // Replace empties a book that holds norms: ask first
    pf.set('books', P.applyBooks(books, plan)); api.app.setState(s => ({ editRev: ((s.editRev || 0) | 0) + 1 })); setMade(t('made', { n: plan.todo.length, names: plan.todo.join(', ') }));
    api.toast(t('made', { n: plan.todo.length, names: plan.todo.join(', ') }));
  };
  const tick = (kind: string, v: boolean) => setWant(w => (v ? [...w.filter(k => k !== kind), kind] : w.filter(k => k !== kind)));
  const label = mode === 'replace' ? (plan.todo.length === 1 ? t('replace_1') : t('replace_n', { n: plan.todo.length })) : plan.todo.length === 1 ? t('make_1') : plan.todo.length ? t('make_n', { n: plan.todo.length }) : t('make_0');
  return (
    <div data-testid="xp-books">
      {viewer ? <Note kind="warn lock" id="xp-lock">{t('off_viewer')}</Note> : null}
      <div className="c7-note">{t('books_h')}</div>
      <Check checked={want.includes('productivity')} onChange={v => tick('productivity', v)} label={t('k_prod')} sub={t('k_prod_sub')} testid="xp-k-prod" />
      <Check checked={want.includes('unitcost')} onChange={v => tick('unitcost', v)} label={t('k_cost')} sub={t('k_cost_sub')} testid="xp-k-cost" />
      <Check checked={false} off label={t('k_other')} testid="xp-k-other" />
      <Note id="xp-other"><Chip kind="na">{t('ni')}</Chip>{' ' + t('k_other_note')}</Note>
      <div className="c7-lab" data-testid="xp-mode">{t('mode_label')}
        <span className="c7-seg" role="radiogroup" aria-label={t('mode_label')}>
          <label><input type="radio" name="xp-mode" checked={mode === 'keep'} onChange={() => { setMode('keep'); setMade(''); }} data-testid="xp-mode-keep" />{t('keep')}</label>
          <label><input type="radio" name="xp-mode" checked={mode === 'replace'} onChange={() => { setMode('replace'); setMade(''); }} data-testid="xp-mode-replace" />{t('replace')}</label>
        </span>
      </div>
      <Note id="xp-info">{t('info') + ' ' + (have.length ? t('exists_n', { n: have.length, names: have.map(i => i.name.replace(/^Standard /, '').replace(/^./, c => c.toUpperCase())).join(', ') }) : t('exists_none'))}</Note>
      {mode === 'replace' && plan.lost ? <Note kind="warn" id="xp-lost">{t('replace_warn', { names: plan.todo.filter(c => have.some(i => i.code === c)).join(', '), n: plan.lost })}</Note> : null}
      {made ? <Note kind="good" id="xp-made">{made}</Note> : null}
      <div className="c7-row" style={{ marginTop: 10 }}>
        <Btn kind="primary" onClick={go} disabled={!!why} title={why || undefined} data-testid="xp-go">{label}</Btn>
        <Btn onClick={() => { close(); api.open('F48', { tab: 'books' }); }} data-testid="xp-open-f48">{t('open_f48')}</Btn>
        <Btn onClick={close} data-testid="xp-cancel">{t('cancel')}</Btn>
      </div>
      {why ? <div className="c7-note" data-testid="xp-why">{why}</div> : null}
      <div className="c7-note">{t('f48_rules')}</div>
    </div>
  );
}

export interface F101WindowProps {
  api: F101Api;
  props?: { dlg?: string };
}

export default function F101Window({ api, props }: F101WindowProps) {
  const t = useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.s6.' + k, v), [api]);
  const dlg = props && props.dlg === 'books' ? 'books' : 'notify', close = () => api.close('F101');
  return (
    <div className="c7" data-testid="xp" data-dlg={dlg}>
      <div className="c7-head"><span className="c7-title" data-testid="xp-title">{t(dlg === 'books' ? 'title_books' : 'title_notify')}</span></div>
      <div className="c7-main" style={{ padding: 12 }}>
        {dlg === 'books' ? <Books api={api} t={t} close={close} key="b" /> : <Notify api={api} t={t} close={close} key="n" />}
      </div>
    </div>
  );
}
