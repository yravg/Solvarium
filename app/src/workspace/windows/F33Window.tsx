// F33 Spider discrepancy and gap register: the 20 gaps of the Spider PRD with SchedMate's own status / owner / closing story (editable, kept in project.ext.F33),
// the book-versus-Spider-versus-asserted table with the numbers recomputed here, the G-18 evidence runs, what the engine parity settled and left open,
// and the dated release-review log. Markdown export and "copy as test comment".
import React, { useState, useMemo } from 'react';
import { pressable } from '../logic/gridA11y.ts';
import { STATUS, mergeGaps, mergeEvidence, EVIDENCE_STATUS, DISCREPANCIES, PARITY, setGap, setEvidence, addLog, counts, basisCounts, verifyDiscrepancies, testComment, gapsMarkdown } from '../logic/gaps.js';
import { Chip, Btn, Sec, STATUS_KIND, today, copyText, winTip, onCtx, tipProps } from './c10kit.tsx';

interface GapItem {
  id: string;
  gap: string;
  note?: string;
  impact: string;
  plan: string;
  status: string;
  owner: string;
  story: string;
  reviewed?: string;
}

interface DiscrepancyItem {
  id: string;
  item: string;
  story?: string;
  book: string;
  spider: string;
  asserted: string;
  basis: string;
  note: string;
}

interface EvidenceItem {
  id: string;
  semantics: string;
  tag: string;
  fixture: string;
  build: string;
  tolerance: string;
  status: string;
}

interface ParityItem {
  id: string;
  state: string;
  text: string;
  evidence: string;
}

interface LogEntry {
  by?: string;
  title: string;
  date: string;
  text: string;
}

interface F33Ext {
  log?: LogEntry[];
  [k: string]: unknown;
}

export interface F33Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  ext: (id: string) => F33Ext | null;
  setExt: (id: string, val: F33Ext, label: string) => void;
  app: {
    downloadText?: (name: string, text: string, mime: string) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F33WindowProps {
  api: F33Api;
}

const BASES = ['all', 'asserted', 'informational', 'excluded'] as const;
const BASIS_KIND: Record<string, string> = { asserted: 'good', informational: 'warn', excluded: 'na' };

export default function F33Window({ api }: F33WindowProps) {
  const t = api.t;
  const [ext, setExtState] = useState<F33Ext>(() => api.ext('F33') || {});
  const [basis, setBasis] = useState<string>('all');
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState<{ title: string; text: string }>({ title: '', text: '' });
  const [copied, setCopied] = useState<boolean>(false);
  const can = api.role() !== 'viewer';
  const save = (next: F33Ext, label: string) => { setExtState(next); api.setExt('F33', next, label); };
  const gaps = mergeGaps(ext) as GapItem[], evidence = mergeEvidence(ext) as EvidenceItem[], log = ext.log || [];
  const c = counts(gaps) as Record<string, number>, bc = basisCounts() as Record<string, number>;
  const checks = useMemo<Record<string, { id: string; ok: boolean; detail: string }>>(() => Object.fromEntries((verifyDiscrepancies() as { id: string; ok: boolean; detail: string }[]).map(x => [x.id, x])), []);
  const discrepancies = DISCREPANCIES as DiscrepancyItem[];
  const rows = discrepancies.filter(d => basis === 'all' || d.basis === basis);
  const by = api.role();
  const edit = (id: string, patch: Record<string, string>) => save(setGap(ext, id, patch, today(), by), 'Gap register: ' + id);
  const stLabel = (s: string) => t('ws.f33.st_' + s);
  const statusList = STATUS as string[];
  const statusKind = STATUS_KIND as Record<string, string>;

  const comment = () => {
    const src = pick ? discrepancies.filter(d => d.id === pick) : rows;
    copyText(src.map(testComment).join('\n\n')).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };
  const exportMd = () => api.app.downloadText && api.app.downloadText('spider-gap-register.md', gapsMarkdown({ gaps, evidence, log: log as never }), 'text/markdown');
  const addEntry = () => {
    if (!note.title.trim()) return;
    save(addLog(ext, { date: today(), title: note.title.trim(), text: note.text.trim(), by }), 'Gap register: review entry');
    setNote({ title: '', text: '' });
  };

  return (
    <div className="c4" data-testid="f33" {...winTip('F33')} onContextMenu={onCtx(api as never)}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.f33.title')}</span>
        <span className="c4-sub">{t('ws.f33.sub', { g: gaps.length, d: discrepancies.length })}</span>
        <span className="c4-grow" />
        <Btn onClick={exportMd} tip="ws.f33.tip_md" testid="f33-md">{t('ws.f33.md')}</Btn>
        <Btn onClick={comment} tip="ws.f33.tip_comment" testid="f33-comment">{copied ? t('ws.f33.copied') : t('ws.f33.comment')}</Btn>
      </div>
      <div className="c4-body">
      <div className="c10-note" data-testid="f33-rule">{t('ws.f33.rule')}</div>

      <Sec title={t('ws.f33.gaps')} right={<span className="c4-muted">{t('ws.f33.gaps_sub')}</span>} testid="f33-gaps">
        <div className="c10-filters" style={{ marginBottom: 6 }} data-testid="f33-counts">
          {statusList.map(s => <Chip key={s} kind={statusKind[s]} testid={'f33-n-' + s}>{stLabel(s)} {c[s]}</Chip>)}
        </div>
        <div className="c10-tbl-wrap">
          <table className="c4-tbl">
            <thead><tr><th>#</th><th>{t('ws.f33.col_gap')}</th><th>{t('ws.f33.col_impact')}</th><th>{t('ws.f33.col_plan')}</th><th>{t('ws.f33.col_status')}</th><th>{t('ws.f33.col_owner')}</th><th>{t('ws.f33.col_story')}</th><th>{t('ws.f33.col_reviewed')}</th></tr></thead>
            <tbody>
              {gaps.map(g => (
                <tr key={g.id} data-testid={'f33-gap-' + g.id}>
                  <td className="c4-mono" style={{ whiteSpace: 'nowrap' }}>{g.id}</td>
                  <td>{g.gap}{g.note ? <div className="c4-muted" style={{ fontSize: 11 }}>{g.note}</div> : null}</td>
                  <td>{g.impact}</td><td>{g.plan}</td>
                  <td>
                    <select className="c10-input" value={g.status} disabled={!can} aria-label={t('ws.f33.col_status')} onChange={(e) => edit(g.id, { status: e.target.value })} data-testid={'f33-status-' + g.id}>
                      {statusList.map(s => <option key={s} value={s}>{stLabel(s)}</option>)}
                    </select>
                  </td>
                  <td><input className="c10-input" style={{ minWidth: 110, width: 125 }} defaultValue={g.owner} key={g.id + g.owner} disabled={!can} aria-label={t('ws.f33.col_owner')} onBlur={(e) => edit(g.id, { owner: e.target.value.trim() })} data-testid={'f33-owner-' + g.id} /></td>
                  <td><input className="c10-input" style={{ minWidth: 110, width: 125 }} defaultValue={g.story} key={g.id + g.story} disabled={!can} aria-label={t('ws.f33.col_story')} onBlur={(e) => edit(g.id, { story: e.target.value.trim() })} data-testid={'f33-story-' + g.id} /></td>
                  <td className="c4-mono" style={{ whiteSpace: 'nowrap' }} data-testid={'f33-rev-' + g.id}>{g.reviewed || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!can && <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f33.read_only')}</div>}
      </Sec>

      <Sec title={t('ws.f33.disc')} right={<span className="c4-muted">{t('ws.f33.disc_sub')}</span>} testid="f33-disc">
        <div className="c10-filters" style={{ marginBottom: 6 }} {...tipProps('ws.f33.tip_basis')}>
          {BASES.map(b => <button key={b} type="button" className="c10-pill" aria-pressed={basis === b} onClick={() => setBasis(b)} data-testid={'f33-basis-' + b}>{t('ws.f33.b_' + b)} {bc[b]}</button>)}
        </div>
        <div className="c10-tbl-wrap">
          <table className="c4-tbl">
            <thead><tr><th>{t('ws.f33.col_item')}</th><th>{t('ws.f33.col_book')}</th><th>{t('ws.f33.col_spider')}</th><th>{t('ws.f33.col_asserted')}</th><th>{t('ws.f33.col_basis')}</th><th>{t('ws.f33.col_note')}</th></tr></thead>
            <tbody>
              {rows.map(d => (
                <tr key={d.id} className="clk" aria-selected={pick === d.id} {...pressable(() => setPick(pick === d.id ? null : d.id))} data-testid={'f33-d-' + d.id}>
                  <td><b>{d.item}</b><div className="c4-muted c4-mono" style={{ fontSize: 10.5 }}>{d.id}{d.story ? ' · ' + d.story : ''}</div></td>
                  <td>{d.book}</td><td>{d.spider}</td><td>{d.asserted}</td>
                  <td><Chip kind={BASIS_KIND[d.basis]}>{t('ws.f33.b_' + d.basis)}</Chip></td>
                  <td>{d.note}{checks[d.id] ? <div className={checks[d.id].ok ? 'c10-ok' : 'c10-no'} style={{ fontSize: 11 }} data-testid={'f33-chk-' + d.id}>{checks[d.id].ok ? t('ws.f33.checked') : t('ws.f33.mismatch')}: {checks[d.id].detail}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="c4-muted" style={{ marginTop: 6, fontSize: 11.5 }}>{pick ? t('ws.f33.pick', { id: pick }) : t('ws.f33.pick_none')}</div>
      </Sec>

      <div className="c10-two">
        <Sec title={t('ws.f33.ev')} right={<span className="c4-muted">{t('ws.f33.ev_sub')}</span>} testid="f33-ev">
          <table className="c4-tbl">
            <thead><tr><th>{t('ws.f33.ev_sem')}</th><th>{t('ws.f33.ev_tag')}</th><th>{t('ws.f33.ev_fx')}</th><th>{t('ws.f33.ev_build')}</th><th>{t('ws.f33.ev_tol')}</th><th>{t('ws.f33.col_status')}</th></tr></thead>
            <tbody>
              {evidence.map(e => (
                <tr key={e.id}>
                  <td>{e.semantics}</td><td>{e.tag}</td><td className="c4-mono">{e.fixture}</td><td className="c4-mono" data-testid={'f33-evb-' + e.id}>{e.build}</td><td>{e.tolerance}</td>
                  <td><select className="c10-input" value={e.status} disabled={!can} aria-label={e.id} onChange={(ev) => save(setEvidence(ext, e.id, ev.target.value, today(), by), 'Gap register: ' + e.id)} data-testid={'f33-ev-' + e.id}>
                    {(EVIDENCE_STATUS as string[]).map(s => <option key={s} value={s}>{s}</option>)}</select></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c4-muted" style={{ marginTop: 6, fontSize: 11.5 }}>{t('ws.f33.ev_note')}</div>
        </Sec>

        <Sec title={t('ws.f33.parity')} right={<span className="c4-muted">{t('ws.f33.parity_sub')}</span>} testid="f33-parity">
          {(PARITY as ParityItem[]).map(p => (
            <div key={p.id} className="c10-step" data-testid={'f33-p-' + p.id}>
              <i>{p.id.slice(2)}</i>
              <div><Chip kind={p.state === 'settled' ? 'good' : 'warn'}>{t('ws.f33.p_' + p.state)}</Chip> {p.text}<div className="c4-muted c4-mono" style={{ fontSize: 10.5 }}>{p.evidence}</div></div>
            </div>
          ))}
        </Sec>
      </div>

      <Sec title={t('ws.f33.log')} right={<span className="c4-muted">{t('ws.f33.log_sub')}</span>} testid="f33-log">
        {can && (
          <div className="c10-filters" style={{ marginBottom: 8 }}>
            <input className="c10-input" value={note.title} onChange={(e) => setNote(n => ({ ...n, title: e.target.value }))} placeholder={t('ws.f33.log_title')} aria-label={t('ws.f33.log_title')} data-testid="f33-log-title" />
            <input className="c10-input" style={{ flex: 1 }} value={note.text} onChange={(e) => setNote(n => ({ ...n, text: e.target.value }))} placeholder={t('ws.f33.log_text')} aria-label={t('ws.f33.log_text')} data-testid="f33-log-text" />
            <Btn kind="primary" onClick={addEntry} disabled={!note.title.trim()} tip="ws.f33.tip_log_add" testid="f33-log-add">{t('ws.f33.log_add')}</Btn>
          </div>
        )}
        {log.length ? log.map((l, i) => (
          <div key={i} className="c10-step" data-testid="f33-log-row">
            <i>{(l.by || '?').slice(0, 2).toUpperCase()}</i>
            <div><b>{l.title}</b> <span className="c4-muted c4-mono">{l.date}</span><div>{l.text}</div></div>
          </div>
        )) : <div className="c4-muted" data-testid="f33-log-empty">{t('ws.f33.log_none')}</div>}
      </Sec>
      </div>
    </div>
  );
}
