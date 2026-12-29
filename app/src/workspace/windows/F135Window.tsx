// F135 New book (XLG-159; board 60): a new project in three steps (project, vessels, files). The R0 file names per vessel follow the
// naming rule (stdMomPob newBook); a name already in the folder is never overwritten. Names only: the workbook templates are not written.
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { useAppRev } from './c08kit.tsx';
import { ROOT, muted, Table, Btn, Err, Note } from './fieldkit.tsx';
import { StdTabs as RawStdTabs } from './F134Window.jsx';
import { newBook } from '../../analysis/xlg/stdMomPob.ts';
import { NEW_BOOK } from '../../analysis/xlg/stdDemo.ts';
import { useHostView } from '../logic/hostView.js';

const StdTabs = RawStdTabs as (props: { t: (k: string, p?: Record<string, unknown>) => string; tabs: readonly string[]; tab: string; setTab: (v: string) => void; id: string }) => ReactElement | null;

const TABS = ['project', 'vessels', 'book'] as const;
const PROFILES = ['DSV air', 'DSV sat', 'HLV', 'PLV'];

interface VesselDraft {
  name: string;
  profile: string | null;
}

interface NewBookDraft {
  prj: string;
  name: string;
  tz: string;
  cutoff: string;
  first: string;
  vessels: VesselDraft[];
}

interface NewBookResult {
  ok?: boolean;
  reason?: string;
  files: Record<string, unknown>[];
  skipped: string[];
  lanes: string[];
  refused: string[];
}

const BLANK: NewBookDraft = { prj: '', name: '', tz: '+07:00', cutoff: '06:00', first: '', vessels: [] };
const box: CSSProperties = { display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto', minHeight: 0 };

export interface F135WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    ext: (id: string) => { project?: Partial<NewBookDraft> } | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    app?: unknown;
  };
  props?: Record<string, unknown>;
}

export default function F135Window({ api, props }: F135WindowProps) {
  const t = api.t;
  useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'project') as [string, (v: string) => void];
  const [p, setP] = useState<NewBookDraft>(() => ({ ...BLANK, ...((api.ext('F135') || {}).project || {}) }));
  const [existing, setExisting] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const book = newBook(p, existing.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) as NewBookResult;
  const set = (k: 'prj' | 'name' | 'tz' | 'cutoff' | 'first') => (e: ChangeEvent<HTMLInputElement>) => setP({ ...p, [k]: e.target.value });
  const setV = (i: number, k: keyof VesselDraft, val: string | null) => setP({ ...p, vessels: p.vessels.map((v, j) => (j === i ? { ...v, [k]: val } : v)) });
  const save = () => {
    setMsg('');
    if (!book.ok && book.reason) { setErr(book.reason); return; }
    const r = api.setExt('F135', { project: p }, t('ws.xlgstd.save_label', { prj: p.prj }));
    if (r && r.ok === false) { setErr(r.error || ''); return; }
    setErr('');
    setMsg(t('ws.xlgstd.saved'));
  };
  const field = (k: 'prj' | 'name' | 'tz' | 'cutoff' | 'first', label: string, tip: string, w: number) => (
    <label style={{ fontSize: 11 }} title={tip}>{label}{' '}
      <input value={p[k]} onChange={set(k)} placeholder={k === 'first' ? '2027-03-01' : undefined} data-testid={'f135-' + k} style={{ width: w }} />
    </label>
  );
  return (
    <div className="c4" data-testid="f135" data-help="F135" style={ROOT}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <StdTabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f135" />
        <Btn onClick={() => { setP({ ...BLANK, ...(NEW_BOOK as Partial<NewBookDraft>) }); setErr(''); setMsg(''); }} data-testid="f135-sample" title={t('ws.xlgstd.sample_book_tip')}>{t('ws.xlgstd.sample_book')}</Btn>
        <Btn kind="primary" onClick={save} data-testid="f135-save" title={t('ws.xlgstd.save_tip')}>{t('ws.xlgstd.save')}</Btn>
      </div>
      <div style={box}>
        <Err msg={err} testid="f135-error" /><Note msg={msg} testid="f135-msg" />
        {tab === 'project' ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} data-testid="f135-project">
            {field('prj', t('ws.xlgstd.prj'), t('ws.xlgstd.prj_tip'), 70)}
            {field('name', t('ws.xlgstd.pname'), t('ws.xlgstd.pname'), 200)}
            {field('tz', t('ws.xlgstd.tz'), t('ws.xlgstd.tz_tip'), 70)}
            {field('cutoff', t('ws.xlgstd.cutoff'), t('ws.xlgstd.cutoff_tip'), 60)}
            {field('first', t('ws.xlgstd.first'), t('ws.xlgstd.first'), 100)}
          </div>
        ) : null}
        {tab === 'vessels' ? (
          <div style={{ display: 'grid', gap: 4 }} data-testid="f135-vessels">
            {p.vessels.map((v, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }} data-testid="f135-vessel">
                <input aria-label={t('ws.xlgstd.vessel')} value={v.name} onChange={(e) => setV(i, 'name', e.target.value)} data-testid={'f135-vname-' + i} style={{ width: 160 }} />
                <select aria-label={t('ws.xlgstd.profile')} value={v.profile || ''} onChange={(e) => setV(i, 'profile', e.target.value || null)} data-testid={'f135-vprofile-' + i}>
                  <option value="">{t('ws.xlgstd.lane_only')}</option>
                  {PROFILES.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <Btn onClick={() => setP({ ...p, vessels: p.vessels.filter((_, j) => j !== i) })} title={t('ws.xlgstd.remove_tip')} aria-label={t('ws.xlgstd.remove_tip')}>×</Btn>
              </div>
            ))}
            <span><Btn onClick={() => setP({ ...p, vessels: [...p.vessels, { name: '', profile: null }] })} data-testid="f135-add" title={t('ws.xlgstd.add_vessel_tip')}>{t('ws.xlgstd.add_vessel')}</Btn></span>
          </div>
        ) : null}
        {tab === 'book' ? (
          <div style={box} data-testid="f135-book">
            <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="f135-existing">{t('ws.xlgstd.existing')}</label>
            <textarea id="f135-existing" rows={3} value={existing} onChange={(e) => setExisting(e.target.value)} data-testid="f135-existing" style={{ fontFamily: 'monospace', fontSize: 11 }} />
            {book.reason ? <Err testid="f135-invalid" msg={book.reason} /> : (
              <>
                <Note testid="f135-summary" msg={t('ws.xlgstd.book_ok', { n: book.files.length, skipped: book.skipped.length, lanes: book.lanes.join(', ') || '-' })} />
                {book.refused.length ? <Err testid="f135-refused" msg={t('ws.xlgstd.book_refused', { list: book.refused.join(', ') })} /> : null}
                <Table testid="f135-files" empty="" cols={[['vessel', t('ws.xlgstd.vessel')], ['profile', t('ws.xlgstd.profile')], ['doc', t('ws.xlgstd.doc')], ['name', t('ws.xlgstd.name')]]} rows={book.files} />
              </>
            )}
            <span style={muted}>{t('ws.xlgstd.names_note')}</span>
            <div style={{ fontWeight: 600, fontSize: 12 }}>{t('ws.xlgstd.questions')}</div>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 11 }} data-testid="f135-questions">
              {Array.from({ length: 10 }, (_, i) => <li key={i}>{t('ws.xlgstd.q' + (i + 1))}</li>)}
            </ol>
          </div>
        ) : null}
      </div>
    </div>
  );
}
