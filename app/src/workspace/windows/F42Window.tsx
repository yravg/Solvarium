// F42 Guided tutorials, workflow gallery and persona entry points: the 8-stage first-project tutorial (stepper, Skip, Replay, final asserted values), the walkthrough gallery,
// the House A s1 walk (synthetic stand-in), the FinMat import report and the six personas that choose the default tab and panels.
import React, { useState, useMemo } from 'react';
import type { ReactNode, ChangeEvent } from 'react';
import { tr } from '../../i18n/index.js';
import { STAGES, blankTutorial, advance, skipTutorial, replayTutorial, tutorialFinished, tutorialResult, assertTutorial, fmtDate, fmtMoney, WORKFLOWS, filterWorkflows, casaWalk, cents, CF_PEAKS, MP_PARTS, finMatCheck, PERSONAS, personaById, roleFor } from '../logic/tutorials.ts';
import { SAMPLES, NEW_SAMPLES, fileRange } from '../logic/sampleSets.ts';
import { download } from './c07kit.tsx';
import { Chip, Btn, Sec, Kpi, Tabs, readFile, winTip, onCtx, tipProps } from './c10kit.tsx';

interface TutorialState {
  step: number;
  done: number[];
  skipped: boolean;
}

interface StageDef {
  id: string;
  tab: string;
  win?: string;
  props?: Record<string, unknown>;
}

interface WorkflowStep {
  key: string;
  hot?: string;
  win?: string;
  tab?: string;
  props?: Record<string, unknown>;
}

interface WorkflowDef {
  id: string;
  prd: string;
  fixture?: boolean;
  sample?: string;
  partial?: string;
  steps: WorkflowStep[];
  expected: string[];
}

interface SampleFile {
  name: string;
  text?: string;
  bytes?: Uint8Array;
  mime?: string;
}

interface SampleDef {
  names: string[];
  files: (onFile: (name: string) => void) => SampleFile[];
}

interface TutorialRes {
  duration: number;
  elapsed: number;
  finish: string;
  start: string;
  total: number;
  timeCost: number;
  idleCost: number;
  critical: Array<{ id: string; name: string; es: number; ef: number }>;
}

interface AssertRow {
  k: string;
  expected: string;
  actual: string;
  ok: boolean;
}

interface MpCheckResult {
  rows: Array<{ k: string; ok: boolean; actual: unknown; expected: unknown }>;
  ok: boolean;
  bad?: boolean;
  standIn?: boolean;
}

interface PersonaDef {
  id: string;
  init: string;
  tab: string;
  role?: string;
  panels: string[];
}

interface F42Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  prefs: (id: string) => { get: <T>(k: string, fallback: T) => T; set: (k: string, val: unknown) => void };
  project: () => unknown;
  engine: () => unknown;
  role: () => string;
  open: (win: string, props?: Record<string, unknown>) => void;
  goTab: (tab: string) => void;
  app: { setState?: (patch: Record<string, unknown>) => void; [k: string]: unknown };
}

const SAMPLE_NOTE: Record<string, 'info' | 'warn'> = { ctl: 'info', sdpm: 'info', finmat: 'warn' };   // sample keys with a card note (what the download holds; for the stand-in, why its counts differ from the vendor file)
const SCR: Record<string, string> = { projects: 'Projects', data: 'Data', gantt: 'Gantt', sim: 'Levelling', timecost: 'Time–Cost', risk: 'Risk', reports: 'Reports', dash: 'Dashboard', assurance: 'Assurance' };

export default function F42Window({ api }: { api: F42Api }) {
  const t = api.t, prefs = api.prefs('F42');
  const [tab, setTab] = useState('tutorial');
  const [tut, setTutState] = useState<TutorialState>(() => ({ ...blankTutorial(), ...prefs.get<Partial<TutorialState>>('tut', {}) }));
  const [persona, setPersona] = useState<string>(() => prefs.get('persona', 'pm'));
  const [open, setOpen] = useState<string | null>(null);
  const [mp, setMp] = useState<MpCheckResult | null>(null);
  const [q, setQ] = useState('');
  const [dl, setDl] = useState<{ id: string; n?: number; err?: string } | null>(null);   // gallery filter; dl = { id, n } while a sample builds, { id, err: file name } after a failure
  const setTut = (s: TutorialState) => { setTutState(s); prefs.set('tut', s); };
  const proj = api.project(), E = api.engine();
  const res = useMemo<TutorialRes | null>(() => (E && proj ? tutorialResult(E, proj) : null), [E, proj]);
  const walk = useMemo(() => casaWalk(), []);
  const go = (x: { win?: string; props?: Record<string, unknown>; tab?: string }) => { if (x.win) api.open(x.win, x.props); else if (x.tab) api.goTab(x.tab); };
  const stages = STAGES as StageDef[];
  const stage = stages[tut.step], last = tut.step === stages.length - 1;

  const applyPersona = (id: string) => {
    const p = personaById(id) as PersonaDef | null; if (!p) return;
    setPersona(id); prefs.set('persona', id);
    const role = roleFor(p, api.role());
    if (role !== api.role() && api.app.setState) api.app.setState({ role });
    api.goTab(p.tab);
  };
  const loadMp = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    const txt = await readFile(f);
    try { setMp(txt ? finMatCheck(JSON.parse(txt)) : null); } catch { setMp({ rows: [], ok: false, bad: true }); }
  };

  const Tutorial = () => (
    <div className="c10-split" data-testid="f42-tutorial">
      <div className="c10-side" data-testid="f42-stages">
        {stages.map((s, i) => (
          <button key={s.id} type="button" aria-current={i === tut.step} onClick={() => setTut({ ...tut, step: i })} data-testid={'f42-stage-' + s.id} data-done={tut.done.includes(i) ? '1' : '0'}>
            {tut.done.includes(i) ? '✓ ' : (i + 1) + '. '}{t('ws.f42.st_' + s.id)}<div className="c4-muted" style={{ fontSize: 11 }}>{SCR[s.tab]}</div>
          </button>))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        <Sec title={t('ws.f42.step_of', { n: tut.step + 1, m: stages.length })} right={<span className="c4-muted">{tut.skipped ? t('ws.f42.skipped') : t('ws.f42.riverside')}</span>} testid="f42-step">
          <h3 style={{ margin: '0 0 4px' }}>{last ? t('ws.f42.result_title') : t('ws.f42.st_' + stage.id)}</h3>
          <p style={{ margin: 0, fontSize: 12.5 }}>{t('ws.f42.sd_' + stage.id)}</p>
          <div className="c10-filters" style={{ marginTop: 8 }}>
            <Btn kind="primary" onClick={() => go(stage)} tip="ws.f42.tip_go" testid="f42-go">{t('ws.f42.go', { screen: SCR[stage.tab] })}</Btn>
            <span className="c4-muted">{t('ws.f42.any_skip')}</span>
          </div>
        </Sec>
        {last && res && (
          <Sec title={t('ws.f42.values')} right={<span className="c4-muted">TUT1</span>} testid="f42-result">
            <div className="c4-kpis">
              <Kpi label={t('ws.f42.k_duration')} value={res.duration + ' wd'} sub={t('ws.f42.k_elapsed', { n: res.elapsed })} testid="f42-k-duration" />
              <Kpi label={t('ws.f42.k_finish')} value={fmtDate(res.finish)} sub={t('ws.f42.k_start', { d: fmtDate(res.start) })} testid="f42-k-finish" />
              <Kpi label={t('ws.f42.k_cost')} value={fmtMoney(res.total, '£')} sub={t('ws.f42.k_cost_sub', { a: fmtMoney(res.timeCost, '£'), b: fmtMoney(res.idleCost, '£') })} testid="f42-k-cost" />
            </div>
            <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f42.critical', { n: res.critical.length })}</h5>
            <div data-testid="f42-critical" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {res.critical.map(a => (
                <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '44px 170px 1fr', alignItems: 'center', fontSize: 11.5 }}>
                  <span className="c4-mono">{a.id}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span>
                  <span style={{ position: 'relative', height: 8, background: 'var(--card)', borderRadius: 3 }}><i style={{ position: 'absolute', left: (a.es / res.elapsed * 100) + '%', width: Math.max(1, (a.ef - a.es) / res.elapsed * 100) + '%', top: 0, bottom: 0, background: 'var(--bad)', borderRadius: 3 }} /></span>
                </div>))}
            </div>
            <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f42.asserted')}</h5>
            <table className="c4-tbl" data-testid="f42-asserted"><thead><tr><th>{t('ws.f42.col_value')}</th><th>{t('ws.f42.col_expected')}</th><th>{t('ws.f42.col_actual')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{(assertTutorial(res) as AssertRow[]).map(r => <tr key={r.k} data-testid={'f42-as-' + r.k} data-ok={r.ok ? '1' : '0'}><td>{t('ws.f42.as_' + r.k)}</td><td>{r.expected}</td><td>{r.actual}</td><td>{r.ok ? <Chip kind="good">✓</Chip> : <Chip kind="bad">✕</Chip>}</td></tr>)}</tbody></table>
            <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f42.asserted_note')}</div>
          </Sec>)}
        <div className="c10-filters">
          <Btn onClick={() => setTut(advance(tut, -1))} disabled={tut.step === 0} tip="ws.f42.tip_back" testid="f42-back">{t('ws.f42.back')}</Btn>
          <Btn kind="primary" onClick={() => setTut(advance(tut, 1))} tip="ws.f42.tip_next" testid="f42-next">{last ? t('ws.f42.finish') : t('ws.f42.next')}</Btn>
          <Btn onClick={() => setTut(skipTutorial(tut))} tip="ws.f42.tip_skip" testid="f42-skip">{t('ws.f42.skip')}</Btn>
          <Btn onClick={() => setTut(replayTutorial())} tip="ws.f42.tip_replay" testid="f42-replay">↺ {t('ws.f42.replay')}</Btn>
          {tutorialFinished(tut) && <Chip kind="good" testid="f42-finished">{t('ws.f42.finished')}</Chip>}
        </div>
      </div>
    </div>
  );

  const samplesMap = SAMPLES as Record<string, SampleDef>;
  const fileLabel = (k: string) => fileRange(samplesMap[k].names);   // known before anything is built
  // build and download every file of a workflow's sample; the file being built when a build throws is named in the card (nothing is downloaded then: files() runs before the first download)
  const getSample = (w: WorkflowDef) => {
    if (!w.sample) return;
    const S = samplesMap[w.sample];
    setDl({ id: w.id, n: S.names.length });
    setTimeout(() => {
      let file = S.names[0];
      try { S.files(n => { file = n; }).forEach(f => download(api, f.name, (f.text != null ? f.text : f.bytes || new Uint8Array()) as BlobPart, f.mime)); setDl(null); } catch { setDl({ id: w.id, err: file }); }
    }, 0);
  };
  const Gallery = () => {
    const title = (w: WorkflowDef) => t('ws.f42.wf_' + w.id), shown: WorkflowDef[] = filterWorkflows(WORKFLOWS, q, title);
    return (
      <Sec title={t('ws.f42.gallery')} right={<span className="c4-muted">{t('ws.f42.gallery_sub')}</span>} testid="f42-gallery">
        <div className="c10-info" role="note" data-testid="f42-sample-hint"><Chip kind="info">i {t('ws.f42.sample_syn')}</Chip> {t('ws.f42.sample_hint')}</div>
        <div className="c10-filters" style={{ marginBottom: 10 }}>
          <input type="search" style={{ width: 230 }} value={q} onChange={e => setQ(e.target.value)} placeholder={t('ws.f42.filter_ph')} aria-label={t('ws.f42.filter_ph')} data-testid="f42-filter" />
          <Chip kind="na" testid="f42-count">{q.trim() ? t('ws.f42.filter_n', { n: shown.length, m: WORKFLOWS.length }) : t('ws.f42.filter_all', { n: WORKFLOWS.length })}</Chip>
        </div>
        {!shown.length && <div className="c10-info" role="status" data-testid="f42-empty"><Chip kind="na">– {t('ws.f42.empty')}</Chip> {t('ws.f42.filter_empty', { q: q.trim(), n: WORKFLOWS.length })} <Btn onClick={() => setQ('')} tip="ws.f42.tip_filter_clear" testid="f42-filter-clear">{t('ws.f42.filter_clear')}</Btn></div>}
        <div className="c10-two">{shown.map(w => {
          const mine = dl && dl.id === w.id ? dl : null, isNew = !!(w.sample && (NEW_SAMPLES as string[]).includes(w.sample));
          return (
            <div key={w.id} className={'c10-card' + (isNew ? ' c10-new' : '')} data-testid={'f42-wf-' + w.id}>
              <h5>{t('ws.f42.wf_' + w.id)} <span className="c4-muted">({w.prd})</span> <Chip kind={w.fixture || w.sample ? 'good' : 'warn'}>{w.fixture ? t('ws.f42.available') : w.sample ? '✓ ' + t('ws.f42.sample_chip') : t('ws.f42.fixture_needed')}</Chip>{isNew && <> <Chip kind="dash" testid={'f42-new-' + w.id}>{t('ws.f42.chip_new')}</Chip></>}{w.partial && !w.sample && <> <Chip kind="bad" testid={'f42-partial-' + w.id}>{t('ws.f42.partial')}</Chip></>}</h5>
              {w.steps.map(s => <div key={s.key} style={{ fontSize: 12 }}>{s.hot ? <span className="c10-kbd">{s.hot}</span> : null} {t('ws.f42.ws_' + s.key)} <span className="c4-muted">→ {s.win ? s.win : (s.tab ? SCR[s.tab] : '')}</span></div>)}
              {w.partial && !w.sample && <div className="c10-note" data-testid={'f42-missing-' + w.id}>{t('ws.f42.missing', { s: t('ws.f42.missing_' + w.partial) })}</div>}
              <div className="c4-muted" style={{ fontSize: 11, marginTop: 4 }}>{t('ws.f42.expected')}</div>
              {w.expected.map(x => <div key={x} className="c4-mono" style={{ fontSize: 12 }}>{x}</div>)}
              {w.sample && <div className="c10-filters" data-testid={'f42-sample-' + w.id}><Btn tip="ws.f42.tip_sample" onClick={() => getSample(w)} disabled={!!(mine && mine.n)} testid={'f42-sample-dl-' + w.id}>{t('ws.f42.sample_dl')}</Btn><span className="c4-mono c4-muted" style={{ fontSize: 11 }} title={t('ws.f42.sample_' + w.sample)} data-testid={'f42-sample-file-' + w.id}>{fileLabel(w.sample)}</span></div>}
              {!w.sample && !w.fixture && <><div className="c10-filters" data-testid={'f42-nosample-' + w.id}><Btn disabled className="dash" tip="ws.f42.no_sample" testid={'f42-sample-off-' + w.id}>{t('ws.f42.sample_dl')}</Btn></div><div className="c4-muted" style={{ fontSize: 11.5 }}>{t('ws.f42.no_sample')}</div></>}
              {mine && mine.n && <div role="status" data-testid={'f42-loading-' + w.id}><div className="c4-muted" style={{ fontSize: 12 }}>{t('ws.f42.loading', { n: mine.n })}</div><div className="c10-skel" /><div className="c10-skel" style={{ width: '70%' }} /></div>}
              {mine && mine.err && <div className="c10-err" role="alert" data-testid={'f42-err-' + w.id}>✕ {t('ws.f42.sample_fail', { file: mine.err, id: w.id })} <Btn onClick={() => getSample(w)} tip="ws.f42.tip_retry" testid={'f42-retry-' + w.id}>{t('ws.f42.try_again')}</Btn></div>}
              {w.sample && SAMPLE_NOTE[w.sample] && <div className="c10-note" data-testid={'f42-sample-note-' + w.id}>{SAMPLE_NOTE[w.sample] === 'warn' ? <><Chip kind="warn">! {t('ws.f42.counts_differ')}</Chip> </> : <><Chip kind="dash">{t('ws.f42.chip_assumed')}</Chip> </>}{t('ws.f42.note_' + w.sample)}</div>}
              <Btn tip="ws.f42.tip_open_wf" onClick={() => setOpen(open === w.id ? null : w.id)} testid={'f42-open-' + w.id}>{t('ws.f42.open_wf')}</Btn>
              {open === w.id && <div className="c10-filters" data-testid={'f42-steps-' + w.id}>{w.steps.map(s => <Btn key={s.key} tip="ws.f42.tip_step" hot={s.hot} onClick={() => go(s)} testid={'f42-do-' + w.id + '-' + s.key}>{t('ws.f42.ws_' + s.key)}</Btn>)}</div>}
            </div>
          );
        })}</div>
      </Sec>
    );
  };

  const Walk = () => (
    <Sec title={t('ws.f42.walk')} right={<span className="c4-muted">F9 · Ctrl+F8 · F8</span>} testid="f42-walk">
      {!walk.ok ? <Chip kind="bad">{t('ws.f42.walk_bad')}</Chip> : (
        <>
          <div className="c4-kpis">
            <Kpi label={t('ws.f42.k_finish')} value={walk.finish} sub={t('ws.f42.walk_wd', { n: walk.wd, d: (walk.start || '').slice(0, 10) })} testid="f42-w-finish" />
            <Kpi label={t('ws.f42.k_items')} value={walk.items} sub={t('ws.f42.walk_dates')} testid="f42-w-items" />
          </div>
          <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f42.walk_peaks')}</h5>
          <div className="c10-filters" data-testid="f42-peaks">{(CF_PEAKS as Array<{ k: string; peak: number; cap: number; over: boolean }>).map(p => <Chip key={p.k} kind={p.over ? 'bad' : 'good'}>{p.k} {p.peak}/{p.cap} {p.over ? t('ws.f42.over') : t('ws.f42.ok')}</Chip>)}<Btn onClick={() => api.open('F14')} tip="ws.f42.tip_open_loading" hot="Ctrl+F8" testid="f42-w-f14">{t('ws.f42.open_loading')}</Btn></div>
          <div className="c4-muted">{t('ws.f42.peaks_note')}</div>
          <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f42.walk_costs')}</h5>
          <table className="c4-tbl" data-testid="f42-costs"><tbody>
            {(walk.classes as Array<{ k: string; costCents: number }>).map(c => <tr key={c.k} data-testid={'f42-cost-' + c.k}><td>{t('ws.f42.resource', { k: c.k })}</td><td style={{ textAlign: 'right' }}>{cents(c.costCents)}</td></tr>)}
            <tr data-testid="f42-cost-total"><td><b>{t('ws.f42.total')}</b></td><td style={{ textAlign: 'right' }}><b>R$ {cents(walk.totalCents)}</b></td></tr></tbody></table>
          <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f42.walk_note')}</div>
        </>)}
    </Sec>
  );

  const Meu = () => (
    <Sec title={t('ws.f42.mp')} right={<span className="c4-muted">{t('ws.f42.mp_sub')}</span>} testid="f42-mp">
      <div className="c10-note" data-testid="f42-mp-notice"><b>{t('ws.f42.mp_not')}</b> {t('ws.f42.mp_notice')}</div>
      <table className="c4-tbl" style={{ marginTop: 8 }}><thead><tr><th>{t('ws.f42.col_part')}</th><th>{t('ws.f42.col_in')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{(MP_PARTS as Array<{ k: string; n: string | number; in: boolean }>).map(p => <tr key={p.k} data-testid={'f42-mp-' + p.k}><td>{t('ws.f42.mp_' + p.k)}</td><td>{p.n}</td><td><Chip kind={p.in ? 'good' : 'bad'}>{p.in ? '✓ ' + t('ws.f42.imported') : '✕ ' + t('ws.f42.unsupported')}</Chip></td></tr>)}</tbody></table>
      <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f42.mp_cap')}</div>
      <div className="c10-filters" style={{ marginTop: 8 }}>
        <label className="c4-muted" {...tipProps('ws.f42.tip_mp_file')}>{t('ws.f42.mp_file')} <input type="file" accept=".json" onChange={loadMp} data-testid="f42-mp-file" /></label>
      </div>
      {mp && <div style={{ marginTop: 6 }} data-testid="f42-mp-check">{mp.standIn ? <Chip kind="na" testid="f42-mp-standin">{t('ws.f42.standin')}</Chip> : null}{mp.bad ? <Chip kind="bad">{t('ws.f42.mp_bad')}</Chip> : mp.rows.map(r => <Chip key={r.k} kind={r.ok ? 'good' : 'bad'}>{t('ws.f42.mpc_' + r.k)} {String(r.actual)} / {String(r.expected)}</Chip>)}</div>}
    </Sec>
  );

  const Personas = () => {
    const p = personaById(persona) as PersonaDef | null;
    return (
      <Sec title={t('ws.f42.personas')} right={<span className="c4-muted">{t('ws.f42.personas_sub')}</span>} testid="f42-personas">
        <div className="c10-two">{(PERSONAS as PersonaDef[]).map(x => (
          <button key={x.id} type="button" className="c10-card" style={{ textAlign: 'left', cursor: 'pointer', outline: persona === x.id ? '2px solid var(--ink, #171717)' : 'none' }} aria-pressed={persona === x.id} onClick={() => applyPersona(x.id)} data-testid={'f42-p-' + x.id} {...tipProps('ws.f42.tip_persona')}>
            <h5>{x.init} · {t('ws.f42.p_' + x.id)} {x.role ? <Chip kind="warn">{t('ws.f42.viewer_role')}</Chip> : null}</h5>
            <span className="c4-muted" style={{ fontSize: 11.5 }}>{x.panels.join(' · ')}</span>
            <span style={{ fontSize: 11.5 }}>{t('ws.f42.default_tab')}: <b>{SCR[x.tab]}</b></span>
          </button>))}</div>
        {p && <div className="c10-note" style={{ marginTop: 8 }} data-testid="f42-p-note"><b>{t('ws.f42.opens_on', { p: t('ws.f42.p_' + p.id) })}</b> {t('ws.f42.pn_' + p.id)} {p.role ? t('ws.f42.viewer_note') : ''}<div className="c4-muted">{t('ws.f42.p_saved')}</div></div>}
      </Sec>
    );
  };

  const bodies: Record<string, () => ReactNode> = { tutorial: Tutorial, gallery: Gallery, walk: Walk, mp: Meu, personas: Personas };
  return (
    <div className="c4" data-testid="f42" {...winTip('F42')} onContextMenu={onCtx(api)}>
      <div className="c4-head"><span className="c4-title">{t('ws.f42.title')}</span><span className="c4-sub">{t('ws.f42.sub')}</span></div>
      <div className="c4-body">
        <Tabs value={tab} onChange={setTab} tabs={[{ v: 'tutorial', label: t('ws.f42.tab_tutorial') }, { v: 'gallery', label: t('ws.f42.tab_gallery') }, { v: 'walk', label: t('ws.f42.tab_walk') }, { v: 'mp', label: t('ws.f42.tab_mp') }, { v: 'personas', label: t('ws.f42.tab_personas') }]} />
        {(bodies[tab] || Tutorial)()}
      </div>
    </div>
  );
}
