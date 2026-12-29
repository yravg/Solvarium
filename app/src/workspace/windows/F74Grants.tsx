// F74 Access rights, "Load from file" (E-08): per-node grants from a CSV (user, node, group, level). Choose a file, pick how existing grants are treated, read the summary and every
// row with its result in words, then apply the valid rows as one undo step with an audit row per grant. Nothing is written before Apply. Admin only (the same rule as the matrix).
// Logic: logic/accessImport.js (what each row would do, the last-Admin rule). Strings: i18n/ws/e8.js (ws.grant.*).
import React, { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import * as AI from '../logic/accessImport.js';
import { Chip, Btn, Sec, Row, Check, download } from './c11kit.tsx';
import type { C11Api } from './c11kit.tsx';
import { G as RawG } from '../shell/glyphs.jsx';

const G = RawG as (props: { n: string; s?: number }) => ReactElement | null;

const SHOWN = 200, CONFIRM = 'REPLACE', SLICE_MS = 30; // a check that takes longer than SLICE_MS is cut into slices so the bar can show "Checking row n of total"
const KIND: Record<string, string> = { add: 'good', change: 'info', unchanged: 'na', error: 'bad' };

interface GrantRow {
  n: number;
  user: string;
  node: string;
  group: string;
  level: string;
  result: string;
  reason?: string;
}

interface GrantPreview {
  counts: { add: number; change: number; unchanged: number; error: number };
  grants: unknown[];
  removed: unknown[];
  rows: GrantRow[];
}

interface GrantOrg {
  users: { role: string }[];
  grants: unknown[];
  security: { minAdmins: number };
  [k: string]: unknown;
}

export interface GrantImportProps {
  api: C11Api & {
    ext: (id: string) => { org?: GrantOrg } | null | undefined;
    app: C11Api['app'] & { undo?: () => void };
  };
  org: GrantOrg;
  nodes: unknown;
  actorId: string;
  isAdm: boolean;
  store: (org: GrantOrg, label: string) => boolean;
  onClose: () => void;
}

export function GrantImport({ api, org, nodes, actorId, isAdm, store, onClose }: GrantImportProps) {
  const t = api.t;
  const [file, setFile] = useState<{ name: string; parsed: { ok: true; rows: unknown[] } } | null>(null); // { name, parsed }
  const [mode, setMode] = useState('merge'), [skip, setSkip] = useState(true), [typed, setTyped] = useState('');
  const [fatal, setFatal] = useState('');
  const [done, setDone] = useState<{ applied: number; removed: number; unchanged: number; skipped: number; bad: GrantRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const [res, setRes] = useState<{ pv: GrantPreview; file: unknown; mode: string } | null>(null);
  const [prog, setProg] = useState<{ n: number; total: number } | null>(null); // res = a finished preview with the file and mode it was made for; prog = { n, total } while the check runs
  useEffect(() => {
    if (!file) { setRes(null); setProg(null); return undefined; }
    const g = AI.previewSteps(org, nodes, file.parsed.rows, mode) as Generator<{ n: number; total: number }, GrantPreview>;
    let dead = false; let tm: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      const t0 = Date.now();
      for (;;) {
        const x = g.next();
        if (x.done) { if (!dead) { setRes({ pv: x.value, file, mode }); setProg(null); } return; }
        if (Date.now() - t0 > SLICE_MS) { if (!dead) { setProg(x.value); tm = setTimeout(run, 0); } return; }
      }
    };
    run();
    return () => { dead = true; clearTimeout(tm); };
  }, [file, org, nodes, mode]);
  const pv = res && res.file === file && res.mode === mode ? res.pv : null;

  const choose = async (f: File | undefined) => {
    if (!f) return;
    setDone(null); setTyped('');
    if (f.size > AI.MAX_BYTES) { setFile(null); setFatal(t('ws.grant.e_size')); return; }
    const parsed = AI.parseGrants(await f.text()) as { ok: true; rows: unknown[] } | { ok: false; code: string; found: string[] };
    if (!parsed.ok) { setFile(null); setFatal(t('ws.grant.e_' + parsed.code, { found: parsed.found.join(', '), max: AI.MAX_ROWS })); return; }
    setFatal(''); setFile({ name: f.name, parsed });
  };
  const errs = pv ? pv.counts.error : 0, changes = pv ? pv.grants.length + pv.removed.length : 0;
  const lacksConfirm = mode === 'all' && typed !== CONFIRM;
  const can = isAdm && !!pv && changes > 0 && (skip || !errs) && !lacksConfirm && !busy;
  const apply = () => {
    if (!can || !pv) return;
    setBusy(true);
    const r = AI.applyGrants((api.ext('F74') || {}).org || org, pv, actorId) as { ok: boolean; error?: string; org?: GrantOrg };
    if (!r.ok || !r.org) { setFatal(r.error || ''); setBusy(false); return; }
    if (store(r.org, t('ws.grant.l_apply'))) setDone({ applied: pv.grants.length, removed: pv.removed.length, unchanged: pv.counts.unchanged, skipped: errs, bad: pv.rows.filter(x => x.result === 'error') });
    setFile(null); setTyped(''); setBusy(false);
  };
  const skippedCsv = (bad: GrantRow[]) => {
    download(api, 'access_rights_skipped.csv', (AI.COLUMNS as string[]).join(',') + ',error\r\n' + bad.map(r => [r.user, r.node, r.group, r.level, t('ws.grant.r_' + r.reason, { node: r.node, group: r.group, user: r.user })].map(c => (/[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n') + '\r\n', 'text/csv');
  };
  const adm = org.users.filter(u => u.role === 'admin').length;
  const why = (r: GrantRow) => t('ws.grant.r_' + r.reason, { user: r.user, node: r.node, group: r.group, level: r.level });

  return (
    <Sec title={t('ws.grant.h')} testid="f74-grant" right={<Btn onClick={onClose} testid="f74-grant-close" aria-label={t('ws.grant.close')} title={t('ws.grant.close')}>{t('ws.grant.close')}</Btn>}>
      <Row>
        <input type="text" readOnly value={file ? file.name : ''} placeholder={t('ws.grant.none')} aria-label={t('ws.grant.file')} data-testid="f74-grant-name" style={{ minWidth: 240 }} />
        <input ref={input} type="file" accept=".csv,text/csv" hidden data-testid="f74-grant-file" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
        <Btn onClick={() => input.current && input.current.click()} testid="f74-grant-choose" title={t('ws.grant.choose_tip')}>{t('ws.grant.choose')}</Btn>
        <Btn kind="link" onClick={() => download(api, 'access_rights_template.csv', AI.TEMPLATE as string, 'text/csv')} testid="f74-grant-template" title={t('ws.grant.template_tip')}>{t('ws.grant.template')}</Btn>
      </Row>
      <div className="c11-note">{t('ws.grant.cols')}</div>
      {fatal ? <div className="dist-res bad" role="alert" data-testid="f74-grant-fatal">{fatal}</div> : null}
      {done ? (
        <div className="dist-res" role="status" data-testid="f74-grant-done">{t('ws.grant.done', done)}{' '}<Btn onClick={() => api.app.undo && api.app.undo()} testid="f74-grant-undo" title={t('ws.grant.undo_tip')}>{t('ws.grant.undo')}</Btn>
          {done.skipped ? <div className="c11-note">{t('ws.grant.done_note')} <Btn onClick={() => skippedCsv(done.bad)} testid="f74-grant-skipped" title={t('ws.grant.skipped_tip')}>{t('ws.grant.skipped')}</Btn></div> : null}</div>) : null}
      {!file && !fatal && !done ? <div className="c11-note" data-testid="f74-grant-empty">{t('ws.grant.empty')}</div> : null}
      {!file ? <Row><span className="c11-grow" /><Btn kind="primary" disabled testid="f74-grant-apply"><G n="check" s={12} /> {t('ws.grant.apply_none')}</Btn></Row> : null}
      {file ? (
        <>
          <fieldset className="dist-drop" data-testid="f74-grant-modes" style={{ margin: '8px 0' }}>
            <legend>{t('ws.grant.when')}</legend>
            <Row>{(AI.MODES as string[]).map(m => (
              <label key={m} className="c11-check" style={m === 'all' && mode !== 'all' ? { opacity: 0.6 } : undefined}><input type="radio" name="grant-mode" checked={mode === m} onChange={() => { setMode(m); setTyped(''); }} data-testid={'f74-grant-mode-' + m} /><span>{t('ws.grant.m_' + m)}</span></label>))}</Row>
            {mode === 'all' ? (
              <Row><span className="c11-note">{t('ws.grant.confirm', { word: CONFIRM, n: org.grants.length })}</span>
                <input type="text" value={typed} onChange={e => setTyped(e.target.value)} aria-label={t('ws.grant.confirm_l')} autoComplete="off" data-testid="f74-grant-confirm" style={{ width: 110 }} /></Row>) : null}
          </fieldset>
          {prog ? (
            <div data-testid="f74-grant-loading" role="status">
              <div className="dist-bar" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.n} style={{ width: '100%' }}><i style={{ width: Math.round(100 * prog.n / prog.total) + '%' }} /></div>
              <div className="c11-note">{t('ws.grant.checking', { n: prog.n.toLocaleString('en-US'), total: prog.total.toLocaleString('en-US') })}</div>
              <div className="c11-note">{t('ws.grant.checking_note', { shown: SHOWN })}</div>
            </div>) : null}
          {pv ? (<>
          <Row>
            <Chip kind="good" testid="f74-grant-n-add">{t('ws.grant.n_add', { n: pv.counts.add + pv.counts.change })}</Chip>
            <Chip kind="na" testid="f74-grant-n-same">{t('ws.grant.n_same', { n: pv.counts.unchanged })}</Chip>
            {errs ? <Chip kind="bad" testid="f74-grant-n-err">{t('ws.grant.n_err', { n: errs })}</Chip> : null}
            {pv.removed.length ? <Chip kind="warn" testid="f74-grant-n-drop">{t('ws.grant.n_drop', { n: pv.removed.length })}</Chip> : null}
            <span className="c11-grow" />
            <Check checked={skip} onChange={setSkip} label={t('ws.grant.skip')} testid="f74-grant-skip" />
          </Row>
          {pv.rows.filter(r => r.reason === 'admin').slice(0, 3).map(r => (
            <div key={r.n} className="dist-res bad" role="alert" data-testid="f74-grant-admin">{t(adm > 1 ? 'ws.grant.admin_box2' : 'ws.grant.admin_box', { n: r.n, level: r.level, user: r.user, min: org.security.minAdmins })}</div>))}
          <div style={{ maxHeight: 260, overflow: 'auto' }}>
            <table className="c11-tbl" data-testid="f74-grant-rows"><thead><tr><th>#</th><th>{t('ws.grant.c_user')}</th><th>{t('ws.grant.c_node')}</th><th>{t('ws.grant.c_group')}</th><th>{t('ws.grant.c_level')}</th><th>{t('ws.grant.c_result')}</th></tr></thead>
              <tbody>{pv.rows.slice(0, SHOWN).map(r => (
                <tr key={r.n} data-testid={'f74-grant-row-' + r.n} data-result={r.result} style={r.result === 'unchanged' ? { opacity: 0.6 } : undefined}>
                  <td className="c11-mono">{r.n}</td><td>{r.user}</td><td>{r.node}</td><td className="c11-mono">{r.group}</td><td className="c11-mono">{r.level}</td>
                  <td><Chip kind={KIND[r.result]}>{r.result === 'error' ? '✕ ' + why(r) : t('ws.grant.s_' + r.result)}</Chip></td></tr>))}</tbody></table>
          </div>
          {pv.rows.length > SHOWN ? <div className="c11-note" data-testid="f74-grant-more">{t('ws.grant.more', { shown: SHOWN, n: pv.rows.length })}</div> : null}
          <Row>
            <span className="c11-note">{t('ws.grant.note')}</span><span className="c11-grow" />
            {errs ? <Btn onClick={() => skippedCsv(pv.rows.filter(x => x.result === 'error'))} testid="f74-grant-skipped" title={t('ws.grant.skipped_tip')}>{t('ws.grant.skipped')}</Btn> : null}
            <Btn onClick={() => { setFile(null); setTyped(''); }} testid="f74-grant-cancel">{t('ws.grant.cancel')}</Btn>
            <Btn kind="primary" onClick={apply} disabled={!can} testid="f74-grant-apply" title={!isAdm ? t('ws.grant.admin_only') : !changes ? t('ws.grant.nothing') : !skip && errs ? t('ws.grant.fix_first') : lacksConfirm ? t('ws.grant.confirm_first') : t('ws.grant.apply_tip')}><G n="check" s={12} /> {t('ws.grant.apply', { n: pv.grants.length })}</Btn>
          </Row>
          </>) : null}
        </>) : null}
    </Sec>
  );
}
