// F03 Calendars: the Calendars / Weeks / Calendar exceptions tables and the two-page calendar editor (Data, Exceptions), where used,
// the main calendar, resource calendars with the overlap rule, the minute-resolution result and the non-work shading preview.
// Edits collect in a draft book; Apply writes the day grid and the Spider source together through api.commit (one undo step).
import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import * as CB from '../logic/calendarBook.ts';
import { solve, effect, fmtWhen, setDateConstraint, dateConstraints } from '../logic/c02common.ts';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Table, Menu, Check, DayBar, inp, lbl, mono } from './c02ui.tsx';
import css from './f03.css?inline';
import { injectCss } from './injectCss.ts';
import type { WinWindowProps } from './winApi.ts';

injectCss('f03', css);

const DAYS: any = CB.DAY_KEYS;
const hh: any = (h: any) => (h > 0 ? h.toFixed(2) : '–');

export default function F03Window({ api }: WinWindowProps) {
  const T: any = (k: any, v?: any) => api.t('ws.cal.' + k, v);
  const app: any = api.app, E: any = api.engine(), project: any = api.project();
  const startUTC: any = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const startIso: any = new Date(startUTC).toISOString().slice(0, 10);
  const spiderOn: any = !!(app.spiderOn && app.spiderOn());
  const display: any = (((app.state || {}).an || {}).parity || {}).display || 'h:mm';
  const saved: any = useMemo(() => (project ? CB.readBook(project, { startIso }) : null), [project, startIso]);
  const [pending, setPending] = useState<any>(null); // { for: project, book }
  const [view, setView] = useState('calendars');
  const [sel, setSel] = useState<any[]>([]);
  const [page, setPage] = useState('data');
  const [msg, setMsg] = useState<any>(null);
  const [menu, setMenu] = useState<any>(null);
  const [clip, setClip] = useState<any>(null);
  const [nx, setNx] = useState({ from: '', to: '', kind: 'off', hours: '08:00-12:00', repeat: 'none', name: '' });
  const [cx, setCx] = useState({ id: '', type: 'SNET', date: '' });
  const book: any = saved && pending && pending.for === project ? pending.book : saved;
  const dirty: any = !!book && book !== saved;
  const written: any = useMemo(() => (dirty ? CB.writeBook(project, book, { E, startIso }) : null), [dirty, book, project]);
  const preview: any = useMemo(() => {
    if (!written || written.error) return null;
    try {
      const before: any = solve(project, ({ E, spider: spiderOn, startUTC } as any)), after: any = solve(written.project, ({ E, spider: spiderOn, startUTC } as any));
      if (!before.ok || !after.ok) return { error: after.error || before.error };
      return { ...effect(before, after, project), kind: after.kind };
    } catch (e: any) { return { error: String((e && e.message) || e) }; }
  }, [written, spiderOn]);
  const problems: any = useMemo(() => (book ? CB.overlapProblems(written && written.project ? written.project : project, book, ({ startIso: project.startDate || startIso } as any)) : []), [book, project]);
  const result: any = useMemo(() => { try { return project ? solve(project, ({ E, spider: spiderOn, startUTC } as any)) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  if (!project || !saved) return <Root testid="f03"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const cur: any = book.calendars.find((c: any) => c.code === sel[0]) || book.calendars.find((c: any) => c.main) || book.calendars[0];
  const curWeek: any = cur && book.weeks.find((w: any) => w.code === cur.weekCode);
  const isSpider: any = !!project.spiderSource;

  const change: any = (r: any) => { if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; } setPending({ for: project, book: r.book }); setMsg(null); return true; };
  const op: any = (fn: any) => change(fn(book));
  const apply: any = () => {
    if (!written || written.error) { setMsg({ kind: 'bad', text: (written && written.error) || T('nothing') }); return; }
    if (problems.length) { const p = problems[0]; setMsg({ kind: 'bad', text: T('abort_overlap', { act: p.activity, res: p.resource, a: p.actCal, r: p.resCal }) }); return; }
    const r: any = api.commit(written.project, T('commit_label', { what: CB.bookDiff(saved, book).join(', ') || T('calendars') }));
    if (!r || !r.ok) { setMsg({ kind: 'bad', text: (r && r.error) || T('commit_failed') }); return; }
    setPending(null); setMsg({ kind: 'ok', text: T('applied') });
  };
  const revert: any = () => { setPending(null); setMsg(null); };
  const del: any = (codes: any) => {
    let b: any = book; const refused = [];
    for (const c of codes) { const r = CB.deleteCalendar(b, c, project); if (r.error) refused.push(r.error); else b = r.book; }
    if (b !== book) setPending({ for: project, book: b });
    setSel([]);
    setMsg(refused.length ? { kind: 'bad', text: T('delete_refused', { why: refused.join('; ') }) } : null);
  };
  const pasteFrom: any = (snap: any) => {
    let b: any = book; const codes = new Set(b.calendars.map((c: any) => c.code)); let code = snap.cal.code; let i = 1;
    while (codes.has(code)) code = snap.cal.code + '_' + i++;
    b = JSON.parse(JSON.stringify(b));
    let wc: any = 'WK1'; let j = 1; const wcodes = new Set(b.weeks.map((w: any) => w.code)); while (wcodes.has(wc)) wc = 'WK' + (++j);
    b.weeks.push({ ...JSON.parse(JSON.stringify(snap.week)), code: wc });
    b.calendars.push({ ...JSON.parse(JSON.stringify(snap.cal)), code, weekCode: wc, main: false });
    setPending({ for: project, book: b }); setSel([code]); setMsg(null);
  };
  const snapOf: any = (code: any) => { const c = book.calendars.find((x: any) => x.code === code); return c ? { cal: c, week: book.weeks.find((w: any) => w.code === c.weekCode) || { code: '0', name: 'Blank', days: CB.PRESETS.blank.days } } : null; };
  const pick: any = (k: any) => {
    const code: any = sel[0] || (cur && cur.code);
    if (k === 'undo') { if (dirty) revert(); else if (app.undo) app.undo(); }
    else if (k === 'copy') setClip(snapOf(code));
    else if (k === 'cut') { const s = snapOf(code); const r = CB.deleteCalendar(book, code, project); if (r.error) setMsg({ kind: 'bad', text: r.error }); else { setClip(s); change(r); setSel([]); } }
    else if (k === 'paste') { if (clip) pasteFrom(clip); }
    else if (k === 'delete') del(sel.length ? sel : [code]);
    else if (k === 'all') setSel(book.calendars.map((c: any) => c.code));
    else if (k === 'edit') { setView('calendars'); setPage('data'); }
    else if (k === 'dup') op((b: any) => CB.duplicateCalendar(b, code));
    else if (k === 'used') setSel([code]);
    else if (k === 'main') op((b: any) => CB.setMain(b, code));
  };
  const menuItems: any = [
    { k: 'undo', label: T('m_undo'), key: 'Ctrl+Z' }, { k: 'cut', label: T('m_cut'), key: 'Ctrl+X' }, { k: 'copy', label: T('m_copy'), key: 'Ctrl+C' },
    { k: 'paste', label: T('m_paste'), key: 'Ctrl+V', disabled: !clip }, { k: 'delete', label: T('m_delete'), key: 'Del' }, { k: 'all', label: T('m_all'), key: 'Ctrl+A' },
    { sep: true }, { k: 'edit', label: T('m_edit'), key: 'Enter' }, { k: 'dup', label: T('m_dup') }, { k: 'main', label: T('m_main') }, { k: 'used', label: T('m_used') },
  ];
  const onKey: any = (e: any) => {
    const ctrl: any = e.ctrlKey || e.metaKey;
    const map: any = { c: 'copy', x: 'cut', v: 'paste', a: 'all', z: 'undo' };
    if (ctrl && map[e.key.toLowerCase()]) { e.preventDefault(); pick(map[e.key.toLowerCase()]); }
    else if (e.key === 'Delete') { e.preventDefault(); pick('delete'); }
    else if (e.key === 'Enter') pick('edit');
  };
  const rows: any = CB.calendarRows(project, book);

  // ------------------------------------------------------------ tables
  const calCols: any = [
    { k: 'main', label: '', w: '16px', render: (r: any) => (r.main ? <span title={T('main')} style={{ color: 'var(--accent)' }}>★</span> : '') },
    { k: 'code', label: T('code'), w: '58px', mono: true, render: (r: any) => <b>{r.code}</b> },
    { k: 'name', label: T('name'), w: 'minmax(90px,1.3fr)' },
    { k: 'mean', label: T('mean'), w: '44px', align: 'right', mono: true, render: (r: any) => r.mean.toFixed(2) },
    { k: 'week', label: T('week'), w: 'minmax(70px,1fr)', render: (r: any) => <span title={r.weekCode}>{r.weekName}</span> },
    ...DAYS.map((d: any, i: any) => ({ k: d, label: (i === 6 ? 0 : i + 1) + '-' + d.slice(0, 2).toUpperCase(), w: '36px', align: 'right', mono: true, render: (r: any) => hh(r.hours[i]) })),
    { k: 'exc', label: T('exc'), w: '26px', align: 'right', mono: true, render: (r: any) => r.exceptions || '–' },
    { k: 'used', label: T('used_by'), w: '92px', mono: true, render: (r: any) => [r.used.activities && r.used.activities + ' act', r.used.resources && r.used.resources + ' res', r.used.links && r.used.links + ' lnk'].filter(Boolean).join(' · ') || '–' },
  ];
  const weekRows: any = book.weeks.map((w: any) => ({ id: w.code, code: w.code, name: w.name, hours: CB.weekHours(w), users: CB.whereUsed(project, book, w.code) }));
  const weekCols: any = [
    { k: 'code', label: T('code'), w: '70px', mono: true },
    { k: 'name', label: T('name'), w: 'minmax(140px,1fr)' },
    ...DAYS.map((d: any, i: any) => ({ k: d, label: d, w: '42px', align: 'right', mono: true, render: (r: any) => hh(r.hours[i]) })),
    { k: 'tot', label: T('per_week'), w: '56px', align: 'right', mono: true, render: (r: any) => r.hours.reduce((a: any, b: any) => a + b, 0).toFixed(2) },
    { k: 'u', label: T('used_by'), w: '130px', mono: true, render: (r: any) => [...r.users.calendars, ...r.users.exceptions].join(', ') || '–' },
  ];
  const excRows: any = book.calendars.flatMap((c: any) => c.exceptions.map((e: any) => ({ ...e, id: c.code + ':' + e.code, cal: c.code })));
  const excHours: any = (e: any) => { const w = book.weeks.find((x: any) => x.code === e.weekCode); return e.weekCode === '0' || !w ? [] : w.days[(new Date(CB.msOf(e.from)).getUTCDay() + 6) % 7]; };
  const repText: any = (e: any) => (e.repeat ? (e.repeat.n === 1 ? T('rep_' + e.repeat.unit.toLowerCase()) : T('rep_every', { n: e.repeat.n, unit: e.repeat.unit })) : '–');
  const excCols: any = (withCal: any) => [
    ...(withCal ? [{ k: 'cal', label: T('calendar'), w: '64px', mono: true }] : []),
    { k: 'from', label: T('from'), w: '86px', mono: true }, { k: 'to', label: T('to'), w: '86px', mono: true },
    { k: 'type', label: T('type'), w: '82px', render: (e: any) => (e.weekCode === '0' ? <Tag kind="bad">{T('non_work')}</Tag> : <Tag kind="ok">{T('working')}</Tag>) },
    { k: 'h', label: T('hours'), w: 'minmax(90px,1fr)', mono: true, render: (e: any) => (excHours(e).map(CB.fmtInterval).join(', ') || '0.00 h') },
    { k: 'rep', label: T('repeat'), w: '70px', render: repText },
    { k: 'name', label: T('note'), w: 'minmax(80px,1fr)' },
    { k: 'x', label: '', w: '24px', render: (e: any) => <button type="button" title={T('remove')} data-testid={'f03-exc-del-' + e.code} onClick={(ev: any) => { ev.stopPropagation(); op((b: any) => CB.removeException(b, e.cal || cur.code, e.code)); }} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--bad-ink)', fontWeight: 700 }}>×</button> },
  ];
  const addExc: any = () => {
    if (!cur) return;
    let b: any = book, weekCode: any = '0';
    if (nx.kind === 'work') { const iv = CB.parseIntervals(nx.hours); if (!iv || !iv.length) { setMsg({ kind: 'bad', text: T('bad_intervals') }); return; } const w = CB.weekForHours(b, iv); b = w.book; weekCode = w.weekCode; }
    const repeat: any = nx.repeat === 'year' ? { n: 1, unit: 'Year' } : nx.repeat === 'month' ? { n: 1, unit: 'Month' } : null;
    if (change(CB.addException(b, cur.code, { from: nx.from, to: nx.to || nx.from, weekCode, repeat, name: nx.name || (weekCode === '0' ? T('holiday') : T('working_day')) }))) setNx({ ...nx, from: '', to: '', name: '' });
  };

  // ------------------------------------------------------------ editor (Data and Exceptions pages)
  const editor: any = cur ? (
    <Panel testid="f03-editor" title={T('editor') + ' · ' + cur.code} sub={cur.name}
      right={<Seg testid="f03-page" value={page} onChange={setPage} options={[{ k: 'data', label: '1 ' + T('page_data') }, { k: 'exc', label: '2 ' + T('page_exc') + ' (' + cur.exceptions.length + ')' }]} />}>
      {page === 'data' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="f03-form-row" style={{ display: 'grid', gap: 10, alignItems: 'end' }}>
            <Field label={T('code')}><input style={{ ...inp, background: 'var(--card-2)' }} value={cur.code} readOnly /></Field>
            <Field label={T('name')}><input style={inp} data-testid="f03-name" defaultValue={cur.name} key={cur.code + cur.name} onBlur={(e: any) => e.target.value !== cur.name && op((b: any) => CB.renameCalendar(b, cur.code, e.target.value))} /></Field>
            <Field label={T('week')}>
              <select style={inp} data-testid="f03-week" value={cur.weekCode} onChange={(e: any) => op((b: any) => CB.setCalendarWeek(b, cur.code, e.target.value))}>
                {book.weeks.map((w: any) => <option key={w.code} value={w.code}>{w.name} ({w.code})</option>)}
              </select>
            </Field>
            <Field label={T('mean')}><input style={{ ...inp, background: 'var(--card-2)', textAlign: 'right' }} readOnly value={CB.meanWorkDay(curWeek).toFixed(2) + ' h'} data-testid="f03-mean" /></Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10, alignItems: 'end' }}>
            <Field label={T('folder')}><input style={inp} data-testid="f03-folder" maxLength={120} defaultValue={cur.folder || ''} key={cur.code + 'f' + (cur.folder || '')} onBlur={(e: any) => e.target.value !== (cur.folder || '') && op((b: any) => CB.setCalendarMeta(b, cur.code, ({ folder: e.target.value } as any)))} /></Field>
            <Field label={T('notes')}><input style={inp} data-testid="f03-notes" defaultValue={cur.notes || ''} key={cur.code + 'n' + (cur.notes || '')} onBlur={(e: any) => e.target.value !== (cur.notes || '') && op((b: any) => CB.setCalendarMeta(b, cur.code, ({ notes: e.target.value } as any)))} /></Field>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={lbl}>{T('presets')}</span>
            {Object.entries(CB.PRESETS).map(([k, p]: any) => <Btn key={k} testid={'f03-preset-' + k} disabled={cur.weekCode === '0'} onClick={() => op((b: any) => CB.applyPreset(b, cur.weekCode, k))}>{p.name}</Btn>)}
            <span style={{ flex: 1 }} />
            <Check testid="f03-main" checked={cur.main} disabled={cur.main} onChange={(v: any) => v && op((b: any) => CB.setMain(b, cur.code))}>{T('main_calendar')}</Check>
          </div>
          {curWeek && book.calendars.filter((c: any) => c.weekCode === curWeek.code).length > 1 ? <Note kind="warn">{T('week_shared', { list: book.calendars.filter((c: any) => c.weekCode === curWeek.code).map((c: any) => c.code).join(', ') })}</Note> : null}
          <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
            <div className="f03-day-grid" style={{ display: 'grid', gap: 10, padding: '0 10px', height: 22, alignItems: 'center', background: 'var(--card)' }}>
              <span style={lbl}>{T('day')}</span><span style={lbl}>{T('intervals')}</span><span style={{ ...lbl, textAlign: 'right' }}>{T('hours')}</span><span className="f03-day-bar" style={lbl}>0 · 6 · 12 · 18 · 24</span>
            </div>
            {DAYS.map((d: any, i: any) => {
              const iv: any = curWeek ? curWeek.days[i] : [];
              return (
                <div key={d} data-testid={'f03-day-' + d} className="f03-day-grid" style={{ display: 'grid', gap: 10, padding: '0 10px', minHeight: 30, alignItems: 'center', borderTop: '1px solid var(--card-2)' }}>
                  <b>{T('d_' + d.toLowerCase())}</b>
                  <input style={{ ...inp, height: 24 }} data-testid={'f03-iv-' + d} key={cur.weekCode + d + JSON.stringify(iv)} defaultValue={iv.map(CB.fmtInterval).join(', ')} placeholder={T('non_working')}
                    disabled={!curWeek || curWeek.code === '0'}
                    onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
                    onBlur={(e: any) => { const p = CB.parseIntervals(e.target.value); if (!p) { setMsg({ kind: 'bad', text: T('bad_intervals') }); return; } if (JSON.stringify(p) !== JSON.stringify(iv)) op((b: any) => CB.setWeekDay(b, cur.weekCode, i, p)); }} />
                  <span style={{ ...mono, textAlign: 'right' }}>{CB.dayHours(iv).toFixed(2)}</span>
                  <span className="f03-day-bar"><DayBar ivals={iv} w={200} /></span>
                </div>
              );
            })}
            <div style={{ ...mono, fontSize: 11, color: 'var(--muted)', padding: '5px 10px', background: 'var(--card)', display: 'flex' }}>
              <span>{T('mean_formula', { tot: CB.weekHours(curWeek).reduce((a: any, b: any) => a + b, 0).toFixed(2), n: CB.weekHours(curWeek).filter((h: any) => h > 0).length, mean: CB.meanWorkDay(curWeek).toFixed(2) })}</span>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Table testid="f03-exc-table" cols={excCols(false)} rows={cur.exceptions.map((e: any) => ({ ...e, id: e.code, cal: cur.code }))} rowKey={(r: any) => r.id} empty={T('no_exceptions')} maxHeight={170} />
          <div data-testid="f03-exc-new" style={{ border: '1px dashed var(--line-2)', borderRadius: 8, padding: 8, display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
            <Field label={T('from')}><input type="date" style={inp} data-testid="f03-exc-from" value={nx.from} onChange={(e: any) => setNx({ ...nx, from: e.target.value })} /></Field>
            <Field label={T('to')}><input type="date" style={inp} data-testid="f03-exc-to" value={nx.to} onChange={(e: any) => setNx({ ...nx, to: e.target.value })} /></Field>
            <Field label={T('type')}><Seg testid="f03-exc-kind" value={nx.kind} onChange={(k: any) => setNx({ ...nx, kind: k })} options={[{ k: 'off', label: T('non_work') }, { k: 'work', label: T('working') }]} /></Field>
            {nx.kind === 'work' ? <Field label={T('hours')}><input style={{ ...inp, width: 150 }} data-testid="f03-exc-hours" value={nx.hours} onChange={(e: any) => setNx({ ...nx, hours: e.target.value })} /></Field> : null}
            <Field label={T('repeat')}><Seg testid="f03-exc-repeat" value={nx.repeat} onChange={(k: any) => setNx({ ...nx, repeat: k })} options={[{ k: 'none', label: T('rep_none') }, { k: 'year', label: T('rep_year') }, { k: 'month', label: T('rep_month') }]} /></Field>
            <Field label={T('note')} style={{ flex: 1, minWidth: 100 }}><input style={inp} data-testid="f03-exc-name" value={nx.name} onChange={(e: any) => setNx({ ...nx, name: e.target.value })} placeholder={nx.kind === 'off' ? T('holiday') : T('working_day')} /></Field>
            <Btn kind="primary" testid="f03-exc-add" disabled={!nx.from} onClick={addExc}>{T('add')}</Btn>
          </div>
        </div>
      )}
    </Panel>
  ) : null;

  // ------------------------------------------------------------ side panels
  const shadeFrom: any = (() => {
    const ex: any = cur && cur.exceptions.map((e: any) => e.from).filter((f: any) => f >= startIso).sort()[0];
    const base: any = CB.msOf(ex || startIso), wd: any = (new Date(base).getUTCDay() + 6) % 7;
    return new Date(base - (wd + 7) * 86400000).toISOString().slice(0, 10);
  })();
  const strip: any = cur ? CB.dayStrip(book, cur.code, shadeFrom, 35) : [];
  const resultPanel: any = (
    <Panel testid="f03-result" title={T('result')} sub={result && result.kind === 'spider' ? T('spider_cpm') : T('day_grid')}>
      {result && result.ok ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ background: 'var(--ink)', color: 'var(--on-ink-2)', borderRadius: 10, padding: '8px 12px' }}>
            <div style={{ ...lbl, color: 'var(--ink-muted)' }}>{T('finish')} · {result.kind === 'spider' ? T('to_the', { unit: display === 'h:mm:ss' ? T('seconds') : display === 'd' ? T('days') : T('minutes') }) : T('day_resolution')}</div>
            <div data-testid="f03-finish" style={{ ...mono, fontSize: 20, fontWeight: 700 }}>{fmtWhen(result.finish, result.kind, display)}</div>
          </div>
          {result.kind === 'spider' ? <FractionalNote api={api} project={project} T={T} /> : (
            <Note kind="info">{T('day_note')}{' '}
              {app.setCalcProfile && project.key === 'custom' ? <Btn testid="f03-use-spider" kind="ink" onClick={() => {
                if (!project.spiderSource) { const r = CB.buildSpiderModel(project, book, { startIso }); if (r.error) { setMsg({ kind: 'bad', text: r.error }); return; } const c = api.commit(r.project, T('build_model')); if (!c.ok) { setMsg({ kind: 'bad', text: c.error }); return; } }
                setTimeout(() => app.setCalcProfile('spider'), 0);
              }}>{T('use_spider')}</Btn> : <span style={{ color: 'var(--muted)' }}>{T('open_as_project')}</span>}
            </Note>
          )}
          <Field label={T('display')}>
            <Seg testid="f03-display" value={display} onChange={(d: any) => app.setState((s: any) => ({ an: { ...s.an, parity: { ...((s.an || {}).parity || {}), display: d } } }))}
              options={[{ k: 'd', label: T('days') }, { k: 'h:mm', label: T('minutes') }, { k: 'h:mm:ss', label: T('seconds') }]} />
          </Field>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{T('display_note')}</span>
        </div>
      ) : <Note kind="bad">{(result && result.error) || T('no_result')}</Note>}
    </Panel>
  );
  return (
    <Root testid="f03">
      <Strip title={T('title')} sub={<>{isSpider ? <Tag kind="ink">{T('src_spider')}</Tag> : <Tag>{T('src_grid')}</Tag>} {spiderOn ? <Tag kind="ok">{T('profile_spider')}</Tag> : null}</>}>
        <Seg testid="f03-view" value={view} onChange={setView} options={[{ k: 'calendars', label: T('v_calendars') }, { k: 'weeks', label: T('v_weeks') }, { k: 'exceptions', label: T('v_exceptions') }]} />
        <Btn testid="f03-new" onClick={() => { const r = CB.addCalendar(book, ({ name: T('new_name') } as any)); if (change(r)) setSel([r.book.calendars[r.book.calendars.length - 1].code]); }}>+ {T('new_calendar')}</Btn>
        <Btn testid="f03-menu-btn" onClick={(e: any) => { const b = e.currentTarget.getBoundingClientRect(); setMenu({ x: b.left, y: b.bottom + 4 }); }}>{T('actions')} ▾</Btn>
      </Strip>
      <div className="f03-main" style={{ flex: 1, minHeight: 0, display: 'grid', gap: 10, padding: 10, overflow: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <Panel testid="f03-table" title={view === 'calendars' ? T('v_calendars') : view === 'weeks' ? T('v_weeks') : T('v_exceptions')} bodyStyle={{ padding: 0 }}
            sub={view === 'calendars' ? T('table_hint') : null}>
            <div tabIndex={0} onKeyDown={view === 'calendars' ? onKey : undefined}>
              {view === 'calendars' ? (
                <Table cols={calCols} rows={rows.map((r: any) => ({ ...r, id: r.code }))} selected={sel.length ? sel : cur ? [cur.code] : []} rowTestid={(r: any) => 'f03-row-' + r.code}
                  onSelect={(k: any, e: any) => setSel(e && (e.ctrlKey || e.metaKey) ? (sel.includes(k) ? sel.filter((x: any) => x !== k) : [...sel, k]) : [k])}
                  onOpen={(k: any) => { setSel([k]); setPage('data'); }} onMenu={(k: any, e: any) => { if (!sel.includes(k)) setSel([k]); setMenu({ x: e.clientX, y: e.clientY }); }} />
              ) : view === 'weeks' ? (
                <Table cols={weekCols} rows={weekRows} rowTestid={(r: any) => 'f03-week-' + r.code} />
              ) : (
                <Table cols={excCols(true)} rows={excRows} rowKey={(r: any) => r.id} empty={T('no_exceptions')} />
              )}
            </div>
          </Panel>
          {view === 'calendars' ? editor : null}
          {view === 'weeks' ? <Note>{T('weeks_hint')}</Note> : null}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {resultPanel}
          <Panel testid="f03-cstr" title={T('cstr')} sub={T('cstr_sub')}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <select style={{ ...inp, width: 110 }} data-testid="f03-cstr-act" title={api.t('ws.tipfix.cstr_act')} value={cx.id} onChange={(e: any) => setCx({ ...cx, id: e.target.value })}>
                <option value="">{T('activity')}</option>{project.activities.map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}
              </select>
              <Seg testid="f03-cstr-type" value={cx.type} onChange={(k: any) => setCx({ ...cx, type: k })} options={[{ k: 'SNET', label: 'NET', title: T('net_t') }, { k: 'FNLT', label: 'NLT', title: T('nlt_t') }]} />
              <input type="date" style={{ ...inp, width: 128 }} aria-label={tr('ws.au.cstr_date')} data-testid="f03-cstr-date" value={cx.date} onChange={(e: any) => setCx({ ...cx, date: e.target.value })} />
              <Btn kind="ink" testid="f03-cstr-set" disabled={!cx.id || !cx.date || dirty} title={dirty ? T('cstr_dirty') : ''} onClick={() => {
                const r: any = api.commit(setDateConstraint(project, cx.id, cx.type, cx.date, { startIso }), T('cstr_label', { id: cx.id, type: cx.type === 'SNET' ? 'NET' : 'NLT', date: cx.date }));
                setMsg(r && r.ok ? { kind: 'ok', text: T('cstr_set') } : { kind: 'bad', text: (r && r.error) || T('commit_failed') });
              }}>{T('set')}</Btn>
            </div>
            <div data-testid="f03-cstr-list" style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {dateConstraints(project, { startIso }).map((c: any) => {
                const r: any = result && result.rows.get(c.id), tf: any = r ? (result.kind === 'spider' ? (r.tfH != null ? +r.tfH.toFixed(2) + ' h' : '') : (r.tfD != null ? r.tfD + ' d' : '')) : '';
                const neg: any = r && ((r.tfH != null && r.tfH < 0) || (r.tfD != null && r.tfD < 0));
                return (
                  <div key={c.id + c.type} data-testid={'f03-cstr-' + c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                    <b style={mono}>{c.id}</b><Tag kind="ink">{c.type === 'SNET' ? 'NET' : c.type === 'FNLT' ? 'NLT' : c.type}</Tag><span style={mono}>{c.date}</span>
                    <span style={{ ...mono, color: neg ? 'var(--bad-ink)' : 'var(--muted)' }}>{tf ? 'TF ' + tf : ''}</span><span style={{ flex: 1 }} />
                    {c.editable ? <button type="button" title={T('remove')} disabled={dirty} onClick={() => api.commit(setDateConstraint(project, c.id, c.type, null, { startIso }), T('cstr_off', { id: c.id }))} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--bad-ink)', fontWeight: 700 }}>×</button> : null}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel testid="f03-used" title={T('where_used')} sub={(cur && cur.code) || ''}>
            {(() => {
              const code: any = cur && cur.code; if (!code) return null;
              const u: any = CB.whereUsed(project, book, code);
              const list: any = (xs: any) => (xs.length ? xs.slice(0, 8).join(', ') + (xs.length > 8 ? ' +' + (xs.length - 8) : '') : '–');
              return (
                <div data-testid="f03-used-body" style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 }}>
                  <div><b>{T('activities')} ({u.activities.length})</b> <span style={mono}>{list(u.activities)}</span></div>
                  <div><b>{T('resources')} ({u.resources.length})</b> <span style={mono}>{list(u.resources)}</span></div>
                  <div><b>{T('links')} ({u.links.length})</b> <span style={mono}>{list(u.links)}</span></div>
                </div>
              );
            })()}
          </Panel>
          {(isSpider || (book.resources && book.resources.length > 0)) ? (
            <Panel testid="f03-overlap" title={isSpider ? T('overlap') : T('resources')} sub={isSpider ? T('overlap_sub') : T('calendar')}>
              {isSpider ? <Seg testid="f03-overlap-rule" value={book.overlap || 'default'} onChange={(k: any) => op((b: any) => CB.setOverlap(b, k))} options={[{ k: 'default', label: T('ov_default'), title: T('ov_default_t') }, { k: 'activity', label: T('ov_activity'), title: T('ov_activity_t') }, { k: 'code', label: T('ov_code'), title: T('ov_code_t') }]} /> : null}
              {isSpider && book.overlap === 'code' ? <div style={{ marginTop: 6, display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12 }} data-testid="f03-overlap-codes"><span>{T('ov_codes')}</span>{[...new Set(book.resources.map((r: any) => r.cal).filter(Boolean))].map((c: any) => <label key={c}><input type="checkbox" checked={(book.overlapCodes || []).includes(c)} onChange={(e: any) => op((b: any) => CB.setOverlap(b, 'code', e.target.checked ? [...new Set([...(b.overlapCodes || []), c])] : (b.overlapCodes || []).filter((x: any) => x !== c)))} /> {c}</label>)}</div> : null}
              <div style={{ marginTop: 6 }}>
                <Table cols={[{ k: 'code', label: T('resource'), w: '70px', mono: true }, { k: 'name', label: T('name'), w: '1fr' },
                  { k: 'cal', label: T('calendar'), w: '96px', render: (r: any) => (
                    <select style={{ ...inp, height: 22, width: '100%' }} aria-label={T('calendar') + ' · ' + r.code} data-testid={'f03-rescal-' + r.code} value={r.cal} onChange={(e: any) => op((b: any) => CB.setResourceCalendar(b, r.code, e.target.value))}>
                      <option value="">{T('none')}</option>{book.calendars.map((c: any) => <option key={c.code} value={c.code}>{c.code}</option>)}
                    </select>) }]} rows={book.resources.map((r: any) => ({ ...r, id: r.code }))} maxHeight={150} />
              </div>
              {problems.length ? <Note kind="bad" testid="f03-overlap-problem" style={{ marginTop: 6 }}>{T('abort_overlap', { act: problems[0].activity, res: problems[0].resource, a: problems[0].actCal, r: problems[0].resCal })}{problems.length > 1 ? ' (+' + (problems.length - 1) + ')' : ''}</Note> : null}
            </Panel>
          ) : null}
          <Panel testid="f03-shade" title={T('shading')} sub={T('shading_sub')}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
              {DAYS.map((d: any) => <span key={d} style={{ ...lbl, fontSize: 8.5, textAlign: 'center' }}>{d.slice(0, 2)}</span>)}
              {strip.map((s: any) => {
                const base: any = curWeek ? CB.dayHours(curWeek.days[s.wd]) * 60 : 0, exc: any = s.minutes !== base;
                return <span key={s.iso} title={s.iso + ' · ' + (s.minutes / 60).toFixed(2) + ' h'} data-iso={s.iso} data-work={s.minutes > 0 ? 1 : 0}
                  style={{ height: 20, borderRadius: 3, fontSize: 9, ...mono, display: 'flex', alignItems: 'center', justifyContent: 'center', background: s.minutes > 0 ? (exc ? '#CFE3D6' : 'var(--card-2)') : exc ? '#F2C9BC' : '#E5DAC4', color: exc ? 'var(--text)' : 'var(--muted)', border: exc ? '1px solid var(--accent)' : '1px solid transparent' }}>{+s.iso.slice(8)}</span>;
              })}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 4 }}>{T('shading_legend')}</div>
            <Btn testid="f03-shade-gantt" onClick={() => { if (app.gtSet) app.gtSet('shadeNonWork', true); api.goTab('gantt'); }}>{T('shade_gantt')}</Btn>
          </Panel>
        </div>
      </div>
      <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', display: 'flex', gap: 10, alignItems: 'center', background: 'var(--card)' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {msg ? <Note kind={msg.kind} testid="f03-msg">{msg.text}</Note> : null}
          {dirty && preview ? (
            <div data-testid="f03-effect" style={{ fontSize: 12 }}>
              {preview.error ? <span style={{ color: 'var(--bad-ink)' }}>{preview.error}</span> : (
                <>
                  <b>{T('effect')}</b>{' '}
                  {preview.finish0 !== preview.finish1 ? <span>{T('finish_moves', { from: fmtWhen(preview.finish0, preview.kind, display), to: fmtWhen(preview.finish1, preview.kind, display) })}</span> : <span>{T('finish_same')}</span>}
                  {' · '}{T('moved', { n: preview.moved.length })}
                  {preview.moved.slice(0, 3).map((m: any) => <span key={m.id} style={{ ...mono, marginLeft: 8 }}><b>{m.id}</b> {fmtWhen(m.f0, preview.kind, display)} → <span style={{ color: 'var(--accent-ink)' }}>{fmtWhen(m.f1, preview.kind, display)}</span></span>)}
                </>
              )}
            </div>
          ) : !msg ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{T('footer_hint')}</span> : null}
        </div>
        <Btn testid="f03-revert" disabled={!dirty} onClick={revert}>{T('revert')}</Btn>
        <Btn testid="f03-apply" kind="primary" disabled={!dirty} onClick={apply}>{T('apply')}</Btn>
      </div>
      <Menu testid="f03-menu" at={menu} items={menuItems} onPick={pick} onClose={() => setMenu(null)} />
    </Root>
  );
}

// fractional DurPlan values are kept: the minute CPM schedules hours, never rounded days
function FractionalNote({ project, T }: any) {
  const src: any = project.spiderSource || {};
  const frac: any = (src.activities || []).filter((r: any) => r.DurPlan !== undefined && Math.abs(+r.DurPlan - Math.round(+r.DurPlan)) > 1e-9);
  return <div data-testid="f03-fraction" style={{ fontSize: 11.5, color: 'var(--muted)' }}>{frac.length ? T('fractional', { n: frac.length, ex: frac[0].Code + ' ' + (+frac[0].DurPlan).toFixed(3) + ' h' }) : T('no_fractional')}</div>;
}
