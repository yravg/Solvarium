// F74 Access rights, "Load from file" (E-08): per-node grants from a CSV (user, node, group, level). Choose a file, pick how existing grants are treated, read the summary and every
// row with its result in words, then apply the valid rows as one undo step with an audit row per grant. Nothing is written before Apply. Admin only (the same rule as the matrix).
// Logic: logic/accessImport.js (what each row would do, the last-Admin rule). Strings: i18n/ws/e8.js (ws.grant.*).
import React from 'react';
import * as AI from '../logic/accessImport.js';
import { Chip, Btn, Sec, Row, Check, download } from './c11kit.jsx';
import { G } from '../shell/glyphs.jsx';

const SHOWN = 200, CONFIRM = 'REPLACE';
const KIND = { add: 'good', change: 'info', unchanged: 'na', error: 'bad' };

export function GrantImport({ api, org, nodes, actorId, isAdm, store, onClose }) {
  const t = api.t;
  const [file, setFile] = React.useState(null); // { name, parsed }
  const [mode, setMode] = React.useState('merge'), [skip, setSkip] = React.useState(true), [typed, setTyped] = React.useState('');
  const [fatal, setFatal] = React.useState(''), [done, setDone] = React.useState(null), [busy, setBusy] = React.useState(false);
  const input = React.useRef(null);
  const pv = React.useMemo(() => (file && file.parsed.ok ? AI.previewGrants(org, nodes, file.parsed.rows, mode) : null), [file, org, nodes, mode]);

  const choose = async (f) => {
    if (!f) return;
    setDone(null); setTyped('');
    if (f.size > AI.MAX_BYTES) { setFile(null); setFatal(t('ws.grant.e_size')); return; }
    const parsed = AI.parseGrants(await f.text());
    if (!parsed.ok) { setFile(null); setFatal(t('ws.grant.e_' + parsed.code, { found: parsed.found.join(', '), max: AI.MAX_ROWS })); return; }
    setFatal(''); setFile({ name: f.name, parsed });
  };
  const errs = pv ? pv.counts.error : 0, changes = pv ? pv.grants.length + pv.removed.length : 0;
  const lacksConfirm = mode === 'all' && typed !== CONFIRM;
  const can = isAdm && !!pv && changes > 0 && (skip || !errs) && !lacksConfirm && !busy;
  const apply = () => {
    if (!can) return;
    setBusy(true);
    const r = AI.applyGrants((api.ext('F74') || {}).org || org, pv, actorId);
    if (!r.ok) { setFatal(r.error); setBusy(false); return; }
    if (store(r.org, t('ws.grant.l_apply'))) setDone({ applied: pv.grants.length, removed: pv.removed.length, unchanged: pv.counts.unchanged, skipped: errs });
    setFile(null); setTyped(''); setBusy(false);
  };
  const skippedCsv = () => {
    const bad = pv.rows.filter(r => r.result === 'error');
    download(api, 'access_rights_skipped.csv', AI.COLUMNS.join(',') + ',error\r\n' + bad.map(r => [r.user, r.node, r.group, r.level, t('ws.grant.r_' + r.reason, { node: r.node, group: r.group, user: r.user })].map(c => (/[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n') + '\r\n', 'text/csv');
  };
  const why = (r) => t('ws.grant.r_' + r.reason, { user: r.user, node: r.node, group: r.group, level: r.level });

  return (
    <Sec title={t('ws.grant.h')} testid="f74-grant" right={<Btn onClick={onClose} testid="f74-grant-close" aria-label={t('ws.grant.close')} title={t('ws.grant.close')}>{t('ws.grant.close')}</Btn>}>
      <Row>
        <input type="text" readOnly value={file ? file.name : ''} placeholder={t('ws.grant.none')} aria-label={t('ws.grant.file')} data-testid="f74-grant-name" style={{ minWidth: 240 }} />
        <input ref={input} type="file" accept=".csv,text/csv" hidden data-testid="f74-grant-file" onChange={e => { choose(e.target.files && e.target.files[0]); e.target.value = ''; }} />
        <Btn onClick={() => input.current && input.current.click()} testid="f74-grant-choose" title={t('ws.grant.choose_tip')}>{t('ws.grant.choose')}</Btn>
        <Btn kind="link" onClick={() => download(api, 'access_rights_template.csv', AI.TEMPLATE, 'text/csv')} testid="f74-grant-template" title={t('ws.grant.template_tip')}>{t('ws.grant.template')}</Btn>
      </Row>
      <div className="c11-note">{t('ws.grant.cols')}</div>
      {fatal ? <div className="dist-res bad" role="alert" data-testid="f74-grant-fatal">{fatal}</div> : null}
      {done ? (
        <div className="dist-res" role="status" data-testid="f74-grant-done">{t('ws.grant.done', done)} <Btn onClick={() => api.app.undo && api.app.undo()} testid="f74-grant-undo" title={t('ws.grant.undo_tip')}>{t('ws.grant.undo')}</Btn></div>) : null}
      {!file && !fatal && !done ? <div className="c11-note" data-testid="f74-grant-empty">{t('ws.grant.empty')}</div> : null}
      {pv ? (
        <>
          <fieldset className="dist-drop" data-testid="f74-grant-modes" style={{ margin: '8px 0' }}>
            <legend>{t('ws.grant.when')}</legend>
            <Row>{AI.MODES.map(m => (
              <label key={m} className="c11-check"><input type="radio" name="grant-mode" checked={mode === m} onChange={() => { setMode(m); setTyped(''); }} data-testid={'f74-grant-mode-' + m} /><span>{t('ws.grant.m_' + m)}</span></label>))}</Row>
            {mode === 'all' ? (
              <Row><span className="c11-note">{t('ws.grant.confirm', { word: CONFIRM, n: org.grants.length })}</span>
                <input type="text" value={typed} onChange={e => setTyped(e.target.value)} aria-label={t('ws.grant.confirm_l')} autoComplete="off" data-testid="f74-grant-confirm" style={{ width: 110 }} /></Row>) : null}
          </fieldset>
          <Row>
            <Chip kind="good" testid="f74-grant-n-add">{t('ws.grant.n_add', { n: pv.counts.add + pv.counts.change })}</Chip>
            <Chip kind="na" testid="f74-grant-n-same">{t('ws.grant.n_same', { n: pv.counts.unchanged })}</Chip>
            {errs ? <Chip kind="bad" testid="f74-grant-n-err">{t('ws.grant.n_err', { n: errs })}</Chip> : null}
            {pv.removed.length ? <Chip kind="warn" testid="f74-grant-n-drop">{t('ws.grant.n_drop', { n: pv.removed.length })}</Chip> : null}
            <span className="c11-grow" />
            <Check checked={skip} onChange={setSkip} label={t('ws.grant.skip')} testid="f74-grant-skip" />
          </Row>
          <div style={{ maxHeight: 260, overflow: 'auto' }}>
            <table className="c11-tbl" data-testid="f74-grant-rows"><thead><tr><th>#</th><th>{t('ws.grant.c_user')}</th><th>{t('ws.grant.c_node')}</th><th>{t('ws.grant.c_group')}</th><th>{t('ws.grant.c_level')}</th><th>{t('ws.grant.c_result')}</th></tr></thead>
              <tbody>{pv.rows.slice(0, SHOWN).map(r => (
                <tr key={r.n} data-testid={'f74-grant-row-' + r.n} data-result={r.result}>
                  <td className="c11-mono">{r.n}</td><td>{r.user}</td><td>{r.node}</td><td className="c11-mono">{r.group}</td><td className="c11-mono">{r.level}</td>
                  <td><Chip kind={KIND[r.result]}>{r.result === 'error' ? '✕ ' + why(r) : t('ws.grant.s_' + r.result)}</Chip></td></tr>))}</tbody></table>
          </div>
          {pv.rows.length > SHOWN ? <div className="c11-note" data-testid="f74-grant-more">{t('ws.grant.more', { shown: SHOWN, n: pv.rows.length })}</div> : null}
          <Row>
            <span className="c11-note">{t('ws.grant.note')}</span><span className="c11-grow" />
            {errs ? <Btn onClick={skippedCsv} testid="f74-grant-skipped" title={t('ws.grant.skipped_tip')}>{t('ws.grant.skipped')}</Btn> : null}
            <Btn onClick={() => { setFile(null); setTyped(''); }} testid="f74-grant-cancel">{t('ws.grant.cancel')}</Btn>
            <Btn kind="primary" onClick={apply} disabled={!can} testid="f74-grant-apply" title={!isAdm ? t('ws.grant.admin_only') : !changes ? t('ws.grant.nothing') : !skip && errs ? t('ws.grant.fix_first') : lacksConfirm ? t('ws.grant.confirm_first') : t('ws.grant.apply_tip')}><G n="check" s={12} /> {t('ws.grant.apply', { n: pv.grants.length })}</Btn>
          </Row>
        </>) : null}
    </Sec>
  );
}
